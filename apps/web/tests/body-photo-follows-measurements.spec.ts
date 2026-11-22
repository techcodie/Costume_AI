/**
 * ══ THE PHOTOGRAPH FOLLOWS THE MEASUREMENTS, WHEREVER THEY ARE EDITED ══
 *
 * The defect this pins: on the Body tab a chest taken from 92 to 110 widened
 * the drawn body and left the actor's photograph underneath it exactly as it
 * was — a plain `<img>` nothing redrew. And Live Body, which does redraw the
 * photograph, took its before-picture the first time IT was opened, so a
 * measurement edited on the Body tab first became the before-picture and every
 * ratio read 1.000. Both photographs stood still while the outline moved.
 *
 * ── READ OFF THE PICTURE, NOT OFF A NUMBER ──
 *
 * Every test here reads the drawn bitmap as well as the model: a projection
 * that published the right ratio and painted the old picture would pass a
 * model-only assertion. The figure is a PNG built below with a known torso
 * width, so the width the canvas SHOULD show is arithmetic rather than a
 * remembered reading.
 *
 * The order of the flow is the point. Nothing here opens Live Body before the
 * measurement is edited — that is the order a person uses, and the order the
 * existing Live Body test never tried.
 */
import { deflateSync } from 'node:zlib';

import { test, expect, type Page } from '@playwright/test';

import { girthFactors, type GirthKey } from '../lib/body-girth';
import postgres from 'postgres';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

test.use({ viewport: { width: 1400, height: 1400 } });

/* ── A photograph of a figure, built here rather than committed ── */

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

const W = 200;
const H = 450;
/** The torso's half-width, as a fraction of the image width — close to the
 * body model's own half-width at the chest, so the chest band covers it. */
const TORSO_HALF = 0.1;
/** The head's half-width. Above every band, so it must never move. */
const HEAD_HALF = 0.05;
const HEAD_V = 0.1;

type Rgb = readonly [number, number, number];
const GROUND: Rgb = [236, 236, 236];

/** A light ground, a head, and a torso-and-legs column in `ink`. */
function figure(ink: Rgb): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W, 0);
  header.writeUInt32BE(H, 4);
  header[8] = 8;
  header[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < H; y += 1) {
    const v = (y + 0.5) / H;
    const half = v >= 0.05 && v < 0.15 ? HEAD_HALF : v >= 0.17 && v < 0.92 ? TORSO_HALF : 0;
    const row = Buffer.alloc(1 + W * 3);
    for (let x = 0; x < W; x += 1) {
      const u = (x + 0.5) / W;
      const px = Math.abs(u - 0.5) < half ? ink : GROUND;
      row[1 + x * 3] = px[0];
      row[2 + x * 3] = px[1];
      row[3 + x * 3] = px[2];
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const FRONT_INK: Rgb = [150, 20, 20];
const BACK_INK: Rgb = [20, 30, 150];

/* ── The specification: stored shoulder, chest, waist and hip ── */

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

const STORED = { 'shoulder-width': 40, bust: 92, waist: 74, hip: 98 } as const;

/** The band ratio a girth change produces: the model's FRONT factor between
 * the two circumferences, which is what the engine widens the landmark by
 * and therefore what the projection reads. Not the circumference ratio. */
function wf(key: GirthKey, fromCm: number, toCm: number): number {
  return girthFactors(key, fromCm, toCm).width;
}

/** Stores the four measurements, uploads the photographs, and RELOADS — so
 * what the page starts from is the saved specification, as it is for anyone
 * opening an actor. */
async function rig(page: Page, org: Seeded, sides: readonly ('front' | 'back')[]): Promise<void> {
  const actor = await seedCharacter(org);
  await page.goto('/measurements/specs');
  await page.getByTestId('new-spec').click();
  await page.getByTestId('spec-name-input').fill('Photo follows measurements');
  await Promise.all([
    page.waitForURL(/specs\/[0-9a-f-]+$/),
    page.getByTestId('create-spec').click(),
  ]);
  await page.getByTestId('actor-mode-simulation').click();
  await page.getByTestId('spec-editor-character').selectOption(actor);
  await expect(page.getByTestId('mode-character')).toHaveAttribute('aria-pressed', 'true');

  const rows: [number, string, string, string, number][] = [
    [8, 'AB', 'Shoulder Width', 'shoulder', STORED['shoulder-width']],
    [12, 'CD', 'Chest Girth', 'chest', STORED.bust],
    [16, 'EF', 'Waist Girth', 'waist', STORED.waist],
    [20, 'GH', 'Hip Girth', 'hip', STORED.hip],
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
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/poms/') && !r.url().includes('/values/')
        && r.request().method() === 'PATCH'),
      page.getByTestId(`value-${key}`).fill(String(value)),
    ]);
  }

  await page.getByTestId('actor-mode-photo').click();
  for (const side of sides) {
    await page.getByTestId(`actor-view-${side}`).click();
    await expect(page.getByTestId(`actor-view-${side}`)).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId(`actor-photo-input-${side}`).setInputFiles({
      name: `${side}.png`, mimeType: 'image/png', buffer: figure(side === 'front' ? FRONT_INK : BACK_INK),
    });
    await expect.poll(() => page.getByTestId('actor-image').evaluate(
      (i: HTMLImageElement) => (i.complete ? i.naturalWidth : -1),
    )).toBe(W);
  }
  await page.reload();
  await expect(page.getByTestId('actor-mode-points')).toBeVisible();
}

