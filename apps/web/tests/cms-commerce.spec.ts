/**
 * SIR'S CMS, COMMERCE AND GROWTH (docs/cms.md; 0168) — in fresh orgs, each
 * admin act read back where the person reads it, and in the database.
 *
 * Asserted:
 *   - a person orders a live product on /shop, cash on delivery (an online
 *     mode is refused with the sentence); the admin finds it Pending on
 *     Orders and payments, marks it shipped; the person reads Shipped, the
 *     stock moved, and the email went to the outbox;
 *   - a Consult us request becomes a lead on Leads, and moving its stage in
 *     his drawer is stored;
 *   - with "New listings wait for review" on, a published listing is not
 *     public to another studio until it is approved on the Marketplace page.
 *
 * Rows are found by their ids, never by where they are drawn. The review
 * switch is the platform's: it is put back off whatever happens.
 */
import { expect, test } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function makeAdmin(org: Seeded): Promise<void> {
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now(), display_name = 'Commerce Admin' where id = ${org.userId}::uuid`);
}

test.afterEach(async () => {
  await withOwner((sql) => sql`update platform_settings set value = 'false'::jsonb where key = 'market.reviewListings'`);
});

test('a person orders from the CostumeAI shop; the admin sees it Pending and marks it shipped', async ({ page, context }) => {
  test.setTimeout(120_000);
  const buyer = await seedOrg('commerce-buyer');
  // A verified brand with one live product, as an admin would leave them.
  const productId = await withOwner(async (sql) => {
    const [b] = await sql<{ id: string }[]>`insert into cms_brands (name, city, kind, status, created_by)
      values (${`Rangrez ${buyer.orgId.slice(0, 8)}`}, 'Jaipur', 'budding_designer', 'verified', ${buyer.userId}::uuid) returning id`;
    const [p] = await sql<{ id: string }[]>`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${b?.id ?? ''}::uuid, 'Hand-block kurta', 'Ethnic', 149900, 4, 'ready_to_ship', 'live', ${buyer.userId}::uuid) returning id`;
    return p?.id ?? '';
  });
  await useSession(context, buyer);
  await page.goto('/shop?tab=workshops');
  await pageReady(page);
  const card = page.locator(`[data-testid="shop-product"][data-product="${productId}"]`);
  await expect(card.getByTestId('shop-product-price')).toHaveText('₹1,499');
  await card.getByTestId('shop-order-open').click();
  await card.getByTestId('shop-order-mode').selectOption('upi');
  await expect(card.getByTestId('shop-order-closed')).toHaveText('Online payment is not open yet. Choose Cash on delivery.');
  await expect(card.getByTestId('shop-order-place')).toBeDisabled();
  await card.getByTestId('shop-order-mode').selectOption('cod');
  await card.getByTestId('shop-order-qty').fill('2');
  await card.getByTestId('shop-order-address').pressSequentially('12 Hill Road, Bandra, Mumbai');
  await card.getByTestId('shop-order-phone').pressSequentially('+91 98200 11111');
  await card.getByTestId('shop-order-place').click();
  await expect(card.getByTestId('shop-order-said')).toContainText('placed. Pay cash on delivery');

  const [order] = await withOwner((sql) => sql<{ id: string; status: string; amount: string; mode: string }[]>`
    select id, status, amount_minor::text as amount, mode from cms_orders where user_id = ${buyer.userId}::uuid`);
  expect(order).toMatchObject({ status: 'pending', amount: '299800', mode: 'cod' });
  const orderId = order?.id ?? '';
  const mine = page.locator(`[data-testid="shop-my-order"][data-order="${orderId}"]`);
  await expect(mine).toHaveAttribute('data-status', 'Pending');

  await makeAdmin(buyer);
  await page.goto('/admin/orders');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const row = page.locator(`[data-testid="cms-table-or"] tr[data-row="${orderId}"]`);
  await expect(row).toContainText('Pending');
  await row.click();
  await expect(page.getByTestId('order-drawer')).toBeVisible();
  await page.getByTestId('order-shipped').click();
  await expect(row).toContainText('Shipped');
  await expect(page.getByTestId('cms-toast').first()).toContainText('Customer told');

  const after = await withOwner(async (sql) => ({
    order: (await sql<{ status: string }[]>`select status from cms_orders where id = ${orderId}::uuid`)[0]?.status,
    product: (await sql<{ stock: number; sold: number }[]>`select stock, sold from cms_shop_products where id = ${productId}::uuid`)[0],
    mails: (await sql<{ n: string }[]>`select count(*)::text as n from mail_outbox where subject like 'Your order OR-%has shipped'
      and to_email = (select email from users where id = ${buyer.userId}::uuid)`)[0]?.n,
  }));
  expect(after).toEqual({ order: 'shipped', product: { stock: 2, sold: 2 }, mails: '1' });

  await page.goto('/shop?tab=workshops');
  await expect(mine).toHaveAttribute('data-status', 'Shipped');
});

test('a Consult us request becomes a lead, and his drawer moves its stage', async ({ page, context }) => {
  test.setTimeout(120_000);
  const org = await seedOrg('commerce-lead');
  await useSession(context, org);
  // Sir's 10 December Ask us more books a call (consult-us.spec.ts); a request comes from his other pages, here
  // Implement AI services: one dossier added, then "Request implementation (1)".
  await page.goto('/consult/ai');
  await pageReady(page);
  await page.locator('[data-testid="consult-dossier"][data-service="scene_research"] [data-testid="consult-dossier-add"]').click();
  await expect(page.getByTestId('consult-ai-send')).toHaveText('Request implementation (1)');
  await page.getByTestId('consult-ai-name').pressSequentially('Ira Sen');
  await page.getByTestId('consult-ai-send').click();
  const sent = page.getByTestId('consult-ai-sent');
  await expect(sent).toBeVisible();
  const requestId = await sent.getAttribute('data-request') ?? '';
  const [lead] = await withOwner((sql) => sql<{ id: string; source: string; stage: string }[]>`
    select id, source, stage from cms_leads where origin_kind = 'consult_request' and origin_id = ${requestId}::uuid`);
  expect(lead).toMatchObject({ source: 'consult', stage: 'new' });
  const leadId = lead?.id ?? '';

  await makeAdmin(org);
  await page.goto('/admin/leads');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  // The pipeline: the lead's card sits in New.
  await expect(page.locator(`[data-testid="lead-pipeline"] [data-column="New"] [data-lead="${leadId}"]`)).toHaveCount(1);
  await page.getByRole('tab', { name: /Table/ }).click();
  const row = page.locator(`[data-testid="cms-table-ld"] tr[data-row="${leadId}"]`);
  await expect(row).toContainText('Consult us');
  await row.click();
  await page.locator('[data-testid="lead-stages"] [data-stage="Contacted"]').click();
  await expect(page.locator('[data-testid="lead-stages"] [data-stage="Contacted"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(row).toContainText('Contacted');
  const [moved] = await withOwner((sql) => sql<{ stage: string }[]>`select stage from cms_leads where id = ${leadId}::uuid`);
  expect(moved?.stage).toBe('contacted');
});

test('with the review switch on, a published listing waits until the admin approves it', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  const admin = await seedOrg('commerce-admin');
  const seller = await seedOrg('commerce-seller');
  await makeAdmin(admin);
  await useSession(context, admin);
  await page.goto('/admin/market');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const review = page.getByTestId('market-review').getByRole('checkbox');
  await expect(review).not.toBeChecked();
  // His switch draws the box over a 0×0 input, so it is clicked where a person clicks it: on the switch.
  await page.getByTestId('market-review').locator('label').click();
  await expect(review).toBeChecked();
  await expect(page.getByTestId('market-review')).toContainText('On: a newly published listing waits');

  // The seller lists a piece and publishes it to every studio.
  const listingId = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into market_listings (org_id, title, price_minor, currency, category, status, offer, city, created_by)
    values (${seller.orgId}::uuid, 'Colonial officer coat', 250000, 'INR', 'period', 'listed', 'rent', 'Mumbai', ${seller.userId}::uuid) returning id`)[0]?.id ?? '');
  const sellerContext = await browser.newContext();
  const sellerPage = await sellerContext.newPage();
  try {
    await useSession(sellerContext, seller);
    await sellerPage.goto('/marketplace?tab=studio');
    const publishRow = sellerPage.locator(`[data-testid="publish-row"][data-item="${listingId}"]`);
    await publishRow.getByTestId('publish-go').click();
    await expect(publishRow).toHaveAttribute('data-state', 'pending');
  } finally {
    await sellerContext.close();
  }
  const [pub] = await withOwner((sql) => sql<{ id: string; review: string }[]>`select id, review from public_listings where listing_id = ${listingId}::uuid`);
  expect(pub?.review).toBe('pending');
  const publicId = pub?.id ?? '';

  // Another studio does not see it while it waits.
  await page.goto('/marketplace?tab=studio');
  await expect(page.getByTestId('market-shared')).toBeVisible();
  await expect(page.locator(`[data-testid="public-listing"][data-listing="${publicId}"]`)).toHaveCount(0);

  await page.goto('/admin/market');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  const row = page.locator(`[data-testid="cms-table-mk"] tr[data-row="${publicId}"]`);
  await expect(row).toContainText('Pending');
  await expect(row).toContainText('Mumbai');
  await row.locator('[data-action="Approve"]').click();
  await expect(row).toContainText('Live');

  await page.goto('/marketplace?tab=studio');
  await expect(page.locator(`[data-testid="public-listing"][data-listing="${publicId}"]`)).toHaveCount(1);
  await expect(page.locator(`[data-testid="public-listing"][data-listing="${publicId}"] [data-testid="public-listing-offer"]`)).toHaveText('For rent');
});
