/**
 * THE PRICE IS EXACT. THE TOKEN COUNT IS WHAT IS ESTIMATED.
 *
 * ── WHAT THIS FILE USED TO ASSERT, AND WHY THAT CHANGED ──
 *
 * It asserted a regression — `0.008034 + 0.0000298 * garments`, worst residual
 * 1.78% over eight plates — was within its own stated error. It was. Then the
 * attribute block was added to the prompt and a sixteen-garment plate cost
 * $0.01029 against a $0.00851 quote, 21% low, with nothing saying so.
 *
 * The fit was never wrong. It measured a system that then changed underneath
 * it, exactly as the hardcoded `~$0.006` literal it replaced had done. Garment
 * count was a PROXY for input tokens and the proxy held only while
 * tokens-per-garment was constant.
 *
 * So the arithmetic is now the price table, and the estimate is a token count
 * that carries the conditions it was measured under.
 */
import { describe, expect, it } from 'vitest';

import {
  estimateImageUsd, IMAGE_PRICE, priceFor, TOKEN_MODEL,
} from '../src/images/estimate.js';

/**
 * EVERY IMAGE THIS DATABASE HAS PRODUCED: input tokens, and what it cost.
 *
 * Nine plates and three garment images WITHOUT an attribute block, one of each
 * WITH. Read out of `costume_images` on 2026-08-25.
 */
const OBSERVED: { inputTokens: number; usd: number }[] = [
  { inputTokens: 442, usd: 0.008090 },
  { inputTokens: 475, usd: 0.008255 },
  { inputTokens: 482, usd: 0.008290 },
  { inputTokens: 493, usd: 0.008345 },
  { inputTokens: 502, usd: 0.008390 },
  { inputTokens: 508, usd: 0.008420 },
  { inputTokens: 521, usd: 0.008485 },
  { inputTokens: 542, usd: 0.008590 },
  { inputTokens: 557, usd: 0.008665 },
  { inputTokens: 882, usd: 0.010290 },
  { inputTokens: 104, usd: 0.006400 },
  { inputTokens: 105, usd: 0.006405 },
  // TWO images at 105 tokens, not one. A review found this table held 13 rows
  // while the comment, the module header and the commit message all said
  // fourteen — a count claiming more than it listed, in a file about a figure
  // that read low with nothing saying so.
  { inputTokens: 105, usd: 0.006405 },
  { inputTokens: 176, usd: 0.006760 },
  /*
   * THE SCALE CLAUSE, measured on the shipped wording. The template grew by 38
   * tokens when small objects stopped filling 35% of their frame, and a price
   * model that did not move with it is the silent staleness this file exists
   * to prevent — the last one read 21% low.
   */
  { inputTokens: 151, usd: 0.006635 },
  { inputTokens: 153, usd: 0.006645 },
];

describe('the price model', () => {
  it('holds every observation the header claims — fourteen, counted', () => {
    // The count is asserted rather than trusted. `EVERY observation` below is
    // only a strong claim if the table is complete, and it was not.
    expect(OBSERVED).toHaveLength(16);
    /*
     * The garment model is now fitted on the TWO post-clause observations, not
     * the three that predate it — a base measured against a template that no
     * longer exists would be a figure about nothing.
     */
    expect(TOKEN_MODEL.garment.observations, 'two post-clause garment images, both listed')
      .toBe(OBSERVED.filter(
        // 176 is the BLOCK observation, not a bare garment shot.
        (o) => o.inputTokens >= 150 && o.inputTokens < 200 && o.inputTokens !== 176,
      ).length);
  });

  it('reproduces EVERY observation exactly, both scopes and both block states', () => {
    /*
     * Not "within a residual" — exactly. This is the price table, so a
     * mismatch means the rate changed or the output size did, and either is a
     * thing to know rather than a tolerance to widen.
     */
    for (const o of OBSERVED) {
      expect(
        priceFor(o.inputTokens),
        `${o.inputTokens} input tokens: model $${priceFor(o.inputTokens).toFixed(6)} `
        + `against $${o.usd.toFixed(6)}`,
      ).toBeCloseTo(o.usd, 9);
    }
  });

  it('spans the range the block changed, so the old proxy would fail here', () => {
    // The non-vacuity guard. 104 to 882 input tokens is the range over which
    // garment count stopped predicting cost.
    const tokens = OBSERVED.map((o) => o.inputTokens);
    expect(Math.min(...tokens)).toBeLessThan(150);
    expect(Math.max(...tokens)).toBeGreaterThan(800);
  });

  it('has a fixed output cost, which is why input is the only variable', () => {
    expect(priceFor(0)).toBeCloseTo(
      IMAGE_PRICE.outputTokens * IMAGE_PRICE.outputUsdPerToken, 9,
    );
  });
});

