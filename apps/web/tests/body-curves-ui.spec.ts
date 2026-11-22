/**
 * ══ CURVES, AS A PERSON USES THEM ══
 *
 * The Curves tool on the Body Points bar. Every assertion reads what the
 * canvas PUBLISHES (`data-curves`, `data-body`, `data-points`) or DRAWS (the
 * outline's own path) — never merely that a handle was pressed.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1400, height: 1400 } });

const IN = 2.54;

interface CurveHandle { id: string; side: string; kind: string; x: number; y: number; bend: number }
interface CurvesModel { view: string; bends: Record<string, number>; available: string[]; handles: CurveHandle[] }
interface Placed { side: string; x: number; y: number }
interface BodyModel {
  view: string; measured: Record<string, number>;
  custom: { id: string; markers: Placed[] }[];
}
interface PointsModel { centreX: number; custom: { id: string; label: string }[] }

async function attr<T>(page: Page, name: string, fallback: string): Promise<T> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute(name);
  return JSON.parse(raw ?? fallback) as T;
}
const curves = (page: Page) => attr<CurvesModel>(page, 'data-curves', '{"bends":{},"available":[],"handles":[]}');
const body = (page: Page) => attr<BodyModel>(page, 'data-body', '{"measured":{},"custom":[]}');
const points = (page: Page) => attr<PointsModel>(page, 'data-points', '{"custom":[]}');

function find(m: CurvesModel, id: string, side: string): CurveHandle {
  const h = m.handles.find((x) => x.id === id && x.side === side);
  if (h === undefined) throw new Error(`no ${side} ${id} handle on the ${m.view}`);
  return h;
}
function knot(h: { x: number; y: number }): string {
  return `${(h.x * 100).toFixed(4)} ${(h.y * 100).toFixed(4)}`;
}

/** Every handle of every curve is a point the drawn outline passes through. */
async function expectAttached(page: Page): Promise<CurvesModel> {
  const m = await curves(page);
  expect(m.handles.length).toBeGreaterThanOrEqual(12);
  const paths = await page.locator('[data-testid="body-point-canvas"] svg path').evaluateAll(
    (els) => els.map((e) => e.getAttribute('d') ?? '').join(' '));
  for (const h of m.handles) expect(paths, `${m.view} ${h.id} ${h.side}`).toContain(knot(h));
  return m;
}

async function newSpec(page: Page): Promise<void> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Curves');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect.poll(async () => (await curves(page)).handles.length).toBeGreaterThan(0);
}

async function tool(page: Page, t: 'place' | 'curve' | 'measure' | 'custom'): Promise<void> {
  await page.getByTestId(`body-point-tool-${t}`).click();
  await expect(page.getByTestId(`body-point-tool-${t}`)).toHaveAttribute('aria-pressed', 'true');
}

async function view(page: Page, v: 'front' | 'back'): Promise<void> {
  await page.getByTestId(`body-view-${v}`).click();
  await expect.poll(async () => (await curves(page)).view).toBe(v);
}

async function setInches(page: Page, id: string, inches: number): Promise<void> {
  /* The body's own unit, stated rather than assumed. */
  await page.getByTestId('body-grid-unit-in').click();
  const field = page.getByTestId(`body-measure-input-${id}`);
  await field.fill(String(inches));
  await field.blur();
  await expect.poll(async () => (await body(page)).measured[id] ?? -1).toBeCloseTo(inches * IN, 0);
}

