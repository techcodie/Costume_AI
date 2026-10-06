/**
 * ══ THE FILL MODEL, HELD TO ITS OWN PHYSICS ══
 *
 * These run against `buildPlan` and `measureDesign` directly, with a synthetic
 * region. No browser and no artwork decoding: the claims here are about
 * arithmetic, and a canvas would only add a way for them to be flaky.
 *
 * ── WHY THIS FILE EXISTS ──
 *
 * The engine's physical scale lived in PROSE — one sentence inside
 * `SATIN_HALF_WIDTH`'s comment — and nothing linked it to the constants that
 * depend on it. `WORKING_SIZE` could have been changed for a performance
 * reason and every millimetre figure in the product would have become wrong
 * with nothing failing.
 *
 * And the fill had a defect that only arithmetic finds: lengthening the stitch
 * made the model lay LESS THREAD over the same cloth. That is a row the rule
 * cannot produce — a fill that covers less when you lengthen the stitch is not
 * a fill model — and it is the kind of thing a workshop discovers on fabric
 * rather than on a screen.
 */
import { expect, test } from '@playwright/test';

import {
  FIELD_MM, PX_PER_MM, MM_PER_PX, WORKING_SIZE, SATIN_CAP_MM, SATIN_HALF_WIDTH,
  PITCH, SPAN, GAUGE, PENETRATION_MM, FABRIC_MM,
  buildPlan, measureDesign,
  type EmbroiderySettings, type PaletteEntry, type RegionMap,
} from '../lib/embroidery';

/** A solid rectangle of one colour. Big enough that row-end remainders are a
 * small share of the whole, which is what the tolerance below is derived from. */
function solidRegion(width: number, height: number): RegionMap {
  const index = new Int16Array(width * height).fill(0);
  return { width, height, index };
}

const PALETTE: PaletteEntry[] = [{ rgb: [29, 63, 122], hex: '#1d3f7a', share: 1 }];

function settings(over: Partial<EmbroiderySettings> = {}): EmbroiderySettings {
  return {
    style: 'satin', density: 'medium', stitchLength: 'medium', thickness: 'standard',
    simplify: 1, removeBackground: true, threadKeys: ['navy'], ...over,
  } as EmbroiderySettings;
}

test.describe('the physical scale is derived, not retyped', () => {
  test('PX_PER_MM follows from WORKING_SIZE and FIELD_MM, and nothing else', () => {
    /*
     * THE WHOLE POINT OF THE CONSTANT. Before it, this relationship existed
     * only as a sentence in a comment; changing WORKING_SIZE silently
     * invalidated every millimetre figure downstream. Pinning all three
     * together means the derivation cannot be broken by editing one.
     */
    expect(PX_PER_MM, 'PX_PER_MM is no longer WORKING_SIZE / FIELD_MM')
      .toBeCloseTo(WORKING_SIZE / FIELD_MM, 10);
    expect(MM_PER_PX, 'MM_PER_PX and PX_PER_MM disagree').toBeCloseTo(1 / PX_PER_MM, 10);
    expect(PX_PER_MM, 'the engine was tuned at 5.12 px/mm').toBeCloseTo(5.12, 10);
  });

  test('SATIN_HALF_WIDTH is the 10mm commercial cap, in working pixels', () => {
    /* The one constant whose physical derivation is independently checkable:
       commercial practice stops satin at about 10mm and tatami-fills wider. */
    expect(SATIN_HALF_WIDTH).toBe(Math.round((SATIN_CAP_MM / 2) * PX_PER_MM));

    /*
     * THE TOLERANCE IS THE ROUNDING, AND IT IS DERIVED RATHER THAN CHOSEN.
     *
     * The half-width is a whole number of working pixels: 5mm x 5.12 = 25.6,
     * rounded to 26. So the column it implies is 10.156mm, not 10mm, and the
     * 0.156mm is the rounding rather than a drift.
     *
     * The bound is one pixel on the full column — rounding can move the
     * half-width by at most 0.5px either way — which is 1 / 5.12 = 0.195mm.
     * This asserts within that and no looser: a cap that moved off 10mm for
     * any reason other than this rounding still fails.
     *
     * The first version asserted toBeCloseTo(10, 1), demanding 0.05mm. That
     * was tighter than the derivation can deliver, and it failed on correct
     * code — a test asserting a precision the model never claimed.
     */
    const impliedCapMm = SATIN_HALF_WIDTH * 2 * MM_PER_PX;
    const roundingBoundMm = 1 / PX_PER_MM;
    expect(
      Math.abs(impliedCapMm - SATIN_CAP_MM),
      `the satin cap implies ${impliedCapMm.toFixed(3)}mm, which is further from `
      + `${SATIN_CAP_MM}mm than one pixel of rounding (${roundingBoundMm.toFixed(3)}mm) explains`,
    ).toBeLessThanOrEqual(roundingBoundMm);
  });

  test('the penetration allowance is derived from the stated fabric thickness', () => {
    expect(PENETRATION_MM).toBeCloseTo(4 * FABRIC_MM, 10);
  });
});

