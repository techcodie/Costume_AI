/**
 * SIR'S 7 DECEMBER INVENTORY (/designer/inventory, 0176): his sheet on the
 * stored catalogue. Every write is read back from the database; every figure
 * on the page is checked against rows written here. Rows are found by the id
 * the server answered with and columns by their key, never by position or by
 * their text. Text fields are typed key by key, more than one character, so a
 * cell that lost its focus or its first keystroke would fail here.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const products = async (org: Seeded) => withOwner((sql) => sql<{ id: string; name: string | null; sku: string | null; brand: string | null; quantity: string | null; rate_minor: string | null; gst_rate: string | null }[]>`
  select id, name, sku, brand, quantity::text, rate_minor::text, gst_rate::text from catalogue_products where org_id = ${org.orgId}::uuid order by position, id`);

async function seedProduct(org: Seeded, values: { name: string; sku: string; category: string; quantity: number; moq: number; rate: number; gst: number | null; brand?: string; location?: string }): Promise<string> {
  return withOwner(async (sql) => {
    const [{ next } = { next: 0 }] = await sql<{ next: number }[]>`select coalesce(max(position) + 1, 0)::int as next from catalogue_products where org_id = ${org.orgId}::uuid`;
    const [row] = await sql<{ id: string }[]>`
      insert into catalogue_products (org_id, position, name, sku, category, quantity, moq, rate_minor, gst_rate, brand, location, currency, created_by)
      values (${org.orgId}::uuid, ${next}, ${values.name}, ${values.sku}, ${values.category}, ${values.quantity}, ${values.moq}, ${values.rate}, ${values.gst},
        ${values.brand ?? null}, ${values.location ?? null}, 'INR', ${org.userId}::uuid) returning id`;
    return row?.id ?? '';
  });
}

const sheet = (page: Page) => page.getByTestId('s7-inventory');
const row = (page: Page, id: string) => page.locator(`[data-testid="s7-inv-grid"] tr[data-row="${id}"]`);
const cellInput = (page: Page, id: string, key: string) => row(page, id).locator(`input[data-c="${key}"]`);

test('a fresh studio: his head, his seven tabs, his fourteen columns, and four figures from no rows', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-fresh');
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await expect(page.getByTestId('s7-inventory-page')).toContainText('Add, organise and track every product in one workspace');
  await expect(page.getByTestId('s7-inventory-close')).toHaveAttribute('href', '/studio/operations');
  await expect(sheet(page).locator('[data-tab]')).toHaveText(['Add Single Product', 'Catalogue Management', 'Inventory by Admin', 'Inventory by Supplier', 'Brand-wise', 'Category-wise', 'Product-wise']);
  await expect(page.locator('[data-testid="s7-inv-grid"] th[data-col]')).toHaveCount(14);
  for (const key of ['cat', 'name', 'brand', 'sku', 'hsn', 'qty', 'sizes', 'color', 'supplier', 'loc', 'moq', 'pb', 'gst', 'price']) {
    await expect(page.locator(`[data-testid="s7-inv-grid"] th[data-col="${key}"]`)).toHaveCount(1);
  }
  await expect(page.getByTestId('s7-inv-kpi-n')).toHaveText('0');
  await expect(page.getByTestId('s7-inv-kpi-value')).toHaveText('₹0');
  await expect(page.getByTestId('s7-inv-empty')).toHaveText('No products yet. Add a product, add a row, or import a CSV.');
});

test('Add Single Product saves every field, with his final price, and the four figures follow the row', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-add');
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await sheet(page).locator('[data-tab="add"]').click();
  await page.getByTestId('s7-inv-add-name').pressSequentially('Sherwani, ivory raw silk');
  await page.getByTestId('s7-inv-add-cat').pressSequentially('Garments');
  await page.getByTestId('s7-inv-add-sku').pressSequentially('GAR-SHW-007');
  await page.getByTestId('s7-inv-add-qty').pressSequentially('9');
  await page.getByTestId('s7-inv-add-pb').pressSequentially('12500');
  // No rate of GST is chosen for anybody: the final price waits for one.
  await expect(page.getByTestId('s7-inv-add-final')).toHaveText('—');
  await page.getByTestId('s7-inv-add-gst').selectOption('12');
  await expect(page.getByTestId('s7-inv-add-final')).toHaveText('₹14,000');
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/catalogue/products')),
    page.getByTestId('s7-inv-add-save').click(),
  ]);
  expect(answer.status()).toBe(201);
  const id = ((await answer.json()) as { product: { id: string } }).product.id;
  await expect(row(page, id)).toBeVisible();
  await expect(cellInput(page, id, 'name')).toHaveValue('Sherwani, ivory raw silk');
  const [stored] = (await products(org)).filter((p) => p.id === id);
  expect(stored).toMatchObject({ name: 'Sherwani, ivory raw silk', sku: 'GAR-SHW-007', quantity: '9.000', rate_minor: '1250000', gst_rate: '12.00' });
  await expect(page.getByTestId('s7-inv-kpi-n')).toHaveText('1');
  await expect(page.getByTestId('s7-inv-kpi-units')).toHaveText('9');
  await expect(page.getByTestId('s7-inv-kpi-value')).toHaveText('₹1,12,500');
});

test('two cells of one row typed in quick succession both reach the database; a renamed column is saved', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-cells');
  const id = await seedProduct(org, { name: 'Raw silk', sku: 'FAB-SLK-001', category: 'Fabric', quantity: 120, moq: 30, rate: 78000, gst: 5 });
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await expect(row(page, id)).toBeVisible();
  // The second cell is typed before the first one's save: it must join it, never replace it.
  await cellInput(page, id, 'brand').pressSequentially('Raghav');
  await cellInput(page, id, 'color').pressSequentially('Ivory');
  await cellInput(page, id, 'color').blur();
  await expect.poll(async () => (await withOwner((sql) => sql<{ brand: string | null; color: string | null }[]>`
    select brand, color from catalogue_products where id = ${id}::uuid`))[0]).toEqual({ brand: 'Raghav', color: 'Ivory' });

  const header = page.locator('[data-testid="s7-inv-grid"] th[data-col="supplier"] input[data-rn="supplier"]');
  await header.fill('');
  await header.pressSequentially('Vendor name');
  await header.press('Enter');
  await expect.poll(async () => (await withOwner((sql) => sql<{ label: string }[]>`
    select label from catalogue_columns where org_id = ${org.orgId}::uuid and col_key = 'supplier'`))[0]?.label).toBe('Vendor name');
});

test('deleting his Brand column removes its values from every row; a number column added keeps its key', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-cols');
  await seedProduct(org, { name: 'Zari border lace', sku: 'TRM-ZRI-004', category: 'Trims', quantity: 22, moq: 40, rate: 9500, gst: 12, brand: 'Zari House' });
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await page.locator('[data-testid="s7-inv-grid"] th[data-col="brand"]').hover();
  await page.locator('[data-delcol="brand"]').click();
  await page.getByTestId('s7-inv-delcol-confirm').click();
  await expect(page.locator('[data-testid="s7-inv-grid"] th[data-col="brand"]')).toHaveCount(0);
  /* The one seeded product, still there, with its brand cleared. `.every` was
     also true of an empty table, so a delete that dropped the ROWS instead of
     the column's values would have passed. Polled, because the header leaves
     the grid before the server has necessarily finished. */
  await expect.poll(async () => (await products(org)).map((p) => [p.sku, p.brand]))
    .toEqual([['TRM-ZRI-004', null]]);

  await page.getByTestId('s7-inv-add-col').click();
  await page.getByTestId('s7-inv-newcol-name').pressSequentially('Fabric width');
  await page.getByTestId('s7-inv-newcol-number').click();
  const [made] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/catalogue/columns')),
    page.getByTestId('s7-inv-newcol-save').click(),
  ]);
  const key = ((await made.json()) as { column: { key: string } }).column.key;
  await expect(page.locator(`[data-testid="s7-inv-grid"] th[data-col="${key}"]`)).toHaveCount(1);
  const [{ kind } = { kind: '' }] = await withOwner((sql) => sql<{ kind: string }[]>`select kind from catalogue_columns where org_id = ${org.orgId}::uuid and col_key = ${key}`);
  expect(kind).toBe('n');
});

