/**
 * A MARK ON THE ACTOR SURVIVES A RELOAD, AND CANNOT BE MOVED BY THE VIEWPORT.
 *
 * ── WHAT WAS WRONG ──
 *
 * Actor points lived in React state and in the mannequin's coordinate space.
 * Mark a shoulder, reload, and the marks were gone; change a measurement and
 * they slid, because they were positioned relative to a body region's anchor
 * on a figure that deforms. 0059 stores them normalised to the reference
 * IMAGE instead, so where a shoulder is stops depending on anything but the
 * photograph.
 *
 * ── HOW THE PROJECTION TESTS AVOID BEING VACUOUS ──
 *
 * Asserting that `data-actor-x` is unchanged after zooming proves nothing —
 * it is the stored value, and nothing in a zoom handler touches it. The claim
 * worth testing is about the RENDER: that the marker still sits on the same
 * spot of the photograph.
 *
 * So these measure the marker's centre RELATIVE TO THE IMAGE'S OWN BOX:
 *
 *     (markerCentreX - imageLeft) / imageWidth
 *
 * which is a screen-derived quantity that would change immediately if zoom,
 * pan or a resize moved the marker independently of the image. It is compared
 * before and after, and the image's box is asserted to have actually changed
 * — otherwise a zoom that silently did nothing would pass every assertion
 * here while proving nothing at all.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';

/**
 * A 4x3 PNG, uploaded as the actor reference.
 *
 * Deliberately a generated solid-colour image and not a photograph of anyone:
 * this suite is about coordinates, and no real person's likeness — celebrity
 * or otherwise — belongs in this repository. Its 4:3 aspect is the point, so
 * a bug that assumed a square frame shows up.
 */
const REFERENCE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAF0lEQVQIW2P8z8DwnwEJMDGgAYIC'
  + 'BAAA6QUDAAlIvNAAAAAASUVORK5CYII=',
  'base64',
);

/** Where a locator's centre sits inside the image, as a 0..1 fraction of the
 * image's own rendered box. Screen-derived on purpose — see the file header. */
async function fractionWithinImage(page: Page, marker: Locator): Promise<{ x: number; y: number }> {
  const image = page.getByTestId('actor-image');
  const imageBox = await image.boundingBox();
  const markerBox = await marker.boundingBox();
  if (imageBox === null || markerBox === null) throw new Error('image or marker has no box');
  return {
    x: (markerBox.x + markerBox.width / 2 - imageBox.x) / imageBox.width,
    y: (markerBox.y + markerBox.height / 2 - imageBox.y) / imageBox.height,
  };
}

/**
 * The centimetre figure on a mark's label.
 *
 * Read as a NUMBER and compared with a tolerance, never as an exact string.
 * A click lands on a whole device pixel, so a nominal 0.4-of-the-image span is
 * 0.4005 in practice and the label reads 80.1cm rather than 80cm. Asserting
 * the string would be asserting the rendering width of the browser window,
 * which is not the claim; the claim is that the calibration arithmetic is
 * right, and that is a number within a tenth of a centimetre.
 */
async function labelCm(page: Page, key: string): Promise<number> {
  const text = await page.getByTestId(`actor-label-${key}`).textContent();
  const match = /(\d+(?:\.\d+)?)cm/.exec(text ?? '');
  if (match === null) throw new Error(`no centimetre value in label ${key}: ${String(text)}`);
  return Number(match[1]);
}

async function imageBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.getByTestId('actor-image').boundingBox();
  if (box === null) throw new Error('actor image has no box');
  return box;
}

async function newSpec(page: Page, name: string): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill(name);
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await expect(page.getByTestId('actor-workspace')).toBeVisible();
  return page.url();
}

/** Upload the reference for the CURRENT view and wait for it to be on screen. */
async function uploadReference(page: Page, view: 'front' | 'side'): Promise<void> {
  await page.getByTestId(`actor-photo-input-${view}`).setInputFiles({
    name: `${view}.png`, mimeType: 'image/png', buffer: REFERENCE_PNG,
  });
  await expect(page.getByTestId('actor-image')).toBeVisible();
}

