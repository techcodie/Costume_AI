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

import { girthFactors } from '../lib/body-girth';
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

/** The threshold that keeps the dark garment and drops the skin and the studio
 * background — the same figure `TORSO_ONLY` uses, named again because the
 * browser call below cannot close over a module constant. */
const TORSO_LIMIT = 120;

/**
 * THE BODY'S HALF-WIDTH AS DRAWN, at one band, normalised against the canvas.
 *
 * Per region, because the stand-in figure is not one shape all the way down and
 * a single threshold cannot describe it: the tunic is dark and the legs are
 * skin, the arms touch the torso at the chest and hang clear of it at the
 * waist, and the two legs have a gap between them that a run started at the
 * centre line falls straight into. So the chest, waist and hip are measured on
 * the GARMENT, and the thigh on the outer edge of each leg, found by walking
 * outward from a point inside it.
 */
async function drawnHalfWidth(page: Page, region: string, v: number): Promise<number> {
  return page.evaluate(({ atV, forRegion, limit }) => {
    const canvas = document.querySelector('[data-testid="body-sim-canvas"]');
    if (!(canvas instanceof HTMLCanvasElement)) return -1;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return -1;
    const y = Math.round(atV * canvas.height);
    const data = ctx.getImageData(0, y, canvas.width, 1).data;
    const lum = (x: number): number => 0.299 * (data[x * 4] ?? 0)
      + 0.587 * (data[x * 4 + 1] ?? 0) + 0.114 * (data[x * 4 + 2] ?? 0);

    if (forRegion === 'thigh') {
      let left = Math.round(canvas.width * 0.45);
      while (left > 0 && lum(left - 1) < 205) left -= 1;
      let right = Math.round(canvas.width * 0.55);
      while (right < canvas.width - 1 && lum(right + 1) < 205) right += 1;
      return ((right - left) / 2) / canvas.width;
    }
    let min = -1;
    let max = -1;
    for (let x = 0; x < canvas.width; x += 1) {
      if (lum(x) < limit) { if (min < 0) min = x; max = x; }
    }
    return min < 0 ? -1 : ((max - min) / 2) / canvas.width;
  }, { atV: v, forRegion: region, limit: TORSO_LIMIT });
}

/** A pixel is the TAPE's colour when it is within this RGB distance of the
 * accent the tape is painted in, at an alpha where the colour is legible. */
const TAPE_TOLERANCE = 12;

/**
 * How many pixels on one row of one canvas are the tape's colour, how close the
 * nearest pixel comes to it, and how much of the row is transparent.
 *
 * The tape is drawn in the page's own `--accent` (ActorBodySimulator reads it
 * from the page), so the colour is read from the page here too, never pinned.
 * This used to measure REDNESS, against an accent that was a strong red
 * (#b93c26). Update 3's Prompt 2b moved the accent to Prussian #1b3a5c
 * (a6969b0, PR #48), and the test went red on a correct picture — redness 3
 * against a floor of 90 — because it measured a colour rather than THE colour.
 * Nothing in the stand-in picture is near the accent: its darkest grey,
 * #333941, is 36 away, three times the tolerance.
 */