test('a locked sheet is read-only on the page and on the server, and unlocks', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-lock');
  const id = await seedProduct(org, { name: 'Brass buttons', sku: 'TRM-BTN-005', category: 'Trims', quantity: 36, moq: 12, rate: 26000, gst: 12 });
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await page.getByTestId('s7-inv-lock').click();
  await expect(sheet(page)).toHaveAttribute('data-locked', 'true');
  await expect(page.getByTestId('s7-inv-lock')).toHaveText('🔒 Locked');
  await expect(page.getByTestId('s7-inv-add-row')).toBeDisabled();
  await expect(cellInput(page, id, 'name')).toHaveAttribute('readonly', '');
  // The page cannot get round it: the server refuses the write itself.
  const refused = await page.request.patch(`/api/catalogue/products/${id}`, { data: { name: 'Edited while locked' } });
  expect(refused.status()).toBe(423);
  const [{ name } = { name: '' }] = await withOwner((sql) => sql<{ name: string }[]>`select name from catalogue_products where id = ${id}::uuid`);
  expect(name).toBe('Brass buttons');
  await page.getByTestId('s7-inv-lock').click();
  await expect(sheet(page)).toHaveAttribute('data-locked', 'false');
  await expect(page.getByTestId('s7-inv-add-row')).toBeEnabled();
});

