/**
 * ══ A DRAG THAT MOVES THE FIGURE COMMITS. THERE IS NO LONGER A STATE IN WHICH IT CANNOT. ══
 *
 * `MeasurementCanvas` used to hold the gesture in React state on the panel
 * and end it with the panel's own `onPointerUp`. Anything that re-created
 * the panel between the press and the release — a remount of the section, a
 * hot reload — left the release looking at a canvas that said no drag was in
 * progress, and the drop was discarded. A permanent console.warn sat on that
 * line because the condition had never been reproduced on demand.
 *
 * The gesture now belongs to the pointer: it lives at module level, outside
 * any component's lifetime, and its end is a window listener. These tests
 * assert what became IMPOSSIBLE, not what became fast:
 *
 *   · a gesture that spans a REMOUNT of the canvas still commits;
 *   · a press, move and release dispatched in ONE task — no render between
 *     them — still commits;
 *   · a release over the OTHER view's canvas commits to the view the press
 *     began on, in that view's coordinates;
 *   · a release far outside every canvas commits;
 *   · a cancelled pointer commits NOTHING and the segment returns.
 *
 * Every commit is asserted as the PATCH the server received, with the
 * coordinates in its body, and then as the row the server stored — never as a
 * pixel that looks moved.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

const GRID_WIDTH = 40;
const GRID_HEIGHT = 56;

interface Coords { startX: number; startY: number; endX: number; endY: number }

/*
 * A click lands on a WHOLE pixel. Chromium reports a click's clientX/Y truncated, and the canvas can sit at a fractional
 * offset (since sir's 7 December head line its top is at y = 564.578, measured). Aimed at the exact grid point, the
 * click arrived up to a pixel short of it, and the canvas, which rounds to a tenth of a square, recorded 3.9 for 4. So
 * the click aims at the whole pixel nearest the point, a quarter of a pixel in. That pixel is within half a pixel of
 * the point, which rounds back to the point only while a tenth of a square is wider than a pixel. Asserted, not assumed.
 */
async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const canvas = page.getByTestId('measurement-canvas-front');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('front canvas not found');
  const perSquare = Math.min(box.width / GRID_WIDTH, box.height / GRID_HEIGHT);
  expect(perSquare / 10, 'a tenth of a square is under a pixel, so no whole-pixel click can hit a grid point').toBeGreaterThan(1);
  const x = Math.round(box.x + (gx / GRID_WIDTH) * box.width) + 0.25;
  const y = Math.round(box.y + (gy / GRID_HEIGHT) * box.height) + 0.25;
  await canvas.click({ position: { x: x - box.x, y: y - box.y } });
}


/** A fresh specification with one measurement A–B from (2,4) to (12,4). */
async function rig(page: Page): Promise<string> {
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Drag commits');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await expect(page.getByTestId('spec-editor')).toBeVisible();
  await page.getByTestId('layout-single').click();
  await page.getByTestId('arm-measure').click();
  await gridClick(page, 2, 4);
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
    gridClick(page, 12, 4),
  ]);
  await page.getByTestId('select-tool').click();
  await expect(page.getByTestId('measurement-middle-A-B')).toBeVisible();
  return page.url().split('/').pop() ?? '';
}

/** The next PATCH to a measurement's points, as the server received it. */
function nextMove(page: Page): Promise<Coords> {
  return page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
    && r.request().method() === 'PATCH' && (r.request().postData() ?? '').includes('"startX"'))
    .then((r) => {
      expect(r.status()).toBe(200);
      return JSON.parse(r.request().postData() ?? '{}') as Coords;
    });
}

/** What the server holds for A–B now, read back through the same API. */
async function stored(page: Page, specId: string): Promise<Coords> {
  const r = await page.request.get(`/api/measurement-specs/${specId}`);
  expect(r.ok()).toBe(true);
  const spec = await r.json() as { poms: ({ startLabel: string | null } & Coords)[] };
  const ab = spec.poms.find((p) => p.startLabel === 'A');
  if (ab === undefined) throw new Error('A–B is not on the specification');
  return { startX: ab.startX, startY: ab.startY, endX: ab.endX, endY: ab.endY };
}