async function openMeasure(page: Page, bust: number = STORED.bust): Promise<void> {
  await page.getByTestId('actor-mode-points').click();
  await page.getByTestId('body-point-tool-measure').click();
  await page.getByTestId('body-grid-unit-cm').click();
  await expect(page.getByTestId('body-measure-bar')).toBeVisible();
  /* The saved values have reached the panel — nothing below is typed over a
     field that is still empty. */
  await expect(page.getByTestId('body-measure-input-bust')).toHaveValue(String(bust));
}

async function setCm(page: Page, id: string, cm: number): Promise<void> {
  const field = page.getByTestId(`body-measure-input-${id}`);
  await field.fill(String(cm));
  await field.blur();
  await expect.poll(async () => {
    const raw = await page.getByTestId('body-point-canvas').getAttribute('data-body');
    return (JSON.parse(raw ?? '{"measured":{}}') as { measured: Record<string, number> }).measured[id] ?? -1;
  }).toBeCloseTo(cm, 1);
}

interface Band { region: string; y: number; halfWidth: number; ratio: number }

async function bodyBands(page: Page): Promise<Band[]> {
  const raw = await page.getByTestId('body-point-frame').getAttribute('data-warp');
  if (raw === null) throw new Error('the Body tab publishes no projection');
  return (JSON.parse(raw) as { bands: Band[] }).bands;
}

/** A band's ratio; -1 when the band is absent, which no assertion accepts. */
async function bodyRatio(page: Page, region: string): Promise<number> {
  return (await bodyBands(page)).find((b) => b.region === region)?.ratio ?? -1;
}

async function liveRatio(page: Page, region: string): Promise<number> {
  const raw = await page.getByTestId('body-sim-canvas').getAttribute('data-warp');
  const bands = (JSON.parse(raw ?? '{"bands":[]}') as { bands: Band[] }).bands;
  return bands.find((b) => b.region === region)?.ratio ?? -1;
}

/** The inked span across one row of a canvas, as a fraction of its width; -1
 * when the canvas is missing or has not been drawn. */