describe('the token estimate', () => {
  it('quotes HIGHER when an attribute block is present', () => {
    // The failure that prompted the rewrite: the same plate, quoted as though
    // it carried no block, read 21% low.
    const without = estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: false, rendersFromSwatch: false });
    const with_ = estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: true, rendersFromSwatch: false });
    expect(with_.usd).toBeGreaterThan(without.usd);
  });

  it('lands near the observed block-carrying plate', () => {
    /*
     * 16 garments with a block cost $0.010290 at 882 input tokens. The model
     * has one observation of the block, so this is a sanity bound rather than
     * a residual claim — and `thinlyMeasured` is what says which.
     */
    const e = estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: true, rendersFromSwatch: false });
    expect(e.assumedInputTokens).toBeGreaterThan(800);
    expect(e.assumedInputTokens).toBeLessThan(960);
    expect(e.lowUsd).toBeLessThanOrEqual(0.010290);
    expect(e.highUsd).toBeGreaterThanOrEqual(0.010290);
  });

  it('FLAGS a quote that rests on one observation', () => {
    /*
     * The point of the rewrite. A quote issued under conditions the model has
     * barely measured says so, rather than stating a figure with the same
     * confidence as one resting on nine.
     */
    expect(
      estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: true, rendersFromSwatch: false })
        .thinlyMeasured,
    ).toBe(true);
    expect(
      estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: false, rendersFromSwatch: false })
        .thinlyMeasured,
    ).toBe(false);
    expect(TOKEN_MODEL.block.observations, 'the doubt is stated on the model too').toBe(1);
  });

  it('widens the band when it is thinly measured', () => {
    const thin = estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: true, rendersFromSwatch: false });
    const solid = estimateImageUsd({ scope: 'costume', garmentCount: 16, hasAttributeBlock: false, rendersFromSwatch: false });
    expect(thin.highUsd - thin.lowUsd).toBeGreaterThan(solid.highUsd - solid.lowUsd);
  });

  it('records what it was measured against, so staleness is visible', () => {
    // A refit carrying no conditions goes stale again the next time a template
    // moves, and again in silence. This is the field that prevents that.
    // v3: the garment template gained the scale sentence (+38 tokens).
    expect(TOKEN_MODEL.promptVersion).toBe('image-v3');
    expect(TOKEN_MODEL.plate.observations).toBe(9);
    // TWO post-clause observations. The three that predate the scale
    // sentence measured a template that no longer exists.
    expect(TOKEN_MODEL.garment.observations).toBe(2);
  });

  it('reproduces the observed no-block plates within its stated residual', () => {
    const model = (n: number) => TOKEN_MODEL.plate.base + TOKEN_MODEL.plate.perGarment * n;
    for (const [n, tokens] of [[2, 442], [7, 475], [10, 482], [11, 493], [12, 502],
      [14, 508], [18, 521], [21, 542], [16, 557]] as [number, number][]) {
      expect(
        Math.abs(model(n) - tokens),
        `${n} garments: model ${model(n).toFixed(0)} tokens against ${tokens}`,
      ).toBeLessThanOrEqual(TOKEN_MODEL.plate.worstResidualTokens);
    }
  });

  it('treats a per-garment request as one garment, not as a plate of one', () => {
    // Different templates, different token counts. A plate of one is not a
    // garment shot, and the observed figures are 433+ against 143.
    const one = estimateImageUsd({ scope: 'garment', garmentCount: 1, hasAttributeBlock: false, rendersFromSwatch: false });
    const plate = estimateImageUsd({ scope: 'costume', garmentCount: 1, hasAttributeBlock: false, rendersFromSwatch: false });
    expect(one.assumedInputTokens).toBeLessThan(plate.assumedInputTokens);
    // 142.7 after the scale clause; 104.7 before it.
    expect(one.assumedInputTokens).toBeCloseTo(143, 0);
  });
});
