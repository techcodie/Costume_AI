/**
 * ══ THE ACTOR, PROJECTED TO A DIFFERENT SET OF MEASUREMENTS ══
 *
 * The claim under test is not "the number updates". It is that the PICTURE
 * changes, and that it changes in the place the measurement names — so every
 * test below that matters reads PIXELS off the canvas rather than reading the
 * model back out of the DOM.
 *
 * The model is exposed too, on `data-warp`, and both are asserted. They answer
 * different questions: the attribute says what the component decided, the
 * pixels say what it drew, and a projection that decided correctly and drew
 * nothing would satisfy only the first.
 *
 * ── WHAT THIS SURFACE IS NOT ──
 *
 * It is not the Photo tab. That one still refuses to reshape a photograph, and
 * one test here holds it to that: a projection is only honest while the
 * original is still available beside it.
 */
import { test, expect, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

const GW = 40;
const GH = 56;

async function gridClick(page: Page, gx: number, gy: number): Promise<void> {
  const c = page.getByTestId('measurement-canvas-front');
  const b = await c.boundingBox();
  if (b === null) throw new Error('front canvas not found');
  await c.click({ position: { x: (gx / GW) * b.width, y: (gy / GH) * b.height } });
}

async function seedCharacter(org: Seeded): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [c] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name, scene_count, speaking_scene_count)
      values (${org.orgId}::uuid, ${org.projectId}::uuid, 'VESNA', 'Vesna', 1, 1) returning id`;
    return c?.id ?? '';
  } finally { await sql.end({ timeout: 5 }); }
}

/** A character specification carrying the four girths the projection moves. */
async function actorRig(page: Page, org: Seeded): Promise<void> {
  const actor = await seedCharacter(org);
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Body projection');
  await Promise.all([
    page.waitForURL(/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-simulation').click();
  await page.getByTestId('spec-editor-character').selectOption(actor);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

  const rows: [number, string, string, string, string][] = [
    [12, 'AB', 'Chest Girth', 'chest', '90'],
    [16, 'CD', 'Waist Girth', 'waist', '72'],
    [20, 'EF', 'Hip Girth', 'hip', '96'],
    [24, 'GH', 'Thigh Girth', 'thigh', '54'],
  ];
  for (const [gy, key, label, region, value] of rows) {
    await page.getByTestId('arm-measure').click();
    await gridClick(page, 2, gy);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms') && r.request().method() === 'POST'),
      gridClick(page, 12, gy),
    ]);
    const nm = page.getByTestId(`name-${key}`);
    await nm.fill(label);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      nm.blur(),
    ]);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH'),
      page.getByTestId(`region-${key}`).selectOption(region),
    ]);
    const v = page.getByTestId(`value-${key}`);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
        && r.request().method() === 'PATCH'),
      v.fill(value),
    ]);
  }
}

async function openBody(page: Page): Promise<void> {
  await page.getByTestId('actor-mode-body').click();
  await expect(page.getByTestId('body-simulator')).toBeVisible();
  /* The canvas is drawn from an image that loads asynchronously, so the first
     touch of it waits for a band to exist rather than reading an empty model. */
  await expect.poll(async () => (await warp(page)).bands.length).toBeGreaterThan(0);
}

interface Warp {
  cx: number;
  bands: { region: string; y: number; halfWidth: number; ratio: number }[];
  head: number;
  background: number;
  edges: Record<string, number>;
}

async function warp(page: Page): Promise<Warp> {
  const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
  return JSON.parse(raw ?? '{"bands":[]}') as Warp;
}

/**
 * HOW WIDE THE FIGURE IS ON THE CANVAS, at one height, in device pixels.
 *
 * Read off the drawn bitmap — the only measurement in this file that cannot be
 * satisfied by a component that computed the right answer and painted the wrong
 * picture. The threshold separates the figure from the studio background, which
 * is a light gradient; every part of the body is well below it.
 */
async function drawnWidth(page: Page, v: number, maxLum = 200): Promise<number> {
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

/**
 * At chest height the ARMS hang beside the torso, and they are far enough out
 * to sit in the falloff rather than in the band — so a span measured from arm
 * to arm barely moves while the chest itself moves a lot. This threshold keeps
 * only the torso, which is the thing the chest measurement is about.
 */
const TORSO_ONLY = 120;

/** Move one region's slider to an exact value. The slider is a range input, so
 * `fill` sets it and fires the change the component listens for. */
async function setRegion(page: Page, region: string, cm: number): Promise<void> {
  await page.getByTestId(`body-sim-slider-${region}`).fill(String(cm));
  /* Waits for the VALUE, not merely for the attribute to exist. `not.toBe
     (undefined)` was true the instant the page loaded, so it waited for
     nothing and every pixel read after it was racing the redraw — the
     one-shot-read trap, in the helper rather than in the test. */
  await expect.poll(
    async () => (await page.getByTestId(`body-sim-value-${region}`).getAttribute('data-cm')),
  ).toBe(cm.toFixed(2));
}

test.describe('the actor photo, projected to a measurement', () => {
  /**
   * THE CENTRAL CLAIM, AND IT IS MADE IN PIXELS.
   *
   * Chest 90 → 105 is 1.167×, and the drawn figure has to get wider AT THE
   * CHEST. The head is measured in the same breath: a projection that scaled
   * the whole picture would pass a chest-only assertion and be worthless.
   */
  test('a chest change widens the chest and leaves the head alone', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-chest');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    const chestV = (await warp(page)).bands.find((b) => b.region === 'chest')?.y ?? 0.285;
    const beforeChest = await drawnWidth(page, chestV, TORSO_ONLY);
    const beforeHead = await drawnWidth(page, 0.1);
    expect(beforeChest, 'nothing was drawn at chest height').toBeGreaterThan(20);
    expect(beforeHead, 'nothing was drawn at head height').toBeGreaterThan(20);

    await setRegion(page, 'chest', 105);
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', '105.00');
    expect((await warp(page)).bands.find((b) => b.region === 'chest')?.ratio).toBeCloseTo(105 / 90, 2);

    const afterChest = await drawnWidth(page, chestV, TORSO_ONLY);
    const afterHead = await drawnWidth(page, 0.1);
    expect(afterChest, 'the chest did not get wider on the canvas').toBeGreaterThan(beforeChest + 4);
    expect(afterHead, 'the whole picture was scaled, head included').toBe(beforeHead);
  });

  /** Each region moves its own band and not its neighbours'. Asserted on the
   * model as well as the canvas, because "the waist moved" and "the waist moved
   * and dragged the chest with it" both widen the waist row. */
  test('waist, hip and thigh each move their own region', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-regions');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    /*
     * The threshold is per region because the ARMS hang beside the torso down
     * to roughly 0.48 of the frame, and they sit outside every band's falloff —
     * so a span measured through them barely moves while the body moves a lot,
     * and wobbles by a pixel or two from resampling. Above the hem: torso only.
     * At the thigh there are no arms and the leg IS the measurement.
     */
    for (const [region, from, to, limit] of [
      ['waist', 72, 82, TORSO_ONLY], ['hip', 96, 106, TORSO_ONLY], ['thigh', 54, 60, 200],
    ] as const) {
      const bands = (await warp(page)).bands;
      const v = bands.find((b) => b.region === region)?.y ?? 0.4;
      const before = await drawnWidth(page, v, limit);
      expect(before, `nothing was drawn at ${region} height`).toBeGreaterThan(20);
      await setRegion(page, region, to);

      const after = await warp(page);
      expect(after.bands.find((b) => b.region === region)?.ratio).toBeCloseTo(to / from, 2);
      /* Every OTHER region is still exactly its reference. A projection that
         let one slider move the rest would still widen the row being watched. */
      for (const other of after.bands) {
        if (other.region === region) continue;
        expect(other.ratio, `${region} moved ${other.region}`).toBeCloseTo(1, 5);
      }
      expect(await drawnWidth(page, v, limit), `${region} did not widen on the canvas`)
        .toBeGreaterThan(before + 2);

      await setRegion(page, region, from);
    }
  });

  /**
   * THE SLIDER AND THE MEASUREMENT TABLE ARE ONE STATE.
   *
   * This is the failure that started all of this: a control showing one number
   * while the picture is built from another. Moving the slider has to move the
   * TABLE, the croquis callout and the projection together — and survive a
   * reload, which is what says it reached the database rather than a variable.
   */
  test('the slider, the table and the croquis are the same measurement', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-truth');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    const saved = page.waitForResponse((r) => r.url().includes('/poms/')
      && r.request().method() === 'PATCH' && r.status() === 200);
    await setRegion(page, 'chest', 108);
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', '108.00');
    /* The slider is live before it is saved, deliberately. This waits for the
       save so the reload below is a question about the database rather than a
       race against a debounce. */
    await saved;
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-body-cm', '108.00');

    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('bodysim-callout-chest')).toHaveAttribute('data-region-value', '108');

    /* And it was saved, not merely shown. The autosave is debounced, so this
       waits for the value to come back from a reload rather than for a timer. */
    await expect.poll(async () => {
      await page.reload();
      await page.getByTestId('actor-mode-simulation').click();
      return page.locator('[data-row-key="AB"]').getAttribute('data-body-cm');
    }, { timeout: 20_000 }).toBe('108.00');

    await openBody(page);
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', '108.00');
  });

  /**
   * RESET PUTS THE PICTURE BACK — verified by pixels, because "the ratio is 1
   * again" is a claim about the model and this is a claim about the image.
   */
  test('reset returns the figure to the original it started from', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-reset');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    const chestV = (await warp(page)).bands.find((b) => b.region === 'chest')?.y ?? 0.285;
    const original = await drawnWidth(page, chestV, TORSO_ONLY);

    await setRegion(page, 'chest', 112);
    expect(await drawnWidth(page, chestV, TORSO_ONLY)).toBeGreaterThan(original + 4);

    await page.getByTestId('body-sim-reset').click();
    await expect.poll(async () => (await warp(page)).bands.find((b) => b.region === 'chest')?.ratio)
      .toBeCloseTo(1, 3);
    expect(await drawnWidth(page, chestV, TORSO_ONLY), 'reset did not restore the original width')
      .toBe(original);
  });

  /**
   * ORIGINAL AND SIMULATION ARE THE SAME PHOTOGRAPH, SHOWN TWO WAYS.
   *
   * The comparison is what keeps a projection from being read as a photograph,
   * so it is worth a test that the untouched one is genuinely reachable and
   * genuinely untouched.
   */
  test('the original stays available, and is the undeformed image', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-compare');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    const chestV = (await warp(page)).bands.find((b) => b.region === 'chest')?.y ?? 0.285;
    const untouched = await drawnWidth(page, chestV, TORSO_ONLY);

    await setRegion(page, 'chest', 110);
    const projected = await drawnWidth(page, chestV, TORSO_ONLY);
    expect(projected).toBeGreaterThan(untouched + 4);

    await page.getByTestId('body-sim-mode-original').click();
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-mode', 'original');
    expect(await drawnWidth(page, chestV, TORSO_ONLY), 'the Original view was drawing the projection')
      .toBe(untouched);

    await page.getByTestId('body-sim-mode-simulation').click();
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-mode', 'simulation');
    expect(await drawnWidth(page, chestV, TORSO_ONLY)).toBe(projected);

    /* Split shows both at once: the original on one side of the divider and the
       projection on the other, which is the frame a person compares in. */
    await page.getByTestId('body-sim-mode-split').click();
    await expect(page.getByTestId('body-sim-split')).toBeVisible();
  });

  /**
   * THE POINTS ON THE PHOTOGRAPH DECIDE WHERE A BAND SITS.
   *
   * Without marks the projection uses a default frame and says so. Once a
   * measurement is anchored to the photograph, its band moves to the marked
   * height — which is what makes this a projection of THIS person rather than
   * of an average one.
   */
  test('a measurement marked on the photograph moves its band to where it was marked', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodyphoto-anchors');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    const before = await warp(page);
    const chestBefore = before.bands.find((b) => b.region === 'chest');
    expect(chestBefore?.y).toBeCloseTo(0.285, 3);
    await expect(page.getByTestId('body-sim-point-chest')).toHaveAttribute('data-placed', 'false');

    /* Anchor the chest measurement across the figure, low and wide. Written
       through the API the marking UI uses, because this test is about what an
       anchor DOES to the projection, not about the drag that creates one. */
    const specId = page.url().split('/').pop() ?? '';
    const pomId = await page.locator('[data-row-key="AB"]').getAttribute('data-pom-id');
    const status = await page.evaluate(async ({ id, pom }) => {
      const response = await fetch(`/api/measurement-specs/${id}/poms/${pom}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          anchorAx: 0.32, anchorAy: 0.44, anchorBx: 0.68, anchorBy: 0.44,
        }),
      });
      return response.status;
    }, { id: specId, pom: pomId ?? '' });
    expect(status, 'the anchor was not accepted').toBe(200);

    await page.reload();
    await openBody(page);
    const after = await warp(page);
    const chestAfter = after.bands.find((b) => b.region === 'chest');
    expect(chestAfter?.y, 'the band ignored the mark on the photograph').toBeCloseTo(0.44, 2);
    expect(chestAfter?.halfWidth).toBeCloseTo(0.18, 2);
    await expect(page.getByTestId('body-sim-point-chest')).toHaveAttribute('data-placed', 'true');
  });

  /** The background and the head are outside every band, and the model says so
   * in numbers a reader can check without opening the picture. */
  test('the projection is local — the background does not move', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-local');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    await setRegion(page, 'chest', 115);
    const model = await warp(page);
    expect(model.head, 'the head moved').toBeCloseTo(0.5, 5);
    expect(model.background, 'the background moved').toBeCloseTo(0.04, 5);
    /* And the band that WAS asked to move, did — otherwise the two assertions
       above are satisfied by a projection that does nothing at all. */
    expect(model.edges['chest'] ?? 0).toBeGreaterThan(0.01);
  });
});
