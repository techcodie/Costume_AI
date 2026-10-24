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

import { girthFactors } from '../lib/body-girth';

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
  /*
   * The placement is a WRITE, and the test waits for the write's round trip
   * rather than for the words that follow it. A fifteen-second wait on the
   * hint once took eighty-four seconds to fail on a stalled host, with the
   * PUT still in flight — the words were true ("not yet stored"), and the
   * assertion could not say whether the save path or the machine was the
   * problem. Waiting on the response says which.
   */
  await Promise.all([storedRoundTrip(page), page.mouse.click(where.x, where.y)]);
  await expect(page.getByTestId('custom-point-placing')).toHaveCount(0);
  await expect.poll(async () => (await pointsModel(page)).custom.some((c) => c.label === opts.label)).toBe(true);
  return entry(await pointsModel(page), opts.label);
}

/** The next PUT of a custom point coming back — the server's answer, whatever
 * it is. The test that provokes a refusal reads the status itself. */
function storedRoundTrip(page: Page): Promise<void> {
  return page.waitForResponse((r) => r.url().includes('/custom-points/')
    && r.request().method() === 'PUT', { timeout: 30_000 }).then(() => undefined);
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
       rail came out of the window before the content saw it; below 900px the
       shell stacks and the rail sits above the content, so 620 now leaves the
       frame 620px and it stops changing size at all. 400 puts width back in
       charge. Same reason, same new number, as the Phase 1 resize test.
       Below 640px the stacked nav also drops to icons only (d2c31a3), which
       leaves the content the full width, so 400 still decides. */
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
    expect(hw(b34, 'waist') / hw(b32, 'waist')).toBeCloseTo(girthFactors('waist', 81.3, 86.4).width, 6);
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

    /* SAVED, and the surface says so. This assertion used to be the opposite —
       the note read "not saved yet" and the reload below asserted an EMPTY
       list, which is what the old implementation really did. The reload test
       proper is in the persistence block at the foot of this file. */
    await page.getByTestId('body-point-tool-custom').click();
    await expect(page.getByTestId('custom-point-save'))
      .toContainText('Points stored', { timeout: 15_000 });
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

/**
 * ══ THE POINTS ARE STILL THERE TOMORROW — 0066 ══
 *
 * Everything above this line was true before the points were stored anywhere:
 * they survived a tab switch and a frame change because the workspace outlived
 * the canvas. None of it survived a reload, and the test that used to sit at
 * the foot of the block above asserted exactly that — `custom` came back `[]`.
 *
 * So these tests are the inverse of a green assertion this file already made,
 * which is as direct a demonstration of the old behaviour as the history can
 * give: the same page, the same reload, the opposite expectation.
 *
 * WHAT IS ASSERTED IS THE MODEL, NOT A SCREENSHOT. A marker that merely looks
 * restored is what a wrongly-rehydrated attachment would also produce.
 */

/** Back to the custom-point panel after a reload, with the body drawn. */
async function reopenCustom(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-points').click();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
  await expect.poll(async () => (await pointsModel(page)).points.length).toBeGreaterThan(0);
  await page.getByTestId('body-point-tool-custom').click();
  await expect(page.getByTestId('custom-point-bar')).toBeVisible();
}

const STORED = 'Points stored';

/** The same point, allowing for a coordinate that has been through the
 * database's nine decimal places and back. */
function expectSamePlace(after: CustomEntry, before: CustomEntry): void {
  expect(after.id).toBe(before.id);
  expect(after.label).toBe(before.label);
  expect(after.view).toBe(before.view);
  expect(after.symmetry).toBe(before.symmetry);
  expect(after.section).toBe(before.section);
  expect(after.attachment.on).toBe(before.attachment.on);
  expect(after.attachment.from).toBe(before.attachment.from);
  expect(after.attachment.t ?? 0).toBeCloseTo(before.attachment.t ?? 0, 6);
  expect(after.attachment.v ?? 0).toBeCloseTo(before.attachment.v ?? 0, 6);
  expect(after.attachedTo).toEqual(before.attachedTo);
  expect(after.measurement).toEqual(before.measurement);
}

test.describe('custom body points — still there after the tab is closed', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-custom-save'));
  });

  /**
   * THE REQUIREMENT, STATED LITERALLY: place a point, reload the application,
   * find the same point in the same anatomical place with the same name and
   * the same measurement.
   */
  test('a point placed, named and measured is all three after a reload', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const before = await addPoint(page, {
      label: 'Pocket opening', symmetry: 'left', kind: 'vertical', value: '6',
      at: { x: c - 0.7 * hw(b0, 'waist'), y: pos(b0, 'waist').y },
    });
    expect(before.measurement).toEqual({ kind: 'vertical', valueCm: 15.2 });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'the point did not survive the reload').toHaveLength(1);
    expectSamePlace(entry(after, 'Pocket opening'), before);
    /* And it is DRAWN there, not merely held: a restored point nothing renders
       is the same loss with an extra step. */
    const f = await markerFraction(page, before.id, 'left');
    const p = placedSide(entry(after, 'Pocket opening'), 'left');
    expect(Math.abs(f.x - p.x)).toBeLessThan(PIXEL);
    expect(Math.abs(f.y - p.y)).toBeLessThan(PIXEL);
  });

  /** A symmetric point stores ONE attachment and mirrors the other marker, so
   * a reload that restored two rows would draw a fourth marker on a pair. */
  test('a symmetric point comes back as one point with two markers', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const before = await addPoint(page, {
      label: 'Dart apex', symmetry: 'symmetric', at: { x: c - 0.5 * hw(b0, 'bust'), y: pos(b0, 'bust').y },
    });
    expect(before.placed.map((p) => p.side)).toEqual(['left', 'right']);
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'a mirrored marker came back as a second point').toHaveLength(1);
    const e = entry(after, 'Dart apex');
    expect(e.symmetry).toBe('symmetric');
    expect(e.placed.map((p) => p.side)).toEqual(['left', 'right']);
    expect(after.customSymmetric, 'the pair is no longer a mirror of itself').toBe(true);
    expect(placedSide(e, 'right').x - c).toBeCloseTo(c - placedSide(e, 'left').x, 6);
    await expect(page.getByTestId(`custom-point-row-${e.id}`)).toHaveCount(1);
  });

  /** Every edit the panel offers, made after the first save and checked after
   * the second: the row is replaced, not accumulated. */
  test('a moved, renamed, re-measured point keeps every edit across a reload', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const e = await addPoint(page, {
      label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y },
    });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED);

    await dragMarker(page, e.id, 'left', { x: c - 0.14, y: pos(b0, 'bust').y });
    const label = page.getByTestId(`custom-point-label-${e.id}`);
    await label.fill('Welt opening');
    await label.blur();
    await page.getByTestId(`custom-point-kind-${e.id}`).selectOption('circumference');
    const value = page.getByTestId(`custom-point-value-${e.id}`);
    await value.fill('9');
    /* The last edit's own round trip, then the words. */
    await Promise.all([storedRoundTrip(page), value.blur()]);
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED);
    const before = entry(await pointsModel(page), 'Welt opening');
    expect(before.measurement?.kind).toBe('circumference');

    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom).toHaveLength(1);
    /* The id is minted, never derived from the name, so a rename is a rename
       rather than a delete and an insert. */
    expect(entry(after, 'Welt opening').id).toBe(e.id);
    expectSamePlace(entry(after, 'Welt opening'), before);
  });

  /**
   * DELETING ONE POINT DELETES ONE POINT — and it stays deleted. Absence in
   * the browser is not absence in the database, which is the whole failure
   * this test exists for.
   */
  test('a deleted point stays deleted, and its neighbour stays put', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const a = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    const b = await addPoint(page, { label: 'Dart apex', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.getByTestId(`custom-point-delete-${a.id}`).click();
    await expect(page.getByTestId(`custom-point-row-${a.id}`)).toHaveCount(0);
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'the deleted point came back').toHaveLength(1);
    expectSamePlace(entry(after, 'Dart apex'), b);
    await expect(page.getByTestId(`custom-point-row-${a.id}`)).toHaveCount(0);
  });

  /**
   * A point carries the view it was placed on. Front stays front, back stays
   * back, and neither shows the other's — before OR after a reload, because a
   * stored `view` that was ignored on load would put a back pocket on a chest.
   */
  test('a front point and a back point stay on their own sides across a reload', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    await addPoint(page, { label: 'Front pocket', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });

    await page.getByTestId('body-view-back').click();
    await expect(page.getByTestId('body-view-back')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('body-point-tool-custom').click();
    expect((await pointsModel(page)).custom.map((p) => p.label)).toEqual([]);
    await addPoint(page, { label: 'Yoke seam', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.reload();
    await reopenCustom(page);

    /* Front first: the back point must not be here. */
    expect((await pointsModel(page)).custom.map((p) => p.label)).toEqual(['Front pocket']);
    expect(entry(await pointsModel(page), 'Front pocket').view).toBe('front');

    await page.getByTestId('body-view-back').click();
    await expect(page.getByTestId('body-view-back')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('body-point-tool-custom').click();
    expect((await pointsModel(page)).custom.map((p) => p.label)).toEqual(['Yoke seam']);
    expect(entry(await pointsModel(page), 'Yoke seam').view).toBe('back');
  });

  /**
   * THE LIST IS ONE VIEW'S; THE SAVE BAR IS THE WHOLE SPECIFICATION'S.
   *
   * Deleting the last point on the Front left "Points stored" sitting over an
   * empty list — true of the specification, and it reads as a deletion that
   * did not take. Found by looking at the screen rather than by a failing
   * assertion, which is the only way this kind of thing is found.
   */
  test('the save bar says when the stored points are on another view', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const bar = page.getByTestId('custom-point-save');
    await expect(bar).toContainText('No points on this body yet');

    const front = await addPoint(page, { label: 'Front pocket', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    await expect(bar).toContainText('Points stored with this specification.', { timeout: 15_000 });

    await page.getByTestId('body-view-back').click();
    await page.getByTestId('body-point-tool-custom').click();
    await addPoint(page, { label: 'Yoke seam', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    await expect(bar).toContainText('Points stored with this specification.', { timeout: 15_000 });

    /* Back to the Front and delete its only point: the specification still
       holds one, and the bar has to say which fact it is reporting. */
    await page.getByTestId('body-view-front').click();
    await page.getByTestId('body-point-tool-custom').click();
    await page.getByTestId(`custom-point-delete-${front.id}`).click();
    await expect(bar).toContainText('none on this view', { timeout: 15_000 });
    expect((await pointsModel(page)).custom).toEqual([]);

    /* And it is not the empty-body state, which would be false here. */
    await expect(bar).not.toContainText('No points on this body yet');
  });

  /**
   * TWO EDITS INSIDE ONE DEBOUNCE WINDOW MUST BOTH SURVIVE.
   *
   * `useAutosave.trigger` REPLACES a pending task outright — the earlier save
   * is cancelled, not delayed, and no amount of waiting recovers it. So a save
   * that captured "the point that changed" would write the second edit and
   * silently drop the first. The dirty SET is what makes that impossible: the
   * task writes whatever is waiting at the moment it runs.
   *
   * The two edits are discrete controls with nothing awaited between them, and
   * the elapsed time is MEASURED — if it exceeded the debounce, the two writes
   * were never in one window and this test checked nothing, so it fails saying
   * so rather than passing vacuously.
   */
  test('two points edited in one debounce window both survive a reload', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const a = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    const b = await addPoint(page, { label: 'Dart apex', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    const started = Date.now();
    await page.getByTestId(`custom-point-symmetry-${a.id}`).selectOption('centre');
    await page.getByTestId(`custom-point-delete-${b.id}`).click();
    const elapsed = Date.now() - started;

    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });
    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(
      elapsed,
      `the two edits took ${String(elapsed)}ms — longer than the 700ms debounce, so they `
      + 'were never in one window and this test checked nothing',
    ).toBeLessThan(700);
    expect(after.custom, 'the delete did not survive').toHaveLength(1);
    expect(
      entry(after, 'Pocket opening').symmetry,
      'the earlier of two edits in one debounce window was dropped',
    ).toBe('centre');
  });

  /**
   * Two specifications are two bodies. A character can have several, and a
   * point on one must not appear on another — the row is keyed on the
   * specification, and this is what that key is for.
   */
  test('a point on one specification does not appear on another', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await openCustom(page);
    expect(
      (await pointsModel(page)).custom,
      'a new specification arrived carrying another one\'s points',
    ).toEqual([]);
    await expect(page.getByTestId('custom-point-save')).toContainText('No points on this body yet');
  });

  /**
   * NAVIGATING AWAY AND COMING BACK is the ordinary way a designer leaves this
   * screen — they go and look at the character, then return. It exercises a
   * different path from a reload: the workspace unmounts and the specification
   * is fetched again.
   */
  test('the points are there after walking away to another page and back', async ({ page }) => {
    await openCustom(page);
    const url = page.url();
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const before = await addPoint(page, {
      label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y },
    });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.goto('/characters');
    await expect(page).toHaveURL(/\/characters/);
    await page.goto(url);
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'the points did not survive leaving the page').toHaveLength(1);
    expectSamePlace(entry(after, 'Pocket opening'), before);
  });

  /**
   * A REFUSED SAVE SAYS SO, AND KEEPS THE WORK ON SCREEN.
   *
   * The failure mode this forbids is a surface that reports success it has not
   * been told about: a person who reads "stored" and closes the tab has lost
   * the point. The message also has to say the point is still there, because
   * somebody who believes it is gone will redo it.
   */
  test('a save the server refuses is reported, and the point stays on screen', async ({ page }) => {
    await openCustom(page);
    await page.route('**/api/measurement-specs/*/custom-points/**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"nope"}' }));

    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const e = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });

    const bar = page.getByTestId('custom-point-save');
    await expect(bar).toContainText('did not store', { timeout: 15_000 });
    await expect(bar).not.toContainText(STORED);
    /* Still on screen, and still drawn — the message says so and it has to be
       true. */
    expect((await pointsModel(page)).custom).toHaveLength(1);
    await expect(markerOf(page, e.id, 'left')).toHaveCount(1);
    await expect(page.getByTestId(`custom-point-row-${e.id}`)).toHaveCount(1);
  });

  /**
   * ONE POINT'S FAILURE IS NOT ITS NEIGHBOUR'S.
   *
   * The writes are a queue, and a loop that let the first rejection throw
   * would abandon every point behind it in that queue having already emptied
   * the dirty set — so an unrelated point's edit would be gone on the next
   * reload while the bar reported one failure. Only the refused point's own
   * route is broken here, so the assertion is precisely that: B landed, A did
   * not, and the surface says something did not store.
   */
  test('a point the server refuses does not take its neighbour down with it', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const a = await addPoint(page, { label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y } });
    const b = await addPoint(page, { label: 'Dart apex', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'bust').y } });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.route(`**/custom-points/${a.id}`, (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"nope"}' }));

    await page.getByTestId(`custom-point-symmetry-${a.id}`).selectOption('centre');
    await page.getByTestId(`custom-point-symmetry-${b.id}`).selectOption('centre');
    await expect(page.getByTestId('custom-point-save')).toContainText('did not store', { timeout: 15_000 });

    await page.unroute(`**/custom-points/${a.id}`);
    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'a refused write lost a point entirely').toHaveLength(2);
    expect(
      entry(after, 'Dart apex').symmetry,
      "the refused point's neighbour was dropped from the same queue",
    ).toBe('centre');
    /* And the refused one is unchanged in the database, which is correct —
       the surface said so rather than claiming it landed. */
    expect(entry(after, 'Pocket opening').symmetry).toBe('left');
  });

  /**
   * CURVES AND POINTS ARE DIFFERENT WORK AND SHARE NO STORAGE. 0065 and 0066
   * are separate tables addressed by separate routes, and this asserts a
   * designer can use both on one body without either erasing the other.
   */
  test('bending a curve and placing a point leave each other alone', async ({ page }) => {
    await openCustom(page);
    const c = (await pointsModel(page)).centreX;
    const b0 = await bodyModel(page);
    const before = await addPoint(page, {
      label: 'Pocket opening', symmetry: 'left', at: { x: c - 0.05, y: pos(b0, 'waist').y },
    });
    await expect(page.getByTestId('custom-point-save')).toContainText(STORED, { timeout: 15_000 });

    await page.getByTestId('body-point-tool-curve').click();
    const handle = page.getByTestId('body-curve-bust-side-left');
    const box = await handle.boundingBox();
    if (box === null) throw new Error('no curve handle');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 12, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByTestId('body-curve-save')).toContainText('Shaping stored', { timeout: 15_000 });

    await page.reload();
    await reopenCustom(page);

    const after = await pointsModel(page);
    expect(after.custom, 'bending a curve lost the point').toHaveLength(1);
    expectSamePlace(entry(after, 'Pocket opening'), before);
    /* A point is not a curve handle: the custom tool draws markers and no
       curve handle, and nothing in the list refers to a curve. */
    await expect(page.locator('[data-curve-id]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="custom-point-row-"]')).toHaveCount(1);
  });
});
