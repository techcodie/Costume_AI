/**
 * Per-provider request pacing, in one place.
 *
 * PACING IS NOT BACKOFF. Backoff reacts to a 429; pacing avoids provoking one.
 * The eval's first real run learned this the expensive way: 56 requests fired
 * as fast as the loop would go tripped a free-tier quota in three seconds,
 * every throttled scene came back empty, and the report rendered 49 rate limits
 * as "schema validity 0.125". (That was on a provider since removed; the lesson
 * outlived it and every adapter is paced now.)
 *
 * MODULE-SCOPED PER PROVIDER, and that detail is load-bearing. A rate limit is
 * a property of the KEY across the whole process, so the clock tracking it has
 * to be too. The first fix put the clock inside extract(), which the eval calls
 * once per scene — it reset every scene and paced nothing at all.
 */

import type { ProviderName } from './provider.js';

/**
 * Derive an interval from BOTH published limits and take the stricter.
 *
 * A request cap and a token cap bind at different batch sizes, and copying one
 * provider's interval to another is how you end up paced against a limit that
 * does not exist. OpenRouter's 3.5s came from a 20 RPM request cap; a
 * token-limited provider would need a different number entirely.
 */
function derive(rpm: number, tpm: number, tokensPerCall: number): number {
  const byRequests = 60_000 / rpm;
  const byTokens = (60_000 * tokensPerCall) / tpm;
  return Math.ceil(Math.max(byRequests, byTokens));
}

/**
 * Tokens in one batch-of-8 call, MEASURED.
 *
 * From the clean Nemotron runs: 38,313 total tokens over 81 scenes at batch 8,
 * which is 11 calls — about 3,500 tokens per call. Budgeted at 8,000 because
 * prompt v3 is longer than the v2 that produced the measurement and the real
 * cohort's scenes are the longest in the set. Over-estimating costs seconds;
 * under-estimating costs a 429.
 *
 * Kept for {@link derive}: any token-limited provider added later needs it.
 */
const TOKENS_PER_BATCH_CALL = 8_000;

/** Documented free-tier limits, and the interval that stays under them. */
const DEFAULTS: Record<ProviderName, number> = {
  // No published free tier; paced gently until we have measured one.
  anthropic: 1_000,
  // 20 RPM is the documented ceiling, so 3s is the floor. 3.5s leaves headroom
  // for clock skew and for a retry landing inside the same window.
  openrouter: 3_500,
  fake: 0,
};

const ENV_OVERRIDE: Record<ProviderName, string> = {
  anthropic: 'ANTHROPIC_MIN_INTERVAL_MS',
  openrouter: 'OPENROUTER_MIN_INTERVAL_MS',
  fake: 'FAKE_MIN_INTERVAL_MS',
};

/** Applies to every provider unless a per-provider override is set. */
const GLOBAL_OVERRIDE = 'LLM_MIN_INTERVAL_MS';

const lastRequestAt = new Map<ProviderName, number>();

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function minInterval(provider: ProviderName): number {
  // Per-provider override wins over the global one, which wins over the
  // derived default.
  for (const name of [ENV_OVERRIDE[provider], GLOBAL_OVERRIDE]) {
    const raw = process.env[name];
    const parsed = raw === undefined ? NaN : Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return DEFAULTS[provider];
}

/** How the active provider's interval was arrived at, for the run header. */
export function pacingDerivation(provider: ProviderName): string {
  if (provider === 'openrouter') {
    return `openrouter: 20 RPM -> ${(60_000 / 20).toFixed(0)}ms floor; ${DEFAULTS.openrouter}ms used, for clock skew`;
  }
  if (provider === 'anthropic') return 'anthropic: no published free tier; paced gently at 1000ms';
  return `${provider}: ${DEFAULTS[provider]}ms`;
}

/** Wait until this provider is allowed another request. */
export async function pace(provider: ProviderName): Promise<void> {
  const interval = minInterval(provider);
  if (interval <= 0) return;
  const wait = (lastRequestAt.get(provider) ?? 0) + interval - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(provider, Date.now());
}

export { sleep };

/** Backoff ladder for 429 and 5xx, shared by every adapter. */
export const BACKOFF_MS = [1_000, 4_000, 12_000, 30_000];

/** How long to wait after a throttle, honouring Retry-After when sent. */
export function backoffFor(attemptsSoFar: number, retryAfterHeader: string | null): number {
  const suggested = retryAfterHeader === null ? NaN : Number(retryAfterHeader) * 1000;
  if (Number.isFinite(suggested) && suggested > 0) return suggested;
  return BACKOFF_MS[Math.min(attemptsSoFar, BACKOFF_MS.length - 1)] ?? 30_000;
}
