/**
 * "MY SELECTED MOVIE MERCHANDISE" (the teacher's 4 December Movie Merchandise
 * tabs, 0162): a design picked in the library collects on the Selected tab,
 * and is taken off there; every pick read back from the rows. Shop designs,
 * which needs the studio's own catalogue, says Coming soon.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

test('a design picked in the library is on the Selected tab, and taken off there', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('merch-picks');
  await useSession(context, org);
  const design = await withOwner(async (sql) => {
    const [c] = await sql<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${org.orgId}, ${org.projectId}::uuid, 'Launch', ${org.userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${org.orgId}, ${c?.id ?? ''}::uuid, 'tshirt', 'Crew tee', ${org.userId}::uuid) returning id`;
    const [d] = await sql<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by)
      values (${org.orgId}, ${p?.id ?? ''}::uuid, 'Frost tee', ${org.userId}::uuid) returning id`;
    return d?.id ?? '';
  });
  const picks = async () => withOwner(async (sql) => sql<{ design_id: string }[]>`select design_id from merch_picks where user_id = ${org.userId}::uuid`);
  // A design of ANOTHER production, already picked: it belongs to that film, so it is in neither count here.
  await withOwner(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Another film') returning id`;
    const [c] = await sql<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by)
      values (${org.orgId}, ${p?.id ?? ''}::uuid, 'Other launch', ${org.userId}::uuid) returning id`;
    const [pr] = await sql<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, created_by)
      values (${org.orgId}, ${c?.id ?? ''}::uuid, 'cap', 'Crew cap', ${org.userId}::uuid) returning id`;
    const [d] = await sql<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by)
      values (${org.orgId}, ${pr?.id ?? ''}::uuid, 'Other cap', ${org.userId}::uuid) returning id`;
    await sql`insert into merch_picks (org_id, user_id, design_id) values (${org.orgId}, ${org.userId}::uuid, ${d?.id ?? ''}::uuid)`;
  });

  // The library, under his tabs.
  await page.goto('/merchandise/designs');
  await pageReady(page);
  await expect(page.getByTestId('merch-tab-library')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('merch-tab-library-count')).toHaveText('1');
  await expect(page.getByTestId('merch-tab-selected-count')).toHaveText('0');
  const pick = page.locator(`[data-testid="merch-pick"][data-design="${design}"]`);
  await expect(pick).toHaveAttribute('data-picked', 'no');
  await pick.click();
  await expect(pick).toHaveAttribute('data-picked', 'yes');
  expect((await picks()).map((r) => r.design_id)).toContain(design);

  // The Selected tab lists it, from the rows.
  await page.getByTestId('merch-tab-selected').click();
  await expect(page).toHaveURL(/\/merchandise\/selected$/);
  await expect(page.getByTestId('merch-tab-selected')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator(`.merch-designs__cell[data-design="${design}"]`)).toBeVisible();
  await expect(page.getByTestId('merch-tab-selected-count')).toHaveText('1');

  // At a phone's width the tabs wrap and nothing scrolls sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('merch-tabs')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Taken off: the page reads the picks again and says nothing is selected.
  await page.locator(`[data-testid="merch-pick"][data-design="${design}"]`).click();
  await expect(page.getByTestId('merchandise-selected-empty')).toBeVisible();
  expect((await picks()).map((r) => r.design_id)).not.toContain(design);

  // Shop designs needs the studio's own catalogue: it says Coming soon, by name.
  await page.getByTestId('merch-tab-shop').click();
  await expect(page).toHaveURL(/\/soon\/merchandise-shop$/);
  await expect(page.locator('body')).toContainText('Coming soon');
  await expect(page.locator('body')).toContainText('Shop designs');
});
