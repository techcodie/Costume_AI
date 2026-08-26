/**
 * WHAT DOES THE SWATCH ITSELF COST, SEPARATE FROM THE PROMPT?
 *
 * The quote has to say what the swatch path costs BEFORE somebody clicks, and
 * the only figures on hand are totals: 1077 input tokens for an edits call
 * whose prompt was about sixty tokens, against 35 for a generations call whose
 * prompt was about twenty-five. Subtracting those gives 1042, which is not the
 * image's cost — it is the image's cost plus the difference between two
 * prompts, and quoting it would bake a guess into a price.
 *
 * So this sends ONE edits call with a deliberately minimal prompt. What comes
 * back is the image's own contribution plus a handful of tokens, which is a
 * measurement rather than a subtraction between two different things.
 *
 * One call, about $0.011.
 */
import process from 'node:process';

import { editGarmentImage } from '../apps/api/src/images/provider.js';
import { swatchPng } from '../apps/api/src/images/swatch.js';

/** As short as a prompt can be and still be a real request. */
const MINIMAL = 'Draw a coat.';

const swatch = swatchPng('#722f37');
if (swatch === null) throw new Error('swatch failed to render');

console.log(`prompt   ${JSON.stringify(MINIMAL)} (${MINIMAL.length} chars)`);
const result = await editGarmentImage(MINIMAL, {
  bytes: swatch, filename: 'swatch.png', contentType: 'image/png',
});
if (result === null) {
  console.log('the provider returned no image; nothing to price.');
  process.exit(0);
}
console.log(`input_tokens   ${result.inputTokens}`);
console.log(`output_tokens  ${result.outputTokens}`);
console.log(`cost           $${(result.costUsd ?? 0).toFixed(6)}`);
console.log(
  `\nA ${MINIMAL.length}-char prompt is roughly 4 tokens, so the 1024x1024 swatch `
  + `itself accounts for about ${result.inputTokens - 4} input tokens.`,
);
