/**
 * ══ A REFERENCE PERSON, AS A PERSON USES IT — PHASE 9 ══
 *
 * Through the real controls on the Reference tab: choosing a picture, moving
 * the marks, giving the height, applying estimates, then editing them by hand —
 * and through the tabs a reference must NOT reach: the digital body before an
 * apply, Live Body, the back view, custom points and the face.
 *
 * Every assertion reads what a surface PUBLISHES — the reference's marks, the
 * proposals, the body the measurements drew, or the server's own copy of a
 * saved value — never merely that a control was clicked.
 *
 * ── THE PICTURE IS A BLOCK FIGURE AUTHORED HERE ──
 *
 * Five rectangles on a plain ground: shapes, not a photograph of anybody. No
 * part of this product analyses it, and nothing here claims or tests that it
 * does. Its one relevant property is its size, 300 × 600, whose aspect every
 * width proportion depends on.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { BODY_POINT_IDS } from '../lib/body-points';
import { measurementDef, readMeasurement, type BodyMeasurementId } from '../lib/body-measurements';
import { DEFAULT_REFERENCE_MARKS } from '../lib/body-reference';
import { pomBodyCm } from '../lib/fit';
import type { MeasurementSpecificationDetail } from '../lib/api';

test.use({ viewport: { width: 1400, height: 1400 } });

const REFERENCE_SVG = Buffer.from([
  '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="600" viewBox="0 0 300 600">',
  '<rect width="300" height="600" fill="#efe9e1"/>',
  '<rect x="125" y="30" width="50" height="62" rx="22" fill="#9a8f86"/>',
  '<rect x="92" y="100" width="116" height="210" rx="10" fill="#9a8f86"/>',
  '<rect x="104" y="310" width="42" height="260" fill="#9a8f86"/>',
  '<rect x="154" y="310" width="42" height="260" fill="#9a8f86"/>',
  '</svg>',
].join(''));
const ASPECT = 300 / 600;
const GW = 40;
const GH = 56;

interface Marks {
  centreX: number; crownY: number; floorY: number; stature: number;
  placed: string[]; symmetric: boolean;
  points: { id: string; x: number; y: number; placed: boolean }[];
}
type ProposalRow =
  | { id: string; state: 'estimate'; ratio: number; valueCm: number }
  | { id: string; state: 'refused'; ratio: number; rawCm: number; why: string }
  | { id: string; state: 'unavailable'; why: string; missing: string[] };
interface Placed { side: string; x: number; y: number }
interface CustomEntry {
  id: string; label: string; attachment: { on: string; t?: number; v?: number };
  attachedTo: string[]; placed: Placed[];
}
interface PointsModel { centreX: number; custom: CustomEntry[] }
interface BodyModel {
  view: string;
  measured: Record<string, number>;
  halfWidth: Record<string, number>;
  positions: Record<string, { x: number; y: number }>;
  drivers: { id: string; ratio: number }[];
  vertical: { legCm: number };
  custom: { id: string; markers: Placed[] }[];
  symmetric: boolean;
}

/** Wait for the attribute to be there, THEN read it — a one-shot read is
 * never the first touch of content that renders when a fetch resolves. */
async function json<T>(page: Page, id: string, name: string): Promise<T> {
  const loc = page.getByTestId(id);
  await expect(loc).toHaveAttribute(name, /\S/);
  return JSON.parse((await loc.getAttribute(name)) ?? 'null') as T;
}
const marks = (page: Page) => json<Marks>(page, 'reference-canvas', 'data-marks');
const proposals = (page: Page) => json<ProposalRow[]>(page, 'reference-panel', 'data-proposals');
const body = (page: Page) => json<BodyModel>(page, 'body-point-canvas', 'data-body');
const pointsModel = (page: Page) => json<PointsModel>(page, 'body-point-canvas', 'data-points');

function proposal(rows: readonly ProposalRow[], id: string): ProposalRow {
  const found = rows.find((r) => r.id === id);
  if (found === undefined) throw new Error(`no ${id} proposal`);
  return found;
}
function mark(m: Marks, id: string): { x: number; y: number; placed: boolean } {
  const found = m.points.find((p) => p.id === id);
  if (found === undefined) throw new Error(`no mark ${id}`);
  return found;
}

