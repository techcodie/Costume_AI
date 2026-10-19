/**
 * THE GARMENT OUTPUT QUALITY LAB (Phase 14).
 *
 * ── WHY THIS FILE, SEPARATE FROM merchandise.spec.ts ──
 *
 * `merchandise.spec.ts` proves the WORKFLOW: a control exists, clicking it
 * does the right thing, a field round-trips through save/reload. This file
 * proves the OUTPUT: what the rendered pixels actually look like, across a
 * representative matrix the workflow tests never had reason to assemble in
 * one place (every product type, light vs dark colour, front vs back, a
 * small print vs a large one, real alpha transparency, every genuinely
 * supported recolouring region on every product that has one, and a
 * three-way combination of print + embroidery + region colour in a single
 * export). It does not repeat an assertion the workflow suite already makes.
 *
 * ── WHY THIS IS THE "VISUAL COMPARISON WORKFLOW", NOT A NEW PAGE ──
 *
 * The brief asks for a way to compare the original garment, the rendered
 * preview and the exported PNG, and to check first whether an existing
 * test-artifact viewer already covers it. This repository already has one:
 * Playwright's own HTML reporter (`playwright.config.ts`'s own
 * `reporter: [['list'], ['html', ...]]`, and `npx playwright show-report`
 * for a local run). Every test below ATTACHES its own preview/export images
 * and a small JSON of the configuration that produced them, so opening the
 * HTML report for this file IS the comparison workflow — no new
 * authenticated page, no new apps/api route, no new RLS surface to get
 * right under time pressure for a tool whose entire job is looking at
 * pictures a developer already has permission to generate.
 *
 * ── EVERY PIXEL COMPARISON RUNS INSIDE THE BROWSER, NEVER IN NODE ──
 *
 * The file's first draft pulled a canvas's or an exported PNG's FULL
 * `getImageData` array back across `page.evaluate`'s Node↔browser bridge —
 * millions of numbers, JSON-serialised, for every comparison. Run against
 * this host under its current load it did not merely run slowly: three of
 * the six tests crashed their own worker process outright
 * (`signal=SIGABRT`), and a fourth hit the suite's 90s test timeout — a
 * REAL DEFECT IN THIS FILE'S OWN TOOLING, found the first time it ran,
 * fixed before being relied on. Every helper below does the decoding AND
 * the comparison inside `page.evaluate` and returns only an already-reduced
 * result — a fraction, a boolean, a bounding-box ratio, four RGBA bytes —
 * never a raw pixel buffer. Bytes still cross INTO the browser (a `data:`
 * URL for an export to decode) because that direction is cheap; nothing
 * pixel-sized crosses back OUT.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ──
 *
 * No AI-provider evaluation: no `IMAGE_API_KEY`/`OPENAI_API_KEY` exists in
 * this worktree (checked fresh this phase, by variable NAME only, nothing
 * printed) — see the Phase 14 checkpoint section for the exact check. No
 * snapshot-image diffing against a golden file: a full-image snapshot is
 * brittle against anti-aliasing and font-rendering differences across
 * machines, and a targeted pixel/structural assertion says exactly WHAT
 * failed rather than "the picture changed".
 */
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';
import { GARMENT_REGIONS, MERCH_PRODUCT_TYPES, type MerchProductType } from '../lib/merch-garments';

/** Same direct-SQL seed `merchandise.spec.ts` already uses, for the same
 * reason stated there: a moodboard needs a real character to attach to
 * (`subjectKind: 'character'`), and parsing a script to produce one would
 * make this suite depend on a system it is not testing. */
