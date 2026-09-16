/**
 * A MEASUREMENT DRIVES ITS REGION BECAUSE IT SAYS SO, NOT BECAUSE OF ITS NAME.
 *
 * ── THE DEFECT THESE TESTS PIN ──
 *
 * Before migration 0058 the body simulation worked out which region a
 * measurement described by reading its NAME. The primary creation path — arm
 * "+ Measure", click twice — deliberately creates an UNNAMED row, so a freshly
 * drawn measurement matched nothing:
 *
 *     draw a 100cm A–B measurement
 *     -> the table row appears, with the right value
 *     -> the panel still reads "0 of 9 regions measured"
 *     -> nothing on screen explains the gap
 *
 * That is the exact sequence `creates a measurement that drives nothing until
 * a region is chosen` reproduces, and the rest of this file proves the fix.
 *
 * ── WHY THE LAST TEST IS THE ONE THAT MATTERS ──
 *
 * Every other test here would still pass against the old name-matching code,
 * because "Chest" tagged `chest` agrees with itself. Only a measurement whose
 * name and region DISAGREE can tell the two mechanisms apart — so
 * `a name that agrees with nothing still drives the region it was tagged with`
 * is the assertion that actually establishes the name is no longer evidence.
 * It was verified by reverting `regionFor`'s first line and watching it fail.
 *
 * These tests read the LEGEND (`is-driven`) and the figure's `data-metrics`,
 * never a rendered path — see BodySimulationPanel's own note on why.
 */
import { expect, test, type Page } from '@playwright/test';

import { at, seedOrg, useSession, type Seeded } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

interface Metrics {
  shoulderW: number; chestW: number; waistW: number; hipW: number; thighW: number;
}

async function newSpec(page: Page, name: string): Promise<void> {
  await page.goto(at('/measurements/specs'));
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  /*
   * The croquis is the actor workspace's Simulation mode now — one workspace
   * with two renderings, rather than a photo surface and a body panel side by
   * side. These tests read the figure and its legend, so they ask for it.
   * Photo is what opens, because this is a screen for measuring an actor.
   */
  await page.getByTestId('actor-mode-simulation').click();
  await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
}

/**
 * Draw one horizontal measurement across `spanUnits` grid squares, optionally
 * choosing the region FIRST so the row is created already knowing it.
 *
 * The region is picked before the clicks on purpose: that is the product
 * behaviour under test — semantics travel with the creating request, so the
 * measurement is never briefly regionless.
 */
async function measure(
  page: Page, spanUnits: number, region?: string,
): Promise<void> {
  if (region !== undefined) await page.getByTestId('measure-region').selectOption(region);
  const canvas = page.getByTestId('measurement-canvas-front');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas has no box');
  const at = async (gx: number, gy: number): Promise<void> => {
    await canvas.click({ position: { x: (gx / GRID_WIDTH) * box.width, y: (gy / GRID_HEIGHT) * box.height } });
  };
  await page.getByTestId('arm-measure').click();
  await at(2, 20);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    at(2 + spanUnits, 20),
  ]);
}

/** The legend row for one region — `is-driven` means a measurement reached it. */
function legendRow(page: Page, region: string) {
  return page.getByTestId('bodysim-legend').locator(`li[data-region="${region}"]`);
}

async function metrics(page: Page): Promise<Metrics> {
  const raw = await page.getByTestId('bodysim-figure').getAttribute('data-metrics');
  if (raw === null) throw new Error('figure carries no data-metrics');
  return JSON.parse(raw) as Metrics;
}

let org: Seeded;
test.beforeAll(async () => { org = await seedOrg('semantics'); });
test.beforeEach(async ({ context }) => { await useSession(context, org); });