async function newSpec(page: Page): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Reference person');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  const id = /specs\/([0-9a-f-]+)$/.exec(page.url())?.[1];
  if (id === undefined) throw new Error('no specification id in the URL');
  return id;
}

async function openReference(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-reference').click();
  await expect(page.getByTestId('reference-bar')).toBeVisible();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
}

async function loadReference(page: Page): Promise<void> {
  await page.getByTestId('reference-input').setInputFiles({
    name: 'block-figure.svg', mimeType: 'image/svg+xml', buffer: REFERENCE_SVG,
  });
  await expect(page.getByTestId('reference-image')).toBeVisible();
  await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', String(ASPECT));
}

async function press(loc: Locator, key: string, times: number): Promise<void> {
  await loc.focus();
  for (let i = 0; i < times; i += 1) await loc.press(key);
}

/** Move the marks every proportion reads: crown, floor, shoulders, wrists,
 * hips. By keyboard, so each lands a known distance from where it started. */
async function placeMarks(page: Page): Promise<Marks> {
  await press(page.getByTestId('reference-level-crown'), 'ArrowUp', 2);
  await press(page.getByTestId('reference-level-floor'), 'ArrowDown', 2);
  await press(page.getByTestId('reference-point-left-shoulder'), 'ArrowLeft', 3);
  await press(page.getByTestId('reference-point-left-wrist'), 'ArrowDown', 1);
  await press(page.getByTestId('reference-point-left-hip'), 'ArrowDown', 1);
  await expect.poll(async () => [...(await marks(page)).placed].sort()).toEqual([
    'crown', 'floor', 'left-hip', 'left-shoulder', 'left-wrist',
    'right-hip', 'right-shoulder', 'right-wrist',
  ]);
  return marks(page);
}

async function setHeight(page: Page, cm: string): Promise<void> {
  await page.getByTestId('reference-unit-cm').click();
  const field = page.getByTestId('body-measure-input-height');
  await field.fill(cm);
  await field.blur();
  await expect.poll(async () => (await body(page)).measured['height'] ?? -1).toBeCloseTo(Number(cm), 1);
}

/** What the marks say each estimate should be — the arithmetic done here,
 * from the published marks, rather than read back out of the proposal. */
function expected(m: Marks, heightCm: number): Record<'shoulder-width' | 'arm' | 'leg-length', number> {
  const s = m.floorY - m.crownY;
  const ls = mark(m, 'left-shoulder');
  const rs = mark(m, 'right-shoulder');
  const lw = mark(m, 'left-wrist');
  const lh = mark(m, 'left-hip');
  const at = (id: BodyMeasurementId, ratio: number): number => {
    const read = readMeasurement(String(ratio * heightCm), 'cm', measurementDef(id));
    if (read.value === null) throw new Error(`${id} would be refused`);
    return read.value;
  };
  return {
    'shoulder-width': at('shoulder-width', ((rs.x - ls.x) * ASPECT) / s),
    arm: at('arm', Math.hypot((lw.x - ls.x) * ASPECT, lw.y - ls.y) / s),
    'leg-length': at('leg-length', (m.floorY - lh.y) / s),
  };
}

/** A claim that the picture was looked at by something other than the person.
 * Its gaps refuse to cross a negation or a full stop, so the page's own
 * careful sentence — that nothing analyses the image — cannot trip it. */
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const ANALYSIS_CLAIM = new RegExp(
  String.raw`\b(?:AI|automatic(?:ally)?|detector|model)\b${gap(60)}\b(?:analy[sz]\w*|detect\w*|recogni[sz]\w*|identif\w*|found)\b`
  + String.raw`|\b(?:analy[sz]ed|detected|recogni[sz]ed|identified)\b${gap(40)}\b(?:automatically|by (?:an? )?(?:AI|model))\b`,
  'i',
);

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
  return { x: box.x + at.x * box.width, y: box.y + at.y * box.height };
}

