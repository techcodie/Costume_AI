/**
 * preview36 PHASE 6: THE SHOP.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the pieces are the vendors' catalogue pieces, by id, at the charge each
 *     recorded; a piece with no charge is "Price on request" and cannot go in
 *     the cart; a vendor marked "do not use" is left out, and the page says so;
 *   - the cart, each person's own on the server, raises a real purchase order: read back
 *     from the database with its vendor, its line and its rate;
 *   - what became an order leaves the cart.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('catalogue pieces at their recorded charge, saved, carted and raised as a purchase order', async ({ page, context, browser }) => {
  const org = await seedOrg('shop');
  await useSession(context, org);
  const ids = await withOwner(async (sql) => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, city, created_by) values (${org.orgId}, 'Silk Route Fabrics', 'fabric', 'Surat', ${org.userId}::uuid) returning id`;
    // A standing is somebody's assertion, so it carries who set it and when (vendors_standing_is_attributed).
    const [shunned] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, created_by, standing, standing_set_by, standing_set_at)
      values (${org.orgId}, 'Corner Cutters', 'tailor', ${org.userId}::uuid, 'do_not_use', ${org.userId}::uuid, now()) returning id`;
    const [priced] = await sql<{ id: string }[]>`
      insert into library_items (org_id, library, vendor_id, title, category, price_minor, currency, created_by)
      values (${org.orgId}, 'vendor_work', ${v?.id ?? ''}::uuid, 'Chanderi, ivory, a metre', 'Fabric', 45000, 'INR', ${org.userId}::uuid) returning id`;
    const [unpriced] = await sql<{ id: string }[]>`
      insert into library_items (org_id, library, vendor_id, title, category, created_by)
      values (${org.orgId}, 'vendor_work', ${v?.id ?? ''}::uuid, 'Hand-dyed bandhani dupatta', 'Dupattas', ${org.userId}::uuid) returning id`;
    await sql`insert into library_items (org_id, library, vendor_id, title, price_minor, currency, created_by)
              values (${org.orgId}, 'vendor_work', ${shunned?.id ?? ''}::uuid, 'Cheap sherwani', 99900, 'INR', ${org.userId}::uuid)`;
    return { vendor: v?.id ?? '', priced: priced?.id ?? '', unpriced: unpriced?.id ?? '' };
  });

  // The teacher's Shop (30 November 2026): its menu, then "Open the page".
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/designer');
  await page.getByTestId('menu-shop').click();
  await page.getByTestId('workspace-shop').click();
  await expect(page).toHaveURL(/\/shop$/);
  // His 7 December Shop opens on his storefront; the workshops' catalogues are its link "here".
  await page.getByTestId('shop-workshops-link').click();
  await expect(page).toHaveURL(/\/shop\?tab=workshops$/);
  await expect(page.getByTestId('shop-piece')).toHaveCount(2);
  await expect(page.getByTestId('shop-left-out')).toContainText('1 vendor your team marked');
  const priced = page.locator(`[data-testid="shop-piece"][data-piece="${ids.priced}"]`);
  const unpriced = page.locator(`[data-testid="shop-piece"][data-piece="${ids.unpriced}"]`);
  await expect(priced.getByTestId('shop-price')).toHaveText('₹450');
  await expect(unpriced.getByTestId('shop-price')).toHaveText('Price on request');
  await expect(unpriced.getByTestId('shop-add')).toHaveCount(0);
  // preview36's cart panel before anything is in it: empty, a zero count and total, and nothing to order.
  await expect(page.getByTestId('shop-cart-empty')).toHaveText('Your cart is empty.');
  await expect(page.getByTestId('shop-cart-count')).toHaveText('0');
  await expect(page.getByTestId('shop-cart-total')).toHaveText('₹0');
  await expect(page.getByTestId('shop-order')).toBeDisabled();
  // preview36's price sort: by the recorded charge, and a piece "on request" goes last whichever way it runs.
  await pageReady(page);
  await page.getByTestId('shop-sort').selectOption('price_desc');
  await expect(page.getByTestId('shop-piece').first()).toHaveAttribute('data-piece', ids.priced);
  await page.getByTestId('shop-sort').selectOption('price_asc');
  await expect(page.getByTestId('shop-piece').first()).toHaveAttribute('data-piece', ids.priced);
  await expect(page.getByTestId('shop-piece').last()).toHaveAttribute('data-piece', ids.unpriced);

  await page.getByTestId('shop-search').pressSequentially('surat');
  await expect(page.getByTestId('shop-piece')).toHaveCount(2);
  await page.getByTestId('shop-search').fill('');
  await page.getByTestId('shop-search').pressSequentially('bandhani');
  await expect(page.getByTestId('shop-piece')).toHaveCount(1);
  await page.getByTestId('shop-search').fill('');

  await unpriced.getByTestId('shop-save').click();
  await expect(unpriced.getByTestId('shop-save')).toHaveAttribute('aria-pressed', 'true');
  await priced.getByTestId('shop-add').click();
  await priced.getByTestId('shop-more').click();
  await priced.getByTestId('shop-more').click();
  await expect(priced.getByTestId('shop-qty')).toContainText('3 in cart');
  await expect(page.getByTestId('shop-cart-subtotal')).toHaveText('₹1,350');
  // The cart's count is the pieces in it, and its total the page's own sum of their recorded charges.
  await expect(page.getByTestId('shop-cart-count')).toHaveText('3');
  await expect(page.getByTestId('shop-cart-total')).toHaveText('₹1,350');

  await page.reload();
  await expect(page.locator(`[data-testid="shop-cart-line"][data-piece="${ids.priced}"]`)).toContainText('× 3');
  // The cart is this person's, on the server (Update 5, Prompt 5): a second browser context signed in as them reads it.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const elsewhere = await other.newPage();
    await elsewhere.goto('/shop?tab=workshops');
    await expect(elsewhere.locator(`[data-testid="shop-cart-line"][data-piece="${ids.priced}"]`)).toContainText('× 3');
  } finally {
    await other.close();
  }
  await page.getByTestId('shop-saved-only').click();
  await expect(page.getByTestId('shop-piece')).toHaveCount(1);
  await expect(page.locator(`[data-testid="shop-piece"][data-piece="${ids.unpriced}"]`)).toBeVisible();
  await page.getByTestId('shop-saved-only').click();

  await expect(page.getByTestId('shop-order-project')).toHaveValue(org.projectId);
  await page.getByTestId('shop-order').click();
  await expect(page.locator(`[data-testid="shop-result"][data-vendor="${ids.vendor}"]`)).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('shop-cart-empty')).toBeVisible();

  // A real purchase order: its vendor, its production, its one line at the recorded rate.
  const orders = await withOwner((sql) => sql<{ status: string; currency: string; description: string; quantity: string; rate_minor: string; unit: string }[]>`
    select po.status, po.currency, l.description, l.quantity::text, l.rate_minor::text, l.unit
    from purchase_orders po join purchase_order_lines l on l.purchase_order_id = po.id
    where po.vendor_id = ${ids.vendor}::uuid and po.project_id = ${org.projectId}::uuid`);
  // quantity is numeric(12, 3) (0096), so three pieces read back as "3.000".
  expect(orders).toEqual([{ status: 'draft', currency: 'INR', description: 'Chanderi, ivory, a metre', quantity: '3.000', rate_minor: '45000', unit: 'pc' }]);
});

test('the menu’s Fabrics opens the Shop on its fabrics; a kind with no pieces opens on all of them', async ({ page, context }) => {
  const org = await seedOrg('shop-kind');
  await useSession(context, org);
  await withOwner(async (sql) => {
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, city, created_by) values (${org.orgId}, 'Silk Route Fabrics', 'fabric', 'Surat', ${org.userId}::uuid) returning id`;
    await sql`insert into library_items (org_id, library, vendor_id, title, category, price_minor, currency, created_by)
      values (${org.orgId}, 'vendor_work', ${v?.id ?? ''}::uuid, 'Chanderi, ivory, a metre', 'Fabric', 45000, 'INR', ${org.userId}::uuid)`;
  });
  await page.goto('/shop?kind=fabric');
  await pageReady(page);
  await expect(page.locator('[data-testid="shop-kind"][data-kind="fabric"]')).toHaveAttribute('aria-pressed', 'true');
  // No embroidery workshop has listed anything: the Shop opens on everything rather than on an empty page.
  await page.goto('/shop?kind=embroidery');
  await pageReady(page);
  await expect(page.locator('[data-testid="shop-kind"][data-kind="All"]')).toHaveAttribute('aria-pressed', 'true');
});
