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
 * image's own rendered box. Screen-derived on purpose — see the file header.
 *
 * Both boxes are read in ONE script, so in one frame. Two separate reads let
 * the page's entry rise (a 10px slide after a reload) move the image between
 * them, and the mark read as drawn up to 0.008 away from where it is stored. */
async function fractionWithinImage(page: Page, marker: Locator): Promise<{ x: number; y: number }> {
  await expect(page.getByTestId('actor-image')).toBeVisible();
  const boxes = await marker.evaluate((el) => {
    const img = document.querySelector('[data-testid="actor-image"]');
    if (img === null) return null;
    const m = el.getBoundingClientRect();
    const i = img.getBoundingClientRect();
    return { m: { x: m.x, y: m.y, width: m.width, height: m.height }, i: { x: i.x, y: i.y, width: i.width, height: i.height } };
  });
  if (boxes === null) throw new Error('image or marker has no box');
  const { m: markerBox, i: imageBox } = boxes;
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

/**
 * Upload the reference for the CURRENT view and wait for the workspace to be
 * ready to be clicked on.
 *
 * THE IMAGE APPEARING IS NOT THE END OF THE UPLOAD. The workspace re-reads the
 * specification afterwards — it has to, to pick up the new URL and to know
 * whether the anchors were cleared — and it refuses clicks until that lands.
 * Waiting only for the image left the next click inside that window, where it
 * is dropped on purpose, and the failure surfaced somewhere else entirely: a
 * calibration whose first point never registered, reported as a missing input
 * field two steps later.
 */
async function uploadReference(page: Page, view: 'front' | 'side'): Promise<void> {
  await page.getByTestId(`actor-photo-input-${view}`).setInputFiles({
    name: `${view}.png`, mimeType: 'image/png', buffer: REFERENCE_PNG,
  });
  await expect(page.getByTestId('actor-image')).toBeVisible();
  await settled(page);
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
    // Update 5, Prompt 14d: the empty box's sentence is the pack's own.
    await expect(page.getByTestId('actor-empty')).toContainText('No front photo yet — upload one to mark measurements on it.');
    // Nothing to mark on, so the tools that need a photograph are not offered
    // at all (22 Dec: they used to be shown disabled, one more toolbar row
    // with nothing to do). They appear with the upload.
    await expect(page.getByTestId('actor-tool-measure')).toHaveCount(0);
    await expect(page.getByTestId('actor-tool-calibrate')).toHaveCount(0);
    await uploadReference(page, 'front');
    await expect(page.getByTestId('actor-tool-measure')).toBeEnabled();
    await expect(page.getByTestId('actor-tool-calibrate')).toBeEnabled();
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
    //
    // 400 RATHER THAN 620, because the width that clears the cap moved. Below
    // 900px the shell stacks and the 272px nav rail becomes a strip above the
    // content, so the window no longer loses 272px before the frame sees it:
    // at 620 the frame is back above its cap and the image does not change at
    // all, which is exactly what the comment above is guarding against. 400
    // puts the content back under the cap, so the window decides again.
    // Below 640px the stacked nav also drops to icons only (d2c31a3), which
    // leaves the content the full width, so 400 still decides.
    await page.setViewportSize({ width: 400, height: 1000 });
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
    await expect(page.getByTestId('actor-empty')).toContainText('No side photo yet');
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
    // The legend is on the croquis, which is the workspace's Simulation mode.
    await page.getByTestId('actor-mode-simulation').click();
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

/* ────────────────────────────────────────────────────────────────────────────
 * PHASE 3 — ONE WORKSPACE: modes, selection both ways, dragging, girth.
 *
 * These are about the CONSOLIDATION, not about coordinates: that the two actor
 * surfaces became one, that a selection means the same thing everywhere, and
 * that a point can be corrected without deleting and re-marking it.
 * ──────────────────────────────────────────────────────────────────────────*/

/** Drag a marker to a normalised position and wait for the write to land. */
async function dragMarker(
  page: Page, testId: string, to: { x: number; y: number },
): Promise<void> {
  const frame = page.getByTestId('actor-frame');
  // The mouse moves by window coordinates and never scrolls, so the frame must be on screen first: the
  // teacher's frame (30 November) is taller above the workspace, and after the zoom buttons are clicked the
  // photo can sit below the fold, where a press lands on nothing. Instant, because the page may scroll smoothly.
  await frame.evaluate((el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); });
  const frameBox = await frame.boundingBox();
  const marker = await page.getByTestId(testId).boundingBox();
  if (frameBox === null || marker === null) throw new Error('frame or marker has no box');
  await page.mouse.move(marker.x + marker.width / 2, marker.y + marker.height / 2);
  await page.mouse.down();
  // Two moves, not one. A single move can be delivered before the pointer
  // capture is established, and a drag that never moved is treated as a
  // selection — so a one-move version of this test would pass against a
  // component that had no drag at all.
  await page.mouse.move(frameBox.x + to.x * frameBox.width, frameBox.y + to.y * frameBox.height, { steps: 6 });
  await page.mouse.move(frameBox.x + to.x * frameBox.width, frameBox.y + to.y * frameBox.height);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
    page.mouse.up(),
  ]);
  await settled(page);
}