function onBody(b: BodyModel, e: CustomEntry, c: number): { x: number; y: number } {
  const a = e.attachment;
  const [lo, hi] = e.attachedTo;
  if (a.on !== 'body' || a.t === undefined || a.v === undefined || lo === undefined || hi === undefined) {
    throw new Error(`${e.label} is not attached to the torso: ${JSON.stringify(a)}`);
  }
  const t = a.t;
  const lerp = (p: number, q: number): number => p + (q - p) * t;
  const hwLo = b.halfWidth[lo];
  const hwHi = b.halfWidth[hi];
  const pLo = b.positions[lo];
  const pHi = b.positions[hi];
  if (hwLo === undefined || hwHi === undefined || pLo === undefined || pHi === undefined) {
    throw new Error(`no geometry for ${lo}/${hi}`);
  }
  return { x: c + a.v * lerp(hwLo, hwHi), y: lerp(pLo.y, pHi.y) };
}

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

test.describe('a reference person — the surface', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-reference'));
  });

  test('a chosen reference is shown BESIDE the digital body, labelled, and never becomes the body’s picture', async ({ page }) => {
    await newSpec(page);
    await openReference(page);
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    const before = await body(page);

    await loadReference(page);
    await expect(page.getByTestId('reference-image')).toHaveAttribute('src', /^blob:/);
    await expect(page.getByTestId('reference-image')).toHaveAttribute('alt', /not the body model/);
    /* The body is still drawn over the stand-in, from the measurements — the
       neutral mannequin since Update 5, Prompt 14d. */
    await expect(page.getByTestId('body-point-frame').locator('img'))
      .toHaveAttribute('src', '/actor-references/stand-in-mannequin.svg');
    /* Loading a picture changed nothing about the body. */
    expect(await body(page)).toEqual(before);

    await expect(page.getByTestId('reference-honesty')).toContainText('Nothing on this page analyses the image');
    await page.getByTestId('reference-source').selectOption('ai-image');
    await expect(page.getByTestId('reference-caption')).toContainText('AI-generated');
    await expect(page.getByTestId('reference-caption')).toContainText('your label');
    for (const id of ['reference-bar', 'reference-workspace', 'reference-panel']) {
      const text = await page.getByTestId(id).innerText();
      expect(text, id).not.toMatch(ANALYSIS_CLAIM);
    }

    /* Live Body is untouched: still the stand-in, still saying so. */
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-sim-standin')).toBeVisible();
    /* And the reference outlives the tab switch, as the landmarks do. */
    await page.getByTestId('actor-mode-reference').click();
    await expect(page.getByTestId('reference-image')).toBeVisible();
  });

  test('the marks are the Phase 1 landmarks, symmetric — and moving them does not move the digital body', async ({ page }) => {
    await newSpec(page);
    await openReference(page);
    await loadReference(page);
    const start = await marks(page);
    expect(start.points.map((p) => p.id)).toEqual([...BODY_POINT_IDS]);
    expect(start.symmetric).toBe(true);
    expect(start.placed).toEqual([]);
    await expect(page.getByTestId('reference-point-waist')).toHaveAttribute('aria-label', /not placed yet/);
    const drawn = await body(page);

    await press(page.getByTestId('reference-point-left-shoulder'), 'ArrowLeft', 4);
    await expect.poll(async () => mark(await marks(page), 'left-shoulder').x)
      .toBeCloseTo(mark(start, 'left-shoulder').x - 0.02, 6);
    const moved = await marks(page);
    expect(mark(moved, 'right-shoulder').x).toBeCloseTo(mark(start, 'right-shoulder').x + 0.02, 6);
    expect(moved.symmetric).toBe(true);
    expect(moved.placed).toEqual(['left-shoulder', 'right-shoulder']);
    await expect(page.getByTestId('reference-point-left-shoulder')).not.toHaveAttribute('aria-label', /not placed yet/);

    /* A real pointer drag on the crown, not only the keyboard. */
    const frame = await page.getByTestId('reference-frame').boundingBox();
    const handle = await page.getByTestId('reference-level-crown').boundingBox();
    if (frame === null || handle === null) throw new Error('no frame or crown handle');
    const hx = handle.x + handle.width / 2;
    const hy = handle.y + handle.height / 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx, hy + frame.height * 0.03, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => (await marks(page)).crownY).toBeGreaterThan(start.crownY + 0.02);

    /* The body the measurements draw has not moved at all. */
    expect(await body(page)).toEqual(drawn);
  });

  test('no marks or no height, no estimate — with both, estimates follow the marks, and girths are refused', async ({ page }) => {
    await newSpec(page);
    await openReference(page);
    await loadReference(page);
    let rows = await proposals(page);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.state === 'unavailable' && r.why === 'marks')).toBe(true);
    await expect(page.getByTestId('reference-estimate-leg-length')).toContainText('Move');

    const m = await placeMarks(page);
    await expect.poll(async () => (await proposals(page)).map((r) => r.state === 'unavailable' ? r.why : r.state))
      .toEqual(['height', 'height', 'height']);
    await expect(page.getByTestId('reference-estimate-arm')).toContainText('height');

    await setHeight(page, '170');
    await expect.poll(async () => (await proposals(page)).every((r) => r.state === 'estimate')).toBe(true);
    rows = await proposals(page);
    const want = expected(m, 170);
    for (const id of ['shoulder-width', 'arm', 'leg-length'] as const) {
      const row = proposal(rows, id);
      expect(row.state, id).toBe('estimate');
      if (row.state === 'estimate') expect(row.valueCm, id).toBe(want[id]);
      /* Marked an estimate wherever the number is: on screen and in the
         checkbox's accessible name. */
      await expect(page.getByTestId(`reference-estimate-${id}`)).toContainText('estimate');
      await expect(page.getByTestId(`reference-use-${id}`)).toHaveAttribute('aria-label', /estimate/);
    }
    /* Three rows, and no row for a girth or the height. */
    await expect(page.locator('[data-testid^="reference-proposal-"]')).toHaveCount(3);
    for (const name of ['Upper bust', 'Bust', 'Under bust', 'Waist', 'Hip', 'Thigh']) {
      await expect(page.getByTestId('reference-girths')).toContainText(name);
    }
    for (const id of ['reference-bar', 'reference-workspace', 'reference-panel']) {
      expect(await page.getByTestId(id).innerText(), id).not.toMatch(ANALYSIS_CLAIM);
    }
  });

  test('applying writes the measurements the Measure panel holds; the engine draws them; a manual edit still wins; the body type says Customized', async ({ page }) => {
    await newSpec(page);
    /* Start from Regular, so there is a body type to be customised. */
    await page.getByTestId('actor-mode-points').click();
    await page.getByTestId('body-point-tool-measure').click();
    await page.getByTestId('body-grid-unit-cm').click();
    await page.getByTestId('body-type-select').selectOption('regular');
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-customized', 'false');

    await openReference(page);
    await loadReference(page);
    const m = await placeMarks(page);
    /* Regular's height is this body's height — 168 — and the scale. */
    await expect.poll(async () => (await proposals(page)).every((r) => r.state === 'estimate')).toBe(true);
    const want = expected(m, 168);
    await page.getByTestId('reference-apply').click();
    await expect(page.getByTestId('reference-applied')).toBeVisible();

    await expect.poll(async () => {
      const b = await body(page);
      return [b.measured['shoulder-width'], b.measured['arm'], b.measured['leg-length']];
    }).toEqual([want['shoulder-width'], want.arm, want['leg-length']]);
    const b = await body(page);
    /* Through the ENGINE: the shoulder is its measurement against the
       standard, the leg is the leg the vertical map used. */
    expect(b.drivers.find((d) => d.id === 'shoulder-width')?.ratio)
      .toBeCloseTo(want['shoulder-width'] / measurementDef('shoulder-width').standardCm, 6);
    expect(b.vertical.legCm).toBeCloseTo(want['leg-length'], 6);
    expect(b.symmetric).toBe(true);

    /* Measure panel: the same numbers, and Regular now Customized by exactly
       what the reference changed. */
    await page.getByTestId('actor-mode-points').click();
    await page.getByTestId('body-point-tool-measure').click();
    await expect(page.getByTestId('body-measure-input-shoulder-width')).toHaveValue(String(want['shoulder-width']));
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-customized', 'true');
    await expect(page.getByTestId('body-type-status')).toContainText('Customized');

    /* A manual edit afterwards is what the body follows — typed in full, more
       than one character. */
    const field = page.getByTestId('body-measure-input-shoulder-width');
    await field.fill('41.5');
    await field.blur();
    await expect.poll(async () => (await body(page)).measured['shoulder-width'] ?? -1).toBe(41.5);

    /* Back on the reference: the field shows the edit, the estimate is still
       an estimate, and nothing re-applied it over the edit. */
    await page.getByTestId('actor-mode-reference').click();
    await expect(page.getByTestId('body-measure-input-shoulder-width')).toHaveValue('41.5');
    const row = proposal(await proposals(page), 'shoulder-width');
    expect(row.state).toBe('estimate');
    expect((await body(page)).measured['shoulder-width']).toBe(41.5);
  });

  test('an estimate that would replace a SAVED measurement is asked about first, and then saved like any other', async ({ page }) => {
    const specId = await newSpec(page);
    /* A stored shoulder width: a measurement on the grid, tagged shoulder. */
    await page.getByTestId('actor-mode-simulation').click();
    await page.getByTestId('arm-measure').click();
    await gridClick(page, 2, 12);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 12, 12),
    ]);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId('region-AB').selectOption('shoulder'),
    ]);

    await openReference(page);
    await loadReference(page);
    const m = await placeMarks(page);
    await setHeight(page, '170');
    const want = expected(m, 170);
    const saved = (await body(page)).measured['shoulder-width'];
    expect(saved).toBeDefined();
    expect(saved).not.toBe(want['shoulder-width']);

    await page.getByTestId('reference-apply').click();
    await expect(page.getByTestId('reference-confirm')).toContainText('Shoulder width');
    await page.getByTestId('reference-confirm-cancel').click();
    await expect(page.getByTestId('reference-confirm')).toHaveCount(0);
    expect((await body(page)).measured['shoulder-width']).toBe(saved);

    await page.getByTestId('reference-apply').click();
    await page.getByTestId('reference-confirm-apply').click();
    await expect.poll(async () => (await body(page)).measured['shoulder-width'] ?? -1).toBe(want['shoulder-width']);

    /* ASK THE SERVER: the value is on the specification's own measurement —
       the same row the table edits — not held anywhere of the reference's. */
    await expect.poll(async () => {
      const r = await page.request.get(`/api/measurement-specs/${specId}`);
      if (!r.ok()) return -1;
      const spec = await r.json() as MeasurementSpecificationDetail;
      const pom = spec.poms.find((p) => p.bodyRegion === 'shoulder');
      return pom === undefined ? -2 : pomBodyCm(pom, spec.baseSizeLabel) ?? -3;
    }, { timeout: 20_000 }).toBeCloseTo(want['shoulder-width'], 1);
  });

  test('front/back and custom points hold on a body a reference measured', async ({ page }) => {
    await newSpec(page);
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await pointsModel(page)).centreX).toBeGreaterThan(0);
    const b0 = await body(page);
    const waistHalf = b0.halfWidth['waist'] ?? 0;
    const c = (await pointsModel(page)).centreX;
    await page.getByTestId('body-point-tool-custom').click();
    await page.getByTestId('custom-point-name').fill('Pocket opening');
    await page.getByTestId('custom-point-symmetry').selectOption('left');
    await page.getByTestId('custom-point-add').click();
    const where = await onScreen(page, { x: c - 0.7 * waistHalf, y: (b0.positions['waist']?.y ?? 0.4) + 0.02 });
    await page.mouse.click(where.x, where.y);
    await expect.poll(async () => (await pointsModel(page)).custom.length).toBe(1);

    await openReference(page);
    await loadReference(page);
    await placeMarks(page);
    await setHeight(page, '176');
    await expect.poll(async () => (await proposals(page)).every((r) => r.state === 'estimate')).toBe(true);
    await page.getByTestId('reference-apply').click();
    await expect.poll(async () => (await body(page)).measured['leg-length'] ?? -1).toBeGreaterThan(0);

    /* The custom point is drawn where its attachment says, on the NEW body. */
    const front = await body(page);
    const pocket = (await pointsModel(page)).custom[0];
    expect(pocket).toBeDefined();
    if (pocket === undefined) return;
    const want = onBody(front, pocket, c);
    const got = front.custom.find((k) => k.id === pocket.id)?.markers.find((k) => k.side === 'left');
    expect(got?.x ?? -1).toBeCloseTo(want.x, 9);
    expect(got?.y ?? -1).toBeCloseTo(want.y, 9);
    expect(want.y).not.toBeCloseTo(b0.positions['waist']?.y ?? 0, 3);

    /* The back is the same body: the same widths, the same measurements. */
    const frontMarks = await marks(page);
    await page.getByTestId('body-view-back').click();
    await expect.poll(async () => (await body(page)).view).toBe('back');
    const back = await body(page);
    expect(back.halfWidth).toEqual(front.halfWidth);
    expect(back.measured).toEqual(front.measured);
    /* ONE REFERENCE PER SIDE. The picture marked here is the FRONT reference,
       so the back shows none until a back reference is chosen — the front one
       is never drawn on the Back — and it is kept, marks and all, for when the
       body turns round again. */
    await expect(page.getByTestId('reference-side')).toHaveAttribute('data-side', 'back');
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await expect(page.getByTestId('reference-image')).toHaveCount(0);
    await page.getByTestId('body-view-front').click();
    await expect(page.getByTestId('reference-image')).toBeVisible();
    expect(await marks(page)).toEqual(frontMarks);
  });

  test('the face region is not body geometry: moving it changes no mark, no estimate and no body', async ({ page }) => {
    await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await placeMarks(page);
    await setHeight(page, '170');
    await expect.poll(async () => (await proposals(page)).every((r) => r.state === 'estimate')).toBe(true);
    await expect(page.getByTestId('reference-face-outline')).toBeVisible();

    const marksBefore = await marks(page);
    const proposalsBefore = await proposals(page);
    const bodyBefore = await body(page);
    const faceBefore = await json<{ cx: number; cy: number }>(page, 'reference-canvas', 'data-face');

    /* A handle only under its own tool — and the marks are not, then. */
    await expect(page.getByTestId('reference-face-handle')).toBeDisabled();
    await page.getByTestId('reference-tool-face').click();
    await expect(page.getByTestId('reference-point-waist')).toBeDisabled();
    await press(page.getByTestId('reference-face-handle'), 'ArrowRight', 6);
    await press(page.getByTestId('reference-face-handle'), 'ArrowDown', 4);
    await expect.poll(async () => (await json<{ cx: number }>(page, 'reference-canvas', 'data-face')).cx)
      .toBeCloseTo(faceBefore.cx + 0.03, 6);

    expect(await marks(page)).toEqual(marksBefore);
    expect(await proposals(page)).toEqual(proposalsBefore);
    expect(await body(page)).toEqual(bodyBefore);
    await expect(page.getByTestId('reference-face-handle')).toHaveAttribute('aria-label', /Not used for any measurement/);
  });

  /*
   * ══ THE REFERENCE IS STILL THERE TOMORROW — 0069 ══
   *
   * The picture, the marks and the face region used to live in this tab and
   * nowhere else; a reload cleared them, and the page said so. Now the picture
   * is stored (by its digest, read back presigned) and the marks and the face
   * hang off the picture's own row. These tests are the claim, and each of
   * the reload ones fails against the session-only implementation: the
   * stored-state lines they wait for did not exist, and after a reload the
   * tab was empty.
   */
  const SECOND_SVG = Buffer.from([
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600" viewBox="0 0 400 600">',
    '<rect width="400" height="600" fill="#e6efe9"/>',
    '<rect x="175" y="30" width="50" height="62" rx="22" fill="#7f8f86"/>',
    '<rect x="142" y="100" width="116" height="210" rx="10" fill="#7f8f86"/>',
    '<rect x="154" y="310" width="42" height="260" fill="#7f8f86"/>',
    '<rect x="204" y="310" width="42" height="260" fill="#7f8f86"/>',
    '</svg>',
  ].join(''));
  const SECOND_ASPECT = 400 / 600;
  const stored = (page: Page, id: string) =>
    expect(page.getByTestId(id)).toContainText('stored with this specification', { timeout: 20_000 });
  /** The row this picture is — published so identity, not a URL, is asserted. */
  const referenceId = async (page: Page): Promise<string> => {
    const loc = page.getByTestId('reference-workspace');
    await expect(loc).toHaveAttribute('data-reference-id', /\S/);
    return (await loc.getAttribute('data-reference-id')) ?? '';
  };
  const face = (page: Page) => json<{ cx: number; cy: number; rx: number; ry: number }>(page, 'reference-canvas', 'data-face');
  async function moveFace(page: Page): Promise<void> {
    await page.getByTestId('reference-tool-face').click();
    await press(page.getByTestId('reference-face-handle'), 'ArrowRight', 6);
    await press(page.getByTestId('reference-face-handle'), 'ArrowDown', 4);
    await page.getByTestId('reference-tool-mark').click();
  }
  /** LEAVE ENTIRELY, then come back to the reference tab. */
  async function reopen(page: Page, id: string): Promise<void> {
    await page.goto('/characters');
    await page.goto(`/measurements/specs/${id}`);
    await openReference(page);
    await expect(page.getByTestId('reference-image')).toBeVisible();
    await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', /\S/);
  }
  async function loadSecond(page: Page): Promise<void> {
    await page.getByTestId('reference-input').setInputFiles({
      name: 'second-figure.svg', mimeType: 'image/svg+xml', buffer: SECOND_SVG,
    });
    await expect(page.getByTestId('reference-image')).toBeVisible();
    await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', String(SECOND_ASPECT));
  }

  test('the picture, its marks, its face region and its label are still there after leaving the page', async ({ page }) => {
    const id = await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    const rowId = await referenceId(page);
    const placed = await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });
    await moveFace(page);
    await stored(page, 'reference-face-save');
    const faceMoved = await face(page);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/references/') && r.request().method() === 'PATCH'),
      page.getByTestId('reference-source').selectOption('ai-image'),
    ]);

    await reopen(page, id);
    /* The picture comes back from the STORE, not from this browser — an
       object URL would have died with the page. And it is the same row. */
    await expect(page.getByTestId('reference-image')).toHaveAttribute('src', /^https?:/);
    expect(await referenceId(page)).toBe(rowId);
    await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', String(ASPECT));
    await expect.poll(() => marks(page)).toEqual(placed);
    await expect.poll(() => face(page)).toEqual(faceMoved);
    await expect(page.getByTestId('reference-source')).toHaveValue('ai-image');
    await expect(page.getByTestId('reference-image-save')).toContainText('stored with this specification');
    await expect(page.getByTestId('reference-mark-save')).toContainText('8 marks stored with this specification');
    await expect(page.getByTestId('reference-face-save')).toContainText('stored with this specification');
  });

  /**
   * ══ RESET MEANS THE STARTING PLACE, NOT THE LAST STORED ONE ══
   *
   * A reset mark has no row; a reset face has no columns. After a reload the
   * reset ones must be where the model puts them and the one placed again
   * must be where it was put — the whole point of storing only what moved.
   */
  test('a reset mark comes back at its starting place, a reset face follows the marks again, and the rest stay put', async ({ page }) => {
    const id = await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    /* Where the marks put the face before anything moves. */
    const faceAtRest = await face(page);
    await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });
    await moveFace(page);
    await stored(page, 'reference-face-save');
    expect(await face(page)).not.toEqual(faceAtRest);

    await page.getByTestId('reference-reset-face').click();
    await expect(page.getByTestId('reference-face-save')).toContainText('follows the marks', { timeout: 20_000 });
    await page.getByTestId('reference-reset-marks').click();
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('Every mark is at its starting place', { timeout: 20_000 });
    /* One pair placed again: two rows, and nothing else. */
    await press(page.getByTestId('reference-point-left-hip'), 'ArrowDown', 2);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('2 marks stored with this specification', { timeout: 20_000 });
    const hip = mark(await marks(page), 'left-hip');

    await page.reload();
    await openReference(page);
    await expect(page.getByTestId('reference-image')).toBeVisible();
    await expect.poll(async () => [...(await marks(page)).placed].sort()).toEqual(['left-hip', 'right-hip']);
    const after = await marks(page);
    expect(mark(after, 'left-hip')).toEqual(hip);
    expect(after.crownY, 'the reset crown came back where it had been moved to').toBe(DEFAULT_REFERENCE_MARKS.crownY);
    expect(after.floorY).toBe(DEFAULT_REFERENCE_MARKS.floorY);
    await expect.poll(() => face(page)).toEqual(faceAtRest);
    await expect(page.getByTestId('reference-face-save')).toContainText('follows the marks');
  });

  /**
   * ══ A NEW PICTURE IS A NEW REFERENCE ══
   *
   * Marks are places on ONE picture. Replacing it is a new row on the store
   * and a clean slate on screen — and after a reload the old marks and the
   * old face do not come back onto the new picture.
   */
  test('replacing the picture starts again: the old marks and face do not come back', async ({ page }) => {
    const id = await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    const first = await referenceId(page);
    await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });
    await moveFace(page);
    await stored(page, 'reference-face-save');

    await loadSecond(page);
    expect((await marks(page)).placed).toEqual([]);
    await stored(page, 'reference-image-save');
    const second = await referenceId(page);
    expect(second, 'the replacement kept the old row').not.toBe(first);
    await expect(page.getByTestId('reference-mark-save')).toContainText('Every mark is at its starting place');
    await expect(page.getByTestId('reference-face-save')).toContainText('follows the marks');

    await reopen(page, id);
    await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', String(SECOND_ASPECT));
    expect(await referenceId(page)).toBe(second);
    expect((await marks(page)).placed).toEqual([]);
    await expect(page.getByTestId('reference-mark-save')).toContainText('Every mark is at its starting place');
    await expect(page.getByTestId('reference-face-save')).toContainText('follows the marks');
  });

  test('removing the picture removes what was on it', async ({ page }) => {
    const id = await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/references/') && r.request().method() === 'DELETE'),
      page.getByTestId('reference-clear').click(),
    ]);
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await page.goto('/characters');
    await page.goto(`/measurements/specs/${id}`);
    await openReference(page);
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await expect(page.getByTestId('reference-image')).toHaveCount(0);
  });

  /** A front reference and a back reference are two pictures with two sets
   * of marks, and each comes back on its own side. */
  test('the back reference is its own picture, and both sides survive a reload', async ({ page }) => {
    const id = await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    const front = await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });

    await page.getByTestId('body-view-back').click();
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await loadSecond(page);
    await stored(page, 'reference-image-save');
    expect((await marks(page)).placed).toEqual([]);
    await press(page.getByTestId('reference-level-crown'), 'ArrowUp', 1);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('1 mark stored with this specification', { timeout: 20_000 });
    const back = await marks(page);

    await reopen(page, id);
    await expect.poll(() => marks(page)).toEqual(front);
    await page.getByTestId('body-view-back').click();
    await expect(page.getByTestId('reference-image')).toBeVisible();
    await expect(page.getByTestId('reference-workspace')).toHaveAttribute('data-aspect', String(SECOND_ASPECT));
    await expect.poll(() => marks(page)).toEqual(back);
  });

  /**
   * Two specifications are two references.
   *
   * HONESTLY: this one passes against the session-only implementation too —
   * nothing persisting satisfies it just as well as persisting correctly does.
   * It is kept for what it will catch later, not offered as evidence now. The
   * five tests above do fail without persistence.
   */
  test('a reference on one specification is not on another', async ({ page }) => {
    await newSpec(page);
    await openReference(page);
    await loadReference(page);
    await stored(page, 'reference-image-save');
    await placeMarks(page);
    await expect(page.getByTestId('reference-mark-save'))
      .toContainText('8 marks stored with this specification', { timeout: 20_000 });
    await newSpec(page);
    await openReference(page);
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await expect(page.getByTestId('reference-image')).toHaveCount(0);
  });
});
