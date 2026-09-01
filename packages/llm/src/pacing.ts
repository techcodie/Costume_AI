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
 * does not exist. A provider capped at 20 requests per minute needs 3s between
 * calls and does not care how large they are; a provider capped on tokens per
 * minute needs an interval that grows with batch size and does not care how
 * many calls you make. Take the stricter of the two, per provider, always.
 */
function derive(rpm: number, tpm: number, tokensPerCall: number): number {
  const byRequests = 60_000 / rpm;
  const byTokens = (60_000 * tokensPerCall) / tpm;
  return Math.ceil(Math.max(byRequests, byTokens));
}

/**
 * Tokens in one batch-of-8 call, MEASURED.
 *
 * 38,313 total tokens over 81 scenes at batch 8 — 11 calls, about 3,500 tokens
 * each. That measurement came from a run on a provider since removed, on
 * prompt v2; it is kept because the QUANTITY is a property of our prompt and
 * our scenes, not of whoever served it. Budgeted at 8,000 rather than 3,500
 * because prompt v3 is longer than the v2 that produced the number and the real
 * cohort holds the longest scenes in the set. Over-estimating costs seconds;
 * under-estimating costs a 429.
 *
 * Kept for {@link derive}: any token-limited provider added later needs it.
 */
const TOKENS_PER_BATCH_CALL = 8_000;

/** Documented rate limits, and the interval that stays under them. */
const DEFAULTS: Record<ProviderName, number> = {
  // No published free tier; paced gently until we have measured one.
  anthropic: 1_000,
  /*
   * READ FROM THE HEADERS on 2026-09-01, not from documentation:
   *
   *   x-ratelimit-limit-requests   500       (reset 120ms)
   *   x-ratelimit-limit-tokens     200000    (reset 0s)
   *
   * A LIMIT READ ONCE IS A FACT WITH AN EXPIRY. Tiers move with spend and
   * OpenAI changes them without notice, so this is what the account returned on
   * that date and is not a standing guarantee. Re-read the headers before
   * relying on it.
   *
   * 1000ms gives 60 RPM against a 500 ceiling — 12% — so REQUESTS ARE NOT THE
   * BINDING CONSTRAINT AND NEITHER IS THE INTERVAL. At the measured 1,949
   * tokens per scene, 200k TPM allows ~102 scenes/min while 500 RPM allows 500:
   * TOKENS BIND, by roughly five to one.
   *
   * Which makes this gate a PROXY. It counts requests; the constraint is
   * tokens. Today the spread is narrow (1,371 to 1,841 input) because the
   * system prompt is ~1,044 of every call, so requests and tokens move together
   * and the proxy looks safe. A montage-heavy scene triples the body and the
   * two come apart — same request rate, far more tokens. Same defect class as
   * `paginationKnown` and the old `bodyColumn`: correct until the proxy and the
   * premise diverge, and then wrong without warning.
   *
   * Not fixed here. Recorded so the next person does not read 1000ms as a
   * token-aware limit.
   */
  openai: 1_000,
  fake: 0,
};

const ENV_OVERRIDE: Record<ProviderName, string> = {
  anthropic: 'ANTHROPIC_MIN_INTERVAL_MS',
  openai: 'OPENAI_MIN_INTERVAL_MS',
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

/**
 * How the active provider's interval was arrived at, for the run header.
 *
 * Exhaustive over ProviderName on purpose. Adding a provider without saying
 * where its interval came from is how one provider's number gets copied onto
 * another's limits, which is the mistake {@link derive} exists to prevent.
 */
export function pacingDerivation(provider: ProviderName): string {
  switch (provider) {
    case 'anthropic':
      return `anthropic: no published free tier; paced gently at ${DEFAULTS.anthropic}ms`;
    case 'openai':
      return `openai: 500 RPM / 200k TPM read 2026-09-01; tokens bind, not requests; `
        + `${DEFAULTS.openai}ms interval used`;
    case 'fake':
      return 'fake: no network, no pacing';
  }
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
