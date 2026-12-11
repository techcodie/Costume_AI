/**
 * PAYMENTS · A PLAN PAID YEARLY (0192; sir's 10 December "Yearly · 2 months free").
 *
 * Against the local fake Razorpay: the API makes a Razorpay plan for the
 * year's price with GST (POST /v1/plans, period yearly) and subscribes to it;
 * the fake checkout pays and a signed `subscription.charged` reaches the API.
 * Pinned:
 *   - the switch shows each offered plan's year at ten months, with what it
 *     saves, and the catalogue's ribbon;
 *   - choosing Production House yearly pays the year with GST; the studio is
 *     on it, yearly, and the Razorpay plan made is yearly at that amount;
 *   - the monthly buttons then say how to move, and do nothing.
 */
import { expect, test } from '@playwright/test';

import { pageReady, useSession } from './fixtures';
import { ownedOrg, saveBillingProfile, setPayments, withOwner } from './payments-helpers';

test.describe('Payments: a plan paid yearly', () => {
  test.afterAll(async () => { await setPayments(false); });

  test('the yearly switch prices ten months and shows the saving; the ribbon is the catalogue’s', async ({ page, context }) => {
    const org = await ownedOrg('pay-yearly-view');
    await useSession(context, org);
    await page.goto('/plans?cycle=yearly');
    await pageReady(page);
    await expect(page.getByTestId('plans-cycle')).toHaveAttribute('data-cycle', 'yearly');
    const studio = page.locator('[data-testid="plan"][data-plan="plus"]');
    const house = page.locator('[data-testid="plan"][data-plan="platinum"]');
    await expect(studio.getByTestId('plan-price')).toHaveText('₹14,990/ year + GST');
    await expect(studio.getByTestId('plan-saving')).toHaveText('You save ₹2,998 a year');
    await expect(house.getByTestId('plan-price')).toHaveText('₹79,990/ year + GST');
    await expect(house.getByTestId('plan-saving')).toHaveText('You save ₹15,998 a year');
    // A trial studio is on Studio, so Studio shows its current tag; the ribbon is on no other plan.
    await expect(studio.getByTestId('plan-current-tag')).toHaveText('Current plan · trial');
    await expect(house.getByTestId('plan-badge')).toHaveCount(0);
    await page.getByTestId('plans-cycle-monthly').click();
    await expect(page.getByTestId('plans-cycle')).toHaveAttribute('data-cycle', 'monthly');
    await expect(studio.getByTestId('plan-price')).toHaveText('₹1,499/ month + GST');
    await expect(studio.getByTestId('plan-saving')).toHaveCount(0);
  });

  test('Production House paid yearly: the year with GST, through a yearly Razorpay plan', async ({ page, context }) => {
    test.setTimeout(120_000);
    await setPayments(true);
    const org = await ownedOrg('pay-yearly-buy');
    await useSession(context, org);
    await page.goto('/plans?cycle=yearly');
    await pageReady(page);
    await saveBillingProfile(page);
    const house = page.locator('[data-testid="plan"][data-plan="platinum"]');
    await expect(house.getByTestId('plan-choose')).toHaveAttribute('data-cycle', 'yearly');
    await house.getByTestId('plan-choose').click();
    await expect(page.getByTestId('plan-confirm-when')).toHaveText('You will pay ₹94,388.20 a year (₹79,990 + 18% GST) through Razorpay, and get a GST invoice for each payment.');
    await page.getByTestId('plan-confirm-go').click();
    await expect(page.getByTestId('plans-current')).toHaveText('Production House', { timeout: 30_000 });
    await expect(page.locator('[data-testid="plan"][data-plan="platinum"] [data-testid="plan-current-tag"]')).toHaveText('Current plan · yearly');

    const stored = await withOwner(async (sql) => (await sql<{ plan: string; cycle: string | null; made: string | null }[]>`
      select s.plan, s.billing_cycle as cycle,
             (select rp.cycle || ' ' || rp.amount_minor::text from razorpay_plans rp where rp.plan = 'platinum' and rp.cycle = 'yearly' and rp.amount_minor = 9438820) as made
      from subscriptions s where s.org_id = ${org.orgId}::uuid`)[0]);
    expect(stored).toEqual({ plan: 'platinum', cycle: 'yearly', made: 'yearly 9438820' });

    // Moving to monthly is a new subscription, so the monthly buttons say how and do nothing.
    await page.getByTestId('plans-cycle-monthly').click();
    const studio = page.locator('[data-testid="plan"][data-plan="plus"]');
    await expect(studio.getByTestId('plan-choose')).toBeDisabled();
    await expect(studio.getByTestId('plan-why')).toHaveText('Your plan is paid yearly. To pay monthly, cancel at the end of this period, then choose again.');
  });
});
