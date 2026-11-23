/**
 * MOVIE MERCHANDISE STUDIO — THE FRONT PAGE (preview36 17928–17975), and
 * the three products it lists that the app lacked (caps, mugs, posters).
 *
 * What the design file invented and this page must not:
 *
 *   - a "from" price is the LOWEST cost per piece recorded on a saved design
 *     of that product, and a product with no recorded cost shows no price;
 *   - the version thumbnails are saved designs, newest first, named by id;
 *   - a category's count is a count of saved designs.
 *
 * Every card is found by its product type (`data-type`), every version by its
 * design id; nothing is read off a position. A fresh org is the first test's
 * surface, because "no saved designs" is what every new studio sees.
 */
import { deflateSync } from 'node:zlib';

import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

const TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag', 'cap', 'mug', 'poster'] as const;

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function apiPost<T>(page: Page, url: string, data: unknown): Promise<T> {
  const r = await page.request.post(url, { data });
  expect(r.status(), `${url}: ${await r.text()}`).toBeLessThan(300);
  return (await r.json()) as T;
}

/** A saved design, `minutesAgo` old, so "newest" is the test's to decide. */
async function savedDesign(page: Page, productId: string, name: string, minutesAgo: number): Promise<string> {
  const { id } = await apiPost<{ id: string }>(page, `/api/merchandise/products/${productId}/designs`, { name });
  await withSql((sql) => sql`update merchandise_designs set updated_at = now() - make_interval(mins => ${minutesAgo}) where id = ${id}`);
  return id;
}

/** A design's production details, as the production panel keeps them: cost in paise, pieces per size. */
async function details(org: Seeded, designId: string, unitCostMinor: number | null, sizes: Record<string, number>): Promise<void> {
  await withSql((sql) => sql`insert into merch_design_production (org_id, client_id, design_id, unit_cost_minor, sizes, created_by)
    values (${org.orgId}, ${designId}, ${designId}, ${unitCostMinor}, ${sql.json(sizes)}, ${org.userId}::uuid)`);
}

test('a fresh studio: every template drawn, no versions, no price, every count zero; a category narrows the grid', async ({ page, context }) => {
  const org = await seedOrg('merch-studio-fresh');
  await useSession(context, org);
  await page.goto('/merchandise');
  await expect(page.getByTestId('merch-template')).toHaveCount(TYPES.length);
  for (const type of TYPES) {
    await expect(page.getByTestId(`merch-template-plain-${type}`)).toBeVisible();
    await expect(page.getByTestId(`merch-category-count-${type}`)).toHaveText('0');
  }
  await expect(page.getByTestId('merch-category-count-all')).toHaveText('0');
  await expect(page.getByTestId('merch-template-version')).toHaveCount(0);
  await expect(page.locator('[data-testid^="merch-template-from-"]')).toHaveCount(0);
  await expect(page.getByTestId('merch-upload-no-board')).toBeVisible();
  // preview36's categories, in its order and with its names, then the two the app makes beyond them.
  await expect(page.locator('[data-testid^="merch-category-"]:not([data-testid^="merch-category-count-"])')).toHaveCount(TYPES.length + 1);
  await expect(page.getByRole('group', { name: 'Categories' }).getByRole('button'))
    .toHaveText([/All0/, /T-Shirts0/, /Hoodies0/, /Caps0/, /Tote Bags0/, /Mugs0/, /Posters0/, /Sweatshirts0/, /Pyjamas0/]);
  // A template with no saved version has nothing to plan: no "Add to planner" until one is saved.
  await expect(page.locator('[data-testid^="merch-template-plan-"]')).toHaveCount(0);

  await pageReady(page);
  await page.getByTestId('merch-category-cap').click();
  await expect(page.getByTestId('merch-template')).toHaveCount(1);
  await expect(page.getByTestId('merch-template')).toHaveAttribute('data-type', 'cap');
  await page.getByTestId('merch-category-all').click();
  await expect(page.getByTestId('merch-template')).toHaveCount(TYPES.length);
});

