/**
 * PAYMENTS · THE SHOP AND THE MARKETPLACE, PAID ONLINE (0192).
 *
 * Against the local fake Razorpay (orders, checkout.js, `order.paid`). Pinned:
 *   - a Shop order paid by UPI is placed Pending and is Paid, with its stock
 *     taken, only once Razorpay's payment is verified;
 *   - a Marketplace purchase is paid to CostumeAI and the piece is sold; an
 *     administrator sees what the seller is owed, at the commission in force
 *     when it was paid, and records the payout, read back from the database.
 *
 * Rows are found by identity (data-product, data-order, data-payment); every read waits.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession } from './fixtures';
import { ownedOrg, setPayments, withOwner } from './payments-helpers';

test.describe('Payments: the Shop and the Marketplace', () => {
  test.beforeAll(async () => { await setPayments(true); });
  test.afterAll(async () => {
    await setPayments(false);
    await withOwner((sql) => sql`update platform_settings set value = '0'::jsonb where key = 'market.commissionBps'`);
  });

  test('a Shop order paid by UPI is Pending until Razorpay’s payment is verified, then Paid with its stock taken', async ({ page, context }) => {
    test.setTimeout(120_000);
    const buyer = await seedOrg('pay-shop-buyer');
    const productId = await withOwner(async (sql) => {
      const [b] = await sql<{ id: string }[]>`insert into cms_brands (name, city, kind, status, created_by)
        values (${`Indigo Loom ${buyer.orgId.slice(0, 8)}`}, 'Jaipur', 'brand', 'verified', ${buyer.userId}::uuid) returning id`;
      const [p] = await sql<{ id: string }[]>`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
        values (${b?.id ?? ''}::uuid, 'Block-print stole', 'Accessories', 125000, 5, 'ready_to_ship', 'live', ${buyer.userId}::uuid) returning id`;
      return p?.id ?? '';
    });
    await useSession(context, buyer);
    await page.goto('/shop?tab=workshops');
    await pageReady(page);
    const card = page.locator(`[data-testid="shop-product"][data-product="${productId}"]`);
    await card.getByTestId('shop-order-open').click();
    await card.getByTestId('shop-order-mode').selectOption('upi');
    await expect(card.getByTestId('shop-order-online')).toBeVisible();
    await card.getByTestId('shop-order-qty').fill('2');
    await card.getByTestId('shop-order-address').pressSequentially('4 Carter Road, Bandra, Mumbai');
    await card.getByTestId('shop-order-place').click();
    await expect(card.getByTestId('shop-order-said')).toContainText('is paid', { timeout: 30_000 });

    const [order] = await withOwner((sql) => sql<{ id: string; status: string; mode: string; amount: string }[]>`
      select id, status, mode, amount_minor::text as amount from cms_orders where user_id = ${buyer.userId}::uuid`);
    expect(order).toMatchObject({ status: 'paid', mode: 'upi', amount: '250000' });
    const [paid] = await withOwner((sql) => sql<{ status: string; amount: string }[]>`
      select status, amount_minor::text as amount from payment_orders where cms_order_id = ${order?.id ?? ''}::uuid`);
    expect(paid).toEqual({ status: 'paid', amount: '250000' });
    const [stock] = await withOwner((sql) => sql<{ stock: number; sold: number }[]>`select stock, sold from cms_shop_products where id = ${productId}::uuid`);
    expect(stock).toEqual({ stock: 3, sold: 2 });
    await expect(page.locator(`[data-testid="shop-my-order"][data-order="${order?.id ?? ''}"]`)).toHaveAttribute('data-status', 'Paid');
  });

  test('a Marketplace purchase is paid to CostumeAI; an administrator records the seller’s payout', async ({ browser }) => {
    test.setTimeout(180_000);
    const seller = await seedOrg('pay-market-seller');
    const buyer = await seedOrg('pay-market-buyer');
    const admin = await ownedOrg('pay-market-admin');
    await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Payouts Admin' where id = ${admin.userId}::uuid`);
    await withOwner((sql) => sql`update platform_settings set value = '1000'::jsonb where key = 'market.commissionBps'`);

    // The seller lists a piece for sale and publishes it, through the API as the form would.
    const sellerContext = await browser.newContext();
    const sp = await sellerContext.newPage();
    await useSession(sellerContext, seller);
    await sp.goto('/marketplace');
    const made = await sp.request.post('/api/market/listings', { data: { currency: 'INR', category: 'period', status: 'listed', title: 'Velvet frock coat', offer: 'sell', priceMinor: 450000 } });
    expect(made.status(), await made.text()).toBe(201);
    const listingId = ((await made.json()) as { listing: { id: string } }).listing.id;
    const pub = await sp.request.post(`/api/market/listings/${listingId}/publish`);
    expect(pub.status(), await pub.text()).toBe(200);
    const publicId = ((await pub.json()) as { publicId: string }).publicId;
    await sellerContext.close();

    // The buyer pays for it online.
    const buyerContext = await browser.newContext();
    const bp = await buyerContext.newPage();
    await useSession(buyerContext, buyer);
    await bp.goto(`/marketplace?item=pub.${publicId}`);
    await pageReady(bp);
    await expect(bp.getByTestId('market-buy-note')).toHaveText('Buy now is paid online through Razorpay to CostumeAI, which pays the owner. The owner arranges delivery.');
    await bp.getByTestId('market-buy').click();
    await bp.getByTestId('market-pay-address').pressSequentially('7 Linking Road, Mumbai');
    await bp.getByTestId('market-pay-mode').selectOption('card');
    await bp.getByTestId('market-pay-go').click();
    await expect.poll(async () => withOwner(async (sql) => (await sql<{ status: string }[]>`
      select status from payment_orders where listing_id = ${listingId}::uuid and purpose = 'marketplace'`)[0]?.status ?? 'none'), { timeout: 30_000 }).toBe('paid');
    const [sold] = await withOwner((sql) => sql<{ status: string }[]>`select status from market_listings where id = ${listingId}::uuid`);
    expect(sold).toEqual({ status: 'sold' });
    const [payment] = await withOwner((sql) => sql<{ id: string; bps: number; payee: string }[]>`
      select id, commission_bps as bps, payee_org_id::text as payee from payment_orders where listing_id = ${listingId}::uuid`);
    expect(payment).toMatchObject({ bps: 1000, payee: seller.orgId });
    await buyerContext.close();

    // The administrator sees what the seller is owed and records the payout.
    const adminContext = await browser.newContext();
    const ap = await adminContext.newPage();
    await useSession(adminContext, admin);
    await ap.goto('/admin/payments');
    await expect(ap.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const item = ap.locator(`[data-testid="cms-payout-item"][data-payment="${payment?.id ?? ''}"]`);
    await expect(item.getByTestId('cms-payout-owed')).toContainText('Owed ₹4,050 (₹4,500 less 10%) · paid out ₹0');
    await item.getByTestId('cms-payout-record').click();
    await expect(ap.getByTestId('cms-payout-form')).toBeVisible();
    await expect(ap.locator('[data-fk="amount"]')).toHaveValue('4050');
    await ap.locator('[data-fk="reference"]').pressSequentially('NEFT 0192');
    await ap.getByTestId('cms-form-save').click();
    await expect(item.getByTestId('cms-payout-owed')).toContainText('paid out ₹4,050');
    const [out] = await withOwner((sql) => sql<{ amount: string; method: string; reference: string; by: string }[]>`
      select amount_minor::text as amount, method, reference, recorded_by::text as by from market_payouts where payment_order_id = ${payment?.id ?? ''}::uuid`);
    expect(out).toEqual({ amount: '405000', method: 'bank_transfer', reference: 'NEFT 0192', by: admin.userId });
    await expect(item.getByTestId('cms-payout-record')).toHaveCount(0);
    await adminContext.close();
  });
});