/** The centre of marker B (the end handle) in viewport pixels. */
async function markerB(page: Page): Promise<{ x: number; y: number }> {
  const b = page.locator('[data-testid="measurement-canvas-front"] .measurement-marker').nth(1);
  await b.scrollIntoViewIfNeeded();
  const box = await b.boundingBox();
  if (box === null) throw new Error('marker B has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Where a grid point sits in viewport pixels on the front canvas. */
async function pixelOf(page: Page, gx: number, gy: number): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId('measurement-canvas-front').boundingBox();
  if (box === null) throw new Error('front canvas not found');
  return { x: box.x + (gx / GRID_WIDTH) * box.width, y: box.y + (gy / GRID_HEIGHT) * box.height };
}

test.describe('a drag commits, whatever happens to the canvas in between', () => {
  test('press, move and release in ONE task — no render between them — commits the move', async ({ page, context }) => {
    const org = await seedOrg('drag-sync');
    await useSession(context, org);
    const specId = await rig(page);
    const warnings: string[] = [];
    page.on('console', (m) => { if (m.text().includes('[measurement-canvas]')) warnings.push(m.text()); });

    const to = await pixelOf(page, 20, 10);
    const b = await markerB(page);
    const move = nextMove(page);
    await page.evaluate(`(() => {
      const el = document.querySelectorAll('[data-testid="measurement-canvas-front"] .measurement-marker')[1];
      const ev = (type, target, x, y) => target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', isPrimary: true,
        clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      }));
      ev('pointerdown', el, ${b.x}, ${b.y});
      ev('pointermove', document.body, ${(b.x + to.x) / 2}, ${(b.y + to.y) / 2});
      ev('pointermove', document.body, ${to.x}, ${to.y});
      ev('pointerup', document.body, ${to.x}, ${to.y});
    })()`);
    const patched = await move;
    expect(patched.endX).toBeCloseTo(20, 0);
    expect(patched.endY).toBeCloseTo(10, 0);
    expect(patched.startX).toBeCloseTo(2, 0);
    await expect.poll(() => stored(page, specId).then((c) => c.endX)).toBeCloseTo(20, 0);
    expect(warnings).toEqual([]);
  });

  test('a gesture that spans a REMOUNT of the canvas still commits — the drop that used to be discarded', async ({ page, context }) => {
    const org = await seedOrg('drag-remount');
    await useSession(context, org);
    const specId = await rig(page);
    const before = await stored(page, specId);

    /* The whole gesture stays inside the viewport. While the button is held past its edge, Chromium scrolls the page
       by itself, about 330px every 100ms for as long as the button is down (measured). The canvas then moves under a
       pointer that has not moved. Since sir's 7 December head line the canvas starts low enough that (22, 8) fell 5px
       below a 720px viewport, and the run went red by a varying few squares. So grid row 6 goes mid-viewport first,
       and both ends of the drag are checked to be on screen. */
    await page.evaluate(() => {
      const r = document.querySelector('[data-testid="measurement-canvas-front"]')?.getBoundingClientRect();
      if (r !== undefined) window.scrollBy({ top: r.top + (r.height * 6) / 56 - window.innerHeight / 2, behavior: 'instant' });
    });
    const b = await markerB(page);
    const to = await pixelOf(page, 22, 8);
    const view = page.viewportSize();
    if (view === null) throw new Error('the page has no viewport');
    expect(b.y, 'marker B is on screen, below the 46px bar').toBeGreaterThan(60);
    expect(to.y, 'the drop point is on screen').toBeLessThan(view.height - 40);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    /* The segment is following the pointer: its label is no longer the stored 100cm. */
    await expect(page.getByTestId('sketch-measurement-A-B').locator('text.measurement-line__label')).not.toContainText('100cm');

    /* Now throw the canvas away and build it again, with the button still
       down: collapsing the section unmounts its children, expanding remounts
       them. The new canvas has never heard of this drag. */
    /* `dispatchEvent('click')`, not `click()`: a real click would press and
       release the mouse, and the release is the very thing this test holds
       back. The section toggles on a click event alone. */
    const toggle = page.getByRole('button', { name: /Technical Sketch/ });
    await toggle.dispatchEvent('click');
    await expect(page.getByTestId('measurement-canvas-front')).toHaveCount(0);
    await toggle.dispatchEvent('click');
    await expect(page.getByTestId('measurement-canvas-front')).toBeVisible();

    /* The rebuilt canvas comes back at its default zoom, so the SAME screen
       point is a different grid point on it — and that is the point the
       release must commit: what is under the pointer on the canvas the person
       can see. Expected from the rebuilt panel's own box, not assumed. */
    /*
     * ── READ ONCE IT HAS STOPPED MOVING ──
     *
     * Re-expanding the section changes the page's height while the button is
     * still held, and the page goes on scrolling for a few frames afterwards:
     * measured, the canvas travelled from y=509 to y=-216 over ~200ms. A box
     * read the moment the canvas is visible is a box from the start of that
     * scroll, and the release commits against where the canvas IS at release —
     * so the expectation was computed from a canvas that had already moved,
     * and the test went red by a varying few squares. It waits for the box to
     * hold still instead: a state, not a sleep.
     */
    const canvas = page.getByTestId('measurement-canvas-front');
    let box = await canvas.boundingBox();
    await expect(async () => {
      const now = await canvas.boundingBox();
      const still = box !== null && now !== null
        && Math.abs(now.x - box.x) < 0.5 && Math.abs(now.y - box.y) < 0.5;
      box = now;
      expect(still, 'the rebuilt canvas is still moving').toBe(true);
    }).toPass({ intervals: [100], timeout: 10_000 });
    if (box === null) throw new Error('front canvas not found after the remount');
    /* Clamped as `gridPoint` clamps: a pointer the scroll has left beyond the
       canvas commits at the canvas's edge, which is still where it points. */
    const onGrid = (v: number, max: number): number => Math.min(max, Math.max(0, v));
    const expectX = Math.round(onGrid(((to.x - box.x) / box.width) * GRID_WIDTH, GRID_WIDTH) * 10) / 10;
    const expectY = Math.round(onGrid(((to.y - box.y) / box.height) * GRID_HEIGHT, GRID_HEIGHT) * 10) / 10;

    const move = nextMove(page);
    await page.mouse.up();
    const patched = await move;
    expect(patched.endX).toBeCloseTo(expectX, 0);
    expect(patched.endY).toBeCloseTo(expectY, 0);
    /* And it is a MOVE, not the stored point handed back. */
    expect(before.endX).toBe(12);
    expect(Math.abs(patched.endX - before.endX)).toBeGreaterThan(1);
    await expect.poll(() => stored(page, specId).then((c) => c.endX)).toBeCloseTo(expectX, 0);
  });

  test('a release over the SIDE canvas commits to the front measurement, in front coordinates', async ({ page, context }) => {
    const org = await seedOrg('drag-cross-view');
    await useSession(context, org);
    const specId = await rig(page);
    await page.getByTestId('layout-split').click();
    await expect(page.getByTestId('measurement-canvas-side')).toBeVisible();

    const b = await markerB(page);
    const side = await page.getByTestId('measurement-canvas-side').boundingBox();
    if (side === null) throw new Error('side canvas not found');
    const move = nextMove(page);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(side.x + side.width / 2, side.y + side.height / 2, { steps: 8 });
    await page.mouse.up();
    const patched = await move;
    /* The pointer is right of the front canvas, so the front's own clamp puts
       the end at its right edge — never at a side-canvas coordinate. */
    expect(patched.endX).toBe(GRID_WIDTH);
    expect(patched.startX).toBe(2);
    await expect.poll(() => stored(page, specId).then((c) => c.endX)).toBe(GRID_WIDTH);
    /* And the side canvas, which never had a measurement, still has none. */
    expect(await page.locator('[data-testid="measurement-canvas-side"] .measurement-line').count()).toBe(0);
  });

  test('a release far outside every canvas commits', async ({ page, context }) => {
    const org = await seedOrg('drag-outside');
    await useSession(context, org);
    const specId = await rig(page);
    const b = await markerB(page);
    const move = nextMove(page);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 40, { steps: 4 });
    await page.mouse.move(2, 2, { steps: 4 });
    await page.mouse.up();
    const patched = await move;
    expect(patched.endX).toBe(0);
    expect(patched.endY).toBe(0);
    await expect.poll(() => stored(page, specId).then((c) => c.endY)).toBe(0);
  });

  test('a cancelled pointer commits nothing and the segment returns to where it was', async ({ page, context }) => {
    const org = await seedOrg('drag-cancel');
    await useSession(context, org);
    const specId = await rig(page);
    const before = await stored(page, specId);
    let patches = 0;
    page.on('request', (r) => { if (r.method() === 'PATCH' && r.url().includes('/poms/')) patches += 1; });

    const b = await markerB(page);
    const to = await pixelOf(page, 24, 12);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await expect(page.getByTestId('sketch-measurement-A-B').locator('text.measurement-line__label')).not.toContainText('100cm');
    await page.evaluate(`document.body.dispatchEvent(new PointerEvent('pointercancel', {
      bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
    }))`);
    await expect(page.getByTestId('sketch-measurement-A-B').locator('text.measurement-line__label')).toContainText('100cm');
    await page.mouse.up();
    await page.waitForTimeout(1500);
    expect(patches).toBe(0);
    expect(await stored(page, specId)).toEqual(before);
  });
});
