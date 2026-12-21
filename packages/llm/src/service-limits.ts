/**
 * THE AI SERVICE'S OWN LIMITS, READ AND SAID IN WORDS.
 *
 * A free plan on an OpenAI-compatible service (Groq, measured 22 Dec) allows a
 * fixed number of TOKENS A MINUTE and REQUESTS A DAY per model, and it refuses
 * past either:
 *
 *   413  "Request too large … on tokens per minute (TPM): Limit 8000, Requested 9134"
 *        — one request bigger than a whole minute's allowance. Waiting does not help.
 *   429  "Rate limit reached … on tokens per minute (TPM): Limit 8000, Used 7508,
 *        Requested 7472. Please try again in 52.35s." — this minute is used up.
 *   429  "… on requests per day (RPD): Limit 100, Used 100 …" — today's is.
 *
 * Measured the same day: neither refusal used up a request, and the 413 came
 * back with the request's own token count. A refusal has no answer and nothing
 * was billed, so it must never read as a bad answer, and the service's message
 * is never shown as it is — it names the account's organisation.
 *
 * Everything here is about what the SERVICE said. What a person reads is built
 * by {@link serviceLimitMessage} from the figures it gave, and from nothing else.
 */

export type ServiceLimitKind = 'too_large' | 'per_minute' | 'per_day';

export interface ServiceLimit {
  kind: ServiceLimitKind;
  /** Seconds until the service said to try again; null when it did not say. */
  retryAfterSeconds: number | null;
  /** The per-request ceiling the service named (tokens), when it named one. */
  limitTokens: number | null;
  /** What the service counted this request as (tokens), when it said. */
  requestedTokens: number | null;
  /**
   * True when NOTHING WAS SENT: an earlier answer had already said today's
   * allowance for this model is used up, so asking again could only be refused.
   */
  notSent: boolean;
  /** The plan was declared free (both prices set to 0): the words can say "free". */
  free: boolean;
}

const num = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** "52.35s", "14m24s", "1h2m3.5s", "350ms" → seconds; null when the text holds none. */
export function readDuration(text: string): number | null {
  const m = /try again in\s+((?:\d+(?:\.\d+)?(?:h|ms|m|s))+)/i.exec(text);
  if (m === null || m[1] === undefined) return null;
  let seconds = 0;
  for (const part of m[1].matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s)/g)) {
    const v = Number(part[1]);
    const unit = part[2];
    seconds += unit === 'h' ? v * 3600 : unit === 'm' ? v * 60 : unit === 'ms' ? v / 1000 : v;
  }
  return seconds;
}

/** A Retry-After header in whole seconds: a number of seconds, or an HTTP date. Null when absent or unreadable. */
export function retryAfterSeconds(header: string | null, now: number = Date.now()): number | null {
  if (header === null || header.trim() === '') return null;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds)) return seconds < 0 ? null : Math.ceil(seconds);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - now) / 1000)) : null;
}

/** The service's message, whichever shape it sent: `{error:{message}}`, `{error:"…"}`, or plain text. */
function messageOf(bodyText: string): string {
  try {
    const body = JSON.parse(bodyText) as { error?: { message?: unknown } | string; message?: unknown };
    if (typeof body.error === 'string') return body.error;
    if (body.error !== undefined && typeof body.error.message === 'string') return body.error.message;
    if (typeof body.message === 'string') return body.message;
  } catch { /* not JSON: read as text */ }
  return bodyText;
}

const PER_DAY = /per day|\b(?:RPD|TPD)\b/i;
const PER_MINUTE = /per minute|\b(?:RPM|TPM)\b/i;

/**
 * What a refusal from the service is, or null when it is not one of its limits.
 *
 * 413 is a request bigger than the service takes; 429 is an allowance used up,
 * for the minute or for the day as its message says. A 429 that names no
 * period is read by how long it asks for: more than two minutes is not "this
 * minute", and saying so would send somebody back to be refused again.
 */
export function classifyServiceLimit(
  status: number, bodyText: string, retryAfterHeader: string | null, free = false,
): ServiceLimit | null {
  if (status !== 413 && status !== 429) return null;
  const message = messageOf(bodyText);
  // The message's own "try again in 52.35s" is the finer figure; the header (seconds or a date) otherwise.
  const retryAfter = readDuration(message) ?? retryAfterSeconds(retryAfterHeader);
  const limitTokens = /\bTPM\)?:?\s*Limit\s+([\d,]+)/i.exec(message)?.[1] ?? /\bLimit\s+([\d,]+)/i.exec(message)?.[1];
  const requested = /\bRequested\s+([\d,]+)/i.exec(message)?.[1];
  const base = {
    retryAfterSeconds: retryAfter, limitTokens: num(limitTokens), requestedTokens: num(requested), notSent: false, free,
  };
  if (status === 413) return { kind: 'too_large', ...base };
  if (PER_DAY.test(message)) return { kind: 'per_day', ...base, limitTokens: null };
  if (PER_MINUTE.test(message)) return { kind: 'per_minute', ...base };
  return { kind: retryAfter !== null && retryAfter > 120 ? 'per_day' : 'per_minute', ...base, limitTokens: null };
}

