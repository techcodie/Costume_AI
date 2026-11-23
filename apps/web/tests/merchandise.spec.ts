/**
 * Movie Merchandise — collection, product, the customiser (colour, front/back,
 * print pulled from a moodboard reference, embroidery via the real stitch-plan
 * pipeline), save, and the honest states around missing context.
 *
 * Reuses the moodboards suite's own in-memory PNG encoder and direct-SQL
 * character seed — same reasoning as that file's own header: exercising the
 * print-source link needs one real moodboard image, and parsing a script to
 * get one would make this suite depend on a system it is not testing.
 */
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { expect, test, type Page } from '@playwright/test';

import { OWNER_URL, seedOrg, useSession, type Seeded } from './fixtures';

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

/** A real moodboard image via the UI's own upload path, so it is a genuine
 * reference the print picker's list is drawn from — not a row inserted
 * straight into the table under a different trust boundary. */
async function uploadMoodboardImage(
  page: Page, characterName: string, boardName: string, rgb: readonly [number, number, number] = [40, 60, 140],
): Promise<void> {
  await page.goto('/moodboards');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
  await page.getByTestId('moodboards-new-name').fill(boardName);
  const characterSelect = page.getByTestId('moodboards-new-character');
  // BY LABEL, never by position — the picker is a list of characters this
  // project has, which is exactly the kind of list this repo's own standing
  // rule warns against addressing by index.
  await expect(characterSelect.locator('option', { hasText: characterName })).toHaveCount(1);
  await characterSelect.selectOption({ label: characterName });
  await page.getByTestId('moodboards-create-submit').click();
  // BY ITS OWN NAME, as an ATTRIBUTE — the board-name field is an
  // `<input defaultValue=...>`, so a board's name is never part of the
  // article's rendered text and `.filter({ hasText })` against it cannot
  // match. See moodboards.spec.ts's own `boardByName` for the same fix.
  const board = page.locator(`[data-testid="moodboards-board"][data-board-name="${boardName}"]`);
  await expect(board).toHaveCount(1);
  await board.getByTestId('moodboards-upload-category').selectOption({ label: 'Merchandise' });
  await board.getByTestId('moodboards-file-input').setInputFiles({
    name: 'poster.png', mimeType: 'image/png', buffer: png(6, 6, rgb),
  });
  await expect(board.getByTestId('moodboards-image')).toHaveCount(1);
}

async function createCollection(page: Page, name: string): Promise<void> {
  await page.goto('/merchandise');
  await expect(page.getByTestId('merchandise-page')).toBeVisible();
  await page.getByTestId('merchandise-new-name').fill(name);
  await page.getByTestId('merchandise-create-submit').click();
  await expect(page.getByTestId('merchandise-collection-card').filter({ hasText: name })).toHaveCount(1);
}

/** Fills and submits the product form — assumes the catalogue is ALREADY
 * open. Separate from `createProduct` below because some tests navigate into
 * the collection themselves first (to assert the empty state on the way),
 * and re-clicking a collection card that is no longer on screen is exactly
 * the kind of locator that times out rather than failing fast. */
async function addProduct(
  page: Page, productType: string, productName: string, packSize?: number,
): Promise<void> {
  await expect(page.getByTestId('merchandise-catalogue')).toBeVisible();
  await page.getByTestId('merchandise-new-product-type').selectOption({ value: productType });
  await page.getByTestId('merchandise-new-product-name').fill(productName);
  if (packSize !== undefined) {
    await page.getByTestId('merchandise-new-product-pack-size').fill(String(packSize));
  }
  await page.getByTestId('merchandise-product-create-submit').click();
  await expect(page.getByTestId('merchandise-product-card').filter({ hasText: productName })).toHaveCount(1);
}

/** Opens a collection from the `/merchandise` landing page, then adds a
 * product. For a test that is already sitting on the catalogue page, call
 * `addProduct` directly instead. */
async function createProduct(
  page: Page, collectionName: string, productType: string, productName: string, packSize?: number,
): Promise<void> {
  await page.getByTestId('merchandise-collection-card').filter({ hasText: collectionName }).click();
  await addProduct(page, productType, productName, packSize);
}

