/**
 * ══ CUSTOM BODY POINTS, AS A PERSON USES THEM — PHASE 6 ══
 *
 * Through the real controls: name a point, choose how it mirrors and what it
 * measures, click the body to place it, then rename, drag, re-measure and
 * delete it. Every assertion reads the MODEL the canvas publishes and, where
 * it matters, the marker's own box — the two answer different questions, and
 * a surface that decided correctly and drew nothing would pass only the first.
 *
 * ── THE ONE THAT MATTERS MOST ──
 *
 * "A custom point stays attached to the deformed body when a measurement
 * changes" does not assert that the point MOVED. A point that drifted moves
 * too. It asserts WHERE: at its stored fraction of the body's half-width
 * between the two landmarks it hangs from, on the body the new measurement
 * produced — and that the marker is drawn there.
 *
 * ── EVERY POINTER TARGET IS ON SCREEN FIRST ──
 *
 * A pointer cannot reach a coordinate outside the viewport; the move is
 * clamped at the edge and lands short, looking like a gesture that merely did
 * not go as far. So every target is scrolled into view and every box is read
 * AFTER the scroll, and a target still off screen throws.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1400, height: 1400 } });

interface Placed { side: string; x: number; y: number }
interface CustomEntry {
  id: string;
  label: string;
  symmetry: string;
  view: string;
  section: string;
  attachment: { on: string; from?: string; t?: number; v?: number };
  attachedTo: string[];
  measurement: { kind: string; valueCm: number | null } | null;
  placed: Placed[];
}
interface PointsModel {
  centreX: number;
  points: { id: string; x: number; y: number }[];
  custom: CustomEntry[];
  customSymmetric: boolean;
}
interface BodyModel {
  measured: Record<string, number>;
  halfWidth: Record<string, number>;
  positions: Record<string, { x: number; y: number }>;
  custom: { id: string; markers: Placed[] }[];
  customSymmetric: boolean;
}
interface GridModel {
  widthCm: number;
  customReal: Record<string, { offsetCm: number; heightCm: number }>;
}

async function pointsModel(page: Page): Promise<PointsModel> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-points');
  return JSON.parse(raw ?? '{"points":[],"custom":[]}') as PointsModel;
}
async function bodyModel(page: Page): Promise<BodyModel> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-body');
  return JSON.parse(raw ?? '{"halfWidth":{},"positions":{},"custom":[]}') as BodyModel;
}
async function gridModel(page: Page): Promise<GridModel> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-grid');
  return JSON.parse(raw ?? '{"customReal":{}}') as GridModel;
}

/* Throwing accessors: a missing value read as 0 would satisfy "did not move". */
function entry(m: PointsModel, label: string): CustomEntry {
  const found = m.custom.find((c) => c.label === label);
  if (found === undefined) throw new Error(`no custom point called ${label}`);
  return found;
}
function placedSide(e: CustomEntry, side: string): Placed {
  const found = e.placed.find((p) => p.side === side);
  if (found === undefined) throw new Error(`${e.label} has no ${side} marker`);
  return found;
}
function drawn(b: BodyModel, id: string, side: string): Placed {
  const found = b.custom.find((c) => c.id === id)?.markers.find((m) => m.side === side);
  if (found === undefined) throw new Error(`no drawn ${side} marker for ${id}`);
  return found;
}
function hw(b: BodyModel, id: string): number {
  const v = b.halfWidth[id];
  if (v === undefined) throw new Error(`no half-width for ${id}`);
  return v;
}
function pos(b: BodyModel, id: string): { x: number; y: number } {
  const v = b.positions[id];
  if (v === undefined) throw new Error(`no position for ${id}`);
  return v;
}

/**
 * WHERE THE ATTACHMENT SAYS THE POINT IS, on a given body — its fraction `v`
 * of the half-width, `t` of the way between the two landmarks it hangs from.
 * Read from what the model published, so this checks the relationship rather
 * than re-implementing the component.
 */
function onBody(b: BodyModel, e: CustomEntry, c: number): { x: number; y: number } {
  const a = e.attachment;
  const [lo, hi] = e.attachedTo;
  if (a.on !== 'body' || a.t === undefined || a.v === undefined || lo === undefined || hi === undefined) {
    throw new Error(`${e.label} is not attached to the torso: ${JSON.stringify(a)}`);
  }
  const t = a.t;
  const lerp = (p: number, q: number): number => p + (q - p) * t;
  return { x: c + a.v * lerp(hw(b, lo), hw(b, hi)), y: lerp(pos(b, lo).y, pos(b, hi).y) };
}

