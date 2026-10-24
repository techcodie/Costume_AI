/**
 * ══ BODY TYPE PRESETS, AS A PERSON USES THEM — PHASE 7 ══
 *
 * Through the real controls: the Body type field on the Measure panel, the
 * measurement fields beside it, the Custom points tool and Live Body. Every
 * assertion reads what the canvas PUBLISHES — the measurements the body is
 * driven by, the deformed body, custom points where they are drawn, the grid
 * — never merely that a control was clicked.
 */
import { expect, test, type Page } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { seedOrg, useSession } from './fixtures';
import { BODY_TYPES, bodyTypePreset, type BodyTypeId } from '../lib/body-types';

test.use({ viewport: { width: 1400, height: 1400 } });

const IN = 2.54;
const GW = 40;
const GH = 56;

interface Placed { side: string; x: number; y: number }
interface CustomEntry {
  id: string; label: string; attachment: { on: string; t?: number; v?: number };
  attachedTo: string[]; placed: Placed[];
}
interface PointsModel { centreX: number; points: { id: string; x: number; y: number }[]; custom: CustomEntry[] }
interface BodyModel {
  measured: Record<string, number>;
  halfWidth: Record<string, number>;
  reference: Record<string, number>;
  positions: Record<string, { x: number; y: number }>;
  vertical: { crownY: number; floorY: number };
  custom: { id: string; markers: Placed[] }[];
  customSymmetric: boolean;
  symmetric: boolean;
}
interface GridModel {
  widthCm: number; heightCm: number; centreX: number;
  horizontal: { valueCm: number }[]; vertical: { valueCm: number }[];
  real: Record<string, { offsetCm: number; heightCm: number }>;
}
interface Warp { bands: { region: string; ratio: number; y: number }[]; head: number; background: number }

async function attr<T>(page: Page, id: string, name: string, fallback: string): Promise<T> {
  const raw = await page.getByTestId(id).getAttribute(name);
  return JSON.parse(raw ?? fallback) as T;
}
const points = (page: Page) => attr<PointsModel>(page, 'body-point-canvas', 'data-points', '{"points":[],"custom":[]}');
const body = (page: Page) => attr<BodyModel>(page, 'body-point-canvas', 'data-body', '{"measured":{},"halfWidth":{},"positions":{},"custom":[]}');
const grid = (page: Page) => attr<GridModel>(page, 'body-point-canvas', 'data-grid', '{"horizontal":[],"vertical":[],"real":{}}');
const warp = (page: Page) => attr<Warp>(page, 'body-sim-canvas', 'data-warp', '{"bands":[]}');

function hw(b: BodyModel, id: string): number {
  const v = b.halfWidth[id];
  if (v === undefined) throw new Error(`no half-width for ${id}`);
  return v;
}
function ref(b: BodyModel, id: string): number {
  const v = b.reference[id];
  if (v === undefined) throw new Error(`no reference for ${id}`);
  return v;
}
function pos(b: BodyModel, id: string): { x: number; y: number } {
  const v = b.positions[id];
  if (v === undefined) throw new Error(`no position for ${id}`);
  return v;
}
function entry(m: PointsModel, label: string): CustomEntry {
  const found = m.custom.find((c) => c.label === label);
  if (found === undefined) throw new Error(`no custom point ${label}`);
  return found;
}
function drawn(b: BodyModel, id: string, side: string): Placed {
  const found = b.custom.find((c) => c.id === id)?.markers.find((k) => k.side === side);
  if (found === undefined) throw new Error(`no drawn ${side} marker for ${id}`);
  return found;
}
function band(w: Warp, region: string): { ratio: number; y: number } {
  const found = w.bands.find((b) => b.region === region);
  if (found === undefined) throw new Error(`no ${region} band`);
  return found;
}

/** Where the attachment says the point is on THIS body — its stored fraction
 * of the half-width between the two landmarks it hangs from. */