test.describe('the fill model covers the same ground however long the stitch', () => {
  /*
   * ══ THE INVARIANT, AND WHY IT IS THE RIGHT ONE ══
   *
   * Thread laid over a fixed area at a fixed row spacing is a property of the
   * AREA and the ROW SPACING. Stitch length decides how that thread is broken
   * into spans — how many times the needle goes down — and not how much thread
   * ends up on the cloth. So:
   *
   *     total surface length   INVARIANT across stitch length
   *     penetration component  FALLS as spans lengthen
   *
   * ── THE TOLERANCE IS DERIVED, NOT PICKED ──
   *
   * Spans tile a row by stepping the position by `span`, so each row ends with
   * a partial span: the last one starts before the row's end and runs past it.
   * The overshoot is up to one span per row, so the error is bounded by
   * span / rowWidth. At 512px wide and the longest span (4.8 x pitch = 24px at
   * medium density) that is 4.7%.
   *
   * 6% is that bound with a little room. It is tight enough to catch the
   * defect this test was written for: before spans tiled correctly, the model
   * laid about 20% LESS thread at `long` than at `short`.
   */
  const ROW_END_TOLERANCE = 0.06;

  test('total thread laid is invariant across short, medium and long', () => {
    const region = solidRegion(512, 512);
    const placement = { scale: 0.3 };

    const laid = (['short', 'medium', 'long'] as const).map((stitchLength) => {
      const s = settings({ stitchLength });
      const plan = buildPlan(region, PALETTE, s);
      const m = measureDesign(plan, placement, s);
      return { stitchLength, spans: m.totalSpans, surfaceMm: m.totalSurfaceMm };
    });

    /* NON-VACUITY FIRST. Every assertion below iterates or compares these
       three; a plan that produced nothing would satisfy the ratios trivially. */
    for (const l of laid) {
      expect(l.spans, `${l.stitchLength} produced no spans at all`).toBeGreaterThan(100);
      expect(l.surfaceMm, `${l.stitchLength} laid no thread`).toBeGreaterThan(1);
    }

    /* AND THE THREE MUST ACTUALLY DIFFER IN SPAN COUNT, or the invariant below
       holds for the wrong reason — a model that ignored stitch length entirely
       would pass an invariance test perfectly. That was the defect BEFORE this
       work: short, medium and long all reported 3,361. */
    const counts = laid.map((l) => l.spans);
    expect(new Set(counts).size, 'stitch length does not change the span count, so '
      + 'the invariance below proves nothing').toBe(3);
    expect(counts[0], 'shorter spans must mean MORE of them')
      .toBeGreaterThan(counts[2] ?? 0);

    const lengths = laid.map((l) => l.surfaceMm);
    const lo = Math.min(...lengths);
    const hi = Math.max(...lengths);
    const spread = (hi - lo) / lo;
    expect(
      spread,
      'the fill lays a different amount of thread depending on stitch length. '
      + 'That is a row this rule cannot produce: the thread covers the same '
      + 'ground either way. If `long` lays LESS, the spans have stopped tiling '
      + 'their rows and longer stitches are silently under-filling — a defect a '
      + `workshop finds on cloth. Measured spread: ${(spread * 100).toFixed(1)}%`,
    ).toBeLessThan(ROW_END_TOLERANCE);
  });

  test('the penetration component falls as spans lengthen', () => {
    const region = solidRegion(512, 512);
    const placement = { scale: 0.3 };
    const of = (stitchLength: 'short' | 'long') => {
      const s = settings({ stitchLength });
      const m = measureDesign(buildPlan(region, PALETTE, s), placement, s);
      return { spans: m.totalSpans, penetrationMm: m.totalSpans * PENETRATION_MM,
               surfaceMm: m.totalSurfaceMm, totalMm: m.totalThreadMm };
    };
    const short = of('short');
    const long = of('long');

    expect(short.spans, 'no spans at short').toBeGreaterThan(100);
    expect(long.spans, 'no spans at long').toBeGreaterThan(100);

    /* FEWER PENETRATIONS IS THE WHOLE POINT of a longer stitch, and it is the
       only term that should move. */
    expect(long.penetrationMm, 'lengthening the stitch did not reduce penetrations')
      .toBeLessThan(short.penetrationMm);

    /* And the total moves in the same direction and by less, because the
       surface component is the larger term and does not move. */
    expect(long.totalMm).toBeLessThan(short.totalMm);
    expect(
      long.surfaceMm / short.surfaceMm,
      'the surface component moved, so the saving is not coming from penetrations',
    ).toBeGreaterThan(1 - ROW_END_TOLERANCE);
  });
});

test.describe('every figure scales with the placement', () => {
  test('a back panel is not a sleeve badge', () => {
    /*
     * Before this work every placement reported an identical figure, and the
     * product said so on screen: "a sleeve badge and a back panel are both
     * this number". Sleeve scale is 0.11 and back is 0.44 — sixteen times the
     * AREA — so thread length should scale with the linear ratio and area with
     * its square.
     */
    const region = solidRegion(512, 512);
    const s = settings();
    const plan = buildPlan(region, PALETTE, s);
    const sleeve = measureDesign(plan, { scale: 0.11 }, s);
    const back = measureDesign(plan, { scale: 0.44 }, s);

    expect(sleeve.totalSurfaceMm, 'the sleeve measured nothing').toBeGreaterThan(1);

    expect(back.widthMm / sleeve.widthMm, 'width did not scale with placement')
      .toBeCloseTo(4, 1);
    expect(back.totalSurfaceMm / sleeve.totalSurfaceMm,
      'thread length did not scale with placement').toBeCloseTo(4, 1);
    expect(back.totalAreaMm2 / sleeve.totalAreaMm2,
      'stitched area did not scale with the SQUARE of the placement').toBeCloseTo(16, 0);

    /* The span count is a property of the PLAN, not of where it is placed, so
       it must NOT scale — placing the same design larger does not subdivide it
       into more spans. Asserted so the two kinds of figure cannot be confused. */
    expect(back.totalSpans, 'the span count changed with placement, which it must not')
      .toBe(sleeve.totalSpans);
  });
});
