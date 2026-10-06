/**
 * ══ FRONT AND BACK, AS A PERSON USES THEM — PHASE 8 ══
 *
 * The Front / Back control on the Body Points bar, the Measure panel, the
 * body type field and the Custom points tool. Every assertion reads what the
 * canvas PUBLISHES or DRAWS — the measurements, the body as seen from the
 * current view, the outline path, the back's own geometry, custom points where
 * they are drawn, the grid — never merely that a button was pressed.
 */
import { expect, test, type Page } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { seedOrg, useSession } from './fixtures';
import { bodyTypePreset } from '../lib/body-types';

test.use({ viewport: { width: 1400, height: 1400 } });

const IN = 2.54;

interface Placed { side: string; x: number; y: number }
interface CustomEntry {
  id: string; label: string; view: string; attachment: { on: string; t?: number; v?: number };
  attachedTo: string[]; placed: Placed[];
}
interface PointsModel {
  view: string; centreX: number; points: { id: string; x: number; y: number; name: string }[];
  custom: CustomEntry[]; backPoints: { id: string; x: number; y: number }[];
}
interface BodyModel {
  view: string;
  measured: Record<string, number>;
  halfWidth: Record<string, number>;
  positions: Record<string, { x: number; y: number }>;
  vertical: { crownY: number; floorY: number };
  custom: { id: string; markers: Placed[] }[];
  symmetric: boolean;
  customSymmetric: boolean;
  back: { napeY: number; seatReach: number; points: Record<string, { x: number; y: number }>; head: { ry: number } } | null;
}
interface GridModel {
  widthCm: number; heightCm: number; centreX: number; unit: string;
  horizontal: { valueCm: number; label?: string }[]; vertical: { valueCm: number }[];
}

async function attr<T>(page: Page, name: string, fallback: string): Promise<T> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute(name);
  return JSON.parse(raw ?? fallback) as T;
}
const points = (page: Page) => attr<PointsModel>(page, 'data-points', '{"points":[],"custom":[],"backPoints":[]}');
const body = (page: Page) => attr<BodyModel>(page, 'data-body', '{"measured":{},"halfWidth":{},"positions":{},"custom":[]}');
const grid = (page: Page) => attr<GridModel>(page, 'data-grid', '{"horizontal":[],"vertical":[]}');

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
function entry(m: PointsModel, label: string): CustomEntry {
  const found = m.custom.find((c) => c.label === label);
  if (found === undefined) throw new Error(`no custom point ${label} on the ${m.view}`);
  return found;
}
function drawn(b: BodyModel, id: string, side: string): Placed {
  const found = b.custom.find((c) => c.id === id)?.markers.find((k) => k.side === side);
  if (found === undefined) throw new Error(`no drawn ${side} marker for ${id}`);
  return found;
}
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
function expectAttached(b: BodyModel, e: CustomEntry, c: number, side: string): void {
  const want = onBody(b, e, c);
  const got = drawn(b, e.id, side);
  expect(Math.abs(got.x - want.x), `${e.label} x`).toBeLessThan(1e-9);
  expect(Math.abs(got.y - want.y), `${e.label} y`).toBeLessThan(1e-9);
}
async function topKnotY(page: Page): Promise<number> {
  const d = await page.getByTestId('body-outline-torso').getAttribute('d');
  const m = /^M\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(d ?? '');
  if (m === null) throw new Error('no torso path');
  return Number(m[2]) / 100;
}

async function newSpec(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Front and back');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect.poll(async () => (await points(page)).points.length).toBeGreaterThan(0);
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
}

/** Switch view and wait until the MODEL says it is that view. */
async function view(page: Page, v: 'front' | 'back'): Promise<BodyModel> {
  await page.getByTestId(`body-view-${v}`).click();
  await expect(page.getByTestId(`body-view-${v}`)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await body(page)).view).toBe(v);
  return body(page);
}

async function measureTool(page: Page): Promise<void> {
  await page.getByTestId('body-point-tool-measure').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
}

async function setInches(page: Page, id: string, inches: number): Promise<void> {
  const field = page.getByTestId(`body-measure-input-${id}`);
  await field.fill(String(inches));
  await field.blur();
  await expect.poll(async () => (await body(page)).measured[id] ?? -1).toBeCloseTo(inches * IN, 0);
}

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
  if (x < 0 || x > vp.width || y < 0 || y > vp.height) throw new Error(`${JSON.stringify(at)} is off screen`);
  return { x, y };
}

async function addPoint(page: Page, label: string, symmetry: string, at: { x: number; y: number }): Promise<CustomEntry> {
  await page.getByTestId('body-point-tool-custom').click();
  await page.getByTestId('custom-point-name').fill(label);
  await page.getByTestId('custom-point-symmetry').selectOption(symmetry);
  await page.getByTestId('custom-point-add').click();
  await expect(page.getByTestId('custom-point-placing')).toBeVisible();
  const where = await onScreen(page, at);
  await page.mouse.click(where.x, where.y);
  await expect(page.getByTestId('custom-point-placing')).toHaveCount(0);
  await expect.poll(async () => (await points(page)).custom.some((c) => c.label === label)).toBe(true);
  return entry(await points(page), label);
}

