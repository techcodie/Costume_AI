/**
 * ══ ONE POM → ONE BODY → ONE EASE → ONE GARMENT ══
 *
 * Phase 6 proved `garment = body + ease` on the FIGURE. This file proves it on
 * the MEASUREMENT ROW, which is where a costume supervisor actually reads a
 * number, and proves that the row, the figure and the production sheet are one
 * calculation rather than three that agree today.
 *
 * ── WHAT THESE TESTS ARE WATCHING FOR ──
 *
 * Every assertion below is aimed at a way the three numbers could come apart
 * WITHOUT anything going red on its own:
 *
 *   · the table computing an allowance the drawing does not use;
 *   · the print route recomputing instead of asking;
 *   · grading running on a garment measurement and then adding ease again;
 *   · a tolerance leaking into the sum;
 *   · a stale PATCH response overwriting a newer keystroke;
 *   · an uncovered region rendering as `0` — which reads as "cut it to the
 *     body", the opposite instruction from "this costume has no such part".
 *
 * Each of those was deliberately introduced and confirmed red; see the phase
 * report for the sabotage table.
 *
 * ── AND WHY EVERY NUMBER IS READ FROM A `data-*-cm` ATTRIBUTE ──
 *
 * The rendered text is formatted, rounded and unit-converted. The attributes
 * are centimetres to two places, always, so an assertion about the ARITHMETIC
 * is not silently also an assertion about the display unit.
 */
import { test, expect, type Page } from '@playwright/test';
import postgres from 'postgres';

import { at, OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
}

