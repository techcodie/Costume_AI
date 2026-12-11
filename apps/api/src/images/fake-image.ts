/**
 * A FAKE IMAGE PROVIDER, FOR THE PLUMBING RATHER THAN THE PIXELS.
 *
 * ── THE DESIGN THIS REVISES ──
 *
 * `provider.ts` said "nothing here falls back to a fake, because a placeholder
 * image is worse than none: it looks like an answer." That is right about a
 * SCREEN and wrong about a TEST. A fake cannot validate that a coat looks like
 * a coat and it should not try. It can validate the plumbing, which is where
 * the guarantee actually lives:
 *
 *   - regenerating writes a NEW storage key
 *   - the previous object is orphaned, not overwritten
 *   - the grid picks up the new image
 *   - the other fifteen cells are byte-identical afterwards
 *
 * That byte-identity claim is the whole reason this architecture was chosen
 * over masked editing, and until now it was asserted as a mechanism rather
 * than demonstrated end to end. `completeJson` taught the lesson the hard way:
 * a call path with no fake is a path where a write-path bug lives forever.
 *
 * ── THE THREE RULES THAT MADE THAT ONE GOOD ──
 *
 * 1. CONFORM TO THE CALLER'S SHAPE. It returns exactly what
 *    `generateGarmentImage` returns — real PNG bytes, token counts, and a cost
 *    computed by the SAME `imageCostUsd` the real path uses. A fake that
 *    returned a shape the real provider cannot is a fake that hides a bug.
 * 2. THROW ON ANYTHING UNKNOWN. An empty prompt is not a picture of nothing;
 *    it is a caller mistake, and returning bytes for it would let that mistake
 *    reach production.
 * 3. THE ROUTE-LEVEL REFUSAL STAYS. This cannot run under
 *    `NODE_ENV=production`, so canned output can never overwrite real work.
 *
 * ── AND THE BYTES ARE DETERMINISTIC PER PROMPT ──
 *
 * The same prompt gives the same pixels and a different prompt gives different
 * pixels. That is what makes "the other fifteen are unchanged" a real
 * assertion: if every fake image were identical, byte-identity would hold
 * trivially and prove nothing.
 */
import { createHash } from 'node:crypto';
import process from 'node:process';

import { imageCostUsd, imageSplitCostUsd } from './garment-image.js';
import { swatchPng } from './swatch.js';
import type { GeneratedImage } from './provider.js';

/** The model id the fake records, so a label built from it says no model ran. */
export const FAKE_IMAGE_MODEL = 'fake-image';

/** Whether the fake is installed. Never true under production. */
export function fakeImagesInstalled(): boolean {
  if (process.env['NODE_ENV'] === 'production') return false;
  return (process.env['IMAGE_PROVIDER'] ?? '').trim().toLowerCase() === 'fake';
}

export class FakeImageRefused extends Error {
  constructor(why: string) {
    super(
      `the fake image provider refused: ${why}. It answers the shape the real `
      + 'provider answers and throws on anything else, so a caller mistake '
      + 'cannot be absorbed here and surface in production.',
    );
    this.name = 'FakeImageRefused';
  }
}

/**
 * A deterministic image for a prompt.
 *
 * The colour is derived from the prompt's digest, so two different prompts
 * produce visibly different bytes and the same prompt reproduces exactly. It
 * is a flat colour rather than a drawing because a fake that looked like a
 * garment would invite somebody to judge it as one.
 */
export function fakeGarmentImage(prompt: string): GeneratedImage {
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    throw new FakeImageRefused('the prompt was empty');
  }
  const digest = createHash('sha256').update(prompt).digest('hex');
  const hex = `#${digest.slice(0, 6)}`;
  const bytes = swatchPng(hex, 256);
  if (bytes === null) {
    // Unreachable: a sha256 slice is always six hex characters. Throwing
    // rather than substituting keeps the impossible case loud.
    throw new FakeImageRefused(`could not render ${hex}`);
  }

  /*
   * TOKENS THE REAL PROVIDER WOULD PLAUSIBLY REPORT, and priced through the
   * SAME function. A fake that invented a cost would let a pricing bug pass —
   * and pricing is the thing this codebase has been bitten by twice.
   */
  const inputTokens = Math.max(1, Math.round(prompt.length / 4));
  const outputTokens = 196;
  return {
    bytes: new Uint8Array(bytes),
    inputTokens,
    outputTokens,
    costUsd: imageCostUsd(inputTokens, outputTokens),
    model: FAKE_IMAGE_MODEL,
    provider: 'fake',
    contentType: 'image/png',
  };
}

/**
 * A brief's picture at the size asked for (Update 5, Prompt 10c), so the 512
 * path's halving and the 2048 path are driven for real. Same rules as above:
 * the caller's shape, real PNG bytes, a cost through the same function the
 * real call uses — an edit's reference counted as image input — and a throw on
 * an empty prompt or an empty reference.
 */
export function fakeBriefImage(prompt: string, px: number, reference: Uint8Array | null): GeneratedImage {
  if (typeof prompt !== 'string' || prompt.trim() === '') throw new FakeImageRefused('the prompt was empty');
  if (reference !== null && reference.length === 0) throw new FakeImageRefused('an edit was asked for with no reference image');
  const digest = createHash('sha256').update(`${prompt}:${px}`).digest('hex');
  const bytes = swatchPng(`#${digest.slice(0, 6)}`, px);
  if (bytes === null) throw new FakeImageRefused(`could not render ${px} px`);
  const textTokens = Math.max(1, Math.round(prompt.length / 4));
  const imageTokens = reference === null ? 0 : 323;
  const outputTokens = px >= 2048 ? 784 : 196;
  return {
    bytes: new Uint8Array(bytes),
    inputTokens: textTokens + imageTokens,
    outputTokens,
    costUsd: imageSplitCostUsd({ inputTokens: textTokens + imageTokens, textTokens, imageTokens, outputTokens }),
    model: FAKE_IMAGE_MODEL,
    provider: 'fake',
    contentType: 'image/png',
  };
}
