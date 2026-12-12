/**
 * WHAT THE ADMIN ADDS IN THE SHOP REACHES THE SHOP (sir, 13 December 2026: "tried putting a product in shop page, it
 * took info, but didn't reflect on shop page").
 *
 * The storefront shows a Live product of a Verified brand and nothing else. The admin's Add brand and Add product
 * both started Pending, so what sir typed was stored and shown nowhere, and "Product added" said nothing of it. Now a
 * brand the team adds starts Verified and a product starts Live, and the message after a save says whether the product
 * is on the Shop, and why not when it is not. Both halves are checked on the Shop page itself.
 *
 * And the same day: "put proper profile card along with image, so all changes can be made in one go", "option to add
 * multiple images", and see changes "on live preview". Add product and Edit open one drawer whose top is the Shop's own
 * product card, drawn from what is typed; its pictures (the first is the cover) and details save together, and the
 * Shop shows the pictures. Pictures are matched by their sha, never by their place.
 */
import { crc32, deflateSync } from 'node:zlib';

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
  const form = page.getByTestId('shop-editor');
  await form.locator('#se-name').fill(name);
  await form.locator('#se-brand').selectOption({ label: brand });
  // Added by the team, a product starts Live.
  await expect(form.locator('#se-status')).toHaveValue('Live');
  await form.locator('#se-price').fill('2400');
  await form.locator('#se-stock').fill('3');
  await page.getByTestId('shop-editor-save').click();
}

/** A real 8 × 8 PNG of one colour, so each colour is its own picture and the browser can draw it. */
function solidPng(rgb: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolour
  const row = Buffer.concat([Buffer.from([0]), ...Array.from({ length: 8 }, () => Buffer.from(rgb))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: 8 }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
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

test('one drawer: the Shop card as a live preview, several pictures in order, saved together and shown on the Shop', async ({ page, context }) => {
  const org = await seedOrg('cms-shop-pictures');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true where id = ${org.userId}::uuid`; });
  await useSession(context, org);
  const tag = Date.now().toString(36);
  const brand = `Vesna Atelier ${tag}`;
  const product = `Brocade jacket ${tag}`;

  await page.goto('/admin/shop');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible({ timeout: 30_000 });
  await addBrand(page, brand, 'Verified');
  await page.getByRole('tab', { name: /^Products/ }).click();
  await page.getByTestId('cms-add-sp').click();
  const drawer = page.getByTestId('shop-editor');
  const preview = drawer.getByTestId('shop-editor-preview');
  await drawer.locator('#se-brand').selectOption({ label: brand });

  // Typed one key at a time: the preview card follows every character, and the field keeps its focus throughout.
  await drawer.locator('#se-name').pressSequentially(product);
  await expect(drawer.locator('#se-name')).toBeFocused();
  await expect(preview.getByTestId('shop-card').locator('h4')).toHaveText(product);
  await drawer.locator('#se-price').fill('2400');
  await expect(preview.getByTestId('shop-card-price')).toContainText('2,400');
  await expect(drawer.getByTestId('shop-editor-where')).toHaveAttribute('data-on', 'yes');

  // Two pictures at once; the first chosen is the cover, on the preview card too.
  await drawer.getByTestId('shop-editor-add-pictures').setInputFiles([
    { name: 'red.png', mimeType: 'image/png', buffer: solidPng([200, 30, 40]) },
    { name: 'blue.png', mimeType: 'image/png', buffer: solidPng([30, 60, 200]) },
  ]);
  const tiles = drawer.getByTestId('shop-editor-picture');
  await expect(tiles).toHaveCount(2, { timeout: 30_000 });
  const red = await tiles.nth(0).getAttribute('data-sha');
  const blue = await tiles.nth(1).getAttribute('data-sha');
  expect(red).toMatch(/^[0-9a-f]{64}$/);
  expect(blue).toMatch(/^[0-9a-f]{64}$/);
  expect(red).not.toBe(blue);
  await expect(preview.getByTestId('shop-card-picture')).toHaveAttribute('src', new RegExp(`cms/${red}`));

  // Moved earlier, the blue picture becomes the cover, and the preview follows.
  await drawer.getByRole('button', { name: 'Move picture 2 earlier' }).click();
  await expect(tiles.first()).toHaveAttribute('data-sha', blue ?? '');
  await expect(preview.getByTestId('shop-card-picture')).toHaveAttribute('src', new RegExp(`cms/${blue}`));

  await page.getByTestId('shop-editor-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Product added: it is on the Shop now' })).toHaveCount(1);

  // Opened again, the drawer holds what was saved, in its order.
  await page.getByRole('row').filter({ hasText: product }).getByText(product, { exact: true }).click();
  await expect(page.getByTestId('shop-editor').getByTestId('shop-editor-picture')).toHaveCount(2);
  await expect(page.getByTestId('shop-editor').getByTestId('shop-editor-picture').first()).toHaveAttribute('data-sha', blue ?? '');
  await expect(page.getByTestId('shop-editor').locator('#se-name')).toHaveValue(product);
  await page.getByTestId('shop-editor').getByRole('button', { name: 'Cancel' }).click();

  // The Shop: the card's cover is the blue picture; the product page shows both, and a thumbnail swaps the main picture.
  await page.goto('/shop?tab=all');
  const card = page.getByTestId('shop-card').filter({ hasText: product });
  await expect(card).toHaveCount(1, { timeout: 30_000 });
  await expect(card.getByTestId('shop-card-picture')).toHaveAttribute('src', new RegExp(`cms/${blue}`));
  await card.click();
  const main = page.getByTestId('shop-product-picture');
  await expect(main).toHaveAttribute('data-sha', blue ?? '', { timeout: 30_000 });
  await expect(page.getByTestId('shop-product-thumbs').getByRole('button')).toHaveCount(2);
  await page.getByTestId('shop-product-thumbs').locator(`button[data-sha="${red}"]`).click();
  await expect(main).toHaveAttribute('data-sha', red ?? '');
});