async function inkedSpan(page: Page, testId: string, v: number): Promise<number> {
  return page.evaluate(({ id, atV }) => {
    const c = document.querySelector(`[data-testid="${id}"]`);
    if (!(c instanceof HTMLCanvasElement) || c.width === 0) return -1;
    const ctx = c.getContext('2d');
    if (ctx === null) return -1;
    const data = ctx.getImageData(0, Math.round(atV * (c.height - 1)), c.width, 1).data;
    let min = -1;
    let max = -1;
    for (let x = 0; x < c.width; x += 1) {
      const i = x * 4;
      const lum = 0.299 * (data[i] ?? 255) + 0.587 * (data[i + 1] ?? 255) + 0.114 * (data[i + 2] ?? 255);
      if ((data[i + 3] ?? 0) > 0 && lum < 120) { if (min < 0) min = x; max = x; }
    }
    return min < 0 ? 0 : (max - min + 1) / c.width;
  }, { id: testId, atV: v });
}

/** The colour at the middle of the torso on the Body tab's projection. */
async function torsoColour(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid="body-photo-projection"]');
    if (!(c instanceof HTMLCanvasElement) || c.width === 0) return [-1, -1, -1];
    const ctx = c.getContext('2d');
    if (ctx === null) return [-1, -1, -1];
    const d = ctx.getImageData(Math.round(c.width / 2), Math.round(c.height * 0.4), 1, 1).data;
    return [d[0] ?? -1, d[1] ?? -1, d[2] ?? -1];
  });
}

function near(px: number[], ink: Rgb): boolean {
  return ink.every((v, i) => Math.abs((px[i] ?? -1000) - v) < 30);
}

/**
 * Console errors, uncaught exceptions and failed requests, for the whole test.
 *
 * ONE request is expected to fail and is excluded by name: the dev banner asks
 * `GET /api/dev-login`, which a production build answers 404 by design (see
 * lib/dev-login.ts). Anything else failing is this test's business.
 */
const EXPECTED_404 = '/api/dev-login';
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith(EXPECTED_404)) errors.push(m.text());
  });
  page.on('pageerror', (e) => { errors.push(e.message); });
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith(EXPECTED_404)) {
      errors.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    }
  });
  return errors;
}

const REGIONS = ['shoulder', 'chest', 'waist', 'hip'] as const;

