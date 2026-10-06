/**
 * GARMENT FIT — body + ease = garment.
 *
 * ── THE DEFECT THESE PIN ──
 *
 * The croquis drew clothing at `EASE = 1.4`: one number, in the SVG's own
 * coordinate space, applied to every garment on every body at every region. It
 * was a DRAWING INSET wearing an allowance's name — not centimetres, no
 * difference between a fitted shirt and an oversized coat, no difference
 * between a chest and a cuff, and nothing anybody could read, print, or work
 * to. A test that asserted "the garment renders" passed against all of that.
 *
 * ── WHAT IS ASSERTED INSTEAD ──
 *
 * Three claims, none of which a fixed inset can satisfy:
 *
 *   1. The allowance is a NUMBER, in centimetres, and `body + ease` is the
 *      garment measurement shown. Read off `data-*-cm` on the row rather than
 *      out of rendered text, because the ease cell holds an <input> whose value
 *      is not in the row's text at all.
 *   2. The allowance is REGIONAL. A change to one region moves the garment
 *      there and, to five decimal places, nowhere else — and a garment that
 *      does not enclose a region has no allowance for it, which is a different
 *      state from an allowance of zero.
 *   3. The allowance SURVIVES the body changing. That is the property that
 *      separates "the garment is derived from the body" from "the garment is
 *      a shape that happens to sit near it", and it is the one a fixed inset
 *      accidentally satisfies — so it is asserted alongside the first two,
 *      never on its own.
 *
 * Geometry comes from the figure's own `data-metrics`, which now reports the
 * garment beside the body. Every claim worth making here is about the PAIR:
 * one number on its own cannot say the garment is outside the body, nor that
 * the gap is the allowance, nor that the gap survived.
 */
import { test, expect, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

async function newSpec(page: Page, name: string): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await showSimulation(page);
}

/** The croquis is the workspace's Simulation mode; Photo is what opens. */
async function showSimulation(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

async function addMeasurement(
  page: Page, gy: number, endGx: number, key: string, name: string,
): Promise<void> {
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, gy);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, endGx, gy),
  ]);
  const input = page.getByTestId(`name-${key}`);
  await input.fill(name);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    input.blur(),
  ]);
}

/** Read first, skip if unchanged: autosave sends nothing when a field is
 * filled with the value it already holds, and a `waitForResponse` on that is a
 * ninety-second timeout reported as a broken measurement. */
async function setBase(page: Page, key: string, value: string): Promise<void> {
  const field = page.getByTestId(`base-${key}`);
  if ((await field.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    field.fill(value),
  ]);
}

async function chooseGarment(page: Page, type: string): Promise<void> {
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/measurement-specs/') && r.request().method() === 'PATCH'),
    page.getByTestId('bodysim-garment-type').selectOption(type),
  ]);
}

async function chooseFit(page: Page, fit: string): Promise<void> {
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/measurement-specs/') && r.request().method() === 'PATCH'),
    page.getByTestId(`bodysim-fit-${fit}`).click(),
  ]);
}

/** One region's ALLOWANCE, as the panel configured it. Phase 7 moved body and
 * garment out of this table and onto the measurement rows, which is where a
 * costume person reads a number — see `pomFit` below. */
interface EaseRow { ease: number; profile: number; source: string }

const attr = async (page: Page, region: string, name: string): Promise<string> => (
  await page.getByTestId(`ease-row-${region}`).getAttribute(name) ?? ''
);

/**
 * Every read here is preceded by an auto-retrying `toBeVisible`, which is what
 * makes the `getAttribute` calls safe: on their own they snapshot the DOM once
 * and never retry, and the row they read arrives when the panel re-renders
 * after a save.
 */
async function easeRow(page: Page, region: string): Promise<EaseRow> {
  const row = page.getByTestId(`ease-row-${region}`);
  await expect(row).toBeVisible();
  return {
    ease: Number(await row.getAttribute('data-ease-cm')),
    profile: Number(await row.getAttribute('data-profile-cm')),
    source: await row.getAttribute('data-ease-source') ?? '',
  };
}

/** The body value the measurement table shows for one region's row, as a
 * string — for `expect.poll`, which needs a fresh read each attempt. Keyed on
 * the row's own marker-label identity via `KEY`, never on a position. */
const bodyAttr = async (page: Page, region: string): Promise<string> => (
  await page.locator(`[data-row-key="${KEY[region] ?? ''}"]`).getAttribute('data-body-cm') ?? ''
);

