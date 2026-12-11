/**
 * PAYMENTS · THE CREDIT WALLET AND ADD-ONS (0192; sir's 10 December Payments).
 *
 * Against the local fake Razorpay in tests/fake-sources.mts: a Razorpay order
 * per top-up or add-on, a fake checkout.js that pays it, the handler's
 * signature (`order_id|payment_id`) and a signed `order.paid` delivered to the
 * API's webhook. Pinned:
 *   - until payments are switched on, the page says why and nothing can be
 *     bought, and no Razorpay order is made;
 *   - a pack is bought through Checkout and credited ONCE, though both the
 *     webhook and the handler report it: the balance is the ledger's sum and
 *     the ledger holds one entry; the GST invoice names the credits;
 *   - a custom amount says what it buys, at the server's own rate;
 *   - a storage add-on adds its space for the cycle chosen.
 *
 * Rows are found by identity (data-pack, data-addon, data-entry); every read waits.
 */
import { expect, test } from '@playwright/test';

import { pageReady, useSession } from './fixtures';
import { ownedOrg, saveBillingProfile, setPayments, withOwner } from './payments-helpers';

test.describe('Payments: the wallet and add-ons', () => {
  test.afterAll(async () => { await setPayments(false); });

  test('until payments are switched on, the wallet says why and nothing can be bought', async ({ page, context }) => {
    await setPayments(false);
    const org = await ownedOrg('pay-wallet-off');
    await useSession(context, org);
    await page.goto('/payments');
    await pageReady(page);
    await expect(page.getByTestId('payments-off')).toHaveText('Payments are not set up yet: the company’s GST details are not set. Nothing can be bought or charged until they are.');
    await expect(page.getByTestId('wallet-credits')).toHaveText('0');
    await expect(page.getByTestId('wallet-topup-go')).toBeDisabled();
    await expect(page.locator('[data-testid="addon"][data-addon="storage_10"] [data-testid="addon-buy"]')).toBeDisabled();
    const orders = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from payment_orders where org_id = ${org.orgId}::uuid`)[0]?.n ?? -1);
    expect(orders).toBe(0);
  });

  test('a pack is paid through Razorpay and credited once; its invoice names the credits', async ({ page, context }) => {
    test.setTimeout(120_000);
    await setPayments(true);
    const org = await ownedOrg('pay-wallet-pack');
    await useSession(context, org);
    await page.goto('/payments');
    await pageReady(page);
    await saveBillingProfile(page);
    await expect(page.getByTestId('wallet-credits')).toHaveText('0');
    await expect(page.getByTestId('wallet-activity-none')).toBeVisible();

    await page.locator('[data-testid="wallet-pack"][data-pack="credits_150"]').click();
    await expect(page.locator('[data-testid="wallet-pack"][data-pack="credits_150"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('wallet-topup-go')).toHaveText('Top up 150 credits · ₹1,299 + GST');
    await page.getByTestId('wallet-topup-go').click();
    await expect(page.getByTestId('payments-said')).toContainText('Paid. 150 credits are in the wallet', { timeout: 30_000 });
    await expect(page.getByTestId('wallet-credits')).toHaveText('150');
    await expect(page.getByTestId('wallet-entry')).toHaveCount(1);
    await expect(page.getByTestId('wallet-entry')).toHaveAttribute('data-kind', 'topup');
    await expect(page.getByTestId('wallet-entry')).toContainText('+150');

    // Both the webhook and the handler reported the payment: one ledger entry, one invoice.
    const counted = await withOwner(async (sql) => (await sql<{ entries: number; credits: number; invoices: number; paid: number }[]>`
      select (select count(*) from wallet_entries where org_id = ${org.orgId}::uuid)::int as entries,
             (select coalesce(sum(credits), 0) from wallet_entries where org_id = ${org.orgId}::uuid)::int as credits,
             (select count(*) from invoices where org_id = ${org.orgId}::uuid and item = '150 credits')::int as invoices,
             (select count(*) from payment_orders where org_id = ${org.orgId}::uuid and status = 'paid')::int as paid`)[0]);
    expect(counted).toEqual({ entries: 1, credits: 150, invoices: 1, paid: 1 });

    const payment = page.getByTestId('payment');
    await expect(payment).toHaveCount(1);
    await expect(payment).toHaveAttribute('data-status', 'paid');
    await expect(payment).toContainText('₹1,532.82');

    await page.goto('/account/billing');
    const invoice = page.getByTestId('billing-invoice');
    await expect(invoice).toHaveCount(1);
    await expect(invoice.getByTestId('billing-invoice-what')).toHaveText('150 credits');
    await expect(invoice.getByTestId('billing-invoice-total')).toHaveText('₹1,532.82');
  });

  test('a custom amount says what it buys at the server’s rate, before anything is paid', async ({ page, context }) => {
    await setPayments(true);
    const org = await ownedOrg('pay-wallet-custom');
    await useSession(context, org);
    await page.goto('/payments');
    await pageReady(page);
    await page.locator('[data-testid="wallet-pack"][data-pack="custom"]').click();
    const amount = page.getByTestId('wallet-custom');
    await amount.fill('');
    await amount.pressSequentially('1000');
    // ₹1,000 reaches the 50-credit pack (₹499) and not the 150 (₹1,299): 1000 × 50 / 499, rounded down.
    await expect(page.getByTestId('wallet-custom-credits')).toHaveText('≈ 100 credits · 20 images');
    await expect(page.getByTestId('wallet-topup-go')).toHaveText('Top up 100 credits · ₹1,000 + GST');
    await amount.fill('');
    await amount.pressSequentially('150');
    await expect(page.getByTestId('wallet-custom-credits')).toHaveText('₹200 to ₹1,00,000');
    await expect(page.getByTestId('wallet-topup-go')).toBeDisabled();
  });

  test('a storage add-on, bought yearly, adds its space to the plan', async ({ page, context }) => {
    test.setTimeout(120_000);
    await setPayments(true);
    const org = await ownedOrg('pay-addon');
    await useSession(context, org);
    await page.goto('/payments');
    await pageReady(page);
    await saveBillingProfile(page);
    const addon = page.locator('[data-testid="addon"][data-addon="storage_10"]');
    await expect(addon.getByTestId('addon-price')).toHaveText('₹149');
    await addon.getByTestId('addon-cycle').selectOption('yearly');
    await expect(addon.getByTestId('addon-price')).toHaveText('₹1,490');
    await addon.getByTestId('addon-buy').click();
    await expect(page.getByTestId('payments-said')).toContainText('Paid. +10 GB is added to your storage for a year.', { timeout: 30_000 });
    await expect(page.getByTestId('addon-running')).toHaveCount(1);
    await expect(page.getByTestId('addon-running')).toContainText('+10 GB');
    const running = await withOwner(async (sql) => (await sql<{ gb: number; cycle: string }[]>`
      select storage_gb as gb, cycle from org_addons where org_id = ${org.orgId}::uuid`));
    expect(running).toEqual([{ gb: 10, cycle: 'yearly' }]);
    await page.goto('/plans');
    await expect(page.getByTestId('plans-period')).toContainText('Storage includes 10 GB of add-ons.');
  });
});