/** "in 53 seconds", "in about 15 minutes", "in about 3 hours", or "later". Always rounded UP. */
export function waitWords(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'later';
  if (seconds < 90) {
    const s = Math.max(1, Math.ceil(seconds));
    return `in ${s} second${s === 1 ? '' : 's'}`;
  }
  if (seconds < 90 * 60) return `in about ${Math.ceil(seconds / 60)} minutes`;
  return `in about ${Math.ceil(seconds / 3600)} hour${Math.ceil(seconds / 3600) === 1 ? '' : 's'}`;
}

const grouped = (n: number): string => n.toLocaleString('en-GB');

/**
 * THE LINE A PERSON READS. Built from the figures the service gave and nothing
 * else — no organisation id, no upgrade link, no number it did not state.
 */
export function serviceLimitMessage(limit: ServiceLimit): string {
  const service = limit.free ? 'the free AI service' : 'the AI service';
  const Service = limit.free ? 'The free AI service' : 'The AI service';
  switch (limit.kind) {
    case 'too_large': {
      const figures = limit.limitTokens !== null && limit.requestedTokens !== null
        ? ` (it takes about ${grouped(limit.limitTokens)} tokens a request; this was about ${grouped(limit.requestedTokens)})`
        : '';
      return `This is too long for ${service} to read in one request${figures}. Nothing was spent. Make it shorter and try again.`;
    }
    case 'per_minute':
      return `${Service}'s allowance for this minute is used up, so this was not answered and nothing was spent. Try again ${waitWords(limit.retryAfterSeconds ?? 60)}.`;
    case 'per_day':
      return `${Service}'s daily allowance is used up, so this was not answered and nothing was spent. Try again ${waitWords(limit.retryAfterSeconds)}.`;
  }
}

/** The status a route answers a limit with: 413 for too large, 429 for an allowance used up. */
export function serviceLimitStatus(limit: ServiceLimit): 413 | 429 {
  return limit.kind === 'too_large' ? 413 : 429;
}

/* ── today's allowance, remembered per model ─────────────────────────────── */

/**
 * WHEN A MODEL'S DAILY ALLOWANCE IS KNOWN TO BE USED UP, per model, this
 * process. A run of 55 scenes that meets "requests per day" at scene 40 must
 * not send the other 15 to be refused one by one: each would wait, be
 * refused, and say the same thing. The time is the service's own "try again
 * in"; with none given, a minute, so a missing figure cannot shut a model off.
 */
const exhaustedUntil = new Map<string, number>();

export function noteDailyLimit(model: string, retryAfterSeconds: number | null, now = Date.now()): void {
  const seconds = retryAfterSeconds === null ? 60 : Math.max(1, retryAfterSeconds);
  exhaustedUntil.set(model, now + seconds * 1000);
}

/** The per-day limit still standing for this model, as one that sent nothing; null when there is none. */
export function standingDailyLimit(model: string, free: boolean, now = Date.now()): ServiceLimit | null {
  const until = exhaustedUntil.get(model);
  if (until === undefined) return null;
  if (now >= until) { exhaustedUntil.delete(model); return null; }
  return {
    kind: 'per_day', retryAfterSeconds: Math.ceil((until - now) / 1000), limitTokens: null, requestedTokens: null,
    notSent: true, free,
  };
}

/** For tests: forget every remembered limit. */
export function resetServiceLimits(): void {
  exhaustedUntil.clear();
  allowances.clear();
}

/**
 * WHAT THE SERVICE LAST SAID IS LEFT, per model — read from the
 * `x-ratelimit-*` headers of its last answer, with the time it was read. A
 * screen may show it as "N of M requests left today, as of HH:MM"; it is never
 * a forecast, and it is null until the service has answered once.
 */
export interface Allowance {
  model: string;
  requestsLimit: number | null;
  requestsRemaining: number | null;
  tokensLimit: number | null;
  tokensRemaining: number | null;
  /** ISO time the headers were read. */
  readAt: string;
}

const allowances = new Map<string, Allowance>();

export function observeAllowance(model: string, headers: { get(name: string): string | null }, now = new Date()): void {
  const read = (name: string): number | null => num(headers.get(name) ?? undefined);
  const a: Allowance = {
    model,
    requestsLimit: read('x-ratelimit-limit-requests'),
    requestsRemaining: read('x-ratelimit-remaining-requests'),
    tokensLimit: read('x-ratelimit-limit-tokens'),
    tokensRemaining: read('x-ratelimit-remaining-tokens'),
    readAt: now.toISOString(),
  };
  if (a.requestsLimit === null && a.requestsRemaining === null && a.tokensLimit === null) return;
  allowances.set(model, a);
}

