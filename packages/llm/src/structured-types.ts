/**
 * The shapes one structured call takes and gives back, whichever service
 * answers it. Here rather than in an adapter so that no adapter imports
 * another's file to describe its own result.
 */
import type { ServiceLimit } from './service-limits.js';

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
   * Set when the SERVICE refused for one of its limits (too large, the minute's
   * or the day's allowance used up) before any model read the request. Then
   * nothing was produced or billed, `providerError` is the sentence a person
   * reads, and a route answers it as a limit. Kept apart from an unusable
   * answer because the remedy is different: waiting, or asking less — not
   * asking again at once. See service-limits.ts.
   */
  limit?: ServiceLimit;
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