async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [character] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'HERO', 'Hero', 1, 1)
      returning id`;
    return character?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function newSpec(page: Page, name: string): Promise<void> {
  await page.goto(at('/measurements/specs'));
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

/**
 * Draw a measurement, name it, and TAG IT EXPLICITLY.
 *
 * The region select is used rather than relying on the POM library entry's own
 * tag, because an explicit region is what a user leaves behind and it is the
 * state every assertion here is about. Tagging a previously untagged row also
 * proposes that region's measurement type, which is what keeps a girth
 * allowance applicable to a girth.
 */
async function addMeasurement(
  page: Page, gy: number, endGx: number, key: string, name: string, region: string,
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
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    page.getByTestId(`region-${key}`).selectOption(region),
  ]);
}

/** Read first, skip if unchanged: autosave sends nothing when a field is
 * filled with the value it already holds, and a `waitForResponse` on that is a
 * ninety-second timeout reported as a broken measurement. */
async function setBody(page: Page, key: string, value: string, field = 'base'): Promise<void> {
  const input = page.getByTestId(`${field}-${key}`);
  if ((await input.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    input.fill(value),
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

/**
 * Select a row, whichever state it is in. The click TOGGLES, and a freshly
 * drawn measurement arrives already selected — so a bare click is as likely to
 * deselect as to select, and the test that assumed otherwise passed or failed
 * on which row had been drawn last.
 */
async function selectRow(page: Page, key: string): Promise<void> {
  const row = page.locator(`[data-row-key="${key}"]`);
  await expect(row).toBeVisible();
  if ((await row.getAttribute('class') ?? '').includes('is-selected')) return;
  await row.locator('td').first().click();
  await expect(row).toHaveClass(/is-selected/);
}

interface Fit { body: number; ease: number; garment: number; status: string; source: string; region: string; shared: number }

/**
 * ONE MEASUREMENT's three numbers, addressed by the row's own marker-label
 * identity — never `nth(i)`, because the array order the API returns is not
 * the order anything here reasons about.
 *
 * The `toBeVisible` in front of the reads is what makes them safe: a bare
 * `getAttribute` snapshots the DOM once and never retries, and these rows
 * re-render when a save lands.
 */
async function fitOf(page: Page, key: string): Promise<Fit> {
  const row = page.locator(`[data-row-key="${key}"]`);
  await expect(row).toBeVisible();
  const num = async (name: string): Promise<number> => {
    const raw = await row.getAttribute(name);
    // NaN, never 0. A fallback inside the assertion's own permitted range is
    // how a failed read turns into a green run that measured nothing.
    return raw === null || raw === '' ? Number.NaN : Number(raw);
  };
  return {
    body: await num('data-body-cm'),
    ease: await num('data-ease-cm'),
    garment: await num('data-garment-cm'),
    shared: await num('data-shared'),
    status: await row.getAttribute('data-fit-status') ?? '',
    source: await row.getAttribute('data-ease-source') ?? '',
    region: await row.getAttribute('data-region') ?? '',
  };
}

/** One size CELL's body and garment, for a size chart. */
async function cellFit(page: Page, key: string, size: string): Promise<{ body: number; garment: number; status: string }> {
  const cell = page.locator(`[data-row-key="${key}"] [data-testid="cell-${key}-${size}"]`).locator('xpath=..');
  await expect(cell).toBeVisible();
  const num = async (name: string): Promise<number> => {
    const raw = await cell.getAttribute(name);
    return raw === null || raw === '' ? Number.NaN : Number(raw);
  };
  return { body: await num('data-body-cm'), garment: await num('data-garment-cm'), status: await cell.getAttribute('data-fit-status') ?? '' };
}

/** A character specification with one tagged chest measurement on it. */
async function chestRig(page: Page, org: Seeded, name: string): Promise<void> {
  const characterId = await seedCharacter(org);
  await newSpec(page, name);
  await page.getByTestId('spec-editor-character').selectOption(characterId);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
  await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
  await setBody(page, 'AB', '100', 'value');
}

test.describe('the unified model — one measurement, three numbers', () => {
  /**
   * §37 · THE ARITHMETIC, AT THREE BODIES.
   *
   * `garment - body === ease` at every value, and the allowance itself does not
   * move when the body does — the pair that separates a derived garment from a
   * figure that was scaled along with everything else.
   */
  test('body plus ease is the garment measurement, at every body value', async ({ page, context }) => {
    const org = await seedOrg('fit-arithmetic');
    await useSession(context, org);
    await chestRig(page, org, 'Arithmetic');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    const first = await fitOf(page, 'AB');
    expect(first.status).toBe('applied');
    // Non-vacuity: `garment - body === ease` is trivially true of zero.
    expect(first.ease, 'a regular top carries no chest allowance').toBeGreaterThan(0);

    for (const body of ['100', '110', '120', '55', '150']) {
      await setBody(page, 'AB', body, 'value');
      await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(Number(body));
      const fit = await fitOf(page, 'AB');
      expect(fit.ease, `the allowance moved at ${body}cm`).toBeCloseTo(first.ease, 5);
      expect(fit.garment, `garment is not body + ease at ${body}cm`).toBeCloseTo(Number(body) + first.ease, 5);
      // §41 — finite and determinate at the extremes, not merely non-zero.
      expect(Number.isFinite(fit.garment)).toBe(true);
    }
  });

  /**
   * §14 · THE TABLE AND THE FIGURE ARE ONE READING.
   *
   * The panel's compact summary is computed by the same call the row is, so
   * this is not "two numbers that match" — it is one number rendered twice, and
   * the test would go red the moment somebody gave either its own arithmetic.
   */
  test('the figure summary and the measurement row are the same three numbers', async ({ page, context }) => {
    const org = await seedOrg('fit-one-reading');
    await useSession(context, org);
    await chestRig(page, org, 'One reading');
    await chooseGarment(page, 'jacket');
    await chooseFit(page, 'relaxed');
    await selectRow(page, 'AB');

    const summary = page.getByTestId('bodysim-fit-summary');
    await expect(summary).toBeVisible();
    const row = await fitOf(page, 'AB');
    expect(row.ease).toBeGreaterThan(0);
    await expect(summary).toHaveAttribute('data-body-cm', row.body.toFixed(2));
    await expect(summary).toHaveAttribute('data-ease-cm', row.ease.toFixed(2));
    await expect(summary).toHaveAttribute('data-garment-cm', row.garment.toFixed(2));

    // And the allowance the panel's own table offers for editing is that same
    // number — not a third one that happens to agree.
    await expect(page.getByTestId('ease-row-chest')).toHaveAttribute('data-ease-cm', row.ease.toFixed(2));
  });

  /**
   * §14, §18 · THE OUTLINE IS DRAWN AT THE GARMENT MEASUREMENT — the exact one.
   *
   * ── WHY THE OBVIOUS ASSERTIONS DO NOT COVER THIS ──
   *
   * Everything else here compares a drawn gap to ANOTHER drawn gap: roomier
   * fits draw wider, a bigger body moves the outline with it, the allowance
   * survives. All of those are RATIOS, and every one of them is satisfied by a
   * drawing that uses an allowance of its own — 1.6× the real one, say — as
   * long as it uses it consistently. Feeding the figure a scaled ease turned
   * NONE of the twenty-nine tests red. The numbers said 11cm and the picture
   * showed 17.6, and nothing anywhere disagreed.
   *
   * ── THE CLAIM THAT PINS IT ──
   *
   * A garment IS the body evaluated at the garment's measurements. So the
   * garment outline for a 100cm chest with 12cm of ease must be the SAME SHAPE
   * as the body outline of a 112cm chest — not similar, not proportional, the
   * same, to three decimal places in the drawing's own units.
   *
   * That has no ratio in it and no threshold to tune. Any allowance the drawing
   * invents for itself lands somewhere other than 112 and the shapes part.
   *
   * Every other region's allowance is zeroed first, so the only difference
   * between the two figures is the one being measured — a garment waist would
   * otherwise pull the garment chest through the silhouette's own blending and
   * make the comparison approximate for a reason that has nothing to do with
   * the claim.
   */
  test('the garment outline is the body outline at body plus ease, exactly', async ({ page, context }) => {
    const org = await seedOrg('fit-outline');
    await useSession(context, org);
    await chestRig(page, org, 'Outline');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    const setEase = async (region: string, cm: string): Promise<void> => {
      const input = page.getByTestId(`ease-input-${region}`);
      if ((await input.inputValue()) === cm) return;
      await input.fill(cm);
      await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/ease/${region}`) && r.request().method() === 'PUT'),
        input.blur(),
      ]);
    };
    /* A shirt's own regions, from the Phase 6 pattern — zeroed so the chest is
       the only place the two figures can differ. */
    for (const region of ['neck', 'shoulder', 'waist', 'sleeve', 'hip']) await setEase(region, '0');
    await setEase('chest', '12');
    await expect.poll(async () => (await fitOf(page, 'AB')).garment).toBe(112);

    const dressed = await figure(page);
    // Non-vacuity: 12cm is far outside the drawing's minimum clearance, so the
    // shapes below are being compared on a real allowance rather than on the
    // floor both figures would sit at anyway.
    expect(dressed.garment.chestW - dressed.chestW, 'the allowance never reached the drawing')
      .toBeGreaterThan(1.8);

    /* Now the same body wearing nothing, measured 12cm larger. */
    await setEase('chest', '0');
    await setBody(page, 'AB', '112', 'value');
    await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(112);
    const bare = await figure(page);

    expect(dressed.garment.chestW, 'the garment is not drawn at body + ease')
      .toBeCloseTo(bare.chestW, 3);
    expect(dressed.garment.chestD, 'the garment depth is not drawn at body + ease')
      .toBeCloseTo(bare.chestD, 3);
    // And the body figure did not move while the garment did — the pair that
    // says these are two figures rather than one scaled twice.
    expect(dressed.chestW).toBeLessThan(bare.chestW);
  });

  /**
   * §36, §6, §11 · COVERED, NOT COVERED, AND COVERED WITH NOTHING ADDED.
   *
   * The three states a region can be in, and the two that are commonly
   * conflated. An uncovered region rendering `0` would tell a cutter to cut to
   * the body; it has to say nothing at all instead.
   */
  test('a garment applies its allowance to the regions it encloses and to no others', async ({ page, context }) => {
    const org = await seedOrg('fit-coverage');
    await useSession(context, org);
    const characterId = await seedCharacter(org);
    await newSpec(page, 'Coverage');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    await addMeasurement(page, 16, 10, 'CD', 'Waist Girth', 'waist');
    await addMeasurement(page, 26, 8, 'EF', 'Thigh Girth', 'thigh');
    for (const [key, cm] of [['AB', '100'], ['CD', '86'], ['EF', '58']] as const) {
      await setBody(page, key, cm, 'value');
    }

    /* The Phase 6 patterns themselves, not a second list invented here. */
    const expected: Record<string, Record<string, 'applied' | 'uncovered'>> = {
      top: { AB: 'applied', CD: 'applied', EF: 'uncovered' },
      trousers: { AB: 'uncovered', CD: 'applied', EF: 'applied' },
      dress: { AB: 'applied', CD: 'applied', EF: 'uncovered' },
      skirt: { AB: 'uncovered', CD: 'applied', EF: 'uncovered' },
    };
    for (const [garment, rows] of Object.entries(expected)) {
      await chooseGarment(page, garment);
      await expect.poll(async () => (await fitOf(page, 'AB')).status).toBe(rows.AB);
      for (const [key, status] of Object.entries(rows)) {
        const fit = await fitOf(page, key);
        expect(fit.status, `${garment}: ${key} (${fit.region})`).toBe(status);
        if (status === 'applied') {
          expect(fit.ease, `${garment}: ${fit.region} has an allowance of nothing`).toBeGreaterThan(0);
          expect(fit.garment).toBeCloseTo(fit.body + fit.ease, 5);
        } else {
          // NOT zero. `Number.NaN` here is the attribute being EMPTY, which is
          // what renders as an em dash.
          expect(Number.isNaN(fit.ease), `${garment}: ${fit.region} reported an allowance`).toBe(true);
          expect(Number.isNaN(fit.garment)).toBe(true);
          await expect(page.getByTestId(`garment-${key}`)).toHaveText('—');
        }
      }
    }

    /* §11 — a covered region whose allowance is set to zero is NOT the same
       state, and must keep reporting a garment measurement. */
    await chooseGarment(page, 'top');
    const zero = page.getByTestId('ease-input-chest');
    await zero.fill('0');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      zero.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).ease).toBe(0);
    const zeroed = await fitOf(page, 'AB');
    expect(zeroed.status).toBe('applied');
    expect(zeroed.garment).toBeCloseTo(100, 5);
    await expect(page.getByTestId('garment-AB')).not.toHaveText('—');
  });

  /**
   * §14 · WHERE THE TABLE AND THE FIGURE ASK DIFFERENT QUESTIONS.
   *
   * Two measurements tagged to one region is legal and ordinary — a chest over
   * the bust and a chest under the arm, both real. The croquis has one chest,
   * so it draws their average, and each ROW keeps its own value.
   *
   * That is the single place a reader can compare a number on the table with
   * the shape beside it and find them different for a good reason. Unmarked it
   * would be indistinguishable from a defect, so it is marked — and this
   * asserts the marking, not just the arithmetic.
   */
  test('two measurements in one region keep their own figures and say the drawing averages them', async ({
    page, context,
  }) => {
    const org = await seedOrg('fit-shared');
    await useSession(context, org);
    const characterId = await seedCharacter(org);
    await newSpec(page, 'Shared region');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Over Bust', 'chest');
    await addMeasurement(page, 14, 12, 'CD', 'Chest Under Arm', 'chest');
    await setBody(page, 'AB', '104', 'value');
    await setBody(page, 'CD', '96', 'value');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    await expect.poll(async () => (await fitOf(page, 'AB')).shared).toBe(2);
    const over = await fitOf(page, 'AB');
    const under = await fitOf(page, 'CD');

    // Each row is ITS OWN measurement, not the average — that is the whole
    // point of a row.
    expect(over.body).toBeCloseTo(104, 5);
    expect(under.body).toBeCloseTo(96, 5);
    expect(over.garment).toBeCloseTo(104 + over.ease, 5);
    expect(under.garment).toBeCloseTo(96 + under.ease, 5);
    expect(over.ease, 'one region, one allowance').toBeCloseTo(under.ease, 5);

    // And both rows say why the figure will not match either of them exactly.
    await expect(page.getByTestId('shared-AB')).toBeVisible();
    await expect(page.getByTestId('shared-CD')).toContainText('2 measurements');

    /* The figure draws the mean of 104 and 96. Moving both rows to 100 must
       leave it exactly where it was — which is true of the average and of no
       single row's value, so this cannot pass by reading one of them. */
    const drawnAtMean = await figure(page);
    await setBody(page, 'AB', '100', 'value');
    await setBody(page, 'CD', '100', 'value');
    await expect.poll(async () => (await fitOf(page, 'CD')).body).toBe(100);
    const drawnAt100 = await figure(page);
    expect(drawnAt100.chestW, 'the figure was not drawing the average').toBeCloseTo(drawnAtMean.chestW, 3);
    expect(drawnAt100.garment.chestW).toBeCloseTo(drawnAtMean.garment.chestW, 3);
    // Non-vacuity: the chest is actually being driven, not sitting at a
    // baseline both readings would share.
    expect((await fitOf(page, 'AB')).garment).toBeCloseTo(100 + over.ease, 5);
  });

  /**
   * §9, §38 · AN OVERRIDE IS VISIBLE AS ONE, AND SURVIVES A FIT CHANGE.
   *
   * The second half is the one worth having: a fit profile that silently
   * reclaimed a hand-set allowance would be indistinguishable from one that
   * respected it until somebody noticed a number they typed had gone.
   */
  test('a custom allowance is marked as custom and outlives a change of fit', async ({ page, context }) => {
    const org = await seedOrg('fit-override');
    await useSession(context, org);
    await chestRig(page, org, 'Override');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    const before = await fitOf(page, 'AB');
    expect(before.source).toBe('profile');
    expect(before.ease).toBeGreaterThan(0);

    const input = page.getByTestId('ease-input-chest');
    await input.fill('7');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).source).toBe('override');
    const overridden = await fitOf(page, 'AB');
    expect(overridden.ease).toBeCloseTo(7, 5);
    expect(overridden.garment).toBeCloseTo(107, 5);
    // The body was not touched by any of it.
    expect(overridden.body).toBeCloseTo(100, 5);

    /* A fit profile sets DEFAULTS. It does not reclaim a value somebody set by
       hand — this is the product's actual behaviour, asserted rather than
       assumed, because either answer is defensible and only one is true. */
    for (const fit of ['fitted', 'oversized']) {
      await chooseFit(page, fit);
      const after = await fitOf(page, 'AB');
      expect(after.source, `${fit} discarded the custom allowance`).toBe('override');
      expect(after.ease, `${fit} changed the custom allowance`).toBeCloseTo(7, 5);
      expect(after.garment).toBeCloseTo(107, 5);
    }
  });

  /**
   * §24, §39 · GRADING IS A BODY CONCERN, AND EASE HAPPENS AFTERWARDS.
   *
   * The double-count this rules out is not hypothetical: grading a garment
   * measurement and then adding ease again gives every size an allowance it
   * already had, and the error grows with distance from the base size — so it
   * is smallest exactly where anybody would check it.
   *
   * Two independent statements, because they fail differently:
   *   1. every size's garment is ITS OWN body plus ONE allowance;
   *   2. the allowance is identical at every size, so the SPREAD between sizes
   *      is the body spread and nothing else.
   */
  test('sizes grade the body, and each size derives its own garment from it', async ({ page, context }) => {
    const org = await seedOrg('fit-grading');
    await useSession(context, org);
    await newSpec(page, 'Grading');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    await setBody(page, 'AB', '100');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
        && r.request().method() === 'PATCH'),
      page.getByTestId('grade-AB').fill('5'),
    ]);
    await expect(page.getByTestId('cell-AB-XS')).toHaveValue('90');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    const ease = (await fitOf(page, 'AB')).ease;
    expect(ease, 'no allowance to double-count').toBeGreaterThan(0);

    const sizes = ['XS', 'S', 'M', 'L', 'XL'];
    const seen: { size: string; body: number; garment: number }[] = [];
    for (const size of sizes) {
      const cell = await cellFit(page, 'AB', size);
      expect(cell.status).toBe('applied');
      seen.push({ size, body: cell.body, garment: cell.garment });
    }
    expect(seen.map((s) => s.body), 'the body did not grade').toEqual([90, 95, 100, 105, 110]);
    for (const { size, body, garment } of seen) {
      expect(garment, `${size}: garment is not this size's own body plus one allowance`)
        .toBeCloseTo(body + ease, 5);
    }
    /* The spread. If ease were graded too, XL − XS would be 20 + 4×ease-step
       rather than 20 — and with a constant ease it is exactly the body spread. */
    const first = seen[0]!; const last = seen[seen.length - 1]!;
    expect(last.garment - first.garment, 'the allowance was graded along with the body')
      .toBeCloseTo(last.body - first.body, 5);

    /* AND NOTHING WROTE A GARMENT MEASUREMENT BACK. The stored cells still hold
       body values — the dependency runs one way, and the fields prove it. */
    for (const [size, body] of [['XS', '90'], ['M', '100'], ['XL', '110']] as const) {
      await expect(page.getByTestId(`cell-AB-${size}`)).toHaveValue(body);
    }
  });

  /**
   * §25, §40 · TOLERANCE IS NOT PART OF THE SUM.
   *
   * `body + ease + tolerance` is a plausible-looking sentence and a wrong one:
   * a tolerance is what a finished garment may deviate BY, not room designed
   * INTO it. Setting one must move nothing.
   */
  test('a tolerance changes no garment measurement', async ({ page, context }) => {
    const org = await seedOrg('fit-tolerance');
    await useSession(context, org);
    await chestRig(page, org, 'Tolerance');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');
    const before = await fitOf(page, 'AB');
    expect(before.garment).toBeGreaterThan(before.body);

    const tolerance = page.getByTestId('tolerance-AB');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      tolerance.fill('2'),
    ]);
    await expect(tolerance).toHaveValue('2');
    const after = await fitOf(page, 'AB');
    expect(after.body, 'tolerance moved the body').toBeCloseTo(before.body, 5);
    expect(after.ease, 'tolerance moved the allowance').toBeCloseTo(before.ease, 5);
    expect(after.garment, 'tolerance reached the garment measurement').toBeCloseTo(before.garment, 5);
  });

  /**
   * §13, §42 · A STALE RESPONSE MUST NOT WIN.
   *
   * Real latency, injected — the request still reaches the real API and comes
   * back with the real answer, only late. That is the shape that produces the
   * defect: the FIRST save answers with `105` after the user has already typed
   * `120`, and a row that re-syncs on any response would fall back a size.
   *
   * Asserted on what became impossible, not on what became fast: there is no
   * threshold here. Either the last value survives or it does not.
   */
  test('a slow save landing late cannot pull the body back to an earlier keystroke', async ({ page, context }) => {
    const org = await seedOrg('fit-race');
    await useSession(context, org);
    await chestRig(page, org, 'Race');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');
    const ease = (await fitOf(page, 'AB')).ease;
    expect(ease).toBeGreaterThan(0);

    let delayed = 0;
    await page.route('**/api/measurement-specs/**/poms/**', async (route) => {
      if (route.request().method() === 'PATCH' && delayed === 0) {
        delayed += 1;
        await new Promise((resolve) => { setTimeout(resolve, 2500); });
      }
      await route.continue();
    });

    const field = page.getByTestId('value-AB');
    for (const value of ['105', '110', '115', '120']) {
      await field.fill(value);
      await page.waitForTimeout(120);
    }
    // Long enough for the delayed first response to have landed.
    await page.waitForTimeout(4000);
    await expect(field).toHaveValue('120');
    const fit = await fitOf(page, 'AB');
    expect(fit.body, 'a stale response pulled the body back').toBeCloseTo(120, 5);
    expect(fit.garment).toBeCloseTo(120 + ease, 5);

    await page.unroute('**/api/measurement-specs/**/poms/**');
    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();
    // And the server agrees, so the row was not merely showing a local value.
    await expect(page.getByTestId('value-AB')).toHaveValue('120');
    expect((await fitOf(page, 'AB')).garment).toBeCloseTo(120 + ease, 5);
  });

  /**
   * §29, §30 · WHAT AN INCOMPLETE ROW SAYS.
   *
   * An untagged measurement has no region, so there is no allowance to look up
   * — and that is a different sentence from "this costume does not cover it".
   * Both render as an em dash and both carry their own explanation; the status
   * attribute is what keeps them apart for anything reading the page.
   */
  test('an untagged measurement reports why it has no garment figure', async ({ page, context }) => {
    const org = await seedOrg('fit-untagged');
    await useSession(context, org);
    const characterId = await seedCharacter(org);
    await newSpec(page, 'Untagged');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

    // Drawn and never named, so it has neither its own region nor a library
    // entry's — the pre-0058 shape, reachable on purpose.
    await page.getByTestId('arm-measure').click();
    await gridClick(page, 2, 12);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 12, 12),
    ]);
    await chooseGarment(page, 'top');

    const key = await page.getByTestId('pom-row').first().getAttribute('data-row-key') ?? '';
    expect(key).not.toBe('');
    const fit = await fitOf(page, key);
    expect(fit.region).toBe('');
    expect(fit.status).toBe('unregioned');
    expect(Number.isNaN(fit.garment)).toBe(true);
    expect(fit.body, 'the body value vanished with the region').toBeGreaterThan(0);
    await expect(page.getByTestId('untagged-note')).toBeVisible();

    // Tagging it is the fix, and it takes effect on the row immediately.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId(`region-${key}`).selectOption('chest'),
    ]);
    await expect.poll(async () => (await fitOf(page, key)).status).toBe('applied');
    const tagged = await fitOf(page, key);
    expect(tagged.garment).toBeCloseTo(tagged.body + tagged.ease, 5);
    // §8 — and tagging proposed the region's own measurement type, which is
    // what makes a girth allowance applicable to it at all.
    await expect(page.getByTestId(`type-${key}`)).toHaveValue('circumference');
  });

  /**
   * §8 · AN ALLOWANCE IS ADDED TO ONE KIND OF MEASUREMENT.
   *
   * A chest GIRTH allowance on a chest WIDTH is wrong by roughly a factor of π,
   * and the sum looks entirely reasonable — which is why it needs refusing
   * rather than reviewing.
   */
  test('a girth allowance is refused on a point-to-point measurement', async ({ page, context }) => {
    const org = await seedOrg('fit-axis');
    await useSession(context, org);
    await chestRig(page, org, 'Axis');
    await chooseGarment(page, 'top');
    await expect.poll(async () => (await fitOf(page, 'AB')).status).toBe('applied');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId('type-AB').selectOption('point_to_point'),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).status).toBe('axis');
    const fit = await fitOf(page, 'AB');
    expect(Number.isNaN(fit.garment)).toBe(true);
    // The body survives. Refusing to derive a garment is not refusing the
    // measurement.
    expect(fit.body).toBeCloseTo(100, 5);
    await expect(page.getByTestId('garment-AB')).toHaveText('—');
  });
});