/** Click at a normalised position on the frame, in actor space. */
async function clickActor(page: Page, x: number, y: number): Promise<void> {
  const frame = page.getByTestId('actor-frame');
  const box = await frame.boundingBox();
  if (box === null) throw new Error('actor frame has no box');
  await frame.click({ position: { x: x * box.width, y: y * box.height } });
}

/**
 * Wait for the workspace to stop writing.
 *
 * A write is not finished when its response arrives: the component then
 * re-reads the specification, and it refuses clicks until that lands so a
 * second mark cannot be placed against a state about to be replaced. Clicking
 * into that window is silently dropped, so every helper here settles first.
 */
async function settled(page: Page): Promise<void> {
  await expect(page.getByTestId('actor-workspace')).toHaveAttribute('data-busy', 'false');
}

async function calibrate(page: Page, knownCm: string): Promise<void> {
  await page.getByTestId('actor-tool-calibrate').click();
  await clickActor(page, 0.5, 0.2);
  await clickActor(page, 0.5, 0.8);
  await page.getByTestId('actor-known-cm').fill(knownCm);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/calibrations/') && r.request().method() === 'PUT'),
    page.getByTestId('actor-apply-calibration').click(),
  ]);
  await settled(page);
  await expect(page.getByTestId('actor-calibration-state')).toContainText('calibrated:');
}

/**
 * THE PROJECTION CLAIM, ASSERTED AT ONE MOMENT.
 *
 * A marker stores a normalised coordinate and must RENDER at that same
 * fraction of the photograph. Comparing the rendered fraction against the
 * stored value is a stronger statement than comparing two renders to each
 * other — a before/after pair is satisfied by both being wrong in the same
 * way, and this is not.
 */
async function expectRenderedWhereStored(page: Page, testId: string): Promise<void> {
  const marker = page.getByTestId(testId);
  const storedX = Number(await marker.getAttribute('data-actor-x'));
  const storedY = Number(await marker.getAttribute('data-actor-y'));
  expect(Number.isFinite(storedX) && Number.isFinite(storedY), `${testId} has no stored anchor`).toBe(true);
  const drawn = await fractionWithinImage(page, marker);
  expect(drawn.x, `${testId} x drawn away from where it is stored`).toBeCloseTo(storedX, 2);
  expect(drawn.y, `${testId} y drawn away from where it is stored`).toBeCloseTo(storedY, 2);
}

/** Mark one measurement, with the Phase 1 semantics chosen before the clicks. */
async function markMeasurement(
  page: Page, region: string, a: { x: number; y: number }, b: { x: number; y: number },
): Promise<void> {
  await page.getByTestId('actor-tool-measure').click();
  await page.getByTestId('actor-region').selectOption(region);
  await clickActor(page, a.x, a.y);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    clickActor(page, b.x, b.y),
  ]);
  await settled(page);
}

let org: Seeded;
test.beforeAll(async () => { org = await seedOrg('actor-anchors'); });
test.beforeEach(async ({ context }) => { await useSession(context, org); });

