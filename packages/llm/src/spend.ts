/**
 * What a run has actually cost, and what everything before it cost.
 *
 * ── THE DIVISION OF LABOUR, WRITTEN DOWN SO NOBODY "IMPROVES" IT ──
 *
 *   `--dry-run`  is ADVISORY. It projects from an ESTIMATE, makes zero API
 *                calls, and is allowed to be wrong by a stated band.
 *   `--max-cost` is THE ACTUAL GUARD. It reads REAL BILLED USAGE returned by
 *                the provider and aborts the moment cumulative cost crosses
 *                the ceiling.
 *
 * The estimate is permitted to be approximate PRECISELY BECAUSE the hard stop
 * is exact. Do not promote the projection into a gate, and do not make the stop
 * read the projection — that swap would leave a soft number guarding real
 * money, which is the one arrangement that cannot work.
 *
 * ── THE LEDGER ──
 *
 * The budget is $5 total. "Roughly twenty runs in" is not a number anybody can
 * act on, so every real run appends one line here and the summary prints the
 * cumulative total. Lives in the wholly-gitignored .local/: it records this
 * machine's spending, not the project's configuration.
 *
 * A `fake` run NEVER appears. Recording a zero-cost fake run as a ledger entry
 * would inflate the run count against a budget that meters money, and the
 * ledger's only job is to answer "how much of the $5 is left".
 */
import { appendFileSync, readFileSync, existsSync } from 'node:fs';

import { localPath } from './local-dir.js';
import type { ProviderName } from './provider.js';

/**
 * `<repo root>/.local/spend-ledger.jsonl`.
 *
 * Lived at `packages/llm/.spend-ledger.jsonl` until 2026-08-17, ignored by
 * exact name. It moved because a rule that names one file protects one file —
 * see local-dir.ts.
 *
 * ── A FUNCTION, NOT A CONSTANT, AND THAT IS THE WHOLE POINT ──
 *
 * This was `export const LEDGER_PATH = localPath(...)` — evaluated at MODULE
 * SCOPE, so it ran on import. `localPath()` walks up for pnpm-workspace.yaml
 * and THROWS if it finds none, then mkdirSync's.
 *
 * The API imports this transitively on every boot:
 *
 *     apps/api/src/analyse.ts -> @costume/llm -> index.ts -> spend.js
 *
 * So on a deployment that is not the whole monorepo, or whose filesystem is
 * read-only, the API did not start — and the error named a workspace marker,
 * saying nothing about deployment. Deploying the repo whole happened to hide
 * it, which is why it survived to be found by reading rather than by failing.
 *
 * Nothing on the server request path writes the ledger; it is a CLI concern.
 * Resolving lazily removes the boot dependency entirely rather than making it
 * conditional — the directory is now created when somebody actually records
 * spend, which is the moment it is needed. See docs/deploy-plan.md §1.4.
 */
export function ledgerPath(): string {
  return localPath('spend-ledger.jsonl');
}

export interface LedgerEntry {
  at: string;
  provider: ProviderName;
  model: string;
  scenes: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Billed as output and INCLUDED in outputTokens. Its own column on purpose. */
  reasoningTokens: number;
  usd: number;
  /** Set when the run stopped early because --max-cost was crossed. */
  abortedAtScene?: number;
}

/* ── live accumulation, for --max-cost ─────────────────────────────────── */

export interface LiveUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  usd: number;
  calls: number;
}

let live: LiveUsage = {
  inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, usd: 0, calls: 0,
};

/**
 * Record one call's REAL usage, as reported by the provider.
 *
 * Module-scoped for the same reason the pacing clock is: cost is a property of
 * the KEY across the whole process. A counter living inside extract() would
 * reset per call and guard nothing — which is exactly how the first pacing fix
 * paced nothing at all.
 */
export function recordUsage(u: {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
  usd: number;
}): void {
  live = {
    inputTokens: live.inputTokens + u.inputTokens,
    cachedInputTokens: live.cachedInputTokens + (u.cachedInputTokens ?? 0),
    outputTokens: live.outputTokens + u.outputTokens,
    reasoningTokens: live.reasoningTokens + (u.reasoningTokens ?? 0),
    usd: live.usd + u.usd,
    calls: live.calls + 1,
  };
}

export function currentUsage(): LiveUsage {
  return { ...live };
}

export function resetUsage(): void {
  live = {
    inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, usd: 0, calls: 0,
  };
}

/** Raised when cumulative REAL cost crosses the ceiling mid-run. */
export class CostCeilingExceeded extends Error {
  readonly spentUsd: number;
  readonly ceilingUsd: number;
  constructor(spentUsd: number, ceilingUsd: number) {
    super(
      `cost ceiling exceeded: $${spentUsd.toFixed(4)} spent against a --max-cost of ` +
        `$${ceilingUsd.toFixed(2)}`,
    );
    this.name = 'CostCeilingExceeded';
    this.spentUsd = spentUsd;
    this.ceilingUsd = ceilingUsd;
  }
}

/**
 * Default ceiling: SIX TIMES a legitimate run, not thirty.
 *
 * A full 82-scene pass on gpt-5-nano projects at $0.008, so $0.05 absorbs
 * retries, per-scene repair calls and a reasoning-token surprise without
 * false-tripping — while stopping a runaway in seconds rather than after it has
 * burned a meaningful share of the budget.
 *
 * It was briefly $0.25, which is ~30 runs. That is not a ceiling, it is a
 * different budget: a loop bug would have spent thirty runs' worth before
 * anything objected. A guard sized well above the thing it guards has stopped
 * being a guard.
 */
export const DEFAULT_MAX_COST_USD = 0.05;

/**
 * Throw if real spend has crossed the ceiling.
 *
 * Checked BETWEEN batches rather than before the run: the point is to stop a
 * run that is going wrong while it is going wrong, not to predict one. A call
 * already in flight is already billed, so the ceiling is crossed by at most one
 * batch — which is the tightest a client-side guard can honestly be.
 */
export function assertUnderCeiling(ceilingUsd: number): void {
  if (live.usd > ceilingUsd) throw new CostCeilingExceeded(live.usd, ceilingUsd);
}

/* ── the persistent ledger ─────────────────────────────────────────────── */

export function appendLedger(entry: LedgerEntry): void {
  if (entry.provider === 'fake') return; // never records a fake run as spend
  appendFileSync(ledgerPath(), `${JSON.stringify(entry)}\n`, 'utf8');
}

export function readLedger(): LedgerEntry[] {
  const path = ledgerPath();
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as LedgerEntry];
      } catch {
        // A corrupt line must not hide the rest of the spend. Skipping it
        // under-reports, which is the wrong direction, so it is announced.
        process.stderr.write('⚠ spend ledger: skipped an unparseable line\n');
        return [];
      }
    });
}

export function totalSpent(): number {
  return readLedger().reduce((sum, e) => sum + e.usd, 0);
}
