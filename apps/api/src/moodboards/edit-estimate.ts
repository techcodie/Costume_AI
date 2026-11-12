/**
 * WHAT ONE AI EDIT WILL COST — from `estimate.ts`'s price table, never a new one.
 *
 * An edit call sends the picture as input tokens (`TOKEN_MODEL.swatch`
 * measured ~1,030 for a 1024x1024 input) plus the instruction text, and
 * returns one 1024x1024 `low` image (196 output tokens). The text's tokens are
 * estimated at four characters a token, the same rule the fake provider uses;
 * the quote says it is thinly measured.
 *
 * KNOWN LOW (finding #1 in the build log): `imageCostUsd`, which prices what
 * was actually spent, charges image input tokens at the $5/1M text rate;
 * OpenAI charges $8/1M for image input. So the quote and the recorded spend
 * are both slightly low, by about 1,030 × $3/1M ≈ $0.003 an edit. The fix
 * belongs in `provider.ts`, which this build does not change.
 */
import { IMAGE_MODEL } from '../images/garment-image.js';
import { priceFor, TOKEN_MODEL } from '../images/estimate.js';

/** Models the price table in estimate.ts actually prices. */
const PRICED_MODELS: ReadonlySet<string> = new Set(['gpt-image-2']);

export interface EditCallQuote {
  /** NULL: the model has no price on file. Never zero. */
  usd: number | null;
  assumedInputTokens: number;
  thinlyMeasured: boolean;
}

export function quoteEdit(prompt: string, model: string = IMAGE_MODEL): EditCallQuote {
  const tokens = TOKEN_MODEL.swatch.imageTokens + Math.max(1, Math.ceil(prompt.length / 4));
  return {
    usd: PRICED_MODELS.has(model) ? priceFor(tokens) : null,
    assumedInputTokens: tokens,
    thinlyMeasured: true,
  };
}