test.describe('the unified model — the whole workflow', () => {
  /**
   * §43 · THE TWENTY-FOUR STEPS, DRIVEN.
   *
   * One test rather than twenty-four, because the claim is that these hold as
   * a SEQUENCE — a table that agrees with the figure only after a reload would
   * pass each step alone and fail the workflow.
   */
  test('measure, dress, fit, adjust, override, reload', async ({ page, context }) => {
    const org = await seedOrg('fit-workflow');
    await useSession(context, org);
    const characterId = await seedCharacter(org);

    await newSpec(page, 'Workflow');
    await page.getByTestId('spec-editor-character').selectOption(characterId);
    await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    await addMeasurement(page, 16, 10, 'CD', 'Waist Girth', 'waist');
    await addMeasurement(page, 26, 8, 'EF', 'Thigh Girth', 'thigh');
    for (const [key, cm] of [['AB', '100'], ['CD', '86'], ['EF', '58']] as const) {
      await setBody(page, key, cm, 'value');
    }

    await chooseGarment(page, 'jacket');
    await chooseFit(page, 'regular');

    // 5–7: the three columns exist and agree.
    await expect(page.locator('[data-testid="spec-table"] thead th')).toContainText(['Body (cm)', 'Ease', 'Garment']);
    const chest = await fitOf(page, 'AB');
    expect(chest.status).toBe('applied');
    expect(chest.garment).toBeCloseTo(chest.body + chest.ease, 5);

    // 8–12: change the body; all three move, the figure moves with them.
    const beforeFigure = await figure(page);
    await setBody(page, 'AB', '112', 'value');
    await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(112);
    const raised = await fitOf(page, 'AB');
    expect(raised.ease, 'the allowance moved with the body').toBeCloseTo(chest.ease, 5);
    expect(raised.garment).toBeCloseTo(112 + chest.ease, 5);
    const afterFigure = await figure(page);
    expect(afterFigure.chestW, 'the body figure ignored the table').toBeGreaterThan(beforeFigure.chestW * 1.02);
    expect(afterFigure.garment.chestW, 'the garment figure ignored the table')
      .toBeGreaterThan(beforeFigure.garment.chestW * 1.02);
    // §18 — the outline is outside the body it was derived from, still.
    expect(afterFigure.garment.chestW - afterFigure.chestW).toBeGreaterThan(1.8);

    // 13–14: the profile keeps both in step.
    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const side = await figure(page);
    expect(side.garment.chestW - side.chestW, 'the profile has no allowance').toBeGreaterThan(1.8);
    await page.getByTestId('actor-view-front').click();
    await expect(page.getByTestId('actor-view-front')).toHaveAttribute('aria-pressed', 'true');

    // 15–16: a different region moves its own row and no other.
    const waistBefore = await fitOf(page, 'CD');
    await setBody(page, 'CD', '92', 'value');
    await expect.poll(async () => (await fitOf(page, 'CD')).body).toBe(92);
    expect((await fitOf(page, 'CD')).garment).toBeCloseTo(92 + waistBefore.ease, 5);
    expect((await fitOf(page, 'AB')).body, 'a waist edit moved the chest').toBeCloseTo(112, 5);

    // 17–18: a bottom garment leaves the chest with nothing to say — not zero.
    await chooseGarment(page, 'trousers');
    await expect.poll(async () => (await fitOf(page, 'AB')).status).toBe('uncovered');
    await expect(page.getByTestId('garment-AB')).toHaveText('—');
    expect((await fitOf(page, 'EF')).status, 'trousers do not reach the thigh').toBe('applied');
    await chooseGarment(page, 'jacket');

    // 19–20: four fits move the garment and never the body.
    const eases: number[] = [];
    for (const fit of ['fitted', 'regular', 'relaxed', 'oversized']) {
      await chooseFit(page, fit);
      await expect(page.getByTestId(`bodysim-fit-${fit}`)).toHaveAttribute('aria-pressed', 'true');
      const now = await fitOf(page, 'AB');
      expect(now.body, `${fit} moved the actor`).toBeCloseTo(112, 5);
      expect(now.garment).toBeCloseTo(112 + now.ease, 5);
      eases.push(now.ease);
    }
    for (let i = 1; i < eases.length; i += 1) {
      expect(eases[i]!, 'the fits are not ordered by room').toBeGreaterThan(eases[i - 1]!);
    }

    // 21–22: a custom allowance, marked as one.
    const custom = page.getByTestId('ease-input-chest');
    await custom.fill('9');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      custom.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).source).toBe('override');
    /* Phase 9 renamed this: an allowance can now be inherited from the
       recurring garment as well as from the fit profile, so "custom override"
       stopped saying which of the two it replaced. */
    await expect(page.getByTestId('ease-source-chest')).toContainText('This costume only');

    // 23–24: all of it survives a reload.
    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('bodysim-garment-type')).toHaveValue('jacket');
    await expect(page.getByTestId('bodysim-fit-oversized')).toHaveAttribute('aria-pressed', 'true');
    const reloaded = await fitOf(page, 'AB');
    expect(reloaded.source).toBe('override');
    expect(reloaded.ease).toBeCloseTo(9, 5);
    expect(reloaded.body).toBeCloseTo(112, 5);
    expect(reloaded.garment).toBeCloseTo(121, 5);
  });

  /**
   * §22, §44 · THE SIZE CHART KEEPS ITS SIZES.
   *
   * A garment figure per size, from that size's own body value — and the size
   * range itself untouched, because collapsing a chart into one number is the
   * shape this phase most easily could have broken.
   */
  test('a generic size chart derives a garment measurement for every size', async ({ page, context }) => {
    const org = await seedOrg('fit-generic');
    await useSession(context, org);
    await newSpec(page, 'Size chart');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    await setBody(page, 'AB', '96');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
        && r.request().method() === 'PATCH'),
      page.getByTestId('grade-AB').fill('4'),
    ]);
    await chooseGarment(page, 'top');
    await chooseFit(page, 'regular');

    const sizes = ['XS', 'S', 'M', 'L', 'XL'];
    await expect(page.locator('[data-testid="spec-table"] thead th')).toContainText(sizes);
    const ease = (await fitOf(page, 'AB')).ease;
    expect(ease).toBeGreaterThan(0);

    const bodies: number[] = [];
    for (const size of sizes) {
      const cell = await cellFit(page, 'AB', size);
      expect(cell.status, `${size} has no fit`).toBe('applied');
      expect(cell.garment, `${size}: garment is not its own body plus the allowance`)
        .toBeCloseTo(cell.body + ease, 5);
      await expect(page.getByTestId(`garment-AB-${size}`)).toHaveText(String(cell.body + ease));
      bodies.push(cell.body);
    }
    // Five DIFFERENT bodies — a chart that collapsed to one value would satisfy
    // every assertion above.
    expect(new Set(bodies).size, 'the size chart collapsed to one body').toBe(5);
    expect(bodies).toEqual([88, 92, 96, 100, 104]);
  });

  /**
   * §20, §21, §45 · THE SHEET AND THE SCREEN.
   *
   * Not "both look right" — the sheet is asserted against the numbers READ OFF
   * THE SCREEN in the same test, then the body is changed and both are read
   * again. A print route that recomputed its own ease would pass the first half
   * on a default fit and fail the moment an override existed, so the override
   * is set before anything is printed.
   */
  test('the production sheet prints the same three numbers the table shows', async ({ page, context }) => {
    const org = await seedOrg('fit-print');
    await useSession(context, org);
    await chestRig(page, org, 'Printed');
    await addMeasurement(page, 16, 10, 'CD', 'Waist Girth', 'waist');
    await setBody(page, 'CD', '86', 'value');
    await addMeasurement(page, 26, 8, 'EF', 'Thigh Girth', 'thigh');
    await setBody(page, 'EF', '58', 'value');
    await chooseGarment(page, 'top');
    await chooseFit(page, 'relaxed');

    const custom = page.getByTestId('ease-input-chest');
    await custom.fill('13');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/ease/chest') && r.request().method() === 'PUT'),
      custom.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).source).toBe('override');

    const openPrint = async (): Promise<Page> => {
      const [printed] = await Promise.all([
        context.waitForEvent('page'),
        page.getByTestId('generate-printable').click(),
      ]);
      await printed.waitForLoadState();
      return printed;
    };

    /*
     * The sheet's shape changed in Phase 8: the measurement table is the ACTOR,
     * printed once, and each garment gets its own block repeating the body it
     * starts from. So a body value is read from the measurement row and the
     * three-number arithmetic from the garment's own — which is the structure
     * being asserted, not an incidental selector change.
     */
    const check = async (): Promise<void> => {
      const onScreen = { AB: await fitOf(page, 'AB'), CD: await fitOf(page, 'CD'), EF: await fitOf(page, 'EF') };
      const printed = await openPrint();
      for (const [key, fit] of Object.entries(onScreen)) {
        await expect(printed.getByTestId(`print-pom-${key}`), `${key}: the sheet's body`)
          .toHaveAttribute('data-body-cm', fit.body.toFixed(2));
        const fitRow = printed.getByTestId(`print-fit-specification-${key}`);
        if (fit.status === 'applied') {
          await expect(fitRow, `${key}: the sheet's body, inside the garment block`)
            .toHaveAttribute('data-body-cm', fit.body.toFixed(2));
          await expect(fitRow, `${key}: the sheet's allowance`).toHaveAttribute('data-ease-cm', fit.ease.toFixed(2));
          await expect(fitRow, `${key}: the sheet's garment`).toHaveAttribute('data-garment-cm', fit.garment.toFixed(2));
        } else {
          // A region this garment does not enclose has no row in its block at
          // all — not a row of dashes, and certainly not a row of zeroes.
          await expect(fitRow, `${key}: an uncovered region was printed anyway`).toHaveCount(0);
        }
      }
      // Non-vacuity: the sheet actually carried a derived figure.
      expect(onScreen.AB.status).toBe('applied');
      expect(onScreen.AB.garment).toBeCloseTo(onScreen.AB.body + 13, 5);
      expect(onScreen.EF.status).toBe('uncovered');
      await printed.close();
    };

    await check();
    await setBody(page, 'AB', '110', 'value');
    await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(110);
    await check();
  });
});

interface Figure extends Record<string, unknown> {
  chestW: number; chestD: number; garment: { chestW: number; chestD: number };
}

async function figure(page: Page): Promise<Figure> {
  const svg = page.getByTestId('bodysim-figure');
  await expect(svg).toBeVisible();
  return JSON.parse(await svg.getAttribute('data-metrics') ?? '{}') as Figure;
}