async function openCustom(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Custom points');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
  await expect.poll(async () => (await pointsModel(page)).points.length).toBeGreaterThan(0);
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
  await page.getByTestId('body-point-tool-custom').click();
  await expect(page.getByTestId('custom-point-bar')).toBeVisible();
}

/** A normalised frame position in viewport pixels, with it brought on screen
 * first and every box read after the scroll. */
async function onScreen(page: Page, at: { x: number; y: number }): Promise<{ x: number; y: number }> {
  const frame = page.getByTestId('body-point-frame');
  await frame.scrollIntoViewIfNeeded();
  let box = await frame.boundingBox();
  const vp = page.viewportSize();
  if (box === null || vp === null) throw new Error('no frame or viewport');
  const wanted = box.y + at.y * box.height;
  if (wanted > vp.height - 40 || wanted < 40) {
    await page.evaluate((dy) => { window.scrollBy(0, dy); }, wanted - vp.height / 2);
    box = await frame.boundingBox();
    if (box === null) throw new Error('no frame');
  }
  const x = box.x + at.x * box.width;
  const y = box.y + at.y * box.height;
  if (x < 0 || x > vp.width || y < 0 || y > vp.height) {
    throw new Error(`frame position ${JSON.stringify(at)} is off screen at ${String(Math.round(x))},${String(Math.round(y))}`);
  }
  return { x, y };
}

async function addPoint(page: Page, opts: {
  label: string; symmetry?: string; kind?: string; value?: string; at: { x: number; y: number };
}): Promise<CustomEntry> {
  await page.getByTestId('custom-point-name').fill(opts.label);
  if (opts.symmetry !== undefined) await page.getByTestId('custom-point-symmetry').selectOption(opts.symmetry);
  if (opts.kind !== undefined) await page.getByTestId('custom-point-kind').selectOption(opts.kind);
  if (opts.value !== undefined) await page.getByTestId('custom-point-value').fill(opts.value);
  await page.getByTestId('custom-point-add').click();
  await expect(page.getByTestId('custom-point-placing')).toBeVisible();
  const where = await onScreen(page, opts.at);
  await page.mouse.click(where.x, where.y);
  await expect(page.getByTestId('custom-point-placing')).toHaveCount(0);
  await expect.poll(async () => (await pointsModel(page)).custom.some((c) => c.label === opts.label)).toBe(true);
  return entry(await pointsModel(page), opts.label);
}

function markerOf(page: Page, id: string, side: string): Locator {
  return page.getByTestId(`custom-point-${id}-${side}`);
}

/** Where a marker is DRAWN, as a fraction of the frame's own box. */
async function markerFraction(page: Page, id: string, side: string): Promise<{ x: number; y: number }> {
  const el = markerOf(page, id, side);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  const frame = await page.getByTestId('body-point-frame').boundingBox();
  if (box === null || frame === null) throw new Error(`marker ${id}-${side} has no box`);
  return {
    x: (box.x + box.width / 2 - frame.x) / frame.width,
    y: (box.y + box.height / 2 - frame.y) / frame.height,
  };
}

async function dragMarker(page: Page, id: string, side: string, to: { x: number; y: number }): Promise<void> {
  const target = await onScreen(page, to);
  const box = await markerOf(page, id, side).boundingBox();
  if (box === null) throw new Error(`marker ${id}-${side} has no box`);
  const vp = page.viewportSize();
  const fromY = box.y + box.height / 2;
  if (vp === null || fromY < 0 || fromY > vp.height) throw new Error(`marker ${id}-${side} is off screen`);
  await page.mouse.move(box.x + box.width / 2, fromY);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
}

/** A pointer lands on a whole pixel, so a placed point is within a pixel of
 * where it was aimed — about 0.002 of a frame this size. */
const PIXEL = 0.004;

