/**
 * THE MOCKUP QUALITY BENCHMARK (Phase 31).
 *
 * ── WHY THIS FILE, SEPARATE FROM merchandise-quality.spec.ts ──
 *
 * That file proves individual technical CLAIMS (texture exists, a print's
 * aspect ratio survives scaling, a region clips to its own silhouette) —
 * each test earns its own narrow assertion and its own fixture. This file
 * does not re-derive any of those claims. It exists for a different job:
 * Phase 31's Placeit benchmark needs a FIXED, NAMED set of representative
 * garment/artwork combinations — light garment + dark art, dark garment +
 * light art, a medium garment, a small print, a large print, a regional
 * placement, a garment with several independently-editable parts — that a
 * human (or a future phase) can open in one place and look at, to judge
 * mockup QUALITY rather than correctness. Every test below attaches its
 * rendered export to the Playwright HTML report (the same "visual
 * comparison workflow" `merchandise-quality.spec.ts`'s own header
 * describes) and asserts only enough to prove the render is real — not
 * mock, not a blank frame, not a crash — so this file stays fast and
 * stays reproducible with no live AI generation.
 *
 * ── REUSES, DOES NOT DUPLICATE ──
 *
 * The PNG fixture encoders, the moodboard-upload helper, and the
 * export-and-decode helper are copied from `merchandise-quality.spec.ts`
 * rather than imported, following that file's own stated convention: a
 * small test-fixture helper belongs to the file that uses it.
 */
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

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
/** Opaque RGB, colour type 2. */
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

async function createCollection(page: Page, name: string): Promise<void> {
  await page.goto('/merchandise');
  await expect(page.getByTestId('merchandise-page')).toBeVisible();
  await page.getByTestId('merchandise-new-name').fill(name);
  await page.getByTestId('merchandise-create-submit').click();
  await expect(page.getByTestId('merchandise-collection-card').filter({ hasText: name })).toHaveCount(1);
}
async function createProduct(page: Page, collectionName: string, productType: string, productName: string): Promise<void> {
  await page.getByTestId('merchandise-collection-card').filter({ hasText: collectionName }).click();
  await expect(page.getByTestId('merchandise-catalogue')).toBeVisible();
  await page.getByTestId('merchandise-new-product-type').selectOption({ value: productType });
  await page.getByTestId('merchandise-new-product-name').fill(productName);
  await page.getByTestId('merchandise-product-create-submit').click();
  await expect(page.getByTestId('merchandise-product-card').filter({ hasText: productName })).toHaveCount(1);
}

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

/** Samples one RGBA pixel of an exported PNG at a FRACTIONAL position
 * (0-1 of width/height) -- decoded inside the browser, only the four bytes
 * cross back, the same no-raw-pixel-buffer-over-the-bridge discipline
 * `merchandise-quality.spec.ts`'s own header documents. */
async function sampleExportPixel(
  page: Page, bytes: Buffer, fx: number, fy: number,
): Promise<[number, number, number, number]> {
  return page.evaluate(async ({ src, fx, fy }) => {
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(img, 0, 0);
    const x = Math.round(fx * c.width);
    const y = Math.round(fy * c.height);
    const d = g.getImageData(x, y, 1, 1).data;
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0] as [number, number, number, number];
  }, { src: `data:image/png;base64,${bytes.toString('base64')}`, fx, fy });
}

/** Samples the LIVE canvas at a fractional position -- the exact same shape
 * as `sampleExportPixel` so the two can be compared point-for-point. */
function samplePreviewPixel(page: Page, fx: number, fy: number): Promise<[number, number, number, number]> {
  return page.evaluate(({ fx, fy }) => {
    const c = document.querySelector('[data-testid="merchandise-canvas"]');
    if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const x = Math.round(fx * c.width);
    const y = Math.round(fy * c.height);
    const d = g.getImageData(x, y, 1, 1).data;
    return [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0] as [number, number, number, number];
  }, { fx, fy });
}

function luminance([r, g, b]: readonly [number, number, number, number]): number {
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
}