export function lastAllowance(model: string): Allowance | null {
  return allowances.get(model) ?? null;
}

/* ── how big a request may be ────────────────────────────────────────────── */

/**
 * TOKENS, ESTIMATED HIGH, FOR SIZING A REQUEST TO FIT — never for a bill.
 *
 * Measured on 22 Dec against the service's own counts (`prompt_tokens`, and the
 * "Requested N" of a free 413):
 *
 *   a mood/brief prompt with its schema, English   4.07 characters a token
 *   screenplay text, English                        5.12
 *   Hindi in Devanagari (synthetic)                  2.66 over all characters
 *
 * So 3.5 characters a token for ASCII and 2 for anything else over-estimates
 * every one of them (by 16%, 46% and 21%), and a chat request's own framing
 * adds about 80 tokens (a 30-character question was 78). Over-estimating costs
 * some of what one request could have read; under-estimating costs a refusal.
 */
export const ASCII_CHARS_PER_TOKEN = 3.5;
export const OTHER_CHARS_PER_TOKEN = 2;
export const REQUEST_FRAME_TOKENS = 100;

export function estimateRequestTokens(...texts: readonly string[]): number {
  let ascii = 0;
  let other = 0;
  for (const t of texts) {
    for (let i = 0; i < t.length; i += 1) {
      const c = t.charCodeAt(i);
      if (c < 128) ascii += 1;
      else if (c < 0xd800 || c > 0xdbff) other += 1; // a surrogate pair is one character
    }
  }
  return Math.ceil(ascii / ASCII_CHARS_PER_TOKEN + other / OTHER_CHARS_PER_TOKEN);
}

/** Characters of text that fit in `tokens`, at the ASCII rate — the most a budget can hold, for cutting a text to it. */
export function charsForTokens(tokens: number, text?: string): number {
  if (tokens <= 0) return 0;
  if (text === undefined) return Math.floor(tokens * ASCII_CHARS_PER_TOKEN);
  // Walk the text: the cut is where the estimate reaches the budget, so a non-English text is cut shorter.
  let used = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    used += c < 128 ? 1 / ASCII_CHARS_PER_TOKEN : c >= 0xdc00 && c <= 0xdfff ? 0 : 1 / OTHER_CHARS_PER_TOKEN;
    if (used > tokens) return i;
  }
  return text.length;
}

/**
 * THE MOST ONE REQUEST MAY ASK FOR — input estimated high, plus the output it
 * reserves — or null for no limit.
 *
 * Only the compatible service has one by default: it is how the product is
 * tried on a free key, and the free plan measured on 22 Dec takes 8,000 tokens
 * a minute per model. 7,000 leaves an eighth for the estimate to be wrong in.
 * `LLM_REQUEST_TOKEN_BUDGET` sets another figure (a paid plan's), and `none`
 * removes it. Anthropic and the fake have none: their sizes are unchanged.
 */
export const COMPAT_REQUEST_TOKEN_BUDGET = 7_000;

export function requestTokenBudgetFor(provider: 'anthropic' | 'compat' | 'fake', env: NodeJS.ProcessEnv = process.env): number | null {
  if (provider !== 'compat') return null;
  const raw = (env['LLM_REQUEST_TOKEN_BUDGET'] ?? '').trim();
  if (raw === '') return COMPAT_REQUEST_TOKEN_BUDGET;
  if (raw.toLowerCase() === 'none') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : COMPAT_REQUEST_TOKEN_BUDGET;
}

/**
 * THE MOST PICTURES ONE REQUEST MAY CARRY, or null for no limit.
 *
 * A model that reads pictures has a count of its own, apart from tokens.
 * Measured 22 Dec on the compatible service's vision model: five frames that
 * fitted the token budget were refused outright, with a 400 saying the model
 * "supports up to 3 images". So the compatible service sends 3 by default;
 * `LLM_VISION_MAX_IMAGES` sets another figure (another model's), and `none`
 * removes it. Anthropic and the fake have none.
 */
export const COMPAT_IMAGES_PER_REQUEST = 3;

export function imagesPerRequestFor(provider: 'anthropic' | 'compat' | 'fake', env: NodeJS.ProcessEnv = process.env): number | null {
  if (provider !== 'compat') return null;
  const raw = (env['LLM_VISION_MAX_IMAGES'] ?? '').trim();
  if (raw === '') return COMPAT_IMAGES_PER_REQUEST;
  if (raw.toLowerCase() === 'none') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : COMPAT_IMAGES_PER_REQUEST;
}
