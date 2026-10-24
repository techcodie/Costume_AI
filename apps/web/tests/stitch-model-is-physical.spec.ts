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
  aspectRatio, aspectVerdict, aspectNote,
  type AspectVerdict, type StitchLength, type Thickness,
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
    expect(back.totalAreaMm2 / sleeve.totalAreaMm2,
      'stitched area did not scale with the SQUARE of the placement').toBeCloseTo(16, 0);

    /*
     * ══ THREAD SCALES WITH AREA, NOT WITH WIDTH ══
     *
     * This demanded 4x, and the 4x WAS the defect. Thread derived from the
     * preview's spans and scaled linearly means a design placed four times
     * wider covers SIXTEEN times the area with FOUR times the thread — the
     * same artwork filled sixteen times more sparsely for being placed bigger.
     * A workshop quoting from that runs short by the same factor.
     *
     * A workshop re-digitises at the placed size, which holds density and
     * therefore scales thread with area.
     */
    expect(
      back.totalSurfaceMm / sleeve.totalSurfaceMm,
      'surface thread did not scale with AREA. If it scales with WIDTH, density '
      + 'is falling as the design grows and the estimate is short by that factor '
      + 'on every large placement.',
    ).toBeCloseTo(16, 0);

    /* The density itself is held — same millimetres between rows at both sizes.
       That is what "re-digitised" means, and what makes the above true. */
    expect(back.pitchMm, 'row spacing moved with the placement')
      .toBeCloseTo(sleeve.pitchMm, 6);

    expect(back.totalSpans, 'spans did not scale with area either')
      .toBeGreaterThan(sleeve.totalSpans * 10);
  });
});

test.describe('the span-to-width band is held by code, not by a sentence', () => {
  /*
   * ══ WHY THIS IS A TEST AND NOT A COMMENT ══
   *
   * `SPAN`'s comment states the rule — 2.3 is where a span "reads as a bead",
   * 3 to 6 is where real satin runs — and the constants did not keep it. Four
   * of the nine combinations the picker offers fall below 3, and two below
   * 2.3, with nothing said at the point of choice.
   *
   * A rule written in prose beside constants that break it is the shape this
   * repository keeps finding. So the band is asserted here: the table below is
   * the contract, and changing SPAN or GAUGE without revisiting it fails.
   */
  const TABLE: ReadonlyArray<readonly [StitchLength, Thickness, number, AspectVerdict]> = [
    ['short', 'fine', 2.82, 'below-practice'],
    ['short', 'standard', 2.18, 'bead'],
    ['short', 'heavy', 1.66, 'bead'],
    ['medium', 'fine', 4.00, 'commercial'],
    ['medium', 'standard', 3.09, 'commercial'],
    ['medium', 'heavy', 2.34, 'below-practice'],
    ['long', 'fine', 5.65, 'commercial'],
    ['long', 'standard', 4.36, 'commercial'],
    ['long', 'heavy', 3.31, 'commercial'],
  ];

  test('every combination the picker offers lands where this table says', () => {
    expect(TABLE, 'the table is empty, so everything below iterates nothing')
      .toHaveLength(9);
    for (const [stitchLength, thickness, ratio, verdict] of TABLE) {
      const s = { stitchLength, thickness };
      expect(aspectRatio(s), `${stitchLength}+${thickness} ratio`).toBeCloseTo(ratio, 2);
      expect(aspectVerdict(s), `${stitchLength}+${thickness} verdict`).toBe(verdict);
    }
  });

  test('density cannot rescue a combination, because pitch cancels', () => {
    /*
     * THE PROPERTY THAT MAKES THE WARNING HONEST. If density changed the
     * ratio, the note would be wrong to say it cannot be escaped — and a
     * designer told "density will not change it" who then found that it did
     * would stop believing the rest of the screen.
     */
    const base = aspectRatio({ stitchLength: 'short', thickness: 'heavy' });
    for (const density of ['low', 'medium', 'high'] as const) {
      const s = { stitchLength: 'short', thickness: 'heavy', density } as const;
      expect(aspectRatio(s), `density ${density} moved the ratio`).toBeCloseTo(base, 10);
    }
  });

  test('a note is produced exactly where there is something to say', () => {
    /* Both directions: silent inside commercial practice, and speaking outside
       it. A note on every combination would be noise nobody reads; a note on
       none would be the defect this exists to fix. */
    expect(aspectNote({ stitchLength: 'medium', thickness: 'standard' }),
      'a commercial combination should say nothing').toBeNull();
    const bead = aspectNote({ stitchLength: 'short', thickness: 'heavy' });
    expect(bead, 'the worst combination says nothing').not.toBeNull();
    expect(bead).toContain('BEAD');
    expect(bead, 'the note must say density cannot fix it').toContain('Density will not change it');
    expect(aspectNote({ stitchLength: 'medium', thickness: 'heavy' }))
      .toContain('below commercial practice');
  });
});