function onBody(b: BodyModel, e: CustomEntry, c: number): { x: number; y: number } {
  const a = e.attachment;
  const [lo, hi] = e.attachedTo;
  if (a.on !== 'body' || a.t === undefined || a.v === undefined || lo === undefined || hi === undefined) {
    throw new Error(`${e.label} is not attached to the torso`);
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

async function newSpec(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Body types');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
}

/**
 * ── THE STARTING BODY IS THE SAVED ONE ──
 *
 * The photograph's before-picture is what the specification held when the page
 * opened (MeasurementSpecEditor). A body typed on the Body tab in the same
 * session is an EDIT to that — which is exactly what a person changing 92 to
 * 110 means. So a test that wants its typed body to be the starting point
 * saves it and reopens the page, and asks the server rather than waiting.
 */
async function reopenOnceSaved(page: Page): Promise<void> {
  const want = Object.values((await body(page)).measured);
  const specId = new URL(page.url()).pathname.split('/').pop() ?? '';
  await expect.poll(async () => {
    const res = await page.request.get(`/api/measurement-specs/${specId}`);
    const spec = (await res.json()) as { poms: { baseValueCm: number }[] };
    return want.every((cm) => spec.poms.some((p) => Math.abs(p.baseValueCm - cm) < 0.06));
  }).toBe(true);
  await page.reload();
  await expect(page.getByTestId('actor-mode-body')).toBeVisible();
}

async function openMeasure(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-points').click();
  await expect.poll(async () => (await points(page)).points.length).toBeGreaterThan(0);
  await page.getByTestId('body-point-tool-measure').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
}

/** Choose a body type and wait until the MODEL holds every one of its
 * measurements — the numbers the body is drawn from, not the select's value. */
async function chooseType(page: Page, id: BodyTypeId): Promise<BodyModel> {
  await page.getByTestId('body-type-select').selectOption(id);
  const preset = bodyTypePreset(id);
  await expect.poll(async () => {
    const b = await body(page);
    return Object.entries(preset.measurements)
      .every(([k, v]) => Math.abs((b.measured[k] ?? -1) - v) < 0.05);
  }, { message: `measurements of ${id}` }).toBe(true);
  return body(page);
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

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

/** A specification with its four girths as real, stored measurements — so a
 * preset has saved values to replace and Live Body something to read. */
async function rig(page: Page): Promise<void> {
  await newSpec(page);
  const rows: [number, string, string][] = [
    [12, 'AB', 'chest'], [16, 'CD', 'waist'], [20, 'EF', 'hip'], [24, 'GH', 'thigh'],
  ];
  for (const [row, key, region] of rows) {
    await page.getByTestId('arm-measure').click();
    await gridClick(page, 2, row);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 12, row),
    ]);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId(`region-${key}`).selectOption(region),
    ]);
  }
}

/** The drawn body width on the photograph at one height, in device pixels. */
async function drawnWidth(page: Page, v: number, maxLum: number): Promise<number> {
  return page.evaluate(({ atV, limit }) => {
    const canvas = document.querySelector('[data-testid="body-sim-canvas"]');
    if (!(canvas instanceof HTMLCanvasElement)) return -1;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return -1;
    const y = Math.round(atV * canvas.height);
    const data = ctx.getImageData(0, y, canvas.width, 1).data;
    let min = -1;
    let max = -1;
    for (let x = 0; x < canvas.width; x += 1) {
      const i = x * 4;
      const lum = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
      if (lum < limit) { if (min < 0) min = x; max = x; }
    }
    return min < 0 ? 0 : max - min;
  }, { atV: v, limit: maxLum });
}

