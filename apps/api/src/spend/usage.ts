/**
 * WHAT HAS BEEN SPENT. The receipt, and the reason it is its own table.
 *
 * ── THE GAP THIS CLOSES ──
 *
 * Every charge this product has ever made was recorded in
 * `.local/spend-ledger.jsonl` — a file on one developer's machine. `usage_events`
 * has been declared in the schema since the beginning and was **never written
 * and never read**. So a user saw an estimate before each run and could never
 * see what they had spent. The ceiling protected them; the receipt did not
 * exist for them.
 *
 * That becomes urgent the moment images ship: an image is ~$0.05 against
 * ~$0.0002 for a scene analysis, two orders of magnitude, on a button somebody
 * presses per costume.
 *
 * ── WHY NOT JUST SUM `scene_analyses.cost_usd` ──
 *
 * Because that undercounts, in exactly the case that matters most.
 *
 * §4: A WRITE THAT FAILS AFTER THE MODEL RAN HAS ALREADY SPENT THE MONEY. It
 * has happened here — a constraint rejected the corrected key and rolled back a
 * transaction whose model call had already been billed $0.0168. There is no
 * `scene_analyses` row for that spend and there never will be, so a total
 * derived from domain rows reports less than the card was charged.
 *
 * A separate record of "money left the building", written at the moment it
 * left, is the only thing that can be right about that.
 *
 * ── AND WHY IT IS WRITTEN ON ITS OWN CONNECTION ──
 *
 * A usage row written inside the caller's transaction rolls back with it, which
 * would reproduce the exact bug it exists to catch. So `recordUsage` takes the
 * POOL and not the transaction, and its write commits independently of whatever
 * the caller is doing.
 *
 * The consequence is deliberate and worth naming: **a rolled-back operation
 * still shows up in the spend total.** That is correct. The money is gone
 * whether or not the rows landed, and a total that pretended otherwise would be
 * a nicer number and a false one.
 */
import type postgres from 'postgres';

import { ORG_SETTING } from '../org-context.js';

/**
 * WHAT THE MONEY WAS SPENT ON.
 *
 * `attribute_choice` is its own kind rather than folded into `look`. It was
 * booked as a look for one commit because there were only three values, and
 * the consequence was that the per-kind breakdown attributed attribute
 * proposals to look extraction — a cost breakdown that misattributes is a cost
 * breakdown that is wrong exactly when somebody needs it, and it is wrong
 * quietly.
 */
export type UsageKind = 'analysis' | 'look' | 'image' | 'attribute_choice';

export interface UsageRecord {
  orgId: string;
  kind: UsageKind;
  inputTokens: number | null;
  outputTokens: number | null;
  /** NULL is UNKNOWN — a model with no price on file, never zero. */
  costUsd: number | null;
}

/**
 * Record money spent. NEVER THROWS.
 *
 * A failure to write the receipt must not fail the operation the user asked
 * for — they would lose the work AND still be billed. It reports to stderr
 * instead, because a silently missing receipt is the thing this file exists to
 * stop, and "reported but not fatal" is the only honest position for a
 * bookkeeping write.
 */
export async function recordUsage(
  sql: postgres.Sql, record: UsageRecord,
): Promise<void> {
  try {
    await sql.begin(async (tx) => {
      // Its own org context: this is a separate transaction, and RLS applies to
      // it exactly as to every other write. `app.current_org()` RAISES when
      // unset, so forgetting this would fail loudly rather than write nothing.
      await tx`select set_config(${ORG_SETTING}, ${record.orgId}, true)`;
      await tx`
        insert into usage_events (org_id, kind, tokens_in, tokens_out, cost_usd)
        values (${record.orgId}::uuid, ${record.kind},
                ${record.inputTokens}, ${record.outputTokens}, ${record.costUsd})`;
    });
  } catch (error) {
    process.stderr.write(
      `⚠ usage not recorded (${record.kind}, $${record.costUsd ?? 'UNKNOWN'}): `
      + `${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}

export interface SpendTotal {
  /** Sum of every recorded charge. Null when nothing has been recorded. */
  totalUsd: number | null;
  /** Charges whose cost is UNKNOWN — a model with no price on file. */
  unpricedEvents: number;
  byKind: { kind: string; events: number; usd: number | null }[];
  /**
   * WHAT THE DOMAIN ROWS SAY, for comparison.
   *
   * `scene_analyses` and `costume_looks` each carry their own `cost_usd`. If
   * this differs from `totalUsd`, money was spent whose work did not land —
   * which is a real event with a §4 entry behind it, and the only place it can
   * be seen. The two are reported side by side rather than reconciled, because
   * a reconciliation would have to choose one, and the interesting fact is the
   * gap.
   */
  recordedOnRowsUsd: number | null;
  /** `totalUsd - recordedOnRowsUsd`, or null when either side is UNKNOWN. */
  unaccountedUsd: number | null;
  /** Ledger begins when recording began. Null means nothing recorded yet. */
  since: string | null;
}

export async function spendFor(
  tx: postgres.TransactionSql<Record<string, never>>,
): Promise<SpendTotal> {
  const events = await tx<{
    kind: string; events: string; usd: string | null; unpriced: string;
  }[]>`
    select kind, count(*)::text as events, sum(cost_usd)::text as usd,
           count(*) filter (where cost_usd is null)::text as unpriced
    from usage_events group by kind order by kind`;

  const [span] = await tx<{ since: string | null }[]>`
    select to_json(min(ts))#>>'{}' as since from usage_events`;

  const [rows] = await tx<{ usd: string | null }[]>`
    select (coalesce((select sum(cost_usd) from scene_analyses), 0)
          + coalesce((select sum(cost_usd) from costume_looks), 0))::text as usd`;

  const total = events.reduce<number | null>((sum, e) => {
    if (e.usd === null) return sum;
    return (sum ?? 0) + Number(e.usd);
  }, events.length === 0 ? null : 0);

  const onRows = rows?.usd == null ? null : Number(rows.usd);

  return {
    totalUsd: total,
    unpricedEvents: events.reduce((n, e) => n + Number(e.unpriced), 0),
    byKind: events.map((e) => ({
      kind: e.kind,
      events: Number(e.events),
      usd: e.usd === null ? null : Number(e.usd),
    })),
    recordedOnRowsUsd: onRows,
    unaccountedUsd: total === null || onRows === null
      ? null
      // Rounded at the eighth decimal: cost_usd is numeric(12,8) and float
      // subtraction otherwise reports 3e-17 as an unaccounted charge.
      : Number((total - onRows).toFixed(8)),
    since: span?.since ?? null,
  };
}