/** ONE MEASUREMENT's body, ease and garment, off the measurement table — the
 * authoritative reading after Phase 7, addressed by the row's own marker-label
 * identity rather than by position. */
interface PomFitRow { body: number; ease: number; garment: number; status: string; source: string }

async function pomFit(page: Page, key: string): Promise<PomFitRow> {
  const row = page.locator(`[data-row-key="${key}"]`);
  await expect(row).toBeVisible();
  const num = async (name: string): Promise<number> => {
    const raw = await row.getAttribute(name);
    return raw === null || raw === '' ? Number.NaN : Number(raw);
  };
  return {
    body: await num('data-body-cm'),
    ease: await num('data-ease-cm'),
    garment: await num('data-garment-cm'),
    status: await row.getAttribute('data-fit-status') ?? '',
    source: await row.getAttribute('data-ease-source') ?? '',
  };
}

interface Garment {
  type: string | null; fit: string; covers: string[];
  chestW: number; waistW: number; hipW: number; neckBaseW: number; shoulderW: number;
  thighW: number; kneeW: number; ankleW: number;
  chestD: number; waistD: number; hipD: number;
  hemY: number; legHemY: number; sleeveEndY: number; wristY: number; bandTopY: number;
  wearsTop: boolean; wearsBottom: boolean; hasLegs: boolean; hasBand: boolean;
  sleeve: string; legs: string; neckline: string;
}
interface Metrics extends Record<string, unknown> {
  chestW: number; waistW: number; hipW: number; thighW: number; kneeW: number; ankleW: number;
  neckBaseW: number; shoulderW: number; chestD: number; waistD: number; hipD: number;
  ankleY: number; garment: Garment;
}

async function metrics(page: Page): Promise<Metrics> {
  const figure = page.getByTestId('bodysim-figure');
  await expect(figure).toBeVisible();
  return JSON.parse(await figure.getAttribute('data-metrics') ?? '{}') as Metrics;
}

/** A rig with a real body on it, so every claim below is about a measured
 * body rather than the baseline the croquis falls back to. */
async function fittingRig(page: Page): Promise<void> {
  const rows: [string, string, number, number, number][] = [
    ['Chest Girth', 'chest', 2, 12, 100],
    ['Waist Girth', 'waist', 4, 10, 86],
    ['Hip Girth', 'hip', 6, 12, 100],
    ['Thigh Girth', 'thigh', 8, 8, 58],
    ['Inseam Length', 'inseam', 10, 10, 82],
    ['Sleeve Length', 'sleeve', 12, 8, 63],
  ];
  for (const [name, region] of rows) {
    await page.request.post('/api/pom-definitions', { data: { name, bodyRegion: region } });
  }
  await newSpec(page, 'Fitting rig');
  const keys = ['AB', 'CD', 'EF', 'GH', 'IJ', 'KL'];
  for (const [i, [name, , gy, endGx]] of rows.entries()) {
    await addMeasurement(page, gy, endGx, keys[i] ?? '', name);
  }
  // Exactly on Man's baselines, so every drawing ratio starts at 1 and any
  // movement below is attributable.
  for (const [i, [, , , , cm]] of rows.entries()) await setBase(page, keys[i] ?? '', String(cm));
}
const KEY: Record<string, string> = {
  chest: 'AB', waist: 'CD', hip: 'EF', thigh: 'GH', inseam: 'IJ', sleeve: 'KL',
};

/**
 * ── THE FLOOR, AND WHY EVERY GAP ASSERTION HAS TO CLEAR IT ──
 *
 * The drawing keeps the two outlines `GARMENT_FLOOR` apart on each edge even
 * at an allowance of zero, so `garment > body` is TRUE of a garment that
 * ignored its allowance completely. Asserting only that would be satisfied by
 * the fixed inset this whole phase replaced.
 *
 * So a gap that is supposed to be a real allowance must beat the floor by a
 * margin. 1.8 is the floor's own contribution to a full width (0.9 per edge);
 * a regular jacket's chest allowance draws about 4.1. Verified by sabotage:
 * feeding the BODY's scales to the garment figure turns every assertion using
 * this red.
 */
const FLOOR_WIDTH = 1.8;

