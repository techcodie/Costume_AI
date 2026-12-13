/**
 * SIR'S 14 DECEMBER SUBSCRIPTIONS (0208): a studio that pays Razorpay is a
 * member, with its team, its seats and what it paid, on each of his tabs.
 *
 *   - Members: its row says its plan, Active, Razorpay and its seats; View
 *     opens his member card with the team by person and the invoices by
 *     number, and the buttons that move money say whose they are;
 *   - Purchases: its invoices, New then Renewal;
 *   - Teams and seats: its card counts the plan's seats and the one bought;
 *   - Plans and prices: each plan of the catalogue, with Starter first.
 *
 * Overview's figures are over every studio in this database, which other
 * specs fill too, so they are the API's to pin (apps/api/test/cms-subscriptions.test.ts).
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

/* Starts with a letter no uuid has, so a search for it matches these rows and nobody's id. */
const tag = (): string => `q${Math.random().toString(36).slice(2, 7)}`;
const DAY = 86_400_000;

test('a paying studio is on each of his Subscriptions tabs, with its team and what it paid', async ({ page, context }) => {
  test.setTimeout(120_000);
  const t = tag();
  const admin = await seedOrg(`subs-admin-${t}`);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  const studio = await seedOrg(`subs-studio-${t}`);
  const name = `Lantern Pictures ${t}`;
  const { designer, numbers, planName } = await withOwner(async (sql) => {
    await sql`update orgs set name = ${name} where id = ${studio.orgId}::uuid`;
    await sql`update memberships set role = 'owner' where org_id = ${studio.orgId}::uuid and user_id = ${studio.userId}::uuid`;
    const [d] = await sql<{ id: string }[]>`insert into users (email, display_name) values (${`dragutin.${t}@subs.e2e.test`}, ${`Dragutin ${t}`}) returning id`;
    await sql`insert into memberships (org_id, user_id, role) values (${studio.orgId}::uuid, ${d?.id ?? ''}::uuid, 'designer')`;
    await sql`update subscriptions set plan = 'platinum', status = 'active', trial_ends_at = null, razorpay_subscription_id = ${`sub_${t}`},
      current_period_start = ${new Date(Date.now() - DAY)}, current_period_end = ${new Date(Date.now() + 29 * DAY)}, billing_cycle = 'monthly'
      where org_id = ${studio.orgId}::uuid`;
    const out: string[] = [];
    for (const [days, pay] of [[31, `pay_${t}a`], [1, `pay_${t}b`]] as const) {
      const [n] = await sql<{ n: string }[]>`select app.next_invoice_number('2026-27') as n`;
      const at = new Date(Date.now() - days * DAY);
      await sql`insert into invoices (org_id, number, plan, period_start, period_end, subtotal_minor, cgst_minor, sgst_minor, igst_minor, total_minor,
          bill_to_name, place_of_supply, supplier_name, supplier_gstin, supplier_state, razorpay_payment_id, issued_at)
        values (${studio.orgId}::uuid, ${n?.n ?? ''}, 'platinum', ${at}, ${new Date(at.getTime() + 30 * DAY)}, 799900, 71991, 71991, 0, 943882,
          ${name}, '27', 'Costume AI Studio Pvt Ltd', '27AAACC1234F1Z5', '27', ${pay}, ${at})`;
      out.push(n?.n ?? '');
    }
    const [po] = await sql<{ id: string }[]>`insert into payment_orders (org_id, user_id, purpose, amount_minor, subtotal_minor, currency, razorpay_order_id,
        status, razorpay_payment_id, paid_at, extra_key, cycle)
      values (${studio.orgId}::uuid, ${studio.userId}::uuid, 'addon', 35282, 29900, 'INR', ${`order_${t}`}, 'paid', ${`pay_${t}c`}, now(), 'designer_seat', 'monthly')
      returning id`;
    await sql`insert into org_addons (org_id, extra_key, storage_gb, seats, viewers, cycle, starts_at, ends_at, payment_order_id)
      values (${studio.orgId}::uuid, 'designer_seat', 0, 1, 0, 'monthly', now() - interval '1 day', now() + interval '29 days', ${po?.id ?? ''}::uuid)`;
    const [plan] = await sql<{ name: string }[]>`select name from plan_catalogue where key = 'platinum'`;
    return { designer: d?.id ?? '', numbers: out, planName: plan?.name ?? '' };
  });
  expect(numbers.every((n) => /^CAI\/2026-27\/\d{4}$/.test(n))).toBe(true);
  const [first, renewal] = numbers;

  await useSession(context, admin);
  await page.goto('/admin/subs');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Subscriptions');
  await expect(page.locator('[data-grp="Commerce"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-nav="subs"]')).toHaveClass(/cms-on/);
  await expect(page.getByTestId('subs-paying')).toBeVisible();

  await page.locator('[data-sptab="sub"]').click();
  await page.getByTestId('cms-search-sbs').pressSequentially(name);
  const row = page.locator(`[data-row="${studio.orgId}"]`);
  // Production House's 25 seats and the one bought; the owner and the designer in them.
  expect(planName).not.toBe('');
  await expect(row).toContainText(planName);
  await expect(row).toContainText('Active');
  await expect(row).toContainText('Razorpay');
  await expect(row).toContainText('2 of 26 seats');
  await expect(row).toContainText('₹7,999');
  await row.locator('[data-action="View"]').click();
  const card = page.getByTestId('subs-view');
  await expect(card).toContainText(name);
  await expect(card.locator(`[data-member="${designer}"]`)).toContainText('designer');
  await expect(card.locator(`[data-member="${studio.userId}"]`)).toContainText('owner');
  await expect(card.locator(`[data-invoice="${renewal}"]`)).toContainText('Renewal');
  await expect(card.locator(`[data-invoice="${first}"]`)).toContainText('New');
  await expect(card.getByRole('button', { name: 'Add seats' })).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Add seats' })).toHaveAttribute('title', /Billing page/);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toBeHidden();

  await page.locator('[data-sptab="pur"]').click();
  await page.getByTestId('cms-search-sbp').pressSequentially(name);
  const rows = page.locator('[data-testid="cms-table-sbp"] tbody tr[data-row]');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('[data-testid="cms-table-sbp"] tbody tr', { hasText: renewal ?? '' })).toContainText('Renewal');
  await expect(page.locator('[data-testid="cms-table-sbp"] tbody tr', { hasText: first ?? '' })).toContainText('₹9,438.82');

  await page.locator('[data-sptab="team"]').click();
  const team = page.locator(`[data-team="${studio.orgId}"]`);
  await expect(team.getByTestId('team-seats')).toHaveText('2 of 26 seats');
  await expect(team).toContainText('1 bought');

  await page.locator('[data-sptab="plan"]').click();
  await expect(page.locator('[data-plan="starter"]')).toContainText('Always free');
  await expect(page.locator('[data-plan="platinum"]')).toContainText('25 seats included');
});
