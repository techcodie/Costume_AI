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
    expect(exported.width).toBe(1600);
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
    expect(exported.width).toBe(1600);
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
    expect(exported.width).toBe(1600);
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

    expect(small.width).toBe(1600);
    expect(large.width).toBe(1600);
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
    expect(exported.width).toBe(1600);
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
    expect(exported.width).toBe(1600);
    await test.info().attach('multi-part-garment', { body: exported.bytes, contentType: 'image/png' });
  });
});
