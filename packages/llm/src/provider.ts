/**
 * One interface, a few adapters, and nothing above this layer knows which.
 *
 * We test against OpenAI and ship on Anthropic. That is a normal situation and
 * a dangerous one: the specific mistake it invites is TUNING ON A MODEL WE DO
 * NOT SHIP — a prompt shaped around one provider's quirks, a schema that only
 * ever ran against one dialect, an eval number quoted for the wrong model.
 * Every guard in this file and in the eval runner exists for that.
 *
 * The rule: NEVER HARDCODE A PROVIDER ABOVE THE ADAPTER LAYER. Anything that
 * names a model, a URL, an env var or a pricing table lives below this line.
 */

import type { EvalSceneInput, CostumeExtraction } from './eval-types.js';

/**
 * `anthropic` ships. `openai` is what we currently test against. `compat` is
 * any service that speaks OpenAI's chat completions at a base URL of its own —
 * Groq, Google Gemini's OpenAI endpoint, OpenRouter, xAI — configured wholly
 * by LLM_BASE_URL, LLM_MODEL and LLM_API_KEY (providers/compat.ts). `fake` is
 * the test double and is NOT a vendor — it exists so everything above the
 * adapter layer is testable with no key and no network.
 */
export type ProviderName = 'anthropic' | 'openai' | 'compat' | 'fake';

/**
 * Every provider name, as VALUES rather than as a type.
 *
 * The union vanishes at runtime, so anything that must hold for EVERY provider
 * — "each one has a redaction test", "each one has a pacing entry" — needs a
 * list it can iterate. Built from a `Record<ProviderName, true>` so that adding
 * a member to the union without adding it here is a COMPILE error: a coverage
 * check driven by a hand-maintained array silently stops covering the thing
 * you just added, which is the failure it exists to prevent.
 */
const PROVIDER_NAMES: Record<ProviderName, true> = { anthropic: true, openai: true, compat: true, fake: true };
export const ALL_PROVIDER_NAMES = Object.keys(PROVIDER_NAMES) as ProviderName[];

/** Everything a run needs to be reproducible and attributable. */
export interface ProviderResult {
  /** One entry per scene, in the order given. Null where the call failed. */
  data: (ExtractionOutcome | null)[];
  usage: { inputTokens: number; outputTokens: number };
  /**
   * USD for this call, or NULL when it cannot be computed.
   *
   * `0` and `null` are different facts and must never collapse into each
   * other. `0` means a run that genuinely cost nothing — a free tier, or the
   * fake provider. `null` means the model id is absent from the adapter's
   * pricing table and the provider did not report a cost, so nobody knows what
   * it cost.
   *
   * The previous `?? { input: 0, output: 0 }` fallback made a typo'd model id
   * report $0.0000, which is indistinguishable from a free-tier run at a
   * glance and is exactly the plausible-looking number this project keeps
   * catching. A cost nobody can compute has to LOOK like one.
   */
  costUsd: number | null;
  latencyMs: number;
  /** Raw provider payloads, kept for debugging a bad extraction. */
  raw: unknown[];
}

/**
 * What actually ran, per scene.
 *
 * ── RESOLVED, NOT REQUESTED, AND THAT IS THE WHOLE POINT ──
 *
 * `architecture.md`'s "Config is part of the surface" exists because a removed
 * provider stayed reachable through a model id in a local `.env`, the
 * replacement was a router, and the result was attributed to the wrong model.
 * The conclusion it draws: "Log what actually ran, not what was asked for. The
 * gap between the two is where this class of error lives."
 *
 * ESCALATION OPENS THAT GAP INSIDE A SINGLE RUN. Before it, one model per run
 * was true, so `provider.modelFor(options)` — the REQUESTED model — was also
 * the resolved one, and recording either was the same act. With escalation a
 * run can span two models, and a scene repaired on Sonnet but attributed to
 * Haiku is precisely the error above, in our own code, on a number somebody
 * would quote.
 *
 * So the model travels with the OUTCOME rather than with the run. Required
 * rather than optional: an optional field gets left unset at the one call site
 * nobody thought about, and that site is then silently attributed to the
 * default — which is the failure this is here to prevent.
 */
export interface OutcomeProvenance {
  /**
   * The model that produced this outcome — what the adapter actually sent,
   * after defaults, env overrides and escalation.
   */
  model: string;
  /**
   * True when this scene was retried on the escalation tier rather than on the
   * primary model.
   *
   * A SEPARATE FACT FROM `attempts`. `attempts: 2` says a repair happened; this
   * says the repair changed model. A provider with no escalation tier repairs
   * on its primary model and reports `attempts: 2, escalated: false`, which is
   * the honest reading rather than a degraded one.
   */
  escalated: boolean;
}

/** A single scene's result: parsed, or the schema errors that stopped it. */
export type ExtractionOutcome =
  | ({ ok: true; value: CostumeExtraction; attempts: number } & OutcomeProvenance)
  | ({ ok: false; errors: string[]; attempts: number; text: string } & OutcomeProvenance);

