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
 *   REAL UNCERTAINTY (±15%, PRINTED). The error against o200k_base is UNKNOWN
 *   until the first real OpenAI run, because the calibration run was served by
 *   a different model with a different BPE. Nothing measured here bounds that.
 *
 * The printed band is the wider one. Letting the tight test number leak into
 * the user-facing string would advertise a confidence nobody has earned.
 */

/**
 * Characters per token, BIASED TO OVER-PREDICT COST.
 *
 * DERIVED FROM: test/eval/results/openrouter.json — a real 81-scene batched run
 * on 2026-08-13 at batch 8, prompt v2, which recorded genuine `prompt_tokens`
 * from the provider for this eval set.
 *
 * THE ARITHMETIC, so it can be redone rather than trusted. That run recorded
 * 473 tokens/scene total; subtracting the measured 207 output tokens/scene
 * leaves 266 input tokens/scene. Rendering the FULL local set (82 scenes) at
 * batch 8 under prompt v2 produces 1,092 prompt characters per scene, so an
 * exact match implies 1092 / 266 = 4.105 chars per token.
 *
 * CALIBRATE AGAINST THE FULL SET, NOT THE SYNTHETIC 57. The recorded run
 * covered 81 scenes including the real cohort, whose scenes are the longest in
 * the set. Comparing it against the 57 committed scenes implies 3.274 — a
 * ratio 20% different, derived from a different mix of material. The number
 * only means something against a comparable composition, and 82-vs-81 is as
 * comparable as this gets.
 *
 * A LOWER ratio yields MORE estimated tokens and therefore a HIGHER projected
 * cost, so the value is rounded DOWN from the 4.105 the calibration implies,
 * to 4.0 — about 2.6% over. A cost
 * guard that under-predicts is worse than one that over-predicts: over-
 * predicting wastes a decision, under-predicting spends money that was not
 * budgeted. Erring is not neutral here and the direction is chosen.
 *
 * ⚠ RE-DERIVE THIS FROM THE FIRST REAL OPENAI RUN. The calibration source is a
 * non-OpenAI tokenizer, which is exactly why the printed band is ±15% rather
 * than ±5%. After one real run, recompute from its `prompt_tokens`, update this
 * constant and the DERIVED_FROM note below, and the band can narrow.
 */
export const CHARS_PER_TOKEN = 4.0;

/** Provenance of the constant above, printed in the dry-run header. */
export const CALIBRATION = {
  source: 'test/eval/results/openrouter.json',
  ranAt: '2026-08-13',
  scenes: 81,
  impliedRatio: 4.105,
  note: 'non-OpenAI tokenizer; re-derive after the first real OpenAI run',
} as const;

/** The band we PRINT. Wider than the band we assert. See the header. */
export const PRINTED_BAND_PCT = 15;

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
