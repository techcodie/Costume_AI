/**
 * A MARKETPLACE LISTING, CORRECTED BY THE ADMIN IN ONE DRAWER (sir, 13 December 2026: "while we edit any product we
 * click on edit, if we have side bar open as profile card, as when we do changes, it should be seen on live preview").
 *
 * A seller lists a piece and publishes it to every studio. The admin opens it from the Marketplace table; the drawer's
 * top is the Marketplace's own card, and it follows what is typed, key by key, while the field keeps its focus. One
 * Save changes the seller's listing and its published copy together (0203), and another studio's Marketplace shows it.
 *
 * Text is typed one key at a time and more than one key: a field that lost focus after the first key would hold one
 * letter. The listing is found by its ids, never by where it is drawn; the search box only brings it onto the page.
 */
import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Commerce Admin' where id = ${org.userId}::uuid`);
}

test('the admin edits a listing with the Marketplace card as its live preview, and other studios see the change', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const admin = await seedOrg('market-editor-admin');
  const seller = await seedOrg('market-editor-seller');
  await makeAdmin(admin);
  // A word no other listing in this database carries, so the table's search finds this one.
  const tag = randomUUID().slice(0, 8);
  const before = `Vesna wedding sari ${tag}`;
  const after = `Dragutin officer coat ${tag}`;

  // The seller's listing, published to every studio by the seller.
  const listingId = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into market_listings (org_id, title, price_minor, currency, category, status, offer, city, created_by)
    values (${seller.orgId}::uuid, ${before}, 250000, 'INR', 'period', 'listed', 'rent', 'Jaipur', ${seller.userId}::uuid) returning id`)[0]?.id ?? '');
  expect(listingId).not.toBe('');
  const sellerContext = await browser.newContext();
  try {
    await useSession(sellerContext, seller);
    const published = await sellerContext.request.post(`/api/market/listings/${listingId}/publish`);
    expect(published.ok(), await published.text()).toBe(true);
  } finally {
    await sellerContext.close();
  }
  const [pub] = await withOwner((sql) => sql<{ id: string; review: string }[]>`select id, review from public_listings where listing_id = ${listingId}::uuid`);
  expect(pub?.review).toBe('approved');
  const publicId = pub?.id ?? '';

  await useSession(context, admin);
  await page.goto('/admin/market');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-mk').pressSequentially(tag);
  const row = page.locator(`[data-testid="cms-table-mk"] tr[data-row="${publicId}"]`);
  await expect(row).toContainText(before);
  // His "Edit card" is gone: Edit opens the listing itself.
  await expect(row.locator('[data-action="Edit card"]')).toHaveCount(0);
  await row.locator('[data-action="Edit"]').click();

  const drawer = page.getByTestId('listing-editor');
  const preview = drawer.getByTestId('listing-editor-preview');
  const card = preview.locator(`[data-testid="market-card"][data-item="pub.${publicId}"]`);
  await expect(drawer.locator('#le-title')).toHaveValue(before);
  await expect(card.locator('h4')).toHaveText(before);
  await expect(card.getByTestId('market-card-price')).toHaveText('₹2,500');
  await expect(drawer.getByTestId('listing-editor-whose')).toContainText('own listing');

  // The title, one key at a time: the field keeps its focus and the card follows.
  const title = drawer.locator('#le-title');
  await title.fill('');
  await title.pressSequentially(after);
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(after);
  await expect(card.locator('h4')).toHaveText(after);

  // The sizes, typed as words: the card lists them as the Marketplace does.
  const sizes = drawer.locator('#le-sizes');
  await sizes.pressSequentially('M, L');
  await expect(sizes).toBeFocused();
  await expect(sizes).toHaveValue('M, L');
  await expect(card).toContainText('Size M, L');

  await drawer.locator('#le-price').fill('3100');
  await expect(card.getByTestId('market-card-price')).toHaveText('₹3,100');

  await page.getByTestId('listing-editor-save').click();
  await expect(page.getByTestId('cms-toast').filter({ hasText: 'Saved.' })).toHaveCount(1);
  await expect(drawer).toHaveCount(0);
  await expect(row).toContainText(after);

  // Both copies: the seller's own listing and what other studios read.
  const [own] = await withOwner((sql) => sql<{ title: string; price_minor: string; sizes: string[] }[]>`
    select title, price_minor::text, sizes from market_listings where id = ${listingId}::uuid`);
  expect(own).toEqual({ title: after, price_minor: '310000', sizes: ['M', 'L'] });
  const [shared] = await withOwner((sql) => sql<{ title: string; price_minor: string; sizes: string[] }[]>`
    select title, price_minor::text, sizes from public_listings where id = ${publicId}::uuid`);
  expect(shared).toEqual({ title: after, price_minor: '310000', sizes: ['M', 'L'] });

  // The admin's own studio is another studio: its Marketplace shows the change.
  await page.goto('/marketplace?view=browse');
  await pageReady(page);
  const onSite = page.locator(`[data-testid="market-card"][data-item="pub.${publicId}"]`);
  await expect(onSite.locator('h4')).toHaveText(after);
  await expect(onSite.getByTestId('market-card-price')).toHaveText('₹3,100');
});