test('Import CSV: refused by the line numbers a person sees and nothing written; a good file adds every row', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-import');
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  const bad = 'Product name,SKU,Qty,HSN code\nCotton mulmul,FAB-MUL-002,260,5208\nSatin lining,FAB-SAT-003,many,5407\n';
  await page.getByTestId('s7-inv-csv').setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(bad) });
  await expect(page.locator('[data-testid="s7-inv-refused"] tr[data-line="3"]')).toContainText('Qty must be a number, 0 or more (it says "many").');
  await expect(page.locator('[data-testid="s7-inv-refused"] tr[data-line]')).toHaveCount(1);
  expect(await products(org)).toHaveLength(0);
  await page.getByRole('button', { name: 'Close' }).click();
  const good = 'Product name,SKU,Qty,HSN code\nCotton mulmul,FAB-MUL-002,260,5208\n"Satin lining, champagne",FAB-SAT-003,84,5407\n';
  await page.getByTestId('s7-inv-csv').setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(good) });
  await expect(page.getByTestId('s7-inv-toast')).toHaveText('2 rows imported');
  const stored = await products(org);
  expect(stored.map((p) => p.sku).sort()).toEqual(['FAB-MUL-002', 'FAB-SAT-003']);
  for (const p of stored) await expect(row(page, p.id)).toBeVisible();
  await expect(page.getByTestId('s7-inv-kpi-units')).toHaveText('344');
});

test('Export Excel downloads a real workbook of the stored rows', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-export');
  await seedProduct(org, { name: 'Leather belt, tan', sku: 'ACC-BLT-011', category: 'Accessories', quantity: 28, moq: 10, rate: 65000, gst: 18 });
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('s7-inv-export').click()]);
  expect(download.suggestedFilename()).toBe('CostumeAI-inventory.xlsx');
  const file = await download.path();
  const bytes = await readFile(file);
  expect([...bytes.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  // Stored, not compressed: the sheet's own XML is readable in the file.
  const text = bytes.toString('utf8');
  expect(text).toContain('Leather belt, tan');
  expect(text).toContain('<v>767</v>');
});

test('his grouped views group the stored rows and open a group by its name', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-groups');
  await seedProduct(org, { name: 'Raw silk', sku: 'FAB-1', category: 'Fabric', quantity: 10, moq: 30, rate: 78000, gst: 5, location: 'Main store' });
  await seedProduct(org, { name: 'Lining', sku: 'FAB-2', category: 'Fabric', quantity: 5, moq: 1, rate: 20000, gst: 5, location: 'Main store' });
  await useSession(context, org);
  await page.goto('/designer/inventory');
  await pageReady(page);
  await sheet(page).locator('[data-tab="cat"]').click();
  const fabric = page.locator('[data-testid="s7-inv-summary"] tr[data-group="Fabric"]');
  // 10 at ₹780 and 5 at ₹200: ₹8,800, from the rows.
  await expect(fabric).toContainText('₹8,800');
  await expect(page.getByTestId('s7-inv-summary-total')).toContainText('15');
  await fabric.click();
  await expect(page.getByTestId('s7-inv-drill')).toHaveAttribute('data-group', 'Fabric');
  await expect(page.locator('[data-testid="s7-inv-drill"] tr[data-row]')).toHaveCount(2);
});

test('at 390px nothing on the Inventory page scrolls sideways', async ({ page, context }) => {
  const org = await seedOrg('s7-inv-390');
  await seedProduct(org, { name: 'Jutti, embroidered', sku: 'FTW-JUT-012', category: 'Footwear', quantity: 18, moq: 10, rate: 140000, gst: 12 });
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ['catalogue', 'add', 'cat']) {
    await page.goto('/designer/inventory');
    await pageReady(page);
    await sheet(page).locator(`[data-tab="${tab}"]`).click();
    await expect(sheet(page).locator(`[data-tab="${tab}"]`)).toHaveAttribute('aria-selected', 'true');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on the ${tab} tab`).toBeLessThanOrEqual(0);
  }
});
