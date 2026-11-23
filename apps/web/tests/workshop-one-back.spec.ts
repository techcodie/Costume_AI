/**
 * ══ A WORKSHOP'S PAGE HAS ONE WAY BACK ══
 * (before the deploy — the leftover clutter, 23 November 2026)
 *
 * A workshop's page drew "‹ Back to Tailor Network" right under the
 * breadcrumb, whose Back and "Tailor Network" already go there. preview36
 * draws both (the crumb row's Back, 15578, and this button, 11358); the user
 * asked for one, and the breadcrumb is on every page, so it stays.
 *
 *   - the breadcrumb has Back, and Tailor Network linking to /vendors;
 *   - no other "Back to Tailor Network" link on the page;
 *   - the breadcrumb's Tailor Network opens the network.
 */
import postgres from 'postgres';
import { expect, test } from '@playwright/test';

import { OWNER_URL, pageReady, seedOrg, useSession } from './fixtures';

test('a workshop’s page goes back through its breadcrumb only', async ({ page, context }) => {
  const org = await seedOrg('workshop-one-back');
  await useSession(context, org);
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let vendor = '';
  try {
    vendor = (await sql<{ id: string }[]>`insert into vendors (org_id, name, kind, created_by)
      values (${org.orgId}, 'Vesna Tailoring', 'tailor', ${org.userId}::uuid) returning id`)[0]?.id ?? '';
  } finally {
    await sql.end({ timeout: 5 });
  }

  await page.goto(`/vendors/${vendor}`);
  await expect(page.locator(`[data-testid="tprof-hero"][data-vendor="${vendor}"]`)).toBeVisible();
  const crumbs = page.getByTestId('breadcrumbs');
  await expect(crumbs.getByTestId('crumb-back')).toBeVisible();
  const network = crumbs.locator('a[href="/vendors"]');
  await expect(network).toHaveText('Tailor Network');
  await expect(page.getByRole('link', { name: /back to tailor network/i })).toHaveCount(0);

  await pageReady(page);
  await network.click();
  await expect(page).toHaveURL(/\/vendors$/);
});
