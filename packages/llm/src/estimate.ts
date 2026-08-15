/**
 * Token estimation for `--dry-run`. NO TOKENIZER, DELIBERATELY.
 *
 * ── WHY NOT js-tiktoken ──
 *
 * It is EXACT for o200k_base and WRONG for Anthropic, which is the provider we
 * ship. Vendoring it would produce "1,203,441 input tokens (exact)" — a number
 * that is precise for the provider we are leaving and silently off for the one
 * we are keeping. This repo has that scar already: a PARSER_VERSION that never
 * moved was worse than no version, because it actively asserted freshness. A
 * precise-looking token count with the same property is the same lie in better
 * manners.
 *
 * So: a character ratio, CALIBRATED against a real recorded run, and printed
 * with a band wide enough to be honest about what it does not know.
 *
 * ── TWO DIFFERENT ERROR BARS, AND THEY MUST NOT BE CONFLATED ──
 *
 *   SELF-CONSISTENCY (±5%, ASSERTED IN A TEST). The estimator against the data
 *   it was derived from. A regression test: if someone changes the ratio or the
 *   prompt and this drifts, the test fails. Tight, and legitimately tight.
 *
 *   REAL UNCERTAINTY (±10%, PRINTED). Narrowed from ±15% once the calibration
 *   moved to a direct o200k_base measurement — the band existed to cover a
 *   cross-tokenizer guess, and that guess is gone. It is not narrower still
 *   because eight scenes in one call is thin evidence for an eleven-call run.
 *
 * The printed band is the wider one. Letting the tight test number leak into
 * the user-facing string would advertise a confidence nobody has earned.
 */

/**
 * Characters per token, BIASED TO OVER-PREDICT COST.
 *
 * DERIVED FROM: test/eval/calibration/openai-calibration.json — a DIRECT
 * measurement of real `prompt_tokens` on o200k_base, the tokenizer we actually
 * bill against. 9,692 prompt characters produced 2,569 tokens, so an exact
 * match implies 3.773 chars/token; rounded DOWN to 3.7 to over-predict.
 *
 * IT WAS 4.0, DERIVED INDIRECTLY, AND WAS WRONG IN TWO WAYS AT ONCE. The first
 * derivation had no OpenAI key to work from, so it back-derived an input
 * component from a different provider's total tokens/scene on a different BPE.
 * The first live call showed the estimate 26.3% UNDER — outside even the band
 * it printed, and under-predicting, which is the unsafe direction.
 *
 * THE DIAGNOSTIC WAS THE IMPLIED RATIO, NOT THE ERROR. Counted characters over
 * real tokens gave 2.946 chars/token, which is impossibly dense for English.
 * A ratio that is not merely off but PHYSICALLY IMPLAUSIBLE means a term is
 * missing, not that a constant needs nudging — and one was: the 2,123-character
 * json_schema, sent on every call and counted by nothing. Lowering the constant
 * until the error closed would have buried a missing term inside it and left
 * the projection wrong the moment the schema changed size.
 *
 * ⚠ THE PROJECTION IS A FLOOR, NOT AN ESTIMATE, AND REPAIR CALLS ARE WHY.
 *
 * A scene whose batch comes back malformed is retried ALONE, and each retry is
 * a whole extra call carrying the full system prompt and schema. Repairs cannot
 * be projected because their number is a function of model quality, which is
 * the thing the run is measuring.
 *
 * Measured on the first two full runs, and the implied-ratio check separates
 * them cleanly:
 *
 *   gpt-4.1-nano    1 repair  -> implied 3.649 chars/token   estimator -1.4%
 *   gpt-5-nano     22 repairs -> implied 2.012 chars/token   estimator -45.6%
 *
 * 2.012 is impossible for English, so the estimator is not wrong — the RUN was
 * anomalous, and the projection is honest for the calls it can foresee. Read a
 * large negative estimator error as "this model needed a lot of repairs", not
 * as "the constant needs adjusting". That is the third time the implied
 * physical quantity has been the diagnostic rather than the error; see
 * docs/parser-design.md §9.
 *
 * ⚠ RE-DERIVE ON A LARGER RUN. Eight scenes in one call is direct evidence but
 * THIN evidence: it is a single batch, so the fixed per-call terms (system
 * prompt, schema) are amortised over eight scenes rather than the eleven-call
 * shape a full run takes. The ratio is a property of the text and should hold,
 * but that is an expectation and not yet a measurement. Recompute from a full
 * 82-scene run's `prompt_tokens` when one is affordable.
 */
export const CHARS_PER_TOKEN = 3.7;

/** Provenance of the constant above, printed in the dry-run header. */
export const CALIBRATION = {
  source: 'test/eval/calibration/openai-calibration.json',
  ranAt: '2026-08-15',
  scenes: 8,
  impliedRatio: 3.773,
  note: 'direct o200k_base measurement; 8 scenes, so re-derive on a larger run',
} as const;

/** The band we PRINT. Wider than the band we assert. See the header. */
export const PRINTED_BAND_PCT = 10;

/** The band a test asserts against the calibration source. */
export const SELF_CONSISTENCY_BAND_PCT = 5;

/**
 * Output tokens per scene, MEASURED.
 *
 * 207 tokens/scene actually consumed on the calibration run. This is the number
 * the projection multiplies by scene count, and it is a measurement rather than
 * the schema-derived estimate in budget.ts — those serve different purposes and
 * must not be conflated. `OUTPUT_TOKENS_PER_SCENE` (300) sizes `max_tokens` and
 * is deliberately generous because under-sizing costs a truncated response;
 * this one projects COST and must be realistic, because over-sizing it would
 * make every run look unaffordable and under-sizing it would hide a real spend.
 */
export const MEASURED_OUTPUT_TOKENS_PER_SCENE = 207;

export function estimateTokens(text: string): number {
  return estimateTokensFromChars(text.length);
}

/**
 * Same estimate from a character COUNT.
 *
 * The dry-run accumulates lengths across every batch rather than concatenating
 * the prompts into one enormous string, so it has a number and not a text.
 */
export function estimateTokensFromChars(chars: number): number {
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

/** Low and high ends of the PRINTED band. Not the asserted one — see header. */
export function band(value: number): { low: number; high: number } {
  const delta = (value * PRINTED_BAND_PCT) / 100;
  return { low: value - delta, high: value + delta };
}