test.describe('the satin cap is a physical limit, and placement must not step past it', () => {
  /*
   * ══ AN IMPOSSIBILITY THE MODEL SHOULD NOT BE ABLE TO EMIT ══
   *
   * SATIN_CAP_MM is 10mm because commercial practice stops satin there and
   * tatami-fills anything wider, and SATIN_HALF_WIDTH is derived from it. But
   * the plan decides satin in DESIGN pixels, so the cap binds at one size.
   *
   * THE PRESET TABLE BELOW IS CONDITIONED ON A 512-PIXEL DESIGN AND SAYS SO,
   * which the first version of this comment did not — and that omission is
   * the same fault the rest of this branch is about. The column depends on the
   * artwork's own pixel width as well as the placement, so the same presets
   * against the 320-pixel test artwork give 8.6mm, 12.5mm and 34.3mm instead.
   *
   *     at plan.width = 512 (natural size 100mm):
   *     sleeve        53mm placed    widest satin column   5.4mm   ok
   *     left-chest    77mm                                 7.8mm   ok
   *     custom       134mm                                13.7mm   1.4x over
   *     centre-chest 163mm                                16.6mm   1.7x over
   *     back         211mm                                21.4mm   2.1x over
   *
   * The ARTWORK-INDEPENDENT rule is asserted separately below, and it is the
   * one worth knowing: the column is 10.156mm x (placed / natural), so the cap
   * is passed whenever a design is placed above 98.5% of its own natural size.
   *
   * A 21mm satin column is not something a workshop sews — it re-digitises —
   * so a figure computed as though it would be sewn is wrong about the object
   * being made.
   *
   * Same shape as every other finding on this branch: a constant encoding a
   * physical limit, and a transform that silently steps past it.
   */
  test('every preset is flagged when its placed satin column passes the cap', () => {
    const region = solidRegion(512, 512);
    const s = settings();
    const plan = buildPlan(region, PALETTE, s);

    const PRESETS = [
      ['sleeve', 0.11], ['left-chest', 0.16], ['custom', 0.28],
      ['centre-chest', 0.34], ['back', 0.44],
    ] as const;
    expect(PRESETS, 'no presets to check').toHaveLength(5);

    const seen: { name: string; columnMm: number; flagged: boolean }[] = [];
    for (const [name, scale] of PRESETS) {
      const m = measureDesign(plan, { scale }, s);
      seen.push({ name, columnMm: m.satinColumnMm, flagged: m.exceedsSatinCap });

      /* The flag and the arithmetic must agree, or the flag is decoration. */
      expect(
        m.exceedsSatinCap,
        `${name}: placed satin column ${m.satinColumnMm.toFixed(1)}mm against a `
        + `${SATIN_CAP_MM}mm cap, but exceedsSatinCap says ${String(m.exceedsSatinCap)}`,
      ).toBe(m.satinColumnMm > SATIN_CAP_MM);
    }

    /* NON-VACUITY IN BOTH DIRECTIONS. A model flagging everything, or nothing,
       satisfies the per-preset check perfectly. The cap must discriminate. */
    expect(seen.filter((x) => x.flagged).length,
      'no preset trips the cap, so this proves nothing').toBeGreaterThan(0);
    expect(seen.filter((x) => !x.flagged).length,
      'every preset trips the cap, so the flag is not discriminating').toBeGreaterThan(0);

    /* And the SMALL placements must be the safe ones. If that inverted, the
       arithmetic is backwards rather than merely wrong. */
    const sleeve = seen.find((x) => x.name === 'sleeve');
    const back = seen.find((x) => x.name === 'back');
    expect(sleeve?.flagged, 'a 53mm sleeve badge should not exceed a 10mm column').toBe(false);
    expect(back?.flagged, 'a 211mm back panel should exceed it').toBe(true);
    expect((back?.columnMm ?? 0) / (sleeve?.columnMm ?? 1),
      'the column did not scale with the placement at all').toBeCloseTo(4, 0);
  });

  /**
   * ── THE RULE, RATHER THAN A ROW OF IT ──
   *
   * The test above is a table of presets against one artwork size, and a table
   * is a sample. It was written believing the column was a function of the
   * preset alone, and it is not: the same five presets against the 320-pixel
   * test artwork give 8.6mm, 12.5mm and 34.3mm where the 512-pixel one gives
   * 5.4mm, 7.8mm and 21.4mm. A test that only ever sees one artwork size
   * cannot tell a rule about placement from a rule about placement AND
   * resolution, and would have agreed with either.
   *
   * So this asserts the closed form, across two region sizes:
   *
   *     column = 2 x SATIN_HALF_WIDTH x MM_PER_PX x (placed / natural)
   *     natural = plan.width x MM_PER_PX
   *
   * which makes the cap a statement about RELATIVE size: it is passed whenever
   * a design is placed above 98.5% of its own natural size, whatever the
   * artwork's pixel dimensions. Checked against the product's own rendered
   * figures at three presets and two resolutions, agreeing to the printed
   * digit each time.
   */
  test('the column is a ratio to the design’s own natural size, not a preset', () => {
    const s = settings();
    /* TWO RESOLUTIONS. One region cannot distinguish the rule from the table,
       which is exactly how the table came to be believed. */
    const SIZES = [320, 512] as const;
    const PLACED = [0.11, 0.16, 0.34, 0.44] as const;

    const seen: { px: number; scale: number; ratio: number; over: boolean }[] = [];
    for (const px of SIZES) {
      const plan = buildPlan(solidRegion(px, px), PALETTE, s);
      const naturalMm = px * MM_PER_PX;
      for (const scale of PLACED) {
        const m = measureDesign(plan, { scale }, s);
        /* THE CLOSED FORM, not a recomputation of the implementation: this is
           written from the physical statement (a design placed k times its own
           size has satin k times as wide) rather than from the code. */
        const expected = 2 * SATIN_HALF_WIDTH * MM_PER_PX * (m.widthMm / naturalMm);
        expect(
          m.satinColumnMm,
          `${String(px)}px design placed at ${String(scale)}: the column is not `
          + 'the placed-over-natural ratio times the design-space column, so it '
          + 'depends on something other than relative size',
        ).toBeCloseTo(expected, 6);

        seen.push({
          px, scale, ratio: m.widthMm / naturalMm, over: m.exceedsSatinCap,
        });
      }
    }

    expect(seen, 'nothing measured').toHaveLength(SIZES.length * PLACED.length);

    /*
     * AND THE FLAG IS A FUNCTION OF THAT RATIO ALONE. This is the claim a
     * preset table cannot make: two designs of different pixel width placed at
     * the same fraction of their own natural size must agree about the cap.
     */
    const threshold = SATIN_CAP_MM / (2 * SATIN_HALF_WIDTH * MM_PER_PX);
    for (const row of seen) {
      expect(
        row.over,
        `${String(row.px)}px at scale ${String(row.scale)} is placed at `
        + `${row.ratio.toFixed(3)}x its natural size, against a threshold of `
        + `${threshold.toFixed(3)}x, and the flag disagrees`,
      ).toBe(row.ratio > threshold);
    }

    /* NON-VACUITY IN BOTH DIRECTIONS, and specifically across the resolutions:
       if every row of one size agreed and every row of the other did not, the
       loop above would pass while the rule was about pixels rather than
       ratios. */
    for (const px of SIZES) {
      const mine = seen.filter((r) => r.px === px);
      expect(mine.filter((r) => r.over).length,
        `no placement trips the cap at ${String(px)}px`).toBeGreaterThan(0);
      expect(mine.filter((r) => !r.over).length,
        `every placement trips the cap at ${String(px)}px`).toBeGreaterThan(0);
    }

    /* THE TWO RESOLUTIONS MUST DISAGREE ABOUT AT LEAST ONE PRESET, or this
       test ran against two sizes and learned nothing from the second. The
       0.16 left-chest preset is the one: 0.848x natural at 512px, 1.232x at
       320px, so one is under the cap and the other is not. */
    const at512 = seen.find((r) => r.px === 512 && r.scale === 0.16);
    const at320 = seen.find((r) => r.px === 320 && r.scale === 0.16);
    expect(at512?.over, 'a 512px design at left chest should sit under the cap').toBe(false);
    expect(at320?.over, 'a 320px design at left chest should pass it').toBe(true);
  });
});