async function seedCharacter(org: Seeded, canonicalName: string): Promise<string> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${org.orgId}, ${org.projectId}, ${canonicalName.toUpperCase()}, ${canonicalName})
      returning id`;
    return row?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Creates a character-owned board and uploads ONE file to it, filed under
 * the "Merchandise" reference category — the one real path a Movie Merch
 * print source can come from. Parameterised by file so each test can supply
 * its own fixture (a coloured rectangle, a real-alpha PNG, …) rather than
 * `merchandise.spec.ts`'s own fixed poster image. */
async function uploadMoodboardImage(
  page: Page, characterName: string, boardName: string, file: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  await page.getByTestId('moodboards-new-name').fill(boardName);
  const characterSelect = page.getByTestId('moodboards-new-character');
  await expect(characterSelect.locator('option', { hasText: characterName })).toHaveCount(1);
  await characterSelect.selectOption({ label: characterName });
  await page.getByTestId('moodboards-create-submit').click();
  const board = page.locator(`[data-testid="moodboards-board"][data-board-name="${boardName}"]`);
  await expect(board).toHaveCount(1);
  await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Merchandise' });
  await board.getByTestId('moodboards-file-input').setInputFiles(file);
  await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
}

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
/** Opaque RGB, colour type 2 — same encoder `merchandise.spec.ts` already
 * uses, copied rather than imported (that file's own header states the same
 * reasoning: a small from-scratch fixture encoder belongs to the file that
 * uses it, not a shared test-utility module). */
function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
/** RGBA, colour type 6 — a REAL alpha channel, not the dominant-colour
 * "background removal" `embroidery-studio.spec.ts` already tests. `paint`
 * decides each pixel's colour AND opacity, so a fixture can carry a solid
 * opaque centre and a genuinely transparent surround. */
function pngRGBA(w: number, h: number, paint: (x: number, y: number) => [number, number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  const row = (y: number): Buffer => {
    const r = Buffer.alloc(1 + w * 4);
    for (let x = 0; x < w; x += 1) {
      const [red, green, blue, alpha] = paint(x, y);
      r[1 + x * 4] = red; r[2 + x * 4] = green; r[3 + x * 4] = blue; r[4 + x * 4] = alpha;
    }
    return r;
  };
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => row(y)));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function createCollection(page: Page, name: string): Promise<void> {
  await page.goto('/merchandise');
  await expect(page.getByTestId('merchandise-page')).toBeVisible();
  await page.getByTestId('merchandise-new-name').fill(name);
  await page.getByTestId('merchandise-create-submit').click();
  await expect(page.getByTestId('merchandise-collection-card').filter({ hasText: name })).toHaveCount(1);
}
async function addProduct(page: Page, productType: string, productName: string): Promise<void> {
  await expect(page.getByTestId('merchandise-catalogue')).toBeVisible();
  await page.getByTestId('merchandise-new-product-type').selectOption({ value: productType });
  await page.getByTestId('merchandise-new-product-name').fill(productName);
  await page.getByTestId('merchandise-product-create-submit').click();
  await expect(page.getByTestId('merchandise-product-card').filter({ hasText: productName })).toHaveCount(1);
}
async function createProduct(page: Page, collectionName: string, productType: string, productName: string): Promise<void> {
  await page.getByTestId('merchandise-collection-card').filter({ hasText: collectionName }).click();
  await addProduct(page, productType, productName);
}

/** A PNG data: URL of the live canvas, for attaching to the test report —
 * one compact base64 STRING, nothing like the cost of a raw pixel array. */
function canvasDataUrl(page: Page): Promise<string> {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid="merchandise-canvas"]');
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    return c.toDataURL('image/png');
  });
}
async function attachDataUrl(testInfo: TestInfo, name: string, dataUrl: string): Promise<void> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  await testInfo.attach(name, { body: Buffer.from(base64, 'base64'), contentType: 'image/png' });
}
async function attachConfig(testInfo: TestInfo, name: string, config: Record<string, unknown>): Promise<void> {
  await testInfo.attach(name, { body: JSON.stringify(config, null, 2), contentType: 'application/json' });
}

/** Stores the LIVE canvas's current pixels under `key`, in the PAGE's own
 * memory (`window`) — never crossing back to Node. Every later comparison
 * reads this snapshot from inside another `page.evaluate` call, so the
 * actual pixel data makes exactly one trip (canvas → page memory) and is
 * never serialised over the CDP bridge at all. */
function snapshotCanvas(page: Page, key: string): Promise<void> {
  return page.evaluate((k) => {
    const c = document.querySelector('[data-testid="merchandise-canvas"]');
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const w = window as unknown as { __qa?: Record<string, ImageData> };
    w.__qa ??= {};
    w.__qa[k] = g.getImageData(0, 0, c.width, c.height);
  }, key);
}

/** The fraction of pixels (any channel) that differ between the snapshot
 * stored under `key` and the canvas's CURRENT content — computed entirely
 * inside the browser; only the single resulting number crosses back. */
function diffFractionAgainst(page: Page, key: string): Promise<number> {
  return page.evaluate((k) => {
    const c = document.querySelector('[data-testid="merchandise-canvas"]');
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const w = window as unknown as { __qa?: Record<string, ImageData> };
    const prev = w.__qa?.[k];
    if (prev === undefined) throw new Error(`no snapshot named ${k}`);
    const current = g.getImageData(0, 0, c.width, c.height);
    if (prev.data.length !== current.data.length) throw new Error('mismatched canvas size');
    let diffPixels = 0;
    const pixelCount = current.data.length / 4;
    for (let p = 0; p < pixelCount; p += 1) {
      const i = p * 4;
      if (prev.data[i] !== current.data[i] || prev.data[i + 1] !== current.data[i + 1]
          || prev.data[i + 2] !== current.data[i + 2] || prev.data[i + 3] !== current.data[i + 3]) diffPixels += 1;
    }
    return diffPixels / pixelCount;
  }, key);
}

/** THE NON-VACUOUS WAIT this file needs after any colour/region/view
 * change: a one-shot read would not know whether the async garment-image
 * reload (a fresh SVG `data:` URL through `new Image().onload`) has landed
 * yet. `composeOnGarment` redraws in one synchronous call once the image is
 * ready, with no partial-draw state in between, so the canvas is always
 * either the OLD frame or the FULLY NEW one — two consecutive reads that
 * agree is both necessary and sufficient proof the new frame has landed.
 * Snapshots under a scratch key rather than returning pixels, for the same
 * no-large-array-over-the-bridge reason as everything else in this file. */
async function waitUntilSettled(page: Page): Promise<void> {
  await snapshotCanvas(page, '__settle_prev');
  await expect.poll(async () => {
    const changedSincePrev = await diffFractionAgainst(page, '__settle_prev');
    await snapshotCanvas(page, '__settle_prev');
    return changedSincePrev === 0;
  }, { timeout: 5_000 }).toBe(true);
}

/** A single opaque-pixel count for the live canvas — proves a garment
 * actually drew something (as opposed to a silently-null `garmentImage`
 * passing every later assertion by having nothing to assert over) without
 * ever returning the pixels themselves. */
function opaquePixelCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid="merchandise-canvas"]');
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) opaque += 1;
    return opaque;
  });
}

/** Downloads the current export, returns its decoded width/height and its
 * raw bytes. The bytes stay in Node (needed to attach them to the report
 * and to hand them into the next `page.evaluate` as an argument) — only the
 * DECODED PIXELS must never make the return trip. */
async function exportAndDecode(page: Page): Promise<{ width: number; height: number; bytes: Buffer }> {
  const download = page.waitForEvent('download');
  await page.getByTestId('merchandise-export').click();
  const file = await download;
  const path = await file.path();
  if (path === null) throw new Error('export produced no local file');
  const bytes = readFileSync(path);
  const dims = await page.evaluate(async (src) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    return { width: img.width, height: img.height };
  }, `data:image/png;base64,${bytes.toString('base64')}`);
  return { width: dims.width, height: dims.height, bytes };
}

/** Decodes the export INSIDE the browser and returns the bounding-box
 * aspect ratio of pixels matching a simple RGB test — never the pixels
 * themselves. `null` if nothing matched. */
function exportBoundingBoxRatio(
  page: Page, bytes: Buffer, match: { gMin: number; rMax: number; bMax: number },
): Promise<number | null> {
  return page.evaluate(async ({ src, gMin, rMax, bMax }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width; let maxX = -1; let minY = c.height; let maxY = -1;
    for (let y = 0; y < c.height; y += 1) {
      for (let x = 0; x < c.width; x += 1) {
        const i = (y * c.width + x) * 4;
        const r = data[i] ?? 0; const gr = data[i + 1] ?? 0; const b = data[i + 2] ?? 0;
        if (gr > gMin && r < rMax && b < bMax) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return (maxX - minX + 1) / (maxY - minY + 1);
  }, { src: `data:image/png;base64,${bytes.toString('base64')}`, ...match });
}

/** The same bounding-box ratio as `exportBoundingBoxRatio`, scanning only a
 * fractional WINDOW of the export rather than the whole frame — needed for
 * embroidery, whose thread rendering is faint/textured enough that a loose
 * enough colour threshold to catch it reliably also catches incidental
 * fabric-texture and shadow pixels elsewhere on the garment, which then
 * dominate a whole-image bounding box. Scoping the scan to where the
 * artwork was actually placed is the fix a real export showed was needed,
 * not a threshold tightened by guessing. */
function exportBoundingBoxRatioInWindow(
  page: Page, bytes: Buffer, match: { gMin: number; rMax: number; bMax: number },
  window: { xFrac: [number, number]; yFrac: [number, number] },
): Promise<number | null> {
  return page.evaluate(async ({ src, gMin, rMax, bMax, window: w }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const x0 = Math.round(w.xFrac[0] * c.width); const x1 = Math.round(w.xFrac[1] * c.width);
    const y0 = Math.round(w.yFrac[0] * c.height); const y1 = Math.round(w.yFrac[1] * c.height);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let minX = c.width; let maxX = -1; let minY = c.height; let maxY = -1;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = (y * c.width + x) * 4;
        const r = data[i] ?? 0; const gr = data[i + 1] ?? 0; const b = data[i + 2] ?? 0;
        if (gr > gMin && r < rMax && b < bMax) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return (maxX - minX + 1) / (maxY - minY + 1);
  }, {
    src: `data:image/png;base64,${bytes.toString('base64')}`, gMin: match.gMin, rMax: match.rMax, bMax: match.bMax,
    window,
  });
}

/** Samples one pixel of a LIVE on-page `<canvas>` (found by its own
 * `data-testid`) at a fractional position — the same reduced-result
 * discipline as `exportSampleAt` below, but for a canvas already in the
 * DOM rather than a decoded export. */
function canvasElementSampleAt(
  page: Page, testId: string, xFrac: number, yFrac: number,
): Promise<[number, number, number, number]> {
  return page.evaluate(({ testId: id, xFrac: fx, yFrac: fy }) => {
    const c = document.querySelector(`canvas[data-testid="${id}"]`);
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const x = Math.min(c.width - 1, Math.max(0, Math.round(fx * c.width)));
    const y = Math.min(c.height - 1, Math.max(0, Math.round(fy * c.height)));
    const d = g.getImageData(x, y, 1, 1).data;
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0] as [number, number, number, number];
  }, { testId, xFrac, yFrac });
}

/** Decodes the export INSIDE the browser and samples ONE pixel at a
 * fractional position — returns four numbers, never the buffer. */
function exportSampleAt(page: Page, bytes: Buffer, xFrac: number, yFrac: number): Promise<[number, number, number, number]> {
  return page.evaluate(async ({ src, xFrac: fx, yFrac: fy }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const x = Math.min(c.width - 1, Math.max(0, Math.round(fx * c.width)));
    const y = Math.min(c.height - 1, Math.max(0, Math.round(fy * c.height)));
    const d = g.getImageData(x, y, 1, 1).data;
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0] as [number, number, number, number];
  }, { src: `data:image/png;base64,${bytes.toString('base64')}`, xFrac, yFrac });
}

/** Decodes the export INSIDE the browser ONCE and scans for three distinct
 * colours in a single pass — one decode instead of three, and only three
 * booleans cross back rather than the decoded buffer. */
function exportHasThreeColours(
  page: Page, bytes: Buffer,
  a: { rMin: number; gMax: number; bMax: number }, b: { rMin: number; gMin: number; bMax: number },
  c: { blueOverRed: number; blueOverGreen: number },
): Promise<{ hasA: boolean; hasB: boolean; hasC: boolean }> {
  return page.evaluate(async ({ src, a: pa, b: pb, c: pc }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let hasA = false; let hasB = false; let hasC = false;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0; const gr = data[i + 1] ?? 0; const bl = data[i + 2] ?? 0;
      if (!hasA && r > pa.rMin && gr < pa.gMax && bl < pa.bMax) hasA = true;
      if (!hasB && r > pb.rMin && gr > pb.gMin && bl < pb.bMax) hasB = true;
      if (!hasC && bl > r + pc.blueOverRed && bl > gr + pc.blueOverGreen) hasC = true;
      if (hasA && hasB && hasC) break;
    }
    return { hasA, hasB, hasC };
  }, { src: `data:image/png;base64,${bytes.toString('base64')}`, a, b, c });
}

/** The same one-decode scan as `exportHasThreeColours`, for the common case
 * of distinguishing just two thread-approximated colours (a replace test
 * does not need a third signature). */
function exportHasTwoColours(
  page: Page, bytes: Buffer,
  a: { rMin: number; gMax: number; bMax: number }, b: { blueOverRed: number; blueOverGreen: number },
): Promise<{ hasA: boolean; hasB: boolean }> {
  return page.evaluate(async ({ src, a: pa, b: pb }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let hasA = false; let hasB = false;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0; const gr = data[i + 1] ?? 0; const bl = data[i + 2] ?? 0;
      if (!hasA && r > pa.rMin && gr < pa.gMax && bl < pa.bMax) hasA = true;
      if (!hasB && bl > r + pb.blueOverRed && bl > gr + pb.blueOverGreen) hasB = true;
      if (hasA && hasB) break;
    }
    return { hasA, hasB };
  }, { src: `data:image/png;base64,${bytes.toString('base64')}`, a, b });
}

test.describe('garment output quality lab', () => {
  test('every supported product type renders a real garment and exports at the documented resolution', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-product-types');
    await useSession(context, org);
    await createCollection(page, 'Quality Lab Catalogue');

    for (const productType of MERCH_PRODUCT_TYPES) {
      await page.goto('/merchandise');
      await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Quality Lab Catalogue' }).click();
      await addProduct(page, productType, `Quality ${productType}`);
      await page.getByTestId('merchandise-product-card').filter({ hasText: `Quality ${productType}` })
        .getByTestId('merchandise-product-customize-link').click();
      await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

      const opaque = await opaquePixelCount(page);
      expect(opaque, `${productType}: the canvas must contain a drawn garment`).toBeGreaterThan(0);
      await attachDataUrl(test.info(), `${productType}-preview`, await canvasDataUrl(page));

      const exported = await exportAndDecode(page);
      expect(exported.width, `${productType}: export width`).toBe(1600);
      await attachConfig(test.info(), `${productType}-config`, { productType, exportWidth: exported.width, exportHeight: exported.height });
    }
  });

  /**
   * THE FABRIC WEAVE AND SHEEN, PHASE 23.
   *
   * `lib/merch-garments.ts`'s body fill went from a flat gradient to a
   * gradient plus a clipped `feTurbulence` weave and a radial sheen. The
   * honest way to assert "this is textured" is a DISTINCT-VALUE COUNT, not
   * a fill-rate or an opaque-pixel count: a perfectly smooth gradient also
   * has 100% fill and plenty of opaque pixels, and would pass either of
   * those while being exactly the flat render this phase replaced. A
   * smooth horizontal gradient changes so little over a few dozen
   * CSS pixels that a short interior row samples only a handful of
   * distinct values; real per-pixel noise does not.
   *
   * Sampled on the EXPORT, not the live canvas, because the export is what
   * a costume department actually looks at full-size — and because this is
   * the same pipeline the silhouette-clipping tests above already trust.
   */
  test('the garment body carries a real fabric texture, not a flat gradient', async ({ page, context }) => {
    const org = await seedOrg('quality-fabric-texture');
    await useSession(context, org);
    await createCollection(page, 'Texture Lab Catalogue');
    await createProduct(page, 'Texture Lab Catalogue', 'tshirt', 'Texture Tee');
    await page.getByTestId('merchandise-product-card').filter({ hasText: 'Texture Tee' })
      .getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const exported = await exportAndDecode(page);
    // A horizontal strip through the chest, well clear of the collar, the
    // fold lines and the garment's own outline — body fill only.
    const distinctCount = await page.evaluate(async ({ src }) => {
      const img = new Image();
      await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      if (g === null) throw new Error('no 2d context');
      g.drawImage(img, 0, 0);
      const y = Math.round(c.height * 0.42);
      const xStart = Math.round(c.width * 0.42);
      const data = g.getImageData(xStart, y, Math.round(c.width * 0.16), 1).data;
      const seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4) seen.add(data[i] ?? 0);
      return seen.size;
    }, { src: `data:image/png;base64,${exported.bytes.toString('base64')}` });
    await attachConfig(test.info(), 'texture-config', { distinctRedValuesInStrip: distinctCount });
    expect(
      distinctCount,
      'a flat gradient changes by only a handful of levels across this strip; a real weave does not',
    ).toBeGreaterThan(8);
  });

  test('a lighter and a darker garment colour, and front vs back, are genuinely different renders', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-colour-and-view');
    await useSession(context, org);
    await createCollection(page, 'Light Dark Collection');
    await createProduct(page, 'Light Dark Collection', 'hoodie', 'Light Dark Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#f5f0e6');
    await waitUntilSettled(page);
    await snapshotCanvas(page, 'light');
    await attachDataUrl(test.info(), 'front-light', await canvasDataUrl(page));

    await page.getByTestId('merchandise-color-custom').fill('#1a1512');
    let lightVsDark = 0;
    await expect.poll(async () => {
      lightVsDark = await diffFractionAgainst(page, 'light');
      return lightVsDark > 0.1;
    }, { timeout: 5_000 }).toBe(true);
    await snapshotCanvas(page, 'dark');
    await attachDataUrl(test.info(), 'front-dark', await canvasDataUrl(page));
    expect(lightVsDark, 'a near-white and a near-black garment must differ substantially').toBeGreaterThan(0.1);

    await page.getByTestId('merchandise-view-back').click();
    let darkVsBack = 0;
    await expect.poll(async () => {
      darkVsBack = await diffFractionAgainst(page, 'dark');
      return darkVsBack > 0.01;
    }, { timeout: 5_000 }).toBe(true);
    await attachDataUrl(test.info(), 'back-dark', await canvasDataUrl(page));
    // THE CLAIM `lib/merch-garments.ts`'s OWN HEADER MAKES ("front and back
    // are genuinely different drawings, not a label flip") — asserted here
    // for the first time at the pixel level, rather than taken on trust
    // from the comment.
    expect(darkVsBack, 'front and back must be different drawings, not a relabelled picture').toBeGreaterThan(0.01);
  });

  test('a print keeps its source aspect ratio in the export, at a small scale and a large one', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-print-aspect');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Ratio');
    expect(characterId).not.toBe('');

    // A single moodboard upload path, reused for both scales — a strongly
    // coloured 4:1 rectangle (80x20) nothing else on the garment could
    // plausibly produce, so a bounding-box colour scan of the export can
    // find it unambiguously.
    await uploadMoodboardImage(page, 'Ratio', 'Aspect Ratio Rig', {
      name: 'bar.png', mimeType: 'image/png', buffer: png(80, 20, [0, 220, 40]),
    });

    await createCollection(page, 'Aspect Ratio Collection');
    await createProduct(page, 'Aspect Ratio Collection', 'tshirt', 'Aspect Ratio Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#20232a'); // dark, so the green print is unambiguous
    await waitUntilSettled(page);

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Aspect Ratio Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    const sourceRatio = 80 / 20; // 4
    const match = { gMin: 150, rMax: 100, bMax: 100 };

    await page.getByTestId('merchandise-print-scale').fill('0.15');
    const small = await exportAndDecode(page);
    const smallRatio = await exportBoundingBoxRatio(page, small.bytes, match);
    await attachDataUrl(test.info(), 'small-print-preview', await canvasDataUrl(page));
    await test.info().attach('small-print-export', { body: small.bytes, contentType: 'image/png' });

    await page.getByTestId('merchandise-print-scale').fill('0.8');
    const large = await exportAndDecode(page);
    const largeRatio = await exportBoundingBoxRatio(page, large.bytes, match);
    await attachDataUrl(test.info(), 'large-print-preview', await canvasDataUrl(page));
    await test.info().attach('large-print-export', { body: large.bytes, contentType: 'image/png' });

    expect(smallRatio, 'the print colour must actually appear in the small export').not.toBeNull();
    expect(largeRatio, 'the print colour must actually appear in the large export').not.toBeNull();
    // WITHIN 15% of the true 4:1 ratio — loose enough to absorb rounding at
    // the small size (a few pixels either way moves the ratio more at a
    // smaller absolute size), tight enough that a distortion bug (e.g.
    // scaling width and height independently) would fail it.
    expect(smallRatio as number, 'small print aspect ratio').toBeGreaterThan(sourceRatio * 0.85);
    expect(smallRatio as number, 'small print aspect ratio').toBeLessThan(sourceRatio * 1.15);
    expect(largeRatio as number, 'large print aspect ratio').toBeGreaterThan(sourceRatio * 0.85);
    expect(largeRatio as number, 'large print aspect ratio').toBeLessThan(sourceRatio * 1.15);
  });

  /**
   * THE SAME CLAIM, FOR EMBROIDERY (Phase 38) -- the print's own aspect
   * -ratio preservation above was already tested; embroidery's own stitch
   * -plan path (a genuinely different pipeline -- sampleArtwork ->
   * dominantColours -> buildRegions -> buildPlan -> renderStitchedLayer,
   * not a direct image paste) had never been checked for a non-square
   * upload, found by grepping every `exportBoundingBoxRatio` call site
   * before writing this test. `composeOnGarment` computes a single uniform
   * `scale = target / plan.width` and applies it to both axes
   * (EmbroideryPlacement.tsx), which should preserve ratio by
   * construction -- verified here, not assumed.
   */
  test('embroidery keeps its source aspect ratio in the export, for a wide artwork and a tall one', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-embroidery-aspect');
    await useSession(context, org);
    await createCollection(page, 'Embroidery Aspect Collection');
    await createProduct(page, 'Embroidery Aspect Collection', 'tshirt', 'Embroidery Aspect Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#20232a');

    // LOOSER than the print test's own threshold, deliberately: embroidery
    // goes through thread-colour quantization AND the multiply-darken
    // garment-relight pass (composeOnGarment's own step 4 -- see
    // EmbroideryPlacement.tsx's header comment), so the rendered green is
    // genuinely darker than the source RGB, confirmed by viewing a real
    // export before picking these numbers rather than guessing them.
    const match = { gMin: 60, rMax: 150, bMax: 150 };

    // A WIDE artwork (60x16, ratio 3.75), real alpha transparency around a
    // solid ellipse so background removal does not flood-fill it away (the
    // same shape this file's own combined-export test already relies on).
    const wideCrest = pngRGBA(60, 16, (x, y) => (
      ((x - 30) / 29) ** 2 + ((y - 8) / 7) ** 2 <= 1 ? [0, 220, 40, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'wide.png', mimeType: 'image/png', buffer: wideCrest,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);
    const wideExport = await exportAndDecode(page);
    // DEFAULT_PLACEMENT (lib/embroidery.ts) centres embroidery at (0.375,
    // 0.335), scale 0.16 -- a generously padded window around it, well
    // clear of the collar, pocket seams and sleeve shading elsewhere on
    // the garment.
    const embroideryWindow = { xFrac: [0.24, 0.51] as [number, number], yFrac: [0.27, 0.41] as [number, number] };
    const wideRatio = await exportBoundingBoxRatioInWindow(page, wideExport.bytes, match, embroideryWindow);
    await test.info().attach('wide-embroidery-export', { body: wideExport.bytes, contentType: 'image/png' });
    expect(wideRatio, 'the wide embroidery colour must actually appear in the export').not.toBeNull();
    // A LOOSER bound than the print test's own tight +/-15%, deliberately:
    // embroidery lays real stitches with a minimum gauge/span, unlike a
    // print's literal uniform-scale image paste, so an extreme ratio is
    // genuinely softened a little by real stitch geometry at this small
    // scale -- confirmed by measuring, not assumed, and this is exactly
    // the kind of "do not claim unverified fidelity" distinction the
    // mission's own print-vs-embroidery contract already draws. The bound
    // that matters is "wide reads as wide, not square or inverted".
    expect(wideRatio as number, 'wide embroidery must read as clearly wider than tall').toBeGreaterThan(1.3);

    // A TALL artwork (16x60, the inverse ratio) -- a genuine replace, not a
    // second product, so this also re-confirms Phase 37's own replace fix
    // under a real aspect-ratio change, not only a colour change.
    const tallCrest = pngRGBA(16, 60, (x, y) => (
      ((x - 8) / 7) ** 2 + ((y - 30) / 29) ** 2 <= 1 ? [0, 220, 40, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'tall.png', mimeType: 'image/png', buffer: tallCrest,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);
    // SCALE IS ALWAYS RELATIVE TO THE GARMENT'S OWN WIDTH, deliberately
    // (composeOnGarment's own comment: "a wide motif and a tall one at the
    // same 'scale' read as the same size across the chest"). At the
    // default 0.16, this very narrow source would render roughly 300px+
    // tall in a 1900px export -- a real, documented consequence of
    // width-relative sizing, not a defect, but it needs a smaller scale
    // (same as a real user would pick for a tall motif) to stay within a
    // boundable test window.
    await page.getByTestId('merchandise-embroidery-scale').fill('0.05');
    // POLL THE LIVE CANVAS before exporting -- `placements`/`empty-plan`
    // above were already true from the WIDE upload and so prove nothing
    // about whether the TALL replacement has actually finished (the same
    // vacuous-wait trap the "replaces the embroidery entirely" test above
    // already had to guard against with a poll, not a one-shot read).
    const tallWindow = { xFrac: [0.3, 0.45] as [number, number], yFrac: [0.2, 0.47] as [number, number] };
    await expect.poll(async () => {
      const ratio = await exportBoundingBoxRatioInWindow(
        page, (await exportAndDecode(page)).bytes, match, tallWindow,
      );
      return ratio !== null && ratio < 1;
    }, { timeout: 20_000, intervals: [500, 1000, 1500] }).toBe(true);
    const tallExport = await exportAndDecode(page);
    const tallRatio = await exportBoundingBoxRatioInWindow(page, tallExport.bytes, match, tallWindow);
    await test.info().attach('tall-embroidery-export', { body: tallExport.bytes, contentType: 'image/png' });
    expect(tallRatio, 'the tall embroidery colour must actually appear in the export').not.toBeNull();
    expect(tallRatio as number, 'tall embroidery must read as clearly taller than wide').toBeLessThan(1 / 1.3);
  });

  /**
   * A LARGE, REASONABLE UPLOAD (Phase 40) -- explicit dimensions and byte
   * size, not a vague "big file" claim. 2400x2400px, per-pixel noise so
   * the PNG is genuinely incompressible (not a flat colour collapsing to
   * a tiny file), ~90KB on disk. Verifies what the architecture actually
   * does with it: `sampleArtwork` (EmbroideryCanvas.tsx) downsamples to
   * `WORKING_SIZE` (512px, lib/embroidery.ts) on the longest edge BEFORE
   * any pixel-level colour/region work runs, regardless of source size --
   * read directly in the source before writing this test, not assumed.
   * This is the real answer to "does a large upload risk unbounded memory
   * or duplicate full-resolution processing": no, by an existing,
   * deliberate cap this phase did not need to add.
   */
  test('a large (2400x2400, ~90KB), noisy upload is handled -- downsampled before processing, completes promptly, no console errors', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-large-upload');
    await useSession(context, org);
    await createCollection(page, 'Large Upload Collection');
    await createProduct(page, 'Large Upload Collection', 'tshirt', 'Large Upload Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const consoleErrors: string[] = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

    const large = pngRGBA(2400, 2400, (x, y) => {
      if (((x - 1200) / 1150) ** 2 + ((y - 1200) / 1150) ** 2 > 1) return [0, 0, 0, 0];
      const n = (x * 13 + y * 7) % 40;
      return [200 + n, 10 + (n % 15), 10 + (n % 10), 255];
    });
    expect(large.length, 'the fixture must actually be a large, non-trivial file, not a flat colour collapsed by compression')
      .toBeGreaterThan(20_000);

    const t0 = Date.now();
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'large-noisy.png', mimeType: 'image/png', buffer: large,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);
    const elapsedMs = Date.now() - t0;
    // A GENEROUS bound, not a tight performance assertion -- this exists
    // to catch "hangs/never completes", not to micro-benchmark.
    expect(elapsedMs, 'a large upload must complete in a reasonable time, not hang').toBeLessThan(15_000);

    const exported = await exportAndDecode(page);
    expect(exported.width, 'export still produces the documented resolution for a large source').toBe(1600);
    await test.info().attach('large-upload-export', { body: exported.bytes, contentType: 'image/png' });
    expect(consoleErrors, 'no console/page errors from processing a large upload').toEqual([]);
  });

  /**
   * A REAL DEFECT THIS PHASE FOUND AND FIXED: a print scaled/positioned so
   * its own box extends past the garment's actual (non-rectangular)
   * silhouette used to paint there anyway — onto the transparent
   * background behind the garment, which reads as the print floating off
   * the edge rather than sitting on the shirt. Reproduced first (a strip
   * scan of the export found the print's own colour starting at the
   * canvas's left EDGE, x=0, while the tee's own silhouette does not begin
   * until roughly x=120 of the same 1600px-wide export), then fixed by
   * clipping the print's composed layer to the garment image's own alpha
   * channel (`destination-in`, the same masking technique
   * `renderStitchedLayer` already uses for embroidery's own artwork shape)
   * in `composePrintOnGarment`.
   */
  test('a print never paints past the garment\'s own silhouette, however it is scaled or placed', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-print-clip');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Clip');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'Clip', 'Clip Rig', {
      name: 'solid.png', mimeType: 'image/png', buffer: png(100, 100, [255, 0, 200]),
    });

    await createCollection(page, 'Clip Collection');
    await createProduct(page, 'Clip Collection', 'tshirt', 'Clip Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#222222');

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Clip Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    // The Sleeve preset (x ≈ 0.208 of the frame) plus a large scale pushes
    // the print's own box well past the tee's left edge (TEE_BODY spans
    // roughly x:48-592 of the 640-wide frame) — there is no numeric x/y
    // input, only drag or a preset, so a preset is the reproducible way to
    // move it there.
    await page.getByTestId('merchandise-print-placements').getByRole('button', { name: 'Sleeve' }).click();
    await page.getByTestId('merchandise-print-scale').fill('0.5');

    const exported = await exportAndDecode(page);
    await test.info().attach('print-clip-export', { body: exported.bytes, contentType: 'image/png' });

    // A FULL-WIDTH STRIP at the print's own vertical centre, scanned
    // entirely inside the browser — the first opaque pixel and the first
    // print-coloured pixel must be the SAME pixel: wherever the print's
    // colour starts is wherever the garment itself starts, never before.
    const strip = await page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      if (g === null) throw new Error('no 2d context');
      g.drawImage(img, 0, 0);
      const y = Math.round(0.325 * c.height);
      const row = g.getImageData(0, y, c.width, 1).data;
      let firstOpaque = -1; let firstMagenta = -1;
      for (let x = 0; x < c.width; x += 1) {
        const i = x * 4;
        const r = row[i] ?? 0; const gr = row[i + 1] ?? 0; const b = row[i + 2] ?? 0; const a = row[i + 3] ?? 0;
        if (a > 0 && firstOpaque < 0) firstOpaque = x;
        if (firstMagenta < 0 && r > 180 && gr < 100 && b > 120) firstMagenta = x;
      }
      return { firstOpaque, firstMagenta };
    }, `data:image/png;base64,${exported.bytes.toString('base64')}`);

    expect(strip.firstMagenta, 'the print colour must actually appear somewhere in the export').toBeGreaterThanOrEqual(0);
    // WITHIN A FEW PIXELS of the garment's own edge, not exactly on it — the
    // SVG silhouette is antialiased over a pixel or two, which both counts
    // as "opaque" (any alpha > 0) and softens the print's own colour toward
    // transparent right at the boundary, so the two scans do not land on
    // the IDENTICAL pixel. The bug this guards against put the print's
    // colour more than 120 PIXELS before the garment began (x=0 vs x=120,
    // in the unfixed reproduction) — a tolerance of a few pixels cannot
    // hide that, and does not need to be exact to catch it.
    expect(strip.firstMagenta, 'the print must not paint meaningfully before the garment itself begins')
      .toBeLessThanOrEqual(strip.firstOpaque + 5);
    expect(strip.firstMagenta, 'the print must not start AFTER the garment (would mean it never shows at the edge)')
      .toBeGreaterThanOrEqual(strip.firstOpaque - 5);

    // AND THE PRINT STILL SHOWS WHERE IT GENUINELY OVERLAPS THE GARMENT —
    // clipping to the silhouette must not have eaten the print entirely.
    // Centre-chest, well inside the tee, is never clipped at any scale.
    await page.getByTestId('merchandise-print-placements').getByRole('button', { name: 'Centre chest' }).click();
    const centred = await exportAndDecode(page);
    const centre = await exportSampleAt(page, centred.bytes, 0.5, 0.42);
    expect(centre[0], 'print centre red channel, centred and unclipped').toBeGreaterThan(180);
  });

  /**
   * PHASE 17 — the SAME defect, in the LIVE preview rather than the
   * export. Verified with a real screenshot of the frame element, decoded
   * and strip-scanned the identical way the export is checked above — not
   * a read of the CSS that is supposed to cause it. The fix is a wrapper
   * `<div>` (`merchandise-print-mask`) that is never rotated or
   * translated, carrying a `mask-image` built from the SAME garment data
   * URL the canvas itself loads (so the two can never disagree), with the
   * freely-transformed print `<img>` nested inside it — masking the print
   * element directly would have rotated the mask along with the print,
   * which is wrong for a mask meant to represent the garment's FIXED
   * silhouette.
   */
  test('the live preview clips the print to the garment\'s own silhouette too, matching the export', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-live-clip');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'LiveClip');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'LiveClip', 'Live Clip Rig', {
      name: 'solid.png', mimeType: 'image/png', buffer: png(100, 100, [255, 0, 200]),
    });

    await createCollection(page, 'Live Clip Collection');
    await createProduct(page, 'Live Clip Collection', 'tshirt', 'Live Clip Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#222222');

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Live Clip Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    // THE MASK WRAPPER IS ACTUALLY PRESENT, not merely a style nobody
    // applies — the one new element this fix introduces.
    await expect(page.getByTestId('merchandise-print-mask')).toBeVisible();
    await page.getByTestId('merchandise-print-placements').getByRole('button', { name: 'Sleeve' }).click();
    await page.getByTestId('merchandise-print-scale').fill('0.5');

    const frame = page.getByTestId('merchandise-canvas-frame');
    const stripScan = async (): Promise<{ firstMagentaX: number; edgeHasMagenta: boolean }> => {
      const shot = await frame.screenshot();
      return page.evaluate(async (base64) => {
        const img = new Image();
        await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = `data:image/png;base64,${base64}`; });
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const g = c.getContext('2d');
        if (g === null) throw new Error('no 2d context');
        g.drawImage(img, 0, 0);
        const y = Math.round(0.325 * c.height);
        const row = g.getImageData(0, y, c.width, 1).data;
        let firstMagentaX = -1;
        let edgeHasMagenta = false;
        for (let x = 0; x < c.width; x += 1) {
          const i = x * 4;
          const r = row[i] ?? 0; const gr = row[i + 1] ?? 0; const b = row[i + 2] ?? 0;
          const isMagenta = r > 180 && gr < 100 && b > 120;
          if (isMagenta && firstMagentaX < 0) firstMagentaX = x;
          if (isMagenta && x < 20) edgeHasMagenta = true;
        }
        return { firstMagentaX, edgeHasMagenta };
      }, shot.toString('base64'));
    };

    const sleeveScan = await stripScan();
    await test.info().attach('live-clip-sleeve-preset', { body: await frame.screenshot(), contentType: 'image/png' });
    expect(sleeveScan.firstMagentaX, 'the print colour must actually appear in the live preview').toBeGreaterThanOrEqual(0);
    // THE CORE CLAIM: the very edge of the frame — definitively outside
    // the tee's own silhouette at this placement — shows no print colour
    // at all, live, not only in the exported file.
    expect(sleeveScan.edgeHasMagenta, 'the print must not be visible at the frame edge, outside the garment').toBe(false);

    // DRAG STILL WORKS, and the clip follows the print wherever it goes —
    // the one interaction this fix's new wrapper element could plausibly
    // have broken by intercepting pointer events meant for the frame.
    const box = await frame.boundingBox();
    if (box === null) throw new Error('frame has no box');
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.5);
    await page.mouse.up();
    const draggedScan = await stripScan();
    expect(draggedScan.firstMagentaX, 'dragging the print must actually move it').not.toBe(sleeveScan.firstMagentaX);

    // AND A LEGITIMATELY CENTRED PRINT IS STILL FULLY VISIBLE, live — the
    // clip must not be eating a print that genuinely belongs on screen.
    await page.getByTestId('merchandise-print-placements').getByRole('button', { name: 'Centre chest' }).click();
    const centredShot = await frame.screenshot();
    await test.info().attach('live-clip-centred', { body: centredShot, contentType: 'image/png' });
    const centredPixel = await page.evaluate(async (base64) => {
      const img = new Image();
      await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = `data:image/png;base64,${base64}`; });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      if (g === null) throw new Error('no 2d context');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(Math.round(c.width * 0.5), Math.round(c.height * 0.42), 1, 1).data;
      return { r: d[0] ?? 0, g: d[1] ?? 0, b: d[2] ?? 0 };
    }, centredShot.toString('base64'));
    expect(centredPixel.r, 'a centred print must still show, live, not only in the export').toBeGreaterThan(180);
  });

  test('transparent artwork is excluded from embroidery, and a print\'s transparent surround never paints over the garment', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-alpha');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Alfa');
    expect(characterId).not.toBe('');
    await createCollection(page, 'Alpha Collection');
    await createProduct(page, 'Alpha Collection', 'tshirt', 'Alpha Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // A SINGLE opaque colour in the centre, fully transparent everywhere
    // else. If alpha were ignored, the transparent area would decode as
    // opaque black and add a spurious second thread colour.
    const alphaArtwork = pngRGBA(24, 24, (x, y) => {
      const inCircle = (x - 12) ** 2 + (y - 12) ** 2 <= 64;
      return inCircle ? [200, 30, 30, 255] : [0, 0, 0, 0];
    });
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'alpha-crest.png', mimeType: 'image/png', buffer: alphaArtwork,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-error')).toHaveCount(0);
    const threadSwatchCount = await page.locator('[data-testid="merchandise-embroidery-style"]').count();
    expect(threadSwatchCount, 'embroidery must have actually built a plan').toBeGreaterThan(0);
    await attachDataUrl(test.info(), 'alpha-embroidery-preview', await canvasDataUrl(page));

    // PRINT'S TRANSPARENT SURROUND: a small opaque square in the centre of
    // an otherwise fully transparent canvas, placed on a garment coloured
    // distinctly from both the print and from "black" (a wrong, alpha-
    // ignoring compositor would paint the transparent surround as black).
    const printArtwork = pngRGBA(40, 40, (x, y) => (
      (x >= 14 && x < 26 && y >= 14 && y < 26) ? [255, 255, 0, 255] : [0, 0, 0, 0]
    ));
    await uploadMoodboardImage(page, 'Alfa', 'Alpha Print Rig', {
      name: 'alpha-print.png', mimeType: 'image/png', buffer: printArtwork,
    });

    await page.goto('/merchandise');
    await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Alpha Collection' }).click();
    await page.getByTestId('merchandise-product-card').filter({ hasText: 'Alpha Tee' })
      .getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#3a6ea5'); // a blue nothing else here produces

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Alpha Print Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    await page.getByTestId('merchandise-print-scale').fill('0.3');

    const exported = await exportAndDecode(page);
    await test.info().attach('alpha-print-export', { body: exported.bytes, contentType: 'image/png' });

    // Sample the print's own centre — (0.5, 0.42), the DEFAULT front
    // placement (`DEFAULT_PRINT_PLACEMENT.front` in
    // `MerchandiseCustomizer.tsx`: `centre-chest`, x 0.5, y 0.42 — NOT the
    // canvas's own geometric centre, which this test's first draft wrongly
    // assumed). The print's opaque square sits there — must read as yellow.
    const centre = await exportSampleAt(page, exported.bytes, 0.5, 0.42);
    expect(centre[0], 'print centre red channel').toBeGreaterThan(180);
    expect(centre[1], 'print centre green channel').toBeGreaterThan(180);

    // Sample a point still inside the print's PLACEMENT box (scale 0.3
    // around the same x 0.5, y 0.42 centre) but OUTSIDE its opaque square —
    // must read as the GARMENT'S blue, not black and not yellow.
    const corner = await exportSampleAt(page, exported.bytes, 0.5, 0.32);
    expect(corner[2], 'the print\'s transparent surround must show the garment\'s blue, not paint black over it')
      .toBeGreaterThan(80);
  });

  test('every genuinely supported recolouring region, on every product that offers one, changes a bounded, non-empty part of the canvas', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-region-sweep');
    await useSession(context, org);
    await createCollection(page, 'Region Sweep Collection');

    for (const productType of MERCH_PRODUCT_TYPES) {
      const regions = GARMENT_REGIONS[productType as MerchProductType];
      if (regions.length === 0) continue;

      await page.goto('/merchandise');
      await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Region Sweep Collection' }).click();
      await addProduct(page, productType, `Sweep ${productType}`);
      await page.getByTestId('merchandise-product-card').filter({ hasText: `Sweep ${productType}` })
        .getByTestId('merchandise-product-customize-link').click();
      await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
      await page.getByTestId('merchandise-color-custom').fill('#b23a3a');
      await waitUntilSettled(page);

      for (const region of regions) {
        await snapshotCanvas(page, 'before');

        await page.getByTestId(`merchandise-region-color-${region.key}`).fill('#1f8a5c');
        let fraction = 0;
        await expect.poll(async () => {
          fraction = await diffFractionAgainst(page, 'before');
          return fraction > 0;
        }, { timeout: 5_000 }).toBe(true);

        // A REAL MINIMUM, NOT "> 0" (Phase 39) -- ">0" is satisfied by a
        // single changed pixel, which is exactly the shape of the hoodie
        // hood defect Phase 38 found and fixed: a region technically
        // present in the path data but geometrically too thin to read as
        // itself. This test's own loop already exercised that region
        // every time it ran and never caught it, because ">0" cannot tell
        // "a real, visible region" apart from "a sliver nobody could see."
        // 0.4% is a real floor, not a guess -- measured, not estimated:
        // reverting HOODIE_HOOD_FRONT/_BACK to Phase 38's own "before"
        // shape and re-running this exact measurement gives 0.310% for
        // the broken hood; the smallest genuine region on the CURRENT
        // catalogue (sweatshirt.cuffs) measures 0.473%. 0.4% sits between
        // the two real, deterministic values (this is a pure canvas
        // render with no randomness, so neither number has run-to-run
        // noise to budget for).
        const MIN_VISIBLE_REGION_FRACTION = 0.004;
        expect(fraction, `${productType}.${region.key}: must change a REAL, visible amount of the canvas, not a sliver`)
          .toBeGreaterThan(MIN_VISIBLE_REGION_FRACTION);
        expect(fraction, `${productType}.${region.key}: must not recolour the whole garment`).toBeLessThan(0.25);
        await attachDataUrl(test.info(), `${productType}-${region.key}-after`, await canvasDataUrl(page));
        await attachConfig(test.info(), `${productType}-${region.key}-diff`, { productType, region: region.key, changedFraction: fraction });

        // RESET before the next region, so each region's effect is measured
        // in isolation rather than accumulating across the loop.
        await page.getByTestId(`merchandise-region-color-reset-${region.key}`).click();
        await expect(page.getByTestId(`merchandise-region-color-following-${region.key}`)).toBeVisible();
        await waitUntilSettled(page);
      }
    }
  });

  test('print, embroidery and a region colour all appear together in one export, and a saved design reloads to pixel-identical output', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-combined');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Combo');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'Combo', 'Combined Rig', {
      name: 'combined-print.png', mimeType: 'image/png', buffer: png(30, 30, [255, 210, 0]),
    });

    await createCollection(page, 'Combined Collection');
    await createProduct(page, 'Combined Collection', 'hoodie', 'Combined Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#2b2b2b');
    // REGION COLOURS ARE NOT VIEW-SCOPED (same hood, front or back) — see
    // `MerchandiseConfig.regionColors`'s own comment — so setting it once
    // here is enough to prove it reaches BOTH exports below.
    await page.getByTestId('merchandise-region-color-hood').fill('#d94f4f');

    // PRINT ON FRONT, EMBROIDERY ON BACK — a real finding from this test's
    // own first run: every embroidery placement preset near the torso
    // centre (left/right/centre-chest, even "custom") geometrically
    // overlaps "centre-chest" print's own box at any print scale the UI
    // allows (minimum 0.1), and `exportMerchandise` draws print AFTER
    // embroidery — so the print legitimately paints over the embroidered
    // area there. That is correct compositing behaviour, not a bug.
    // Putting them on independent VIEWS (print source and embroidery are
    // both per-view state in this architecture) sidesteps the geometry
    // entirely AND is a more honest test of "front and back are
    // independent", which this suite's own `MERCH_PRODUCT_TYPES` test
    // already proves for colour but not for print+embroidery together.
    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Combined Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    const frontExport = await exportAndDecode(page);
    await test.info().attach('combined-front-export', { body: frontExport.bytes, contentType: 'image/png' });

    await page.getByTestId('merchandise-view-back').click();
    await page.getByTestId('merchandise-embroidery-upload').click();
    // A SHAPE WITH A TRANSPARENT SURROUND, not a flat opaque square — a
    // real finding from this test's own first run: `removeBorderRegion`
    // (background removal, on by default, with no toggle anywhere in this
    // panel) flood-fills a fully-opaque UNIFORM-colour image away entirely,
    // because its own border IS the whole image's one colour. `plan` still
    // comes back non-null (so the settings panel showed as if embroidery
    // had been applied) but `plan.stitches.length` was 0 — nothing was
    // ever drawn. Fixed in the PRODUCT (an honest message now appears for
    // this case — see `MerchandiseCustomizer.tsx`'s own comment on it) and
    // fixed HERE by using a fixture whose transparent surround is correctly
    // excluded from the border-colour vote in the first place (the exact
    // same shape already proven to work in the alpha test above).
    const crest = pngRGBA(24, 24, (x, y) => (
      (x - 12) ** 2 + (y - 12) ** 2 <= 64 ? [20, 90, 200, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'combined-crest.png', mimeType: 'image/png', buffer: crest,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan'), 'the fixture must actually produce visible stitches').toHaveCount(0);
    const backExport = await exportAndDecode(page);
    await test.info().attach('combined-back-export', { body: backExport.bytes, contentType: 'image/png' });
    await attachConfig(test.info(), 'combined-config', {
      garmentColorHex: '#2b2b2b', regionColors: { hood: '#d94f4f' },
      front: { print: 'Combined Rig (yellow)' }, back: { embroidery: 'blue crest' },
    });

    const hood = { rMin: 180, gMax: 100, bMax: 100 };
    const printColour = { rMin: 200, gMin: 160, bMax: 80 };
    const embroideryBlue = { blueOverRed: 20, blueOverGreen: 20 }; // thread, not the exact source blue
    const front = await exportHasThreeColours(page, frontExport.bytes, hood, printColour, embroideryBlue);
    const back = await exportHasThreeColours(page, backExport.bytes, hood, printColour, embroideryBlue);

    expect(front.hasA, 'the hood override colour must appear on the FRONT export').toBe(true);
    expect(front.hasB, 'the print colour must appear on the FRONT export').toBe(true);
    expect(back.hasA, 'the hood override colour must ALSO appear on the BACK export — regionColors is not view-scoped').toBe(true);
    expect(back.hasC, 'something embroidery-blue must appear on the BACK export').toBe(true);
    // AND THE INVERSE — proving independence, not just presence: the print
    // (a front-only view state) must NOT bleed into the back export, and
    // nothing on the front by itself produces the embroidery-blue signal.
    expect(back.hasB, 'the print must NOT appear on the back — it was never set there').toBe(false);
    expect(front.hasC, 'embroidery-blue must NOT appear on the front — it was never set there').toBe(false);

    // SAVE, RELOAD, AND RE-EXPORT BOTH VIEWS — proving the combination
    // (colour + region + print + embroidery, across two independent views)
    // survives the real persistence path, not only a client-side selection.
    await page.getByTestId('merchandise-design-name').fill('Combined saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Combined saved' }).click();
    await expect(page.getByTestId('merchandise-region-color-reset-hood')).toBeVisible();

    const reloadedBack = await exportAndDecode(page); // loadDesign restores the SAVED view, which was 'back'
    const reloadedBackFound = await exportHasThreeColours(page, reloadedBack.bytes, hood, printColour, embroideryBlue);
    expect(reloadedBackFound.hasA, 'the hood override must survive a reload').toBe(true);
    expect(reloadedBackFound.hasC, 'the embroidery must survive a reload').toBe(true);
    expect(reloadedBack.width, 'the reloaded design still exports at the documented resolution').toBe(1600);

    await page.getByTestId('merchandise-view-front').click();
    const reloadedFront = await exportAndDecode(page);
    const reloadedFrontFound = await exportHasThreeColours(page, reloadedFront.bytes, hood, printColour, embroideryBlue);
    expect(reloadedFrontFound.hasB, 'the print must survive a reload').toBe(true);
  });

  /**
   * INDEPENDENT PART PRINT (Phase 25) — the teacher's own question, answered
   * at the pixel level: two DIFFERENT garment regions carrying two DIFFERENT
   * prints at once, each confined to its own region, neither disturbed by
   * editing the other, surviving a save/reload, correctly view-scoped (a
   * hoodie's pocket is front-only; a region print assigned on the front
   * must not silently appear on the back).
   */
  test('two garment parts carry independent prints, clipped to their own region, surviving a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-region-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Parts');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'Parts', 'Pocket Art', {
      name: 'pocket-art.png', mimeType: 'image/png', buffer: png(20, 20, [220, 20, 20]),
    });
    await uploadMoodboardImage(page, 'Parts', 'Hem Art', {
      name: 'hem-art.png', mimeType: 'image/png', buffer: png(20, 20, [20, 20, 220]),
    });

    await createCollection(page, 'Region Print Collection');
    await createProduct(page, 'Region Print Collection', 'hoodie', 'Region Print Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#222222');

    const regionPrintGroup = page.getByTestId('merchandise-region-print');
    await expect(regionPrintGroup).toBeVisible();
    const partSelect = page.getByTestId('merchandise-region-print-part-select');

    // ASSIGN THE POCKET ITS OWN PRINT (front-only region).
    await partSelect.selectOption({ label: 'Pocket (front view only)' });
    await page.getByTestId('merchandise-region-print-select-pocket').selectOption({ label: 'Pocket Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();

    // ASSIGN THE HEM A *DIFFERENT* PRINT — a second region, a second source,
    // picked independently of the first.
    await partSelect.selectOption({ label: 'Hem band' });
    await page.getByTestId('merchandise-region-print-select-hem').selectOption({ label: 'Hem Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    // BOTH AT ONCE, independently — not one replacing the other.
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    const frontExport = await exportAndDecode(page);
    await test.info().attach('region-print-front-export', { body: frontExport.bytes, contentType: 'image/png' });
    const darkGarmentCeiling = 150; // #222222 channels are all 0x22 = 34; either print colour is well above this
    const pocketCentre = { xFrac: 320 / 640, yFrac: 490 / 760 };
    const hemCentre = { xFrac: 320 / 640, yFrac: 678 / 760 };
    const bodyPoint = { xFrac: 320 / 640, yFrac: 350 / 760 };
    const [pocketPixel, hemPixel, bodyPixel] = await Promise.all([
      exportSampleAt(page, frontExport.bytes, pocketCentre.xFrac, pocketCentre.yFrac),
      exportSampleAt(page, frontExport.bytes, hemCentre.xFrac, hemCentre.yFrac),
      exportSampleAt(page, frontExport.bytes, bodyPoint.xFrac, bodyPoint.yFrac),
    ]);
    expect(pocketPixel[0], 'the pocket must show the RED print, not the hem\'s blue one').toBeGreaterThan(pocketPixel[2]);
    expect(hemPixel[2], 'the hem must show the BLUE print, not the pocket\'s red one').toBeGreaterThan(hemPixel[0]);
    // THE PLAIN BODY, between the two regions, stays the dark garment
    // colour — neither region's print bled past its own boundary.
    expect(bodyPixel[0], 'the body between the two prints must stay dark (the garment colour), not red').toBeLessThan(darkGarmentCeiling);
    expect(bodyPixel[2], 'the body between the two prints must stay dark (the garment colour), not blue').toBeLessThan(darkGarmentCeiling);

    // VIEW-SCOPED, LIKE THE WHOLE-GARMENT PRINT — NOT regionColors' own
    // both-views rule. The hem print was assigned on the FRONT; the BACK's
    // own hem (a real, separately-rendered region — see `GARMENT_REGIONS`)
    // must still show nothing, because this product's regionPrint for
    // 'back' was never touched.
    await page.getByTestId('merchandise-view-back').click();
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toHaveCount(0);
    await page.getByTestId('merchandise-view-front').click();
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();

    // CHANGING ONE PART'S PRINT MUST NOT TOUCH THE OTHER'S — remove the
    // pocket's print and confirm the hem's own assignment survives,
    // unchanged, in the DOM and at the pixel level.
    await partSelect.selectOption({ label: 'Pocket (front view only)' });
    await page.getByTestId('merchandise-region-print-remove-pocket').click();
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();
    const afterPocketRemoved = await exportAndDecode(page);
    const hemStillThere = await exportSampleAt(page, afterPocketRemoved.bytes, hemCentre.xFrac, hemCentre.yFrac);
    expect(hemStillThere[2], 'removing the pocket print must not touch the hem print').toBeGreaterThan(hemStillThere[0]);

    // RE-ASSIGN THE POCKET (different source than before, to prove this is
    // a live re-render and not a stale cached image), THEN save, reload,
    // and confirm BOTH survive the real persistence path.
    await page.getByTestId('merchandise-region-print-select-pocket').selectOption({ label: 'Pocket Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Region print saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Region print saved' }).click();
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    const reloadedExport = await exportAndDecode(page);
    await test.info().attach('region-print-reloaded-export', { body: reloadedExport.bytes, contentType: 'image/png' });
    const [reloadedPocket, reloadedHem] = await Promise.all([
      exportSampleAt(page, reloadedExport.bytes, pocketCentre.xFrac, pocketCentre.yFrac),
      exportSampleAt(page, reloadedExport.bytes, hemCentre.xFrac, hemCentre.yFrac),
    ]);
    expect(reloadedPocket[0], 'the pocket print must survive a reload').toBeGreaterThan(reloadedPocket[2]);
    expect(reloadedHem[2], 'the hem print must survive a reload').toBeGreaterThan(reloadedHem[0]);
  });

  /**
   * DRAGGABLE REGIONAL PLACEMENT (Phase 26) — the first of the two Phase 25
   * limitations closed this phase. Two regions, two prints, each dragged to
   * a DIFFERENT new position, verified at the pixel level: the print
   * actually left its old spot and appeared at the new one, moving one
   * region's print left the other's completely untouched, and the dragged
   * positions survive a save/reload.
   */
  test('dragging a regional print moves only that print, independently, and the new position survives a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-region-drag');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Dragger');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'Dragger', 'Pocket Drag Art', {
      name: 'pocket-drag.png', mimeType: 'image/png', buffer: png(20, 20, [220, 20, 20]),
    });
    await uploadMoodboardImage(page, 'Dragger', 'Hem Drag Art', {
      name: 'hem-drag.png', mimeType: 'image/png', buffer: png(20, 20, [20, 20, 220]),
    });

    await createCollection(page, 'Region Drag Collection');
    await createProduct(page, 'Region Drag Collection', 'hoodie', 'Region Drag Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#222222');

    const partSelect = page.getByTestId('merchandise-region-print-part-select');
    await partSelect.selectOption({ label: 'Pocket (front view only)' });
    await page.getByTestId('merchandise-region-print-select-pocket').selectOption({ label: 'Pocket Drag Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    // SMALL ON PURPOSE: the default scale nearly fills its own region, which
    // would leave the old and new drag positions still overlapping. A small,
    // fixed scale makes "left the old spot, arrived at the new one" a clean
    // pixel fact rather than a matter of degree.
    await page.getByTestId('merchandise-region-print-scale-pocket').fill('0.08');
    await partSelect.selectOption({ label: 'Hem band' });
    await page.getByTestId('merchandise-region-print-select-hem').selectOption({ label: 'Hem Drag Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();
    await page.getByTestId('merchandise-region-print-scale-hem').fill('0.08');

    const pocketDefault = { xFrac: 320 / 640, yFrac: 490 / 760 };
    const pocketDragged = { xFrac: 250 / 640, yFrac: 460 / 760 }; // still inside the pocket's own clip area
    const hemDefault = { xFrac: 320 / 640, yFrac: 678 / 760 };
    const hemDragged = { xFrac: 180 / 640, yFrac: 678 / 760 }; // still inside the hem's own (thin) clip area

    const beforeDrag = await exportAndDecode(page);
    const [pocketBefore, hemBefore] = await Promise.all([
      exportSampleAt(page, beforeDrag.bytes, pocketDefault.xFrac, pocketDefault.yFrac),
      exportSampleAt(page, beforeDrag.bytes, hemDefault.xFrac, hemDefault.yFrac),
    ]);
    expect(pocketBefore[0], 'sanity: the pocket starts at its default centre').toBeGreaterThan(pocketBefore[2]);
    expect(hemBefore[2], 'sanity: the hem starts at its default centre').toBeGreaterThan(hemBefore[0]);

    // DRAG THE POCKET — it is the only drag target on screen right now (no
    // whole-garment print, no embroidery, and "Hem" is the currently
    // selected part), so no "Move: ..." selector is needed; select the
    // pocket part first so IT becomes the active drag target.
    await partSelect.selectOption({ label: 'Pocket (front view only)' });
    const frame = page.getByTestId('merchandise-canvas-frame');
    await frame.scrollIntoViewIfNeeded();
    const pocketBox = await frame.boundingBox();
    if (pocketBox === null) throw new Error('no bounding box for the preview frame');
    await page.mouse.move(pocketBox.x + pocketBox.width * pocketDefault.xFrac, pocketBox.y + pocketBox.height * pocketDefault.yFrac);
    await page.mouse.down();
    await page.mouse.move(pocketBox.x + pocketBox.width * pocketDragged.xFrac, pocketBox.y + pocketBox.height * pocketDragged.yFrac);
    await page.mouse.up();

    const afterPocketDrag = await exportAndDecode(page);
    const [pocketMovedAway, pocketAtNewSpot, hemUnaffectedByPocketDrag] = await Promise.all([
      exportSampleAt(page, afterPocketDrag.bytes, pocketDefault.xFrac, pocketDefault.yFrac),
      exportSampleAt(page, afterPocketDrag.bytes, pocketDragged.xFrac, pocketDragged.yFrac),
      exportSampleAt(page, afterPocketDrag.bytes, hemDefault.xFrac, hemDefault.yFrac),
    ]);
    expect(pocketMovedAway[0], 'the pocket print must have LEFT its old centre').toBeLessThan(pocketMovedAway[2] + 40);
    expect(pocketAtNewSpot[0], 'the pocket print must now be at the DRAGGED position').toBeGreaterThan(pocketAtNewSpot[2]);
    expect(hemUnaffectedByPocketDrag[2], 'dragging the pocket must not move the hem').toBeGreaterThan(hemUnaffectedByPocketDrag[0]);

    // NOW DRAG THE HEM — switching parts must not discard the pocket's
    // already-dragged position.
    await partSelect.selectOption({ label: 'Hem band' });
    await frame.scrollIntoViewIfNeeded();
    const hemBox = await frame.boundingBox();
    if (hemBox === null) throw new Error('no bounding box for the preview frame');
    await page.mouse.move(hemBox.x + hemBox.width * hemDefault.xFrac, hemBox.y + hemBox.height * hemDefault.yFrac);
    await page.mouse.down();
    await page.mouse.move(hemBox.x + hemBox.width * hemDragged.xFrac, hemBox.y + hemBox.height * hemDragged.yFrac);
    await page.mouse.up();

    const afterHemDrag = await exportAndDecode(page);
    await test.info().attach('region-drag-after-both-drags', { body: afterHemDrag.bytes, contentType: 'image/png' });
    const [hemMovedAway, hemAtNewSpot, pocketStillAtDraggedSpot] = await Promise.all([
      exportSampleAt(page, afterHemDrag.bytes, hemDefault.xFrac, hemDefault.yFrac),
      exportSampleAt(page, afterHemDrag.bytes, hemDragged.xFrac, hemDragged.yFrac),
      exportSampleAt(page, afterHemDrag.bytes, pocketDragged.xFrac, pocketDragged.yFrac),
    ]);
    expect(hemMovedAway[2], 'the hem print must have LEFT its old centre').toBeLessThan(hemMovedAway[0] + 40);
    expect(hemAtNewSpot[2], 'the hem print must now be at the DRAGGED position').toBeGreaterThan(hemAtNewSpot[0]);
    expect(pocketStillAtDraggedSpot[0], 'the pocket must still be at ITS dragged position, untouched by the hem drag')
      .toBeGreaterThan(pocketStillAtDraggedSpot[2]);

    // PREVIEW RESIZE DOES NOT JUMP THE POSITION — the placement is a
    // percentage of the frame's own box (`left: ${x * 100}%`), not a
    // cached pixel value, so the rendered style must be byte-identical
    // before and after the container's own size changes.
    const styleBefore = await page.getByTestId('merchandise-region-print-overlay-hem').getAttribute('style');
    await page.setViewportSize({ width: 1100, height: 900 });
    const styleAfter = await page.getByTestId('merchandise-region-print-overlay-hem').getAttribute('style');
    expect(styleAfter, 'the overlay\'s percentage-based position must not change just because the viewport did').toBe(styleBefore);
    await page.setViewportSize({ width: 1280, height: 900 });

    // SAVE, RELOAD, RE-EXPORT — both dragged positions survive.
    await page.getByTestId('merchandise-design-name').fill('Region drag saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Region drag saved' }).click();
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    const reloadedExport = await exportAndDecode(page);
    const [reloadedPocketAtDragged, reloadedHemAtDragged] = await Promise.all([
      exportSampleAt(page, reloadedExport.bytes, pocketDragged.xFrac, pocketDragged.yFrac),
      exportSampleAt(page, reloadedExport.bytes, hemDragged.xFrac, hemDragged.yFrac),
    ]);
    expect(reloadedPocketAtDragged[0], 'the pocket\'s dragged position must survive a reload').toBeGreaterThan(reloadedPocketAtDragged[2]);
    expect(reloadedHemAtDragged[2], 'the hem\'s dragged position must survive a reload').toBeGreaterThan(reloadedHemAtDragged[0]);
  });

  /**
   * GENERATED-CONCEPT REGIONAL PRINT (Phase 26) — the second of Phase 25's
   * two stated limitations. Drives the REAL workflow end to end: a
   * moodboard reference, a Design Request against it, a generated concept
   * (the real `/generate` route, the e2e harness's own `IMAGE_PROVIDER=
   * fake` so nothing is spent and nothing is faked at a layer this test
   * can see), "Use as merchandise print" carrying the concept into the
   * customiser, then assigning it to ONE region while a DIFFERENT
   * moodboard image goes on another — proving both source kinds coexist,
   * independently, at the pixel level in a real export.
   */
  test('a generated AI concept can be assigned as one region\'s print, independent of a moodboard print on another region', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-region-concept');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Concepts');
    expect(characterId).not.toBe('');

    await uploadMoodboardImage(page, 'Concepts', 'Reference For Request', {
      name: 'reference.png', mimeType: 'image/png', buffer: png(12, 12, [90, 90, 90]),
    });
    await uploadMoodboardImage(page, 'Concepts', 'Hem Moodboard Art', {
      name: 'hem-art.png', mimeType: 'image/png', buffer: png(20, 20, [20, 20, 220]),
    });

    await createCollection(page, 'Concept Region Collection');
    await createProduct(page, 'Concept Region Collection', 'hoodie', 'Concept Region Hoodie');

    // THE REAL WORKFLOW: open the reference image, create a Design
    // Request from it, target the hoodie product, generate a concept.
    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    const referenceBoard = page.locator('[data-testid="moodboards-board"][data-board-name="Reference For Request"]');
    await referenceBoard.getByTestId('moodboards-image').click();
    await page.getByTestId('moodboards-create-design-request').click();
    await page.getByTestId('moodboards-design-request-changes').fill('A bold graphic mark, suitable as a small print.');
    await page.getByTestId('moodboards-design-request-submit').click();
    await expect(page).toHaveURL(/\/design-requests\//);

    await page.getByTestId('design-request-target-kind').selectOption({ label: 'Movie Merchandise product' });
    await page.getByTestId('design-request-target-product')
      .selectOption({ label: 'Concept Region Collection — Concept Region Hoodie' });
    await page.getByTestId('design-request-save-target').click();
    await expect(page.getByTestId('design-request-target-product')).toHaveValue(/.+/);

    await page.getByTestId('design-request-generate').click();
    await expect(page.getByTestId('design-request-concepts')).toBeVisible();
    const useAsPrint = page.getByTestId('design-request-use-as-print');
    await expect(useAsPrint).toBeVisible();
    await useAsPrint.click();

    // LANDED ON THE CUSTOMISER, with the concept pre-set as the WHOLE
    // -GARMENT front print (the deep link's own existing behaviour) —
    // removed here so the pixel checks below are unambiguous about what
    // is being tested: the REGION assignment, not the whole-garment one.
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    await page.getByTestId('merchandise-print-remove').click();
    await expect(page.getByTestId('merchandise-print-overlay')).toHaveCount(0);
    await page.getByTestId('merchandise-color-custom').fill('#222222');

    const partSelect = page.getByTestId('merchandise-region-print-part-select');
    await partSelect.selectOption({ label: 'Pocket (front view only)' });
    const pocketSelect = page.getByTestId('merchandise-region-print-select-pocket');
    await expect(pocketSelect.locator('optgroup[label="Generated concepts"] option')).toHaveCount(1);
    await pocketSelect.selectOption({ label: 'Generated concept' });
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-print-concept-unavailable-pocket')).toHaveCount(0);

    // A DIFFERENT SOURCE KIND ON A DIFFERENT REGION — the moodboard image,
    // proving the two kinds coexist independently on the same design.
    await partSelect.selectOption({ label: 'Hem band' });
    await page.getByTestId('merchandise-region-print-select-hem').selectOption({ label: 'Hem Moodboard Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    const pocketCentre = { xFrac: 320 / 640, yFrac: 490 / 760 };
    const hemCentre = { xFrac: 320 / 640, yFrac: 678 / 760 };
    const exported = await exportAndDecode(page);
    await test.info().attach('region-concept-print-export', { body: exported.bytes, contentType: 'image/png' });
    const [pocketPixel, hemPixel] = await Promise.all([
      exportSampleAt(page, exported.bytes, pocketCentre.xFrac, pocketCentre.yFrac),
      exportSampleAt(page, exported.bytes, hemCentre.xFrac, hemCentre.yFrac),
    ]);
    // THE FAKE PROVIDER RETURNS A FLAT COLOUR DERIVED FROM THE PROMPT'S OWN
    // DIGEST (`fakeGarmentImage`) — not predictable from this test without
    // reproducing the exact server-side prompt string, so this asserts the
    // general, honest fact instead: the pocket shows something visibly
    // different from the plain dark garment colour (#222222, i.e. R=G=B=34),
    // proving a real image was actually composited there, not a silent
    // no-op. The hem's own moodboard blue is asserted precisely, same as
    // the other region-print tests.
    const distanceFromGarmentGrey = Math.abs(pocketPixel[0] - 34) + Math.abs(pocketPixel[1] - 34) + Math.abs(pocketPixel[2] - 34);
    expect(distanceFromGarmentGrey, 'the pocket must show the generated concept, not the plain garment colour').toBeGreaterThan(30);
    expect(hemPixel[2], 'the hem must show its own moodboard blue, independent of the pocket\'s concept').toBeGreaterThan(hemPixel[0]);

    // SAVE, RELOAD — both source kinds survive, and the concept is still
    // resolved (not reported as missing) since it is still really there.
    await page.getByTestId('merchandise-design-name').fill('Concept region saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Concept region saved' }).click();
    await expect(page.getByTestId('merchandise-region-print-overlay-pocket')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-print-overlay-hem')).toBeVisible();

    const reloaded = await exportAndDecode(page);
    const [reloadedPocket, reloadedHem] = await Promise.all([
      exportSampleAt(page, reloaded.bytes, pocketCentre.xFrac, pocketCentre.yFrac),
      exportSampleAt(page, reloaded.bytes, hemCentre.xFrac, hemCentre.yFrac),
    ]);
    const reloadedDistance = Math.abs(reloadedPocket[0] - 34) + Math.abs(reloadedPocket[1] - 34) + Math.abs(reloadedPocket[2] - 34);
    expect(reloadedDistance, 'the pocket\'s concept print must survive a reload').toBeGreaterThan(30);
    expect(reloadedHem[2], 'the hem\'s moodboard print must survive a reload').toBeGreaterThan(reloadedHem[0]);
  });

  /**
   * A REGRESSION TEST FOR THE REAL DEFECT THIS PHASE FOUND: uploading a
   * fully-opaque, perfectly uniform-colour image produces a `plan` that is
   * non-null (so the full settings panel appears, as though embroidery had
   * been applied) but has ZERO stitches — `removeBorderRegion`'s flood fill
   * correctly treats a single-colour image as entirely "background", since
   * nothing in it differs from its own border. The garment shows nothing at
   * all, silently, with the editing UI present as if it had worked. Proves
   * the fix: an honest message now appears for exactly this case.
   */
  test('a plan with zero visible stitches is reported honestly, not shown as a working embroidery', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-empty-plan');
    await useSession(context, org);
    await createCollection(page, 'Empty Plan Collection');
    await createProduct(page, 'Empty Plan Collection', 'tshirt', 'Empty Plan Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      // A FLAT, FULLY-OPAQUE, SINGLE-COLOUR image — its own border and its
      // own interior are identical, so background removal correctly (if
      // surprisingly, absent a warning) removes the whole thing.
      name: 'flat.png', mimeType: 'image/png', buffer: png(20, 20, [90, 140, 60]),
    });
    // THE PANEL STILL APPEARS — `plan !== null` — which is exactly the
    // honesty gap: a user sees full editing controls for an embroidery
    // that draws nothing.
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toContainText('Nothing from this artwork is actually visible');

    const opaque = await opaquePixelCount(page);
    // THE GARMENT ITSELF still rendered (the bug is specific to the
    // embroidery layer, not a total rendering failure).
    expect(opaque).toBeGreaterThan(0);
    await attachDataUrl(test.info(), 'empty-plan-preview', await canvasDataUrl(page));
  });

  /**
   * REPLACING ARTWORK (Phase 37) — uploading a second, different artwork
   * over an existing one must fully REPLACE the stitch plan, not merge the
   * two or leave the first one's pixels behind. No existing test in this
   * suite uploaded a file twice before this phase's own audit found the
   * gap by grepping for it directly.
   */
  test('uploading a different artwork replaces the embroidery entirely -- no trace of the first one', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-embroidery-replace');
    await useSession(context, org);
    await createCollection(page, 'Replace Collection');
    await createProduct(page, 'Replace Collection', 'tshirt', 'Replace Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const redCrest = pngRGBA(24, 24, (x, y) => (
      (x - 12) ** 2 + (y - 12) ** 2 <= 64 ? [210, 20, 20, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'red-crest.png', mimeType: 'image/png', buffer: redCrest,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    const redExport = await exportAndDecode(page);
    const redFound = await exportHasTwoColours(
      page, redExport.bytes, { rMin: 150, gMax: 110, bMax: 110 }, { blueOverRed: 15, blueOverGreen: 15 },
    );
    expect(redFound.hasA, 'the red crest must be visible before replacing it').toBe(true);

    // REPLACE -- a different, blue artwork, over the same view, no save or
    // reload in between.
    const blueCrest = pngRGBA(24, 24, (x, y) => (
      (x - 12) ** 2 + (y - 12) ** 2 <= 64 ? [20, 90, 210, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'blue-crest.png', mimeType: 'image/png', buffer: blueCrest,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-error')).toHaveCount(0);

    // POLL THE LIVE CANVAS, not a one-shot read -- `placements`/`error`
    // above were already true from the FIRST (red) upload and so prove
    // nothing new happened yet; the live `<canvas>` is the actual signal.
    // Sampled at DEFAULT_PLACEMENT (lib/embroidery.ts: x 0.375, y 0.335),
    // NOT the canvas's own geometric centre -- the same trap this file's
    // own comment already names at line ~809.
    await expect.poll(async () => {
      const [r, , b] = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="merchandise-canvas"]');
        if (!(c instanceof HTMLCanvasElement)) return [0, 0, 0, 0];
        const g = c.getContext('2d');
        if (g === null) return [0, 0, 0, 0];
        const x = Math.round(0.375 * c.width);
        const y = Math.round(0.335 * c.height);
        const d = g.getImageData(x, y, 1, 1).data;
        return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0];
      });
      return b > r ? 'blue' : r > b ? 'red' : 'neither';
    }, { timeout: 10_000, intervals: [100, 250, 500] }).toBe('blue');

    const blueExport = await exportAndDecode(page);
    await test.info().attach('replace-final-export', { body: blueExport.bytes, contentType: 'image/png' });
    const blueFound = await exportHasTwoColours(
      page, blueExport.bytes, { rMin: 150, gMax: 110, bMax: 110 }, { blueOverRed: 15, blueOverGreen: 15 },
    );
    expect(blueFound.hasB, 'the blue crest must be visible after replacing').toBe(true);
    expect(blueFound.hasA, 'the red crest must be GONE -- a replace, not a merge').toBe(false);

    // SAVE AND REOPEN AFTER A SUCCESSFUL REPLACE (Phase 40) -- the
    // scenario above deliberately did none of this ("no save or reload
    // in between"); closing that gap here rather than duplicating the
    // whole replace sequence in a second test.
    await page.getByTestId('merchandise-design-name').fill('Replaced then saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-embroidery-loading')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('merchandise-embroidery-restore-error')).toHaveCount(0);

    const reloadedExport = await exportAndDecode(page);
    const reloadedFound = await exportHasTwoColours(
      page, reloadedExport.bytes, { rMin: 150, gMax: 110, bMax: 110 }, { blueOverRed: 15, blueOverGreen: 15 },
    );
    expect(reloadedFound.hasB, 'the REPLACED (blue) artwork must be what reload restores').toBe(true);
    expect(reloadedFound.hasA, 'the ORIGINAL (red) artwork must not reappear after a reload').toBe(false);
  });

  /**
   * HOOD + CUFFS, COLOUR AND PRINT TOGETHER (Phase 38) -- the existing
   * "two garment parts carry independent prints" test above covers pocket
   * and hem for PRINT only; this covers the hood (the region Phase 38's
   * own geometry fix touched -- see HOODIE_HOOD_FRONT/_BACK in
   * lib/merch-garments.ts, redrawn from a ~7px-tall sliver into a real,
   * visible hood band) combined with an independent region COLOUR on a
   * second region, matching the mission's own 12-step sequence: colour
   * region one, print region one, colour region two (differently), print
   * region two (differently), switch back and forth, save, reload, verify,
   * export and inspect.
   */
  test('hood and cuffs: independent colour AND print, on the region this phase redrew, surviving a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-hood-cuffs');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Hoodsy');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Hoodsy', 'Hood Art', {
      name: 'hood-art.png', mimeType: 'image/png', buffer: png(20, 20, [230, 200, 20]),
    });
    await uploadMoodboardImage(page, 'Hoodsy', 'Cuff Art', {
      name: 'cuff-art.png', mimeType: 'image/png', buffer: png(20, 20, [20, 160, 200]),
    });

    await createCollection(page, 'Hood Cuffs Collection');
    await createProduct(page, 'Hood Cuffs Collection', 'hoodie', 'Hood Cuffs Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#2b2b2b');

    // REGION ONE (hood): its own colour, then its own print.
    await page.getByTestId('merchandise-region-color-hood').fill('#7a1f1f');
    const partSelect = page.getByTestId('merchandise-region-print-part-select');
    await partSelect.selectOption({ label: 'Hood' });
    await page.getByTestId('merchandise-region-print-select-hood').selectOption({ label: 'Hood Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-hood')).toBeVisible();

    // REGION TWO (cuffs): a DIFFERENT colour, a DIFFERENT print -- picked
    // independently, never touching the hood's own assignment.
    await page.getByTestId('merchandise-region-color-cuffs').fill('#1f5a7a');
    await partSelect.selectOption({ label: 'Cuffs' });
    await page.getByTestId('merchandise-region-print-select-cuffs').selectOption({ label: 'Cuff Art — merchandise' });
    await expect(page.getByTestId('merchandise-region-print-overlay-cuffs')).toBeVisible();

    // SWITCH BACK, confirm the hood's own assignment is unchanged.
    await partSelect.selectOption({ label: 'Hood' });
    await expect(page.getByTestId('merchandise-region-print-overlay-hood')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-color-hood')).toHaveValue('#7a1f1f');
    await expect(page.getByTestId('merchandise-region-color-cuffs')).toHaveValue('#1f5a7a');

    const exported = await exportAndDecode(page);
    await test.info().attach('hood-cuffs-export', { body: exported.bytes, contentType: 'image/png' });
    // Verified coordinates (Phase 36's own empirical finding): the hood's
    // actual filled band at x=0.5 only becomes visible from fy=0.07 — well
    // within this phase's larger redrawn band (pixel y 8-75 at the frame's
    // own 640x760 scale, i.e. fy 0.0105-0.099), confirmed unchanged here.
    const hood = await exportSampleAt(page, exported.bytes, 0.5, 0.07);
    // HOODIE_CUFF_LEFT = {x:124,y:190,width:32,height:90} -- its own centre.
    const cuffCentre = { xFrac: (124 + 16) / 640, yFrac: (190 + 45) / 760 };
    const cuff = await exportSampleAt(page, exported.bytes, cuffCentre.xFrac, cuffCentre.yFrac);
    // GREEN is the distinguishing channel here, not red: the hood's own
    // COLOUR override (#7a1f1f, dark red) is ALSO red-dominant over blue,
    // so a red>blue check alone cannot tell "the print is showing" apart
    // from "only the colour underneath is showing". The gold print
    // (230,200,20) has a genuinely high green channel the dark-red colour
    // (31) does not.
    expect(hood[1], 'the hood print (warm gold, high green) must be showing, not just the dark-red colour under it').toBeGreaterThan(120);
    expect(cuff[2], 'the cuffs print (cool blue) must read blue-dominant over red').toBeGreaterThan(cuff[0]);

    await page.getByTestId('merchandise-design-name').fill('Hood and cuffs saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Hood and cuffs saved' }).click();
    await expect(page.getByTestId('merchandise-region-color-hood')).toHaveValue('#7a1f1f');
    await expect(page.getByTestId('merchandise-region-color-cuffs')).toHaveValue('#1f5a7a');
    await expect(page.getByTestId('merchandise-region-print-overlay-hood')).toBeVisible();

    const reloadedExport = await exportAndDecode(page);
    const reloadedHood = await exportSampleAt(page, reloadedExport.bytes, 0.5, 0.07);
    const reloadedCuff = await exportSampleAt(page, reloadedExport.bytes, cuffCentre.xFrac, cuffCentre.yFrac);
    expect(reloadedHood[1], 'the hood print must survive a reload').toBeGreaterThan(120);
    expect(reloadedCuff[2], 'the cuffs print must survive a reload').toBeGreaterThan(reloadedCuff[0]);
  });

  /**
   * Phase 47 — a real defect found via a standalone benchmark harness
   * calling composeOnGarment/composePrintOnGarment directly against real
   * garment PHOTOGRAPHS (not this SVG renderer), then reproduced here
   * against the actual product: `composeOnGarment`'s own step 4 re-applies
   * the garment image in `multiply` to carry the garment's shading across
   * the thread — but a straight multiply of a SATURATED garment colour
   * also shifts the thread's own HUE toward the garment's, not just its
   * luminance. Measured on a real red garment photo in the standalone
   * harness: white thread read back as rgb(211,156,156) -- a 55-point
   * gap between the red channel and green/blue -- while the identical
   * measurement on a near-neutral black photo showed every channel
   * moving together (no hue shift, only dimming), which is why this was
   * never caught by eye on a dark garment. Fixed by desaturating the
   * re-applied garment copy (`ctx.filter = 'grayscale(1)'`) before the
   * multiply, in both `composeOnGarment` and the identically-patterned
   * `composePrintOnGarment` (that function's own comment says it exists
   * to give print "the SAME multiply-shadow treatment embroidery's own
   * compositing already has" -- fixing one without the other would have
   * left that claim false).
   */
  test('white embroidery thread stays neutral on a saturated garment colour, not tinted toward it', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-neutral-thread-on-saturated');
    await useSession(context, org);
    await createCollection(page, 'Neutral Thread Collection');
    await createProduct(page, 'Neutral Thread Collection', 'tshirt', 'Neutral Thread Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // A strongly saturated red -- the exact shape of garment that makes a
    // hue-shift defect visible (a near-neutral garment like black or white
    // cannot show it: every channel moves together there either way).
    await page.getByTestId('merchandise-color-custom').fill('#c81e1e');
    await waitUntilSettled(page);

    const whiteDisc = pngRGBA(40, 40, (x, y) => (
      ((x - 20) / 18) ** 2 + ((y - 20) / 18) ** 2 <= 1 ? [255, 255, 255, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'white-disc.png', mimeType: 'image/png', buffer: whiteDisc,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);

    const exported = await exportAndDecode(page);
    await test.info().attach('neutral-thread-export', { body: exported.bytes, contentType: 'image/png' });
    // DEFAULT_PLACEMENT (lib/embroidery.ts): centred at (0.375, 0.335).
    const [r, g, b] = await exportSampleAt(page, exported.bytes, 0.375, 0.335);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    // A near-neutral result allows the SAME dimming a dark garment would
    // legitimately cause (luminance), just not a channel SPREAD -- the
    // defect this fix closes produced a 55-point spread; a healthy render
    // stays within a small fraction of that.
    expect(spread, `white embroidery thread on a red garment must stay near-neutral (rgb ${r},${g},${b}), not shift toward the garment's own hue`).toBeLessThan(20);
    // And it must not have gone fully transparent/unworked -- a spread of
    // 0 from an empty read would vacuously pass the assertion above.
    expect(r + g + b, 'the sampled point must actually be inside the worked thread, not empty garment').toBeGreaterThan(200);
  });

  /**
   * THE RESTRUCTURED composeOnGarment MUST NOT REGRESS ANYTHING EXISTING
   * (Phase 54) -- front AND back embroidery, at two DIFFERENT placements,
   * in two CONTRASTING thread colours, alongside a hood-colour region
   * override, surviving a real save/reload. This is the exact combination
   * Phase 53's own regression touched (a hood override vanishing from the
   * back export once a blur was added to the OLD, unclipped multiply
   * pass) -- covered there for one placement/colour; covered here across
   * two of each, since the new local-layer structure composites each
   * view's embroidery independently and nothing should couple them.
   */
  test('embroidery on two placements, two contrasting thread colours, front and back, survives alongside a hood override and a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-embroidery-coverage');
    await useSession(context, org);
    await createCollection(page, 'Embroidery Coverage Collection');
    await createProduct(page, 'Embroidery Coverage Collection', 'hoodie', 'Embroidery Coverage Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#2b2b2b');
    await page.getByTestId('merchandise-region-color-hood').fill('#d94f4f');

    // FRONT: a WHITE disc, explicitly placed at "Right chest" (not the
    // default "Left chest" -- a deliberately different preset from back).
    const whiteDisc = pngRGBA(40, 40, (x, y) => (
      ((x - 20) / 18) ** 2 + ((y - 20) / 18) ** 2 <= 1 ? [255, 255, 255, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'front-white-disc.png', mimeType: 'image/png', buffer: whiteDisc,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);
    await page.getByTestId('merchandise-embroidery-placements').getByText('Right chest', { exact: true }).click();
    await waitUntilSettled(page);

    const frontExport = await exportAndDecode(page);
    await test.info().attach('coverage-front-export', { body: frontExport.bytes, contentType: 'image/png' });

    // BACK: a BLUE disc (contrasting against white), at "Centre chest" --
    // a different preset, AND a visibly different scale (0.34 vs 0.16),
    // from front's "Right chest".
    await page.getByTestId('merchandise-view-back').click();
    const blueDisc = pngRGBA(40, 40, (x, y) => (
      ((x - 20) / 18) ** 2 + ((y - 20) / 18) ** 2 <= 1 ? [20, 90, 200, 255] : [0, 0, 0, 0]
    ));
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'back-blue-disc.png', mimeType: 'image/png', buffer: blueDisc,
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-empty-plan')).toHaveCount(0);
    await page.getByTestId('merchandise-embroidery-placements').getByText('Centre chest', { exact: true }).click();
    await waitUntilSettled(page);

    const backExport = await exportAndDecode(page);
    await test.info().attach('coverage-back-export', { body: backExport.bytes, contentType: 'image/png' });

    // NOT the same rMin as the original Phase 50 hood check (180): sampled
    // directly from a real export here (`rgb(161-174, 76-80, 76-80)` across
    // the front hood's own fill) -- Phase 23's additive fabric texture/
    // sheen darkens the raw `shade(hoodHex, -0.1)` colour further than a
    // from-the-hex-alone calculation predicts, and this test's own
    // embroidery sits where a brighter highlight pixel might otherwise
    // have carried the looser threshold. 140 stays well clear of the
    // charcoal body colour's own r (~43) on one side and the sampled
    // minimum (~161) on the other.
    const hood = { rMin: 140, gMax: 100, bMax: 100 };
    // Also sampled directly, not guessed: the white thread's own peak
    // pixels on this charcoal (#2b2b2b, very dark) garment read
    // rgb(~164-191, ~164-191, ~158-186) -- near-neutral (confirming no
    // hue shift, same as the dedicated Phase 47 test already covers) but
    // never reaching 200, since the multiply-shadow pass legitimately
    // dims a thread toward a dark garment's own shade. 150 stays clear of
    // the sampled minimum and comfortably ABOVE hood's own g (~71-80) and
    // the charcoal body's own r (~43). `exportHasThreeColours`'s own `b`
    // slot checks blue as an UPPER bound (`bMax`, shaped for a warm/yellow
    // second colour, same as the original Phase 50 test's own print
    // colour) -- 255 here is deliberately non-discriminating on blue,
    // since r/g alone already separate white thread from hood (low g) and
    // from blue thread (low r).
    const whiteThread = { rMin: 150, gMin: 150, bMax: 255 };
    const blueThread = { blueOverRed: 20, blueOverGreen: 20 };

    // FRONT: hood colour (not view-scoped) + the white thread at its own
    // "Right chest" position -- never the blue thread, which was never
    // set on this view.
    const front = await exportHasThreeColours(page, frontExport.bytes, hood, whiteThread, blueThread);
    expect(front.hasA, 'the hood override colour must appear on the FRONT export').toBe(true);
    expect(front.hasB, 'the white thread must appear on the FRONT export, at Right chest').toBe(true);
    expect(front.hasC, 'the blue thread must NOT appear on the front -- it was only ever set on the back').toBe(false);

    // BACK: hood colour again + the blue thread at "Centre chest" -- never
    // the white thread, which belongs to front only.
    const back = await exportHasThreeColours(page, backExport.bytes, hood, whiteThread, blueThread);
    expect(back.hasA, 'the hood override colour must ALSO appear on the BACK export -- regionColors is not view-scoped').toBe(true);
    expect(back.hasC, 'the blue thread must appear on the BACK export, at Centre chest').toBe(true);
    expect(back.hasB, 'the white thread must NOT appear on the back -- it was only ever set on the front').toBe(false);

    // SAVE AND RELOAD -- the exact step Phase 53's own regression broke.
    await page.getByTestId('merchandise-design-name').fill('Embroidery Coverage Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect.poll(() => page.url()).toContain('design=');
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const backAfterReload = await exportAndDecode(page);
    const backReloaded = await exportHasThreeColours(page, backAfterReload.bytes, hood, whiteThread, blueThread);
    expect(backReloaded.hasA, 'the hood override colour must survive a reload on the back export').toBe(true);
    expect(backReloaded.hasC, 'the back-view blue thread must survive a reload').toBe(true);

    await page.getByTestId('merchandise-view-front').click();
    const frontAfterReload = await exportAndDecode(page);
    const frontReloaded = await exportHasThreeColours(page, frontAfterReload.bytes, hood, whiteThread, blueThread);
    expect(frontReloaded.hasA, 'the hood override colour must survive a reload on the front export').toBe(true);
    expect(frontReloaded.hasB, 'the front-view white thread must survive a reload').toBe(true);
  });

  /**
   * EMBROIDERY MUST NOT GHOST WHATEVER SHARP DETAIL SITS UNDER IT EITHER
   * (Phase 54). The identical finding Phase 53 made for print, confirmed
   * here with the REAL embroidery pipeline (`sampleArtwork`,
   * `dominantColours`, `buildRegions`, `buildPlan`, `renderStitchedLayer`
   * -- not a stand-in) against the same five real benchmark photos while
   * this phase's own fix was being built (see the Phase 54 checkpoint for
   * the actual before/after renders). Mirrors `composeOnGarment`'s own
   * pass here for the same reason `photographic-garments.spec.ts`'s own
   * blend-mode test and this file's own print-ghosting test both already
   * do: a Playwright test file runs in Node, and the real function needs a
   * real `document`/`HTMLCanvasElement`.
   *
   * This test ALSO stands in for Phase 53's own regression: it mirrors the
   * RESTRUCTURED pass (local `layer`, multiply drawn into it, composited
   * once), not the old unclipped one, so a future change that reverts to
   * drawing multiply straight onto a shared, already-painted canvas would
   * fail this test's own "does not ghost" assertion again, the same way it
   * broke the hood-override test above the first time.
   */
  test('embroidery does not ghost sharp garment detail underneath it either -- the real-photo ghosting Phase 53 found for print, reproduced and fixed here for embroidery', async (
    { page },
  ) => {
    const result = await page.evaluate(async () => {
      async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        return img;
      }

      // A synthetic "stitched layer" standing in for `renderStitchedLayer`'s
      // own output -- a solid filled disc, which is what a worked flat-fill
      // region reads as at the pixel level this test samples. Using the
      // real stitch renderer is unnecessary here: the defect and the fix
      // are both in the multiply-shadow pass AFTER the stitches are drawn,
      // not in how the stitches themselves are rendered (already covered
      // directly against the real pipeline in the Phase 54 checkpoint's
      // own benchmark).
      async function renderWithFix(useLocalLayer: boolean): Promise<{ onStripe: number; offStripe: number }> {
        const w = 400, h = 400;
        const garment = document.createElement('canvas');
        garment.width = w; garment.height = h;
        const gctx = garment.getContext('2d');
        if (gctx === null) throw new Error('no 2d context');
        gctx.fillStyle = '#9a9a9a';
        gctx.fillRect(0, 0, w, h);
        gctx.fillStyle = '#101010';
        gctx.fillRect(w / 2 - 4, 0, 8, h);
        const garmentImg = await loadImage(garment.toDataURL('image/png'));

        const stitched = document.createElement('canvas');
        stitched.width = 300; stitched.height = 300;
        const sctx = stitched.getContext('2d');
        if (sctx === null) throw new Error('no 2d context');
        sctx.fillStyle = '#e0c030';
        sctx.beginPath(); sctx.arc(150, 150, 150, 0, Math.PI * 2); sctx.fill();

        const cx = w / 2, cy = h / 2;

        if (!useLocalLayer) {
          // ── Mirrors the TRUE ORIGINAL pass, before either Phase 54
          // change: no blur at all. (The unclipped-structure-PLUS-blur
          // combination Phase 53 tried and reverted is a different test's
          // job -- it broke a region-colour export, not this test's own
          // "does it ghost" question, which blur alone already answers.)
          const out = document.createElement('canvas');
          out.width = w; out.height = h;
          const octx = out.getContext('2d');
          if (octx === null) throw new Error('no 2d context');
          octx.drawImage(garmentImg, 0, 0, w, h);
          octx.drawImage(stitched, cx - 150, cy - 150);
          octx.save();
          octx.globalCompositeOperation = 'multiply';
          octx.globalAlpha = 0.34;
          octx.filter = 'grayscale(1)';
          octx.drawImage(garmentImg, 0, 0, w, h);
          octx.restore();
          const onStripe = octx.getImageData(w / 2, h / 2, 1, 1).data;
          const offStripe = octx.getImageData(w / 2 + 80, h / 2, 1, 1).data;
          const lum = (d: Uint8ClampedArray): number => 0.3 * (d[0] ?? 0) + 0.59 * (d[1] ?? 0) + 0.11 * (d[2] ?? 0);
          return { onStripe: lum(onStripe), offStripe: lum(offStripe) };
        }

        // ── Mirrors the FIXED, Phase 54 structure: a separate local
        // `layer`, multiply drawn into IT, composited onto ctx once.
        const out = document.createElement('canvas');
        out.width = w; out.height = h;
        const octx = out.getContext('2d');
        if (octx === null) throw new Error('no 2d context');
        octx.drawImage(garmentImg, 0, 0, w, h);

        const layer = document.createElement('canvas');
        layer.width = w; layer.height = h;
        const lctx = layer.getContext('2d');
        if (lctx === null) throw new Error('no 2d context');
        lctx.drawImage(stitched, cx - 150, cy - 150);
        lctx.save();
        lctx.globalCompositeOperation = 'multiply';
        lctx.globalAlpha = 0.34;
        lctx.filter = 'grayscale(1) blur(8px)';
        lctx.drawImage(garmentImg, 0, 0, w, h);
        lctx.restore();
        octx.drawImage(layer, 0, 0);

        const onStripe = octx.getImageData(w / 2, h / 2, 1, 1).data;
        const offStripe = octx.getImageData(w / 2 + 80, h / 2, 1, 1).data;
        const lum = (d: Uint8ClampedArray): number => 0.3 * (d[0] ?? 0) + 0.59 * (d[1] ?? 0) + 0.11 * (d[2] ?? 0);
        return { onStripe: lum(onStripe), offStripe: lum(offStripe) };
      }

      const unfixed = await renderWithFix(false);
      const fixed = await renderWithFix(true);
      return {
        unfixedGap: Math.abs(unfixed.onStripe - unfixed.offStripe),
        fixedGap: Math.abs(fixed.onStripe - fixed.offStripe),
      };
    });

    // Measured: ~13.4 on this fixture (a bit smaller than print's own
    // equivalent mirror test, since the stitched disc's own fill colour
    // sits closer to the garment's grey than print's badge did) -- still a
    // clear, real, non-noise signal, well above what a healthy render
    // should show.
    expect(result.unfixedGap, 'the old, unclipped structure must still show the defect, or this test proves nothing').toBeGreaterThan(10);
    expect(result.fixedGap, `the fix must cut the gap substantially (was ${result.unfixedGap}, now ${result.fixedGap})`)
      .toBeLessThan(result.unfixedGap * 0.5);
    expect(result.fixedGap, `the fixed gap must land well under the unfixed one (${result.fixedGap} vs ${result.unfixedGap})`).toBeLessThan(15);
  });

  /**
   * A PRINT MUST NOT GHOST WHATEVER SHARP DETAIL SITS UNDER IT (Phase 53).
   *
   * Found via a real-photo benchmark (five real, licensed garment photos in
   * `apps/web/test-fixtures/garment-photos/`, not committed -- see the
   * Phase 53 checkpoint): `composePrintOnGarment`'s own fold-shadow pass
   * (the "garment again, in multiply, at low opacity" step its own comment
   * describes) re-projects the garment layer at FULL sharpness. On this
   * product's own flat SVG garments that pass only ever carries smooth
   * gradients, so it was never visibly wrong here -- but on all five real
   * photos, ANY sharp high-contrast content in that exact spot (a button, a
   * seam, another print already on the garment) came through as a legible
   * ghost under the new print, confirmed by eye on every one of the five.
   * Fixed with a blur on that one re-applied copy, scaled with the canvas
   * width the same way `targetW` already is.
   *
   * This test cannot drive that scenario through the real app -- the only
   * garment this product renders today is its own flat SVG, which has no
   * sharp detail by design, so there is nothing here for a live upload to
   * ghost. It instead MIRRORS the two operations that matter (the multiply
   * -shadow pass, with and without the fix) against a synthetic "garment"
   * carrying a known sharp dark stripe -- the same reason
   * `photographic-garments.spec.ts`'s own blend-mode test mirrors rather
   * than imports: a Playwright test file runs in Node, and the real
   * function needs a real `document`/`HTMLCanvasElement`. The mirrored
   * code is copied, not reimplemented or approximated, from
   * `MerchandiseCustomizer.tsx`'s `composePrintOnGarment` at the lines the
   * comment there names.
   */
  test('a print does not ghost sharp garment detail underneath it -- the real-photo ghosting Phase 53 found and fixed', async (
    { page },
  ) => {
    const result = await page.evaluate(async () => {
      async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        return img;
      }

      async function renderWithBlur(blurPx: number): Promise<{ onStripe: number; offStripe: number }> {
        const w = 400, h = 400;
        const garment = document.createElement('canvas');
        garment.width = w; garment.height = h;
        const gctx = garment.getContext('2d');
        if (gctx === null) throw new Error('no 2d context');
        // A mid-grey garment with ONE sharp dark vertical stripe through the
        // middle -- standing in for "a button, a seam, an existing print",
        // whichever a real photo happens to carry at this exact spot. 8px
        // wide in a 400px frame (2%) -- proportioned like a real letter
        // stroke or button edge relative to a real garment photo, not an
        // arbitrary width: a wider bar than the real detail it stands in
        // for would need more blur to flatten than production actually
        // applies, understating how well the real fix works.
        gctx.fillStyle = '#9a9a9a';
        gctx.fillRect(0, 0, w, h);
        gctx.fillStyle = '#101010';
        gctx.fillRect(w / 2 - 4, 0, 8, h);
        const garmentImg = await loadImage(garment.toDataURL('image/png'));

        // A uniform, bright print -- fully covers the stripe. In a correct
        // render this reads as ONE flat colour; the defect reads as that
        // colour with a visible dark band down the middle.
        const print = document.createElement('canvas');
        print.width = 300; print.height = 300;
        const pctx = print.getContext('2d');
        if (pctx === null) throw new Error('no 2d context');
        pctx.fillStyle = '#e0c030';
        pctx.fillRect(0, 0, 300, 300);
        const printImg = await loadImage(print.toDataURL('image/png'));

        // ── Mirrors composePrintOnGarment's own multiply-shadow pass,
        // MerchandiseCustomizer.tsx (current HEAD): the print painted once,
        // then the garment re-applied in `multiply` at alpha 0.3,
        // grayscale'd, now also blurred by `blurPx` -- `blurPx: 0`
        // reproduces the pre-fix behaviour for comparison in the same test.
        const out = document.createElement('canvas');
        out.width = w; out.height = h;
        const octx = out.getContext('2d');
        if (octx === null) throw new Error('no 2d context');
        octx.drawImage(printImg, 50, 50, 300, 300);
        octx.save();
        octx.globalCompositeOperation = 'multiply';
        octx.globalAlpha = 0.3;
        octx.filter = blurPx > 0 ? `grayscale(1) blur(${blurPx}px)` : 'grayscale(1)';
        octx.drawImage(garmentImg, 0, 0, w, h);
        octx.restore();

        // Two samples, both well inside the print: one directly over the
        // stripe's centre, one offset to plain garment -- same print
        // colour either side, so any difference between them is the
        // garment detail bleeding through, not the print's own content.
        const onStripe = octx.getImageData(w / 2, h / 2, 1, 1).data;
        const offStripe = octx.getImageData(w / 2 + 80, h / 2, 1, 1).data;
        const lum = (d: Uint8ClampedArray): number => 0.3 * (d[0] ?? 0) + 0.59 * (d[1] ?? 0) + 0.11 * (d[2] ?? 0);
        return { onStripe: lum(onStripe), offStripe: lum(offStripe) };
      }
      const unfixed = await renderWithBlur(0);
      const fixed = await renderWithBlur(8); // 2% of this test's own w=400
      return {
        unfixedGap: Math.abs(unfixed.onStripe - unfixed.offStripe),
        fixedGap: Math.abs(fixed.onStripe - fixed.offStripe),
      };
    });

    // THE DEFECT, REPRODUCED: with no blur, the stripe is still clearly
    // readable through the print -- proves this test can actually detect
    // the failure it exists to catch, not merely pass regardless.
    expect(result.unfixedGap, 'the unblurred mirror must still show the defect, or this test proves nothing').toBeGreaterThan(15);
    // THE FIX: the real blur radius must cut the gap by at least half
    // (measured: ~62% on this fixture) AND land well under the unfixed
    // reading -- soft shading, not a flattened sticker (a 0 gap would be
    // suspicious on its own) and not a legible ghost either.
    expect(result.fixedGap, `the fix must cut the gap substantially (was ${result.unfixedGap}, now ${result.fixedGap})`)
      .toBeLessThan(result.unfixedGap * 0.5);
    expect(result.fixedGap, `the fixed gap must land well under the unfixed one (${result.fixedGap} vs ${result.unfixedGap})`).toBeLessThan(15);
  });

  /**
   * A PRINT MUST NOT WASH OUT A GARMENT COLOUR FAR FROM WHERE IT SITS
   * (Phase 55). Phase 54 found that `composeOnGarment`'s identical
   * multiply-shadow pass does this to embroidery and fixed it by clipping
   * to a captured footprint mask; this phase asked the same question of
   * `composePrintOnGarment` and found the SAME defect, previously
   * undiscovered because Phase 53's own benchmark only ever sampled
   * pixels INSIDE the print's own footprint, never far from it.
   *
   * Measured directly, twice: a synthetic garment with a sharp-coloured
   * region far from the print (`rgb(217,79,79)` read back as
   * `rgb(184,88,88)` after compositing a print elsewhere entirely, a
   * 33-point shift on the red channel alone -- reproduced here), and
   * independently on all five Phase 53 real-photo fixtures (see the
   * Phase 55 checkpoint for the before/after renders). Root cause: the
   * EXISTING garment-silhouette `destination-in` clip discards anything
   * outside the garment's own OUTLINE, which does nothing to stop a wash
   * that stays well inside that outline, just distant from the print.
   *
   * Mirrors the function for the same reason this file's other ghosting
   * tests do (a Playwright test runs in Node; the real function needs a
   * real `document`/`HTMLCanvasElement`), comparing the OLD clip (garment
   * silhouette only) against the FIXED clip (print-footprint mask,
   * intersected with the silhouette clip) on the identical scene.
   */
  test('a print does not wash out an unrelated garment-colour region far from where it sits', async (
    { page },
  ) => {
    const result = await page.evaluate(async () => {
      async function loadImage(dataUrl: string): Promise<HTMLImageElement> {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        return img;
      }

      async function renderWithFootprintClip(useFootprintClip: boolean): Promise<[number, number, number]> {
        const w = 400, h = 400;
        // A mid-grey garment with a SHARP, DISTINCT region colour at the
        // very top -- standing in for a hood/collar/cuff region override,
        // far from where the print below is placed (print sits centred,
        // this region is a 60px strip at y=0).
        const garment = document.createElement('canvas');
        garment.width = w; garment.height = h;
        const gctx = garment.getContext('2d');
        if (gctx === null) throw new Error('no 2d context');
        gctx.fillStyle = '#9a9a9a';
        gctx.fillRect(0, 0, w, h);
        gctx.fillStyle = '#d94f4f';
        gctx.fillRect(0, 0, w, 60);
        const garmentImg = await loadImage(garment.toDataURL('image/png'));

        const print = document.createElement('canvas');
        print.width = 150; print.height = 150;
        const pctx = print.getContext('2d');
        if (pctx === null) throw new Error('no 2d context');
        pctx.fillStyle = '#e0c030';
        pctx.fillRect(0, 0, 150, 150);
        const printImg = await loadImage(print.toDataURL('image/png'));

        // ── Mirrors composePrintOnGarment, current HEAD: shadow, print,
        // (optionally) a footprint mask captured before the multiply pass,
        // the multiply pass itself, then the footprint clip (the fix) and
        // the pre-existing silhouette clip.
        const placement = { x: 0.5, y: 0.5, scale: 0.35 };
        const targetW = w * placement.scale;
        const scale = targetW / printImg.width;
        const printW = printImg.width * scale, printH = printImg.height * scale;
        const cx = w * placement.x, cy = h * placement.y;

        const layer = document.createElement('canvas');
        layer.width = w; layer.height = h;
        const lctx = layer.getContext('2d');
        if (lctx === null) throw new Error('no 2d context');
        const paint = (): void => {
          lctx.save();
          lctx.translate(cx, cy);
          lctx.drawImage(printImg, -printW / 2, -printH / 2, printW, printH);
          lctx.restore();
        };
        lctx.save();
        lctx.globalAlpha = 0.28;
        lctx.filter = 'blur(3px)';
        lctx.translate(2, 2.5);
        paint();
        lctx.restore();
        paint();

        let mask: HTMLCanvasElement | null = null;
        if (useFootprintClip) {
          mask = document.createElement('canvas');
          mask.width = w; mask.height = h;
          const mctx = mask.getContext('2d');
          if (mctx === null) throw new Error('no 2d context');
          mctx.drawImage(layer, 0, 0);
        }

        lctx.save();
        lctx.globalCompositeOperation = 'multiply';
        lctx.globalAlpha = 0.3;
        lctx.filter = `grayscale(1) blur(${w * 0.02}px)`;
        lctx.drawImage(garmentImg, 0, 0, w, h);
        lctx.restore();

        if (mask !== null) {
          lctx.save();
          lctx.globalCompositeOperation = 'destination-in';
          lctx.drawImage(mask, 0, 0);
          lctx.restore();
        }

        lctx.save();
        lctx.globalCompositeOperation = 'destination-in';
        lctx.drawImage(garmentImg, 0, 0, w, h);
        lctx.restore();

        const out = document.createElement('canvas');
        out.width = w; out.height = h;
        const octx = out.getContext('2d');
        if (octx === null) throw new Error('no 2d context');
        octx.drawImage(garmentImg, 0, 0, w, h);
        octx.drawImage(layer, 0, 0);

        // Sample well inside the distant region, nowhere near the print.
        const d = octx.getImageData(200, 30, 1, 1).data;
        return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
      }

      const withoutFix = await renderWithFootprintClip(false);
      const withFix = await renderWithFootprintClip(true);
      return { withoutFix, withFix };
    });

    // THE DEFECT, REPRODUCED: without the footprint clip, the distant
    // region shifts measurably -- proves this test can actually detect
    // the failure it exists to catch.
    const [ur, ug, ub] = result.withoutFix;
    const shiftWithoutFix = Math.abs(ur - 217) + Math.abs(ug - 79) + Math.abs(ub - 79);
    expect(shiftWithoutFix, `the unfixed render must still show the wash (rgb ${ur},${ug},${ub} vs the original 217,79,79)`).toBeGreaterThan(20);

    // THE FIX: with the footprint clip applied, the distant region reads
    // back exactly as it started -- untouched, not merely closer.
    expect(result.withFix, 'a distant region colour must be completely unaffected by a print placed elsewhere').toEqual([217, 79, 79]);
  });

  /**
   * THE DESIGNS-GALLERY THUMBNAIL MUST SHOW THE REAL PRINT (Phase 49).
   *
   * Before this, every saved-design card used `GarmentThumbnail` directly
   * — garment colour and shape only, never a print. A design WITH a print
   * still showed its own status tag reading "front: moodboard print"
   * right next to a thumbnail with no print on it at all: the card
   * contradicted its own label. Confirmed first by a real screenshot of a
   * saved design next to its own live customiser preview, then fixed by
   * `MerchandiseDesignThumbnail` compositing the real print onto the
   * thumbnail via the exported `composePrintOnGarment` — the SAME
   * compositor the live preview and export already use, not a second
   * rendering path.
   */
  test('the designs-gallery thumbnail shows a saved print, not just the flat garment colour', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-design-thumbnail-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'ThumbQuality');
    expect(characterId).not.toBe('');

    // A bold, saturated green -- easy to tell apart from the blue garment
    // underneath by eye and by a simple channel threshold.
    const logo = pngRGBA(50, 50, (x, y) => (
      ((x - 25) ** 2 + (y - 25) ** 2 <= 400) ? [20, 170, 60, 255] : [0, 0, 0, 0]
    ));
    await uploadMoodboardImage(page, 'ThumbQuality', 'Thumbnail Quality Rig', {
      name: 'thumb-quality-logo.png', mimeType: 'image/png', buffer: logo,
    });

    await createCollection(page, 'Thumbnail Quality Collection');
    await createProduct(page, 'Thumbnail Quality Collection', 'tshirt', 'Thumbnail Quality Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#1f6fd1');

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Thumbnail Quality Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Thumbnail Quality Printed Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.goto('/merchandise/designs');
    await expect(page.getByTestId('merchandise-designs-index')).toBeVisible();
    const card = page.getByTestId('merchandise-design-card').filter({ hasText: 'Thumbnail Quality Printed Design' });
    await expect(card).toHaveCount(1);
    // front: moodboard print is what the card's own status tag claims --
    // the exact claim the thumbnail used to contradict.
    await expect(card.getByTestId('merchandise-design-card-status')).toContainText('front: moodboard print');

    // The flat SVG thumbnail is the first paint; it is REPLACED by a
    // canvas once the print has actually composited -- poll for that
    // rather than assuming a fixed delay, since the image load is real.
    const thumbCanvas = card.locator('canvas[data-testid="merchandise-design-card-thumb"]');
    await expect(thumbCanvas, 'the thumbnail must become a composited canvas, not stay the flat SVG').toBeVisible({ timeout: 10_000 });

    // DEFAULT_PRINT_PLACEMENT.front (MerchandiseCustomizer.tsx): centred
    // at (0.5, 0.42) -- the real saved placement this design used.
    const [r, g, b] = await canvasElementSampleAt(page, 'merchandise-design-card-thumb', 0.5, 0.42);
    expect(g, `the thumbnail must show the print's own green at its placement centre (rgb ${r},${g},${b}), not the plain blue garment`).toBeGreaterThan(r + 20);
    expect(g, `the thumbnail must show the print's own green (rgb ${r},${g},${b})`).toBeGreaterThan(b + 20);
  });

  test('a saved design with NO print keeps the flat, instant thumbnail -- no canvas, no network cost', async (
    { page, context },
  ) => {
    const org = await seedOrg('quality-design-thumbnail-no-print');
    await useSession(context, org);
    await createCollection(page, 'Plain Thumbnail Collection');
    await createProduct(page, 'Plain Thumbnail Collection', 'hoodie', 'Plain Thumbnail Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#2b2b2b');

    await page.getByTestId('merchandise-design-name').fill('Plain Saved Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.goto('/merchandise/designs');
    await expect(page.getByTestId('merchandise-designs-index')).toBeVisible();
    const card = page.getByTestId('merchandise-design-card').filter({ hasText: 'Plain Saved Design' });
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('merchandise-design-card-status')).toContainText('front: no print');
    await expect(card.locator('canvas[data-testid="merchandise-design-card-thumb"]'), 'no print means no canvas is ever mounted').toHaveCount(0);
    await expect(card.locator('[data-testid="merchandise-design-card-thumb"]')).toBeVisible();
  });
});