/**
 * A table row BY ITS OWN KEY, never by position.
 *
 * `pom-row` is the counting handle and reaching one row through it means
 * `nth(i)` — an index taken from one ordering and applied to another, which is
 * the failure this codebase keeps re-finding. `data-row-key` is the same
 * marker-label identity the row's own fields use.
 */
function row(page: Page, key: string): Locator {
  return page.locator(`tr[data-row-key="${key}"]`);
}

/**
 * Click a row WHERE IT IS SAFE TO CLICK.
 *
 * `row.click()` aims at the row's centre, and what sits there is whatever cell
 * the layout happens to put in the middle — a name field, a number input, a
 * select. Those swallow the click, so the row's own handler never runs and the
 * selection silently does not change. Which cell is central depends on column
 * widths, so this passes or fails according to how wide somebody's measurement
 * name is.
 *
 * The points cell is the row's identity column: never editable, always
 * present, always first.
 */
async function clickRow(page: Page, key: string): Promise<void> {
  await row(page, key).locator('.spec-table__points').click();
}

async function storedAnchor(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const marker = page.getByTestId(testId);
  return {
    x: Number(await marker.getAttribute('data-actor-x')),
    y: Number(await marker.getAttribute('data-actor-y')),
  };
}

test.describe('one actor workspace — Photo and Simulation are two views of one state', () => {
  /** A · Photo mode renders the actor reference. */
  test('Photo mode shows the actor reference and the tools that act on it', async ({ page }) => {
    await newSpec(page, 'Photo mode');
    await uploadReference(page, 'front');

    await expect(page.getByTestId('actor-workspace')).toHaveAttribute('data-mode', 'photo');
    await expect(page.getByTestId('actor-image')).toBeVisible();
    await expect(page.getByTestId('actor-tool-measure')).toBeEnabled();
    // The croquis is a mode, not a second panel sitting alongside.
    await expect(page.getByTestId('body-simulation-panel')).toHaveCount(0);
  });

  /** B · Simulation mode renders the deformable model — and only it. */
  test('Simulation mode shows the croquis, and the photograph is not underneath it', async ({ page }) => {
    await newSpec(page, 'Simulation mode');
    await uploadReference(page, 'front');
    await page.getByTestId('actor-mode-simulation').click();

    await expect(page.getByTestId('actor-workspace')).toHaveAttribute('data-mode', 'simulation');
    await expect(page.getByTestId('bodysim-figure')).toBeVisible();
    /*
     * THE PHOTOGRAPH IS GONE, NOT FADED.
     *
     * The surface this replaced drew the croquis ON TOP of the actor's
     * photograph at reduced opacity, which reads as one deforming to match the
     * other. Nothing here deforms a photograph, so nothing should imply it.
     */
    await expect(page.getByTestId('actor-image')).toHaveCount(0);
  });

  /** C · The selection survives the mode switch — the whole point of one state. */
  test('switching Photo to Simulation and back keeps the same measurement selected', async ({ page }) => {
    await newSpec(page, 'Mode keeps selection');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'chest', { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 });
    await page.getByTestId('actor-point-AB-a').click();
    await expect(page.getByTestId('actor-selected')).toContainText('Chest region');

    await page.getByTestId('actor-mode-simulation').click();
    // Same selection, and the croquis is showing it: the chest region is the
    // one the figure has drawn as selected.
    await expect(page.getByTestId('actor-selected')).toContainText('Chest region');
    await expect(page.locator('.bodysim__legend li.is-selected')).toHaveAttribute('data-region', 'chest');

    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('actor-selected')).toContainText('Chest region');
    await expect(page.getByTestId('actor-point-AB-a')).toHaveClass(/is-selected/);
  });

  /** D · Table row -> actor mark. */
  test('selecting a row in the measurement table highlights its mark on the actor', async ({ page }) => {
    await newSpec(page, 'Table selects actor');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });
    await markMeasurement(page, 'waist', { x: 0.3, y: 0.6 }, { x: 0.7, y: 0.6 });

    /*
     * Marking selects what it just made, so CD is already selected here and
     * clicking its row would TOGGLE it off. Go to AB first — which is the
     * stronger assertion anyway, because it makes the selection MOVE rather
     * than confirming one that was already there.
     *
     * Addressed by its own key, never by row position.
     */
    await clickRow(page, 'AB');
    await expect(page.getByTestId('actor-point-AB-a')).toHaveClass(/is-selected/);
    await expect(page.getByTestId('actor-point-CD-a')).not.toHaveClass(/is-selected/);
    await expect(page.getByTestId('actor-selected')).toContainText('Shoulder region');

    await clickRow(page, 'CD');
    await expect(page.getByTestId('actor-point-CD-a')).toHaveClass(/is-selected/);
    await expect(page.getByTestId('actor-point-AB-a')).not.toHaveClass(/is-selected/);
    await expect(page.getByTestId('actor-selected')).toContainText('Waist region');
  });

  /** E · Actor mark -> table row. The same relationship, read the other way. */
  test('selecting a mark on the actor highlights its row in the measurement table', async ({ page }) => {
    await newSpec(page, 'Actor selects table');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });
    await markMeasurement(page, 'waist', { x: 0.3, y: 0.6 }, { x: 0.7, y: 0.6 });

    await page.getByTestId('actor-point-AB-b').click();
    await expect(row(page, 'AB')).toHaveClass(/is-selected/);
    await expect(row(page, 'CD')).not.toHaveClass(/is-selected/);
  });

  /** F · Dragging point A moves the stored anchor, and only point A. */
  test('dragging point A rewrites its actor-space anchor and leaves point B alone', async ({ page }) => {
    await newSpec(page, 'Drag A');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    const beforeA = await storedAnchor(page, 'actor-point-AB-a');
    const beforeB = await storedAnchor(page, 'actor-point-AB-b');
    await dragMarker(page, 'actor-point-AB-a', { x: 0.15, y: 0.3 });

    const afterA = await storedAnchor(page, 'actor-point-AB-a');
    const afterB = await storedAnchor(page, 'actor-point-AB-b');
    expect(afterA.x, 'point A did not move').toBeCloseTo(0.15, 2);
    expect(afterA.x).not.toBeCloseTo(beforeA.x, 2);
    expect(afterB.x, 'point B moved and should not have').toBeCloseTo(beforeB.x, 5);
    expect(afterB.y).toBeCloseTo(beforeB.y, 5);
    // Drawn where it is stored, still — the projection claim, after an edit.
    await expectRenderedWhereStored(page, 'actor-point-AB-a');

    /*
     * AND THE VALUE FOLLOWED. The span went from 0.4 of the image to 0.55, and
     * the calibration says 0.6 of the image is 120cm — so 80cm becomes 110cm.
     * Asserting the value RECOMPUTED is what separates a drag that moved a
     * marker from a drag that moved a measurement.
     */
    await expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(110, 0);
  });

  /** G · The same for point B, because "it works for A" is not the claim. */
  test('dragging point B rewrites its actor-space anchor and leaves point A alone', async ({ page }) => {
    const specUrl = await newSpec(page, 'Drag B');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    const beforeA = await storedAnchor(page, 'actor-point-AB-a');
    await dragMarker(page, 'actor-point-AB-b', { x: 0.9, y: 0.3 });

    const afterA = await storedAnchor(page, 'actor-point-AB-a');
    const afterB = await storedAnchor(page, 'actor-point-AB-b');
    expect(afterB.x, 'point B did not move').toBeCloseTo(0.9, 2);
    expect(afterA.x, 'point A moved and should not have').toBeCloseTo(beforeA.x, 5);
    await expectRenderedWhereStored(page, 'actor-point-AB-b');
    /*
     * AND THE VALUE FOLLOWED — computed from where the points are STORED.
     *
     * 0.3 -> 0.9 is 0.6 of the image, the calibrated 120cm, only if the pointer
     * lands on exactly those fractions. It lands on whole pixels: the drag and
     * both calibration clicks are each up to half a pixel off, and at this
     * frame's width half a pixel is worth half a centimetre. This asserted
     * 120 ± 0.5 and went red at 120.5 when the layout changed the frame's width
     * (reported at PR #48) — a pin on where a mouse lands, not on the
     * recomputation it was written to prove.
     *
     * So the expected value is the stored calibration applied to the stored
     * anchors, worked out here rather than read off the screen, and the label
     * must match it to its own precision: the server keeps two decimals and
     * the label shows one, which is the 0.06 allowed and nothing more. That is
     * a tighter claim than 120 ± 0.5, and one a pixel cannot break.
     */
    const specId = new URL(specUrl).pathname.split('/').pop() ?? '';
    const read = await page.request.get(`/api/measurement-specs/${specId}`);
    expect(read.ok(), `the specification could not be read: ${read.status()}`).toBe(true);
    const spec = await read.json() as { calibrations: { view: string; cmPerUnit: number }[] };
    const calibration = spec.calibrations.find((c) => c.view === 'front');
    if (calibration === undefined) throw new Error('the front view is not calibrated, so there is nothing to recompute from');
    const expected = Math.hypot(afterB.x - afterA.x, afterB.y - afterA.y) * calibration.cmPerUnit;
    expect(expected, 'the stored geometry is not the drag this test made').toBeGreaterThan(110);
    await expect.poll(async () => Math.abs((await labelCm(page, 'AB')) - expected)).toBeLessThanOrEqual(0.06);
  });

  /**
   * H · Zoomed in, a drag still lands where the pointer is.
   *
   * This is the one that would catch a coordinate bug: at 200% a naive
   * implementation that subtracted an untransformed origin, or that added a
   * screen-space delta to a normalised anchor, lands at roughly half the
   * intended fraction. The assertion is against the ABSOLUTE target rather
   * than against "it moved", so being wrong by a scale factor fails.
   */
  test('a drag under zoom stores the fraction the pointer is actually over', async ({ page }) => {
    await newSpec(page, 'Drag zoomed');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await expect(page.getByTestId('actor-zoom-label')).toHaveText('200%');

    await dragMarker(page, 'actor-point-AB-a', { x: 0.2, y: 0.5 });
    const after = await storedAnchor(page, 'actor-point-AB-a');
    expect(after.x, 'x is off by a scale factor').toBeCloseTo(0.2, 1);
    expect(after.y, 'y is off by a scale factor').toBeCloseTo(0.5, 1);
    await expectRenderedWhereStored(page, 'actor-point-AB-a');
  });

  /** I · A girth does not look like an A-to-B line. */
  test('a circumference is drawn as a band and a point-to-point as a span', async ({ page }) => {
    await newSpec(page, 'Girth looks different');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.25 }, { x: 0.7, y: 0.25 });
    await markMeasurement(page, 'chest', { x: 0.3, y: 0.55 }, { x: 0.7, y: 0.55 });

    // Shoulder proposes point-to-point, chest proposes circumference — the
    // Phase 1 convention, which is why these two are marked the same shape and
    // drawn differently.
    /*
     * COUNTS, NOT `toBeVisible`. A horizontal <line> has a zero-height
     * bounding box and Playwright calls that hidden — it is on screen and
     * drawn. The claim here is which SHAPE was rendered, and a count says
     * exactly that without depending on how a box is measured.
     */
    await expect(page.getByTestId('actor-span-AB')).toHaveCount(1);
    await expect(page.getByTestId('actor-girth-AB')).toHaveCount(0);

    const girth = page.getByTestId('actor-girth-CD');
    await expect(girth).toHaveCount(1);
    await expect(page.getByTestId('actor-span-CD')).toHaveCount(0);
    // Two arcs of one ellipse: the camera-facing half and the half behind the
    // body. A straight line has neither.
    await expect(girth.locator('.actorws__girth-front')).toHaveCount(1);
    await expect(girth.locator('.actorws__girth-back')).toHaveCount(1);
    const d = await girth.locator('.actorws__girth-front').getAttribute('d');
    expect(d, 'a girth must be drawn with an arc, not a straight segment').toContain('A ');
    await expect(page.getByTestId('actor-label-CD')).toContainText('girth');
    await expect(page.getByTestId('actor-label-AB')).not.toContainText('girth');
  });

  /**
   * J · The name decides nothing. Phase 1's rule, asserted on Phase 3's
   * surface, because a new drawing path is a new chance to read a name.
   */
  test('a custom name does not decide how a measurement is drawn or classified', async ({ page }) => {
    await newSpec(page, 'Name decides nothing');
    await uploadReference(page, 'front');
    await calibrate(page, '120');

    // A thigh girth, deliberately named after a DIFFERENT region entirely.
    await page.getByTestId('actor-tool-measure').click();
    await page.getByTestId('actor-region').selectOption('thigh');
    await expect(page.getByTestId('actor-type')).toHaveValue('circumference');
    await clickActor(page, 0.3, 0.7);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      clickActor(page, 0.7, 0.7),
    ]);
    await settled(page);
    await page.getByTestId('name-AB').fill('Shoulder Seam Detail');
    await expect(page.getByTestId('actor-selected')).toContainText('Thigh region');

    // Named for the shoulder, drawn as the thigh girth it was declared to be.
    await expect(page.getByTestId('actor-girth-AB')).toBeVisible();
    await expect(page.getByTestId('region-AB')).toHaveValue('thigh');
    await expect(page.getByTestId('type-AB')).toHaveValue('circumference');
  });

  /** K · Replacing a reference asks before it keeps or discards the points. */
  test('replacing the actor photo asks, and can clear the points it would invalidate', async ({ page }) => {
    await newSpec(page, 'Replace asks');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await page.getByTestId('actor-upload').click();
    const confirm = page.getByTestId('actor-replace-confirm');
    await expect(confirm).toContainText('may invalidate existing measurement points');
    await expect(confirm).toContainText('1 point pair is');
    await expect(confirm).toContainText('along with its calibration');

    // Cancelling changes nothing at all.
    await page.getByTestId('actor-replace-cancel').click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId('actor-point-AB-a')).toBeVisible();

    // Clearing takes the calibration with the anchors: a scale measured on one
    // photograph is not a scale for another.
    await page.getByTestId('actor-upload').click();
    await page.getByTestId('actor-replace-clear').click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/calibrations/') && r.request().method() === 'DELETE'),
      page.getByTestId('actor-photo-input-front').setInputFiles({
        name: 'front-2.png', mimeType: 'image/png', buffer: REFERENCE_PNG,
      }),
    ]);
    await settled(page);
    await expect(page.getByTestId('actor-point-AB-a')).toHaveCount(0);
    await expect(page.getByTestId('actor-calibration-state')).toContainText('not calibrated');
    // The MEASUREMENT is still there — only its geometry was cleared. Losing
    // the row would be deleting somebody's work to answer a question about a
    // photograph.
    await expect(row(page, 'AB')).toBeVisible();
  });

  /** L · Front and Side stay separate through all of the above. */
  test('front and side keep their own marks after the workspace has been used on both', async ({ page }) => {
    await newSpec(page, 'Views stay separate');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    await page.getByTestId('actor-view-side').click();
    await expect(page.getByTestId('actor-empty')).toBeVisible();
    await uploadReference(page, 'side');
    await calibrate(page, '60');
    // A chest a body actually has. This used to mark 0.2 of the image — a 20cm
    // chest, which no body has — so the test only ever reached the girth
    // model's floor, and said nothing about it (the 2026-10-07 handover, §8.5).
    await markMeasurement(page, 'chest', { x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 });

    // The side's own scale: 0.8 of the image where 0.6 is 60cm, so 80cm.
    await expect.poll(() => labelCm(page, 'CD')).toBeCloseTo(80, 0);
    await expect(page.getByTestId('actor-point-AB-a')).toHaveCount(0);

    await page.getByTestId('actor-view-front').click();
    await expect(page.getByTestId('actor-calibration-state')).toContainText('120cm reference');
    await expect(page.getByTestId('actor-point-CD-a')).toHaveCount(0);
    await expect.poll(() => labelCm(page, 'AB')).toBeCloseTo(80, 0);
  });

  /**
   * M · The Phase 1 mapping still holds through the consolidated surface.
   *
   * `knee` is the interesting half, and what it proves has CHANGED — which is
   * the point of keeping the test rather than replacing it.
   *
   * 0060 added `knee` as a place a tape goes while the croquis had no knee
   * geometry, so this used to assert that a knee measurement moved NOTHING on
   * the figure: honest, and the right answer while the shape did not exist.
   * The knee is drawn now, so the assertion that matters is the stronger one
   * it was always standing in for — a knee drives the KNEE, and still does not
   * quietly drive the thigh beside it. A region that drove its neighbour would
   * have passed the old test and fails this one.
   */
  test('an explicit region drives its own region on the croquis, and not its neighbour', async ({ page }) => {
    await newSpec(page, 'Region drives figure');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'chest', { x: 0.3, y: 0.4 }, { x: 0.7, y: 0.4 });
    await markMeasurement(page, 'knee', { x: 0.35, y: 0.8 }, { x: 0.65, y: 0.8 });

    await page.getByTestId('actor-mode-simulation').click();
    // The chest measurement drives the chest.
    await expect(page.locator('.bodysim__legend li[data-region="chest"]')).toHaveClass(/is-driven/);
    // The knee measurement is stored, tagged and reported as a knee.
    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('region-CD')).toHaveValue('knee');
    await expect.poll(() => labelCm(page, 'CD')).toBeCloseTo(60, 0);
    await page.getByTestId('actor-mode-simulation').click();
    // ... and it drives the knee, which is now a shape the figure has.
    await expect(page.locator('.bodysim__legend li[data-region="knee"]')).toHaveClass(/is-driven/);
    // The thigh was never measured, so it is still a default — an inherited
    // DRAWING width is not a measurement, and the legend must not claim it is.
    await expect(page.locator('.bodysim__legend li[data-region="thigh"]')).not.toHaveClass(/is-driven/);
    // It reads as a DEFAULT with the default's own figure beside it — a
    // reference value, named as one, never a measurement.
    await expect(page.locator('.bodysim__legend li[data-region="thigh"] .bodysim__legend-value'))
      .toHaveText(/^Default · \d+(\.\d+)?cm$/);
  });

  /**
   * THE CROQUIS'S OWN CONTROLS ARE REACHABLE, ZOOMED IN.
   *
   * Two defects, both found by driving the application and neither visible in
   * the markup, made Men/Women/Kids visible, enabled and impossible to click:
   *
   *  - the workspace's zoom transform wrapped the whole panel, so above 100%
   *    the buttons scaled out past the stage's clip;
   *  - the stage's `max-height` — right for a photograph of unknown size —
   *    put a panel that brings its own controls inside a scroll container.
   *
   * A click is the only assertion that catches either. `toBeVisible` passes
   * against both: the element is on screen, it is simply underneath the thing
   * that clips it.
   */
  test('the body-kind controls can actually be clicked in Simulation, at zoom', async ({ page }) => {
    await newSpec(page, 'Simulation controls reachable');
    await page.getByTestId('actor-mode-simulation').click();
    await page.getByTestId('actor-zoom-in').click();
    await page.getByTestId('actor-zoom-in').click();
    await expect(page.getByTestId('actor-zoom-label')).toHaveText('150%');

    await page.getByTestId('bodysim-kind-woman').click({ timeout: 5_000 });
    await expect(page.getByTestId('bodysim-kind-woman')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('bodysim-kind-kid').click({ timeout: 5_000 });
    await expect(page.getByTestId('bodysim-kind-kid')).toHaveAttribute('aria-pressed', 'true');
  });

  /** Keyboard reach for the same edit — §19. A point is not mouse-only. */
  test('a focused marker moves with the arrow keys', async ({ page }) => {
    await newSpec(page, 'Keyboard nudge');
    await uploadReference(page, 'front');
    await calibrate(page, '120');
    await markMeasurement(page, 'shoulder', { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 });

    const before = await storedAnchor(page, 'actor-point-AB-a');
    await page.getByTestId('actor-point-AB-a').focus();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.keyboard.press('ArrowLeft'),
    ]);
    await settled(page);
    const after = await storedAnchor(page, 'actor-point-AB-a');
    expect(after.x, 'ArrowLeft did not move the anchor').toBeCloseTo(before.x - 0.005, 4);
    expect(after.y, 'ArrowLeft moved the anchor vertically').toBeCloseTo(before.y, 5);
    await expectRenderedWhereStored(page, 'actor-point-AB-a');
  });
});
