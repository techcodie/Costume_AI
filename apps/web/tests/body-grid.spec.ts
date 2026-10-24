/**
 * ══ THE REAL-WORLD MEASUREMENT GRID — PHASE 3 ══
 *
 * The claim is that the grid is a RULER and not a texture: every line stands at
 * a stated real-world distance, and the body's normalised coordinates land on
 * it consistently.
 *
 * ── THE TWO HALVES OF THAT, AND WHY BOTH ARE NEEDED ──
 *
 * A grid drawn at "every twenty pixels" passes any test that only reads the
 * model, because the model never sees a pixel. A grid whose model is right and
 * whose rendering is pixel-spaced passes any test that only reads the DOM
 * attribute. So the tests below assert the pair:
 *
 *   the MODEL    a line's value in centimetres, and a landmark's reading
 *   the PIXELS   that the same line moved on screen when the canvas resized,
 *                and that the landmark's reading did NOT
 *
 * The second is what "regardless of screen resolution" actually means, and it
 * is the half a pixel-spaced grid fails.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1280, height: 1350 } });

const CM_PER_INCH = 2.54;

interface Line { at: number; valueCm: number; major: boolean; label: string }
interface Real { offsetCm: number; heightCm: number; fromLeftCm: number }

interface Grid {
  widthCm: number;
  heightCm: number;
  unit: 'cm' | 'in';
  shown: boolean;
  centreX: number;
  horizontal: Line[];
  vertical: Line[];
  squareCells: boolean;
  real: Record<string, Real>;
}

async function grid(page: Page): Promise<Grid> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-grid');
  return JSON.parse(raw ?? '{"horizontal":[],"vertical":[],"real":{}}') as Grid;
}

/** Throw rather than default. A missing reading that read as zero would sit on
 * the permissive side of every comparison below. */
function realOf(g: Grid, id: string): Real {
  const v = g.real[id];
  if (v === undefined) throw new Error(`grid has no reading for ${id}`);
  return v;
}

async function openPoints(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Measurement grid');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
  await expect.poll(async () => (await grid(page)).horizontal.length).toBeGreaterThan(0);
}

/** Where a grid line is drawn, in viewport pixels. */
async function lineY(page: Page, cm: number): Promise<number> {
  const el = page.getByTestId(`grid-h-${Math.round(cm)}`);
  const box = await el.boundingBox();
  if (box === null) throw new Error(`no horizontal line at ${String(cm)}cm`);
  return box.y + box.height / 2;
}

