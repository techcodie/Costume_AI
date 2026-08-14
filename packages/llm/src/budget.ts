/**
 * How many output tokens one call needs.
 *
 * SIZED FROM THE SCHEMA, NOT CAPPED AT A ROUND NUMBER.
 *
 * THE INCIDENT, KEPT IN FULL because the shape recurs and a summary of it is
 * not actionable. A fixed `max_tokens: 8192` was roughly three times what a
 * batch of eight actually needs. The provider serving that run — since removed
 * — billed against reserved capacity rather than consumed capacity: asking for
 * a ceiling of 8192 required affording 8192, whatever the response turned out
 * to be. With a nearly-empty prepaid balance every call was refused:
 *
 *   This request requires more credits, or fewer max_tokens.
 *   You requested up to 8192 tokens, but can only afford 7466.
 *
 * Seventeen scenes went unanswered and landed in the SCHEMA-VALIDITY column,
 * where they read as a model producing bad JSON and were in fact a client
 * asking for headroom it had not paid for.
 *
 * Two things generalise past the vendor. Any provider that reserves against
 * the ceiling makes an over-large `max_tokens` cost real money or real
 * refusals; and a refusal that is not classified as a PROVIDER failure lands
 * in a quality metric and corrupts it.
 *
 * The estimate is deliberately observable: {@link OUTPUT_TOKENS_PER_SCENE} is a
 * guess and is logged against actual usage on every batch, so it can be tuned
 * against evidence instead of adjusted by feel.
 *
 * AND UNDERSIZING IS SAFE BY CONSTRUCTION. A response cut short comes back with
 * `finish_reason: length` (or `stop_reason: max_tokens`), which every adapter
 * treats as a PROVIDER FAILURE counted with the 429s — never as bad model
 * output. So a bad estimate can only ever appear in the column we already
 * refuse to report around. It cannot quietly depress a quality number.
 */

/**
 * Expected output tokens for ONE scene, derived from the schema.
 *
 * Nine fields: two short arrays, three short strings, an integer, a float, a
 * two-to-three sentence brief (~80 tokens, the bulk of it) and a ref. Call it
 * 300 with the brief allowed to run long.
 */
export const OUTPUT_TOKENS_PER_SCENE = 300;

/** Headroom for a verbose brief on every scene at once. */
const SAFETY_FACTOR = 1.25;

/** Fixed allowance for JSON structure that does not scale with batch size. */
const STRUCTURE_TOKENS = 512;

export function maxOutputTokens(batchSize: number): number {
  return Math.ceil(OUTPUT_TOKENS_PER_SCENE * batchSize * SAFETY_FACTOR) + STRUCTURE_TOKENS;
}

/** What a batch was budgeted versus what it actually used. */
export interface BudgetObservation {
  batchSize: number;
  budgeted: number;
  used: number;
}

const observations: BudgetObservation[] = [];

export function observeBudget(o: BudgetObservation): void {
  observations.push(o);
}

export function budgetReport(): string {
  if (observations.length === 0) return '';
  const used = observations.map((o) => o.used);
  const perScene = observations.map((o) => o.used / Math.max(1, o.batchSize));
  const max = Math.max(...used);
  const budgeted = Math.max(...observations.map((o) => o.budgeted));
  const meanPerScene = perScene.reduce((a, b) => a + b, 0) / perScene.length;
  return [
    `OUTPUT TOKEN BUDGET: ${budgeted} per call, from an estimate of ` +
      `${OUTPUT_TOKENS_PER_SCENE}/scene`,
    `  actual: max ${max} per call, mean ${meanPerScene.toFixed(0)}/scene, ` +
      `peak ${Math.max(...perScene).toFixed(0)}/scene`,
    `  headroom: ${budgeted === 0 ? 'n/a' : `${((1 - max / budgeted) * 100).toFixed(0)}%`}` +
      ' — tune OUTPUT_TOKENS_PER_SCENE against this rather than guessing',
  ].join('\n');
}

export function resetBudgetObservations(): void {
  observations.length = 0;
}
