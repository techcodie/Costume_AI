/**
 * ══ ONE ACTOR, ONE BODY, SEVERAL COSTUME PIECES ══
 *
 * Phase 7 made `body + ease = garment` one calculation. This file is about what
 * happens when there are three garments and still only one actor.
 *
 * ── WHAT THESE TESTS ARE WATCHING FOR ──
 *
 * Every assertion below is aimed at a way a costume of several pieces could
 * come apart WITHOUT anything going red on its own:
 *
 *   · a second body appearing — a garment measurement written back into a POM,
 *     or a garment deriving from the layer under it rather than from the actor;
 *   · one garment's fit reaching another;
 *   · one garment's hand-set allowance reaching another;
 *   · a jacket drawn inside the shirt it goes over;
 *   · hiding a layer losing it;
 *   · a specification that predates all of this losing its costume;
 *   · the print sheet recomputing rather than asking.
 *
 * Each was deliberately introduced and confirmed red; see the phase report.
 *
 * ── AND WHY THE NUMBERS COME FROM `data-*-cm` ──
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

async function newSpec(page: Page, name: string): Promise<string> {
  await page.goto(at('/measurements/specs'));
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
  return page.url().split('/').pop() ?? '';
}

/** Draw a measurement, name it, and TAG IT EXPLICITLY — tagging also proposes
 * the region's own measurement type, which is what keeps a girth allowance
 * applicable to it. */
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

/** Read first, skip if unchanged: autosave sends nothing when a field is filled
 * with the value it already holds, and a `waitForResponse` on that is a
 * ninety-second timeout reported as a broken measurement. */
async function setBody(page: Page, key: string, value: string): Promise<void> {
  const input = page.getByTestId(`value-${key}`);
  if ((await input.inputValue()) === value) return;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
      && r.request().method() === 'PATCH'),
    input.fill(value),
  ]);
}

/**
 * Add a garment and configure it, returning its id.
 *
 * The id comes off the panel's own "editing" line rather than being guessed
 * from a position: adding the FIRST explicit garment to a classified
 * specification creates two rows, not one, and any index computed before the
 * call would be pointing at the wrong garment after it.
 */
async function addGarment(
  page: Page, name: string, type: string, fit: string,
): Promise<string> {
  /* "Only this scene" — a garment that exists here and nowhere else, which is
     what every garment in this file is. Phase 9 added the other two paths and
     put all three behind one control; the assertions below are unchanged
     because a scene-only garment behaves exactly as it did. */
  await page.getByTestId('bodysim-add-garment').click();
  await page.getByTestId('bodysim-new-garment-name').fill(name);
  await page.getByTestId('bodysim-new-garment-type').selectOption(type);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/garments') && r.request().method() === 'POST'),
    page.getByTestId('bodysim-add-once').click(),
  ]);
  /*
   * WAIT FOR THE ROW, THEN READ THE ID OFF IT.
   *
   * A response arriving is not the moment a component knows about it, and
   * `getAttribute` does not retry: reading the active garment straight after
   * the POST returns whatever was active BEFORE it — the specification's own
   * legacy garment — and every write that follows lands on the wrong subject
   * while looking entirely successful. This waits on the list item, which is
   * the thing that has to exist for the id to mean anything.
   *
   * Scoped to the costume list because `data-garment-name` is also on the
   * drawn SVG layer, and the two are different elements about one garment.
   */
  const item = page.getByTestId('bodysim-costume').locator(`li[data-garment-name="${name}"]`);
  await expect(item).toHaveCount(1);
  const id = (await item.getAttribute('data-testid') ?? '').replace('bodysim-garment-', '');
  expect(id, 'the new garment has no id').not.toBe('');
  await expect(
    page.getByTestId('bodysim-active-garment'),
    'the new garment did not become the active one',
  ).toHaveAttribute('data-garment', id);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/garments/${id}`) && r.request().method() === 'PATCH'),
    page.getByTestId(`bodysim-fit-${fit}`).click(),
  ]);
  await expect(page.getByTestId(`bodysim-garment-${id}`)).toHaveAttribute('data-garment-name', name);
  return id;
}

async function selectGarment(page: Page, id: string): Promise<void> {
  await page.getByTestId(`bodysim-garment-select-${id}`).click();
  await expect(page.getByTestId('bodysim-active-garment')).toHaveAttribute('data-garment', id);
}

async function chooseFit(page: Page, id: string, fit: string): Promise<void> {
  await selectGarment(page, id);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/garments/${id}`) && r.request().method() === 'PATCH'),
    page.getByTestId(`bodysim-fit-${fit}`).click(),
  ]);
}

interface Fit { body: number; ease: number; garment: number; status: string; source: string }

/** ONE MEASUREMENT's three numbers, for whichever garment is active. Addressed
 * by the row's own marker-label identity, never by position. */
