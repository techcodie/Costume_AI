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
  /*
   * NOT MEASURED: one base URL can be any of several services, each with its
   * own free-tier limits (Groq's are per model and per minute; Gemini's free
   * tier is tighter still). 2000ms is 30 requests a minute, under the common
   * free-tier request caps; COMPAT_MIN_INTERVAL_MS overrides it for a service
   * whose headers say otherwise. Only the batch extraction is paced — a person
   * waiting on a reply is not, as with Anthropic's structured calls — and a 429
   * backs off on the shared ladder either way.
   */
  compat: 2_000,
  fake: 0,
};

const ENV_OVERRIDE: Record<ProviderName, string> = {
  anthropic: 'ANTHROPIC_MIN_INTERVAL_MS',
  openai: 'OPENAI_MIN_INTERVAL_MS',
  compat: 'COMPAT_MIN_INTERVAL_MS',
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
    case 'compat':
      return `compat: an OpenAI-compatible service, limits not measured; ${DEFAULTS.compat}ms interval `
        + '(30 requests a minute) unless COMPAT_MIN_INTERVAL_MS says otherwise';
    case 'fake':
      return 'fake: no network, no pacing';
  }
}

/**
 * ── MEASURED INPUTS FOR THE CONCURRENCY CEILING ──
 *
 * Every figure here was measured, and each names where it came from, because
 * the derived limit is only as honest as its inputs.
 */

/** Read from `x-ratelimit-limit-tokens` on 2026-09-01. Expires — see DEFAULTS. */
const OPENAI_TPM = 200_000;

/**
 * Tokens one scene costs, input + output, MEASURED over 197 real calls
 * (`scene_analyses`, gpt-5-nano, prompt v6, 2026-08-17..19):
 * 353,135 in + 30,722 out over 197 = 1,949.
 */
const TOKENS_PER_SCENE = 1_949;

/**
 * p50 latency of one call, from the same 197 rows: 2,081ms (avg 2,289,
 * min 1,984, max 2,571).
 */
const SCENE_LATENCY_MS = 2_081;

/**
 * HOW MANY CALLS MAY BE IN FLIGHT, DERIVED — never a literal.
 *
 * The constraint is TOKENS, not requests: 200k TPM allows ~102 scenes/min while
 * 500 RPM allows 500, so tokens bind by roughly five to one. One worker at
 * 2.08s/call delivers ~28.8 scenes/min, so the number of workers that saturates
 * the token ceiling without exceeding it is
 *
 *     floor( (TPM / tokensPerScene) / (60_000 / latencyMs) )
 *
 * FLOOR, NOT ROUND. Rounding up would put us above the measured ceiling by
 * design and rely on 429 handling to absorb it every run; flooring stays under
 * it and leaves the retry path for genuine variance — a long scene, a slow
 * response, another process sharing the key.
 *
 * This still counts REQUESTS against a limit measured in TOKENS, which is a
 * proxy. It holds while per-scene tokens stay near 1,949; a montage-heavy
 * script with much longer scenes would exceed the ceiling at the same
 * concurrency. That is why the 429 path is part of this change and not an
 * afterthought: the proxy is allowed to be wrong, but not allowed to fail hard.
 */
export function concurrencyFor(provider: ProviderName): number {
  if (provider !== 'openai') return 1;
  const override = Number(process.env['LLM_MAX_CONCURRENCY'] ?? '');
  if (Number.isInteger(override) && override > 0) return override;
  const scenesPerMinuteAllowed = OPENAI_TPM / TOKENS_PER_SCENE;
  const scenesPerMinutePerWorker = 60_000 / SCENE_LATENCY_MS;
  return Math.max(1, Math.floor(scenesPerMinuteAllowed / scenesPerMinutePerWorker));
}

/**
 * A COUNTING SEMAPHORE, per provider. Not a queue and not a token bucket.
 *
 * The rate limit is a property of the KEY across the whole process, so the
 * gate has to be module-scoped for the same reason `lastRequestAt` is — a
 * limiter constructed per call would limit nothing, which is the bug the
 * pacing clock already made once.
 */
const inFlight = new Map<ProviderName, number>();
const waiting = new Map<ProviderName, (() => void)[]>();

/** Take a slot, waiting if the provider is at its ceiling. */
export async function acquire(provider: ProviderName): Promise<void> {
  const limit = concurrencyFor(provider);
  const current = inFlight.get(provider) ?? 0;
  if (current < limit) {
    inFlight.set(provider, current + 1);
    return;
  }
  await new Promise<void>((resolve) => {
    waiting.set(provider, [...(waiting.get(provider) ?? []), resolve]);
  });
}

/**
 * Give the slot back. ALWAYS from a `finally` — a slot leaked on a throw
 * lowers the ceiling for the rest of the process, silently, and the symptom is
 * a run that gets slower the more it fails.
 */
export function release(provider: ProviderName): void {
  const queue = waiting.get(provider) ?? [];
  const next = queue.shift();
  waiting.set(provider, queue);
  if (next !== undefined) {
    next();
    return;
  }
  inFlight.set(provider, Math.max(0, (inFlight.get(provider) ?? 1) - 1));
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

/**
 * HOW MANY TIMES THE PROVIDER THROTTLED US, this process.
 *
 * Counted because a 429 that SUCCEEDS ON RETRY is invisible everywhere else:
 * `providerFailures` records only calls that exhausted their attempts, so a run
 * could be throttled repeatedly, absorb it, and report clean. That is the
 * number that says whether the derived concurrency is actually under the
 * ceiling or merely surviving it.
 */
const throttleCount = new Map<ProviderName, number>();

export function recordThrottle(provider: ProviderName): void {
  throttleCount.set(provider, (throttleCount.get(provider) ?? 0) + 1);
}

export function throttlesSoFar(provider: ProviderName): number {
  return throttleCount.get(provider) ?? 0;
}

/** Backoff ladder for 429 and 5xx, shared by every adapter. */
export const BACKOFF_MS = [1_000, 4_000, 12_000, 30_000];

/** How long to wait after a throttle, honouring Retry-After when sent. */
export function backoffFor(attemptsSoFar: number, retryAfterHeader: string | null): number {
  const ladder = BACKOFF_MS[Math.min(attemptsSoFar, BACKOFF_MS.length - 1)] ?? 30_000;
  const suggested = retryAfterHeader === null ? NaN : Number(retryAfterHeader) * 1000;

  /*
   * ── RETRY-AFTER IS A MINIMUM, NOT AN INSTRUCTION ──
   *
   * This used to RETURN the header verbatim, which is wrong in two ways at
   * once. It can be SHORTER than our own ladder on a later attempt, so a
   * repeatedly throttled call would retry sooner each time it failed — backing
   * OFF is the whole point. And it is the same value for every caller, so with
   * concurrency > 1 every throttled worker wakes in the same millisecond and
   * hits the limit together. A thundering herd is how one 429 becomes four.
   *
   * So: take the larger of the header and the ladder, then JITTER.
   *
   * Jitter is full-range on the interval above the floor rather than a small
   * wobble — the point is to decorrelate workers that failed simultaneously,
   * and a ±10% jitter on identical values leaves them still bunched.
   */
  const floor = Number.isFinite(suggested) && suggested > 0
    ? Math.max(suggested, ladder)
    : ladder;
  return Math.ceil(floor + Math.random() * floor * 0.5);
}
