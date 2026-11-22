/**
 * WHAT A MINUTE OF TRANSCRIPTION COSTS — Update 5, Prompt 10d, beside the
 * image cost (`images/garment-image.ts`, `imageCostUsd`).
 *
 * Read on 2026-11-22 at https://developers.openai.com/api/docs/pricing:
 * Whisper (`whisper-1`) $0.006 a minute. Priced from the seconds the service
 * reports it heard (`usage.seconds`), or the chunk's own length when it reports
 * none. A model with no price here is UNKNOWN (null), never free.
 *
 * ── WHY whisper-1, AND WHEN IT STOPS ──
 *
 * A transcript's lines are timed, so the model must return SEGMENT
 * timestamps. On 2026-11-22 the speech-to-text guide said
 * "The `timestamp_granularities[]` parameter is only supported for
 * `whisper-1`", and that whisper-1 (with gpt-4o-transcribe and the others)
 * "will shut down on February 26, 2027". So whisper-1 is the only choice
 * today, and `transcription-price.test.ts` turns red a month before that date,
 * saying to move to a model that returns segments.
 */
export const SEGMENT_MODELS = ['whisper-1'] as const;
export type SegmentModel = (typeof SEGMENT_MODELS)[number];

export const TRANSCRIBE_PRICES: Readonly<Record<SegmentModel, { perMinuteUsd: number }>> = {
  'whisper-1': { perMinuteUsd: 0.006 },
};
export const TRANSCRIBE_PRICES_VERIFIED_AT = '2026-11-22';
/** The same cadence as the other price tables (packages/llm). */
export const TRANSCRIBE_PRICE_STALE_AFTER_DAYS = 90;
/** The provider's published shutdown dates for the models above. */
export const MODEL_SHUTS_DOWN: Readonly<Record<SegmentModel, string>> = { 'whisper-1': '2027-02-26' };

export function transcriptionCostUsd(model: string, seconds: number): number | null {
  const price = (TRANSCRIBE_PRICES as Record<string, { perMinuteUsd: number } | undefined>)[model];
  if (price === undefined || !Number.isFinite(seconds) || seconds < 0) return null;
  return (seconds / 60) * price.perMinuteUsd;
}
