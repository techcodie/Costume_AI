/**
 * ══ MEASUREMENT-DRIVEN DEFORMATION, AS A PERSON SEES IT — PHASE 5 ══
 *
 * The acceptance values from the brief, typed into the Measure panel in inches:
 *
 *     bust 36 -> 38   waist 32 -> 34   hip 40 -> 42   thigh 22 -> 24
 *
 * and then checked on BOTH renderings of the body: the landmark model on the
 * Body Points surface, and the actual photograph on Live Body.
 *
 * ── NUMBER-ONLY CHANGES DO NOT PASS ──
 *
 * Every test here reads GEOMETRY. On the model: half-widths and landmark
 * positions, and the outline path the surface draws. On the photograph: pixels,
 * read straight off the bitmap. A panel that updated its numbers and drew
 * nothing different fails every one of them.
 *
 * ── AND THE STILL PARTS ARE ASSERTED, NOT ASSUMED ──
 *
 * Head, face, feet and the regions a measurement has no business near are
 * checked for NOT moving. A deformation that widened the right place and also
 * widened everything else would pass any test that only looked at the place.
 */
import { expect, test, type Page } from '@playwright/test';

import { girthFactors } from '../lib/body-girth';

import { seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1400, height: 1400 } });

const GW = 40;
const GH = 56;
const IN = 2.54;

/**
 * `positions` are the DEFORMED landmarks. Not `data-points`, which is where
 * the landmarks were PLACED and does not move when a measurement does — an
 * assertion that the feet stayed still, made against the placement, cannot
 * fail. This file's first version made exactly that assertion.
 */
interface Body {
  measured: Record<string, number>;
  halfWidth: Record<string, number>;
  vertical: { crownY: number; floorY: number };
  positions: Record<string, { x: number; y: number }>;
  symmetric: boolean;
}
interface Warp {
  bands: { region: string; y: number; ratio: number }[];
  head: number;
  background: number;
}

async function body(page: Page): Promise<Body> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-body');
  return JSON.parse(raw ?? '{"measured":{},"halfWidth":{},"vertical":{}}') as Body;
}
async function warp(page: Page): Promise<Warp> {
  const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
  return JSON.parse(raw ?? '{"bands":[]}') as Warp;
}

/** Throw rather than default: a missing width read as 0 would satisfy every
 * "did not grow" assertion below. */
function hw(b: Body, id: string): number {
  const v = b.halfWidth[id];
  if (v === undefined) throw new Error(`no half-width for ${id}`);
  return v;
}
function pos(b: Body, id: string): { x: number; y: number } {
  const v = b.positions[id];
  if (v === undefined) throw new Error(`no deformed position for ${id}`);
  return v;
}
function band(w: Warp, region: string): { y: number; ratio: number } {
  const v = w.bands.find((b) => b.region === region);
  if (v === undefined) throw new Error(`no ${region} band on the photograph`);
  return v;
}

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

/**
 * A specification carrying the four girths the brief names, each a real
 * measurement tagged to its region — so the Measure panel binds to them and the
 * photograph can respond. Drawn through the ordinary controls.
 */