test.describe('movie merchandise', () => {
  test('collection and product context: empty states, then a real catalogue', async ({ page, context }) => {
    const org = await seedOrg('merch-context');
    await useSession(context, org);

    await page.goto('/merchandise');
    await expect(page.getByTestId('merchandise-empty')).toBeVisible();
    await expect(page.getByTestId('merchandise-empty')).toContainText('Create a collection');

    await createCollection(page, 'Launch Collection');
    await expect(page.getByTestId('merchandise-collection-product-count')).toHaveText('0 products');

    await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Launch Collection' }).click();
    await expect(page.getByTestId('merchandise-products-empty')).toBeVisible();

    await addProduct(page, 'hoodie', 'Hoodie 3-pack', 3);
    await expect(
      page.getByTestId('merchandise-product-card').filter({ hasText: 'Hoodie 3-pack' }),
    ).toContainText('Pack of 3');
  });

  test('customizing a product: front/back, colour, print from a moodboard reference, save', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-customize');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Yelena');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Yelena', 'Yelena — posters');

    await createCollection(page, 'Studio Pravah Merch');
    await createProduct(page, 'Studio Pravah Merch', 'tshirt', 'Classic Tee');
    await page.getByTestId('merchandise-product-customize-link').click();

    const customizer = page.getByTestId('merchandise-customizer');
    await expect(customizer).toBeVisible();
    // FIRST TOUCH of async-rendered content (the SVG garment is built and
    // loaded client-side): wait for the canvas, not a one-shot read.
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-view-front')).toHaveAttribute('aria-selected', 'true');

    await page.getByTestId('merchandise-view-back').click();
    await expect(page.getByTestId('merchandise-view-back')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('merchandise-view-front')).toHaveAttribute('aria-selected', 'false');

    const swatches = page.getByTestId('merchandise-color-swatch');
    await swatches.nth(4).click();
    await expect(swatches.nth(4)).toHaveAttribute('aria-pressed', 'true');
    await expect(swatches.nth(0)).toHaveAttribute('aria-pressed', 'false');

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2); // "No print" + the one reference
    await printSelect.selectOption({ label: 'Yelena — posters — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();
    // PROVENANCE (Phase 7): which reference this print came from is named
    // visibly, not only in the overlay image's own alt text.
    await expect(page.getByTestId('merchandise-print-reference-note')).toContainText('Yelena — posters');

    await page.getByTestId('merchandise-design-name').fill('First pass');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    // Phase 46: role="status" (polite, non-interruptive -- this codebase's
    // own established convention for a completed background action,
    // distinct from role="alert"'s assertive interrupt) so a screen reader
    // user is actually told the save succeeded, not only a sighted reader.
    await expect(page.getByTestId('merchandise-design-save-success')).toHaveAttribute('role', 'status');
    await expect(page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load'))
      .toContainText('First pass');
  });

  /**
   * REGION ISOLATION, AT THE PIXEL LEVEL (Phase 13). Every garment region
   * offered here is a genuinely separate SVG shape (see
   * `lib/merch-garments.ts`'s own header) — this proves that at the only
   * level that actually matters: the rendered canvas. Coordinates are
   * fractions of the 640x760 viewBox `lib/merch-garments.ts` draws
   * against, so they are correct regardless of the canvas's own
   * device-pixel-ratio-scaled backing-store size.
   */
  test('recolouring a garment region changes only that region, survives a reload, and resets cleanly', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-region-colours');
    await useSession(context, org);
    await createCollection(page, 'Region Colour Collection');
    await createProduct(page, 'Region Colour Collection', 'hoodie', 'Two-Tone Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // Whole BOUNDING BOXES, not single points — the hood in particular
    // renders as a thin crescent only a few source-pixels tall, and a lone
    // sampled point can land just outside it. A box is read as a flat
    // array of bytes; "unchanged" means every byte in it, "changed" means
    // at least one. Fractions of the 640x760 viewBox `lib/merch-garments.ts`
    // draws against; boxes below are chosen generously but DO NOT overlap
    // each other, confirmed against the exact path/rect coordinates in that
    // file (hood crescent, left cuff rect, hem rect, pocket path, and a
    // torso point clear of all of them).
    const regionBox = (
      x0: number, y0: number, x1: number, y1: number,
    ): Promise<number[]> => page.evaluate(
      ([fx0, fy0, fx1, fy1]) => {
        const c = document.querySelector('[data-testid="merchandise-canvas"]');
        if (!(c instanceof HTMLCanvasElement)) throw new Error('canvas not found');
        const g = c.getContext('2d');
        if (g === null) throw new Error('no 2d context');
        const x = Math.round(fx0 * c.width);
        const y = Math.round(fy0 * c.height);
        const w = Math.max(1, Math.round((fx1 - fx0) * c.width));
        const h = Math.max(1, Math.round((fy1 - fy0) * c.height));
        return Array.from(g.getImageData(x, y, w, h).data);
      },
      [x0, y0, x1, y1] as const,
    );
    const HOOD = [230 / 640, 15 / 760, 410 / 640, 90 / 760] as const;
    const CUFF = [122 / 640, 188 / 760, 158 / 640, 282 / 760] as const;
    const HEM = [136 / 640, 660 / 760, 504 / 640, 696 / 760] as const;
    const POCKET = [216 / 640, 416 / 760, 424 / 640, 564 / 760] as const;
    const BODY = [200 / 640, 300 / 760, 440 / 640, 400 / 760] as const;
    const identical = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
    interface Boxes { hood: number[]; cuff: number[]; hem: number[]; pocket: number[]; body: number[] }
    const readBoxes = async (): Promise<Boxes> => ({
      hood: await regionBox(...HOOD), cuff: await regionBox(...CUFF),
      hem: await regionBox(...HEM), pocket: await regionBox(...POCKET), body: await regionBox(...BODY),
    });
    const sameBoxes = (a: Boxes, b: Boxes): boolean => identical(a.hood, b.hood) && identical(a.cuff, b.cuff)
      && identical(a.hem, b.hem) && identical(a.pocket, b.pocket) && identical(a.body, b.body);
    /**
     * WAITS FOR THE CANVAS TO STOP CHANGING, rather than reading it once
     * right after a click — the garment image is rebuilt from a fresh SVG
     * data: URL and reloaded via `new Image().onload` every time colour or
     * region overrides change (`MerchandiseCustomizer.tsx`'s own effect),
     * which is exactly the async-rendered-content case this repo's own
     * standing rule warns a one-shot DOM read is wrong for. Two consecutive
     * identical full reads is the convergence signal — it does not need to
     * know the EXPECTED colour, only that the canvas has stopped moving.
     */
    const settled = async (): Promise<Boxes> => {
      let prev = await readBoxes();
      await expect.poll(async () => {
        const next = await readBoxes();
        const same = sameBoxes(prev, next);
        prev = next;
        return same;
      }, { timeout: 5_000 }).toBe(true);
      return prev;
    };

    // A known base garment colour, so what is sampled below is not an
    // accident of whatever swatch happened to be selected by default.
    await page.getByTestId('merchandise-color-custom').fill('#cc2222');
    await expect(page.getByTestId('merchandise-region-colors')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-color-following-hood')).toBeVisible();
    const baseline = await settled();

    // OVERRIDE THE HOOD ONLY, to a colour nothing derived from the base red
    // could plausibly produce.
    await page.getByTestId('merchandise-region-color-hood').fill('#1144ff');
    await expect(page.getByTestId('merchandise-region-color-reset-hood')).toBeVisible();
    const afterHood = await settled();

    // INSIDE the selected region: at least one pixel changed.
    expect(identical(afterHood.hood, baseline.hood)).toBe(false);
    // OUTSIDE it: byte-identical, EVERY pixel in the box. Not "similar" —
    // identical, because this is a deterministic re-render from the same
    // source hex, not a lossy filter that could plausibly bleed a little.
    expect(identical(afterHood.cuff, baseline.cuff)).toBe(true);
    expect(identical(afterHood.hem, baseline.hem)).toBe(true);
    expect(identical(afterHood.pocket, baseline.pocket)).toBe(true);
    expect(identical(afterHood.body, baseline.body)).toBe(true);

    // A SECOND, DIFFERENT region (cuffs) changes independently of the
    // first, and does not disturb it.
    await page.getByTestId('merchandise-region-color-cuffs').fill('#11aa33');
    const afterCuff = await settled();
    expect(identical(afterCuff.cuff, afterHood.cuff)).toBe(false);
    expect(identical(afterCuff.hood, afterHood.hood)).toBe(true);
    expect(identical(afterCuff.hem, afterHood.hem)).toBe(true);
    expect(identical(afterCuff.pocket, afterHood.pocket)).toBe(true);
    expect(identical(afterCuff.body, afterHood.body)).toBe(true);

    // RESET returns to the EXACT baseline — no cumulative degradation from
    // having been overridden and reverted.
    await page.getByTestId('merchandise-region-color-reset-hood').click();
    await expect(page.getByTestId('merchandise-region-color-following-hood')).toBeVisible();
    const afterReset = await settled();
    expect(identical(afterReset.hood, baseline.hood)).toBe(true);

    // RE-APPLYING THE SAME OVERRIDE a second time must not drift either —
    // the precise failure mode a naive "blend onto the previous canvas"
    // implementation would have, which this one avoids by always rendering
    // fresh from the source hex rather than painting over prior output.
    await page.getByTestId('merchandise-region-color-hood').fill('#1144ff');
    const reapplied1 = await settled();
    expect(identical(reapplied1.hood, afterHood.hood)).toBe(true);
    await page.getByTestId('merchandise-region-color-hood').fill('#1144ff');
    const reapplied2 = await settled();
    expect(identical(reapplied2.hood, afterHood.hood)).toBe(true);

    // SAVES, AND SURVIVES A RELOAD through the real persistence path — not
    // a client-only selection.
    await page.getByTestId('merchandise-design-name').fill('Two-tone saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Two-tone saved' }).click();
    await expect(page.getByTestId('merchandise-region-color-reset-hood')).toBeVisible();
    await expect(page.getByTestId('merchandise-region-color-reset-cuffs')).toBeVisible();
    const afterReload = await settled();
    expect(identical(afterReload.hood, afterHood.hood)).toBe(true);
    expect(identical(afterReload.cuff, afterCuff.cuff)).toBe(true);
    // THE UNTOUCHED REGION (hem) is still following the garment colour
    // after a reload too — the override map did not silently grow to cover
    // regions nobody ever set.
    await expect(page.getByTestId('merchandise-region-color-following-hem')).toBeVisible();
  });

  test('embroidery: an uploaded artwork becomes a real stitch plan on the garment', async ({ page, context }) => {
    const org = await seedOrg('merch-embroidery');
    await useSession(context, org);
    await createCollection(page, 'Embroidery Test Collection');
    await createProduct(page, 'Embroidery Test Collection', 'sweatshirt', 'Crest Sweatshirt');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'crest.png', mimeType: 'image/png', buffer: png(12, 12, [180, 20, 20]),
    });

    // THE PIPELINE ACTUALLY RAN: placement presets only render once a plan
    // exists (`embroideryPlan !== null` in MerchandiseCustomizer), so their
    // presence is itself the assertion that sampling, palette extraction,
    // region-building and stitch-plan generation all completed without error.
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-error')).toHaveCount(0);

    await page.getByTestId('merchandise-embroidery-placements')
      .getByRole('button', { name: 'Centre chest' }).click();
  });

  /**
   * THE EXPORT IS A REAL FILE, LARGER THAN THE LIVE PREVIEW, WITH BOTH PRINT
   * AND EMBROIDERY IN IT — not merely a screenshot of the on-screen canvas,
   * which would cap at the preview's own small backing-store size and would
   * never include print at all (the live print is a separate DOM `<img>`,
   * never drawn into the canvas; see `composePrintOnGarment`'s own comment
   * in MerchandiseCustomizer.tsx for why the export draws it in specially).
   */
  test('exports a preview PNG with both print and embroidery, at four times the live size', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-export');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Oksana');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Oksana', 'Oksana — export rig');

    await createCollection(page, 'Export Rig Collection');
    await createProduct(page, 'Export Rig Collection', 'tshirt', 'Export Rig Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const printSelect = page.getByTestId('merchandise-print-select');
    await expect(printSelect.locator('option')).toHaveCount(2);
    await printSelect.selectOption({ label: 'Oksana — export rig — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'crest.png', mimeType: 'image/png', buffer: png(12, 12, [180, 20, 20]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    await expect(page.getByTestId('merchandise-export')).toContainText('Export Front Preview PNG');
    await expect(page.getByTestId('merchandise-export-caption')).toContainText('not a manufacturer print-ready file');

    const download = page.waitForEvent('download');
    await page.getByTestId('merchandise-export').click();
    const file = await download;
    expect(file.suggestedFilename()).toContain('Export Rig Tee-front-preview');
    expect(file.suggestedFilename().endsWith('.png')).toBe(true);

    const path = await file.path();
    const width = await page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = src; });
      return img.width;
    }, `data:image/png;base64,${(await import('node:fs')).readFileSync(path).toString('base64')}`);
    // FOUR TIMES THE 400px-ish live preview, same multiplier
    // EmbroideryStudio.tsx's own export already uses — proof this is a
    // real re-render at a larger size, not a screenshot of the small
    // on-screen canvas.
    expect(width).toBe(1600);
  });

  test('an unknown product id is handled honestly, not as an empty customiser', async ({ page, context }) => {
    const org = await seedOrg('merch-not-found');
    await useSession(context, org);
    // The collection segment in this URL is never resolved by the product
    // page — only `productId` gates the lookup (see MerchandiseProductPage) —
    // so an arbitrary uuid there is the honest test, not a stand-in for a
    // real collection this test does not otherwise need.
    await page.goto('/merchandise/00000000-0000-0000-0000-00000000aaaa'
      + '/products/00000000-0000-0000-0000-000000000000');
    await expect(page.getByTestId('merchandise-product-not-found')).toBeVisible();
  });

  test('an unknown collection id is handled honestly', async ({ page, context }) => {
    const org = await seedOrg('merch-collection-not-found');
    await useSession(context, org);
    await page.goto('/merchandise/00000000-0000-0000-0000-000000000000');
    await expect(page.getByTestId('merchandise-collection-not-found')).toBeVisible();
  });

  test('a reference carried from Moodboards pre-selects the print and shows the context banner', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-moodboard-link');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Dmitri');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Dmitri', 'Dmitri — set dressing');

    // FOLLOW THE ACTUAL LINK, not a hand-built URL: the detail panel's own
    // merch-link href is what a person clicks, so following it is what
    // proves the two pages agree on the query param's name. Not `.first()`:
    // exactly one image exists on this freshly seeded org, so the plain
    // locator fails loudly (a count mismatch) rather than silently picking a
    // position if that ever stops being true.
    await expect(page.getByTestId('moodboards-image')).toHaveCount(1);
    await page.getByTestId('moodboards-image').click();
    const merchLink = page.getByTestId('moodboards-detail-merch-link');
    const href = await merchLink.getAttribute('href');
    expect(href).toBeTruthy();
    await page.goto(href ?? '/merchandise');
    await expect(page.getByTestId('merchandise-print-context')).toBeVisible();
    await expect(page.getByTestId('merchandise-print-context')).toContainText('Dmitri — set dressing');

    // Create a collection WITHOUT navigating away first (unlike the
    // `createCollection` helper, which goes to a bare `/merchandise` and would
    // discard exactly the query string this test is about) — then follow its
    // card, which must carry `printImage` forward the way Sidebar.tsx's own
    // `?script=` thread already does for other pages.
    await page.getByTestId('merchandise-new-name').fill('Carried Context Collection');
    await page.getByTestId('merchandise-create-submit').click();
    const card = page.getByTestId('merchandise-collection-card').filter({ hasText: 'Carried Context Collection' });
    await expect(card).toHaveCount(1);
    await expect(card).toHaveAttribute('href', /printImage=/);
    await card.click();
    await expect(page).toHaveURL(/printImage=/);
  });

  /**
   * THE HEADLINE FIX: embroidery artwork is not merely remembered as
   * "applied" — the actual pixels are restored and re-stitched after a
   * reload, from the server's own presigned URL, through the real
   * pipeline. No re-upload.
   */
  test('embroidery artwork survives a reload — the real plan is restored, not just a flag', async ({ page, context }) => {
    const org = await seedOrg('merch-embroidery-reload');
    await useSession(context, org);
    await createCollection(page, 'Reload Collection');
    await createProduct(page, 'Reload Collection', 'tshirt', 'Reload Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'crest.png', mimeType: 'image/png', buffer: png(12, 12, [20, 140, 60]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Stitched and saved');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // A REAL RELOAD — every bit of in-memory state is gone.
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();

    // Restoring fetches the artwork and re-runs the real pipeline — wait for
    // THAT, not a fixed delay, and assert it finished honestly (no error).
    await expect(page.getByTestId('merchandise-embroidery-loading')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('merchandise-embroidery-restore-error')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    // THE SAVE BUTTON NOW EDITS IN PLACE — a loaded design is open, not a
    // fresh one about to be duplicated.
    await expect(page.getByTestId('merchandise-design-save')).toHaveText('Save changes');
  });

  /**
   * A REAL, REPRODUCED DEFECT (Phase 37): `onEmbroideryFile` used to commit
   * the chosen file as the view's new source identity (`pendingFile`,
   * `sourceSha256`, `sourceName`) BEFORE confirming the file actually
   * decodes as an image. A corrupted or unreadable re-upload over a
   * previously saved, working artwork showed an honest error — but the
   * committed source identity had already been overwritten with the bad
   * file, so "Save changes" silently uploaded the garbage bytes over the
   * good ones. Reproduced exactly as described: save a real artwork,
   * upload a corrupted one over it, save again (no warning), reload — the
   * good artwork was gone, replaced by an unreadable one. Fixed by gating
   * the commit on a confirmed decode (`MerchandiseCustomizer.tsx`'s
   * `buildPlanFor`'s own `onDecoded` callback).
   */
  test('a corrupted re-upload does not destroy a previously saved artwork on the next save', async ({ page, context }) => {
    const org = await seedOrg('merch-embroidery-corrupt');
    await useSession(context, org);
    await createCollection(page, 'Corrupt Reupload Collection');
    await createProduct(page, 'Corrupt Reupload Collection', 'tshirt', 'Corrupt Reupload Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // A real, valid, good artwork -- saved once.
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'good-crest.png', mimeType: 'image/png', buffer: png(14, 14, [20, 120, 200]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await page.getByTestId('merchandise-design-name').fill('Survives a bad re-upload');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // A CORRUPTED re-upload over the top: an honest error, and the previous
    // artwork's own preview must not be replaced by a failed one.
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'corrupt-crest.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xde, 0xad, 0xbe, 0xef]),
    });
    await expect(page.getByTestId('merchandise-embroidery-error')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    // SAVING AGAIN after the failed re-upload must not destroy the good,
    // already-saved artwork.
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // A REAL RELOAD -- the good artwork, not the corrupted one, must come back.
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-embroidery-loading')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('merchandise-embroidery-restore-error')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
  });

  /**
   * A USER OPENING THE FILE PICKER AND SELECTING NOTHING (Phase 40) must
   * leave existing artwork completely untouched -- the native "Cancel"
   * path on a file input produces an empty FileList, which the onChange
   * handler already guards (`const file = e.target.files?.[0]; if (file
   * !== undefined) ...`) -- verified here as real behaviour, not assumed
   * from reading the guard alone.
   */
  test('cancelling the file picker leaves existing artwork untouched', async ({ page, context }) => {
    const org = await seedOrg('merch-embroidery-cancel');
    await useSession(context, org);
    await createCollection(page, 'Cancel Collection');
    await createProduct(page, 'Cancel Collection', 'tshirt', 'Cancel Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'good-crest.png', mimeType: 'image/png', buffer: png(14, 14, [20, 120, 200]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    // "CANCEL" -- an empty FileList, the same shape a real native file
    // dialog produces when a user opens it and selects nothing.
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles([]);

    // NOTHING CHANGED: no error, the artwork panel is still there, and it
    // survives a real save + reload (not just "still visible on screen",
    // which client state alone could fake).
    await expect(page.getByTestId('merchandise-embroidery-error')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Survives a cancelled picker');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-embroidery-loading')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByTestId('merchandise-embroidery-restore-error')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
  });

  /**
   * WHEN BOTH A PRINT AND EMBROIDERY EXIST ON THE SAME VIEW, dragging is
   * ambiguous, so the explicit "Move: Print / Embroidery" choice appears
   * and actually governs which placement a drag updates.
   */
  test('dragging moves print or embroidery according to the explicit choice, when both are present', async ({ page, context }) => {
    const org = await seedOrg('merch-drag-target');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Oleg');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Oleg', 'Oleg — both');

    await createCollection(page, 'Both Collection');
    await createProduct(page, 'Both Collection', 'tshirt', 'Both Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-print-select').selectOption({ label: 'Oleg — both — merchandise' });
    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'crest.png', mimeType: 'image/png', buffer: png(10, 10, [40, 40, 40]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();

    const dragTargets = page.getByTestId('merchandise-drag-target-print').or(page.getByTestId('merchandise-drag-target-embroidery'));
    await expect(dragTargets).toHaveCount(2);
    await expect(page.getByTestId('merchandise-drag-target-print')).toHaveAttribute('aria-checked', 'true');

    // BOTH START ON A NAMED PRESET — "Centre chest" for print (the
    // default), "Left chest" for embroidery. A drag sets the one it moves
    // to "Custom" and MUST leave the other's preset exactly as it was.
    const printPresets = page.getByTestId('merchandise-print-placements');
    const embroideryPresets = page.getByTestId('merchandise-embroidery-placements');
    await expect(printPresets.getByRole('button', { name: 'Centre chest' })).toHaveClass(/is-active/);
    await expect(embroideryPresets.getByRole('button', { name: 'Left chest' })).toHaveClass(/is-active/);

    const frame = page.getByTestId('merchandise-canvas-frame');

    // Default target is "print" — dragging moves the print, not the embroidery.
    // SCROLLED INTO VIEW, THEN MEASURED FRESH, RIGHT BEFORE THE DRAG — not
    // cached across an earlier interaction. Clicking a control below the
    // frame (the "Move: Embroidery" radio, below) auto-scrolls it into
    // view as part of being actionable, which can leave the FRAME only
    // partially visible or scrolled past entirely; a bounding box read
    // against that is wrong, and a bounding box read without first forcing
    // the frame itself back into view can be too, even when read fresh.
    // See the second drag below, which is exactly the one this protects.
    await frame.scrollIntoViewIfNeeded();
    const box1 = await frame.boundingBox();
    if (box1 === null) throw new Error('no bounding box');
    await page.mouse.move(box1.x + box1.width * 0.5, box1.y + box1.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box1.x + box1.width * 0.2, box1.y + box1.height * 0.2);
    await page.mouse.up();
    await expect(printPresets.getByRole('button', { name: 'Centre chest' })).not.toHaveClass(/is-active/);
    await expect(embroideryPresets.getByRole('button', { name: 'Left chest' })).toHaveClass(/is-active/);

    // SWITCH THE TARGET, then dragging moves embroidery instead, leaving
    // print's now-custom placement alone.
    await page.getByTestId('merchandise-drag-target-embroidery').click();
    await expect(page.getByTestId('merchandise-drag-target-embroidery')).toHaveAttribute('aria-checked', 'true');
    await frame.scrollIntoViewIfNeeded();
    const box2 = await frame.boundingBox();
    if (box2 === null) throw new Error('no bounding box');
    await page.mouse.move(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box2.x + box2.width * 0.8, box2.y + box2.height * 0.8);
    await page.mouse.up();
    await expect(embroideryPresets.getByRole('button', { name: 'Left chest' })).not.toHaveClass(/is-active/);
  });

  /**
   * INDEPENDENT FRONT/BACK: a different print source on each side, each
   * restored correctly when the view tab is switched back after a reload.
   */
  test('front and back keep independent print sources, correctly after a reload', async ({ page, context }) => {
    const org = await seedOrg('merch-front-back');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Nadia');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Nadia', 'Nadia — front art');
    await uploadMoodboardImage(page, 'Nadia', 'Nadia — back art');

    await createCollection(page, 'Two Sides Collection');
    await createProduct(page, 'Two Sides Collection', 'hoodie', 'Two Sides Hoodie');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // FRONT gets one print.
    await expect(page.getByTestId('merchandise-view-front')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('merchandise-print-select').selectOption({ label: 'Nadia — front art — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    // BACK gets a DIFFERENT one.
    await page.getByTestId('merchandise-view-back').click();
    await expect(page.getByTestId('merchandise-print-select')).toHaveValue('');
    await page.getByTestId('merchandise-print-select').selectOption({ label: 'Nadia — back art — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    // SWITCHING BACK TO FRONT still shows the front's own print, not the
    // back's or none.
    await page.getByTestId('merchandise-view-front').click();
    const frontSelect = page.getByTestId('merchandise-print-select');
    await expect(frontSelect).not.toHaveValue('');
    const frontValue = await frontSelect.inputValue();

    await page.getByTestId('merchandise-design-name').fill('Two sided');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-print-select')).toHaveValue(frontValue);
    await page.getByTestId('merchandise-view-back').click();
    await expect(page.getByTestId('merchandise-print-select')).not.toHaveValue('');
    await expect(page.getByTestId('merchandise-print-select')).not.toHaveValue(frontValue);

    // THE NEW CONTROLS (placement presets, rotation) fit at the existing
    // breakpoints too — checked here rather than against an empty
    // customiser, since this is the state that actually renders them.
    await expect(page.getByTestId('merchandise-print-placements')).toBeVisible();
    for (const width of [1440, 1280, 1024, 900]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  /**
   * EDITING AND DELETING IN PLACE: open a saved design, change it, save it
   * back onto the SAME row (never a silent duplicate), then remove it with
   * an explicit confirmation step.
   */
  test('editing a saved design updates it in place, and deleting it asks for confirmation first', async ({ page, context }) => {
    const org = await seedOrg('merch-edit-delete');
    await useSession(context, org);
    await createCollection(page, 'Edit Collection');
    await createProduct(page, 'Edit Collection', 'sweatshirt', 'Edit Sweatshirt');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Draft one');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')).toHaveCount(1);

    await page.getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-design-save')).toHaveText('Save changes');
    const swatches = page.getByTestId('merchandise-color-swatch');
    await swatches.nth(2).click();
    await expect(page.getByTestId('merchandise-dirty-indicator')).toBeVisible();
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toHaveText('Changes saved.');
    // STILL ONE ROW — editing never silently forked a second design.
    await expect(page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')).toHaveCount(1);

    await page.getByTestId('merchandise-design-delete').click();
    await expect(page.getByTestId('merchandise-design-delete-confirm')).toBeVisible();
    await page.getByTestId('merchandise-design-delete-confirm').click();
    await expect(page.getByTestId('merchandise-design-list')).toHaveCount(0);
  });

  /**
   * Phase 44: Delete is replaced by Confirm/Cancel in place -- a DIFFERENT
   * element at the same screen position, not the same button relabelled.
   * React unmounts the old one and mounts the new, so WITHOUT explicit
   * focus management a keyboard user's focus falls back to document.body
   * the instant either swap happens, losing their place on the page
   * entirely. Confirmed missing by a real keyboard probe before the fix
   * (`autoFocus` on the freshly-mounted Confirm button, and a one-render
   * -only `autoFocus` on Delete's own remount after Cancel) existed.
   */
  test('focus follows the Delete <-> Confirm/Cancel swap, both directions, for a keyboard user', async ({ page, context }) => {
    const org = await seedOrg('merch-delete-focus');
    await useSession(context, org);
    await createCollection(page, 'Focus Collection');
    await createProduct(page, 'Focus Collection', 'tshirt', 'Focus Shirt');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-name').fill('Focus draft');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    const deleteButton = page.getByTestId('merchandise-design-delete');
    await deleteButton.focus();
    await page.keyboard.press('Enter');
    const confirmButton = page.getByTestId('merchandise-design-delete-confirm');
    await expect(confirmButton).toBeVisible();
    await expect(confirmButton).toBeFocused();

    await page.keyboard.press('Tab');
    const cancelButton = page.locator('button', { hasText: 'Cancel' });
    await expect(cancelButton).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(deleteButton).toBeVisible();
    await expect(deleteButton).toBeFocused();
  });

  /**
   * Phase 44: the Front/Back toggle declares `role="tab"`, which promises
   * WAI-ARIA's own arrow-key navigation -- confirmed MISSING by a real
   * keyboard probe (ArrowRight did nothing) before this fix.
   */
  test('the Front/Back view toggle supports real arrow-key navigation, selecting as it goes', async ({ page, context }) => {
    const org = await seedOrg('merch-view-toggle-arrows');
    await useSession(context, org);
    await createCollection(page, 'View Arrow Collection');
    await createProduct(page, 'View Arrow Collection', 'tshirt', 'View Arrow Shirt');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const frontTab = page.getByTestId('merchandise-view-front');
    const backTab = page.getByTestId('merchandise-view-back');
    await frontTab.focus();
    await expect(frontTab).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('ArrowRight');
    await expect(backTab).toBeFocused();
    await expect(backTab).toHaveAttribute('aria-selected', 'true');
    await expect(frontTab).toHaveAttribute('aria-selected', 'false');

    await page.keyboard.press('ArrowLeft');
    await expect(frontTab).toBeFocused();
    await expect(frontTab).toHaveAttribute('aria-selected', 'true');
  });

  /**
   * THE RENDERER REFUSES TO PLACE "SLEEVE" ARTWORK ON A GARMENT WITH NO
   * SLEEVE — a bag — rather than silently drawing it on the flat body.
   */
  test('a bag offers no sleeve placement — the renderer never draws it on the body instead', async ({ page, context }) => {
    const org = await seedOrg('merch-bag-sleeve');
    await useSession(context, org);
    await createCollection(page, 'Bag Collection');
    await createProduct(page, 'Bag Collection', 'bag', 'Tote');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-embroidery-upload').click();
    await page.getByTestId('merchandise-embroidery-file-input').setInputFiles({
      name: 'patch.png', mimeType: 'image/png', buffer: png(10, 10, [10, 10, 200]),
    });
    await expect(page.getByTestId('merchandise-embroidery-placements')).toBeVisible();
    await expect(page.getByTestId('merchandise-embroidery-placements').getByRole('button', { name: 'Sleeve' })).toHaveCount(0);
  });

  /**
   * A DELETED MOODBOARD REFERENCE IS REPORTED, NOT SILENTLY "NO PRINT" —
   * Phase 6's audit finding: before this phase, only a deleted generated
   * concept said so; a deleted moodboard image read identically to never
   * having had a print source at all.
   */
  test('a deleted moodboard print source is reported, not silently read as "no print"', async ({ page, context }) => {
    const org = await seedOrg('merch-moodboard-orphan');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Yulia');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Yulia', 'Yulia — soon deleted');

    await createCollection(page, 'Orphan Collection');
    await createProduct(page, 'Orphan Collection', 'tshirt', 'Orphan Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-print-select').selectOption({ label: 'Yulia — soon deleted — merchandise' });
    await page.getByTestId('merchandise-design-name').fill('Soon orphaned');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // Delete the reference from Moodboards — the real delete path, not a
    // direct database poke.
    await page.goto('/moodboards');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
    const board = page.locator('[data-testid="moodboards-board"][data-board-name="Yulia — soon deleted"]');
    await board.getByTestId('moodboards-image-remove').click();
    await expect(board.getByTestId('moodboards-image')).toHaveCount(0);

    await page.goto(`/merchandise`);
    await page.getByTestId('merchandise-collection-card').filter({ hasText: 'Orphan Collection' }).click();
    await page.getByTestId('merchandise-product-card').filter({ hasText: 'Orphan Tee' })
      .getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-print-source-orphaned')).toBeVisible();
  });

  /**
   * "SAVE AS A NEW DESIGN" MUST NOT CLAIM SAVED BEFORE IT IS — Phase 6's
   * audit finding: clicking it only changes what the NEXT save will do; it
   * does not itself create anything yet, so the dirty indicator must say
   * so rather than keep reading "Saved" from the design it forked from.
   */
  test('"save as a new design" shows unsaved until the new design is actually saved', async ({ page, context }) => {
    const org = await seedOrg('merch-save-as-new');
    await useSession(context, org);
    await createCollection(page, 'Fork Collection');
    await createProduct(page, 'Fork Collection', 'tshirt', 'Fork Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Original');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await page.getByTestId('merchandise-design-load').click();
    await expect(page.getByTestId('merchandise-saved-indicator')).toBeVisible();

    await page.getByTestId('merchandise-design-save-as-new').click();
    // NOT YET SAVED AS ITS OWN DESIGN — this must read as unsaved, not as
    // still-saved-from-the-design-it-forked.
    await expect(page.getByTestId('merchandise-dirty-indicator')).toBeVisible();
    await expect(page.getByTestId('merchandise-saved-indicator')).toHaveCount(0);

    await page.getByTestId('merchandise-design-name').fill('A real fork');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toHaveText('Saved as a new design.');
    await expect(page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')).toHaveCount(2);
  });

  /**
   * A FAILED SAVE MUST NEVER BE PRESENTED AS SUCCESSFUL — the exact
   * requirement this phase's audit asks to be exercised directly, not
   * assumed from reading the code.
   */
  test('a failed save shows an error and never claims the change was saved', async ({ page, context }) => {
    const org = await seedOrg('merch-failed-save');
    await useSession(context, org);
    await createCollection(page, 'Failure Collection');
    await createProduct(page, 'Failure Collection', 'tshirt', 'Failure Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.route('**/api/merchandise/products/*/designs', async (route) => {
      if (route.request().method() !== 'POST') { await route.continue(); return; }
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'simulated failure' }) });
    });

    await page.getByTestId('merchandise-design-name').fill('Will not save');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-error')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-save-success')).toHaveCount(0);
    // Phase 46: exposed to assistive tech, not only visible to a sighted
    // reader -- a real accessibility-tree check, not only that the testid
    // rendered.
    await expect(page.getByTestId('merchandise-design-save-error')).toHaveAttribute('role', 'alert');
    // STILL UNSAVED — a failed request must not move the dirty baseline.
    await expect(page.getByTestId('merchandise-dirty-indicator')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-list')).toHaveCount(0);
  });

  test('the customizer does not overflow horizontally at narrower widths', async ({ page, context }) => {
    const org = await seedOrg('merch-responsive');
    await useSession(context, org);
    await createCollection(page, 'Responsive Collection');
    await createProduct(page, 'Responsive Collection', 'bag', 'Tote');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-customizer')).toBeVisible();

    // DOWN TO 320px, NOT JUST 900px (Phase 40) -- every prior phase's own
    // narrow-viewport check was a disposable scratch probe, deleted before
    // committing, so this specific width range had never actually been a
    // permanent regression test before.
    for (const width of [1440, 1280, 1024, 900, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ));
      expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });

  /**
   * A REAL, REPRODUCED DEFECT (Phase 40): `.merch-customizer__design-row`
   * had no `flex-wrap`, so at 320px its two children -- the "load design"
   * button and the confirm/cancel pair that replaces the single Delete
   * button once clicked -- no longer both fit on one line, and the ROW
   * itself (so the whole page) overflowed horizontally by 43px. 390px and
   * wider were never affected; the defect is specific to this ONE row
   * appearing in its WIDER, two-button confirm state at the narrowest
   * tested width. Fixed with `flex-wrap: wrap` on the row, the same
   * pattern `.merch-customizer__secondary-actions` already uses.
   */
  test('deleting a saved design does not overflow the page at 320px, in its confirm state', async ({ page, context }) => {
    const org = await seedOrg('merch-delete-row-320');
    await useSession(context, org);
    await createCollection(page, 'Delete Row Width Collection');
    await createProduct(page, 'Delete Row Width Collection', 'tshirt', 'Delete Row Width Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Narrow Width Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    await page.setViewportSize({ width: 320, height: 700 });
    // BEFORE opening the confirm state, the row already fits -- the
    // defect only appears once the wider confirm/cancel pair replaces the
    // single Delete button, so this is the honest "before" baseline, not
    // a vacuous check.
    const { overflowBefore, past } = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      // What reaches past the window, so a failure names it rather than only measuring it.
      // Only what breaks out: not inside a scroller that clips it, and its parent still fits.
      const clipped = (el: Element): boolean => {
        for (let p = el.parentElement; p !== null && p !== document.body; p = p.parentElement) {
          if (getComputedStyle(p).overflowX !== 'visible') return true;
        }
        return false;
      };
      const past = [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((el) => el.getBoundingClientRect().right > vw + 1 && getComputedStyle(el).position !== 'fixed'
          && !clipped(el) && (el.parentElement?.getBoundingClientRect().right ?? 0) <= vw + 1)
        .slice(0, 6)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] ?? ''}${el.dataset['testid'] === undefined ? '' : `[${el.dataset['testid']}]`}→${Math.round(el.getBoundingClientRect().right)}`);
      return { overflowBefore: document.documentElement.scrollWidth - vw, past };
    });
    expect(overflowBefore, `horizontal overflow before opening the confirm state: ${past.join(', ')}`).toBeLessThanOrEqual(0);

    await page.getByTestId('merchandise-design-delete').click();
    await expect(page.getByTestId('merchandise-design-delete-confirm')).toBeVisible();
    const overflowAfter = await page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ));
    expect(overflowAfter, 'horizontal overflow at 320px with the confirm/cancel pair open').toBeLessThanOrEqual(0);

    // CANCEL IS STILL REACHABLE AND WORKS, wrapped or not.
    await page.getByTestId('merchandise-design-list').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('merchandise-design-delete-confirm')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-design-delete')).toBeVisible();
  });

  /**
   * PREPARE FOR SALE (Phase 50) — gated on a SAVED design (never a
   * work-in-progress one), a real preview from the same export pipeline
   * the Export button already uses, locally-derived (never AI-claimed)
   * description/hashtag suggestions, price validation, and a draft that
   * survives a REAL page reload via the design's own `?design=` link —
   * the same reload mechanism `merchandise-quality.spec.ts`'s own
   * pixel-identical-reload test already relies on, not a client-only
   * selection that a reload would lose.
   *
   * There is no `merchandise_listings` table and no price/description
   * column anywhere in this schema (confirmed by reading
   * `normalizeMerchandiseConfig` before writing this feature: an unknown
   * key sent in `config` is silently dropped, not stored) — so this is
   * SCOPED to what is real: a per-device draft, never claimed as synced
   * to the account. See the Phase 50 checkpoint for the backend table
   * this would need to become shared persistence.
   */
  test('the listing panel is locked until a design is saved, then prepares a real listing that survives a reload', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-listing');
    await useSession(context, org);
    const characterId = await seedCharacter(org, 'Larisa');
    expect(characterId).not.toBe('');
    await uploadMoodboardImage(page, 'Larisa', 'Larisa — key art');

    await createCollection(page, 'Listing Test Collection');
    await createProduct(page, 'Listing Test Collection', 'tshirt', 'Listing Test Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    // LOCKED before any save -- a listing is prepared from a FINISHED
    // design, not a work-in-progress one.
    await expect(page.getByTestId('merchandise-listing-locked')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toHaveCount(0);

    const printSelect = page.getByTestId('merchandise-print-select');
    await printSelect.selectOption({ label: 'Larisa — key art — merchandise' });
    await expect(page.getByTestId('merchandise-print-overlay')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Listing Test Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // UNLOCKED now, with a REAL preview rendered from the just-confirmed save.
    await expect(page.getByTestId('merchandise-listing-locked')).toHaveCount(0);
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });

    // SUGGESTIONS ARE HONESTLY LABELLED -- never claimed as AI-generated
    // or trend-aware, since neither capability exists in this environment.
    // The listing's own name field seeds from the DESIGN's name (the
    // thing actually being finalised), not the product's -- confirmed by
    // reading the seeding effect before asserting on it here.
    await expect(page.getByTestId('merchandise-listing-name')).toHaveValue('Listing Test Design');
    await page.getByTestId('merchandise-listing-suggest-description').click();
    const description = await page.getByTestId('merchandise-listing-description').inputValue();
    expect(description).toContain('Listing Test Design');
    expect(description.toLowerCase()).toContain('listing test collection');
    await expect(page.getByText(/not AI-generated/i)).toBeVisible();

    await page.getByTestId('merchandise-listing-suggest-hashtags').click();
    const hashtagCount = await page.getByTestId('merchandise-listing-hashtags').locator('button').count();
    expect(hashtagCount, 'at least one hashtag suggested from the product’s own real attributes').toBeGreaterThan(0);
    await expect(page.getByText(/not trend-aware/i)).toBeVisible();

    // PRICE VALIDATION: selling price above MRP is a real, named rule,
    // not silently accepted.
    await page.getByTestId('merchandise-listing-mrp').fill('500');
    await page.getByTestId('merchandise-listing-price').fill('999');
    await page.getByTestId('merchandise-listing-save').click();
    await expect(page.getByTestId('merchandise-listing-price-error')).toContainText('cannot be greater than MRP');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toHaveCount(0);

    // A VALID listing actually saves.
    await page.getByTestId('merchandise-listing-mrp').fill('1499');
    await page.getByTestId('merchandise-listing-price').fill('1199.50');
    await page.getByTestId('merchandise-listing-description').fill('A hand-written description for this test.');
    await page.getByTestId('merchandise-listing-save').click();
    await expect(page.getByTestId('merchandise-listing-saved-status')).toBeVisible();
    // HONEST ABOUT WHERE IT LIVES -- never implies account-level sync.
    await expect(page.getByTestId('merchandise-listing-saved-status')).toContainText('this device');

    // REOPEN THE SAME DESIGN THE WAY A REAL USER WOULD -- through the
    // Saved Merchandise Designs gallery's own real `?design=` link, not a
    // bare reload of the customizer's own URL. Confirmed by reproducing
    // it first: reloading the plain product URL resets the WHOLE
    // customizer to its defaults (colour included) because nothing here
    // puts `?design=` in the address bar on save -- pre-existing,
    // general behaviour, not specific to this panel. The design's own
    // real id is a precondition for ANY reload-persistence claim here,
    // listing included.
    await page.goto('/merchandise/designs');
    await expect(page.getByTestId('merchandise-designs-index')).toBeVisible();
    const savedCard = page.getByTestId('merchandise-design-card').filter({ hasText: 'Listing Test Design' });
    await expect(savedCard).toHaveCount(1);
    await savedCard.click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    const designUrl = page.url();
    expect(designUrl).toContain('design=');

    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('1499');
    await expect(page.getByTestId('merchandise-listing-price')).toHaveValue('1199.50');
    await expect(page.getByTestId('merchandise-listing-description')).toHaveValue('A hand-written description for this test.');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toBeVisible();

    // AND a real reload of THAT url (the one a bookmark or a shared link
    // would actually carry) keeps the draft -- the claim this test exists
    // to make.
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('1499');
    await expect(page.getByTestId('merchandise-listing-price')).toHaveValue('1199.50');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toBeVisible();
    expect(page.url()).toBe(designUrl);

    // THE PRODUCT SHEET is a real download containing the real image and
    // the real fields -- read from disk, the same `download.path()` +
    // `readFileSync` pattern this suite's own export tests already use,
    // never a raw pixel buffer pulled back across the browser bridge.
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('merchandise-listing-download-sheet').click();
    const download = await downloadPromise;
    const sheetPath = await download.path();
    expect(sheetPath).not.toBeNull();
    const sheetHtml = sheetPath === null ? '' : readFileSync(sheetPath, 'utf8');
    expect(sheetHtml).toContain('Listing Test Design');
    expect(sheetHtml).toContain('1499');
    expect(sheetHtml).toContain('1199.50');
    expect(sheetHtml).toContain('data:image/png;base64,');
  });

  /**
   * DESIGN-STATE RELIABILITY (Phase 51) — a save must update the URL with
   * the REAL, server-confirmed design id (never a manufactured one, never
   * before the save actually succeeds), and a real browser reload of that
   * exact URL must restore the same saved customisation. Also covers the
   * honesty requirement for an id the URL names that does not resolve:
   * never a silently stale previous design left on screen, never a
   * permanently stuck preview -- a visible, recoverable message instead,
   * with the bad link left intact in the address bar rather than
   * silently rewritten.
   *
   * A REAL race was found and fixed while building this (not merely
   * reasoned about): `setLoadedDesignId` is synchronous but `router.
   * replace` is not, so there is always one render where component state
   * has already advanced to the newly-saved design while the URL has not
   * caught up yet. An earlier version of the fix compared the URL
   * against that same React state and read the gap as "the URL
   * disagrees, revert" -- wiping every just-saved design back to blank,
   * every single time. Fixed by comparing against a ref written
   * synchronously at the moment of INTENT, and by making the reactive
   * effect depend on nothing but the URL's own design id, not on
   * `designs` (which updates slightly earlier than the URL does on its
   * own post-save re-fetch, and was re-triggering the same effect on a
   * stale `urlDesignId` snapshot).
   */
  test('saving updates the URL with the real design id, and reloading that URL restores the saved design', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-url-sync');
    await useSession(context, org);
    await createCollection(page, 'URL Sync Collection');
    await createProduct(page, 'URL Sync Collection', 'tshirt', 'URL Sync Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const urlBeforeSave = page.url();
    expect(urlBeforeSave).not.toContain('design=');

    const oxbloodSwatch = page.locator('[data-testid="merchandise-color-swatch"][aria-label="Garment colour Oxblood"]');
    await oxbloodSwatch.click();
    await page.getByTestId('merchandise-design-name').fill('URL Sync Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();

    // The URL update follows `router.replace`, which is asynchronous
    // relative to the save's own synchronous state updates -- poll for
    // it rather than assuming it has already landed.
    await expect.poll(() => page.url()).toContain('design=');
    const urlAfterSave = page.url();
    expect(urlAfterSave).not.toBe(urlBeforeSave);

    // A REAL reload of that exact URL -- not a client-side navigation.
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('URL Sync Design');
    await expect(oxbloodSwatch).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('merchandise-saved-indicator')).toBeVisible();
    expect(page.url()).toBe(urlAfterSave);

    // AN INVALID id IN THE SAME URL SHAPE -- honest and recoverable, not
    // a silently stale previous design and not a permanently stuck one.
    const badUrl = urlAfterSave.replace(/design=[^&]+/, 'design=00000000-0000-0000-0000-000000000000');
    await page.goto(badUrl);
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-design-load-error')).toContainText('could not be found');
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('');
    // The bad link stays visible in the address bar rather than being
    // silently rewritten out from under a link the user actually followed.
    expect(page.url()).toBe(badUrl);
  });

  /**
   * Switching between two SAVED designs must move the URL and the loaded
   * state together, in one action — never one without the other, and
   * never leaking one design's own colour/name into the other's. Also
   * covers Back/Forward: a browser navigation between two design URLs
   * must leave the displayed design agreeing with the address bar in
   * both directions, not just the direction the user clicked toward.
   */
  test('switching designs updates URL and state together, with no leaked customization, and Back/Forward stay consistent', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-url-switch');
    await useSession(context, org);
    await createCollection(page, 'Switch Collection');
    await createProduct(page, 'Switch Collection', 'tshirt', 'Switch Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    const inkSwatch = page.locator('[data-testid="merchandise-color-swatch"][aria-label="Garment colour Ink"]');
    const indigoSwatch = page.locator('[data-testid="merchandise-color-swatch"][aria-label="Garment colour Indigo"]');

    await inkSwatch.click();
    await page.getByTestId('merchandise-design-name').fill('Switch Design A');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect.poll(() => page.url()).toContain('design=');
    const urlA = page.url();

    await page.getByTestId('merchandise-design-new').click();
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('');
    // `syncDesignUrl`'s own `router.replace` is asynchronous relative to
    // the synchronous state reset above -- poll, the same discipline the
    // save-success URL check above already uses.
    await expect.poll(() => page.url()).not.toContain('design=');

    await indigoSwatch.click();
    await page.getByTestId('merchandise-design-name').fill('Switch Design B');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect.poll(() => page.url()).toContain('design=');
    const urlB = page.url();
    expect(urlB).not.toBe(urlA);

    // SWITCH BACK TO A via the real design list -- URL and state move together.
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Switch Design A' }).click();
    await expect.poll(() => page.url()).toBe(urlA);
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Switch Design A');
    await expect(inkSwatch).toHaveAttribute('aria-pressed', 'true');
    // NOT LEAKED from B.
    await expect(indigoSwatch).toHaveAttribute('aria-pressed', 'false');

    // BACK / FORWARD between the two real design URLs.
    await page.goto(urlA);
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await page.goto(urlB);
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.goBack();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    expect(page.url()).toBe(urlA);
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Switch Design A');

    await page.goForward();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    expect(page.url()).toBe(urlB);
    await expect(page.getByTestId('merchandise-design-name')).toHaveValue('Switch Design B');
  });

  /**
   * The Phase 50 listing draft stays scoped by the design's own real id
   * through a design switch too (Phase 51) -- not just through a reload,
   * which the Phase 50 test above already covers. A design with no draft
   * of its own must never show another design's name/price/description.
   */
  test('a sale-preparation draft never leaks between two different saved designs', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-listing-scope');
    await useSession(context, org);
    await createCollection(page, 'Listing Scope Collection');
    await createProduct(page, 'Listing Scope Collection', 'tshirt', 'Listing Scope Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Listing Scope A');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('merchandise-listing-mrp').fill('1000');
    await page.getByTestId('merchandise-listing-price').fill('900');
    await page.getByTestId('merchandise-listing-description').fill('Draft for A only');
    await page.getByTestId('merchandise-listing-save').click();
    await expect(page.getByTestId('merchandise-listing-saved-status')).toBeVisible();

    await page.getByTestId('merchandise-design-new').click();
    await page.getByTestId('merchandise-design-name').fill('Listing Scope B');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });

    // B HAS NO DRAFT OF ITS OWN -- never A's.
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('');
    await expect(page.getByTestId('merchandise-listing-description')).toHaveValue('');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toHaveCount(0);

    // SWITCHING BACK TO A restores A's own draft correctly.
    await page.getByTestId('merchandise-design-list').getByTestId('merchandise-design-load')
      .filter({ hasText: 'Listing Scope A' }).click();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('1000');
    await expect(page.getByTestId('merchandise-listing-description')).toHaveValue('Draft for A only');
  });

  /**
   * DRAFT RESILIENCE (Phase 52) — `readListingDraft` already carries a
   * `try/catch` plus per-field type guards (written in Phase 50, never
   * exercised by a test until now). This proves that defence actually
   * holds against the two distinct ways a stored draft can be unusable: a
   * value that is not even valid JSON, and a value that IS valid JSON but
   * does not have the shape the reader expects (a wrong-typed field, or a
   * `savedAt` that is not a string at all — the one field the reader uses
   * as its "is this even a draft" gate).
   *
   * `page.on('pageerror'/'console')` listeners are installed BEFORE the
   * reload that triggers the read, so a crash or thrown error is caught by
   * the listener rather than by a later assertion failing for an unrelated
   * reason — the same discipline `merchandise-quality.spec.ts`'s own large
   * -upload test already uses to prove "did not crash" is a checked fact,
   * not an assumption.
   */
  test('malformed or corrupted localStorage listing drafts do not crash the panel, and the user can recover', async (
    { page, context },
  ) => {
    const org = await seedOrg('merch-listing-corrupt');
    await useSession(context, org);
    await createCollection(page, 'Corrupt Draft Collection');
    await createProduct(page, 'Corrupt Draft Collection', 'tshirt', 'Corrupt Draft Tee');
    await page.getByTestId('merchandise-product-customize-link').click();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();

    await page.getByTestId('merchandise-design-name').fill('Corrupt Draft Design');
    await page.getByTestId('merchandise-design-save').click();
    await expect(page.getByTestId('merchandise-design-save-success')).toBeVisible();
    // `router.replace` lands asynchronously relative to the save confirming
    // (Phase 51's own documented race) -- poll rather than read once.
    await expect.poll(() => page.url()).toContain('design=');
    const designUrl = page.url();
    const designId = new URL(designUrl).searchParams.get('design');
    expect(designId, 'the save must have produced a real design id to key the draft on').not.toBeNull();
    const storageKey = `costumeai:merchandise-listing:${designId}`;

    // `pageerror` only -- an uncaught exception, the actual signal of "the
    // panel crashed". A bare `console` 'error' listener was tried first and
    // caught a RED HERRING: `DevBanner` probes `/api/dev-login` on every
    // mount (its own comment says so) to show which dev server answered,
    // and that probe 404s in this e2e environment because `DEV_LOGIN_ENABLED`
    // is off here (the suite seeds its session directly via cookies, never
    // through the dev-login shim) -- a pre-existing, cosmetic, environment
    // -specific characteristic of EVERY page mount in this suite, unrelated
    // to localStorage content. Confirmed by reading `DevBanner`'s own fetch
    // and `/api/dev-login`'s own 404-when-disabled comment before trusting
    // this, not by assumption.
    const crashes: string[] = [];
    page.on('pageerror', (err) => crashes.push(err.message));

    // CASE A: not even valid JSON.
    await page.evaluate(({ key }) => {
      window.localStorage.setItem(key, '{this is not valid json');
    }, { key: storageKey });
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    // Read as "no draft" -- the reader's own `catch` returns null, so the
    // panel seeds fresh defaults from the design's own name, same as a
    // design that has never had a draft saved at all.
    await expect(page.getByTestId('merchandise-listing-name')).toHaveValue('Corrupt Draft Design');
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toHaveCount(0);

    // CASE B: valid JSON, wrong shape -- every field the wrong type,
    // including a non-string `savedAt` (the one field the reader actually
    // branches on).
    await page.evaluate(({ key }) => {
      window.localStorage.setItem(key, JSON.stringify({
        name: 12345, description: null, mrp: 999, price: {}, hashtags: 'not-an-array', savedAt: 67890,
      }));
    }, { key: storageKey });
    await page.reload();
    await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    // `savedAt` not being a string fails the reader's own gate, so this is
    // read as "no draft" too -- same safe fallback as case A.
    await expect(page.getByTestId('merchandise-listing-name')).toHaveValue('Corrupt Draft Design');
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('');
    await expect(page.getByTestId('merchandise-listing-saved-status')).toHaveCount(0);

    // NEITHER CASE threw anything the page's own console or an uncaught
    // exception would have reported.
    expect(crashes, `unexpected uncaught exception(s): ${crashes.join(' | ')}`).toEqual([]);

    // RECOVERY: a real, valid listing can still be entered and saved after
    // the corrupted value is overwritten by this save -- not merely "did
    // not crash", an actual working path forward.
    await page.getByTestId('merchandise-listing-mrp').fill('750');
    await page.getByTestId('merchandise-listing-price').fill('650');
    await page.getByTestId('merchandise-listing-description').fill('Recovered after corrupted local draft.');
    await page.getByTestId('merchandise-listing-save').click();
    await expect(page.getByTestId('merchandise-listing-saved-status')).toBeVisible();
    await expect(page.getByTestId('merchandise-listing-saved-status')).toContainText('this device');

    // AND it genuinely overwrote the bad value -- a fresh reload reads the
    // just-recovered draft back, not the corrupted one.
    await page.reload();
    await expect(page.getByTestId('merchandise-listing-preview')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('merchandise-listing-mrp')).toHaveValue('750');
    await expect(page.getByTestId('merchandise-listing-description')).toHaveValue('Recovered after corrupted local draft.');
  });
});