test.describe('actor anchors persist and project', () => {
  test('says plainly that there is no reference yet, rather than showing an empty frame', async ({ page }) => {
    await newSpec(page, 'No reference');
    await expect(page.getByTestId('actor-empty')).toContainText('No front reference yet');
    // Nothing to mark on, so the tools that need a photograph are unavailable
    // rather than clickable and inert.
    await expect(page.getByTestId('actor-tool-measure')).toBeDisabled();
    await expect(page.getByTestId('actor-tool-calibrate')).toBeDisabled();
  });

  test('an uncalibrated view accepts marks and says they measure nothing yet', async ({ page }) => {
    await newSpec(page, 'Uncalibrated');
    await uploadReference(page, 'front');
    await expect(page.getByTestId('actor-calibration-state')).toContainText('not calibrated');

    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });
    // The mark is kept — where a shoulder is does not depend on knowing the
    // scale — and the value is honestly 0 rather than invented.
    await expect(page.getByTestId('actor-point-AB-a')).toBeVisible();
    await expect.poll(() => labelCm(page, 'AB')).toBe(0);
  });

  test('calibrating establishes a scale and re-measures what was already marked', async ({ page }) => {
    await newSpec(page, 'Calibrate after');
    await uploadReference(page, 'front');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });
    await expect.poll(() => labelCm(page, 'AB')).toBe(0);

    // 0.6 of the image reads as 120cm, so one unit is 200cm and the 0.4-wide
    // shoulder mark becomes 80cm.
    await calibrate(page, '120');
    await expect(page.getByTestId('actor-calibration-state')).toContainText('120cm reference');
    await expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(80, 0);
  });

  /**
   * THE PHASE'S SUCCESS CRITERION.
   */
  test('a marked measurement survives a reload — points, line, label, POM and semantics', async ({ page }) => {
    const url = await newSpec(page, 'Reload');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await expectRenderedWhereStored(page, 'actor-point-AB-a');

    await page.goto(url);
    await expect(page.getByTestId('actor-workspace')).toBeVisible();
    await expect(page.getByTestId('actor-image')).toBeVisible();

    // The image is still there.
    await expect(page.getByTestId('actor-calibration-state')).toContainText('120cm reference');
    // Both points, the line and the label are still there.
    await expect(page.getByTestId('actor-point-AB-a')).toBeVisible();
    await expect(page.getByTestId('actor-point-AB-b')).toBeVisible();
    await expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(80, 0);
    await expect(page.locator('.actorws__line')).toHaveCount(1);
    // The POM is still in the table, with its Phase 1 semantics intact.
    await expect(page.getByTestId('pom-row')).toHaveCount(1);
    await expect(page.getByTestId('region-AB')).toHaveValue('shoulder');
    await expect(page.getByTestId('type-AB')).toHaveValue('point_to_point');

    // And it came back to the same place on the photograph.
    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    await expectRenderedWhereStored(page, 'actor-point-AB-b');
  });

  /**
   * ZOOM, PAN AND RESIZE MOVE THE PHOTOGRAPH AND THE MARK TOGETHER.
   *
   * Each case asserts the image's own box actually CHANGED first. Without
   * that a control that silently did nothing would satisfy every remaining
   * assertion — the classic test that passes by not exercising its subject.
   */
  test('zoom cannot move a mark off the actor', async ({ page }) => {
    await newSpec(page, 'Zoom');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'chest', { x: 0.25, y: 0.4 }, { x: 0.75, y: 0.4 });

    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    const boxBefore = await imageBox(page);

    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await expect(page.getByTestId('actor-zoom-label')).toHaveText('150%');

    const boxAfter = await imageBox(page);
    expect(boxAfter.width, 'the zoom must actually have resized the image').toBeGreaterThan(boxBefore.width + 1);

    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    await expectRenderedWhereStored(page, 'actor-point-AB-b');
  });

  test('pan cannot move a mark off the actor', async ({ page }) => {
    await newSpec(page, 'Pan');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'waist', { x: 0.3, y: 0.55 }, { x: 0.7, y: 0.55 });

    await expectRenderedWhereStored(page, 'actor-point-AB-b');
    const boxBefore = await imageBox(page);

    await page.getByTestId('actor-pan-right').click();
    await page.getByTestId('actor-pan-right').click();

    const boxAfter = await imageBox(page);
    expect(Math.abs(boxAfter.x - boxBefore.x), 'the pan must actually have moved the image')
      .toBeGreaterThan(1);

    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    await expectRenderedWhereStored(page, 'actor-point-AB-b');
  });

  test('resizing the window cannot move a mark off the actor', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await newSpec(page, 'Resize');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'hip', { x: 0.2, y: 0.65 }, { x: 0.8, y: 0.65 });

    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    const boxBefore = await imageBox(page);

    // Narrow enough that the frame's own 34rem cap stops being what decides
    // its width — otherwise the viewport changes and the image does not, and
    // the assertions below would pass without exercising anything.
    await page.setViewportSize({ width: 620, height: 1000 });
    await expect(page.getByTestId('actor-image')).toBeVisible();
    await expect
      .poll(async () => (await imageBox(page)).width, { message: 'the resize must change the image box' })
      .toBeLessThan(boxBefore.width - 1);

    await expectRenderedWhereStored(page, 'actor-point-AB-a');
    await expectRenderedWhereStored(page, 'actor-point-AB-b');
  });

  /**
   * FRONT AND SIDE ARE SEPARATE COORDINATE SPACES.
   *
   * The same normalised pair means a different place on a different
   * photograph, so a front mark must not appear on the side view — and each
   * view carries its own scale.
   */
  test('front and side hold independent anchors and independent calibrations', async ({ page }) => {
    const url = await newSpec(page, 'Two views');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-empty')).toContainText('No side reference yet');
    await uploadReference(page, 'side');
    // The front mark is NOT on the side photograph.
    await expect(page.getByTestId('actor-point-AB-a')).toHaveCount(0);
    await expect(page.getByTestId('actor-calibration-state')).toContainText('not calibrated');

    await calibrate(page, '60');
    await markMeasurement(page, 'chest', { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 });
    // Same 0.4 span, half the scale: 40cm here against 80cm on the front.
    await expect.poll(() => labelCm(page, 'CD')).toBeCloseTo(40, 0);

    await page.goto(url);
    await expect(page.getByTestId('actor-workspace')).toBeVisible();
    await expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(80, 0);
    await page.getByTestId('actor-view-side').click();
    await expect.poll(() => labelCm(page, 'CD')).toBeCloseTo(40, 0);
    await expect(page.getByTestId('actor-label-AB')).toHaveCount(0);
  });

  /** Phase 1's rule holds here too: the region is what drives, not the name. */
  test('a custom-named actor measurement keeps the region it was marked with', async ({ page }) => {
    await newSpec(page, 'Custom name');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'chest', { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 });

    const nameField = page.getByTestId('name-AB');
    await nameField.fill('My Weird Measurement');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      nameField.blur(),
    ]);

    await expect(page.getByTestId('region-AB')).toHaveValue('chest');
    await expect(page.getByTestId('bodysim-legend').locator('li[data-region="chest"]'))
      .toHaveClass(/is-driven/);
    await expect(page.getByTestId('bodysim-legend').locator('li[data-region="waist"]'))
      .toHaveClass(/is-default/);
  });

  test('a circumference is marked as one and stays one', async ({ page }) => {
    await newSpec(page, 'Girth');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    // Chest PROPOSES circumference, and the proposal is visible before the
    // clicks rather than applied behind them — asserted here, while the
    // measure bar is still on screen. It unmounts once the mark is made, so
    // this cannot be checked afterwards.
    await page.getByTestId('actor-tool-measure').click();
    await page.getByTestId('actor-region').selectOption('chest');
    await expect(page.getByTestId('actor-type')).toHaveValue('circumference');

    await clickActor(page, 0.3, 0.4);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      clickActor(page, 0.7, 0.4),
    ]);
    await settled(page);

    // The label says which kind it is, rather than letting the straight line
    // between the two marks read as the measurement itself.
    await expect(page.getByTestId('actor-label-AB')).toContainText('girth');
    await expect(page.getByTestId('type-AB')).toHaveValue('circumference');
  });

  test('deleting the POM removes its marks from the actor', async ({ page }) => {
    await newSpec(page, 'Delete');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });
    await expect(page.getByTestId('actor-point-AB-a')).toBeVisible();

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'DELETE'),
      page.getByTestId('remove-pom-AB').click(),
    ]);

    await expect(page.getByTestId('actor-point-AB-a')).toHaveCount(0);
    await expect(page.locator('.actorws__line')).toHaveCount(0);
  });

  test('selecting a mark says what it is', async ({ page }) => {
    await newSpec(page, 'Selected');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await page.getByTestId('actor-point-AB-a').click();
    const detail = page.getByTestId('actor-selected');
    await expect(detail).toContainText('Point-to-point');
    await expect(detail).toContainText('Shoulder region');
    await expect(detail).toContainText(/8[01](\.\d)?cm/);
  });

  /** Two identical clicks span nothing, and knownCm / 0 is Infinity. The user
   * gets a sentence, not a broken scale. */
  test('refuses a calibration whose two points are the same spot', async ({ page }) => {
    await newSpec(page, 'Degenerate');
    await uploadReference(page, 'front');
    await page.getByTestId('actor-tool-calibrate').click();
    await clickActor(page, 0.5, 0.5);
    await clickActor(page, 0.5, 0.5);
    await page.getByTestId('actor-known-cm').fill('40');
    await page.getByTestId('actor-apply-calibration').click();
    await expect(page.getByTestId('actor-error')).toContainText('same spot');
  });
});