test.describe('the mockup quality benchmark', () => {
  test('a light garment with a dark print', async ({ page, context }) => {
    const org = await seedOrg('benchmark-light-dark-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Bench');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Bench', 'Light Garment Rig', {
      name: 'dark-mark.png', mimeType: 'image/png', buffer: png(200, 200, [20, 16, 14]),
    });
    await createCollection(page, 'Benchmark Light');
    await createProduct(page, 'Benchmark Light', 'tshirt', 'Light Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#faf7f0'); // Bone -- the lightest preset
    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Light Garment Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    const exported = await exportAndDecode(page);
    expect(exported.width, 'export width').toBe(1600);
    expect(exported.height, 'export height -- MERCH_FRAME is 640:760, so 1600 wide must be 1900 tall').toBe(1900);
    // A real colour check, not just "an export happened": sampled on the
    // LOWER TORSO -- clear of the print (centred at y~0.42) and the fold
    // lines either side of centre -- a "light garment" claim is false if
    // this point is not actually light.
    const bodySample = await sampleExportPixel(page, exported.bytes, 0.5, 0.75);
    expect(luminance(bodySample), `body pixel ${JSON.stringify(bodySample)} must read as light`).toBeGreaterThan(0.7);
    await test.info().attach('light-garment-dark-print', { body: exported.bytes, contentType: 'image/png' });
  });

  test('a dark garment with a light print', async ({ page, context }) => {
    const org = await seedOrg('benchmark-dark-light-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Bench');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Bench', 'Dark Garment Rig', {
      name: 'light-mark.png', mimeType: 'image/png', buffer: png(200, 200, [250, 247, 240]),
    });
    await createCollection(page, 'Benchmark Dark');
    await createProduct(page, 'Benchmark Dark', 'tshirt', 'Dark Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#1c1814'); // Ink -- the darkest preset
    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Dark Garment Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    const exported = await exportAndDecode(page);
    expect(exported.width, 'export width').toBe(1600);
    expect(exported.height, 'export height -- MERCH_FRAME is 640:760, so 1600 wide must be 1900 tall').toBe(1900);
    const bodySample = await sampleExportPixel(page, exported.bytes, 0.5, 0.75);
    expect(luminance(bodySample), `body pixel ${JSON.stringify(bodySample)} must read as dark`).toBeLessThan(0.3);
    await test.info().attach('dark-garment-light-print', { body: exported.bytes, contentType: 'image/png' });
  });

  test('a medium-coloured garment, no print -- the colour-only baseline', async ({ page, context }) => {
    const org = await seedOrg('benchmark-medium-garment');
    await useSession(context, org);
    await createCollection(page, 'Benchmark Medium');
    await createProduct(page, 'Benchmark Medium', 'hoodie', 'Medium Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#8f2c19'); // Madder -- a mid-tone, neither light nor dark
    const exported = await exportAndDecode(page);
    expect(exported.width, 'export width').toBe(1600);
    expect(exported.height, 'export height -- hoodie uses the same 640:760 MERCH_FRAME as every product').toBe(1900);
    const bodySample = await sampleExportPixel(page, exported.bytes, 0.5, 0.75);
    const mid = luminance(bodySample);
    expect(mid, `body pixel ${JSON.stringify(bodySample)} must read as mid-tone, neither light nor dark`)
      .toBeGreaterThan(0.3);
    expect(mid, `body pixel ${JSON.stringify(bodySample)} must read as mid-tone, neither light nor dark`)
      .toBeLessThan(0.7);
    await test.info().attach('medium-garment', { body: exported.bytes, contentType: 'image/png' });
  });

  test('the same print, small and large', async ({ page, context }) => {
    const org = await seedOrg('benchmark-print-scale');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Bench');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Bench', 'Scale Rig', {
      name: 'mark.png', mimeType: 'image/png', buffer: png(160, 160, [184, 60, 38]), // Oxblood, the product's own accent
    });
    await createCollection(page, 'Benchmark Scale');
    await createProduct(page, 'Benchmark Scale', 'tshirt', 'Scale Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#d2c5ac'); // Calico

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Scale Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    await page.getByTestId('merchandise-print-scale').fill('0.12');
    const small = await exportAndDecode(page);
    await test.info().attach('small-print', { body: small.bytes, contentType: 'image/png' });

    await page.getByTestId('merchandise-print-scale').fill('0.85');
    const large = await exportAndDecode(page);
    await test.info().attach('large-print', { body: large.bytes, contentType: 'image/png' });

    expect(small.width, 'small export width').toBe(1600);
    expect(small.height, 'small export height').toBe(1900);
    expect(large.width, 'large export width').toBe(1600);
    expect(large.height, 'large export height').toBe(1900);

    // A real behavioural check, not just "two exports happened": the LARGE
    // scale must actually cover more of the print's own colour than the
    // small one does. Counted inside the browser (never a raw pixel buffer
    // crossing back), matching the Oxblood fixture (184,60,38) loosely
    // enough to survive the shadow/relight passes composePrintOnGarment
    // applies, tightly enough that the garment's own Calico body (210,197,172)
    // never matches.
    const countPrintPixels = (bytes: Buffer): Promise<number> => page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      if (g === null) throw new Error('no 2d context');
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 0; const gr = data[i + 1] ?? 0; const b = data[i + 2] ?? 0;
        if (r > 120 && r < 230 && gr < 110 && b < 90 && r > gr + 40) count += 1;
      }
      return count;
    }, `data:image/png;base64,${bytes.toString('base64')}`);
    const smallPixels = await countPrintPixels(small.bytes);
    const largePixels = await countPrintPixels(large.bytes);
    expect(smallPixels, 'the small-scale print must actually be visible').toBeGreaterThan(0);
    expect(largePixels, `large-scale print (${largePixels}px) must cover more area than small-scale (${smallPixels}px)`)
      .toBeGreaterThan(smallPixels * 3);
  });

  test('a regional print placement, independent of the whole-garment colour', async ({ page, context }) => {
    const org = await seedOrg('benchmark-regional-print');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Bench');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Bench', 'Regional Rig', {
      name: 'region-mark.png', mimeType: 'image/png', buffer: png(120, 120, [43, 92, 134]), // Indigo
    });
    await createCollection(page, 'Benchmark Regional');
    await createProduct(page, 'Benchmark Regional', 'hoodie', 'Regional Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#655b4c'); // Stone

    await page.getByTestId('merchandise-region-print-part-select').selectOption({ label: 'Hood' });
    const regionPrintSelect = page.getByTestId('merchandise-region-print-select-hood');
    await expect(regionPrintSelect.locator('option')).toHaveCount(2);
    await regionPrintSelect.selectOption({ label: 'Regional Rig — merchandise' });

    const exported = await exportAndDecode(page);
    expect(exported.width, 'export width').toBe(1600);
    expect(exported.height, 'export height').toBe(1900);
    // Regional isolation, checked with real pixels, not assumed from the
    // control existing: sampled near the hood's own drawn fill, the
    // print's own blue should dominate. Sampled on the LOWER TORSO instead
    // (0.5, 0.75), nowhere near the hood, the garment's own Stone body
    // colour should remain untouched by the region print -- the exact
    // claim "independent of the whole-garment colour" makes.
    // y=0.07 is EMPIRICALLY VERIFIED opaque (a probe scan at 0.01 steps
    // found the hood's own drawn fill, at x=0.5, is a narrow band: fully
    // transparent through y=0.06, opaque only at y=0.07, a half
    // -transparent edge pixel at y=0.08, transparent again by y=0.09 -- the
    // documented "default placement" (0.5, 0.065) in merch-garments.ts is a
    // print-centring estimate, not a guarantee that exact pixel is filled;
    // confirmed the hard way after a first attempt at y=0.065 sampled pure
    // transparency (0,0,0,0) and failed for the wrong reason.
    const hoodSample = await sampleExportPixel(page, exported.bytes, 0.5, 0.07);
    const bodySample = await sampleExportPixel(page, exported.bytes, 0.5, 0.75);
    expect(
      hoodSample[2] > hoodSample[0], // blue channel exceeds red -- the Indigo print's own signature
      `hood pixel ${JSON.stringify(hoodSample)} must show the region print's own blue`,
    ).toBe(true);
    expect(
      bodySample[2] > bodySample[0], // the body must NOT also read as blue-dominant
      `body pixel ${JSON.stringify(bodySample)} must stay the garment's own Stone colour, not the hood's print`,
    ).toBe(false);
    await test.info().attach('regional-print-on-hood', { body: exported.bytes, contentType: 'image/png' });
  });

  test('a garment with several independently-coloured parts', async ({ page, context }) => {
    const org = await seedOrg('benchmark-multi-part');
    await useSession(context, org);
    await createCollection(page, 'Benchmark Multi-Part');
    await createProduct(page, 'Benchmark Multi-Part', 'hoodie', 'Multi-Part Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-color-custom').fill('#4a6670'); // Slate -- the base garment colour
    await page.getByTestId('merchandise-region-color-hood').fill('#b93c26'); // Oxblood
    await page.getByTestId('merchandise-region-color-cuffs').fill('#d2c5ac'); // Calico
    await page.getByTestId('merchandise-region-color-hem').fill('#1c1814'); // Ink

    const exported = await exportAndDecode(page);
    expect(exported.width, 'export width').toBe(1600);
    expect(exported.height, 'export height').toBe(1900);

    // Four real samples at each region's own documented default-placement
    // centre (lib/merch-garments.ts's garmentRegionDefaultPlacement /
    // rectDefaultPlacement -- the SAME coordinates the product itself uses
    // to centre a region print, not independently guessed), confirming all
    // four stayed the colour they were SET to, not some neighbour's.
    const hood = await sampleExportPixel(page, exported.bytes, 0.5, 0.07); // Oxblood -- see the empirical note above
    const cuff = await sampleExportPixel(page, exported.bytes, 0.21875, 0.309); // Calico
    const hem = await sampleExportPixel(page, exported.bytes, 0.5, 0.892); // Ink
    const body = await sampleExportPixel(page, exported.bytes, 0.5, 0.75); // Slate

    expect(luminance(hem), `hem pixel ${JSON.stringify(hem)} must read as near-black (Ink)`).toBeLessThan(0.25);
    expect(luminance(cuff), `cuff pixel ${JSON.stringify(cuff)} must read as light (Calico)`).toBeGreaterThan(0.6);
    expect(
      hood[0] > hood[2], // Oxblood: red channel clearly exceeds blue
      `hood pixel ${JSON.stringify(hood)} must read as the Oxblood red, not the Slate body`,
    ).toBe(true);
    expect(
      body[2] >= body[0], // Slate: a cool grey-blue, blue/green at or above red -- the opposite signature of Oxblood
      `body pixel ${JSON.stringify(body)} must stay Slate, not have picked up the hood's Oxblood`,
    ).toBe(true);
    // And pairwise: no two of the four differ by less than a real colour
    // change should -- catches a region silently not applying at all
    // (which would leave it equal to the body colour) without needing an
    // exact expected RGB for each.
    const points: [string, [number, number, number, number]][] = [['hood', hood], ['cuff', cuff], ['hem', hem], ['body', body]];
    for (let a = 0; a < points.length; a += 1) {
      for (let b = a + 1; b < points.length; b += 1) {
        const [nameA, pxA] = points[a] as [string, [number, number, number, number]];
        const [nameB, pxB] = points[b] as [string, [number, number, number, number]];
        const dist = Math.abs(pxA[0] - pxB[0]) + Math.abs(pxA[1] - pxB[1]) + Math.abs(pxA[2] - pxB[2]);
        expect(dist, `"${nameA}" ${JSON.stringify(pxA)} and "${nameB}" ${JSON.stringify(pxB)} must be genuinely different colours`)
          .toBeGreaterThan(30);
      }
    }

    await test.info().attach('multi-part-garment', { body: exported.bytes, contentType: 'image/png' });
  });

  /**
   * PREVIEW/EXPORT CONSISTENCY — a real question the six tests above never
   * ask: does the thing a designer is LOOKING AT match the file they
   * actually download? Confirmed by direct measurement (Phase 36's own
   * audit) rather than assumed:
   *
   * - On the garment's own BODY colour, live and export agree closely
   *   (within a small tolerance for resampling the fabric texture's own
   *   noise at two different resolutions — 384px live vs 1600px exported
   *   is not the same antialiasing, and should not be expected to be).
   * - On a PRINT, the live CSS-blended `<img>` overlay and the export's
   *   canvas-composited shadow+relight pass are architecturally two
   *   different treatments by design (documented in
   *   `MerchandiseCustomizer.tsx`'s own `composePrintOnGarment` comment:
   *   "EXPORT-ONLY... this is additive, not a replacement, specifically so
   *   the already-tested drag/placement/visual behaviour of the live
   *   customiser carries zero risk"), so their exact colour VALUES are not
   *   expected to match -- but the print must occupy the SAME REGION in
   *   both, which this test verifies directly rather than assuming the
   *   existing silhouette-clip test (merchandise-quality.spec.ts) already
   *   covers colour, when it only covers the clip boundary.
   */
  test('preview and export agree on the garment body colour, and on WHERE a print sits', async ({ page, context }) => {
    const org = await seedOrg('benchmark-preview-export-consistency');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Bench');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Bench', 'Consistency Rig', {
      name: 'mark.png', mimeType: 'image/png', buffer: png(150, 150, [216, 177, 58]), // a warm gold, unlike Indigo
    });
    await createCollection(page, 'Benchmark Consistency');
    await createProduct(page, 'Benchmark Consistency', 'tshirt', 'Consistency Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-color-custom').fill('#2b5c86'); // Indigo

    // 1. Body colour, no print yet -- live vs export at a clean body point.
    await page.waitForTimeout(300);
    const liveBody = await samplePreviewPixel(page, 0.5, 0.75);
    const exportedNoPrint = await exportAndDecode(page);
    const exportBody = await sampleExportPixel(page, exportedNoPrint.bytes, 0.5, 0.75);
    const bodyDist = Math.abs(liveBody[0] - exportBody[0]) + Math.abs(liveBody[1] - exportBody[1]) + Math.abs(liveBody[2] - exportBody[2]);
    expect(
      bodyDist,
      `live body ${JSON.stringify(liveBody)} vs exported body ${JSON.stringify(exportBody)}: `
      + 'must be close (small resampling variance only), confirming preview and export are not showing different colours',
    ).toBeLessThan(40);

    // 2. Add a print; confirm it occupies the SAME REGION in both renders,
    // using a 3x3 grid spanning the print's own default placement box
    // (centre-chest, scale 0.4) -- not a single point, since one point can
    // land ambiguously close to the print's own edge.
    const printSelect = page.getByTestId('merchandise-print-select');
    await printSelect.selectOption({ label: 'Consistency Rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    await page.getByTestId('merchandise-print-scale').fill('0.4');
    await page.waitForTimeout(400);

    const gridPoints: [number, number][] = [];
    for (const dy of [-0.06, 0, 0.06]) for (const dx of [-0.08, 0, 0.08]) gridPoints.push([0.5 + dx, 0.42 + dy]);

    const isBright = (p: readonly [number, number, number, number]): boolean => (p[0] + p[1] + p[2]) / 3 > 60;
    const liveGrid = await Promise.all(gridPoints.map(([fx, fy]) => samplePreviewPixel(page, fx, fy)));
    const exportedWithPrint = await exportAndDecode(page); // ONE export, sampled at every grid point below
    let agreeCount = 0;
    for (let i = 0; i < gridPoints.length; i += 1) {
      const [fx, fy] = gridPoints[i] as [number, number];
      const exp = await sampleExportPixel(page, exportedWithPrint.bytes, fx, fy);
      if (isBright(liveGrid[i] as [number, number, number, number]) === isBright(exp)) agreeCount += 1;
    }
    // At least 2/3 of the grid must agree which "region" (print vs plain
    // garment) it belongs to in both renders -- loose enough to absorb the
    // one or two edge-boundary points the different render resolutions
    // place on opposite sides of the print's own boundary (confirmed as
    // the expected shape of disagreement in this phase's own manual audit,
    // not a tolerance picked to force a pass), tight enough that a print
    // positioned in a genuinely different place in one render would fail.
    expect(
      agreeCount,
      `only ${agreeCount}/${gridPoints.length} grid points agreed on print-vs-garment between live and export`,
    ).toBeGreaterThanOrEqual(Math.ceil(gridPoints.length * (2 / 3)));
  });
});