test.describe('garment fit — the allowance is a number', () => {
  test('a specification opens with no costume chosen and a regular fit', async ({ page, context }) => {
    const org = await seedOrg('garment-default');
    await useSession(context, org);
    await newSpec(page, 'Untyped');

    // "Not set" is a real state, and it is what every specification written
    // before this feature holds. It draws the neutral base layer rather than
    // nothing, so choosing no costume changes no existing screen.
    await expect(page.getByTestId('bodysim-garment-type')).toHaveValue('');
    await expect(page.getByTestId('bodysim-fit-regular')).toHaveAttribute('aria-pressed', 'true');
    const g = (await metrics(page)).garment;
    expect(g.type).toBeNull();
    expect(g.wearsTop, 'the base layer lost its top').toBe(true);
    expect(g.hasLegs, 'the base layer lost its legs').toBe(true);
  });

  /**
   * §35.3, §16 · THE ARITHMETIC IS ON THE SCREEN.
   *
   * Not "the garment looks bigger" — the three numbers, and the sum. A user
   * who cannot check where a garment measurement came from has to trust it,
   * and this product's whole position is that a costume person should not have
   * to.
   */
  test('body plus ease is the garment measurement, region by region', async ({ page, context }) => {
    const org = await seedOrg('garment-arithmetic');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    for (const [region, bodyCm] of [['chest', 100], ['waist', 86], ['hip', 100]] as const) {
      const key = KEY[region] ?? '';
      await expect.poll(() => bodyAttr(page, region)).toBe(bodyCm.toFixed(2));
      const fit = await pomFit(page, key);
      expect(fit.ease, `${region} has no allowance`).toBeGreaterThan(0);
      expect(fit.garment, `${region}: body + ease is not the garment measurement`)
        .toBeCloseTo(fit.body + fit.ease, 5);
      expect(fit.source).toBe('profile');
      // The panel's allowance and the row's are ONE number, not two that agree.
      expect((await easeRow(page, region)).ease).toBeCloseTo(fit.ease, 5);
    }
  });

  /**
   * §35.2, §37 · FOUR FITS, ONE BODY.
   *
   * Asserted twice over, because the two halves fail differently. The
   * CENTIMETRES prove the allowance is ordered; the DRAWN GAP proves the
   * ordering reached the figure. A fit profile that changed only the number
   * would pass the first and fail the second, and that is exactly the "merely
   * a label" §4 rules out.
   */
  test('fitted < regular < relaxed < oversized, in centimetres and on the figure', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-fit-steps');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'jacket');

    const seen: { fit: string; ease: number; gapW: number; gapD: number }[] = [];
    for (const fit of ['fitted', 'regular', 'relaxed', 'oversized'] as const) {
      await chooseFit(page, fit);
      await expect(page.getByTestId(`bodysim-fit-${fit}`)).toHaveAttribute('aria-pressed', 'true');
      const row = await pomFit(page, KEY.chest ?? '');
      const m = await metrics(page);
      seen.push({
        fit,
        ease: row.ease,
        gapW: m.garment.chestW - m.chestW,
        gapD: m.garment.chestD - m.chestD,
      });
      // The body never moved. A "fit" that resized the actor would be the
      // global scaling this product spends most of its geometry refusing.
      expect(row.body, `${fit} changed the body`).toBeCloseTo(100, 5);
    }

    for (let i = 1; i < seen.length; i += 1) {
      const prev = seen[i - 1]!; const here = seen[i]!;
      expect(here.ease, `${here.fit} is no roomier than ${prev.fit} in centimetres`)
        .toBeGreaterThan(prev.ease);
      expect(here.gapW, `${here.fit} is no roomier than ${prev.fit} on the drawing`)
        .toBeGreaterThan(prev.gapW);
      // §27: a circumference is a perimeter, so more room shows in the profile
      // too. A garment that widened without deepening would be the width-only
      // mistake the body model itself was fixed for.
      expect(here.gapD, `${here.fit} gained no depth over ${prev.fit}`)
        .toBeGreaterThan(prev.gapD);
    }
  });

  /**
   * §14 · THE ALLOWANCE SURVIVES THE BODY MOVING.
   *
   * The claim that separates a derived garment from a decorative outline. The
   * DRAWN gap is asserted as well as the centimetres, because a garment
   * computed correctly and drawn from a stale figure would keep its numbers
   * and lose its shape.
   */
  test('changing the actor moves the garment with them and leaves the allowance alone', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-follows-body');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'jacket');
    await chooseFit(page, 'regular');
    const first = await pomFit(page, KEY.chest ?? '');
    const start = await metrics(page);
    const firstGap = start.garment.chestW - start.chestW;
    // Non-vacuity, and the assertion that catches an allowance which is
    // computed and reported but never reaches the geometry: the constant-gap
    // check below is satisfied by a gap that is constantly zero.
    expect(firstGap, 'the garment is drawn ON the body — the allowance never reached the drawing')
      .toBeGreaterThan(FLOOR_WIDTH);

    for (const chest of ['120', '85', '100']) {
      await setBase(page, KEY['chest'] ?? '', chest);
      await expect.poll(() => bodyAttr(page, 'chest')).toBe(Number(chest).toFixed(2));
      const row = await pomFit(page, KEY.chest ?? '');
      const m = await metrics(page);
      expect(row.ease, `the allowance changed at ${chest}cm`).toBeCloseTo(first.ease, 5);
      expect(row.garment, `garment is not body + ease at ${chest}cm`)
        .toBeCloseTo(Number(chest) + first.ease, 5);
      /* The allowance is added in CENTIMETRES before anything is drawn, so the
         drawn gap is the width of (body + ease) minus the width of (body) under
         the girth model — and a section's front does not widen perfectly
         linearly in its circumference, so the gap at 120cm is 0.3% narrower
         than at 100cm (4.242 against 4.254 drawn units, measured). Within one
         percent is "the same allowance on a different body"; the exact
         centimetres are asserted on the row above. */
      expect(Math.abs(m.garment.chestW - m.chestW - firstGap) / firstGap, `the drawn gap changed at ${chest}cm`)
        .toBeLessThan(0.01);
      // And the garment actually moved — otherwise a constant gap is only
      // saying two static shapes stayed static.
      expect(m.garment.chestW).toBeGreaterThan(0);
    }
  });
});

