/**
 * SIR'S 7 DECEMBER SHOP (0168, 0178): his menu's Instagram sellers and Brands open the store on those sellers, a
 * product is ordered cash on delivery, and saved to My Library in a folder the person names. His SHOP page counts
 * what is live. Products are seeded as the platform's admins would leave them (live, of a verified brand); rows are
 * found by identity (data-prod), and every write is read back.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('Instagram sellers and Brands: each tab shows its own sellers; a product is ordered and saved', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('s7-shop');
  await useSession(context, org);
  const tag = Math.random().toString(36).slice(2, 8);
  const ids = await withOwner(async (sql) => {
    const [ig] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, channel, instagram, created_by)
      values (${`Loom and Lore ${tag}`}, 'budding_designer', 'verified', 'instagram', 'loom.and.lore', ${org.userId}::uuid) returning id`;
    const [br] = await sql<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by)
      values (${`Rangrez Ateliers ${tag}`}, 'brand', 'verified', ${org.userId}::uuid) returning id`;
    const product = async (brand: string, name: string) => (await sql<{ id: string }[]>`
      insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${brand}::uuid, ${name}, 'Accessories', 220000, 5, 'ready_to_ship', 'live', ${org.userId}::uuid) returning id`)[0]?.id ?? '';
    return { stole: await product(ig?.id ?? '', `Silk stole ${tag}`), panel: await product(br?.id ?? '', `Zardozi panel ${tag}`) };
  });

  await page.goto('/shop?tab=instagram');
  await pageReady(page);
  await expect(page.getByTestId('shop-store')).toHaveAttribute('data-src', 'ig');
  const stole = page.locator(`[data-testid="shop-card"][data-prod="${ids.stole}"]`);
  await expect(stole).toContainText('Instagram seller');
  await expect(stole).toContainText('@loom.and.lore');
  await expect(page.locator(`[data-testid="shop-card"][data-prod="${ids.panel}"]`)).toHaveCount(0);

  await page.goto('/shop?tab=brands');
  await pageReady(page);
  await expect(page.getByTestId('shop-store')).toHaveAttribute('data-src', 'brand');
  await expect(page.locator(`[data-testid="shop-card"][data-prod="${ids.panel}"]`)).toBeVisible();
  await expect(page.locator(`[data-testid="shop-card"][data-prod="${ids.stole}"]`)).toHaveCount(0);

  // A product: ordered cash on delivery, two of them.
  await page.locator(`[data-testid="shop-card"][data-prod="${ids.panel}"]`).click();
  await expect(page.locator(`[data-testid="shop-product"][data-prod="${ids.panel}"]`)).toBeVisible();
  await page.getByRole('button', { name: 'One more' }).click();
  await expect(page.getByTestId('shop-qty')).toHaveText('2');
  await expect(page.getByTestId('shop-product-price')).toHaveText('₹4,400');
  await page.getByTestId('shop-order-address').pressSequentially('12 Film City Road, Goregaon, Mumbai', { delay: 5 });
  await page.getByTestId('shop-buy').click();
  await expect(page.getByTestId('shop-order-said')).toContainText('Pay cash on delivery');
  const [order] = await withOwner((sql) => sql<{ amount_minor: string; mode: string; items: { qty: number }[] }[]>`
    select amount_minor::text, mode, items from cms_orders where user_id = ${org.userId}::uuid`);
  expect(order).toMatchObject({ amount_minor: '440000', mode: 'cod' });
  expect(order?.items[0]?.qty).toBe(2);

  // Saved to My Library, in a folder named here.
  await page.getByTestId('shop-product-save').click();
  const dialog = page.getByTestId('save-dialog');
  await expect(dialog.getByTestId('save-folders')).toContainText('Wishlist');
  await dialog.getByTestId('save-new-folder').pressSequentially('Bridal trims', { delay: 10 });
  await dialog.getByTestId('save-confirm').click();
  await expect(dialog).toHaveCount(0);
  const saves = await withOwner((sql) => sql<{ kind: string; folder: string; title: string; area: string }[]>`
    select kind, folder, title, area from library_saves where org_id = ${org.orgId}::uuid`);
  expect(saves).toEqual([{ kind: 'shop_product', folder: 'Bridal trims', title: `Zardozi panel ${tag}`, area: 'products' }]);
});

test('his SHOP page counts what is live, and keeps the workshops’ catalogues one link away', async ({ page, context }) => {
  const org = await seedOrg('s7-shop-home');
  await useSession(context, org);
  await page.goto('/shop');
  await pageReady(page);
  const [live] = await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from cms_shop_products p join cms_brands b on b.id = p.brand_id where p.status = 'live' and b.status = 'verified'`);
  await expect(page.getByTestId('shop-products-count')).toContainText((live?.n ?? 0).toLocaleString('en-IN'));
  await page.getByTestId('shop-workshops-link').click();
  await expect(page).toHaveURL(/tab=workshops/);
  await expect(page.getByTestId('shop-catalogue')).toBeVisible();
});