test.describe('custom body points — the surface', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-custom'));
  });

  test('a custom point is named, placed and measured, and is a body point with a stable id', async ({ page }) => {
    await openCustom(page);
    const before = await pointsModel(page);
    const b0 = await bodyModel(page);
    const c = before.centreX;
    const target = { x: c - 0.7 * hw(b0, 'waist'), y: pos(b0, 'waist').y };

    const e = await addPoint(page, {
      label: 'Pocket opening', symmetry: 'left', kind: 'vertical', value: '6', at: target,
    });
    expect(e.id).toMatch(/^custom-[0-9a-f]{32}$/);
    expect(e.symmetry).toBe('left');
    expect(e.view).toBe('front');
    expect(e.section).toBe('torso');
    /* Six inches, held as centimetres at the product's one decimal. */
    expect(e.measurement).toEqual({ kind: 'vertical', valueCm: 15.2 });
    expect(e.placed.map((p) => p.side)).toEqual(['left']);
    const p = placedSide(e, 'left');
    expect(Math.abs(p.x - target.x)).toBeLessThan(PIXEL);
    expect(Math.abs(p.y - target.y)).toBeLessThan(PIXEL);
    const f = await markerFraction(page, e.id, 'left');
    expect(Math.abs(f.x - p.x)).toBeLessThan(PIXEL);
    expect(Math.abs(f.y - p.y)).toBeLessThan(PIXEL);

    await expect(page.getByTestId(`custom-point-kind-${e.id}`)).toHaveValue('vertical');
    await expect(page.getByTestId(`custom-point-value-${e.id}`)).toHaveValue('5.98');
    await page.getByTestId('body-grid-unit-cm').click();
    await expect(page.getByTestId(`custom-point-value-${e.id}`)).toHaveValue('15.2');
    await expect(page.getByTestId(`custom-point-where-${e.id}`)).toContainText('Torso');

    /* The predefined landmarks are all still there, exactly where they were. */
    expect((await pointsModel(page)).points).toEqual(before.points);
  });

  test('renaming keeps the id, the place and the focus, and a bad name is refused', async ({ page }) => {
    await openCustom(page);
    const b0 = await bodyModel(page);
    const e = await addPoint(page, {
      label: 'Pocket', symmetry: 'left', at: { x: pos(b0, 'waist').x - 0.6 * hw(b0, 'waist'), y: pos(b0, 'waist').y },
    });
    const input = page.getByTestId(`custom-point-label-${e.id}`);
    await input.click();
    /* The caret goes to the end EXPLICITLY. `End` does not move it in a text
       field on macOS, so a click that lands mid-word types mid-word there and
       at the end on Linux — a test that means different things per platform. */
    await input.evaluate((el) => {
      if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
    });
    /* MORE THAN ONE CHARACTER: a row keyed on its own name passes a
       one-keystroke test and loses focus on the second. */
    await input.pressSequentially(' opening');
    await expect(input).toHaveValue('Pocket opening');
    await expect(input).toBeFocused();
    await expect.poll(async () => entry(await pointsModel(page), 'Pocket opening').id).toBe(e.id);
    const renamed = entry(await pointsModel(page), 'Pocket opening');
    expect(renamed.placed).toEqual(e.placed);
    expect(renamed.attachment).toEqual(e.attachment);

    await input.fill('Waist');
    await expect(page.getByTestId(`custom-point-label-error-${e.id}`)).toContainText('already has that name');
    await input.fill('');
    await expect(page.getByTestId(`custom-point-label-error-${e.id}`)).toContainText('Give the point a name');
    expect(entry(await pointsModel(page), 'Pocket opening').id).toBe(e.id);
    await input.blur();
    await expect(input).toHaveValue('Pocket opening');
  });

  test('dragging stores model coordinates, and a resized window does not move the point off the body', async ({ page }) => {
    await openCustom(page);
    const b0 = await bodyModel(page);
    const c = (await pointsModel(page)).centreX;
    const e = await addPoint(page, { label: 'Dart apex', at: { x: c - 0.05, y: pos(b0, 'bust').y } });

    await dragMarker(page, e.id, 'left', { x: c - 0.09, y: 0.33 });
    const after = entry(await pointsModel(page), 'Dart apex');
    const l = placedSide(after, 'left');
    expect(Math.abs(l.x - (c - 0.09))).toBeLessThan(PIXEL);
    expect(Math.abs(l.y - 0.33)).toBeLessThan(PIXEL);
    expect(after.id).toBe(e.id);
    expect(after.label).toBe('Dart apex');

    const drawnBefore = await markerFraction(page, e.id, 'left');
    const frameBefore = await page.getByTestId('body-point-frame').boundingBox();
    if (frameBefore === null) throw new Error('no frame');
    /* Narrow enough that the frame is limited by WIDTH rather than by the
       stage's height. 620 used to clear that threshold because the 272px nav
       rail came out of the window before the content saw it; below 860px the
       shell stacks and the rail sits above the content, so 620 now leaves the
       frame 620px and it stops changing size at all. 400 puts width back in
       charge. Same reason, same new number, as the Phase 1 resize test. */
    await page.setViewportSize({ width: 400, height: 1400 });
    /* Non-vacuity: the frame really is a different size now. */
    await expect.poll(async () => (await page.getByTestId('body-point-frame').boundingBox())?.width ?? frameBefore.width)
      .toBeLessThan(frameBefore.width - 20);
    const drawnAfter = await markerFraction(page, e.id, 'left');
    expect(Math.abs(drawnAfter.x - drawnBefore.x)).toBeLessThan(PIXEL);
    expect(Math.abs(drawnAfter.y - drawnBefore.y)).toBeLessThan(PIXEL);
    expect(entry(await pointsModel(page), 'Dart apex')).toEqual(after);
  });

  test('a symmetric point mirrors about the centre line, and dragging either side keeps it mirrored', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const e = await addPoint(page, { label: 'Princess seam', at: { x: c + 0.06, y: 0.36 } });
    expect(e.symmetry).toBe('symmetric');
    const r = placedSide(e, 'right');
    const l = placedSide(e, 'left');
    expect(Math.abs(r.x - (c + 0.06))).toBeLessThan(PIXEL);
    expect(l.x).toBeCloseTo(2 * c - r.x, 6);
    expect(l.y).toBeCloseTo(r.y, 9);

    await dragMarker(page, e.id, 'right', { x: c + 0.1, y: 0.4 });
    const moved = entry(await pointsModel(page), 'Princess seam');
    const r2 = placedSide(moved, 'right');
    const l2 = placedSide(moved, 'left');
    expect(Math.abs(r2.x - (c + 0.1))).toBeLessThan(PIXEL);
    expect(Math.abs(r2.y - 0.4)).toBeLessThan(PIXEL);
    expect(l2.x).toBeCloseTo(2 * c - r2.x, 6);
    expect(l2.y).toBeCloseTo(r2.y, 9);
    expect((await pointsModel(page)).customSymmetric).toBe(true);

    const fl = await markerFraction(page, e.id, 'left');
    const fr = await markerFraction(page, e.id, 'right');
    expect(Math.abs(fl.x + fr.x - 2 * c)).toBeLessThan(PIXEL);
    expect(Math.abs(fl.y - fr.y)).toBeLessThan(PIXEL);
  });

  test('a custom point stays attached to the deformed body when a measurement changes', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const target = { x: c - 0.7 * hw(b0, 'waist'), y: pos(b0, 'waist').y };
    const e = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: target });
    expect(e.section).toBe('torso');

    await page.getByTestId('body-point-tool-measure').click();
    const waist = page.getByTestId('body-measure-input-waist');
    await waist.fill('32');
    await expect.poll(async () => (await bodyModel(page)).measured['waist'] ?? -1).toBeCloseTo(81.3, 5);
    const b32 = await bodyModel(page);
    await waist.fill('34');
    await expect.poll(async () => (await bodyModel(page)).measured['waist'] ?? -1).toBeCloseTo(86.4, 5);
    const b34 = await bodyModel(page);

    /* The PLACEMENT does not move with a measurement — where the body is drawn does. */
    const after = entry(await pointsModel(page), 'Pocket opening');
    expect(after.placed).toEqual(e.placed);
    expect(after.attachment).toEqual(e.attachment);

    const d32 = drawn(b32, e.id, 'left');
    const d34 = drawn(b34, e.id, 'left');
    /* Not frozen at a screen position: the waist grew, and the point went outward with it. */
    expect(d34.x).toBeLessThan(d32.x - 0.002);
    /* And WHERE it went is where its attachment says, on the body each
       measurement produced: the same fraction of the body's half-width
       between the same two landmarks. */
    for (const [b, d] of [[b32, d32], [b34, d34]] as const) {
      const want = onBody(b, after, c);
      expect(Math.abs(d.x - want.x)).toBeLessThan(1e-9);
      expect(Math.abs(d.y - want.y)).toBeLessThan(1e-9);
    }
    /* At the waist, that is the waist's own growth. */
    expect(hw(b34, 'waist') / hw(b32, 'waist')).toBeCloseTo(86.4 / 81.3, 6);
    expect((c - d34.x) / (c - d32.x)).toBeCloseTo(hw(b34, 'waist') / hw(b32, 'waist'), 2);
    expect(b34.customSymmetric).toBe(true);

    /* And it is DRAWN there, read off the marker's own box. */
    const f = await markerFraction(page, e.id, 'left');
    expect(Math.abs(f.x - d34.x)).toBeLessThan(PIXEL);
    expect(Math.abs(f.y - d34.y)).toBeLessThan(PIXEL);
  });

  test('deleting a custom point removes that point and nothing else', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const a = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    await addPoint(page, { label: 'Dart apex', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    const before = await pointsModel(page);

    await page.getByTestId(`custom-point-delete-${a.id}`).click();
    await expect(page.getByTestId(`custom-point-row-${a.id}`)).toHaveCount(0);
    await expect(markerOf(page, a.id, 'left')).toHaveCount(0);
    const after = await pointsModel(page);
    expect(after.custom).toHaveLength(1);
    expect(entry(after, 'Dart apex')).toEqual(entry(before, 'Dart apex'));
    expect(after.points).toEqual(before.points);
    /* No landmark has a delete control: exactly one, for the one custom point left. */
    await expect(page.locator('[data-testid^="custom-point-delete-"]')).toHaveCount(1);
  });

  test('custom points outlive a tab switch and a frame change, and the surface is honest about reload', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const e = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });

    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('actor-mode-photo')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await pointsModel(page)).custom.length).toBe(1);
    expect(entry(await pointsModel(page), 'Pocket opening')).toEqual(e);

    /* A different stated frame changes what the ruler reads, never where the point is. */
    const key = `${e.id}-left`;
    const realBefore = (await gridModel(page)).customReal[key];
    if (realBefore === undefined) throw new Error('no real-world reading for the point');
    await page.getByTestId('body-grid-width').fill('50');
    await expect.poll(async () => Math.round((await gridModel(page)).widthCm * 10) / 10).toBe(127);
    const realAfter = (await gridModel(page)).customReal[key];
    if (realAfter === undefined) throw new Error('no real-world reading after the frame change');
    expect(realAfter.offsetCm / realBefore.offsetCm).toBeCloseTo(50 / 40, 6);
    expect(entry(await pointsModel(page), 'Pocket opening').placed).toEqual(e.placed);

    /* NOT SAVED, and the surface says so — asserted true by reloading. When a
       column exists to store them, this test and that note change together. */
    await page.getByTestId('body-point-tool-custom').click();
    await expect(page.getByTestId('custom-point-unsaved')).toContainText('not saved yet');
    await page.reload();
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await pointsModel(page)).points.length).toBeGreaterThan(0);
    expect((await pointsModel(page)).custom).toEqual([]);
  });

  test('bad names and bad measurements are refused and never make a point', async ({ page }) => {
    await openCustom(page);
    const add = page.getByTestId('custom-point-add');
    await expect(add).toBeDisabled();
    await page.getByTestId('custom-point-name').fill('Bust');
    await expect(page.getByTestId('custom-point-name-error')).toContainText('already has that name');
    await expect(add).toBeDisabled();
    await page.getByTestId('custom-point-name').fill('Collar drop');
    await expect(add).toBeEnabled();

    await page.getByTestId('custom-point-kind').selectOption('vertical');
    await page.getByTestId('custom-point-value').fill('abc');
    await expect(page.getByTestId('custom-point-value-error')).toContainText('Enter a number');
    await expect(add).toBeDisabled();
    await page.getByTestId('custom-point-value').fill('900');
    await expect(page.getByTestId('custom-point-value-error')).toContainText('check the unit');
    await expect(add).toBeDisabled();
    expect((await pointsModel(page)).custom).toEqual([]);

    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const e = await addPoint(page, {
      label: 'Collar drop', symmetry: 'centre', value: '3', at: { x: c, y: pos(b0, 'neck').y + 0.02 },
    });
    expect(e.measurement).toEqual({ kind: 'vertical', valueCm: 7.6 });
    const value = page.getByTestId(`custom-point-value-${e.id}`);
    await value.fill('-2');
    await expect(page.getByTestId(`custom-point-value-error-${e.id}`)).toBeVisible();
    expect(entry(await pointsModel(page), 'Collar drop').measurement).toEqual({ kind: 'vertical', valueCm: 7.6 });
  });
});