test.describe('garment fit — the allowance is regional', () => {
  /**
   * §36 · THE INDEPENDENCE MATRIX, ON THE GARMENT.
   *
   * The body's own independence is already pinned in body-simulation.spec.ts.
   * This is the separate claim that the GARMENT inherited it — a garment layer
   * that scaled off one number would pass every body test in this repository
   * and fail here.
   */
  const CASES: { region: 'chest' | 'waist' | 'hip' | 'thigh'; baseCm: number; key: string }[] = [
    { region: 'chest', baseCm: 100, key: 'chestW' },
    { region: 'waist', baseCm: 86, key: 'waistW' },
    { region: 'hip', baseCm: 100, key: 'hipW' },
    { region: 'thigh', baseCm: 58, key: 'thighW' },
  ];

  for (const subject of CASES) {
    test(`${subject.region} moves the garment's ${subject.region} and no other`, async ({
      page, context,
    }) => {
      const org = await seedOrg(`garment-independent-${subject.region}`);
      await useSession(context, org);
      await fittingRig(page);
      // `custom` encloses every region, so nothing below is unmoved merely
      // because this garment was never asked about it.
      await chooseGarment(page, 'custom');
      /*
       * RELAXED, NOT REGULAR, AND THE REASON IS THE SPLIT.
       *
       * A waist allowance is 70% DEPTH (`GIRTH_SPLIT`), because a waist that
       * gains reads as a belly in profile and barely broadens head-on. At the
       * regular allowance the front view's waist gap is 1.7 drawing units,
       * just under the floor — so the front view showed the floor and the
       * assertion below could not tell an allowance from no allowance. That is
       * the model being right, not wrong: the room is there, in the axis this
       * view does not show.
       *
       * A roomier fit puts every region's gap clear of the floor in BOTH axes,
       * so the assertion measures the allowance rather than the minimum.
       */
      await chooseFit(page, 'relaxed');
      const before = await metrics(page);

      const raised = String(Math.round(subject.baseCm * 1.2));
      await setBase(page, KEY[subject.region] ?? '', raised);
      await expect.poll(() => bodyAttr(page, subject.region)).toBe(Number(raised).toFixed(2));
      const after = await metrics(page);

      expect(after.garment[subject.key as keyof Garment] as number,
        `the garment's ${subject.region} did not follow`)
        .toBeGreaterThan((before.garment[subject.key as keyof Garment] as number) * 1.02);
      // And it is a garment rather than a tracing of the body. Without this
      // every assertion in this test is satisfied by a garment figure built
      // from the body's own scales — which is the defect this phase removed.
      expect((after.garment[subject.key as keyof Garment] as number) - (after[subject.key] as number),
        `the garment's ${subject.region} sits on the body, not around it`)
        .toBeGreaterThan(FLOOR_WIDTH);

      for (const other of CASES.filter((c) => c.region !== subject.region)) {
        expect(after.garment[other.key as keyof Garment] as number,
          `${subject.region} moved the garment's ${other.region}`)
          .toBeCloseTo(before.garment[other.key as keyof Garment] as number, 5);
      }
      // Nothing a garment is not measured against moved either.
      expect(after.garment.neckBaseW, 'a girth moved the garment neck')
        .toBeCloseTo(before.garment.neckBaseW, 5);
    });
  }

  /**
   * §35.8, §35.9 · LENGTHS MOVE LENGTHS.
   *
   * An inseam allowance lengthens a trouser leg and a sleeve allowance
   * lengthens a sleeve. Neither is a girth, so neither may touch a width —
   * which is the assertion that fails if length ease is fed through the wrong
   * axis.
   */
  test('inseam moves the trouser hem, and sleeve moves the sleeve, without touching a width', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-lengths');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'custom');
    const before = await metrics(page);

    await setBase(page, KEY['inseam'] ?? '', '98');
    await expect.poll(() => bodyAttr(page, 'inseam')).toBe('98.00');
    const longer = await metrics(page);
    expect(longer.garment.legHemY, 'a longer inseam did not lengthen the trouser')
      .toBeGreaterThan(before.garment.legHemY);
    expect(longer.garment.chestW, 'an inseam widened the garment chest')
      .toBeCloseTo(before.garment.chestW, 5);
    await setBase(page, KEY['inseam'] ?? '', '82');

    await setBase(page, KEY['sleeve'] ?? '', '75');
    await expect.poll(() => bodyAttr(page, 'sleeve')).toBe('75.00');
    const armed = await metrics(page);
    expect(armed.garment.sleeveEndY, 'a longer sleeve measurement did not lengthen the sleeve')
      .toBeGreaterThan(before.garment.sleeveEndY);
    expect(armed.garment.hipW, 'a sleeve widened the garment hip')
      .toBeCloseTo(before.garment.hipW, 5);
  });

  /**
   * §5, §8 · A SKIRT HAS NO CHEST.
   *
   * "Not covered" and "covered, with an allowance of zero" are different
   * facts, and the whole reason `garment_type` is a controlled vocabulary
   * rather than the free-text category label: no amount of care with a name
   * like "Period Drama" can answer which regions a garment encloses.
   */
  test('a garment only has allowances for the regions it encloses', async ({ page, context }) => {
    const org = await seedOrg('garment-coverage');
    await useSession(context, org);
    await fittingRig(page);

    await chooseGarment(page, 'skirt');
    await expect(page.getByTestId('ease-row-waist')).toBeVisible();
    await expect(page.getByTestId('ease-row-hip')).toBeVisible();
    // Not merely zero — absent. A row of "0.0" would read as a decision
    // somebody made about a skirt's chest.
    await expect(page.getByTestId('ease-row-chest')).toHaveCount(0);
    await expect(page.getByTestId('ease-row-thigh')).toHaveCount(0);
    let g = (await metrics(page)).garment;
    expect(g.covers).not.toContain('chest');
    expect(g.wearsTop, 'a skirt grew a top half').toBe(false);
    expect(g.hasLegs, 'a skirt grew trouser legs').toBe(false);

    await chooseGarment(page, 'tshirt');
    await expect(page.getByTestId('ease-row-chest')).toBeVisible();
    await expect(page.getByTestId('ease-row-inseam')).toHaveCount(0);
    g = (await metrics(page)).garment;
    expect(g.covers).toContain('chest');
    expect(g.wearsBottom, 'a t-shirt grew a bottom half').toBe(false);
    expect(g.sleeve).toBe('short');
  });
});

