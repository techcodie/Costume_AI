/**
 * SIR'S 7 DECEMBER WISH LIST (/wishlist, 0186): a gig hearted on Find work and products hearted in the shop and the
 * marketplace, gathered on one list with a running total the API sums; a gig's pay counted as no price, a rental's
 * day rate shown and not added; "Move it to the project" writing one budget row per item, checked in the database
 * by the production's id and the thing's key, and a second move adding nothing.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const wished = (page: Page, key: string) => page.locator(`[data-testid="wish-item"][data-key="${key}"]`);

test('Wish list: heart, one list, a running total, and moved once into a production budget', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('wish-list');
  const ids = await withOwner(async (sql) => {
    const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
    // The production budgets in rupees.
    await sql`insert into budget_settings (project_id, org_id, currency, updated_by) values (${org.projectId}::uuid, ${org.orgId}::uuid, 'INR', ${org.userId}::uuid)`;
    const sell = await one(sql`insert into market_listings (org_id, title, price_minor, currency, category, status, offer, created_by)
      values (${org.orgId}::uuid, 'Banarasi silk, six metres', 1250000, 'INR', 'period', 'listed', 'sell', ${org.userId}::uuid) returning id`);
    const rent = await one(sql`insert into market_listings (org_id, title, price_minor, currency, category, status, offer, created_by)
      values (${org.orgId}::uuid, 'Period sherwani to rent', 80000, 'INR', 'period', 'listed', 'rent', ${org.userId}::uuid) returning id`);
    const brand = await one(sql`insert into cms_brands (name, kind, status, created_by) values ('Rangrez Ateliers', 'brand', 'verified', ${org.userId}::uuid) returning id`);
    const shop = await one(sql`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${brand}::uuid, 'Silk stole', 'Accessories', 220000, 4, 'ready_to_ship', 'live', ${org.userId}::uuid) returning id`);
    for (const [kind, ref, title] of [['listing', sell, 'Banarasi silk, six metres'], ['listing', rent, 'Period sherwani to rent'], ['shop_product', shop, 'Silk stole']] as const) {
      await sql`insert into library_saves (org_id, area, folder, kind, ref_id, title, saved_by)
        values (${org.orgId}::uuid, 'products', 'Wishlist', ${kind}, ${ref}::uuid, ${title}, ${org.userId}::uuid)`;
    }
    // A gig another studio posted on the shared board.
    const poster = randomUUID();
    await sql`insert into orgs (id, org_id, name) values (${poster}, ${poster}, 'Weavers Row')`;
    const lead = await one(sql`insert into leads (org_id, title, category, created_by, status, role)
      values (${poster}::uuid, 'Wedding sequence', 'Surface designers', ${org.userId}::uuid, 'open', 'Embroidery artist') returning id`);
    const gig = await one(sql`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status, role, budget_text)
      values (${lead}::uuid, ${poster}::uuid, 'Weavers Row', 'Wedding sequence', 'Surface designers', 'open', 'Embroidery artist', '₹2,500 a day, negotiable') returning id`);
    return { sell, rent, shop, gig };
  });
  await useSession(context, org);

  // Heart what you like: the gig, saved on Find work.
  await page.goto('/gigs');
  await pageReady(page);
  const gigCard = page.locator(`[data-testid="s7-gig"][data-gig="${ids.gig}"]`);
  await gigCard.getByTestId('s7-gig-save').click();
  await expect(gigCard.getByTestId('s7-gig-save')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from gig_saves where user_id = ${org.userId}::uuid and public_lead_id = ${ids.gig}::uuid`))[0]?.n).toBe(1);

  // One list for everything, each priced as it is now.
  await page.goto('/wishlist');
  await pageReady(page);
  await expect(page.getByTestId('wish-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('wish-item')).toHaveCount(4);
  await expect(wished(page, `listing:${ids.sell}`).getByTestId('wish-price')).toHaveText('₹12,500');
  await expect(wished(page, `listing:${ids.rent}`).getByTestId('wish-price')).toHaveText('₹800 a day');
  await expect(wished(page, `shop_product:${ids.shop}`).getByTestId('wish-price')).toHaveText('₹2,200');
  await expect(wished(page, `gig:${ids.gig}`).getByTestId('wish-price')).toHaveText('No price · pay ₹2,500 a day, negotiable');
  // What cannot be bought at a price has nothing to pick.
  await expect(wished(page, `gig:${ids.gig}`).getByTestId('wish-pick')).toHaveCount(0);
  await expect(wished(page, `listing:${ids.rent}`).getByTestId('wish-pick')).toHaveCount(0);

  // A running total: the API's, and the two it leaves out are counted beside it, never added as nought.
  await expect(page.getByTestId('wish-total-sum')).toHaveText('₹14,700');
  await expect(page.getByTestId('wish-count')).toHaveText('4 items, 2 added up');
  await expect(page.getByTestId('wish-noprice')).toHaveText('1 has no price, not added');
  await expect(page.getByTestId('wish-perday')).toHaveText('1 is a rental priced by the day, not added');

  // Move it to the project: both priced items, into month two of the production.
  await page.getByTestId('wish-project').selectOption(org.projectId);
  await page.getByTestId('wish-month').selectOption('2');
  await page.getByTestId('wish-pick-all').click();
  await expect(page.getByTestId('wish-move')).toHaveText('Move 2 items to the budget');
  await page.getByTestId('wish-move').click();
  await expect(page.getByTestId('wish-said')).toContainText('2 items added to wish-list Feature budget.');
  const budget = async () => withOwner((sql) => sql<{ source_key: string; amount_minor: string; month: number; description: string }[]>`
    select source_key, amount_minor::text, month, description from budget_misc where project_id = ${org.projectId}::uuid order by source_key`);
  expect((await budget()).map((r) => [r.source_key, r.amount_minor, r.month])).toEqual([
    [`wish:listing:${ids.sell}`, '1250000', 2],
    [`wish:shop_product:${ids.shop}`, '220000', 2],
  ].sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)));
  await expect(wished(page, `shop_product:${ids.shop}`).getByTestId('wish-in-budget')).toHaveAttribute('data-project', org.projectId);

  // The same item moved again is not added twice, and the page says so.
  await wished(page, `shop_product:${ids.shop}`).getByTestId('wish-pick').check();
  await page.getByTestId('wish-move').click();
  await expect(page.getByTestId('wish-said')).toContainText('0 items added to wish-list Feature budget. 1 was already in it.');
  expect(await budget()).toHaveLength(2);

  // Taking the gig off the list: it leaves the list and the count beside the total.
  await wished(page, `gig:${ids.gig}`).getByTestId('wish-unheart').click();
  await expect(wished(page, `gig:${ids.gig}`)).toHaveCount(0);
  await expect(page.getByTestId('wish-noprice')).toHaveCount(0);
  await expect.poll(async () => (await withOwner((sql) => sql<{ n: number }[]>`
    select count(*)::int as n from gig_saves where user_id = ${org.userId}::uuid`))[0]?.n).toBe(0);

  // The budget is one click away, on the production it went to.
  await expect(page.getByTestId('wish-open-budget')).toHaveAttribute('href', `/budget?project=${org.projectId}`);
});

test('Wish list at phone width: nothing scrolls sideways', async ({ page, context }) => {
  const org = await seedOrg('wish-phone');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/wishlist');
  await pageReady(page);
  await expect(page.getByTestId('wish-page')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('wish-empty')).toBeVisible();
  await expect(page.getByTestId('wish-total-sum')).toHaveText('Nothing yet');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(1);
});
