/**
 * ══ THE SAME ACTOR, FROM BEHIND ══
 *
 * The Back view used to be the body model alone. With a back photograph on the
 * specification it is the actor's back photograph with the back body drawn
 * over it — one frame, one set of measurements, one set of landmarks — and
 * Live Body and Reference follow the same Front/Back choice.
 *
 * ── HOW A TEST TELLS THE TWO PHOTOGRAPHS APART ──
 *
 * By IDENTITY, never by a label, a position or a URL. The two uploads differ in
 * pixel size (40×60 and 44×66: the same 2:3 shape, so the frame is comparable)
 * and in colour (red and blue). An <img> is checked by its natural size and a
 * canvas by the colour it drew, so a Back still showing the front photograph
 * reads 40 wide, or red, and fails.
 */
import { deflateSync } from 'node:zlib';

import { test, expect, type Locator, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

/* ── Two photographs, built here rather than committed ── */

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

interface Photo { name: string; w: number; h: number; rgb: readonly [number, number, number] }

/** A solid 8-bit RGB PNG. */
function png(p: Photo): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(p.w, 0);
  header.writeUInt32BE(p.h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + p.w * 3);
  for (let x = 0; x < p.w; x += 1) {
    row[1 + x * 3] = p.rgb[0];
    row[2 + x * 3] = p.rgb[1];
    row[3 + x * 3] = p.rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: p.h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const FRONT: Photo = { name: 'front.png', w: 40, h: 60, rgb: [200, 40, 40] };
const BACK: Photo = { name: 'back.png', w: 44, h: 66, rgb: [40, 60, 200] };
const upload = (p: Photo) => ({ name: p.name, mimeType: 'image/png', buffer: png(p) });

/* ── The specification: an actor with the girths Live Body moves ── */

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

/** A character specification carrying chest, waist and hip, with each
 * photograph uploaded on its own side of the Photo tab. */
async function rig(page: Page, org: Seeded, photos: readonly (readonly ['front' | 'back', Photo])[]): Promise<void> {
  const actor = await seedCharacter(org);
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Front and back photographs');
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

  await page.getByTestId('actor-mode-photo').click();
  for (const [side, photo] of photos) {
    await page.getByTestId(`actor-view-${side}`).click();
    await expect(page.getByTestId(`actor-view-${side}`)).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId(`actor-photo-input-${side}`).setInputFiles(upload(photo));
    await expect.poll(() => natural(page.getByTestId('actor-image'))).toBe(photo.w);
  }
}

/** An image's natural width once it has decoded; -1 before, which no
 * photograph here has, so a read that lands early can never pass. */
async function natural(img: Locator): Promise<number> {
  return img.evaluate((i: HTMLImageElement) => (i.complete && i.naturalWidth > 0 ? i.naturalWidth : -1));
}

/** How many pictures in the frame a person can actually see. */
async function visibleImages(frame: Locator): Promise<number> {
  return frame.locator('img').evaluateAll((els) => els.filter((e) => {
    const r = e.getBoundingClientRect();
    return getComputedStyle(e).visibility === 'visible' && r.width > 0 && r.height > 0;
  }).length);
}

interface BodyModel { view: string; measured: Record<string, number> }
interface PointsModel { view: string; custom: { id: string; label: string }[] }
interface CurvesModel { handles: { id: string }[] }

async function attr<T>(page: Page, name: string): Promise<T> {
  const raw = await page.getByTestId('body-point-canvas').getAttribute(name);
  if (raw === null) throw new Error(`no ${name}`);
  return JSON.parse(raw) as T;
}

/** Switch the Body tab's view and wait until the frame says it is that view. */
async function bodyView(page: Page, v: 'front' | 'back'): Promise<void> {
  await page.getByTestId(`body-view-${v}`).click();
  await expect(page.getByTestId(`body-view-${v}`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-view', v);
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
  return { x: box.x + at.x * box.width, y: box.y + at.y * box.height };
}

/* ── Live Body's canvas ── */

async function warpRatio(page: Page, region: string): Promise<number> {
  const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
  const w = JSON.parse(raw ?? '{"bands":[]}') as { bands: { region: string; ratio: number }[] };
  return w.bands.find((b) => b.region === region)?.ratio ?? -1;
}

/** One pixel of the drawn picture, at a fraction of the canvas. */
async function colourAt(page: Page, fx: number, fy: number): Promise<number[]> {
  return page.evaluate(({ x, y }) => {
    const c = document.querySelector('[data-testid="body-sim-canvas"]');
    if (!(c instanceof HTMLCanvasElement) || c.width === 0) return [-1, -1, -1];
    const ctx = c.getContext('2d');
    if (ctx === null) return [-1, -1, -1];
    const d = ctx.getImageData(Math.round(x * (c.width - 1)), Math.round(y * (c.height - 1)), 1, 1).data;
    return [d[0] ?? -1, d[1] ?? -1, d[2] ?? -1];
  }, { x: fx, y: fy });
}

/** Whether a pixel is one photograph's colour — within a margin for colour
 * management, and far from the other's: the two differ by 160 in red and blue. */
function isPhoto(px: number[], p: Photo): boolean {
  return p.rgb.every((v, i) => Math.abs((px[i] ?? -1000) - v) < 30);
}

/** The stand-in mannequin's own ground (#f6f2ec to #e2dad0): light in every channel. */
function standInGround(px: number[]): boolean {
  return px.length === 3 && px.every((v) => v > 190);
}

test.describe('the back photograph of the same actor', () => {
  test('Back shows the back photograph under the back body, Front the front, and switching never moves the body', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('back-photo-switch');
    await useSession(context, org);
    await rig(page, org, [['front', FRONT], ['back', BACK]]);

    /* The Photo tab keeps one photograph per side of the same specification. */
    await page.getByTestId('actor-view-back').click();
    await expect.poll(() => natural(page.getByTestId('actor-image'))).toBe(BACK.w);
    await page.getByTestId('actor-view-front').click();
    await expect.poll(() => natural(page.getByTestId('actor-image'))).toBe(FRONT.w);

    await page.getByTestId('actor-mode-points').click();
    const frame = page.getByTestId('body-point-frame');
    const frontImg = frame.locator('img.actorws__image');
    await expect(frame).toHaveAttribute('data-view', 'front');
    await expect(frame).toHaveAttribute('data-photo', 'front');
    await expect.poll(() => natural(frontImg)).toBe(FRONT.w);
    await expect(frontImg).toHaveCSS('visibility', 'visible');
    await expect(page.getByTestId('body-back-photo')).toHaveCount(0);
    const frontBox = await frame.boundingBox();
    expect(frontBox?.width ?? 0).toBeGreaterThan(200);

    /* FRONT → BACK: the back photograph, and only it. A Back still showing the
       front photograph reads 40 wide here, not 44. */
    await bodyView(page, 'back');
    await expect(frame).toHaveAttribute('data-photo', 'back');
    const backImg = page.getByTestId('body-back-photo');
    await expect(backImg).toBeVisible();
    await expect.poll(() => natural(backImg)).toBe(BACK.w);
    await expect(frontImg).toHaveCSS('visibility', 'hidden');
    await expect.poll(() => visibleImages(frame)).toBe(1);
    /* No layout jump: the front still sizes the frame. */
    expect(await frame.boundingBox()).toEqual(frontBox);

    /* The photograph did not replace the digital back body. */
    await expect(page.getByTestId('body-back-neck')).toBeAttached();
    await expect(page.getByTestId('body-back-head')).toBeAttached();
    await expect.poll(async () => (await attr<BodyModel>(page, 'data-body')).view).toBe('back');
    await expect.poll(async () => (await attr<BodyModel>(page, 'data-body')).measured['waist'] ?? -1)
      .toBeCloseTo(72, 1);
    await expect(page.getByTestId('body-back-note')).toContainText(/back photograph/i);

    /* BACK → FRONT: nothing of the back is left behind. */
    await bodyView(page, 'front');
    await expect(frame).toHaveAttribute('data-photo', 'front');
    await expect(page.getByTestId('body-back-photo')).toHaveCount(0);
    await expect(frontImg).toHaveCSS('visibility', 'visible');
    await expect.poll(() => visibleImages(frame)).toBe(1);
    expect(await frame.boundingBox()).toEqual(frontBox);

    /* ONE Front/Back: Back chosen on the body is Back on the Photo tab too. */
    await bodyView(page, 'back');
    await page.getByTestId('actor-mode-photo').click();
    await expect(page.getByTestId('actor-view-back')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => natural(page.getByTestId('actor-image'))).toBe(BACK.w);
  });

  test('Live Body draws the back photograph on Back, Split included, and a measurement moves it', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('back-photo-live');
    await useSession(context, org);
    await rig(page, org, [['front', FRONT], ['back', BACK]]);

    await page.getByTestId('actor-mode-body').click();
    await page.getByTestId('actor-view-back').click();
    await expect(page.getByTestId('body-simulator')).toHaveAttribute('data-view', 'back');
    await expect(page.getByTestId('body-sim-canvas')).toBeVisible();
    await expect(page.getByTestId('body-sim-standin')).toHaveCount(0);

    /* The untouched picture, by colour: blue on Back, red on Front, blue again. */
    await page.getByTestId('body-sim-mode-original').click();
    await expect.poll(async () => isPhoto(await colourAt(page, 0.5, 0.15), BACK)).toBe(true);
    await page.getByTestId('actor-view-front').click();
    await expect(page.getByTestId('body-simulator')).toHaveAttribute('data-view', 'front');
    await expect.poll(async () => isPhoto(await colourAt(page, 0.5, 0.15), FRONT)).toBe(true);
    await page.getByTestId('actor-view-back').click();
    await expect.poll(async () => isPhoto(await colourAt(page, 0.5, 0.15), BACK)).toBe(true);

    /* Split is the same control on the back, over the back photograph. */
    await page.getByTestId('body-sim-mode-split').click();
    await expect(page.getByTestId('body-sim-canvas')).toHaveAttribute('data-mode', 'split');
    await expect.poll(async () => isPhoto(await colourAt(page, 0.5, 0.1), BACK)).toBe(true);

    /* The same measurement-driven warp: a wider waist widens the back's waist. */
    await expect.poll(() => warpRatio(page, 'waist')).toBeCloseTo(1, 2);
    await page.getByTestId('body-sim-slider-waist').fill('90');
    await expect.poll(async () => page.getByTestId('body-sim-value-waist').getAttribute('data-cm')).toBe('90.00');
    await expect.poll(() => warpRatio(page, 'waist')).toBeGreaterThan(1.05);

    /* And once saved it is ONE measurement: the Body tab's back body reads the
       same waist, still over the back photograph. Live Body's slider moves the
       projection only (Update 5, Prompt 14g), so the save is what makes it the
       measurement. */
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && r.request().method() === 'PATCH' && r.status() === 200),
      page.getByTestId('body-sim-save').click(),
    ]);
    await page.getByTestId('actor-mode-points').click();
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-view', 'back');
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-photo', 'back');
    await expect.poll(async () => (await attr<BodyModel>(page, 'data-body')).measured['waist'] ?? -1)
      .toBeCloseTo(90, 1);
  });

  test('with no back photograph, Back is the drawn body and Live Body a stand-in — never the front photograph', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('back-photo-none');
    await useSession(context, org);
    await rig(page, org, [['front', FRONT]]);

    await page.getByTestId('actor-mode-points').click();
    await bodyView(page, 'back');
    const frame = page.getByTestId('body-point-frame');
    await expect(frame).toHaveAttribute('data-photo', 'none');
    await expect(page.getByTestId('body-back-photo')).toHaveCount(0);
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'hidden');
    await expect(page.getByTestId('body-back-note')).toContainText(/no back reference photograph/i);

    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toHaveAttribute('data-view', 'back');
    await expect(page.getByTestId('body-sim-standin')).toContainText(/no back photograph/i);
    await expect(page.getByTestId('body-sim-canvas')).toBeVisible();
    await page.getByTestId('body-sim-mode-original').click();

    /* The check can see the front photograph when it IS the picture — so the
       absence below is a real absence, not a sampler that sees nothing. */
    await page.getByTestId('actor-view-front').click();
    await expect.poll(async () => isPhoto(await colourAt(page, 0.5, 0.15), FRONT)).toBe(true);
    /* The wait below refuses the front photograph: at the frame's edge it is red, never the stand-in's light ground. */
    expect(standInGround(await colourAt(page, 0.04, 0.3)), 'the front photograph passes for the stand-in').toBe(false);
    await page.getByTestId('actor-view-back').click();
    await expect(page.getByTestId('body-sim-standin')).toBeVisible();
    /* Wait for the stand-in to be DRAWN, not for a canvas: on the render that switches to Back the note is up while
       the canvas still holds the front photograph, until the stand-in image has loaded. Waiting only for "a pixel"
       let the reads below sample that old picture, and it went red on unrelated layout changes (the UI sweep,
       9 December 2026). The stand-in paints its own light ground (/actor-references/stand-in-mannequin.svg) where
       the simulator samples its background; the front photograph is red there and an undrawn canvas black. */
    await expect.poll(async () => standInGround(await colourAt(page, 0.04, 0.3))).toBe(true);
    for (const [fx, fy] of [[0.5, 0.15], [0.5, 0.5], [0.3, 0.3], [0.7, 0.7]] as const) {
      expect(isPhoto(await colourAt(page, fx, fy), FRONT), `front photograph at ${fx},${fy}`).toBe(false);
    }
  });

  test('on the Back, over the photograph: curves, a custom point and a body type all still work', async ({ page, context }) => {
    test.setTimeout(150_000);
    const org = await seedOrg('back-photo-tools');
    await useSession(context, org);
    await rig(page, org, [['front', FRONT], ['back', BACK]]);

    await page.getByTestId('actor-mode-points').click();
    await bodyView(page, 'back');
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-photo', 'back');

    /* A custom point placed on the back photograph belongs to the back only. */
    await page.getByTestId('body-point-tool-custom').click();
    await page.getByTestId('custom-point-name').fill('Back pocket');
    await page.getByTestId('custom-point-add').click();
    await expect(page.getByTestId('custom-point-placing')).toBeVisible();
    const at = await onScreen(page, { x: 0.43, y: 0.55 });
    await page.mouse.click(at.x, at.y);
    await expect(page.getByTestId('custom-point-placing')).toHaveCount(0);
    await expect.poll(async () => (await attr<PointsModel>(page, 'data-points')).custom.map((c) => c.label))
      .toContain('Back pocket');
    const pocket = (await attr<PointsModel>(page, 'data-points')).custom.find((c) => c.label === 'Back pocket');
    expect(pocket).toBeDefined();

    /* The back's curves, over the photograph — and the custom point is not one
       of their handles. The front-only contour is not offered here. */
    await page.getByTestId('body-point-tool-curve').click();
    await expect(page.getByTestId('body-curve-bar')).toBeVisible();
    await expect(page.getByTestId('body-curve-seat-line-left')).toBeVisible();
    await expect(page.getByTestId('body-curve-under-bust-line-left')).toHaveCount(0);
    await expect(page.getByTestId('body-back-photo')).toBeVisible();
    const handles = (await attr<CurvesModel>(page, 'data-curves')).handles;
    expect(handles.length).toBeGreaterThan(0);
    expect(handles.some((h) => h.id === pocket?.id)).toBe(false);

    await bodyView(page, 'front');
    await expect.poll(async () => (await attr<PointsModel>(page, 'data-points')).view).toBe('front');
    expect((await attr<PointsModel>(page, 'data-points')).custom.map((c) => c.label)).not.toContain('Back pocket');
    await bodyView(page, 'back');
    await expect.poll(async () => (await attr<PointsModel>(page, 'data-points')).custom.map((c) => c.label))
      .toContain('Back pocket');

    /* A body type changes the body — and the BACK photograph is redrawn to it,
       never the front one. The photograph itself is untouched: the <img> still
       holds it, covered by its projection. */
    await page.getByTestId('body-point-tool-measure').click();
    await page.getByTestId('body-type-select').selectOption('plus-size');
    await expect(page.getByTestId('body-type-confirm')).toBeVisible();
    await page.getByTestId('body-type-apply').click();
    await expect(page.getByTestId('body-type')).toHaveAttribute('data-body-type', 'plus-size');
    await expect.poll(async () => (await attr<BodyModel>(page, 'data-body')).measured['waist'] ?? 72)
      .toBeGreaterThan(80);
    await expect.poll(() => natural(page.getByTestId('body-back-photo'))).toBe(BACK.w);
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-photo', 'back');
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'true');
    await expect.poll(() => page.getByTestId('body-photo-projection').evaluate((c: HTMLCanvasElement) => {
      const ctx = c.getContext('2d');
      if (ctx === null || c.width === 0) return [-1, -1, -1];
      const d = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height * 0.15), 1, 1).data;
      return [d[0] ?? -1, d[1] ?? -1, d[2] ?? -1];
    }).then((px) => isPhoto(px, BACK))).toBe(true);
  });

  test('Reference keeps a front reference and a back reference, each with its own head region', async ({ page, context }) => {
    test.setTimeout(90_000);
    await useSession(context, await seedOrg('back-photo-reference'));
    await page.goto('/measurements/specs');
    await page.getByTestId('new-spec').click();
    await page.getByTestId('spec-name-input').fill('Two references');
    await Promise.all([
      page.waitForURL(/specs\/[0-9a-f-]+$/),
      page.getByTestId('create-spec').click(),
    ]);
    await page.getByTestId('actor-mode-reference').click();
    await expect(page.getByTestId('reference-side')).toHaveAttribute('data-side', 'front');
    await page.getByTestId('reference-input').setInputFiles(upload(FRONT));
    await expect.poll(() => natural(page.getByTestId('reference-image'))).toBe(FRONT.w);
    await expect(page.locator('.bodyref__face-name')).toHaveText('Face');

    /* Back: the front reference is not carried over. */
    await bodyView(page, 'back');
    await expect(page.getByTestId('reference-side')).toHaveAttribute('data-side', 'back');
    await expect(page.getByTestId('reference-empty')).toBeVisible();
    await expect(page.getByTestId('reference-image')).toHaveCount(0);
    await page.getByTestId('reference-input').setInputFiles(upload(BACK));
    await expect.poll(() => natural(page.getByTestId('reference-image'))).toBe(BACK.w);
    /* The back of the head is still outside every measurement, and says so. */
    await expect(page.getByTestId('reference-face-outline')).toBeVisible();
    await expect(page.locator('.bodyref__face-name')).toHaveText('Head');
    await expect(page.getByTestId('reference-caption')).toContainText(/back of the head, which no measurement uses/);

    /* Front again: its own reference, kept while the back was shown. */
    await bodyView(page, 'front');
    await expect.poll(() => natural(page.getByTestId('reference-image'))).toBe(FRONT.w);
    await expect(page.locator('.bodyref__face-name')).toHaveText('Face');
  });
});