test.describe('the real-world measurement grid', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-grid'));
  });

  test('the frame has real dimensions, and the grid is built from them', async ({ page }) => {
    await openPoints(page);
    const g = await grid(page);

    /* The brief's own frame: 40 inches across, 78 inches tall. Stored in
       centimetres, because that is this codebase's canonical length. */
    expect(g.widthCm).toBeCloseTo(40 * CM_PER_INCH, 6);
    expect(g.heightCm).toBeCloseTo(78 * CM_PER_INCH, 6);

    /* Inches: minors every 2in, majors every foot. The count follows from the
       stated height and the interval — nothing else could produce it. */
    expect(g.horizontal.length).toBe(Math.floor(78 / 2) + 1);
    const majors = g.horizontal.filter((l) => l.major);
    expect(majors.length).toBe(Math.floor(78 / 12) + 1);
    /* 78 inches is six foot six, so the labels run 0" to 6'0". */
    expect(majors.map((l) => l.label)).toEqual(["0\"", "1'0\"", "2'0\"", "3'0\"", "4'0\"", "5'0\"", "6'0\""]);

    /* Consistent spacing: every gap between consecutive lines is one interval,
       in real centimetres. */
    for (let i = 1; i < g.horizontal.length; i += 1) {
      const gap = (g.horizontal[i]?.valueCm ?? 0) - (g.horizontal[i - 1]?.valueCm ?? 0);
      expect(gap).toBeCloseTo(2 * CM_PER_INCH, 6);
    }
  });

  test('a normalised coordinate is the same real position at any canvas size', async ({ page }) => {
    await openPoints(page);
    const before = await grid(page);
    const shoulderBefore = realOf(before, 'left-shoulder');

    /* A landmark at the vertical middle is half the frame's height up — the
       brief's own example, and the definition of the mapping. */
    const centreMark = realOf(before, 'body-centre');
    expect(centreMark.heightCm).toBeCloseTo(before.heightCm / 2, 6);

    const pixelBefore = await lineY(page, 4 * 12 * CM_PER_INCH);
    const spacingBefore = Math.abs(await lineY(page, 5 * 12 * CM_PER_INCH) - pixelBefore);

    /*
     * 400 RATHER THAN 620, AND THE NUMBER IS LOAD-BEARING.
     *
     * The canvas is limited by the stage's HEIGHT until the window gets narrow
     * enough for width to become the binding constraint. 620px used to be past
     * that threshold, because the 272px nav rail came out of the window first
     * and left 348px of content. Below 900px the shell now stacks and the rail
     * becomes a strip above the content, so 620px leaves 620px of content —
     * back on the height-limited side, where the canvas does not change at all
     * and the poll below reported 90.7px against the 82.7px it wanted.
     *
     * The claim under test is unchanged and still proved: a normalised
     * coordinate is the same real position at any canvas size. Only the number
     * that means "narrow enough for width to decide" moves, because the layout
     * that consumed 272px of it did.
     *
     * Below 640px the stacked nav also drops to icons only (d2c31a3), which
     * leaves the content the full width, so 400 still decides.
     */
    await page.setViewportSize({ width: 400, height: 1350 });
    /* NON-VACUITY: the canvas genuinely redrew at a different size, so a foot
       is a different number of pixels than it was. */
    await expect
      .poll(async () => Math.abs(await lineY(page, 5 * 12 * CM_PER_INCH) - await lineY(page, 4 * 12 * CM_PER_INCH)))
      .toBeLessThan(spacingBefore - 8);

    /* And not one real-world reading moved. */
    const after = await grid(page);
    expect(after.horizontal.length).toBe(before.horizontal.length);
    expect(realOf(after, 'left-shoulder').offsetCm).toBeCloseTo(shoulderBefore.offsetCm, 9);
    expect(realOf(after, 'left-shoulder').heightCm).toBeCloseTo(shoulderBefore.heightCm, 9);
  });

  test('changing the stated dimensions changes the grid and every reading', async ({ page }) => {
    await openPoints(page);
    const before = await grid(page);
    const shoulderBefore = realOf(before, 'left-shoulder');

    await page.getByTestId('body-grid-height').fill('39');
    await expect.poll(async () => (await grid(page)).heightCm).toBeCloseTo(39 * CM_PER_INCH, 4);
    const after = await grid(page);

    /* Half the height is half the lines, and half the height off the floor for
       everything on the body — the grid and the readings move together because
       they come from one number. */
    expect(after.horizontal.length).toBe(Math.floor(39 / 2) + 1);
    expect(after.horizontal.length).toBeLessThan(before.horizontal.length);
    expect(realOf(after, 'left-shoulder').heightCm).toBeCloseTo(shoulderBefore.heightCm / 2, 6);
    /* The width was not touched, so the horizontal reading must not have
       moved — a guard that the two dimensions are independent. */
    expect(realOf(after, 'left-shoulder').offsetCm).toBeCloseTo(shoulderBefore.offsetCm, 9);

    await page.getByTestId('body-grid-width').fill('20');
    await expect.poll(async () => (await grid(page)).widthCm).toBeCloseTo(20 * CM_PER_INCH, 4);
    expect(realOf(await grid(page), 'left-shoulder').offsetCm)
      .toBeCloseTo(shoulderBefore.offsetCm / 2, 6);
  });

  test('inches and centimetres are two readings of one frame', async ({ page }) => {
    await openPoints(page);
    const inches = await grid(page);

    await page.getByTestId('body-grid-unit-cm').click();
    await expect.poll(async () => (await grid(page)).unit).toBe('cm');
    const metric = await grid(page);

    /* The FRAME is unchanged — a unit toggle is a display, not a measurement. */
    expect(metric.widthCm).toBeCloseTo(inches.widthCm, 9);
    expect(metric.heightCm).toBeCloseTo(inches.heightCm, 9);
    expect(realOf(metric, 'left-shoulder').heightCm)
      .toBeCloseTo(realOf(inches, 'left-shoulder').heightCm, 9);

    /* Each unit gets its own round interval, so whichever is on screen has
       whole numbers on it rather than 5.08, 10.16, 15.24. */
    for (let i = 1; i < metric.horizontal.length; i += 1) {
      const gap = (metric.horizontal[i]?.valueCm ?? 0) - (metric.horizontal[i - 1]?.valueCm ?? 0);
      expect(gap).toBeCloseTo(5, 9);
    }
    const majors = metric.horizontal.filter((l) => l.major);
    expect(majors.length).toBeGreaterThan(3);
    for (const l of majors) expect(l.label).toMatch(/^\d+cm$/);
    /* And the labels are actually on screen, not merely in the model. */
    await expect(page.getByTestId('grid-label-h-150')).toHaveText('150cm');
    await page.getByTestId('body-grid-unit-in').click();
    await expect(page.getByTestId('grid-label-h-152')).toContainText("5'0\"");
  });

  test('the grid measures out from the centre line, and follows it', async ({ page }) => {
    await openPoints(page);
    const g = await grid(page);

    /* Zero is the axis, not the left edge of the picture. */
    const zero = g.vertical.filter((l) => l.valueCm === 0);
    expect(zero.length).toBe(1);
    expect(zero[0]?.at).toBeCloseTo(g.centreX, 9);
    expect(realOf(g, 'body-centre').offsetCm).toBeCloseTo(0, 9);

    /* The two halves are mirror images of each other about it. */
    for (const line of g.vertical) {
      if (line.valueCm === 0) continue;
      const opposite = g.vertical.find((l) => Math.abs(l.valueCm + line.valueCm) < 1e-9);
      expect(opposite, `no mirror for ${String(line.valueCm)}`).toBeDefined();
      expect((opposite?.at ?? 0) - g.centreX).toBeCloseTo(g.centreX - line.at, 9);
    }

    /* Move the axis, and the ruler's zero goes with it — the grid is anchored
       to the body, not to the frame. */
    /* Bring the handle into view BEFORE measuring anything: a pointer cannot
       travel to a coordinate outside the viewport, and a drag clamped at the
       edge lands short while looking like one that barely moved. */
    const marker = page.getByTestId('body-point-body-centre');
    await marker.scrollIntoViewIfNeeded();
    const frame = await page.getByTestId('body-point-frame').boundingBox();
    if (frame === null) throw new Error('no frame');
    const box = await marker.boundingBox();
    if (box === null) throw new Error('no axis handle');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(frame.x + 0.58 * frame.width, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();

    const moved = await grid(page);
    expect(moved.centreX).toBeGreaterThan(g.centreX + 0.04); // the guard
    const movedZero = moved.vertical.filter((l) => l.valueCm === 0);
    expect(movedZero[0]?.at).toBeCloseTo(moved.centreX, 9);
    expect(realOf(moved, 'body-centre').offsetCm).toBeCloseTo(0, 9);
  });

  test('zoom magnifies the ruler without changing what it says', async ({ page }) => {
    await openPoints(page);
    const before = await grid(page);
    const spacingBefore = Math.abs(
      await lineY(page, 5 * 12 * CM_PER_INCH) - await lineY(page, 4 * 12 * CM_PER_INCH),
    );

    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await expect(page.getByTestId('actor-zoom-label')).toHaveText('150%');

    /* A foot is bigger on screen — the guard that zoom did anything at all. */
    await expect
      .poll(async () => Math.abs(await lineY(page, 5 * 12 * CM_PER_INCH) - await lineY(page, 4 * 12 * CM_PER_INCH)))
      .toBeGreaterThan(spacingBefore + 8);

    /* And it still says a foot. */
    const after = await grid(page);
    expect(after.horizontal.length).toBe(before.horizontal.length);
    expect(realOf(after, 'left-shoulder').heightCm)
      .toBeCloseTo(realOf(before, 'left-shoulder').heightCm, 9);
    expect(realOf(after, 'left-shoulder').offsetCm)
      .toBeCloseTo(realOf(before, 'left-shoulder').offsetCm, 9);
  });

  test('a landmark reads its position off the grid, in the unit on screen', async ({ page }) => {
    await openPoints(page);
    await page.getByTestId('body-point-left-shoulder').click();

    /* 0.38 across and 0.205 down on a 40 x 78in frame: 4.8in left of the axis,
       62.0in up from the bottom. The readout is the conversion made visible,
       so it is asserted as a sentence rather than as a coordinate. */
    await expect(page.getByTestId('body-grid-readout'))
      .toContainText('4.8in left of centre');
    await expect(page.getByTestId('body-grid-readout'))
      .toContainText('62.0in up from the bottom');

    await page.getByTestId('body-grid-unit-cm').click();
    await expect(page.getByTestId('body-grid-readout')).toContainText('12.2cm left of centre');
    await expect(page.getByTestId('body-grid-readout')).toContainText('157.5cm up');

    /* The same numbers the model published, so the sentence and the geometry
       cannot drift apart. */
    const g = await grid(page);
    /*
     * DERIVED FROM THE NORMALISED COORDINATE, NOT FROM THE ROUNDED SENTENCE.
     *
     * The readout says 62.0in, and 62.0 x 2.54 is 157.48 — which is NOT the
     * value, because 62.0 is already rounded for display. The shoulder is at
     * 0.205 down a 78in frame, so it is 62.01in up, and re-deriving a number
     * from its own rounded rendering is how a test ends up asserting the
     * rounding instead of the measurement.
     */
    const SHOULDER_Y = 0.205;
    expect(realOf(g, 'left-shoulder').offsetCm).toBeCloseTo((0.38 - 0.5) * 40 * CM_PER_INCH, 6);
    expect(realOf(g, 'left-shoulder').heightCm)
      .toBeCloseTo((1 - SHOULDER_Y) * 78 * CM_PER_INCH, 6);
  });

  test('the grid can be put away, and says when its cells are not square', async ({ page }) => {
    await openPoints(page);
    /* The default 40 x 78in frame is proportioned quite unlike a 3:4 reference,
       so a real-world square renders as a rectangle. Said rather than hidden by
       stretching an axis, which would make the ruler lie to look tidy. */
    expect((await grid(page)).squareCells).toBe(false);
    await expect(page.getByTestId('body-grid-aspect-note')).toBeVisible();

    /* Stating dimensions that DO match the reference makes the cells square and
       the note go away — the guard that the note is about the numbers rather
       than being permanently on. */
    await page.getByTestId('body-grid-width').fill('58.5');
    await expect.poll(async () => (await grid(page)).squareCells).toBe(true);
    await expect(page.getByTestId('body-grid-aspect-note')).toBeHidden();

    await page.getByTestId('body-grid-toggle').uncheck();
    await expect.poll(async () => (await grid(page)).horizontal.length).toBe(0);
    await expect(page.getByTestId('grid-label-h-0')).toBeHidden();
    /* Putting the ruler away does not move the body. */
    expect(realOf(await grid(page), 'left-shoulder').heightCm)
      .toBeCloseTo((1 - 0.205) * 78 * CM_PER_INCH, 6);
  });
});