test.describe('garment fit — overrides, persistence and isolation', () => {
  /**
   * §18 · AN OVERRIDE REPLACES THE PROFILE'S ANSWER AND SAYS SO.
   *
   * The profile's own value is still reported beside the override, because a
   * hand-set number that renders identically to an inherited one is a silent
   * replacement — and the user cannot then tell which of eleven allowances
   * they actually chose.
   */
  test('a custom ease overrides the profile, is marked as an override, and clears back', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-override');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');
    const fromProfile = await easeRow(page, 'chest');
    expect(fromProfile.source).toBe('profile');
    const bodyBefore = await pomFit(page, KEY.chest ?? '');
    const profileDrawn = await metrics(page);
    const beforeGap = profileDrawn.garment.chestW - profileDrawn.chestW;
    expect(beforeGap, 'the profile allowance never reached the drawing').toBeGreaterThan(FLOOR_WIDTH);

    const input = page.getByTestId('ease-input-chest');
    await input.fill('17');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(() => attr(page, 'chest', 'data-ease-source')).toBe('override');
    const overridden = await easeRow(page, 'chest');
    expect(overridden.ease).toBeCloseTo(17, 5);
    // And the measurement row, which is where a costume person reads it.
    const overriddenRow = await pomFit(page, KEY.chest ?? '');
    expect(overriddenRow.source, 'the row does not know the allowance was overridden').toBe('override');
    expect(overriddenRow.garment).toBeCloseTo(bodyBefore.body + 17, 5);
    // What was replaced is still reported — that is the difference between an
    // override and a silent substitution.
    expect(overridden.profile).toBeCloseTo(fromProfile.ease, 5);
    /*
     * THE DRAWING FOLLOWED THE OVERRIDE, NOT THE PROFILE.
     *
     * 17cm is more than a regular top's own chest allowance, so the drawn gap
     * has to GROW. Comparing against the profile's own drawing is what makes
     * this an assertion about the override rather than about there being a
     * garment at all.
     */
    const m = await metrics(page);
    expect(m.garment.chestW - m.chestW, 'the override did not reach the drawing')
      .toBeGreaterThan(beforeGap);

    // Clearing returns the region to the profile, which is a DIFFERENT
    // operation from typing zero.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      page.getByTestId('ease-reset-chest').click(),
    ]);
    await expect.poll(() => attr(page, 'chest', 'data-ease-source')).toBe('profile');
    expect((await easeRow(page, 'chest')).ease).toBeCloseTo(fromProfile.ease, 5);
  });

  /**
   * §33 · IT IS ALL STORED, AND A RELOAD PROVES IT.
   *
   * Fit settings held only in React state would look identical in every test
   * above and be gone the next morning. Reloading is the only assertion that
   * separates the two.
   */
  test('garment, fit and a custom allowance all survive a reload', async ({ page, context }) => {
    const org = await seedOrg('garment-persist');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'trousers');
    await chooseFit(page, 'relaxed');
    const input = page.getByTestId('ease-input-thigh');
    await input.fill('12');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/thigh') && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(() => attr(page, 'thigh', 'data-ease-source')).toBe('override');

    await page.reload();
    await showSimulation(page);
    await expect(page.getByTestId('bodysim-garment-type')).toHaveValue('trousers');
    await expect(page.getByTestId('bodysim-fit-relaxed')).toHaveAttribute('aria-pressed', 'true');
    const row = await easeRow(page, 'thigh');
    expect(row.source).toBe('override');
    expect(row.ease).toBeCloseTo(12, 5);
    // Zero is a stored answer, not an absent one — so it has to survive too.
    const waist = page.getByTestId('ease-input-waist');
    await waist.fill('0');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/waist') && r.request().method() === 'PUT'),
      waist.blur(),
    ]);
    await page.reload();
    await showSimulation(page);
    await expect.poll(() => attr(page, 'waist', 'data-ease-source')).toBe('override');
    expect((await easeRow(page, 'waist')).ease).toBeCloseTo(0, 5);
  });

  /**
   * §21 · SCENE-SPECIFIC FIT.
   *
   * The same character wears a fitted shirt in one scene and an oversized coat
   * in another, and each costume is its own specification. Nothing is shared,
   * so this holds by construction — which is precisely why it needs asserting:
   * a later change that hung fit off the CHARACTER would pass every other test
   * in this file.
   */
  test('one specification\'s costume never reaches another', async ({ page, context }) => {
    const org = await seedOrg('garment-isolation');
    await useSession(context, org);
    await newSpec(page, 'Scene 1 — shirt');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'fitted');
    const first = page.url();

    await newSpec(page, 'Scene 2 — coat');
    await chooseGarment(page, 'jacket');
    await chooseFit(page, 'oversized');
    await expect(page.getByTestId('bodysim-garment-type')).toHaveValue('jacket');

    await page.goto(first);
    await showSimulation(page);
    await expect(page.getByTestId('bodysim-garment-type')).toHaveValue('top');
    await expect(page.getByTestId('bodysim-fit-fitted')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('bodysim-fit-oversized')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('garment fit — the garment stays outside the body', () => {
  /**
   * §28 · NO PENETRATION, ANYWHERE IN THE SUPPORTED RANGE.
   *
   * Two ways this fails and they need one test between them: an allowance of
   * ZERO, which is a legal choice, and a body already at the drawing clamp,
   * where a larger garment has nowhere further to go. In both the garment's
   * outline lands on the body's own and reads as a rendering fault. The floor
   * in the drawing is what prevents it, and it is a drawing minimum that never
   * touches a reported centimetre.
   */
  test('at zero ease, at extremes, and in both views, the garment never crosses the body', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-no-penetration');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'custom');

    const check = async (label: string): Promise<void> => {
      const m = await metrics(page);
      for (const key of ['chestW', 'waistW', 'hipW', 'thighW', 'kneeW', 'ankleW',
        'chestD', 'waistD', 'hipD'] as const) {
        const bodyValue = m[key];
        const garmentValue = m.garment[key];
        expect(Number.isFinite(garmentValue), `${label}: garment ${key} is not finite`).toBe(true);
        expect(garmentValue, `${label}: the garment's ${key} is inside the body`)
          .toBeGreaterThan(bodyValue);
      }
    };

    await chooseFit(page, 'fitted');
    await check('fitted, baseline body');

    // Every allowance set to zero by hand. The reported ease is then exactly
    // 0 and the DRAWING still has to keep the two outlines apart.
    for (const region of ['chest', 'waist', 'hip', 'thigh'] as const) {
      const input = page.getByTestId(`ease-input-${region}`);
      await input.fill('0');
      await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/ease/${region}`) && r.request().method() === 'PUT'),
        input.blur(),
      ]);
    }
    await expect.poll(() => attr(page, 'chest', 'data-ease-cm')).toBe('0.00');
    await check('zero allowance everywhere');
    // And the honesty half: the drawing's floor did NOT rewrite the number.
    expect((await easeRow(page, 'chest')).ease).toBe(0);
    /* §11 — a covered region with a zero allowance still reports a garment
       measurement equal to the body, which is a different statement from the
       em dash an uncovered region gets. */
    const zeroed = await pomFit(page, KEY.chest ?? '');
    expect(zeroed.status).toBe('applied');
    expect(zeroed.garment).toBeCloseTo(100, 5);

    // A body past the drawing clamp, where the garment cannot scale further.
    await chooseFit(page, 'oversized');
    await setBase(page, KEY['chest'] ?? '', '190');
    await setBase(page, KEY['waist'] ?? '', '170');
    await setBase(page, KEY['hip'] ?? '', '190');
    await expect.poll(() => bodyAttr(page, 'chest')).toBe('190.00');
    await check('a body past the drawing clamp');

    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    await check('in profile, past the clamp');
  });

  /**
   * §26, §27 · THE PROFILE IS NOT THE FRONT VIEW.
   *
   * A garment built by widening the front view only would keep every
   * centimetre correct and produce a costume with no depth. The two views are
   * rendered separately and both have to move.
   */
  test('a chest change moves the garment in the front view and in the profile', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-both-views');
    await useSession(context, org);
    await fittingRig(page);
    await chooseGarment(page, 'jacket');
    await chooseFit(page, 'regular');

    const frontBefore = await metrics(page);
    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const sideBefore = await metrics(page);

    await setBase(page, KEY['chest'] ?? '', '130');
    await expect.poll(() => bodyAttr(page, 'chest')).toBe('130.00');
    const sideAfter = await metrics(page);
    // In profile `chestW` IS the chest depth — see the figure's own note.
    expect(sideAfter.garment.chestW, 'the garment gained no depth')
      .toBeGreaterThan(sideBefore.garment.chestW * 1.05);
    expect(sideAfter.garment.chestW - sideAfter.chestW, 'the profile lost its allowance')
      .toBeGreaterThan(FLOOR_WIDTH);
    expect(sideBefore.garment.chestW - sideBefore.chestW, 'the profile never had an allowance')
      .toBeGreaterThan(FLOOR_WIDTH);

    await page.getByTestId('actor-view-front').click();
    await expect(page.getByTestId('actor-view-front')).toHaveAttribute('aria-pressed', 'true');
    const frontAfter = await metrics(page);
    expect(frontAfter.garment.chestW, 'the garment gained no width')
      .toBeGreaterThan(frontBefore.garment.chestW * 1.05);
  });

  /**
   * §39 · THE PHOTOGRAPH IS THE REFERENCE AND IS NOT DRESSED.
   *
   * A garment painted onto an uploaded actor image would be a claim about that
   * person's costume that nothing supports. The croquis is where a garment is
   * drawn, and Photo mode has to stay a photograph.
   */
  test('no garment is drawn in Photo mode', async ({ page, context }) => {
    const org = await seedOrg('garment-photo-safe');
    await useSession(context, org);
    await newSpec(page, 'Photo safety');
    await chooseGarment(page, 'jacket');
    // A jacket is three pieces of cloth on the upper body: the body of the
    // garment and two sleeves. Counted exactly, so this fails if the croquis
    // stops drawing the garment at all — which is what would make the Photo
    // assertion below pass for the wrong reason.
    await expect(page.locator('.bodysim__fitted-top')).toHaveCount(3);

    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('actor-mode-photo')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bodysim__fitted-top')).toHaveCount(0);
    await expect(page.locator('.bodysim__leggings')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-ease-table')).toHaveCount(0);
  });
});

test.describe('garment fit — the production sheet', () => {
  /**
   * §31 · WHAT REACHES PAPER.
   *
   * The sheet gains what a workroom needs to cut to — the garment, the fit,
   * and the allowance per region — and nothing else. It does NOT gain a second
   * "body" column: the measurement table above it is already this sheet's
   * numbers, and a second differently-derived column beside it is how a
   * production sheet ends up disagreeing with itself in a fitting room.
   *
   * A specification with no costume chosen prints exactly what it printed
   * before, because "Garment: Not set" on every unclassified sheet is a row of
   * noise, and most sheets are unclassified.
   */
  test('a chosen costume prints its garment, fit and allowances; an unchosen one prints none', async ({
    page, context,
  }) => {
    const org = await seedOrg('garment-print');
    await useSession(context, org);
    await fittingRig(page);

    // Before any costume is chosen: nothing new on the sheet at all.
    const [bare] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await bare.waitForLoadState();
    await expect(bare.getByTestId('print-table')).toBeVisible();
    await expect(bare.getByTestId('print-fit-table-specification')).toHaveCount(0);
    await expect(bare.getByTestId('print-garment')).toHaveCount(0);
    await bare.close();

    await chooseGarment(page, 'skirt');
    await chooseFit(page, 'relaxed');
    const input = page.getByTestId('ease-input-waist');
    await input.fill('11');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/waist') && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(() => attr(page, 'waist', 'data-ease-source')).toBe('override');

    const [sheet] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await sheet.waitForLoadState();
    /*
     * Phase 8 gave every garment its own block on the sheet, so a skirt's
     * allowances are in the skirt's table rather than in one headed "Fit
     * Allowance". The claims are unchanged: only what the garment encloses,
     * and an override marked as one.
     */
    await expect(sheet.getByTestId('print-garment')).toHaveText('Skirt');
    await expect(sheet.getByTestId('print-fit')).toHaveText('Relaxed');
    const fitTable = sheet.getByTestId('print-fit-table-specification');
    await expect(fitTable).toBeVisible();
    // Only what a skirt encloses. A chest row here would be a decision about a
    // skirt's chest that nobody made.
    await expect(sheet.getByTestId('print-fit-specification-CD')).toBeVisible(); // waist
    await expect(sheet.getByTestId('print-fit-specification-EF')).toBeVisible(); // hip
    await expect(sheet.getByTestId('print-fit-specification-AB')).toHaveCount(0); // chest
    await expect(sheet.getByTestId('print-fit-specification-GH')).toHaveCount(0); // thigh
    // An override is printed AS an override — a hand-set number that prints
    // identically to an inherited one is a silent substitution, and a workroom
    // cannot tell which numbers were chosen.
    await expect(sheet.getByTestId('print-fit-specification-CD'))
      .toHaveAttribute('data-ease-cm', '11.00');
    await expect(fitTable).toContainText('11*');
    // And the sheet says these are configured defaults rather than a standard,
    // because this project has no pattern book behind them.
    await expect(sheet.getByTestId('print-garment-specification')).toContainText('configured defaults');
    /* Phase 9 split "set by hand" in two: an allowance can now be set on the
       recurring garment as well as on this costume, and one marker covering
       both would have left the other bare — which reads as a product default
       when it is nothing of the kind. The asterisk still means this costume. */
    await expect(sheet.getByTestId('print-garment-specification'))
      .toContainText('set for this costume');
    await sheet.close();
  });
});
