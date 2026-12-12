/**
 * WHAT THE ADMIN ADDS IN THE SHOP REACHES THE SHOP (sir, 13 December 2026: "tried putting a product in shop page, it
 * took info, but didn't reflect on shop page").
 *
 * The storefront shows a Live product of a Verified brand and nothing else. The admin's Add brand and Add product
 * both started Pending, so what sir typed was stored and shown nowhere, and "Product added" said nothing of it. Now a
 * brand the team adds starts Verified and a product starts Live, and the message after a save says whether the product
 * is on the Shop, and why not when it is not. Both halves are checked on the Shop page itself.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function addBrand(page: Page, name: string, status: 'Verified' | 'Pending'): Promise<void> {
  await page.getByRole('tab', { name: /Brands and designers/ }).click();
  await page.getByTestId('cms-add-br').click();
  const form = page.getByTestId('cms-form');
  await form.locator('#cms-f-name').fill(name);
  // A brand the team adds starts Verified; Pending is still a choice.
  await expect(form.locator('#cms-f-status')).toHaveValue('Verified');
  await form.locator('#cms-f-status').selectOption(status);
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: status === 'Verified' ? 'Brand added and verified' : 'Brand added as Pending' })).toHaveCount(1);
}

async function addProduct(page: Page, name: string, brand: string): Promise<void> {
  await page.getByRole('tab', { name: /^Products/ }).click();
  await page.getByTestId('cms-add-sp').click();
  const form = page.getByTestId('cms-form');
  await form.locator('#cms-f-name').fill(name);
  await form.locator('#cms-f-brand').selectOption(brand);
  // Added by the team, a product starts Live.
  await expect(form.locator('#cms-f-status')).toHaveValue('Live');
  await form.locator('#cms-f-price').fill('2400');
  await form.locator('#cms-f-stock').fill('3');
  await page.getByTestId('cms-form-save').click();
}

test('a product the admin adds is on the Shop at once, and one kept off says why', async ({ page, context }) => {
  const org = await seedOrg('cms-shop-add');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  await useSession(context, org);
  const tag = Date.now().toString(36);
  const shown = { brand: `Vesna Atelier ${tag}`, product: `Brocade jacket ${tag}` };
  const kept = { brand: `Dragutin Tailoring ${tag}`, product: `Wool waistcoat ${tag}` };

  await page.goto('/admin/shop');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });

  await addBrand(page, shown.brand, 'Verified');
  await addProduct(page, shown.product, shown.brand);
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Product added: it is on the Shop now' })).toHaveCount(1);

  await addBrand(page, kept.brand, 'Pending');
  await addProduct(page, kept.product, kept.brand);
  await expect(page.getByTestId('cms-toast').filter({ hasText: `Product added: not on the Shop yet: ${kept.brand} is not verified yet (Verify it in Brands)` }))
    .toHaveCount(1);

  // On the Shop: the first is there. That it rendered is what makes the second's absence mean anything.
  await page.goto('/shop?tab=all');
  await expect(page.getByTestId('shop-card').filter({ hasText: shown.product })).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId('shop-card').filter({ hasText: kept.product })).toHaveCount(0);
});