test.describe('front and back — the surface', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-views'));
  });

  test('a waist changed on the front is the waist on the back, and is still 34 back on the front', async ({ page }) => {
    await newSpec(page);
    await measureTool(page);
    await setInches(page, 'waist', 32);
    const f32 = await body(page);
    await setInches(page, 'waist', 34);
    const f34 = await body(page);
    /* The front body changed. */
    /* By the girth model's FRONT factor between the two stored waists, not the tape's ratio. */
    expect(hw(f34, 'waist') / hw(f32, 'waist'))
      .toBeCloseTo(girthFactors('waist', f32.measured['waist'] as number, f34.measured['waist'] as number).width, 6);
    const frontTop = await topKnotY(page);

    const b34 = await view(page, 'back');
    /* The same measurement drives the back: the same number, the same width. */
    expect(b34.measured['waist']).toBeCloseTo(86.4, 5);
    expect(hw(b34, 'waist')).toBe(hw(f34, 'waist'));
    expect(pos(b34, 'waist')).toEqual(pos(f34, 'waist'));
    /* And the back is drawn as a back: its outline starts at the nape. */
    const backTop = await topKnotY(page);
    expect(backTop).toBeLessThan(frontTop - 0.005);
    expect(b34.back?.napeY).toBeCloseTo(backTop, 3);

    const again = await view(page, 'front');
    await expect(page.getByTestId('body-measure-input-waist')).toHaveValue('34.02');
    expect(again.measured['waist']).toBeCloseTo(86.4, 5);
    expect(again.positions).toEqual(f34.positions);
    expect(await topKnotY(page)).toBeCloseTo(frontTop, 6);
  });

  test('custom points belong to their view and follow that view’s body when a measurement changes', async ({ page }) => {
    await newSpec(page);
    const f0 = await body(page);
    const c = (await points(page)).centreX;
    const front = await addPoint(page, 'Pocket opening', 'left',
      { x: c - 0.7 * hw(f0, 'waist'), y: pos(f0, 'waist').y });
    expect(front.view).toBe('front');

    const b0 = await view(page, 'back');
    /* The front point is not drawn on the back, and is not in the back's list. */
    await expect(page.getByTestId(`custom-point-${front.id}-left`)).toHaveCount(0);
    expect((await points(page)).custom).toEqual([]);
    /* Midway between the back waist and the seat, well inside the body — not at
       the hip line, where the leg's top joint is and a point belongs as much to
       the leg as to the torso. */
    const midY = (pos(b0, 'waist').y + pos(b0, 'left-hip').y) / 2;
    const backPt = await addPoint(page, 'Back pocket', 'symmetric',
      { x: c - 0.35 * hw(b0, 'waist'), y: midY });
    expect(backPt.view).toBe('back');
    expect(backPt.attachment.on).toBe('body');
    await expect(page.getByTestId(`custom-point-${front.id}-left`)).toHaveCount(0);

    /* A measurement change, made while looking at the back. */
    await measureTool(page);
    await setInches(page, 'hip', 40);
    const h40 = await body(page);
    await setInches(page, 'hip', 42);
    const h42 = await body(page);
    expect(h42.view).toBe('back');
    expectAttached(h40, backPt, c, 'left');
    expectAttached(h42, backPt, c, 'left');
    expect(drawn(h42, backPt.id, 'left').x).toBeLessThan(drawn(h40, backPt.id, 'left').x - 0.001);
    const l = drawn(h42, backPt.id, 'left');
    const r = drawn(h42, backPt.id, 'right');
    expect(r.x).toBeCloseTo(2 * c - l.x, 9);
    expect(h42.customSymmetric).toBe(true);

    /* On the front: the front point on the front body, the back one absent. */
    const f42 = await view(page, 'front');
    await expect(page.getByTestId(`custom-point-${backPt.id}-left`)).toHaveCount(0);
    expectAttached(f42, front, c, 'left');
    expect(entry(await points(page), 'Pocket opening').placed).toEqual(front.placed);
  });

  test('both views are one body: centre line, symmetry, grid, body type — and the back has its own geometry', async ({ page }) => {
    await newSpec(page);
    await measureTool(page);
    await page.getByTestId('body-type-select').selectOption('curvy');
    const curvy = bodyTypePreset('curvy').measurements;
    await expect.poll(async () => (await body(page)).measured['hip'] ?? -1).toBeCloseTo(curvy.hip, 5);
    const front = await body(page);
    const axisFront = await page.getByTestId('body-point-centre-line').getAttribute('data-centre-x');
    const c = (await points(page)).centreX;
    await addPoint(page, 'Dart apex', 'symmetric', { x: c - 0.05, y: pos(front, 'bust').y + 0.01 });
    const customFront = (await points(page)).custom;
    /* Read AFTER the point exists: its real-world reading is part of the grid. */
    const gFront = await grid(page);

    const back = await view(page, 'back');
    /* The same axis, the same symmetry, the same ruler. */
    expect(await page.getByTestId('body-point-centre-line').getAttribute('data-centre-x')).toBe(axisFront);
    expect(back.symmetric).toBe(true);
    const gBack = await grid(page);
    expect(gBack.widthCm).toBe(gFront.widthCm);
    expect(gBack.heightCm).toBe(gFront.heightCm);
    expect(gBack.unit).toBe(gFront.unit);
    expect(gBack.horizontal).toEqual(gFront.horizontal);
    expect(gBack.vertical).toEqual(gFront.vertical);
    /* The body type is still Curvy, and Curvy's widths are the back's widths. */
    await measureTool(page);
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-body-type', 'curvy');
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-customized', 'false');
    for (const id of ['left-shoulder', 'bust', 'waist', 'left-hip', 'left-thigh']) {
      expect(hw(back, id), id).toBe(hw(front, id));
    }
    expect(back.vertical).toEqual(front.vertical);

    /* The back's own geometry, drawn: head, spine, blades and seat, and the
       front reference hidden rather than flipped. */
    for (const id of ['body-back-head', 'body-back-spine', 'body-back-blade-left', 'body-back-blade-right',
      'body-back-seat-left', 'body-back-seat-right']) {
      await expect(page.getByTestId(id), id).toBeAttached();
    }
    await expect(page.locator('[data-testid="body-point-frame"] img')).toHaveCSS('visibility', 'hidden');
    await expect(page.getByTestId('body-back-note')).toContainText(/no back reference photograph/i);
    const blades = (await points(page)).backPoints;
    const bl = blades.find((b) => b.id === 'left-shoulder-blade');
    const br = blades.find((b) => b.id === 'right-shoulder-blade');
    if (bl === undefined || br === undefined) throw new Error('no blades');
    expect(br.x).toBeCloseTo(2 * c - bl.x, 9);
    /* Back names for the same landmarks, and landmarks are readouts here. */
    const waistPoint = (await points(page)).points.find((p) => p.id === 'waist');
    expect(waistPoint?.name).toBe('Back waist');
    await page.getByTestId('body-point-tool-place').click();
    await expect(page.getByTestId('body-point-waist')).toBeDisabled();
    await expect(page.getByTestId('body-point-handedness')).toContainText('from behind');

    /* And back to the front: nothing was reset on the way. */
    const again = await view(page, 'front');
    await expect(page.getByTestId('body-point-waist')).toBeEnabled();
    expect(again.measured).toEqual(front.measured);
    expect(again.positions).toEqual(front.positions);
    expect((await points(page)).custom).toEqual(customFront);
    expect(await grid(page)).toEqual(gFront);
    await measureTool(page);
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-body-type', 'curvy');
    await expect(page.locator('[data-testid="body-point-frame"] img')).toHaveCSS('visibility', 'visible');
  });

  test('the view control shares the existing bar: switching does not move the body, at laptop sizes', async ({ page }) => {
    for (const size of [{ width: 1440, height: 900 }, { width: 1120, height: 900 }]) {
      await page.setViewportSize(size);
      await newSpec(page);
      /* NO NEW ROW: Front/Back sits in the slot Front/Side takes elsewhere, and
         the Body Points bar stays ONE row — shorter than two of its own buttons.
         (Compared with the button, not with the Photo tab's bar: that one carries
         more controls and wraps at 1120px on its own, before this phase.) */
      const bar = page.locator('.actorws__bar');
      const button = page.getByTestId('body-view-back');
      const oneRow = async (): Promise<void> => {
        const barH = (await bar.boundingBox())?.height ?? -1;
        const buttonH = (await button.boundingBox())?.height ?? -1;
        expect(buttonH, `${String(size.width)}px button`).toBeGreaterThan(10);
        expect(barH, `${String(size.width)}px bar`).toBeLessThan(2 * buttonH);
      };
      await oneRow();

      const frame = page.getByTestId('body-point-frame');
      const frontBox = await frame.boundingBox();
      await view(page, 'back');
      const backBox = await frame.boundingBox();
      await oneRow();
      if (frontBox === null || backBox === null) throw new Error('no frame');
      /* The body did not move or resize when the view changed. */
      expect(backBox, `${String(size.width)}px`).toEqual(frontBox);
      expect(backBox.width).toBeGreaterThan(200);

      /* And selecting a landmark — the first thing every drag does — does not
         repack the bar either. */
      await view(page, 'front');
      const pointBar = page.getByTestId('body-point-bar');
      const before = (await pointBar.boundingBox())?.height ?? -1;
      await page.getByTestId('body-point-waist').click();
      await expect(page.getByTestId('body-point-selected')).toContainText('Waist selected');
      expect((await pointBar.boundingBox())?.height ?? -2, `${String(size.width)}px selection`).toBe(before);
    }
  });
});
