/**
 * One interface, three adapters, and nothing above this layer knows which.
 *
 * We develop against OpenRouter and ship on Anthropic. That is a normal
 * situation and a dangerous one: the specific mistake it invites is TUNING ON
 * A MODEL WE DO NOT SHIP — a prompt shaped around one provider's quirks, a
 * schema that only ever ran against one dialect, an eval number quoted for the
 * wrong model. Every guard in this file and in the eval runner exists for that.
 *
 * The rule: NEVER HARDCODE A PROVIDER ABOVE THE ADAPTER LAYER. Anything that
 * names a model, a URL, an env var or a pricing table lives below this line.
 */

import type { EvalSceneInput, CostumeExtraction } from './eval-types.js';

export type ProviderName = 'anthropic' | 'openrouter' | 'fake';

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

/** A single scene's result: parsed, or the schema errors that stopped it. */
export type ExtractionOutcome =
  | { ok: true; value: CostumeExtraction; attempts: number }
  | { ok: false; errors: string[]; attempts: number; text: string };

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
   */
  maxRetries?: number;
  signal?: AbortSignal;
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
 * `LLM_PROVIDER` wins. Otherwise the default follows NODE_ENV: openrouter in
 * development, anthropic in production because that is what ships.
 *
 * The asymmetry is the point and it is also the hazard — a default that
 * differs between dev and prod means the thing you measured is not the thing
 * you shipped unless somebody checks. The eval prints a loud warning when its
 * last run was on a provider other than the production one.
 */
export function defaultProviderName(env: NodeJS.ProcessEnv = process.env): ProviderName {
  const explicit = env['LLM_PROVIDER'];
  if (explicit === 'anthropic' || explicit === 'openrouter' || explicit === 'fake') {
    return explicit;
  }
  return env['NODE_ENV'] === 'production' ? 'anthropic' : 'openrouter';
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
