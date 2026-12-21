/**
 * The shapes one structured call takes and gives back, whichever service
 * answers it. Here rather than in an adapter so that no adapter imports
 * another's file to describe its own result.
 */

/** The services a structured call can be answered by. `fake` is the test double. */
export type StructuredProvider = 'anthropic' | 'compat' | 'fake';

export interface StructuredCallResult {
  /** The parsed answer, or null when there is none to read (see providerError). */
  json: unknown | null;
  inputTokens: number;
  outputTokens: number;
  /** USD; NULL is UNKNOWN (no price on file), never zero. The fake reports 0. */
  costUsd: number | null;
  /** The model that answered, as the response names it; `fake` for the fake. */
  model: string;
  provider: StructuredProvider;
  /** Set when there is no usable answer. `refusal` and `max_tokens` were billed. */
  providerError?: string;
  /**
   * Set, with `providerError`, when the SERVICE refused for a limit of its own
   * before any model read the request: nothing was produced and nothing
   * billed. Kept apart from an unusable answer because the remedy is
   * different: waiting, not asking again at once.
   */
  limited?: ServiceLimit;
}

/** A service's refusal on a limit of its own. */
export interface ServiceLimit {
  /**
   * `rate`: too many tokens or requests for now (HTTP 429), so it can pass.
   * `size`: this one request is more than the service takes (HTTP 413) — on
   * Groq's free plan, more than a minute's 8,000 tokens with the answer
   * allowance counted in — so asking again unchanged is refused again.
   */
  kind: 'rate' | 'size';
  /** The service's own Retry-After, in whole seconds, when it sent one. */
  retryAfterSeconds: number | null;
}

/**
 * A picture sent with a structured call, for a model that can read one.
 *
 * `label` is said in the message just before the picture, so an answer can
 * name which picture it is about by the label rather than by its position —
 * a position is what a model miscounts, and it cannot be checked afterwards.
 */
export interface InputImage {
  label: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  /** The picture's bytes, base64. */
  base64: string;
}