async function fitOf(page: Page, key: string): Promise<Fit> {
  const row = page.locator(`[data-row-key="${key}"]`);
  await expect(row).toBeVisible();
  const num = async (name: string): Promise<number> => {
    const raw = await row.getAttribute(name);
    // NaN, never 0 — a fallback inside the assertion's permitted range is how a
    // failed read turns into a green run that measured nothing.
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

/** One measurement's numbers FOR ONE GARMENT — select it first, so the table is
 * about the garment being asked about. */
async function fitFor(page: Page, garmentId: string, key: string): Promise<Fit> {
  await selectGarment(page, garmentId);
  return fitOf(page, key);
}

interface LayerMetrics {
  id: string; name: string; type: string | null; fit: string; covers: string[];
  chestW: number; waistW: number; hipW: number; thighW: number;
  chestD: number; waistD: number; hipD: number;
  sleeveEndY: number; legHemY: number;
}
interface Figure extends Record<string, unknown> {
  chestW: number; chestD: number; waistW: number; hipW: number; thighW: number;
  garment: LayerMetrics | null;
  garments: LayerMetrics[];
}

async function figure(page: Page): Promise<Figure> {
  const svg = page.getByTestId('bodysim-figure');
  await expect(svg).toBeVisible();
  return JSON.parse(await svg.getAttribute('data-metrics') ?? '{}') as Figure;
}

const layer = (f: Figure, id: string): LayerMetrics => {
  const found = f.garments.find((l) => l.id === id);
  if (found === undefined) throw new Error(`no drawn layer ${id} — drawn: ${f.garments.map((l) => l.id).join()}`);
  return found;
};

/**
 * A character specification with a whole body on it — chest, waist, hip, thigh,
 * inseam and sleeve — so a claim about a garment that covers the legs and one
 * about a garment that covers the arms are both about measured regions.
 */
async function actorRig(page: Page, org: Seeded, name: string): Promise<void> {
  const characterId = await seedCharacter(org);
  await newSpec(page, name);
  await page.getByTestId('spec-editor-character').selectOption(characterId);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');
  const rows: [number, number, string, string, string][] = [
    [12, 12, 'AB', 'Chest Girth', 'chest'],
    [16, 10, 'CD', 'Waist Girth', 'waist'],
    [20, 12, 'EF', 'Hip Girth', 'hip'],
    [26, 8, 'GH', 'Thigh Girth', 'thigh'],
    [30, 10, 'IJ', 'Inseam Length', 'inseam'],
    [34, 8, 'KL', 'Sleeve Length', 'sleeve'],
  ];
  for (const [gy, endGx, key, label, region] of rows) {
    await addMeasurement(page, gy, endGx, key, label, region);
  }
  for (const [key, cm] of [
    ['AB', '100'], ['CD', '86'], ['EF', '100'], ['GH', '58'], ['IJ', '82'], ['KL', '63'],
  ] as const) {
    await setBody(page, key, cm);
  }
}

/** The drawing keeps outlines apart even at an allowance of zero, so "outside"
 * is true of a garment that ignored its allowance completely. A gap that is
 * supposed to be a real allowance must beat the floor by a margin. */
const FLOOR_WIDTH = 1.8;

test.describe('a costume is several garments', () => {
  /**
   * §52 · THE SPECIFICATIONS THAT PREDATE ALL OF THIS.
   *
   * Most specifications have no garment rows and describe their one garment
   * with their own two columns. That is not a deprecated path — it is what a
   * single-garment costume IS — and it has to keep behaving exactly as it did.
   */
  test('a specification with no garment rows still wears its own costume', async ({ page, context }) => {
    const org = await seedOrg('layers-legacy');
    await useSession(context, org);
    await actorRig(page, org, 'Legacy');

    // Nothing has been added, so the costume list stays out of the way and the
    // figure wears the neutral base layer it always did.
    await expect(page.getByTestId('bodysim-costume-empty')).toBeVisible();
    await expect(page.getByTestId('bodysim-active-garment'))
      .toHaveAttribute('data-garment', 'specification');

    // Choosing a costume on the specification is still choosing a costume.
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/measurement-specs/') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-garment-type').selectOption('jacket'),
    ]);
    await expect(page.getByTestId('bodysim-costume-empty')).toHaveCount(0);
    const fit = await fitOf(page, 'AB');
    expect(fit.status).toBe('applied');
    expect(fit.ease).toBeGreaterThan(0);
    expect(fit.garment).toBeCloseTo(fit.body + fit.ease, 5);

    // One layer on the figure, and it is the specification's own.
    const f = await figure(page);
    expect(f.garments).toHaveLength(1);
    expect(f.garments[0]?.id).toBe('specification');
    expect(f.garment?.id, 'the singular `garment` blob lost the one garment there is')
      .toBe('specification');
    expect(layer(f, 'specification').chestW - f.chestW).toBeGreaterThan(FLOOR_WIDTH);
  });

  /**
   * §8, §50 · AND ADDING TO ONE CARRIES IT ACROSS.
   *
   * The failure this prevents is silent: the specification's columns stop being
   * read the moment a row exists, so a costume person's chosen jacket — and any
   * allowance they set on it — would simply be gone from the screen.
   */
  test('adding a garment to an existing costume keeps the existing costume', async ({ page, context }) => {
    const org = await seedOrg('layers-promote');
    await useSession(context, org);
    await actorRig(page, org, 'Promoted');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/measurement-specs/') && r.request().method() === 'PATCH'),
      page.getByTestId('bodysim-garment-type').selectOption('jacket'),
    ]);
    const before = await fitOf(page, 'AB');

    const shirtId = await addGarment(page, 'White Shirt', 'top', 'fitted');
    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();

    const list = page.getByTestId('bodysim-costume');
    const names = await list.locator('[data-garment-name]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-garment-name')));
    expect(names, 'the jacket was dropped when the shirt arrived')
      .toEqual(['Jacket / Coat', 'White Shirt']);

    // And the carried garment still measures what it measured.
    const carriedId = await list.locator('[data-garment-name="Jacket / Coat"]')
      .getAttribute('data-testid') ?? '';
    const jacketId = carriedId.replace('bodysim-garment-', '');
    const after = await fitFor(page, jacketId, 'AB');
    expect(after.ease).toBeCloseTo(before.ease, 5);
    expect(after.garment).toBeCloseTo(before.garment, 5);
    expect(shirtId).not.toBe(jacketId);
  });

  /**
   * §11, §53, §54 · THREE GARMENTS, ONE ACTOR.
   *
   * The central claim of the phase. Three pieces, three allowances, three
   * garment measurements — and ONE body, identical in all three, which is what
   * makes changing the fit of one a local act.
   */
  test('three garments derive three measurements from one body', async ({ page, context }) => {
    const org = await seedOrg('layers-three');
    await useSession(context, org);
    await actorRig(page, org, 'Costume');

    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const trousers = await addGarment(page, 'Black Trousers', 'trousers', 'regular');

    const shirtChest = await fitFor(page, shirt, 'AB');
    const jacketChest = await fitFor(page, jacket, 'AB');
    const trouserChest = await fitFor(page, trousers, 'AB');

    // ONE BODY. The number a supervisor reads is the same in all three.
    expect(shirtChest.body).toBeCloseTo(100, 5);
    expect(jacketChest.body).toBeCloseTo(100, 5);
    expect(trouserChest.body, 'a garment invented its own body').toBeCloseTo(100, 5);

    // THREE ALLOWANCES, and they differ — a fitted shirt is not a regular coat.
    expect(shirtChest.ease).toBeGreaterThan(0);
    expect(jacketChest.ease).toBeGreaterThan(shirtChest.ease);
    expect(shirtChest.garment).toBeCloseTo(100 + shirtChest.ease, 5);
    expect(jacketChest.garment).toBeCloseTo(100 + jacketChest.ease, 5);

    // §13 — and coverage is the garment type's, so trousers have no chest.
    expect(trouserChest.status).toBe('uncovered');
    const trouserThigh = await fitFor(page, trousers, 'GH');
    expect(trouserThigh.status).toBe('applied');
    expect(trouserThigh.garment).toBeCloseTo(58 + trouserThigh.ease, 5);
    const shirtThigh = await fitFor(page, shirt, 'GH');
    expect(shirtThigh.status, 'a shirt reached the thigh').toBe('uncovered');

    // §17, §23 — and the table says WHOSE allowance it is showing, because
    // with three garments "Ease" on its own is a column with no subject.
    await selectGarment(page, jacket);
    await expect(page.getByTestId('table-active-garment')).toHaveText('Leather Jacket');
    await selectGarment(page, shirt);
    await expect(page.getByTestId('table-active-garment')).toHaveText('White Shirt');

    // THREE LAYERS ON ONE FIGURE — not three figures.
    const f = await figure(page);
    expect(f.garments.map((l) => l.id)).toEqual([shirt, jacket, trousers]);
    expect(f.garments.map((l) => l.name)).toEqual(['White Shirt', 'Leather Jacket', 'Black Trousers']);
  });

  /**
   * §12, §48, §54 · CHANGING ONE GARMENT'S FIT CHANGES ONE GARMENT.
   *
   * Asserted on the numbers AND on the drawing, because they fail differently:
   * a fit that changed only the figure would pass the first, and one that
   * changed only the arithmetic would pass the second.
   */
  test('a change of fit reaches one garment and nothing else', async ({ page, context }) => {
    const org = await seedOrg('layers-independent-fit');
    await useSession(context, org);
    await actorRig(page, org, 'Independent');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');

    const shirtBefore = await fitFor(page, shirt, 'AB');
    const jacketBefore = await fitFor(page, jacket, 'AB');
    const drawnBefore = await figure(page);

    await chooseFit(page, jacket, 'oversized');

    const shirtAfter = await fitFor(page, shirt, 'AB');
    const jacketAfter = await fitFor(page, jacket, 'AB');
    expect(jacketAfter.ease, 'oversized is no roomier than regular')
      .toBeGreaterThan(jacketBefore.ease);
    expect(jacketAfter.garment).toBeCloseTo(100 + jacketAfter.ease, 5);
    expect(shirtAfter.ease, 'the jacket reached the shirt').toBeCloseTo(shirtBefore.ease, 5);
    expect(shirtAfter.garment, 'the jacket reached the shirt').toBeCloseTo(shirtBefore.garment, 5);
    expect(shirtAfter.body, 'the jacket reached the actor').toBeCloseTo(100, 5);

    const drawnAfter = await figure(page);
    expect(layer(drawnAfter, jacket).chestW, 'the fit never reached the drawing')
      .toBeGreaterThan(layer(drawnBefore, jacket).chestW + FLOOR_WIDTH);
    expect(layer(drawnAfter, shirt).chestW, 'the jacket moved the shirt on the figure')
      .toBeCloseTo(layer(drawnBefore, shirt).chestW, 4);
    expect(drawnAfter.chestW, 'the jacket moved the body').toBeCloseTo(drawnBefore.chestW, 4);
  });

  /**
   * §47 · A HAND-SET ALLOWANCE BELONGS TO ONE GARMENT.
   *
   * Before 0062 the unique key made this literally impossible to store: a
   * shirt's chest and a jacket's chest were one row.
   */
  test('a custom allowance on one garment leaves the others alone', async ({ page, context }) => {
    const org = await seedOrg('layers-override');
    await useSession(context, org);
    await actorRig(page, org, 'Overridden');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const shirtBefore = await fitFor(page, shirt, 'AB');

    await selectGarment(page, jacket);
    const input = page.getByTestId('ease-input-chest');
    await input.fill('21');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${jacket}/ease/chest`)
        && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).source).toBe('override');
    expect((await fitOf(page, 'AB')).garment).toBeCloseTo(121, 5);

    const shirtAfter = await fitFor(page, shirt, 'AB');
    expect(shirtAfter.source, 'the jacket override reached the shirt').toBe('profile');
    expect(shirtAfter.ease).toBeCloseTo(shirtBefore.ease, 5);
    expect(shirtAfter.garment).toBeCloseTo(shirtBefore.garment, 5);

    // And it survives a reload, on the garment it belongs to.
    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();
    expect((await fitFor(page, jacket, 'AB')).ease).toBeCloseTo(21, 5);
    expect((await fitFor(page, shirt, 'AB')).source).toBe('profile');
  });

  /**
   * §26, §27, §29, §30, §55, §56 · THE ACTOR MOVES AND EVERY GARMENT FOLLOWS.
   *
   * The claim that makes one shared body worth having. Each region is changed
   * on its own and every garment is checked — including the ones that should
   * not have moved, which is the half that catches a garment secretly derived
   * from a neighbour.
   */
  test('changing one measurement moves the garments that cover it and no others', async ({
    page, context,
  }) => {
    const org = await seedOrg('layers-body-change');
    await useSession(context, org);
    await actorRig(page, org, 'Moving');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const trousers = await addGarment(page, 'Black Trousers', 'trousers', 'regular');

    const shirtEase = (await fitFor(page, shirt, 'AB')).ease;
    const jacketEase = (await fitFor(page, jacket, 'AB')).ease;
    const thighEase = (await fitFor(page, trousers, 'GH')).ease;
    expect(shirtEase).toBeGreaterThan(0);
    expect(jacketEase).toBeGreaterThan(0);
    expect(thighEase).toBeGreaterThan(0);

    /* CHEST 100 → 120. Both upper garments follow; the trousers do not, and
       neither does the thigh they are cut to. */
    await selectGarment(page, shirt);
    await setBody(page, 'AB', '120');
    await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(120);
    expect((await fitFor(page, shirt, 'AB')).garment).toBeCloseTo(120 + shirtEase, 5);
    expect((await fitFor(page, jacket, 'AB')).garment).toBeCloseTo(120 + jacketEase, 5);
    expect((await fitFor(page, trousers, 'AB')).status, 'a chest change reached the trousers')
      .toBe('uncovered');
    expect((await fitFor(page, trousers, 'GH')).garment,
      'a chest change moved the trouser thigh').toBeCloseTo(58 + thighEase, 5);

    /* THIGH 58 → 70. The trousers follow; nothing above the waist moves. */
    await selectGarment(page, trousers);
    await setBody(page, 'GH', '70');
    await expect.poll(async () => (await fitOf(page, 'GH')).body).toBe(70);
    expect((await fitOf(page, 'GH')).garment).toBeCloseTo(70 + thighEase, 5);
    expect((await fitFor(page, shirt, 'AB')).garment,
      'a thigh change moved the shirt chest').toBeCloseTo(120 + shirtEase, 5);
    expect((await fitFor(page, jacket, 'AB')).garment,
      'a thigh change moved the jacket chest').toBeCloseTo(120 + jacketEase, 5);

    /* And it reached the DRAWING, for the right layers only. */
    const drawn = await figure(page);
    expect(layer(drawn, trousers).thighW).toBeGreaterThan(drawn.thighW + FLOOR_WIDTH);
    expect(layer(drawn, jacket).chestW).toBeGreaterThan(layer(drawn, shirt).chestW);
  });

  /**
   * §33, §34 · A JACKET IS NOT DRAWN INSIDE THE SHIRT.
   *
   * Not physics, and it does not claim to be. Each layer clears the accumulated
   * envelope of the ones under it by the drawing's own floor, which is
   * deterministic and cannot be fooled by a user configuring a coat with less
   * room than the shirt inside it — the case where "outer garments have more
   * ease" stops being true and a naive renderer puts the coat under the shirt.
   */
  test('an outer garment stays outside an inner one, even configured smaller', async ({
    page, context,
  }) => {
    const org = await seedOrg('layers-collision');
    await useSession(context, org);
    await actorRig(page, org, 'Layered');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'oversized');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'fitted');

    // Deliberately the wrong way round: a very loose shirt under a close coat.
    const shirtChest = await fitFor(page, shirt, 'AB');
    const jacketChest = await fitFor(page, jacket, 'AB');
    expect(shirtChest.ease, 'the fixture is not the awkward case it claims to be')
      .toBeGreaterThan(jacketChest.ease);

    for (const view of ['front', 'side'] as const) {
      await page.getByTestId(`actor-view-${view}`).click();
      await expect(page.getByTestId(`actor-view-${view}`)).toHaveAttribute('aria-pressed', 'true');
      const f = await figure(page);
      const inner = layer(f, shirt);
      const outer = layer(f, jacket);
      // Both outside the body...
      expect(inner.chestW, `${view}: the shirt is inside the body`)
        .toBeGreaterThan(f.chestW + FLOOR_WIDTH);
      // ...and the outer outside the inner, despite carrying less allowance.
      expect(outer.chestW, `${view}: the jacket is drawn inside the shirt`)
        .toBeGreaterThan(inner.chestW);
      expect(outer.waistW, `${view}: the jacket waist is inside the shirt`)
        .toBeGreaterThan(inner.waistW);
    }
    await page.getByTestId('actor-view-front').click();

    /* AND THE REPORTED CENTIMETRES ARE UNTOUCHED. The floor is a drawing
       minimum; a jacket configured with 4cm of ease measures 104, whatever had
       to happen to make the picture readable. */
    expect((await fitFor(page, jacket, 'AB')).garment).toBeCloseTo(100 + jacketChest.ease, 5);
  });

  /**
   * §14 · EVERY GARMENT IS DERIVED FROM THE ACTOR, NOT FROM THE LAYER UNDER IT.
   *
   * ── WHY THE OBVIOUS ASSERTIONS DO NOT COVER THIS ──
   *
   * "The jacket is outside the shirt" is true of a jacket drawn at
   * `body + shirtEase + jacketEase`, and MORE true — it is the direction the
   * mistake pushes. So is every other comparison in this file: they compare one
   * drawn gap to another, and a stack that accumulates its allowances satisfies
   * all of them while the measurement table says something else entirely.
   *
   * Feeding each layer the sum of its own ease and the one below it turned
   * NOTHING red across forty-six tests. The table said the jacket measured 111
   * and the picture showed 116, and nothing anywhere disagreed.
   *
   * ── THE CLAIM THAT PINS IT ──
   *
   * If the jacket is derived from the actor, REMOVING THE SHIRT CANNOT MOVE IT.
   * That has no ratio in it and no threshold to tune. A stack that accumulates
   * loses the shirt's contribution the moment the shirt goes, and the jacket
   * shrinks.
   *
   * The fits are chosen so the drawing's minimum clearance can never be what is
   * holding the jacket out — a relaxed jacket over a fitted shirt leaves a gap
   * several times the floor, so the floor is inert and the only thing that
   * could move the jacket is the arithmetic.
   */
  test('removing the garment underneath does not move the one above it', async ({ page, context }) => {
    const org = await seedOrg('layers-derivation');
    await useSession(context, org);
    await actorRig(page, org, 'Derived');
    /* A REGULAR shirt, not a fitted one. A fitted top's 4cm of chest allowance
       draws a gap of exactly the floor on this body, so the shirt would be held
       out by the minimum clearance rather than by its own measurement — and a
       non-vacuity guard that is satisfied by the floor is guarding nothing. */
    const shirt = await addGarment(page, 'White Shirt', 'top', 'regular');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'relaxed');

    const dressed = await figure(page);
    const shirtOn = layer(dressed, shirt);
    const jacketOn = layer(dressed, jacket);
    /* Non-vacuity, twice over: both garments are really on the figure, and the
       jacket clears the shirt by well more than the drawing's floor — so what
       holds it out is its own allowance and not the minimum clearance. */
    expect(shirtOn.chestW - dressed.chestW).toBeGreaterThan(FLOOR_WIDTH);
    expect(jacketOn.chestW - shirtOn.chestW,
      'the fixture is too tight for the floor to be irrelevant').toBeGreaterThan(FLOOR_WIDTH);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${shirt}`) && r.request().method() === 'PATCH'),
      page.getByTestId(`bodysim-garment-visible-${shirt}`).click(),
    ]);
    await expect.poll(async () => (await figure(page)).garments.length).toBe(1);

    const alone = await figure(page);
    const jacketAlone = layer(alone, jacket);
    expect(jacketAlone.chestW, 'the jacket was derived from the shirt, not from the actor')
      .toBeCloseTo(jacketOn.chestW, 4);
    expect(jacketAlone.waistW).toBeCloseTo(jacketOn.waistW, 4);
    expect(jacketAlone.hipW).toBeCloseTo(jacketOn.hipW, 4);
    // The body did not move either — hiding a garment is a view control.
    expect(alone.chestW).toBeCloseTo(dressed.chestW, 5);

    /* And the same in the profile, where a stack that accumulated depth would
       be just as invisible to every gap comparison. */
    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const sideAlone = layer(await figure(page), jacket).chestW;
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${shirt}`) && r.request().method() === 'PATCH'),
      page.getByTestId(`bodysim-garment-visible-${shirt}`).click(),
    ]);
    await expect.poll(async () => (await figure(page)).garments.length).toBe(2);
    expect(layer(await figure(page), jacket).chestW,
      'the jacket gained depth from the shirt reappearing').toBeCloseTo(sideAlone, 4);
    await page.getByTestId('actor-view-front').click();
  });

  /**
   * §16, §57 · HIDING A GARMENT HIDES A GARMENT.
   *
   * The checkbox must never read as a delete. Its configuration, its
   * allowances, its place in the order and its row all stay.
   */
  test('hiding a garment removes a layer and nothing else', async ({ page, context }) => {
    const org = await seedOrg('layers-visibility');
    await useSession(context, org);
    await actorRig(page, org, 'Hidden');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'relaxed');

    expect((await figure(page)).garments.map((l) => l.id)).toEqual([shirt, jacket]);
    const jacketFit = await fitFor(page, jacket, 'AB');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${jacket}`) && r.request().method() === 'PATCH'),
      page.getByTestId(`bodysim-garment-visible-${jacket}`).click(),
    ]);
    await expect(page.getByTestId(`bodysim-garment-${jacket}`)).toHaveAttribute('data-visible', 'false');

    const hidden = await figure(page);
    expect(hidden.garments.map((l) => l.id), 'hiding removed the wrong layer').toEqual([shirt]);
    // The garment is still there, still listed, still configured, still
    // measuring exactly what it measured.
    await expect(page.getByTestId(`bodysim-garment-${jacket}`)).toBeVisible();
    const stillThere = await fitFor(page, jacket, 'AB');
    expect(stillThere.ease).toBeCloseTo(jacketFit.ease, 5);
    expect(stillThere.garment).toBeCloseTo(jacketFit.garment, 5);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${jacket}`) && r.request().method() === 'PATCH'),
      page.getByTestId(`bodysim-garment-visible-${jacket}`).click(),
    ]);
    await expect.poll(async () => (await figure(page)).garments.length).toBe(2);
    expect((await fitFor(page, jacket, 'AB')).garment).toBeCloseTo(jacketFit.garment, 5);
  });

  /**
   * §5, §15, §58, §64 · ORDER IS STORED, AND IT IS THE PAINT ORDER.
   *
   * SVG paints in document order, so the sequence in `garments` IS what is
   * drawn over what. Asserting the array is asserting the picture.
   */
  test('layer order survives a reload and is the order they are drawn in', async ({ page, context }) => {
    const org = await seedOrg('layers-order');
    await useSession(context, org);
    await actorRig(page, org, 'Ordered');
    const trousers = await addGarment(page, 'Black Trousers', 'trousers', 'regular');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');

    expect((await figure(page)).garments.map((l) => l.id)).toEqual([trousers, shirt, jacket]);

    const specId = page.url().split('/').pop() ?? '';
    for (const [id, order] of [[shirt, 0], [jacket, 1], [trousers, 2]] as const) {
      const response = await page.request.patch(
        at(`/api/measurement-specs/${specId}/garments/${id}`), { data: { sortOrder: order } },
      );
      expect(response.ok()).toBe(true);
    }
    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();

    const f = await figure(page);
    expect(f.garments.map((l) => l.id), 'the stored order was not the drawn order')
      .toEqual([shirt, jacket, trousers]);
    // And the panel's list reads the same way, because it is the same list.
    const listed = await page.getByTestId('bodysim-costume').locator('[data-order]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-garment-name')));
    expect(listed).toEqual(['White Shirt', 'Leather Jacket', 'Black Trousers']);
  });

  /**
   * §21, §44 · DELETING A GARMENT DELETES A GARMENT.
   *
   * The body is the actor's and belongs to no piece of clothing, so there is
   * nothing here for a delete to take with it.
   */
  test('deleting a garment leaves the body, the other garments and the specification', async ({
    page, context,
  }) => {
    const org = await seedOrg('layers-delete');
    await useSession(context, org);
    await actorRig(page, org, 'Deleting');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const shirtFit = await fitFor(page, shirt, 'AB');

    page.once('dialog', (d) => void d.accept());
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${jacket}`) && r.request().method() === 'DELETE'),
      page.getByTestId(`bodysim-garment-remove-${jacket}`).click(),
    ]);

    await expect(page.getByTestId(`bodysim-garment-${jacket}`)).toHaveCount(0);
    await expect(page.getByTestId(`bodysim-garment-${shirt}`)).toBeVisible();
    // Every measurement still there, and the shirt still measures the same.
    await expect(page.getByTestId('pom-row')).toHaveCount(6);
    const after = await fitFor(page, shirt, 'AB');
    expect(after.body).toBeCloseTo(100, 5);
    expect(after.garment).toBeCloseTo(shirtFit.garment, 5);
  });

  /**
   * §45, §60 · GRADING IS THE BODY'S, AND EVERY GARMENT DERIVES FROM THE
   * GRADED BODY.
   *
   * The double count this rules out grows with distance from the base size, so
   * it is smallest exactly where anybody would check it — and with several
   * garments there are now several places for it to happen.
   */
  test('a size chart grades the body, and each garment derives from each size', async ({
    page, context,
  }) => {
    const org = await seedOrg('layers-grading');
    await useSession(context, org);
    await newSpec(page, 'Graded costume');
    await addMeasurement(page, 12, 12, 'AB', 'Chest Girth', 'chest');
    // The sketch line is ten grid units at 10cm each, so the base is already
    // 100 and filling it would send nothing — the read-first rule, in the one
    // place a value arrives derived rather than typed.
    await expect(page.getByTestId('base-AB')).toHaveValue('100');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
        && r.request().method() === 'PATCH'),
      page.getByTestId('grade-AB').fill('5'),
    ]);
    await expect(page.getByTestId('cell-AB-XS')).toHaveValue('90');

    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'oversized');

    const sizes = ['XS', 'S', 'M', 'L', 'XL'];
    const bodies = [90, 95, 100, 105, 110];
    for (const [id, label] of [[shirt, 'shirt'], [jacket, 'jacket']] as const) {
      await selectGarment(page, id);
      const ease = (await fitOf(page, 'AB')).ease;
      expect(ease, `${label}: no allowance to double-count`).toBeGreaterThan(0);
      for (const [i, size] of sizes.entries()) {
        const cell = page.locator(`[data-row-key="AB"] [data-testid="cell-AB-${size}"]`)
          .locator('xpath=..');
        await expect(cell).toHaveAttribute('data-body-cm', bodies[i]!.toFixed(2));
        await expect(cell, `${label} at ${size}: garment is not this size's body plus one allowance`)
          .toHaveAttribute('data-garment-cm', (bodies[i]! + ease).toFixed(2));
      }
    }
    // The two garments derived DIFFERENT charts from the same one body.
    await selectGarment(page, shirt);
    const shirtM = await fitOf(page, 'AB');
    await selectGarment(page, jacket);
    const jacketM = await fitOf(page, 'AB');
    expect(shirtM.body).toBeCloseTo(jacketM.body, 5);
    expect(jacketM.garment).toBeGreaterThan(shirtM.garment + 5);
  });

  /**
   * §46 · TOLERANCE IS NOT PART OF ANY GARMENT'S SUM.
   *
   * `body + ease + tolerance` is a plausible-looking sentence and a wrong one,
   * and with three garments it would be wrong three times.
   */
  test('a tolerance changes no garment measurement, on any garment', async ({ page, context }) => {
    const org = await seedOrg('layers-tolerance');
    await useSession(context, org);
    await actorRig(page, org, 'Tolerated');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const before = {
      shirt: await fitFor(page, shirt, 'AB'),
      jacket: await fitFor(page, jacket, 'AB'),
    };
    expect(before.shirt.garment).toBeGreaterThan(before.shirt.body);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId('tolerance-AB').fill('2'),
    ]);
    await expect(page.getByTestId('tolerance-AB')).toHaveValue('2');

    for (const [id, name] of [[shirt, 'shirt'], [jacket, 'jacket']] as const) {
      const after = await fitFor(page, id, 'AB');
      const was = name === 'shirt' ? before.shirt : before.jacket;
      expect(after.body, `${name}: tolerance moved the body`).toBeCloseTo(was.body, 5);
      expect(after.ease, `${name}: tolerance moved the allowance`).toBeCloseTo(was.ease, 5);
      expect(after.garment, `${name}: tolerance reached the garment`).toBeCloseTo(was.garment, 5);
    }
  });

  /**
   * §32, §62 · DEPTH, NOT ONLY WIDTH.
   *
   * A circumference is a perimeter, so more room shows in the profile as well
   * as head-on. Every garment has to deepen when the actor does, and a costume
   * that only widened would look correct from the front and be wrong.
   */
  test('every garment gains depth in the profile when the actor does', async ({ page, context }) => {
    const org = await seedOrg('layers-depth');
    await useSession(context, org);
    await actorRig(page, org, 'Profile');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');

    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-view-side')).toHaveAttribute('aria-pressed', 'true');
    const before = await figure(page);
    // In profile `chestW` IS the chest depth — see the figure's own note.
    expect(layer(before, shirt).chestW - before.chestW,
      'the shirt has no allowance in the profile').toBeGreaterThan(FLOOR_WIDTH);
    expect(layer(before, jacket).chestW).toBeGreaterThan(layer(before, shirt).chestW);

    await selectGarment(page, shirt);
    await setBody(page, 'AB', '125');
    await expect.poll(async () => (await fitOf(page, 'AB')).body).toBe(125);

    const after = await figure(page);
    expect(after.chestW, 'the body gained no depth').toBeGreaterThan(before.chestW * 1.05);
    expect(layer(after, shirt).chestW, 'the shirt gained no depth')
      .toBeGreaterThan(layer(before, shirt).chestW * 1.05);
    expect(layer(after, jacket).chestW, 'the jacket gained no depth')
      .toBeGreaterThan(layer(before, jacket).chestW * 1.05);
    // And the stack is still in order at the new size.
    expect(layer(after, jacket).chestW).toBeGreaterThan(layer(after, shirt).chestW);
    await page.getByTestId('actor-view-front').click();
  });

  /**
   * §36, §38, §63 · THE PRODUCTION SHEET LISTS EVERY GARMENT.
   *
   * Asserted against the numbers READ OFF THE SCREEN in the same test, not
   * against constants — a print route that recomputed its own allowance would
   * pass a constants check on a default fit and fail the moment an override
   * existed, so an override is set before anything is printed.
   */
  test('the sheet prints every garment, from one body, matching the screen', async ({
    page, context,
  }) => {
    const org = await seedOrg('layers-print');
    await useSession(context, org);
    await actorRig(page, org, 'Printed costume');
    const shirt = await addGarment(page, 'White Shirt', 'top', 'fitted');
    const jacket = await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    const trousers = await addGarment(page, 'Black Trousers', 'trousers', 'relaxed');

    await selectGarment(page, jacket);
    const input = page.getByTestId('ease-input-chest');
    await input.fill('19');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/garments/${jacket}/ease/chest`)
        && r.request().method() === 'PUT'),
      input.blur(),
    ]);
    await expect.poll(async () => (await fitOf(page, 'AB')).source).toBe('override');

    const onScreen = {
      shirtChest: await fitFor(page, shirt, 'AB'),
      jacketChest: await fitFor(page, jacket, 'AB'),
      trouserThigh: await fitFor(page, trousers, 'GH'),
    };

    const [sheet] = await Promise.all([
      context.waitForEvent('page'),
      page.getByTestId('generate-printable').click(),
    ]);
    await sheet.waitForLoadState();

    await expect(sheet.getByTestId('print-garment'))
      .toHaveText('White Shirt, Leather Jacket, Black Trousers');

    const printedRow = async (garmentId: string, key: string) => {
      const row = sheet.getByTestId(`print-fit-${garmentId}-${key}`);
      await expect(row).toBeVisible();
      return {
        body: Number(await row.getAttribute('data-body-cm')),
        ease: Number(await row.getAttribute('data-ease-cm')),
        garment: Number(await row.getAttribute('data-garment-cm')),
      };
    };

    const shirtChest = await printedRow(shirt, 'AB');
    const jacketChest = await printedRow(jacket, 'AB');
    const trouserThigh = await printedRow(trousers, 'GH');

    expect(shirtChest.garment).toBeCloseTo(onScreen.shirtChest.garment, 5);
    expect(jacketChest.garment).toBeCloseTo(onScreen.jacketChest.garment, 5);
    expect(trouserThigh.garment).toBeCloseTo(onScreen.trouserThigh.garment, 5);
    expect(jacketChest.ease, 'the sheet did not print the override').toBeCloseTo(19, 5);

    // ONE BODY, printed under three headings. The chest is 100 in the shirt's
    // block and 100 in the jacket's, because there is only one actor.
    expect(shirtChest.body).toBeCloseTo(100, 5);
    expect(jacketChest.body).toBeCloseTo(shirtChest.body, 5);
    // The allowances differ, which is what makes the bodies agreeing meaningful.
    expect(jacketChest.ease).not.toBeCloseTo(shirtChest.ease, 1);

    // Coverage holds on paper: no chest row in the trousers' block.
    await expect(sheet.getByTestId(`print-fit-${trousers}-AB`)).toHaveCount(0);
    await expect(sheet.getByTestId(`print-fit-${shirt}-GH`)).toHaveCount(0);
    await sheet.close();
  });

  /**
   * §35 · PHOTO MODE IS UNTOUCHED.
   *
   * No costume is drawn on an actor's photograph, however many garments the
   * specification carries. The simulation is the fitting surface.
   */
  test('no garment is drawn in Photo mode, whatever the costume', async ({ page, context }) => {
    const org = await seedOrg('layers-photo');
    await useSession(context, org);
    await actorRig(page, org, 'Photographed');
    await addGarment(page, 'White Shirt', 'top', 'fitted');
    await addGarment(page, 'Leather Jacket', 'jacket', 'regular');
    expect((await figure(page)).garments).toHaveLength(2);

    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('body-simulation-panel')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-figure')).toHaveCount(0);
    await expect(page.getByTestId('bodysim-costume')).toHaveCount(0);
  });
});
