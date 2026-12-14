/**
 * SIR'S 14 DECEMBER CATALOG MANAGEMENT (docs/cms.md; 0211).
 *
 * Asserted, in fresh orgs:
 *   - his three tiles and five place cards show the figures the database holds, read first;
 *   - stock added to the Shop from the catalog, typed one key at a time, is a Shop product of the brand chosen, placed
 *     live and on the site's Shop; its cost price is kept for the team and read back into the form, and is on no page
 *     a buyer sees; taken down, it leaves the Shop while another product stays;
 *   - Merchandise under ₹2,000 is refused with his sentence and nothing is written; kept unplaced, it waits, and his
 *     "Place selected" puts it on the Studio's merchandise catalogue;
 *   - a Component has no cost price; placed, it is on the Components page, and Delete (with its confirm) removes it;
 *   - the Marketplace tab is read only.
 *
 * Every row is found by its id (read from the database by a name minted here), never by position.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const tag = (): string => Math.random().toString(36).slice(2, 8);
const fmt = (x: number): string => x.toLocaleString('en-IN');
const n = async (q: string): Promise<number> => withOwner(async (sql) => Number((await sql.unsafe<{ n: string }[]>(q))[0]?.n ?? '-1'));
const idOf = async (table: 'cms_shop_products' | 'cms_merch_products' | 'cms_components', name: string): Promise<string> =>
  withOwner(async (sql) => (await sql<{ id: string }[]>`select id from ${sql(table)} where name = ${name}`)[0]?.id ?? '');

async function admin(label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true, display_name = 'Catalog Admin' where id = ${org.userId}::uuid`; });
  return org;
}

async function openCatalog(page: Page, tab?: string): Promise<void> {
  await page.goto('/admin/catalog');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('cms-page-catalog')).toBeVisible();
  if (tab !== undefined) await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
}

const toast = (page: Page, text: string) => page.getByTestId('cms-toast').filter({ hasText: text });

test('his tiles and place cards show what the database holds', async ({ page, context }) => {
  const boss = await admin('cms-catalog-counts');
  await useSession(context, boss);
  // One item in each place, two placed and two not, so no figure below can pass by being 0.
  const t = tag();
  await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by) values (${`Counts brand ${t}`}, 'brand', 'verified', ${boss.userId}::uuid) returning id`;
    await sql`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${b?.id ?? ''}::uuid, ${`Linen overshirt ${t}`}, 'Menswear', 180000, 4, 'ready_to_ship', 'live', ${boss.userId}::uuid)`;
    await sql`insert into cms_merch_products (name, product_type, price_rupees, moq, stock, template, status) values (${`Team jersey ${t}`}, 'T-shirt', 2500, 20, 9, 'Flat mockup', 'Draft')`;
    await sql`insert into cms_designs (title, category, price_rupees, status) values (${`Royal silhouette ${t}`}, 'Pattern', 0, 'Published')`;
    await sql`insert into cms_components (name, group_name, era, status) values (${`Mirror work panel ${t}`}, 'Embroideries', 'Regional', 'Draft')`;
  });
  const placed = `(select count(*) from cms_shop_products where status = 'live') + (select count(*) from cms_merch_products where status = 'Live')
    + (select count(*) from cms_designs where status = 'Published') + (select count(*) from cms_components where status = 'Published')`;
  const all = `(select count(*) from cms_shop_products) + (select count(*) from cms_merch_products) + (select count(*) from cms_designs) + (select count(*) from cms_components)`;
  const items = await n(`select (${all})::text as n`);
  const live = await n(`select (${placed})::text as n`);
  const merchLive = await n(`select count(*)::text as n from cms_merch_products where status = 'Live'`);
  const compsWaiting = await n(`select count(*)::text as n from cms_components where status <> 'Published'`);
  expect(live).toBeGreaterThanOrEqual(2);
  expect(items - live).toBeGreaterThanOrEqual(2);
  expect(compsWaiting).toBeGreaterThanOrEqual(1);

  await openCatalog(page);
  await expect(page.getByTestId('catalog-items')).toHaveText(fmt(items));
  await expect(page.getByTestId('catalog-placed')).toHaveText(fmt(live));
  await expect(page.getByTestId('catalog-waiting')).toHaveText(fmt(items - live));
  await expect(page.getByTestId('catalog-live-merch')).toHaveText(new RegExp(`^${fmt(merchLive)} live from the catalog`));
  await expect(page.getByTestId('catalog-waiting-comp')).toHaveText(`${fmt(compsWaiting)} waiting to be placed`);
  // His five places, each with Open to its own page.
  await expect(page.locator('[data-place]')).toHaveCount(5);
  await expect(page.locator('[data-place="ds"]').getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/admin/designstudio');
  // And the sidebar's figure beside the item.
  await expect(page.locator('[data-nav="catalog"]')).toContainText(fmt(items));
});

test('stock added to the Shop is placed live, keeps its cost for the team only, and leaves the Shop when taken down', async ({ page, context }) => {
  const boss = await admin('cms-catalog-shop');
  await useSession(context, boss);
  const t = tag();
  const brand = `Vesna Atelier ${t}`;
  const product = `Hand-block kurta ${t}`;
  const other = `Zari waistcoat ${t}`;
  await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by) values (${brand}, 'brand', 'verified', ${boss.userId}::uuid) returning id`;
    // Another live product, so the Shop has rendered when ours is absent from it.
    await sql`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${b?.id ?? ''}::uuid, ${other}, 'Menswear', 310000, 2, 'ready_to_ship', 'live', ${boss.userId}::uuid)`;
  });

  await openCatalog(page, 'Shop products');
  await page.getByTestId('cms-add-cat-shop').click();
  const form = page.getByTestId('cms-catalog-form');
  await form.locator('#cms-f-name').pressSequentially(product);
  await expect(form.locator('#cms-f-name')).toHaveValue(product);
  await form.locator('#cms-f-brand').selectOption({ label: brand });
  await form.locator('#cms-f-cat').selectOption('Ethnic');
  await form.locator('#cms-f-stock').fill('12');
  await form.locator('#cms-f-price').fill('2400');
  await form.locator('#cms-f-cost').pressSequentially('1325.50');
  await expect(form.locator('#cms-f-now')).toBeChecked();
  await page.getByTestId('cms-form-save').click();
  await expect(toast(page, `${product} added: it is on the Shop now`)).toHaveCount(1);

  await expect.poll(() => idOf('cms_shop_products', product)).not.toBe('');
  const id = await idOf('cms_shop_products', product);
  expect(await n(`select count(*)::text as n from cms_shop_products where id = '${id}' and status = 'live' and stock = 12 and price_minor = 240000 and category = 'Ethnic'`)).toBe(1);
  await expect.poll(() => n(`select cost_paise::text as n from cms_catalog_costs where shop_product_id = '${id}'`)).toBe(132550);
  const row = page.getByTestId('cms-table-cat-shop').locator(`tr[data-row="${id}"]`);
  await expect(row.locator('[data-state]')).toHaveAttribute('data-state', 'Placed');

  // Edit: the form holds the kept cost; a new one replaces it.
  await row.locator('[data-action="Edit"]').click();
  await expect(form.locator('#cms-f-cost')).toHaveValue('1325.5');
  await form.locator('#cms-f-cost').fill('');
  await form.locator('#cms-f-cost').pressSequentially('1400');
  await page.getByTestId('cms-form-save').click();
  await expect(toast(page, 'Saved: it is on the Shop now')).toHaveCount(1);
  await expect.poll(() => n(`select cost_paise::text as n from cms_catalog_costs where shop_product_id = '${id}'`)).toBe(140000);

  // On the site's Shop, and the cost is not on it.
  const reader = await seedOrg('cms-catalog-shop-reader');
  const shopper = await context.browser()?.newContext();
  if (shopper === undefined) throw new Error('no browser to open a second context');
  await useSession(shopper, reader);
  const buyer = await shopper.newPage();
  await buyer.goto('/shop?tab=all');
  await expect(buyer.getByTestId('shop-card').filter({ hasText: product })).toHaveCount(1, { timeout: 30_000 });
  await expect(buyer.getByText('1,400')).toHaveCount(0);

  // Taken down: gone from the Shop, while the other product is still there.
  await row.locator('[data-action="Take down"]').click();
  await expect(toast(page, `${product} taken down`)).toHaveCount(1);
  await expect(row.locator('[data-state]')).toHaveAttribute('data-state', 'On hold');
  await buyer.goto('/shop?tab=all');
  await expect(buyer.getByTestId('shop-card').filter({ hasText: other })).toHaveCount(1, { timeout: 30_000 });
  await expect(buyer.getByTestId('shop-card').filter({ hasText: product })).toHaveCount(0);
  await shopper.close();
});

test('Merchandise under ₹2,000 is refused; kept unplaced it waits, and Place selected puts it on the Studio', async ({ page, context }) => {
  const boss = await admin('cms-catalog-merch');
  await useSession(context, boss);
  const name = `Crew hoodie ${tag()}`;
  await openCatalog(page, 'Merchandise');
  await page.getByTestId('cms-add-cat-merch').click();
  const form = page.getByTestId('cms-catalog-form');
  await form.locator('#cms-f-name').pressSequentially(name);
  await form.locator('#cms-f-type').selectOption('Hoodie');
  await form.locator('#cms-f-price').fill('1999');
  await form.locator('#cms-f-now + i').click();
  await expect(form.locator('#cms-f-now')).not.toBeChecked();
  await page.getByTestId('cms-form-save').click();
  await expect(toast(page, 'Merchandise prices start at ₹2,000')).toHaveCount(1);
  await expect(form).toBeVisible();
  expect(await n(`select count(*)::text as n from cms_merch_products where name = '${name}'`)).toBe(0);

  await form.locator('#cms-f-price').fill('2100');
  await page.getByTestId('cms-form-save').click();
  await expect(toast(page, `${name} added`)).toHaveCount(1);
  await expect.poll(() => idOf('cms_merch_products', name)).not.toBe('');
  const id = await idOf('cms_merch_products', name);
  const row = page.getByTestId('cms-table-cat-merch').locator(`tr[data-row="${id}"]`);
  await expect(row.locator('[data-state]')).toHaveAttribute('data-state', 'Waiting');

  await row.getByRole('checkbox', { name: 'Select row' }).check();
  await page.getByTestId('cms-table-cat-merch').getByRole('button', { name: /^Place selected/ }).click();
  await expect(toast(page, '1 item placed')).toHaveCount(1);
  await expect(row.locator('[data-state]')).toHaveAttribute('data-state', 'Placed');
  expect(await n(`select count(*)::text as n from cms_merch_products where id = '${id}' and status = 'Live'`)).toBe(1);
  expect(await n(`select count(*)::text as n from admin_audit where action = 'catalog_item.place' and target_id = '${id}'`)).toBe(1);

  await page.context().clearCookies();
  await useSession(page.context(), await seedOrg('cms-catalog-merch-reader'));
  await page.goto('/merchandise/shop');
  await expect(page.locator(`[data-testid="merch-product"][data-product="${id}"]`)).toContainText(name, { timeout: 30_000 });
});

test('a Component has no cost price; placed it is on the Components page, and Delete removes it', async ({ page, context }) => {
  const boss = await admin('cms-catalog-comp');
  await useSession(context, boss);
  const name = `Gold zari lace ${tag()}`;
  await openCatalog(page, 'Components');
  await page.getByTestId('cms-add-cat-comp').click();
  const form = page.getByTestId('cms-catalog-form');
  await expect(form.locator('#cms-f-cost')).toHaveCount(0);
  await form.locator('#cms-f-name').pressSequentially(name);
  await form.locator('#cms-f-cat').selectOption('Embroideries');
  await form.locator('#cms-f-region').pressSequentially('Varanasi');
  await page.getByTestId('cms-form-save').click();
  await expect(toast(page, `${name} added and placed in Components`)).toHaveCount(1);
  await expect.poll(() => idOf('cms_components', name)).not.toBe('');
  const id = await idOf('cms_components', name);
  expect(await n(`select count(*)::text as n from cms_components where id = '${id}' and status = 'Published' and region = 'Varanasi' and group_name = 'Embroideries'`)).toBe(1);

  await page.goto('/components/embroideries');
  await expect(page.locator(`[data-testid="platform-component"][data-component="${id}"]`)).toBeVisible({ timeout: 30_000 });

  await openCatalog(page, 'Components');
  const row = page.getByTestId('cms-table-cat-comp').locator(`tr[data-row="${id}"]`);
  await row.locator('[data-action="Delete"]').click();
  await expect(page.getByTestId('cms-confirm')).toContainText(`Delete "${name}"? This removes it from Components.`);
  await page.getByTestId('cms-confirm-yes').click();
  await expect(toast(page, 'Deleted')).toHaveCount(1);
  await expect(row).toHaveCount(0);
  expect(await n(`select count(*)::text as n from cms_components where id = '${id}'`)).toBe(0);
});

test('the Marketplace tab is read only', async ({ page, context }) => {
  const boss = await admin('cms-catalog-market');
  await useSession(context, boss);
  const listings = await n('select count(*)::text as n from public_listings');
  await openCatalog(page, 'Marketplace');
  await expect(page.getByTestId('cms-count-cat-market')).toHaveText(`${fmt(listings)} of ${fmt(listings)}`);
  await expect(page.getByTestId('cms-add-cat-market')).toHaveCount(0);
  await expect(page.getByTestId('cms-table-cat-market').locator('[data-action]')).toHaveCount(0);
  await expect(page.getByText('Approve and Remove are on the Marketplace page.')).toBeVisible();
});