test.describe('measurement semantics are explicit, not inferred', () => {
  /**
   * The audit's original reproduction, kept as a test so the OLD behaviour
   * cannot come back disguised as a default. An untagged measurement is still
   * creatable — that is legitimate — but the screen now says why the body is
   * not responding instead of leaving a person to guess.
   */
  test('creates a measurement that drives nothing until a region is chosen, and says so', async ({ page }) => {
    await newSpec(page, 'Untagged');
    await measure(page, 10);

    await expect(page.getByTestId('pom-row')).toHaveCount(1);
    await expect(page.getByTestId('bodysim-measured-count')).toHaveText('0');
    await expect(legendRow(page, 'chest')).toHaveClass(/is-default/);

    // The part that was missing entirely: an explanation.
    await expect(page.getByTestId('untagged-note')).toContainText('no body region');
  });

  for (const region of ['chest', 'waist', 'hip', 'shoulder'] as const) {
    test(`a measurement tagged ${region} drives ${region}, with no name typed`, async ({ page }) => {
      await newSpec(page, `Tagged ${region}`);
      await measure(page, 10, region);

      await expect(legendRow(page, region)).toHaveClass(/is-driven/);
      await expect(page.getByTestId('bodysim-measured-count')).toHaveText('1');
      // Never named — so nothing could have matched a name.
      await expect(page.getByTestId('name-AB')).toHaveValue('');
      await expect(page.getByTestId('untagged-note')).toHaveCount(0);
    });
  }

  /**
   * THE TEST THAT DISTINGUISHES THE TWO MECHANISMS.
   *
   * "My Weird Measurement" contains no region word at all, so name matching
   * yields nothing; and to make the disagreement total, a second case names a
   * measurement "Waist" while tagging it `chest`. If the name were still
   * consulted first, the second case would drive the waist.
   */
  test('a name that agrees with nothing still drives the region it was tagged with', async ({ page }) => {
    await newSpec(page, 'Custom name');
    await measure(page, 10, 'chest');

    const nameField = page.getByTestId('name-AB');
    await nameField.fill('My Weird Measurement');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      nameField.blur(),
    ]);

    await expect(legendRow(page, 'chest')).toHaveClass(/is-driven/);
    await expect(legendRow(page, 'waist')).toHaveClass(/is-default/);
  });

  test('a name that names a DIFFERENT region loses to the explicit tag', async ({ page }) => {
    await newSpec(page, 'Contradiction');
    await measure(page, 10, 'chest');

    const nameField = page.getByTestId('name-AB');
    await nameField.fill('Waist');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      nameField.blur(),
    ]);

    // The tag wins. Under the old name-matching this was `waist`.
    await expect(legendRow(page, 'chest')).toHaveClass(/is-driven/);
    await expect(legendRow(page, 'waist')).toHaveClass(/is-default/);
  });

  /**
   * Region drives GEOMETRY, not merely a legend class. Asserts the widths of
   * the three torso regions move independently — a chest measurement must not
   * resize the waist, which is what a global scale would do.
   */
  test('the tagged region is the one that moves, and only it', async ({ page }) => {
    await newSpec(page, 'Geometry');
    const before = await metrics(page);

    await measure(page, 13, 'chest');
    await expect(legendRow(page, 'chest')).toHaveClass(/is-driven/);
    const after = await metrics(page);

    expect(after.chestW, 'a 130cm chest should widen the chest').toBeGreaterThan(before.chestW);
    expect(after.waistW, 'the waist was never measured').toBe(before.waistW);
    expect(after.hipW, 'the hip was never measured').toBe(before.hipW);
  });

  test('changing the value moves the region it is tagged to', async ({ page }) => {
    await newSpec(page, 'Value change');
    await measure(page, 8, 'hip');
    await expect(legendRow(page, 'hip')).toHaveClass(/is-driven/);
    const before = await metrics(page);

    const baseField = page.getByTestId('base-AB');
    await baseField.fill('130');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      baseField.blur(),
    ]);

    const after = await metrics(page);
    expect(after.hipW, '80cm -> 130cm should widen the hip').toBeGreaterThan(before.hipW);
  });

  /* ── the type half of the pair ── */

  test('a girth region is created as a circumference, and a span region is not', async ({ page }) => {
    await newSpec(page, 'Types');
    await measure(page, 10, 'chest');
    await expect(page.getByTestId('type-AB')).toHaveValue('circumference');

    await measure(page, 5, 'shoulder');
    await expect(page.getByTestId('type-CD')).toHaveValue('point_to_point');
  });

  /**
   * Both halves survive a reload, which is the whole difference between a
   * stored fact and a render-time guess. The actor-overlay markers do NOT yet
   * persist — that is Phase 2 and is deliberately not claimed here.
   */
  test('type and region survive a reload', async ({ page }) => {
    await newSpec(page, 'Persistence');
    await measure(page, 10, 'waist');
    await expect(page.getByTestId('type-AB')).toHaveValue('circumference');

    await page.reload();
    // The workspace opens in Photo every time — mode, view, tool and zoom are
    // all deliberately unpersisted, so a specification looks the same however
    // the last person left it. The croquis is one click away.
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('body-simulation-panel')).toBeVisible();
    await expect(page.getByTestId('region-AB')).toHaveValue('waist');
    await expect(page.getByTestId('type-AB')).toHaveValue('circumference');
    await expect(legendRow(page, 'waist')).toHaveClass(/is-driven/);
  });

  test('retagging an existing measurement moves which region it drives', async ({ page }) => {
    await newSpec(page, 'Retag');
    await measure(page, 10, 'chest');
    await expect(legendRow(page, 'chest')).toHaveClass(/is-driven/);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId('region-AB').selectOption('thigh'),
    ]);

    await expect(legendRow(page, 'thigh')).toHaveClass(/is-driven/);
    await expect(legendRow(page, 'chest')).toHaveClass(/is-default/);
  });
});
