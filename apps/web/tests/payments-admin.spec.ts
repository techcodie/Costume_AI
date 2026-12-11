/**
 * PAYMENTS · THE ADMIN CONSOLE'S PAYOUTS AND PRICES (0192).
 *
 * Pinned:
 *   - an administrator with Settings sets the commission; it is stored in
 *     basis points and written to the audit log with its reason;
 *   - renaming and repricing a plan in the console is what a studio reads on
 *     Plans & pricing, by the plan's key;
 *   - an administrator without Settings (Finance) reads the page and is
 *     refused a price change, in the server's sentence, and nothing changes.
 *
 * The plan catalogue and the commission are the platform's: both are put
 * back whatever happens.
 */
import { expect, test } from '@playwright/test';

import { useSession, type Seeded } from './fixtures';
import { ownedOrg, withOwner } from './payments-helpers';

async function makeAdmin(org: Seeded, role: 'super_admin' | 'finance'): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, admin_role = ${role}, email_verified_at = now(), display_name = 'Prices Admin' where id = ${org.userId}::uuid`);
}

test.afterEach(async () => {
  await withOwner(async (sql) => {
    await sql`update plan_catalogue set name = 'Studio', monthly_minor = 149900, yearly_minor = 1499000, offered = true, badge = 'Most chosen' where key = 'plus'`;
    await sql`update platform_settings set value = '0'::jsonb where key = 'market.commissionBps'`;
  });
});

test('an administrator sets the commission and renames and reprices a plan; a studio reads the new plan', async ({ page, context }) => {
  test.setTimeout(120_000);
  const admin = await ownedOrg('pay-admin-super');
  await makeAdmin(admin, 'super_admin');
  await useSession(context, admin);
  await page.goto('/admin/payments');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-payments')).toBeVisible();

  await page.getByRole('tab', { name: /Commission/ }).click();
  await expect(page.getByTestId('cms-commission-value')).toHaveText('0%');
  await page.getByTestId('cms-commission-edit').click();
  await page.locator('[data-fk="percent"]').fill('');
  await page.locator('[data-fk="percent"]').pressSequentially('12.5');
  await page.locator('[data-fk="reason"]').pressSequentially('From the January price list');
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-commission-value')).toHaveText('12.5%');
  const stored = await withOwner(async (sql) => (await sql<{ value: number }[]>`select value from platform_settings where key = 'market.commissionBps'`)[0]?.value);
  expect(stored).toBe(1250);
  const audited = await withOwner(async (sql) => (await sql<{ reason: string }[]>`
    select reason from admin_audit where target_id = 'market.commissionBps' and actor_user_id = ${admin.userId}::uuid order by created_at desc limit 1`)[0]);
  expect(audited).toEqual({ reason: 'From the January price list' });

  await page.getByRole('tab', { name: /Plans and prices/ }).click();
  const studio = page.locator('[data-testid="cms-plan"][data-plan="plus"]');
  await expect(studio.getByTestId('cms-plan-name')).toHaveText('Studio');
  await studio.getByTestId('cms-plan-edit').click();
  await page.locator('[data-fk="name"]').fill('');
  await page.locator('[data-fk="name"]').pressSequentially('Studio Plus');
  await page.locator('[data-fk="monthly"]').fill('');
  await page.locator('[data-fk="monthly"]').pressSequentially('1599');
  await page.getByTestId('cms-form-save').click();
  await expect(studio.getByTestId('cms-plan-name')).toHaveText('Studio Plus');
  await expect(studio.getByTestId('cms-plan-prices')).toContainText('₹1,599 a month · ₹14,990 a year');

  // A studio reads it on Plans & pricing, by the plan's key.
  await page.goto('/plans?cycle=monthly');
  const card = page.locator('[data-testid="plan"][data-plan="plus"]');
  await expect(card).toContainText('Studio Plus');
  await expect(card.getByTestId('plan-price')).toHaveText('₹1,599/ month + GST');
});

test('an administrator without Settings reads the prices and is refused a change', async ({ page, context }) => {
  const admin = await ownedOrg('pay-admin-finance');
  await makeAdmin(admin, 'finance');
  await useSession(context, admin);
  await page.goto('/admin/payments');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByRole('tab', { name: /Plans and prices/ }).click();
  const studio = page.locator('[data-testid="cms-plan"][data-plan="plus"]');
  await studio.getByTestId('cms-plan-edit').click();
  await page.locator('[data-fk="monthly"]').fill('');
  await page.locator('[data-fk="monthly"]').pressSequentially('999');
  await page.getByTestId('cms-form-save').click();
  await expect(page.getByTestId('cms-toast').first()).toHaveText('Your admin role does not include Settings.');
  const price = await withOwner(async (sql) => (await sql<{ m: string }[]>`select monthly_minor::text as m from plan_catalogue where key = 'plus'`)[0]?.m);
  expect(price).toBe('149900');
});
