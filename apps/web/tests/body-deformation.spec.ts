/**
 * ══ ANATOMICAL DEFORMATION — PHASE 2 ══
 *
 * The claim under test is that a region change travels through the
 * RELATIONSHIP GRAPH rather than being applied to whatever was dragged. So
 * every test below asserts a LADDER — this moved a lot, that moved less, this
 * other thing did not move at all — because a ladder is the thing a
 * "drag twenty pixels, stretch twenty pixels" implementation cannot produce.
 *
 * ── WHY THE ZEROS ARE THE SHARPEST ASSERTIONS HERE ──
 *
 * The falloff is a raised cosine that reaches EXACTLY zero at its reach, not an
 * exponential that merely becomes small. So "the legs are unaffected by a chest
 * change" is `scale === 1`, an equality, with no tolerance for anybody to pick
 * and no room for a leg that crept. Most of the test cases below end on one.
 *
 * ── AND WHY PIXELS ARE READ AS WELL AS THE MODEL ──
 *
 * `data-body` says what the model decided. A girth handle's box says what was
 * drawn. A deformation that computed a perfect ladder and rendered a body that
 * never moved would satisfy only the first, so the geometric tests read both.
 */
import { expect, test, type Page } from '@playwright/test';

import { at, seedOrg, useSession } from './fixtures';

test.use({ viewport: { width: 1280, height: 1250 } });

type Region = 'shoulder' | 'chest' | 'waist' | 'hip' | 'thigh';

interface Body {
  amounts: Partial<Record<Region, number>>;
  deformed: boolean;
  scale: Record<string, number>;
  halfWidth: Record<string, number>;
  reference: Record<string, number>;
  influence: Record<Region, Record<string, number>>;
}

interface Points {
  centreX: number;
  symmetric: boolean;
  points: { id: string; x: number; y: number; side: string }[];
}

async function body(page: Page): Promise<Body> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-body');
  return JSON.parse(raw ?? '{}') as Body;
}

async function points(page: Page): Promise<Points> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute('data-points');
  return JSON.parse(raw ?? '{"points":[]}') as Points;
}

/**
 * Read one number out of the model, or throw.
 *
 * NOT `?? 0`. A missing scale defaulting to 0 satisfies every `toBeLessThan`
 * in this file — the unfalsifiable-fallback shape CLAUDE.md records, where the
 * default sits on the permissive side of the comparison and the test passes
 * having measured a value that was never there.
 */
function num(table: Record<string, number>, id: string, what: string): number {
  const v = table[id];
  if (v === undefined) throw new Error(`${what} has no entry for ${id}`);
  return v;
}

const scaleOf = (b: Body, id: string): number => num(b.scale, id, 'scale');
const widthOf = (b: Body, id: string): number => num(b.halfWidth, id, 'halfWidth');
const refOf = (b: Body, id: string): number => num(b.reference, id, 'reference');
function infOf(b: Body, region: Region, id: string): number {
  const table = b.influence[region];
  if (table === undefined) throw new Error(`no influence table for ${region}`);
  return num(table, id, `influence[${region}]`);
}

