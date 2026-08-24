/**
 * THE PRE-SPEND FIGURE IS FITTED, NOT WRITTEN DOWN.
 *
 * It was a hardcoded `~$0.006` on two buttons and in one sentence. A whole-
 * costume plate costs $0.0083, so all three read 26% to 30% LOW on exactly the
 * requests where a user budgets against them — and an estimate that reads low
 * is worse than none.
 *
 * A hardcoded price is not an estimate. It is a number that happens to sit near
 * the truth until something changes, and nothing announces when it stops. This
 * one stopped when the whole-costume prompt began enumerating garments, and it
 * was found by measuring a spend rather than by anything failing.
 */
import { describe, expect, it } from 'vitest';

import { estimateImageUsd, IMAGE_COST_FIT } from '../src/images/estimate.js';

/**
 * The eight plates the fit rests on: garments, and what they actually cost.
 * Generated 2026-08-24 at `low` quality, 93 garments for $0.0670 in total.
 */
const OBSERVED: [number, number][] = [
  [2, 0.008090], [7, 0.008255], [10, 0.008290], [11, 0.008345],
  [12, 0.008390], [14, 0.008420], [16, 0.008665], [21, 0.008590],
];

describe('the image cost estimate', () => {
  it('is within its own stated residual on every point it was fitted to', () => {
    /*
     * The assertion that makes the residual a CLAIM rather than a comment. If
     * the coefficients are ever edited without refitting, this fails.
     */
    for (const [garments, actual] of OBSERVED) {
      const { usd } = estimateImageUsd(garments);
      const error = Math.abs(usd - actual) / actual;
      expect(
        error,
        `${garments} garments: fitted $${usd.toFixed(6)} against $${actual.toFixed(6)} `
        + `= ${(100 * error).toFixed(2)}%, worse than the stated `
        + `${(100 * IMAGE_COST_FIT.worstResidual).toFixed(2)}%`,
      ).toBeLessThanOrEqual(IMAGE_COST_FIT.worstResidual);
    }
  });

  it('rises with the garment count, because the prompt enumerates them', () => {
    // The whole reason a flat number was wrong.
    expect(estimateImageUsd(21).usd).toBeGreaterThan(estimateImageUsd(2).usd);
  });

  it('quotes a BAND, not a point', () => {
    const e = estimateImageUsd(12);
    expect(e.lowUsd).toBeLessThan(e.usd);
    expect(e.highUsd).toBeGreaterThan(e.usd);
    // A single number with no error attached is how the last one was believed.
    expect(e.highUsd - e.lowUsd).toBeGreaterThan(0);
  });

  it('beats the flat number it replaces, on the flat number\'s own terms', () => {
    /*
     * Stated as a comparison because "1.78%" alone is not an argument. The
     * literal was 26–30% low across the same range; the fit is inside 1.78%.
     */
    let worstFlat = 0;
    let worstFit = 0;
    for (const [garments, actual] of OBSERVED) {
      worstFlat = Math.max(worstFlat, Math.abs(0.006 - actual) / actual);
      worstFit = Math.max(worstFit, Math.abs(estimateImageUsd(garments).usd - actual) / actual);
    }
    expect(worstFlat, 'the literal was at least 25% low somewhere').toBeGreaterThan(0.25);
    expect(worstFit, 'the fit is inside 2%').toBeLessThan(0.02);
  });

  it('says how few observations it rests on', () => {
    // Eight points at one quality tier and one model. The number is small and
    // the object says so rather than presenting a coefficient as settled.
    expect(IMAGE_COST_FIT.observations).toBe(OBSERVED.length);
  });

  it('treats a single garment as a request naming one garment', () => {
    // Not a special case: a per-garment prompt names one garment, which is the
    // same shape as a costume plate naming one.
    expect(estimateImageUsd(1).usd).toBeGreaterThan(0);
    expect(estimateImageUsd(0).usd, 'floored at one, never zero')
      .toBe(estimateImageUsd(1).usd);
  });
});