export interface ExtractOptions {
  /** Model id. Recorded in the results so a number is attributable. */
  model?: string;
  /**
   * How many scenes go in one call.
   *
   * DEFAULT 8, because that is the shape that ships: a cached prompt prefix
   * amortised across a batch. One-per-call was never the design and it burns
   * 56 requests against a 20/day quota.
   *
   * 1 is the ISOLATION CONTROL — no scene can be influenced by its neighbours.
   * Both modes matter and every result records which produced it.
   */
  batchSize?: number;
  /** Bumped whenever the prompt text changes. Recorded alongside the model. */
  promptVersion: string;
  /**
   * Retries on a schema failure. DEFAULT 0, deliberately.
   *
   * The eval reports schema validity ON FIRST ATTEMPT, because a provider that
   * needs two goes to produce valid JSON costs twice as much and fails twice as
   * often in production, and a retried success hides both.
   *
   * ⚠ READ BY NOTHING, AS OF 2026-10-05. Found while building escalation and
   * reported rather than changed: `runBatched` repairs a failed scene
   * unconditionally and never consults this value, so setting it to 0 or to 5
   * has identical behaviour. The first-attempt accounting the comment above
   * describes is real, but it is enforced by `ExtractionOutcome.attempts`, not
   * by this option.
   *
   * NOT WIRED UP HERE ON PURPOSE. Making the repair conditional would change
   * existing behaviour for every caller — fewer repairs means more recorded
   * failures — and that is a quality decision for the package owner rather than
   * a side effect of adding escalation. Left as a finding; see
   * docs/llm-layer-2026-10-05.md §4.
   */
  maxRetries?: number;
  /**
   * Escalate a failed scene's ONE repair attempt to the adapter's higher tier.
   * Default TRUE, which is what `architecture.md` §4.1 and §4.3 describe.
   *
   * ── WHY ON BY DEFAULT IS SAFE HERE, WHICH IS NOT OBVIOUS ──
   *
   * The money rule in this repo is FAIL CLOSED, and a flag that silently routes
   * to a dearer model looks exactly like the kind of default that rule forbids.
   * It is admissible for one structural reason: ESCALATION ADDS NO CALLS. The
   * repair call already happens today, unconditionally, on every failed scene.
   * Escalation changes the MODEL of a call that was already going to be made.
   *
   * So the cost delta is bounded by (scenes repaired) x (tier difference), not
   * by the size of the run — and at the ≥0.99 first-attempt validity §6.2
   * targets, scenes repaired is ~1% of the script. A run where it is much more
   * than that is a run whose escalation rate is screaming, which is the signal
   * `BatchRunResult.escalationRate` exists to carry.
   *
   * Set FALSE to hold a run on one model: the isolation control for comparing
   * tiers, and the setting to reach for if a bill ever surprises anybody.
   */
  escalateOnValidationFailure?: boolean;
  signal?: AbortSignal;
  /**
   * Called after each batch completes. THROWING ABORTS THE RUN.
   *
   * How `--max-cost` stops a run mid-flight. Deliberately a hook rather than a
   * cost figure passed down: the batching engine must not learn what a dollar
   * is, or every adapter would need its own copy of the ceiling logic and the
   * copies would drift. It knows only that something may object between
   * batches.
   */
  onBatchComplete?: () => void;
}

export interface LlmProvider {
  readonly name: ProviderName;
  /** The model this adapter will actually call, after defaults. */
  modelFor(options: ExtractOptions): string;
  extract(scenes: EvalSceneInput[], options: ExtractOptions): Promise<ProviderResult>;
}

/**
 * Which provider to use.
 *
 * `LLM_PROVIDER` wins. Otherwise: `anthropic` in production because that is
 * what ships, and `fake` everywhere else.
 *
 * ── THE DEV DEFAULT IS `fake`, AND IT IS A MONEY DECISION ──
 *
 * A forgotten `LLM_PROVIDER` must never bill anybody. The total budget for
 * this work is single-digit dollars, so an unset variable that quietly picks a
 * paid vendor is not a mild default — it is an unbounded one. Same principle
 * as "an unknown model id is cost UNKNOWN, never cost zero": fail closed on
 * money, because spending is the irreversible direction.
 *
 * THE OBJECTION, ANSWERED. Silent fake data is its own hazard, and this
 * project has already been burned by provider failures masquerading as model
 * quality. So a fake run is made incapable of passing for a real one: the
 * report leads with the provider, every persisted result carries
 * `provider: "fake"`, the spend ledger refuses to record it, and the quality
 * metrics only print under a header stating that they measure nothing. A
 * mislabelled run is recoverable; an unintended invoice is not.
 */
export function defaultProviderName(env: NodeJS.ProcessEnv = process.env): ProviderName {
  const explicit = env['LLM_PROVIDER'];
  if (explicit === 'anthropic' || explicit === 'openai' || explicit === 'compat' || explicit === 'fake') {
    return explicit;
  }
  return env['NODE_ENV'] === 'production' ? 'anthropic' : 'fake';
}

/**
 * Which provider writes the script breakdown: heading hints, moods and briefs, looks, garment choices.
 *
 * BREAKDOWN_PROVIDER=openai moves those to OpenAI and nothing else, so Ask, research and Video Analysis
 * stay on LLM_PROVIDER. Any other value, or none, follows LLM_PROVIDER: a mistyped one must never bill anybody.
 */
export function breakdownProviderName(env: NodeJS.ProcessEnv = process.env): ProviderName {
  return env['BREAKDOWN_PROVIDER']?.trim() === 'openai' ? 'openai' : defaultProviderName(env);
}

/** The provider we ship. Everything else is a test bench. */
export const PRODUCTION_PROVIDER: ProviderName = 'anthropic';

/** Raised when an adapter cannot run at all — no key, bad model, network. */
export class ProviderUnavailableError extends Error {
  readonly provider: ProviderName;
  constructor(provider: ProviderName, message: string) {
    super(message);
    this.name = 'ProviderUnavailableError';
    this.provider = provider;
  }
}