test.describe('the photograph follows the measurements', () => {
  test('on the Body tab, each measurement moves its own part of the front photograph', async ({ page, context }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    const org = await seedOrg('photo-follows-front');
    await useSession(context, org);
    await rig(page, org, ['front']);
    await openMeasure(page);

    /* AT REST: the photograph is the <img> it always was, and nothing claims
       it has been redrawn. */
    const frame = page.getByTestId('body-point-frame');
    await expect(frame).toHaveAttribute('data-photo', 'front');
    await expect(frame).toHaveAttribute('data-projected', 'false');
    await expect(page.getByTestId('body-photo-projection')).toHaveCount(0);
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'visible');
    await expect(page.getByTestId('body-photo-projected-note')).toHaveCount(0);
    for (const r of REGIONS) expect(await bodyRatio(page, r), r).toBeCloseTo(1, 6);

    /* CHEST ONLY, 92 -> 110. */
    await setCm(page, 'bust', 110);
    await expect.poll(() => bodyRatio(page, 'chest')).toBeCloseTo(wf('chest', 92, 110), 3);
    for (const r of ['shoulder', 'waist', 'hip']) {
      expect(await bodyRatio(page, r), `${r} after a chest change`).toBeCloseTo(1, 6);
    }
    await expect(frame).toHaveAttribute('data-projected', 'true');
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'hidden');
    await expect(page.getByTestId('body-photo-projection'))
      .toHaveAttribute('aria-label', /Actor reference, front view, projected to the current measurements/);
    await expect(page.getByTestId('body-photo-projected-note'))
      .toContainText('The photograph is redrawn to the current measurements');
    await expect(page.getByTestId('body-photo-projected-note')).toContainText('Photo tab');
    /* PIXELS: the chest of the picture is wider... */
    const chestV = (await bodyBands(page)).find((b) => b.region === 'chest')?.y ?? -1;
    expect(chestV).toBeGreaterThan(0.17);
    await expect.poll(() => inkedSpan(page, 'body-photo-projection', chestV))
      .toBeGreaterThan(2 * TORSO_HALF * 1.1);
    /* ...and the head and the waist of the picture are not. */
    const head = await inkedSpan(page, 'body-photo-projection', HEAD_V);
    expect(head).toBeCloseTo(2 * HEAD_HALF, 1);
    const waistV = (await bodyBands(page)).find((b) => b.region === 'waist')?.y ?? -1;
    expect(waistV).toBeGreaterThan(chestV);
    expect(await inkedSpan(page, 'body-photo-projection', waistV)).toBeCloseTo(2 * TORSO_HALF, 1);

    /* CHEST BACK TO 92: the photograph returns to the picture as taken. */
    await setCm(page, 'bust', STORED.bust);
    await expect(frame).toHaveAttribute('data-projected', 'false');
    await expect(page.getByTestId('body-photo-projection')).toHaveCount(0);
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'visible');

    /* WAIST ONLY, 74 -> 90. */
    await setCm(page, 'waist', 90);
    await expect.poll(() => bodyRatio(page, 'waist')).toBeCloseTo(wf('waist', 74, 90), 3);
    expect(await bodyRatio(page, 'chest')).toBeCloseTo(1, 6);
    expect(await bodyRatio(page, 'hip')).toBeCloseTo(1, 6);
    /* The PICTURE widened by what the model says the front widens — the
       photograph's inked span at the waist row, not only the band's number.
       At least four fifths of the model's widening has to reach the pixels:
       the proportional zone ends at CORE half-widths and the fade past it
       takes the rest, so a row never reads quite the full factor. */
    await expect.poll(() => inkedSpan(page, 'body-photo-projection', waistV))
      .toBeGreaterThan(2 * TORSO_HALF * (1 + (wf('waist', STORED.waist, 90) - 1) * 0.8));
    await setCm(page, 'waist', STORED.waist);

    /* HIP ONLY, 98 -> 115. */
    await setCm(page, 'hip', 115);
    await expect.poll(() => bodyRatio(page, 'hip')).toBeCloseTo(wf('hip', 98, 115), 3);
    expect(await bodyRatio(page, 'waist')).toBeCloseTo(1, 6);
    const hipV = (await bodyBands(page)).find((b) => b.region === 'hip')?.y ?? -1;
    expect(hipV).toBeGreaterThan(waistV);
    await expect.poll(() => inkedSpan(page, 'body-photo-projection', hipV))
      .toBeGreaterThan(2 * TORSO_HALF * 1.08);
    await setCm(page, 'hip', STORED.hip);

    /* SHOULDER ONLY, 40 -> 46. */
    await setCm(page, 'shoulder-width', 46);
    await expect.poll(() => bodyRatio(page, 'shoulder')).toBeCloseTo(46 / 40, 3);
    expect(await bodyRatio(page, 'hip')).toBeCloseTo(1, 6);
    await expect(frame).toHaveAttribute('data-projected', 'true');

    /* DOWN as well as up: a smaller chest narrows the picture. */
    await setCm(page, 'shoulder-width', STORED['shoulder-width']);
    await setCm(page, 'bust', 80);
    await expect.poll(() => bodyRatio(page, 'chest')).toBeCloseTo(wf('chest', 92, 80), 3);
    await expect.poll(() => inkedSpan(page, 'body-photo-projection', chestV))
      .toBeLessThan(2 * TORSO_HALF * 0.95);
    expect(await inkedSpan(page, 'body-photo-projection', chestV)).toBeGreaterThan(0);

    expect(errors).toEqual([]);
  });

  /**
   * ── BETWEEN THE ANCHORS, THE PHOTOGRAPH FOLLOWS THE OUTLINE'S OWN LANDMARKS ──
   *
   * The test above reads the chest, waist and hip ROWS — the three rows a
   * measurement is named after, where the photograph always matched. The
   * outline does not stop there: a bust change widens the upper and under
   * bust too, and with all three +10% the outline was 10% wider at both while
   * the photograph was 5% and 6%. Nothing read those rows, so it passed.
   *
   * Paired by landmark id off `data-body` — never by a remembered height — and
   * read off the drawn bitmap, on Front and on Back.
   */
  test('with bust, waist and hip all +10%, the photograph widens with the outline between the anchors too', async ({ page, context }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    const org = await seedOrg('photo-follows-outline');
    await useSession(context, org);
    await rig(page, org, ['front', 'back']);
    await openMeasure(page);

    interface Drawn { halfWidth: Record<string, number>; positions: Record<string, { y: number }> }
    const drawn = async (): Promise<Drawn> => JSON.parse(
      (await page.getByTestId('body-point-canvas').getAttribute('data-body')) ?? '{}',
    ) as Drawn;
    const LEVELS = ['upper-bust', 'under-bust'] as const;

    /* The Measure card's own "half … · front ≈ …" note stays IN its card. The
       projection canvas once shared its class name, and every note was laid out
       over the page's top-left corner instead. */
    const card = await page.getByTestId('body-measure-bust').boundingBox();
    const note = await page.getByTestId('body-measure-note-bust').locator('.bodypt__projection').boundingBox();
    if (card === null || note === null) throw new Error('the bust card or its projection note is not laid out');
    expect(note.x).toBeGreaterThanOrEqual(card.x - 1);
    expect(note.y).toBeGreaterThanOrEqual(card.y - 1);
    expect(note.x + note.width).toBeLessThanOrEqual(card.x + card.width + 1);
    expect(note.y + note.height).toBeLessThanOrEqual(card.y + card.height + 1);

    for (const view of ['front', 'back'] as const) {
      await page.getByTestId(`body-view-${view}`).click();
      await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-photo', view);
      const before = await drawn();
      for (const id of LEVELS) expect(before.halfWidth[id] ?? -1, id).toBeGreaterThan(TORSO_HALF);

      await setCm(page, 'bust', 101.2);
      await setCm(page, 'waist', 81.4);
      await setCm(page, 'hip', 107.8);
      await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'true');
      const after = await drawn();

      for (const id of LEVELS) {
        const ratio = (after.halfWidth[id] ?? -1) / (before.halfWidth[id] ?? 1);
        expect(ratio, `${view} ${id}: the outline itself widened`).toBeGreaterThan(1.03);
        const v = after.positions[id]?.y ?? -1;
        expect(v, id).toBeGreaterThan(0.17);
        /* The figure's torso sits inside the body's width at these levels, so
           its span scales by the outline's own ratio there. */
        await expect.poll(() => inkedSpan(page, 'body-photo-projection', v), `${view} ${id}`)
          .toBeGreaterThan(2 * TORSO_HALF * ratio - 0.006);
        expect(await inkedSpan(page, 'body-photo-projection', v), `${view} ${id}`)
          .toBeLessThan(2 * TORSO_HALF * ratio + 0.006);
      }
      /* The head is still the head. */
      expect(await inkedSpan(page, 'body-photo-projection', HEAD_V)).toBeCloseTo(2 * HEAD_HALF, 2);

      await setCm(page, 'bust', STORED.bust);
      await setCm(page, 'waist', STORED.waist);
      await setCm(page, 'hip', STORED.hip);
      await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'false');
    }
    expect(errors).toEqual([]);
  });

  test('Live Body shows an edit made on the Body tab before it was ever opened', async ({ page, context }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    const org = await seedOrg('photo-follows-live');
    await useSession(context, org);
    await rig(page, org, ['front']);
    await openMeasure(page);
    await setCm(page, 'bust', 110);
    await setCm(page, 'waist', 90);
    await setCm(page, 'hip', 115);

    /* The first time Live Body opens — after the edits. */
    await page.getByTestId('actor-mode-body').click();
    await expect(page.getByTestId('body-simulator')).toBeVisible();
    for (const [region, to, from] of [
      ['chest', 110, STORED.bust], ['waist', 90, STORED.waist], ['hip', 115, STORED.hip],
    ] as const) {
      await expect.poll(() => liveRatio(page, region), { message: region }).toBeCloseTo(wf(region, from, to), 2);
    }
    await expect.poll(() => liveRatio(page, 'shoulder')).toBeCloseTo(1, 3);
    /* The picture, not only the model. */
    const chestV = 0.285;
    await expect.poll(() => inkedSpan(page, 'body-sim-canvas', chestV)).toBeGreaterThan(0);
    const projected = await inkedSpan(page, 'body-sim-canvas', chestV);
    await page.getByTestId('body-sim-mode-original').click();
    await expect.poll(() => inkedSpan(page, 'body-sim-canvas', chestV)).toBeLessThan(projected - 0.01);

    /* The Body tab and Live Body agree about the same edit. */
    await page.getByTestId('actor-mode-points').click();
    const expected = {
      chest: wf('chest', STORED.bust, 110), waist: wf('waist', STORED.waist, 90), hip: wf('hip', STORED.hip, 115),
    };
    for (const [region, ratio] of Object.entries(expected)) {
      await expect.poll(() => bodyRatio(page, region), { message: region }).toBeCloseTo(ratio, 3);
    }

    /* Saved — asked of the server, not waited for — and still what the panel
       shows after a reload. The reload starts a new comparison from the saved
       values, so the picture is at rest again. */
    const specId = new URL(page.url()).pathname.split('/').pop() ?? '';
    await expect.poll(async () => {
      const res = await page.request.get(`/api/measurement-specs/${specId}`);
      const spec = (await res.json()) as { poms: { baseValueCm: number }[] };
      return spec.poms.map((p) => p.baseValueCm).sort((a, b) => a - b);
    }).toEqual([40, 90, 110, 115]);
    await page.reload();
    await openMeasure(page, 110);
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'false');

    expect(errors).toEqual([]);
  });

  test('Back projects the back photograph, never the front, against the same measurements', async ({ page, context }) => {
    test.setTimeout(150_000);
    const errors = watchErrors(page);
    const org = await seedOrg('photo-follows-back');
    await useSession(context, org);
    await rig(page, org, ['front', 'back']);
    await openMeasure(page);
    await setCm(page, 'waist', 90);

    const frame = page.getByTestId('body-point-frame');
    await expect(frame).toHaveAttribute('data-projected', 'true');
    await expect.poll(() => torsoColour(page).then((px) => near(px, FRONT_INK))).toBe(true);
    const waistV = (await bodyBands(page)).find((b) => b.region === 'waist')?.y ?? -1;
    const frontWaist = await inkedSpan(page, 'body-photo-projection', waistV);

    await page.getByTestId('body-view-back').click();
    await expect(frame).toHaveAttribute('data-view', 'back');
    await expect(frame).toHaveAttribute('data-photo', 'back');
    /* The same measurement, on the back photograph. */
    expect(await bodyRatio(page, 'waist')).toBeCloseTo(wf('waist', 74, 90), 3);
    await expect(frame).toHaveAttribute('data-projected', 'true');
    await expect.poll(() => torsoColour(page).then((px) => near(px, BACK_INK))).toBe(true);
    expect(near(await torsoColour(page), FRONT_INK)).toBe(false);
    await expect(page.getByTestId('body-back-photo')).toHaveCSS('visibility', 'hidden');
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'hidden');
    await expect(page.getByTestId('body-photo-projection'))
      .toHaveAttribute('aria-label', /Actor reference, back view, projected/);
    /* The back photograph is the same shape as the front and fills the frame
       the same way, so its waist is widened by the same amount. */
    await expect.poll(() => inkedSpan(page, 'body-photo-projection', waistV))
      .toBeCloseTo(frontWaist, 2);

    /* A change made while looking at the back moves the back. */
    await setCm(page, 'hip', 115);
    await expect.poll(() => bodyRatio(page, 'hip')).toBeCloseTo(wf('hip', 98, 115), 3);
    await setCm(page, 'hip', STORED.hip);
    await setCm(page, 'waist', STORED.waist);
    await expect(frame).toHaveAttribute('data-projected', 'false');
    await expect(page.getByTestId('body-back-photo')).toHaveCSS('visibility', 'visible');

    /* And back to the front: the front photograph, never the back. */
    await setCm(page, 'waist', 90);
    await page.getByTestId('body-view-front').click();
    await expect(frame).toHaveAttribute('data-view', 'front');
    await expect.poll(() => torsoColour(page).then((px) => near(px, FRONT_INK))).toBe(true);
    await expect(page.getByTestId('body-back-photo')).toHaveCount(0);

    /* Live Body on Back projects the back photograph with the same ratio. */
    await page.getByTestId('actor-mode-body').click();
    await page.getByTestId('actor-view-back').click();
    await expect(page.getByTestId('body-simulator')).toHaveAttribute('data-view', 'back');
    await expect.poll(() => liveRatio(page, 'waist')).toBeCloseTo(wf('waist', 74, 90), 2);
    await page.getByTestId('body-sim-mode-split').click();
    await expect(page.getByTestId('body-sim-split')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('a Back with no photograph of its own projects nothing', async ({ page, context }) => {
    test.setTimeout(120_000);
    const org = await seedOrg('photo-follows-noback');
    await useSession(context, org);
    await rig(page, org, ['front']);
    await openMeasure(page);
    await setCm(page, 'waist', 90);
    await page.getByTestId('body-view-back').click();
    const frame = page.getByTestId('body-point-frame');
    await expect(frame).toHaveAttribute('data-photo', 'none');
    await expect(page.getByTestId('body-photo-projection')).toHaveCount(0);
    await expect(frame).toHaveAttribute('data-projected', 'false');
    await expect(frame.locator('img.actorws__image')).toHaveCSS('visibility', 'hidden');
  });

  test('a measurement held only for this session moves the photograph too', async ({ page, context }) => {
    test.setTimeout(90_000);
    await useSession(context, await seedOrg('photo-follows-session'));
    await page.goto('/measurements/specs');
    await page.getByTestId('new-spec').click();
    await page.getByTestId('spec-name-input').fill('No stored girths');
    await Promise.all([
      page.waitForURL(/specs\/[0-9a-f-]+$/),
      page.getByTestId('create-spec').click(),
    ]);
    await page.getByTestId('actor-mode-points').click();
    await page.getByTestId('body-point-tool-measure').click();
    await page.getByTestId('body-grid-unit-cm').click();
    await expect(page.getByTestId('body-measure-bust')).toContainText('This session only');

    /* The first value is what the picture is taken to show... */
    await setCm(page, 'bust', 92);
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'false');
    /* ...and a change from it moves the picture, the stand-in here. */
    await setCm(page, 'bust', 110);
    await expect.poll(() => bodyRatio(page, 'chest')).toBeCloseTo(wf('chest', 92, 110), 3);
    await expect(page.getByTestId('body-point-frame')).toHaveAttribute('data-projected', 'true');
    /* The stand-in is the neutral mannequin since Update 5, Prompt 14d, and is
       named as one on screen and aloud. */
    await expect(page.getByTestId('body-photo-projection'))
      .toHaveAttribute('aria-label', /Stand-in mannequin, front view, projected/);
    /* A drawing is not called a photograph, on screen or aloud. */
    await expect(page.getByTestId('body-photo-projected-note'))
      .toContainText('The stand-in mannequin is redrawn');
    await expect(page.getByTestId('body-standin-label'))
      .toHaveText('Stand-in mannequin — the engine’s standard body, not this person.');
  });
});