test('a template shows its newest saved versions and the lowest recorded cost; one with no cost shows no price', async ({ page, context }) => {
  const org = await seedOrg('merch-studio-front');
  await useSession(context, org);
  await page.goto('/merchandise');
  await pageReady(page);
  const collection = await apiPost<{ id: string }>(page, '/api/merchandise/collections', { name: 'Launch' });
  const tee = await apiPost<{ id: string }>(page, `/api/merchandise/collections/${collection.id}/products`, { productType: 'tshirt', name: 'Crew tee' });
  const cap = await apiPost<{ id: string }>(page, `/api/merchandise/collections/${collection.id}/products`, { productType: 'cap', name: 'Dad cap' });
  const oldest = await savedDesign(page, tee.id, 'Tee oldest', 40);
  const older = await savedDesign(page, tee.id, 'Tee older', 30);
  const newer = await savedDesign(page, tee.id, 'Tee newer', 20);
  const newest = await savedDesign(page, tee.id, 'Tee newest', 10);
  await details(org, oldest, 34900, { S: 10, M: 5 });
  await details(org, newer, 29900, { XL: 4 });
  const capDesign = await savedDesign(page, cap.id, 'Cap navy', 5);
  await details(org, capDesign, null, {});

  await page.goto('/merchandise');
  const teeCard = page.locator('[data-testid="merch-template"][data-type="tshirt"]');
  // The newest three, by id; the oldest is left out.
  await expect(teeCard.getByTestId('merch-template-version')).toHaveCount(3);
  for (const id of [newest, newer, older]) {
    await expect(teeCard.locator(`[data-testid="merch-template-version"][data-design="${id}"]`)).toHaveCount(1);
  }
  await expect(teeCard.locator(`[data-testid="merch-template-version"][data-design="${oldest}"]`)).toHaveCount(0);
  await expect(teeCard).toHaveAttribute('data-version', newest);
  // "from" is the LOWEST recorded cost per piece: ₹299, not ₹349.
  await expect(page.getByTestId('merch-template-from-tshirt')).toContainText('₹299');
  await expect(page.getByTestId('merch-template-from-tshirt')).not.toContainText('349');
  await expect(page.getByTestId('merch-template-sizes-tshirt')).toHaveText('SizesSMXL');
  await expect(page.getByTestId('merch-category-count-tshirt')).toHaveText('4');
  await expect(page.getByTestId('merch-category-count-all')).toHaveText('5');
  // A cap with production details and no cost: a version, and no price.
  await expect(page.locator('[data-testid="merch-template"][data-type="cap"]')).toHaveAttribute('data-version', capDesign);
  await expect(page.getByTestId('merch-template-from-cap')).toHaveCount(0);

  // Picking a version shows it, and Edit opens that design.
  await pageReady(page);
  await teeCard.locator(`[data-testid="merch-template-version"][data-design="${older}"]`).click();
  await expect(teeCard).toHaveAttribute('data-version', older);
  await expect(page.getByTestId('merch-template-name-tshirt')).toHaveText('Tee older');
  await expect(page.getByTestId('merch-template-edit-tshirt')).toHaveAttribute('href', new RegExp(`/products/${tee.id}\\?design=${older}$`));
  // preview36's "＋ Add to planner" opens the version on show, where its pieces are planned and it is added.
  await expect(page.getByTestId('merch-template-plan-tshirt')).toHaveAttribute('href', new RegExp(`/products/${tee.id}\\?design=${older}$`));
});

/** A 6x6 PNG of one colour, generated here rather than committed. */
function png(rgb: readonly [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    let c = 0xffffffff;
    for (const byte of body) { c ^= byte; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(6, 0); header.writeUInt32BE(6, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.alloc(1 + 6 * 3);
  for (let x = 0; x < 6; x += 1) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 6 }, () => row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('Upload artwork puts the picture on the chosen mood board, filed under Merchandise', async ({ page, context }) => {
  const org = await seedOrg('merch-studio-upload');
  await useSession(context, org);
  const boardId = await withSql(async (sql) => {
    const [c] = await sql<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`;
    const [b] = await sql<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${org.orgId}, ${org.projectId}, 'character', ${c?.id ?? ''}, 'Vesna crest', ${org.userId}::uuid) returning id`;
    return b?.id ?? '';
  });
  await page.goto('/merchandise');
  await pageReady(page);
  await expect(page.getByTestId('merch-upload-board')).toHaveValue(boardId);
  await page.getByTestId('merch-upload-file').setInputFiles({ name: 'crest.png', mimeType: 'image/png', buffer: png([20, 40, 120]) });
  await expect(page.getByTestId('merch-upload-done')).toHaveAttribute('data-board', boardId);
  const rows = await withSql((sql) => sql<{ category: string }[]>`select category from moodboard_images where moodboard_id = ${boardId}`);
  expect(rows.map((r) => r.category)).toEqual(['merchandise']);
});

test('a mug is started from its template and opens in the design editor, drawn', async ({ page, context }) => {
  const org = await seedOrg('merch-studio-start');
  await useSession(context, org);
  await page.goto('/merchandise');
  await pageReady(page);
  const collection = await apiPost<{ id: string }>(page, '/api/merchandise/collections', { name: 'Fan pack' });
  await page.goto('/merchandise');
  await pageReady(page);
  await page.getByTestId('merch-template-start-mug').click();
  await expect(page.getByTestId('merch-template-start-collection-mug')).toHaveValue(collection.id);
  await page.getByTestId('merch-template-start-go-mug').click();
  await expect(page).toHaveURL(new RegExp(`/merchandise/${collection.id}/products/[0-9a-f-]{36}$`));
  await expect(page.getByTestId('merchandise-canvas')).toBeVisible();
  const made = await withSql((sql) => sql<{ product_type: string; name: string }[]>`
    select p.product_type, p.name from merchandise_products p join merchandise_collections c on c.id = p.collection_id where c.org_id = ${org.orgId}`);
  expect(made).toEqual([{ product_type: 'mug', name: 'Mug' }]);
});