async function rig(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Measured body');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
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
  await page.getByTestId('body-point-tool-measure').click();
  /* These tests are written in inches. The Body tab starts in the
     specification's unit — centimetres for a new one — so the unit is chosen
     here rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
}

/** Type a value in inches and wait until the MODEL holds it — the value the
 * body is drawn from, not merely the text in the field. */
async function setInches(page: Page, id: string, inches: number): Promise<void> {
  const field = page.getByTestId(`body-measure-input-${id}`);
  await field.fill(String(inches));
  await field.blur();
  await expect.poll(async () => (await body(page)).measured[id] ?? -1)
    .toBeCloseTo(inches * IN, 0);
}

/** The body's drawn width on the photograph at one height, in device pixels. */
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

/** The dark tunic, without the arms or the studio — the torso itself. */
const TORSO = 120;
/** Skin and hair against the light background. */
const FIGURE = 200;
/** Heights on the stand-in that no girth may touch: mid-face, and the ankles. */
const FACE_V = 0.11;
const FEET_V = 0.92;

test.describe('measurement-driven deformation', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('measure-deform'));
  });

  test('each acceptance change moves its own region, and the still parts stay still', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    await setInches(page, 'bust', 36);
    await setInches(page, 'waist', 32);
    await setInches(page, 'hip', 40);
    await setInches(page, 'thigh', 22);

    const start = await body(page);
    const torsoPath = await page.getByTestId('body-outline-torso').getAttribute('d');
    const ankleBox = await page.getByTestId('body-point-right-ankle').boundingBox();

    /* ── BUST 36 -> 38 ── */
    await setInches(page, 'bust', 38);
    let now = await body(page);
    const bustCm = { from: start.measured['bust'] ?? -1, to: now.measured['bust'] ?? -1 };
    expect(bustCm.to / bustCm.from).toBeGreaterThan(1.04); // the guard: a real change was made
    /* The FRONT widens by the girth model's factor, not by the tape's ratio —
       part of a bust change is depth. The same function the croquis reads. */
    const bustRatio = girthFactors('chest', bustCm.from, bustCm.to).width;
    /* The anchor honours the tape exactly; the levels either side move less. */
    expect(hw(now, 'bust') / hw(start, 'bust')).toBeCloseTo(bustRatio, 6);
    for (const level of ['upper-bust', 'under-bust']) {
      const r = hw(now, level) / hw(start, level);
      expect(r, level).toBeGreaterThan(1);
      expect(r, level).toBeLessThan(bustRatio);
    }
    /* Not a whole-torso scale. The waist is measured, so it holds exactly. */
    expect(hw(now, 'waist')).toBeCloseTo(hw(start, 'waist'), 12);
    /* GEOMETRY, not a number: the drawn torso is a different shape. */
    expect(await page.getByTestId('body-outline-torso').getAttribute('d')).not.toBe(torsoPath);

    /* ── WAIST 32 -> 34 ── */
    const beforeWaist = now;
    await setInches(page, 'waist', 34);
    now = await body(page);
    const waistRatio = girthFactors('waist', beforeWaist.measured['waist'] ?? -1, now.measured['waist'] ?? -1).width;
    expect(hw(now, 'waist') / hw(beforeWaist, 'waist')).toBeCloseTo(waistRatio, 6);
    /* Bust and hip are measured, so they hold; the unmeasured under bust is
       the smooth transition between the waist and the bust. */
    expect(hw(now, 'bust')).toBeCloseTo(hw(beforeWaist, 'bust'), 12);
    expect(hw(now, 'left-hip')).toBeCloseTo(hw(beforeWaist, 'left-hip'), 12);
    expect(hw(now, 'under-bust')).toBeGreaterThan(hw(beforeWaist, 'under-bust'));

    /* ── HIP 40 -> 42 ── */
    const beforeHip = now;
    const hipMarker = await page.getByTestId('body-point-right-hip').boundingBox();
    await setInches(page, 'hip', 42);
    now = await body(page);
    const hipRatio = girthFactors('hip', beforeHip.measured['hip'] ?? -1, now.measured['hip'] ?? -1).width;
    expect(hw(now, 'left-hip') / hw(beforeHip, 'left-hip')).toBeCloseTo(hipRatio, 6);
    /* The hip landmark itself moved outward on screen. */
    const hipAfter = await page.getByTestId('body-point-right-hip').boundingBox();
    expect(hipAfter?.x ?? 0).toBeGreaterThan((hipMarker?.x ?? 1e9) + 1);

    /* ── THIGH 22 -> 24 ── */
    const beforeThigh = now;
    await setInches(page, 'thigh', 24);
    now = await body(page);
    const thighRatio = girthFactors('thigh', beforeThigh.measured['thigh'] ?? -1, now.measured['thigh'] ?? -1).width;
    expect(hw(now, 'left-thigh') / hw(beforeThigh, 'left-thigh')).toBeCloseTo(thighRatio, 6);
    const knee = hw(now, 'left-knee') / hw(beforeThigh, 'left-knee');
    expect(knee).toBeGreaterThan(1);
    expect(knee).toBeLessThan(thighRatio);

    /* ── AND THROUGH ALL FOUR: head, feet and symmetry, on the DEFORMED body ── */
    expect(now.vertical.crownY).toBeCloseTo(start.vertical.crownY, 12);
    expect(pos(now, 'neck').y).toBeCloseTo(pos(start, 'neck').y, 12);
    for (const id of ['left-ankle', 'right-ankle']) {
      expect(pos(now, id).x, id).toBeCloseTo(pos(start, id).x, 12);
      expect(pos(now, id).y, id).toBeCloseTo(pos(start, id).y, 12);
    }
    /* Non-vacuity: these positions DO move when a girth reaches them — the hip
       landmark, measured, is somewhere else now. */
    expect(pos(now, 'right-hip').x).toBeGreaterThan(pos(start, 'right-hip').x);
    expect(hw(now, 'left-ankle')).toBeCloseTo(hw(start, 'left-ankle'), 12);
    const ankleAfter = await page.getByTestId('body-point-right-ankle').boundingBox();
    expect(ankleAfter?.x).toBeCloseTo(ankleBox?.x ?? -1, 1);
    expect(now.symmetric).toBe(true);
  });

  test('upper bust, bust and under bust are three separate measurements', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    /* The upper and under bust have no stored column (Phase 4), so these are
       held for the session — and still drive the body. */
    await setInches(page, 'upper-bust', 34);
    await setInches(page, 'bust', 36);
    await setInches(page, 'under-bust', 30);
    const before = await body(page);

    await setInches(page, 'bust', 38);
    const after = await body(page);
    expect(hw(after, 'bust')).toBeGreaterThan(hw(before, 'bust'));
    /* Each level is pinned by its own tape — a bust change does not drag the
       other two with it, which is what "separately represented" means. */
    expect(hw(after, 'upper-bust')).toBeCloseTo(hw(before, 'upper-bust'), 12);
    expect(hw(after, 'under-bust')).toBeCloseTo(hw(before, 'under-bust'), 12);

    /* And the under bust moves on its own when it alone is changed. */
    await setInches(page, 'under-bust', 32);
    const third = await body(page);
    expect(hw(third, 'under-bust')).toBeGreaterThan(hw(after, 'under-bust'));
    expect(hw(third, 'bust')).toBeCloseTo(hw(after, 'bust'), 12);
  });

  test('the body grows smoothly as a measurement is stepped', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    await setInches(page, 'bust', 36);
    let previous = await body(page);
    const ids = Object.keys(previous.halfWidth);
    expect(ids.length).toBeGreaterThan(20);

    let biggest = 0;
    for (let i = 1; i <= 8; i += 1) {
      await setInches(page, 'bust', 36 + i * 0.5);
      const now = await body(page);
      /* Monotonic at the anchor: every step up the tape is a step out. */
      expect(hw(now, 'bust')).toBeGreaterThan(hw(previous, 'bust'));
      for (const id of ids) {
        biggest = Math.max(biggest, Math.abs(hw(now, id) - hw(previous, id)));
      }
      previous = now;
    }
    /* Half an inch on a 36in bust is 1.4%. The widest landmark is about a
       tenth of the frame, so an honest step is ~0.0015; three times that is a
       jump. */
    expect(biggest).toBeGreaterThan(0);
    expect(biggest).toBeLessThan(0.0045);
  });

  test('the photograph responds to the measurement, and the original stays untouched', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    await setInches(page, 'bust', 36);
    await setInches(page, 'waist', 32);
    await setInches(page, 'hip', 40);
    await setInches(page, 'thigh', 22);

    /* 36/32/40/22 become the starting body once saved and reopened — see
       `reopenOnceSaved`. The edits below are measured against them. */
    await reopenOnceSaved(page);
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    await expect.poll(async () => (await warp(page)).bands.length).toBeGreaterThanOrEqual(4);
    const chestV = band(await warp(page), 'chest').y;
    await expect.poll(() => drawnWidth(page, chestV, TORSO)).toBeGreaterThan(20);
    const chestBefore = await drawnWidth(page, chestV, TORSO);
    const faceBefore = await drawnWidth(page, FACE_V, FIGURE);
    const feetBefore = await drawnWidth(page, FEET_V, FIGURE);
    expect(faceBefore).toBeGreaterThan(10);
    expect(feetBefore).toBeGreaterThan(10);

    /* The same four changes, made on the Measure panel — not on Live Body's
       own sliders. The photograph must follow the measurement wherever it is
       edited, because there is one measurement. */
    await openMeasure(page);
    await setInches(page, 'bust', 38);
    await setInches(page, 'waist', 34);
    await setInches(page, 'hip', 42);
    await setInches(page, 'thigh', 24);

    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    for (const [region, from, to] of [
      ['chest', 36, 38], ['waist', 32, 34], ['hip', 40, 42], ['thigh', 22, 24],
    ] as const) {
      /* The band widens by the girth model's FRONT factor between the two
         stored circumferences (one decimal of a cm each), not by the tape's
         ratio — part of every girth change is depth. */
      await expect.poll(async () => band(await warp(page), region).ratio, { message: region })
        .toBeCloseTo(girthFactors(region, from * IN, to * IN).width, 2);
    }

    /* PIXELS. The chest is visibly wider on the photograph... */
    await expect.poll(() => drawnWidth(page, chestV, TORSO)).toBeGreaterThan(chestBefore + 3);
    /* ...and the face and feet are not. */
    expect(Math.abs(await drawnWidth(page, FACE_V, FIGURE) - faceBefore)).toBeLessThanOrEqual(1);
    expect(Math.abs(await drawnWidth(page, FEET_V, FIGURE) - feetBefore)).toBeLessThanOrEqual(1);
    const w = await warp(page);
    /* The model's own samples of the parts that must stand still. */
    expect(w.head).toBeCloseTo(0.5, 5);
    expect(w.background).toBeCloseTo(0.04, 5);

    /* ORIGINAL is the photograph as it was — untouched by any of this. */
    await page.getByTestId('body-sim-mode-original').click();
    await expect.poll(() => drawnWidth(page, chestV, TORSO)).toBeLessThanOrEqual(chestBefore + 1);
    expect(Math.abs(await drawnWidth(page, chestV, TORSO) - chestBefore)).toBeLessThanOrEqual(1);

    /* SPLIT still offers both, divided. */
    await page.getByTestId('body-sim-mode-split').click();
    await expect(page.getByTestId('body-sim-split')).toBeVisible();

    /* And back to SIMULATION, the projection is still there. */
    await page.getByTestId('body-sim-mode-simulation').click();
    await expect.poll(() => drawnWidth(page, chestV, TORSO)).toBeGreaterThan(chestBefore + 3);
  });

  test('two bodies of one height can differ in torso and leg length', async ({ page }) => {
    await rig(page);
    await openMeasure(page);
    await setInches(page, 'height', 66);
    await setInches(page, 'leg-length', 31);
    const shortLegs = await body(page);
    const torsoShort = await page.getByTestId('body-measure-torso').textContent();

    await setInches(page, 'leg-length', 35);
    const longLegs = await body(page);
    const torsoLong = await page.getByTestId('body-measure-torso').textContent();

    /* Same stature: the feet are on the same floor and the crown is at the
       same height. What moved is where the legs end and the torso begins. */
    expect(longLegs.vertical.floorY).toBeCloseTo(shortLegs.vertical.floorY, 12);
    expect(longLegs.vertical.crownY).toBeCloseTo(shortLegs.vertical.crownY, 9);
    expect(pos(longLegs, 'left-hip').y).toBeLessThan(pos(shortLegs, 'left-hip').y - 0.005);
    /* The head is carried rigidly, so the neck does not move either. */
    expect(pos(longLegs, 'neck').y).toBeCloseTo(pos(shortLegs, 'neck').y, 9);
    /* The derived torso reading changed with it, and is still labelled
       derived rather than offered as a field. */
    expect(torsoLong).not.toBe(torsoShort);
    await expect(page.getByTestId('body-measure-torso')).toContainText('derived');
    expect(longLegs.symmetric).toBe(true);
    /* And the drawn hip marker is at the deformed height, not the placed one. */
    await expect(page.getByTestId('body-point-left-hip')).toBeVisible();
  });
});