async function openPoints(page: Page): Promise<void> {
  await page.goto(at('/measurements/specs'));
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Body deformation');
  await Promise.all([
    page.waitForURL(/\/measurements\/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-points').click();
  await expect(page.getByTestId('body-point-canvas')).toBeVisible();
  /* First touch of content that arrives with the editor's own fetch — waited
     on rather than read once and believed. */
  await expect.poll(async () => Object.keys((await body(page)).scale).length).toBeGreaterThan(0);
  /* The region sliders belong to the Shape tool since Phase 4 made the tool
     row carry three tools' controls in turn instead of stacking every row. */
  await page.getByTestId('body-point-tool-shape').click();
  await expect(page.getByTestId('body-shape-bar')).toBeVisible();
}

/** Set one region, through the control a person uses. */
async function setRegion(page: Page, region: Region, ratio: number): Promise<void> {
  await page.getByTestId(`body-shape-${region}`).fill(String(ratio));
  await expect(page.getByTestId(`body-shape-value-${region}`))
    .toHaveText(`${Math.round(ratio * 100)}%`);
}

/** The rendered x of a girth handle, in viewport pixels. Only exists while the
 * Shape tool is live, which is why the geometric tests choose it. */
async function handleX(page: Page, region: Region, side: 'left' | 'right'): Promise<number> {
  const el = page.getByTestId(`body-girth-${region}-${side}`);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (box === null) throw new Error(`no handle for ${region} ${side}`);
  return box.x + box.width / 2;
}

/** Every landmark below the waist. The "distant region" a torso change must
 * leave entirely alone. */
const LEGS = [
  'left-thigh', 'right-thigh', 'left-knee', 'right-knee', 'left-ankle', 'right-ankle',
] as const;

const ARMS = [
  'left-upper-arm', 'right-upper-arm', 'left-elbow', 'right-elbow',
  'left-wrist', 'right-wrist',
] as const;

/** Both halves of every pair agree, and the body is still a mirror of itself. */
async function expectSymmetric(page: Page): Promise<void> {
  const b = await body(page);
  const p = await points(page);
  const pairs = p.points.filter((q) => q.side === 'left');
  expect(pairs.length).toBe(8); // non-vacuity
  for (const left of pairs) {
    const right = left.id.replace(/^left-/, 'right-');
    expect(widthOf(b, right), `${left.id} half-width`).toBeCloseTo(widthOf(b, left.id), 9);
    expect(scaleOf(b, right), `${left.id} scale`).toBeCloseTo(scaleOf(b, left.id), 9);
    const r = p.points.find((q) => q.id === right);
    expect(r?.x).toBeCloseTo(2 * p.centreX - left.x, 5);
    expect(r?.y).toBeCloseTo(left.y, 6);
  }
  expect(p.symmetric).toBe(true);
}

test.describe('anatomical deformation', () => {
  test.beforeEach(async ({ context }) => {
    await useSession(context, await seedOrg('body-deform'));
  });

  test('a chest increase carries the bust fully, the waist a little, and the legs not at all', async ({ page }) => {
    await openPoints(page);
    const before = await body(page);
    await setRegion(page, 'chest', 1.25);
    const after = await body(page);

    /* The anchor takes the change exactly — no falloff at the thing being
       changed, which is what makes the slider mean what it says. */
    expect(scaleOf(after, 'bust')).toBeCloseTo(1.25, 6);
    expect(widthOf(after, 'bust')).toBeCloseTo(refOf(before, 'bust') * 1.25, 9);

    /* THE LADDER. Each strictly between the one above it and 1, so a
       flat-everything implementation and a nothing-but-the-anchor one both
       fail here. */
    const bust = scaleOf(after, 'bust');
    const under = scaleOf(after, 'under-bust');
    const waist = scaleOf(after, 'waist');
    expect(under).toBeLessThan(bust);
    expect(waist).toBeLessThan(under);
    expect(waist).toBeGreaterThan(1);

    /* AND THE ZERO. Not "small" — exactly untouched. */
    for (const id of [...LEGS, 'left-hip', 'right-hip']) {
      expect(scaleOf(after, id), `${id} must be untouched by a chest change`).toBe(1);
      expect(widthOf(after, id)).toBeCloseTo(widthOf(before, id), 9);
    }
    await expectSymmetric(page);
  });

  test('a waist increase reaches up to the bust and down to the hip, and stops', async ({ page }) => {
    await openPoints(page);
    await setRegion(page, 'waist', 1.2);
    const b = await body(page);

    expect(scaleOf(b, 'waist')).toBeCloseTo(1.2, 6);
    const under = scaleOf(b, 'under-bust');
    const bust = scaleOf(b, 'bust');
    const hip = scaleOf(b, 'left-hip');
    expect(under).toBeLessThan(scaleOf(b, 'waist'));
    expect(bust).toBeLessThan(under);
    expect(hip).toBeGreaterThan(1);
    expect(hip).toBeLessThan(bust);

    for (const id of LEGS) expect(scaleOf(b, id), id).toBe(1);
    await expectSymmetric(page);
  });

  test('a hip increase takes the thigh with it and leaves the chest alone', async ({ page }) => {
    await openPoints(page);
    await setRegion(page, 'hip', 1.3);
    const b = await body(page);

    expect(scaleOf(b, 'left-hip')).toBeCloseTo(1.3, 6);
    const thigh = scaleOf(b, 'left-thigh');
    const waist = scaleOf(b, 'waist');
    const knee = scaleOf(b, 'left-knee');
    /* The brief's own ordering: hip strongly, upper thigh moderately, waist
       slightly, chest not at all. */
    expect(thigh).toBeGreaterThan(waist);
    expect(waist).toBeGreaterThan(1);

    /* The hip's reach ends between the under bust and the bust, and above the
       knee — so all three of these are equalities rather than small numbers. */
    expect(knee).toBe(1);
    expect(scaleOf(b, 'bust')).toBe(1);
    expect(scaleOf(b, 'upper-bust')).toBe(1);
    expect(scaleOf(b, 'left-ankle')).toBe(1);
    /* The under bust is the last thing it does reach — a guard that the reach
       was tightened to the right place and not simply shortened. */
    expect(scaleOf(b, 'under-bust')).toBeGreaterThan(1);
    await expectSymmetric(page);
  });

  test('a thigh increase keeps the knee transition smooth and never reaches the ankle', async ({ page }) => {
    await openPoints(page);
    await setRegion(page, 'thigh', 1.3);
    const b = await body(page);

    expect(scaleOf(b, 'left-thigh')).toBeCloseTo(1.3, 6);
    const knee = scaleOf(b, 'left-knee');
    /* A knee strictly between the thigh and untouched IS the smooth
       transition: equal to the thigh would be a step, equal to 1 a cliff. */
    expect(knee).toBeGreaterThan(1);
    expect(knee).toBeLessThan(1.3);
    expect(scaleOf(b, 'left-hip')).toBeGreaterThan(1);
    expect(scaleOf(b, 'left-ankle')).toBe(1);
    for (const id of ['bust', 'waist', 'upper-bust', 'neck']) expect(scaleOf(b, id), id).toBe(1);
    await expectSymmetric(page);
  });

  test('a shoulder increase moves both shoulders and follows the arm down', async ({ page }) => {
    await openPoints(page);
    await setRegion(page, 'shoulder', 1.3);
    const b = await body(page);

    expect(scaleOf(b, 'left-shoulder')).toBeCloseTo(1.3, 6);
    expect(scaleOf(b, 'right-shoulder')).toBeCloseTo(1.3, 6);

    /* Down the arm, each joint moving less than the one above it — the arm
       follows rather than detaching, which is the failure this ladder exists
       to catch. */
    const upper = scaleOf(b, 'left-upper-arm');
    const elbow = scaleOf(b, 'left-elbow');
    const wrist = scaleOf(b, 'left-wrist');
    expect(upper).toBeLessThan(1.3);
    expect(upper).toBeGreaterThan(elbow);
    expect(elbow).toBeGreaterThan(wrist);
    expect(wrist).toBeGreaterThan(1);

    for (const id of LEGS) expect(scaleOf(b, id), id).toBe(1);
    await expectSymmetric(page);
  });

  test('the influence of a region falls away with distance along the skeleton', async ({ page }) => {
    await openPoints(page);
    const b = await body(page);

    /* Read straight off the relationship model, so the ordering is asserted
       once rather than re-derived from five deformed bodies. */
    expect(infOf(b, 'chest', 'bust')).toBe(1);
    expect(infOf(b, 'chest', 'under-bust')).toBeLessThan(1);
    expect(infOf(b, 'chest', 'waist')).toBeLessThan(infOf(b, 'chest', 'under-bust'));
    expect(infOf(b, 'chest', 'left-hip')).toBe(0);
    expect(infOf(b, 'chest', 'left-ankle')).toBe(0);

    expect(infOf(b, 'thigh', 'left-thigh')).toBe(1);
    expect(infOf(b, 'thigh', 'left-knee')).toBeGreaterThan(0);
    expect(infOf(b, 'thigh', 'left-knee')).toBeLessThan(1);
    expect(infOf(b, 'thigh', 'left-ankle')).toBe(0);

    /* Every region influences its own partner landmark identically — the
       structural reason symmetry cannot be broken by a region change. */
    for (const region of ['shoulder', 'chest', 'waist', 'hip', 'thigh'] as const) {
      for (const left of [...LEGS, ...ARMS].filter((i) => i.startsWith('left-'))) {
        const right = left.replace(/^left-/, 'right-');
        expect(infOf(b, region, right), `${region} -> ${left}`)
          .toBeCloseTo(infOf(b, region, left), 12);
      }
    }
  });

  test('the body changes continuously — no step, anywhere along the slider', async ({ page }) => {
    await openPoints(page);
    const ids = Object.keys((await body(page)).halfWidth);
    expect(ids.length).toBeGreaterThan(20);

    let previous = (await body(page)).halfWidth;
    let biggestStep = 0;
    let sawMovement = false;
    /*
     * SMOOTHNESS IS A PROPERTY OF THE WHOLE SWEEP, NOT OF ONE VALUE.
     *
     * Ten equal steps up the slider; no landmark may move by much more than
     * one step's worth. A discontinuity — a region snapping on at the edge of
     * its reach, a branch between two formulas — shows up here as one step
     * that is far larger than its neighbours, which is exactly the "sudden
     * jump" the brief refuses and is invisible in any single reading.
     */
    for (let i = 1; i <= 10; i += 1) {
      await setRegion(page, 'chest', Number((1 + i * 0.03).toFixed(2)));
      const now = (await body(page)).halfWidth;
      for (const id of ids) {
        const step = Math.abs(num(now, id, 'halfWidth') - num(previous, id, 'halfWidth'));
        if (step > 1e-9) sawMovement = true;
        biggestStep = Math.max(biggestStep, step);
      }
      previous = now;
    }
    expect(sawMovement).toBe(true); // the guard: the sweep did something
    /* One step of 3% on the widest landmark is about 0.0036 of the frame.
       Anything above 0.006 is a jump rather than a step. */
    expect(biggestStep).toBeLessThan(0.006);
  });

  test('the drawn body changes, and the parts that should not move do not', async ({ page }) => {
    await openPoints(page);
    await page.getByTestId('body-point-tool-shape').click();

    const torsoBefore = await page.getByTestId('body-outline-torso').getAttribute('d');
    const chestBefore = await handleX(page, 'chest', 'right');
    const thighBefore = await handleX(page, 'thigh', 'right');
    const ankleBefore = await page.getByTestId('body-point-right-ankle').boundingBox();

    await setRegion(page, 'chest', 1.3);

    /* GEOMETRY, not a number: the path actually redrew, and the chest edge
       moved outward on screen by a visible amount. */
    const torsoAfter = await page.getByTestId('body-outline-torso').getAttribute('d');
    expect(torsoAfter).not.toBe(torsoBefore);
    expect(torsoAfter?.length ?? 0).toBeGreaterThan(20);
    expect(await handleX(page, 'chest', 'right')).toBeGreaterThan(chestBefore + 4);

    /* And the distant parts are where they were, to the pixel. */
    expect(await handleX(page, 'thigh', 'right')).toBeCloseTo(thighBefore, 1);
    const ankleAfter = await page.getByTestId('body-point-right-ankle').boundingBox();
    expect(ankleAfter?.x).toBeCloseTo(ankleBefore?.x ?? -1, 1);

    /* The limbs are drawn, and they are drawn as closed shapes rather than as
       the lines the skeleton already provides. */
    await expect(page.locator('.bodypt__body')).toHaveCount(5); // torso + two arms + two legs
  });

  test('shaping the body does not disturb the landmarks, and resets cleanly', async ({ page }) => {
    await openPoints(page);
    const start = await points(page);

    await setRegion(page, 'hip', 1.3);
    await setRegion(page, 'chest', 0.8);
    expect((await body(page)).deformed).toBe(true);

    await page.getByTestId('body-shape-reset').click();
    const back = await body(page);
    expect(back.deformed).toBe(false);

    /* Every landmark is exactly where it started. A deformation that rounded
       its way home would fail this, and so would one that wrote its result
       back into the landmark positions. */
    const now = await points(page);
    for (const p of start.points) {
      const q = now.points.find((r) => r.id === p.id);
      expect(q?.x, `${p.id}.x`).toBeCloseTo(p.x, 9);
      expect(q?.y, `${p.id}.y`).toBeCloseTo(p.y, 9);
    }
  });

  test('the photo projection is untouched by anything done here', async ({ page }) => {
    await openPoints(page);
    await setRegion(page, 'chest', 1.35);
    await setRegion(page, 'hip', 1.3);

    /*
     * PHASE 2 DEFORMS THE POINT MODEL, NOT THE PHOTOGRAPH.
     *
     * Live Body is a separate surface with its own reference, and a landmark
     * shape must not have leaked into it — a projection that silently picked up
     * a 35% chest would be reporting a body nobody measured.
     */
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
    const warp = JSON.parse(raw ?? '{"bands":[]}') as { bands: { ratio: number }[] };
    for (const band of warp.bands) expect(band.ratio).toBeCloseTo(1, 6);

    /* And the shape is still here on the way back — the two surfaces are
       independent, not exclusive. */
    await page.getByTestId('actor-mode-points').click();
    await expect.poll(async () => (await body(page)).amounts.chest).toBeCloseTo(1.35, 6);
  });
});