async function rowColour(
  page: Page, testId: string, v: number,
): Promise<{ tape: number; nearest: number; transparent: number }> {
  return page.evaluate(({ id, atV, tolerance }) => {
    const canvas = document.querySelector(`[data-testid="${id}"]`);
    if (!(canvas instanceof HTMLCanvasElement)) return { tape: -1, nearest: -1, transparent: -1 };
    const ctx = canvas.getContext('2d');
    if (ctx === null) return { tape: -1, nearest: -1, transparent: -1 };
    const raw = getComputedStyle(canvas).getPropertyValue('--accent').trim();
    const hex = /^#([0-9a-f]{6})$/i.exec(raw)?.[1];
    if (hex === undefined) return { tape: -1, nearest: -1, transparent: -1 };
    const accent = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const y = Math.round(atV * canvas.height);
    const data = ctx.getImageData(0, y, canvas.width, 1).data;
    let tape = 0;
    let nearest = Number.POSITIVE_INFINITY;
    let transparent = 0;
    for (let x = 0; x < canvas.width; x += 1) {
      const alpha = data[x * 4 + 3] ?? 0;
      if (alpha === 0) { transparent += 1; continue; }
      // Below half opacity an un-premultiplied colour is too rounded to read.
      if (alpha < 128) continue;
      const d = Math.hypot(
        (data[x * 4] ?? 0) - (accent[0] ?? 0),
        (data[x * 4 + 1] ?? 0) - (accent[1] ?? 0),
        (data[x * 4 + 2] ?? 0) - (accent[2] ?? 0),
      );
      if (d < nearest) nearest = d;
      if (d <= tolerance) tape += 1;
    }
    return { tape, nearest, transparent };
  }, { id: testId, atV: v, tolerance: TAPE_TOLERANCE });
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
    expect((await warp(page)).bands.find((b) => b.region === 'chest')?.ratio).toBeCloseTo(girthFactors('chest', 90, 105).width, 2);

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
      expect(after.bands.find((b) => b.region === region)?.ratio).toBeCloseTo(girthFactors(region, from, to).width, 2);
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
   * ── LIVE BODY NEVER WRITES (Update 5, Prompt 14g) ──
   *
   * This test used to assert the opposite: that moving a slider moved the
   * table, the croquis and — after a reload — the database. That write-through
   * is gone, because a slider dragged to preview a larger actor was quietly
   * changing the actor on the printed sheet. So this is verified by what became
   * IMPOSSIBLE, not by timing: the measurement's own live state (the table row,
   * which the old path updated in the same render as the slider) does not move,
   * no PATCH is sent, and the stored value comes back from a reload unchanged.
   *
   * Body-simulation work requested by techcodie (Update 5, Prompt 14).
   */
  test('moving a slider moves the projection only: no PATCH, and the stored value survives a reload', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-no-write');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    const id = new URL(page.url()).pathname.split('/').pop() ?? '';

    const patches: string[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && r.url().includes('/poms/')) patches.push(r.url()); });

    await setRegion(page, 'chest', 108);
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', '108.00');
    expect((await warp(page)).bands.find((b) => b.region === 'chest')?.ratio)
      .toBeCloseTo(girthFactors('chest', 90, 108).width, 2);
    /* The measurement did not move: the old path changed this row in the same
       render as the slider. */
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-body-cm', '90.00');
    await expect(page.getByTestId('body-sim-save')).toBeEnabled();
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.getByTestId('bodysim-callout-chest')).toHaveAttribute('data-region-value', '90');

    await page.reload();
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-body-cm', '90.00');
    expect(patches, 'a slider sent a PATCH').toEqual([]);

    const read = await page.request.get(`/api/measurement-specs/${id}`);
    expect(read.ok()).toBe(true);
    const chest = ((await read.json()) as { poms: { bodyRegion: string | null; baseValueCm: number; valueSource: string | null }[] })
      .poms.filter((p) => p.bodyRegion === 'chest');
    expect(chest).toHaveLength(1);
    expect(chest[0]).toMatchObject({ baseValueCm: 90, valueSource: 'typed' });
  });

  /**
   * ── "SAVE THESE AS THE MEASUREMENTS" IS THE ONE WRITE, AND IT SAYS WHAT IT IS ──
   *
   * Exactly one PATCH for one moved slider, carrying `valueSource:
   * 'projection'`; the stored row says so; and the printed sheet marks that
   * row "From a projection, not measured" while the untouched rows keep their
   * own source. Rows are found by their id, never by position.
   */
  test('Save writes exactly one PATCH, recorded as a projection, and the sheet says so', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-save');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    const id = new URL(page.url()).pathname.split('/').pop() ?? '';

    await expect(page.getByTestId('body-sim-save')).toBeDisabled();
    await setRegion(page, 'chest', 104);
    await expect(page.getByTestId('body-sim-save')).toBeEnabled();

    const patches: { url: string; body: string }[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PATCH' && r.url().includes('/poms/')) patches.push({ url: r.url(), body: r.postData() ?? '' });
    });
    /* Every write of one Save leaves in one batch, so by the time its response
       is back, every request it was going to make has been made. */
    const saved = page.waitForResponse((r) => r.url().includes('/poms/')
      && r.request().method() === 'PATCH' && r.status() === 200);
    await page.getByTestId('body-sim-save').click();
    await saved;
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-body-cm', '104.00');
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', '104.00');
    await expect(page.getByTestId('body-sim-save')).toBeDisabled();
    await page.reload();
    expect(patches).toHaveLength(1);
    expect(JSON.parse(patches[0]?.body ?? '{}')).toEqual({ baseValueCm: 104, valueSource: 'projection' });

    const read = await page.request.get(`/api/measurement-specs/${id}`);
    const poms = ((await read.json()) as { poms: { id: string; bodyRegion: string | null; baseValueCm: number; valueSource: string | null }[] }).poms;
    const chest = poms.find((p) => p.bodyRegion === 'chest');
    const waist = poms.find((p) => p.bodyRegion === 'waist');
    expect(chest).toMatchObject({ baseValueCm: 104, valueSource: 'projection' });
    expect(waist).toMatchObject({ baseValueCm: 72, valueSource: 'typed' });

    await page.goto(`/measurements/specs/${id}/print`);
    const printedRows = page.locator('[data-testid="print-table"] tbody tr[data-pom-id]');
    await expect(printedRows).toHaveCount(poms.length);
    const sourceOf = (pomId: string) => page.locator(`tr[data-pom-id="${pomId}"] [data-testid^="print-value-source-"]`);
    await expect(sourceOf(chest?.id ?? '')).toHaveText('From a projection, not measured');
    await expect(sourceOf(chest?.id ?? '')).toHaveAttribute('data-source', 'projection');
    await expect(sourceOf(waist?.id ?? '')).toHaveText('Typed');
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
   * ── ONE NAME PER MODE ──
   *
   * The split view's badge read "SIMULATION" while the control directly under
   * it called the same state "Changed", both on screen at once. "Simulation"
   * is the internal key, and it is already spoken for: the workspace mode
   * called `simulation` is labelled "Fitting". So the word named two different
   * things on one page, and neither was what the user had just clicked.
   *
   * The badge is painted into the canvas and cannot be read as text, so this
   * asserts the vocabulary at the control. That holds the pair together,
   * because both now read the same record — the badge is that label
   * upper-cased, and there is no second place left to change.
   */
  test('the comparison modes are named once, and the badge cannot drift from them',
    async ({ page, context }) => {
      const org = await seedOrg('bodyphoto-mode-names');
      await useSession(context, org);
      await actorRig(page, org);
      await openBody(page);

      for (const [mode, label] of [
        ['original', 'Original'], ['simulation', 'Changed'], ['split', 'Split'],
      ] as const) {
        await expect(page.getByTestId(`body-sim-mode-${mode}`)).toHaveText(label);
      }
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
  /**
   * ── THE DRAWING AND THE CONSTANTS HAVE TO AGREE, AND NOTHING ELSE CHECKS IT ──
   *
   * With no photograph uploaded the bands come from DEFAULT_BANDS, and the
   * stand-in figure is drawn to pass through exactly those half-widths. Two
   * files, in two languages, describing one silhouette.
   *
   * They did not. The first stand-in, `reference-front.svg` (since replaced by
   * the neutral `stand-in-mannequin.svg`, which keeps its outlines), carried the half-widths as a COMMENT
   * and its torso, written as a chain of relative curves, actually ran
   * 103 → 109 → 110 where the comment said 97 → 81 → 99: a figure with no
   * waist, six pixels wider at the waist than at the chest. Every test in this
   * file passed against it, because every one of them compares the drawing to
   * ITSELF — before against after — and a wrong silhouette is wrong in both.
   *
   * So this compares the drawing to the MODEL. It is the only assertion here
   * that can fail because somebody edited a picture, and the only one that can
   * fail because somebody retuned a constant without looking at the figure.
   */
  test('the stand-in figure is drawn where the default bands say the body is', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodyphoto-geometry');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    await page.getByTestId('body-sim-mode-original').click();
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-mode', 'original');

    const bands = (await warp(page)).bands;
    expect(bands.length, 'no bands to check the figure against').toBeGreaterThan(3);
    for (const band of bands) {
      const drawn = await drawnHalfWidth(page, band.region, band.y);
      expect(drawn, `nothing was drawn at ${band.region} height`).toBeGreaterThan(0.02);
      expect(
        Math.abs(drawn - band.halfWidth),
        `the ${band.region} band is ${band.halfWidth} wide and the figure is `
        + `${drawn.toFixed(4)} there — the drawing and DEFAULT_BANDS disagree`,
      ).toBeLessThan(0.008);
    }
  });

  /**
   * ── THE PICTURE IS WIDENED IN PROPORTION, NOT MERELY WIDENED ──
   *
   * "wider than before" is satisfied by a projection that moves everything one
   * pixel whatever it was asked for, and a demonstration surface is exactly
   * where that would go unnoticed — the slider would still read 105 and the
   * body would still have moved. So the claim asserted here is the one the
   * model actually makes: the drawn body scales BY THE RATIO OF THE
   * MEASUREMENT, and a projection that saturates, clamps or flattens fails.
   */
  test('the drawn body widens by the ratio the measurement moved', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-proportion');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    for (const [region, from, to] of [
      ['chest', 90, 105], ['waist', 72, 84], ['hip', 96, 108],
    ] as const) {
      const v = (await warp(page)).bands.find((b) => b.region === region)?.y ?? 0.3;
      const before = await drawnHalfWidth(page, region, v);
      expect(before, `nothing drawn at ${region}`).toBeGreaterThan(0.02);

      await setRegion(page, region, to);
      const after = await drawnHalfWidth(page, region, v);
      const drawnRatio = after / before;
      /* What the model says the FRONT widens by — not the circumference
         ratio: a 90 -> 105 chest is 1.167x round and 1.111x across. */
      const asked = girthFactors(region, from, to).width;
      expect(
        Math.abs(drawnRatio - asked),
        `${region} ${from}→${to} widens the front ${asked.toFixed(3)}× and the figure grew `
        + `${drawnRatio.toFixed(3)}×`,
      ).toBeLessThan(0.04);

      await setRegion(page, region, from);
    }
  });

  /**
   * ── THE TAPE GUIDES ARE NEVER PART OF THE PICTURE ──
   *
   * Every pixel assertion in this file thresholds the picture canvas to find
   * the body. Draw the tape onto that canvas and the tape becomes the body: a
   * line spanning the torso is measured AS the torso, and — worse — the dashed
   * mark left at the ORIGINAL edge holds the measured span open, so a
   * projection that correctly widened the chest reports that it did not.
   *
   * The guides therefore live on a second canvas over the top. This is what
   * stops that being quietly undone, and it is stated in colour because colour
   * is what separates the two: the tape is painted in the accent, read from the
   * page, and nothing in the picture itself comes near it.
   */
  test('the guides are drawn over the picture and never onto it', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-guides');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    await setRegion(page, 'chest', 105);

    const chestV = (await warp(page)).bands.find((b) => b.region === 'chest')?.y ?? 0.285;
    const picture = await rowColour(page, 'body-sim-canvas', chestV);
    const guides = await rowColour(page, 'body-sim-guides', chestV);

    expect(guides.tape, 'no tape was drawn on the guide canvas at all — or the accent could not be read')
      .toBeGreaterThan(0);
    expect(guides.transparent, 'the guide canvas is painting over the picture rather than annotating it')
      .toBeGreaterThan(0);
    expect(picture.tape, `a guide was drawn onto the canvas the assertions measure (nearest ${picture.nearest.toFixed(1)} to the accent)`)
      .toBe(0);
    expect(picture.transparent, 'the picture canvas has holes in it').toBe(0);
  });

  /**
   * WITH NO PHOTOGRAPH, THE SURFACE SAYS SO. A drawing presented as a
   * photograph is the prototype's stock-photo failure with an extra step, and
   * the point of a projection surface is that nobody can mistake what they are
   * looking at.
   */
  test('a stand-in figure is labelled a stand-in', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-standin');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    await expect(page.getByTestId('body-simulator'))
      .toContainText('No actor photograph uploaded');
  });
  /**
   * ── THE SELECTED COMPARISON BUTTON STAYS READABLE UNDER THE POINTER ──
   *
   * `.actorws__seg:hover:not(:disabled)` is (0,3,0) and `.actorws__seg.is-active`
   * is (0,2,0), so hovering the SELECTED segment painted `var(--ink)` text onto
   * the `var(--ink)` background the active rule had just applied. Ink on ink.
   * The label was in the DOM, correct, announced to a screen reader, and
   * invisible to everybody else — and it was the segment the user had that
   * moment clicked, with the pointer still resting on it.
   *
   * Nothing could have caught it by reading the DOM, and no text assertion
   * anywhere in this suite would have gone red: `toHaveText` passes on white
   * text and on invisible text alike. So the claim is made in CONTRAST, which
   * is the only form in which it is false when the defect is present.
   */
  test('the selected comparison button is readable while the pointer is on it', async ({
    page, context,
  }) => {
    const org = await seedOrg('bodyphoto-contrast');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    for (const mode of ['original', 'simulation', 'split'] as const) {
      const button = page.getByTestId(`body-sim-mode-${mode}`);
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await button.hover();

      const ratio = await button.evaluate((el) => {
        const parse = (value: string): number[] => (value.match(/[\d.]+/g) ?? [])
          .slice(0, 3).map(Number);
        const relative = (rgb: number[]): number => {
          const [r, g, b] = rgb.map((c) => {
            const v = c / 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
        };
        const style = getComputedStyle(el);
        const fore = relative(parse(style.color));
        const back = relative(parse(style.backgroundColor));
        return (Math.max(fore, back) + 0.05) / (Math.min(fore, back) + 0.05);
      });

      /* 1.0 is the two colours being identical, which is exactly the defect.
         4.5 is the ordinary bar for body text and this label is smaller than
         that, so passing it is the least this control should manage. */
      expect(ratio, `the selected ${mode} button is ${ratio.toFixed(2)}:1 against its own `
        + 'background while hovered — its label is unreadable')
        .toBeGreaterThan(4.5);
    }
  });
  /**
   * ── A PRESET IS THE SLIDERS MOVED TOGETHER, AND WRITES NOTHING (14g) ──
   *
   * It used to write the measurement itself. Like the sliders, it now moves
   * the projection only: the picture follows, the table does not, and no PATCH
   * is sent. The projection is held by the editor, so a trip to the Fitting tab
   * and back keeps it.
   *
   * And the property the implementation was designed around still holds: a
   * preset scales the REFERENCE, never the current value, so pressing it twice
   * lands in the same place. A compounding preset is a control that does
   * something different every time you use it, which is not a preset.
   */
  test('a preset moves the projection, not the measurement, and does not compound', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-presets');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    const patches: string[] = [];
    page.on('request', (r) => { if (r.method() === 'PATCH' && r.url().includes('/poms/')) patches.push(r.url()); });

    const chestV = (await warp(page)).bands.find((b) => b.region === 'chest')?.y ?? 0.285;
    const reference = await drawnHalfWidth(page, 'chest', chestV);

    await page.getByTestId('body-sim-preset-larger').click();
    await expect.poll(async () => page.getByTestId('body-sim-value-chest').getAttribute('data-cm'))
      .not.toBe('90.00');
    const once = await page.getByTestId('body-sim-value-chest').getAttribute('data-cm');
    const drawnOnce = await drawnHalfWidth(page, 'chest', chestV);
    expect(drawnOnce, 'the preset changed a number without changing the picture')
      .toBeGreaterThan(reference);

    /* NOT the measurement: the table is the stored row, and it has not moved. */
    await page.getByTestId('actor-mode-simulation').click();
    await expect(page.locator('[data-row-key="AB"]')).toHaveAttribute('data-body-cm', '90.00');
    await openBody(page);
    await expect(page.getByTestId('body-sim-value-chest')).toHaveAttribute('data-cm', once ?? '');

    await page.getByTestId('body-sim-preset-larger').click();
    await page.waitForTimeout(300);
    expect(
      await page.getByTestId('body-sim-value-chest').getAttribute('data-cm'),
      'pressing Larger twice compounded — a preset must scale the reference, not the current value',
    ).toBe(once);

    await page.getByTestId('body-sim-preset-reference').click();
    await expect.poll(async () => page.getByTestId('body-sim-value-chest').getAttribute('data-cm'))
      .toBe('90.00');
    expect(await drawnHalfWidth(page, 'chest', chestV)).toBe(reference);
    await expect(page.getByTestId('body-sim-save')).toBeDisabled();
    expect(patches, 'a preset sent a PATCH').toEqual([]);
  });

  /**
   * ── THE SUMMARY IS THE SAME FACT AS THE SLIDER, OR IT IS A SECOND OPINION ──
   *
   * "Body changes" restates every moved measurement in a second place on the
   * same screen. This file's own subject is a surface that once showed one
   * number while the picture came from another, so a panel that recomputes a
   * reading is exactly the shape that has to be held to the original.
   */
  test('the body-changes summary says what the sliders say', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-summary');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);

    await expect(page.getByTestId('body-sim-changes')).toHaveCount(0);

    for (const [region, cm] of [['chest', 101], ['hip', 90]] as const) {
      await setRegion(page, region, cm);
    }
    await expect(page.getByTestId('body-sim-changes')).toBeVisible();

    /* Only what moved. A row for an untouched measurement would be a change
       the body has not made. */
    await expect(page.getByTestId('body-sim-change-waist')).toHaveCount(0);
    await expect(page.getByTestId('body-sim-change-chest'))
      .toContainText('90cm → 101cm');
    await expect(page.getByTestId('body-sim-change-chest')).toContainText('+11cm');
    /* Down as well as up — a summary that only knows how to say "+" would read
       a slimmer actor as a larger one. */
    await expect(page.getByTestId('body-sim-change-hip')).toContainText('96cm → 90cm');
    await expect(page.getByTestId('body-sim-change-hip')).toContainText('−6cm');
  });

  /**
   * ── TEXT THAT IS PRESENT, CORRECT, AND UNREADABLE ──
   *
   * This surface renders inside `.actorws__frame`, which sets `line-height: 0`
   * so a photograph sits flush in its box. It is INHERITED, so every element
   * here that did not set its own line height got zero-tall lines: the Body
   * changes rows stacked on top of one another at 4px each and the section
   * headings were clipped to nothing.
   *
   * Every text assertion in this suite passed against that. `toContainText`
   * reads the DOM, and the DOM was perfect — the words were there, in the right
   * order, saying the right thing, in a box four pixels tall. Only a measured
   * BOX catches it, which is why this test asks for a height rather than for
   * words.
   */
  test('the summary rows are actually tall enough to read', async ({ page, context }) => {
    const org = await seedOrg('bodyphoto-legible');
    await useSession(context, org);
    await actorRig(page, org);
    await openBody(page);
    await setRegion(page, 'chest', 101);

    for (const id of ['body-sim-change-chest', 'body-sim-changes']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} has no box at all`).not.toBeNull();
      expect(box?.height ?? 0, `${id} is ${box?.height ?? 0}px tall — its text is collapsed`)
        .toBeGreaterThan(11);
    }
    const heading = page.getByTestId('body-sim-changes').getByRole('heading', { level: 5 });
    const hb = await heading.boundingBox();
    expect(hb?.height ?? 0, 'the "Body changes" heading is collapsed to nothing')
      .toBeGreaterThan(8);
  });
});

/*
 * ── A SIGNED PHOTO LINK EXPIRES; THE PHOTO MUST NOT ──
 *
 * An uploaded photograph is served from a link that is valid for sixty
 * seconds (apps/api/src/storage.ts). A surface opened later used to ask for it
 * again, get a 403, and show "could not be displayed" in place of the actor.
 * The waits below are real time on purpose: the expiry is the SERVER's, and no
 * clock in the browser can make it happen early. Two surfaces load the photo
 * two different ways — the Body tab through an <img>, Live Body through a
 * canvas — so each is opened after its own expired minute.
 */
const EXPIRY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAF0lEQVQIW2P8z8DwnwEJMDGgAYIC'
  + 'BAAA6QUDAAlIvNAAAAAASUVORK5CYII=',
  'base64',
);

test.describe('the actor photo outlives its signed link', () => {
  test('the Body tab and Live Body still show the photo after the link expires', async ({ page, context }) => {
    test.setTimeout(240_000);
    const org = await seedOrg('bodyphoto-expiry');
    await useSession(context, org);
    await actorRig(page, org);

    await page.getByTestId('actor-mode-photo').click();
    await page.getByTestId('actor-photo-input-front').setInputFiles({
      name: 'front.png', mimeType: 'image/png', buffer: EXPIRY_PNG,
    });
    await expect(page.getByTestId('actor-image')).toBeVisible();

    /* Past the link's minute, then the Body tab: its <img> is new, so it asks. */
    await page.waitForTimeout(65_000);
    await page.getByTestId('actor-mode-points').click();
    const bodyImage = page.getByTestId('body-point-frame').locator('img').first();
    await expect.poll(
      async () => bodyImage.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0),
      { timeout: 20_000 },
    ).toBe(true);

    /* Past another minute, then Live Body: a canvas drawn from a fresh Image. */
    await page.waitForTimeout(65_000);
    await openBody(page);
    await expect(page.getByTestId('body-sim-canvas')).toBeVisible();
    await expect(page.getByTestId('body-sim-no-image')).toHaveCount(0);
  });
});