test.describe('body type presets — the surface', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-types'));
  });

  test('each of the five body types sets its measurements, and the engine draws a different body for each', async ({ page }) => {
    await newSpec(page);
    await openMeasure(page);
    await expect(page.getByTestId('body-type-select').locator('option:not([disabled])'))
      .toHaveText(['Slim', 'Regular', 'Curvy', 'Athletic', 'Plus Size']);
    await page.getByTestId('body-grid-unit-cm').click();

    /* A body is its whole set of half-widths — not one of them. Regular and
       Athletic share a 74cm waist, so the waist alone cannot tell them apart. */
    const bodies = new Set<string>();
    for (const t of BODY_TYPES) {
      const b = await chooseType(page, t.id);
      await expect(page.getByTestId('body-type')).toHaveAttribute('data-body-type', t.id);
      await expect(page.getByTestId('body-type')).toHaveAttribute('data-customized', 'false');
      await expect(page.getByTestId('body-type-status')).toContainText(t.displayName);
      await expect(page.getByTestId('body-type-status')).not.toContainText('Customized');
      /* The fields show the preset's numbers — the same fields a person edits. */
      await expect(page.getByTestId('body-measure-input-waist')).toHaveValue(String(t.measurements.waist));
      await expect(page.getByTestId('body-measure-input-height')).toHaveValue(String(t.measurements.height));
      /* And the BODY: each measured level is exactly its measurement against
         the standard, through the existing engine. */
      for (const [level, id, key, standard] of [['bust', 'bust', 'chest', 91.5], ['waist', 'waist', 'waist', 74], ['under-bust', 'under-bust', 'under-bust', 76]] as const) {
        /* The girth model's FRONT factor against the standard, not the tape's ratio. */
        expect(hw(b, level) / ref(b, level), `${t.id} ${level}`).toBeCloseTo(girthFactors(key, standard, t.measurements[id]).width, 6);
      }
      expect(b.symmetric, t.id).toBe(true);
      bodies.add(JSON.stringify(b.halfWidth));
    }
    /* Five presets, five bodies. */
    expect(bodies.size).toBe(5);
  });

  test('Regular, then Curvy, then a manual waist — the body changes each time and custom points stay attached', async ({ page }) => {
    await newSpec(page);
    await openMeasure(page);
    const regular = await chooseType(page, 'regular');
    const c = (await points(page)).centreX;

    const pocket = await addPoint(page, 'Pocket opening', 'left',
      { x: c - 0.7 * hw(regular, 'waist'), y: pos(regular, 'waist').y });
    const dart = await addPoint(page, 'Dart apex', 'symmetric', { x: c - 0.05, y: pos(regular, 'bust').y + 0.01 });
    /* Read AFTER the points exist — the Regular body with its custom points on it. */
    const regularWithPoints = await body(page);
    expectAttached(regularWithPoints, pocket, c, 'left');

    await page.getByTestId('body-point-tool-measure').click();
    const curvy = await chooseType(page, 'curvy');
    /* The body changed, where Curvy says it should. */
    expect(hw(curvy, 'waist')).toBeLessThan(hw(regular, 'waist') - 0.001);
    expect(hw(curvy, 'left-hip')).toBeGreaterThan(hw(regular, 'left-hip') + 0.001);
    expect(hw(curvy, 'bust')).toBeGreaterThan(hw(regular, 'bust') + 0.001);
    expectAttached(curvy, pocket, c, 'left');
    /* Not frozen: the pocket went in with Curvy's narrower waist. */
    expect(drawn(curvy, pocket.id, 'left').x).toBeGreaterThan(drawn(regularWithPoints, pocket.id, 'left').x + 0.001);

    /* A manual edit after the preset: the waist from Curvy's 71cm to 30in. */
    await setInches(page, 'waist', 30);
    const edited = await body(page);
    expect(edited.measured['waist']).toBeCloseTo(76.2, 5);
    expect(hw(edited, 'waist')).toBeGreaterThan(hw(curvy, 'waist') + 0.001);
    expectAttached(edited, pocket, c, 'left');
    /* Only the waist changed; the preset is now customized, not re-applied. */
    expect(edited.measured['bust']).toBeCloseTo(99, 5);
    await expect(page.getByTestId('body-type-status')).toContainText('Curvy · Customized');
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-changed', 'waist');

    /* And on to Athletic: still attached, still mirrored. */
    const athletic = await chooseType(page, 'athletic');
    expectAttached(athletic, pocket, c, 'left');
    expect(athletic.customSymmetric).toBe(true);
    const l = drawn(athletic, dart.id, 'left');
    const r = drawn(athletic, dart.id, 'right');
    expect(r.x).toBeCloseTo(2 * c - l.x, 9);
    expect(r.y).toBeCloseTo(l.y, 9);
    /* Placement never moved: a body type changes the body, not where on it a
       point was put. */
    expect(entry(await points(page), 'Pocket opening').placed).toEqual(pocket.placed);
  });

  test('a manual edit is kept, and reset restores the preset without touching anything else', async ({ page }) => {
    await newSpec(page);
    await openMeasure(page);
    await chooseType(page, 'curvy');
    await setInches(page, 'waist', 30);
    await setInches(page, 'bust', 40);
    await expect(page.getByTestId('body-type-status')).toContainText('Customized (2 changed)');

    /* Unrelated state, set on purpose: a landmark nudged, a custom point, a
       different frame. */
    await page.getByTestId('body-point-tool-place').click();
    await page.getByTestId('body-point-left-elbow').focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const b0 = await body(page);
    const c = (await points(page)).centreX;
    await addPoint(page, 'Pocket opening', 'left', { x: c - 0.05, y: pos(b0, 'waist').y });
    await page.getByTestId('body-grid-width').fill('44');

    /* Nothing re-applied the preset while all that happened. */
    await page.getByTestId('body-point-tool-measure').click();
    expect((await body(page)).measured['waist']).toBeCloseTo(76.2, 5);
    expect((await body(page)).measured['bust']).toBeCloseTo(101.6, 5);

    const before = await points(page);
    const gridBefore = await grid(page);
    await page.getByTestId('body-type-reset').click();
    await expect.poll(async () => (await body(page)).measured['waist'] ?? -1).toBeCloseTo(71, 5);
    const after = await body(page);
    for (const [k, v] of Object.entries(bodyTypePreset('curvy').measurements)) {
      expect(after.measured[k], k).toBeCloseTo(v, 5);
    }
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-customized', 'false');
    await expect(page.getByTestId('body-type-reset')).toBeDisabled();
    /* Everything else exactly as it was. */
    const pointsAfter = await points(page);
    expect(pointsAfter.points).toEqual(before.points);
    expect(pointsAfter.custom).toEqual(before.custom);
    expect((await grid(page)).widthCm).toBe(gridBefore.widthCm);
  });

  test('on a preset body the three bust levels stay separate, and bust 36 -> 38 behaves as before', async ({ page }) => {
    await newSpec(page);
    await openMeasure(page);
    await chooseType(page, 'curvy');
    await setInches(page, 'bust', 36);
    const b36 = await body(page);
    await setInches(page, 'bust', 38);
    const b38 = await body(page);

    expect(b38.measured['upper-bust']).toBe(88);
    expect(b38.measured['under-bust']).toBe(76);
    expect(hw(b38, 'bust') / hw(b36, 'bust')).toBeCloseTo(girthFactors('chest', b36.measured['bust'] ?? -1, b38.measured['bust'] ?? -1).width, 6);
    expect(hw(b38, 'bust')).toBeGreaterThan(hw(b36, 'bust') + 0.001);
    expect(hw(b38, 'upper-bust')).toBe(hw(b36, 'upper-bust'));
    expect(hw(b38, 'under-bust')).toBe(hw(b36, 'under-bust'));
    expect(hw(b38, 'left-hip')).toBe(hw(b36, 'left-hip'));
  });

  test('after a body type change the grid still measures the resulting model, head and feet included', async ({ page }) => {
    await newSpec(page);
    await openMeasure(page);
    const regular = await chooseType(page, 'regular');
    const g0 = await grid(page);
    const athletic = await chooseType(page, 'athletic');
    const g1 = await grid(page);

    /* The ruler is the frame's, not the body's: same lines, same axis. */
    expect(g1.horizontal.map((l) => l.valueCm)).toEqual(g0.horizontal.map((l) => l.valueCm));
    expect(g1.vertical.map((l) => l.valueCm)).toEqual(g0.vertical.map((l) => l.valueCm));
    expect(g1.centreX).toBe(g0.centreX);
    /* And every real reading is the RESULTING body, read off that ruler. */
    for (const id of ['left-shoulder', 'right-hip', 'left-ankle', 'waist']) {
      const p = pos(athletic, id);
      const real = g1.real[id];
      if (real === undefined) throw new Error(`no reading for ${id}`);
      expect(real.offsetCm, id).toBeCloseTo((p.x - g1.centreX) * g1.widthCm, 6);
      expect(real.heightCm, id).toBeCloseTo((1 - p.y) * g1.heightCm, 6);
    }
    const shoulder = g1.real['right-shoulder'];
    const shoulder0 = g0.real['right-shoulder'];
    if (shoulder === undefined || shoulder0 === undefined) throw new Error('no shoulder reading');
    expect(shoulder.offsetCm).toBeGreaterThan(shoulder0.offsetCm);
    /* Feet on the same floor; the head the same size. */
    expect(athletic.vertical.floorY).toBeCloseTo(regular.vertical.floorY, 12);
    expect(pos(athletic, 'neck').y - athletic.vertical.crownY)
      .toBeCloseTo(pos(regular, 'neck').y - regular.vertical.crownY, 9);
    expect(athletic.symmetric).toBe(true);
  });

  test('Live Body follows a body type through the specification’s own measurements', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    await setInches(page, 'bust', 36);
    await setInches(page, 'waist', 32);
    await setInches(page, 'hip', 40);
    await setInches(page, 'thigh', 22);
    const saved = (await body(page)).measured;

    /* Saved and reopened, so this is the body Live Body compares against. */
    await reopenOnceSaved(page);
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    await expect.poll(async () => (await warp(page)).bands.length).toBeGreaterThanOrEqual(4);
    const faceBefore = await drawnWidth(page, 0.11, 200);
    const feetBefore = await drawnWidth(page, 0.92, 200);
    expect(faceBefore).toBeGreaterThan(10);

    /* Replacing SAVED values is asked about — and Cancel changes nothing. */
    await openMeasure(page);
    await page.getByTestId('body-type-select').selectOption('slim');
    await expect(page.getByTestId('body-type-confirm')).toContainText('replaces 4 measurements saved on this specification');
    await page.getByTestId('body-type-cancel').click();
    await expect(page.getByTestId('body-type-confirm')).toHaveCount(0);
    expect((await body(page)).measured['bust']).toBe(saved['bust']);

    await page.getByTestId('body-type-select').selectOption('curvy');
    await expect(page.getByTestId('body-type-confirm')).toContainText('Bust');
    await page.getByTestId('body-type-apply').click();
    await expect.poll(async () => (await body(page)).measured['bust'] ?? -1).toBeCloseTo(99, 5);

    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    for (const [region, id, to] of [['chest', 'bust', 99], ['waist', 'waist', 71], ['hip', 'hip', 106], ['thigh', 'thigh', 61]] as const) {
      const from = saved[id];
      if (from === undefined) throw new Error(`no saved ${id}`);
      await expect.poll(async () => band(await warp(page), region).ratio, { message: region }).toBeCloseTo(girthFactors(region, from, to).width, 2);
    }
    expect(Math.abs(await drawnWidth(page, 0.11, 200) - faceBefore)).toBeLessThanOrEqual(1);
    expect(Math.abs(await drawnWidth(page, 0.92, 200) - feetBefore)).toBeLessThanOrEqual(1);
    const w = await warp(page);
    expect(w.head).toBeCloseTo(0.5, 5);
    expect(w.background).toBeCloseTo(0.04, 5);
  });
});