async function drag(page: Page, testId: string, dx: number, dy: number): Promise<void> {
  const h = page.getByTestId(testId);
  await h.scrollIntoViewIfNeeded();
  const box = await h.boundingBox();
  if (box === null) throw new Error(`${testId} is not on screen`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test.describe('curves — the surface', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-curves'));
  });

  test('curve handles appear only under the Curves tool; the curves themselves are always drawn', async ({ page }) => {
    await newSpec(page);
    const handles = page.locator('[data-curve-id]');
    /* Place: a clean body — the curve under the bust drawn, no handles. */
    await expect(page.getByTestId('body-front-under-bust-left')).toBeVisible();
    await expect(page.getByTestId('body-front-under-bust-right')).toBeVisible();
    await expect(handles).toHaveCount(0);
    await expect(page.getByTestId('body-curve-bar')).toHaveCount(0);

    await tool(page, 'curve');
    await expect(page.getByTestId('body-curve-bar')).toBeVisible();
    /* Curves are saved since 0065, so the bar reports a STATE rather than
       warning that the work is temporary. An untouched body says so. */
    await expect(page.getByTestId('body-curve-save')).toContainText(/natural shape/i);
    await expect(handles).toHaveCount(12);
    for (const id of ['shoulder-slope', 'bust-side', 'waist-side', 'hip-side', 'thigh-side', 'under-bust-line']) {
      for (const side of ['left', 'right']) await expect(page.getByTestId(`body-curve-${id}-${side}`)).toBeVisible();
    }
    /* Nothing is lit until a curve is chosen. */
    await expect(page.locator('.bodypt__curve-span')).toHaveCount(0);
    await expect(page.getByTestId('body-curve-reset')).toBeDisabled();

    await tool(page, 'measure');
    await expect(handles).toHaveCount(0);
    await tool(page, 'custom');
    await expect(handles).toHaveCount(0);
  });

  test('dragging one handle bends that curve on both sides, through the handle, and Reset returns it', async ({ page }) => {
    await newSpec(page);
    await tool(page, 'curve');
    const before = await expectAttached(page);
    const c = (await points(page)).centreX;
    const frameTop = async (): Promise<number> => page.getByTestId('body-point-frame').evaluate(
      (el) => el.getBoundingClientRect().top + window.scrollY);
    await page.getByTestId('body-curve-bust-side-left').scrollIntoViewIfNeeded();
    const topBefore = await frameTop();

    /* Drag the LEFT side of the bust outward — to the left. */
    await drag(page, 'body-curve-bust-side-left', -10, 0);
    await expect.poll(async () => (await curves(page)).bends['bust-side'] ?? 0).toBeGreaterThan(0.02);
    const bent = await expectAttached(page);
    const l = find(bent, 'bust-side', 'left');
    const r = find(bent, 'bust-side', 'right');
    expect(l.x).toBeLessThan(find(before, 'bust-side', 'left').x);
    /* The right followed, mirrored — nobody touched it. */
    expect(r.x).toBeCloseTo(2 * c - l.x, 6);
    expect(r.y).toBeCloseTo(l.y, 6);
    expect(r.bend).toBe(l.bend);
    /* The curve in use is lit on both sides; the others are not. */
    await expect(page.getByTestId('body-curve-span-bust-side-left')).toBeVisible();
    await expect(page.getByTestId('body-curve-span-bust-side-right')).toBeVisible();
    await expect(page.locator('.bodypt__curve-span')).toHaveCount(2);
    await expect(page.getByTestId('body-curve-selected')).toContainText('Side of bust');
    /* Choosing a curve changed the bar's text and did NOT move the body: a
       bar that repacks its rows on selection moves the figure under the hand. */
    expect(await frameTop()).toBe(topBefore);
    /* Only the curve that was dragged moved. */
    for (const id of ['shoulder-slope', 'waist-side', 'hip-side', 'thigh-side', 'under-bust-line']) {
      expect(find(bent, id, 'right'), id).toEqual(find(before, id, 'right'));
    }

    /* The keyboard: down deepens the curve under the bust, three steps. */
    const under = page.getByTestId('body-curve-under-bust-line-right');
    await under.focus();
    for (let i = 0; i < 3; i += 1) await under.press('ArrowDown');
    await expect.poll(async () => (await curves(page)).bends['under-bust-line'] ?? 0).toBeCloseTo(0.06, 6);
    const deeper = await expectAttached(page);
    expect(find(deeper, 'under-bust-line', 'right').y).toBeGreaterThan(find(before, 'under-bust-line', 'right').y);
    expect(find(deeper, 'under-bust-line', 'left').y).toBeCloseTo(find(deeper, 'under-bust-line', 'right').y, 9);

    await page.getByTestId('body-curve-reset').click();
    await expect.poll(async () => (await curves(page)).bends).toEqual({});
    expect((await expectAttached(page)).handles).toEqual(before.handles);
  });

  test('a bent curve stays on the body through bust, waist and hip changes, a body type, and front and back', async ({ page }) => {
    await newSpec(page);
    await tool(page, 'curve');
    const side = page.getByTestId('body-curve-bust-side-right');
    await side.focus();
    for (let i = 0; i < 3; i += 1) await side.press('ArrowRight');
    await expect.poll(async () => (await curves(page)).bends['bust-side'] ?? 0).toBeCloseTo(0.06, 6);
    const start = find(await expectAttached(page), 'bust-side', 'right');

    await tool(page, 'measure');
    await setInches(page, 'bust', 40);
    const wider = await expectAttached(page);
    /* The measurement moved the curve; the bend is still the person's. */
    expect(find(wider, 'bust-side', 'right').x).toBeGreaterThan(start.x);
    expect(wider.bends['bust-side']).toBeCloseTo(0.06, 6);
    await setInches(page, 'waist', 33);
    await setInches(page, 'hip', 43);
    const after = await expectAttached(page);
    expect(after.bends).toEqual({ 'bust-side': 0.06 });

    await page.getByTestId('body-type-select').selectOption('curvy');
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-body-type', 'curvy');
    const curvy = await expectAttached(page);
    expect(curvy.bends).toEqual({ 'bust-side': 0.06 });

    await view(page, 'back');
    const back = await expectAttached(page);
    expect(back.bends).toEqual({ 'bust-side': 0.06 });
    /* The silhouette's curve is the same edge from behind. */
    expect(find(back, 'bust-side', 'right')).toEqual(find(curvy, 'bust-side', 'right'));
    await view(page, 'front');
    expect(await expectAttached(page)).toEqual(curvy);
  });

  test('curves are not custom points: a custom point stays exactly where it was, and neither list holds the other', async ({ page }) => {
    await newSpec(page);
    const c = (await points(page)).centreX;
    await tool(page, 'custom');
    await page.getByTestId('custom-point-name').fill('Dart point');
    await page.getByTestId('custom-point-symmetry').selectOption('symmetric');
    await page.getByTestId('custom-point-add').click();
    await expect(page.getByTestId('custom-point-placing')).toBeVisible();
    const frame = page.getByTestId('body-point-frame');
    /* A click by coordinates does not scroll: the frame is brought into view first, or a taller page
       chrome (the plan banner, the care strip) leaves the point below the window and the click lands nowhere. */
    await frame.scrollIntoViewIfNeeded();
    const box = await frame.boundingBox();
    if (box === null) throw new Error('no frame');
    await page.mouse.click(box.x + (c - 0.04) * box.width, box.y + 0.37 * box.height);
    await expect.poll(async () => (await points(page)).custom.length).toBe(1);
    const placed = await body(page);
    const id = (await points(page)).custom[0]?.id ?? '';
    expect(id).not.toBe('');

    await tool(page, 'curve');
    /* Under the Curves tool a custom point is a readout, not a handle. */
    await expect(page.getByTestId(`custom-point-${id}-left`)).toBeDisabled();
    await drag(page, 'body-curve-waist-side-right', -8, 0);
    await drag(page, 'body-curve-hip-side-left', -8, 0);
    await expect.poll(async () => Object.keys((await curves(page)).bends).length).toBe(2);

    /* The custom point did not move, and there is still exactly one. */
    expect((await body(page)).custom).toEqual(placed.custom);
    expect((await points(page)).custom.map((p) => p.id)).toEqual([id]);
    /* Neither list holds the other's things. */
    const m = await curves(page);
    expect(m.handles.some((h) => h.id === id)).toBe(false);
    expect((await points(page)).custom.some((p) => m.available.includes(p.id))).toBe(false);
  });

  test('the back is drawn as a back — neck, head, blades, spine, seat and knees — with its own curve handles', async ({ page }) => {
    await newSpec(page);
    await view(page, 'back');
    for (const tid of ['body-back-neck', 'body-back-head', 'body-back-blade-left', 'body-back-blade-right',
      'body-back-seat-left', 'body-back-seat-right', 'body-back-knee-left', 'body-back-knee-right']) {
      await expect(page.getByTestId(tid), tid).toBeVisible();
    }
    /* The spine is a vertical line: its box has no width, which a visibility
       check reads as hidden. So assert what it IS — a line straight down the
       centre, from the nape to the back waist. */
    const spine = page.getByTestId('body-back-spine');
    await expect(spine).toBeAttached();
    await expect(spine).toHaveAttribute('d', /^M 50\.0000 [\d.]+ L 50\.0000 [\d.]+$/);
    await expect(page.getByTestId('body-front-under-bust-left')).toHaveCount(0);

    await tool(page, 'curve');
    await expect(page.locator('[data-curve-id]')).toHaveCount(14);
    await expect(page.locator('[data-curve-id="under-bust-line"]')).toHaveCount(0);
    const seat = page.getByTestId('body-curve-seat-line-left');
    await seat.focus();
    await seat.press('ArrowDown');
    await seat.press('ArrowDown');
    await expect.poll(async () => (await curves(page)).bends['seat-line'] ?? 0).toBeCloseTo(0.04, 6);
    await expectAttached(page);

    /* The back's own lines are not handles in front, and its bend waits there. */
    await view(page, 'front');
    await expect(page.locator('[data-curve-id="seat-line"]')).toHaveCount(0);
    await expect(page.locator('[data-curve-id="blade-line"]')).toHaveCount(0);
    expect((await curves(page)).bends['seat-line']).toBeCloseTo(0.04, 6);
  });

  /**
   * ══ SHAPING SURVIVES THE TAB BEING CLOSED ══
   *
   * The whole point of 0065. Shaping a body is the slowest thing a designer
   * does on this screen, and it used to be the only thing on it that a reload
   * threw away. The assertion is the requirement stated literally: bend it,
   * RELOAD THE APPLICATION, and find the same number.
   *
   * Read off `data-curves` rather than a screenshot, because the claim is
   * about the value the outline is drawn from — a handle that merely LOOKS
   * moved is what a restored-but-wrong bend would produce.
   */
  test('a bent curve is still bent after a reload, and a reset is still reset', async ({ page }) => {
    await newSpec(page);
    await tool(page, 'curve');
    await drag(page, 'body-curve-bust-side-left', -12, 0);

    const bent = (await curves(page)).bends['bust-side'];
    expect(bent, 'the drag did not bend anything').toBeDefined();
    expect(Math.abs(bent ?? 0), 'the drag did not bend anything').toBeGreaterThan(0.01);

    /* The bar stops saying "unsaved" once the write lands. */
    /* "stored", not /saved/i — "Unsaved" contains "saved", and an earlier
       version of this assertion passed while the write was still pending. */
    await expect(page.getByTestId('body-curve-save'))
      .toContainText('Shaping stored', { timeout: 15_000 });

    await page.reload();
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await curves(page)).handles.length).toBeGreaterThan(0);
    await tool(page, 'curve');

    expect(
      (await curves(page)).bends['bust-side'],
      'the shaping did not survive the reload',
    ).toBeCloseTo(bent ?? 0, 4);

    /* And Reset is just as persistent: putting an edge back must not come
       undone on the next visit either. */
    await page.getByTestId('body-curve-reset').click();
    await expect.poll(async () => (await curves(page)).bends['bust-side'] ?? 0).toBe(0);
    await expect(page.getByTestId('body-curve-save')).toContainText(/natural shape/i, { timeout: 15_000 });

    await page.reload();
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await curves(page)).handles.length).toBeGreaterThan(0);
    expect(
      (await curves(page)).bends['bust-side'] ?? 0,
      'the reset came undone on reload',
    ).toBe(0);
  });

  /**
   * Two specifications are two bodies. A character can have several, and
   * shaping one must not reach the other — the row is keyed on the
   * specification, and this is what that key is for.
   */
  test('shaping one specification does not reach another', async ({ page }) => {
    await newSpec(page);
    await tool(page, 'curve');
    await drag(page, 'body-curve-hip-side-left', -12, 0);
    const first = (await curves(page)).bends['hip-side'] ?? 0;
    expect(Math.abs(first)).toBeGreaterThan(0.01);
    await expect(page.getByTestId('body-curve-save')).toContainText('Shaping stored', { timeout: 15_000 });

    await newSpec(page);
    await tool(page, 'curve');
    expect(
      (await curves(page)).bends['hip-side'] ?? 0,
      'a new specification arrived already shaped',
    ).toBe(0);
  });
});
