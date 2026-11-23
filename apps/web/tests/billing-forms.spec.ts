/**
 * BILLING'S CREATE FORMS (preview36 completion, `billDoc` 17171–17235): a cash
 * expense with its receipt, a voucher for a payment with no bill, purchase
 * orders issued to a freelancer and to a category the studio names, and a
 * sales bill sent by email.
 *
 * Each test seeds its own org. Rows are addressed by id (the database's, read
 * back after the screen saved); text fields are typed with more than one
 * character; the first touch of async content is an auto-retrying expect.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, pageReady, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

async function character(org: Seeded): Promise<string> {
  return withSql(async (sql) => (await sql<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${org.orgId}, ${org.projectId}, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '');
}

// A 1x1 PNG, generated here rather than committed.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

test('a cash expense: logged with every field, its receipt and its tags, listed by its reference, and deleted', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bf-expense');
  const characterId = await character(org);
  await page.goto('/designer/billing/expenses');
  await pageReady(page);
  await expect(page.getByTestId('cash-expenses-empty')).toBeVisible();
  await page.getByTestId('cash-expenses-new').click();
  await page.getByTestId('cash-expense-place').fill('Crawford Market, Mumbai');
  await page.getByTestId('cash-expense-vendor').fill('Crawford Market stall 14');
  await page.getByTestId('cash-expense-purpose').fill('Trims for the gown');
  await page.getByTestId('cash-expense-category').selectOption('Trims');
  await page.getByTestId('cash-expense-quantity').fill('2.5');
  await page.getByTestId('cash-expense-amount').fill('3400.50');
  await page.getByTestId('cash-expense-paid-by').selectOption('UPI');
  await page.getByTestId('cash-expense-description').fill('Gold braid, 12 m');
  await page.getByTestId('cash-expense-receipt').setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByTestId('cash-expense-form')).toContainText('Receipt: receipt.png');
  await page.getByTestId('cash-expense-project').selectOption(org.projectId);
  await expect(page.getByTestId('cash-expense-character')).toBeEnabled();
  await page.getByTestId('cash-expense-character').selectOption(characterId);
  await page.getByTestId('cash-expense-save').click();

  await expect(page.getByTestId('cash-expense')).toHaveCount(1);
  const saved = await withSql(async (sql) => (await sql<{ id: string; paid_by: string; amount_minor: string; quantity: string; receipt_file_id: string | null; character_id: string | null; place: string }[]>`
    select id, paid_by, amount_minor::text, quantity::text, receipt_file_id, character_id, place from cash_expenses where org_id = ${org.orgId}::uuid`));
  expect(saved).toHaveLength(1);
  const row = saved[0];
  expect(row).toMatchObject({ paid_by: 'UPI', amount_minor: '340050', quantity: '2.500', character_id: characterId, place: 'Crawford Market, Mumbai' });
  expect(row?.receipt_file_id).not.toBeNull();
  const id = row?.id ?? '';
  const listed = page.locator(`[data-testid="cash-expense"][data-expense="${id}"]`);
  await expect(listed).toContainText(/EX-[0-9A-F]{8}/);
  await expect(listed).toContainText('Crawford Market stall 14');
  await expect(listed).toContainText('Vesna');
  await expect(page.getByTestId(`cash-expense-amount-${id}`)).toContainText('₹3,400.50');
  await expect(page.getByTestId(`cash-expense-receipt-${id}`)).toBeVisible();

  await page.getByTestId(`cash-expense-delete-${id}`).click();
  await page.getByTestId(`cash-expense-delete-${id}-confirm`).click();
  await expect(page.getByTestId('cash-expense')).toHaveCount(0);
  await expect(page.getByTestId('cash-expenses-empty')).toBeVisible();
});

test('a voucher for a payment with no bill: written with how it was paid, and printed with every line', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bf-voucher');
  await page.goto('/designer/billing/vouchers');
  await pageReady(page);
  await page.getByTestId('no-bill-new').click();
  await page.getByTestId('no-bill-paid-to').fill('Auto-rickshaw, fabric run');
  await page.getByTestId('no-bill-amount').fill('65');
  await page.getByTestId('no-bill-mode').selectOption('Bank transfer');
  await page.getByTestId('no-bill-purpose').fill('Auto fare; no bill is given');
  await page.getByTestId('no-bill-approved-by').fill('Lead Designer');
  await page.getByTestId('no-bill-project').selectOption(org.projectId);
  await page.getByTestId('no-bill-save').click();
  await expect(page.getByTestId('no-bill-voucher')).toHaveCount(1);
  const id = await withSql(async (sql) => (await sql<{ id: string }[]>`
    select id from cash_vouchers where org_id = ${org.orgId}::uuid and pay_mode = 'Bank transfer' and amount_minor = 6500`)[0]?.id ?? '');
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.locator(`[data-testid="no-bill-voucher"][data-voucher="${id}"]`)).toContainText('Bank transfer');

  await page.getByTestId(`no-bill-print-${id}`).click();
  const sheet = page.getByTestId('no-bill-print');
  await expect(sheet).toHaveAttribute('data-voucher', id);
  await expect(page.getByTestId('no-bill-print-ref')).toHaveText(/^VC-[0-9A-F]{8}$/);
  await expect(page.getByTestId('no-bill-print-paid-to')).toHaveText('Auto-rickshaw, fabric run');
  await expect(page.getByTestId('no-bill-print-mode')).toHaveText('Bank transfer');
  await expect(page.getByTestId('no-bill-print-purpose')).toHaveText('Auto fare; no bill is given');
  await expect(page.getByTestId('no-bill-print-approved')).toHaveText('Lead Designer');
  await expect(page.getByTestId('no-bill-print-amount')).toHaveText('₹65');
  await expect(sheet).toContainText('Receiver’s signature');
  await expect(sheet).toContainText('Authorised signature');
});

test('purchase orders issued to a freelancer and to a category the studio names: listed and printed with who they are for', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bf-orders');
  await page.goto('/designer/billing/orders');
  await pageReady(page);
  await expect(page.getByTestId('purchase-orders-empty')).toBeVisible();

  // To a freelancer, by name, with two lines.
  await page.getByTestId('po-new').click();
  await page.getByTestId('po-issued-to').selectOption('freelancer');
  await page.getByTestId('po-party').fill('R. Iyer');
  await page.getByTestId('po-line-description').fill('Hand embroidery, bodice');
  await page.getByTestId('po-line-quantity').fill('2');
  await page.getByTestId('po-line-rate').fill('4500');
  // The new line is found by its own key — the one that was not there before "+ Add line" — never by position.
  await expect(page.getByTestId('po-line')).toHaveCount(1);
  const keysOf = async (): Promise<string[]> => page.getByTestId('po-line').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-line') ?? ''));
  const before = await keysOf();
  await page.getByTestId('po-add-line').click();
  await expect(page.getByTestId('po-line')).toHaveCount(2);
  const added = (await keysOf()).find((k) => !before.includes(k));
  expect(added, 'the added line has a key of its own').toBeTruthy();
  const second = page.locator(`[data-testid="po-line"][data-line="${added ?? ''}"]`);
  await second.getByTestId('po-line-description').fill('Zari border');
  await second.getByTestId('po-line-quantity').fill('3');
  await second.getByTestId('po-line-rate').fill('1200');
  await expect(page.getByTestId('po-draft-total')).toHaveText('Total ₹12,600');
  await page.getByTestId('po-terms').fill('Half on order, half on delivery');
  await page.getByTestId('po-project').selectOption(org.projectId);
  await page.getByTestId('po-save').click();
  await expect(page.getByTestId('purchase-order')).toHaveCount(1);
  const freelancer = await withSql(async (sql) => (await sql<{ id: string }[]>`
    select id from purchase_orders where org_id = ${org.orgId}::uuid and party_name = 'R. Iyer' and issued_to = 'freelancer' and vendor_id is null`)[0]?.id ?? '');
  expect(freelancer).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId(`purchase-order-party-${freelancer}`)).toContainText('R. Iyer');
  await expect(page.getByTestId(`purchase-order-party-${freelancer}`)).toContainText('Freelancer');
  await expect(page.locator(`[data-testid="purchase-order"][data-order="${freelancer}"]`)).toContainText('₹12,600');

  // To a category the studio adds.
  await page.getByTestId('po-new').click();
  await page.getByTestId('po-add-category').click();
  await page.getByTestId('po-category-name').fill('Jewellers');
  await page.getByTestId('po-category-add').click();
  await expect(page.getByTestId('po-issued-to')).toHaveValue('category:Jewellers');
  await page.getByTestId('po-party').fill('Zaveri Bazaar, shop 3');
  await page.getByTestId('po-line-description').fill('Temple necklace, hired');
  await page.getByTestId('po-line-rate').fill('8000');
  await page.getByTestId('po-project').selectOption(org.projectId);
  await page.getByTestId('po-save').click();
  await expect(page.getByTestId('purchase-order')).toHaveCount(2);
  const jeweller = await withSql(async (sql) => (await sql<{ id: string }[]>`
    select id from purchase_orders where org_id = ${org.orgId}::uuid and issued_category = 'Jewellers'`)[0]?.id ?? '');
  await expect(page.getByTestId(`purchase-order-party-${jeweller}`)).toContainText('Jewellers');

  // The category is offered again after a reload: it is read from the orders, not kept in this browser.
  await page.reload();
  await pageReady(page);
  await expect(page.getByTestId('purchase-order')).toHaveCount(2);
  await page.getByTestId('po-new').click();
  await expect(page.locator('[data-testid="po-issued-to"] option[value="category:Jewellers"]')).toHaveCount(1);

  // The printed order says who it is for.
  await page.goto(`/designer/billing/orders/${freelancer}/print`);
  await expect(page.getByTestId('po-print-to')).toHaveText('R. Iyer (Freelancer)');
  await expect(page.getByTestId('po-print-total')).toHaveText('₹12,600');
});

test('a sales bill sent by email: the bill goes as the mail, the draft is issued, and the row says where the mail is', async ({ page, context }) => {
  const org = await signedIn(page, context, 'bf-send');
  const billId = await withSql(async (sql) => {
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
    const [b] = await sql<{ id: string }[]>`
      insert into sales_bills (org_id, production_house_id, issued_on, currency, created_by) values (${org.orgId}, ${h?.id ?? ''}, current_date, 'INR', ${org.userId}::uuid) returning id`;
    await sql`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
      values (${org.orgId}, ${b?.id ?? ''}, 'Costume design, 10 days', 10, 150000, ${org.userId}::uuid)`;
    return b?.id ?? '';
  });
  await page.goto('/designer/billing/sales');
  await pageReady(page);
  await expect(page.getByTestId(`sales-bill-status-${billId}`)).toHaveText('Draft');
  await page.getByTestId(`sales-bill-email-open-${billId}`).click();
  await page.getByTestId(`sales-bill-email-${billId}`).fill('accounts@lantern.e2e');
  await page.getByTestId(`sales-bill-email-send-${billId}`).click();
  await expect(page.getByTestId(`sales-bill-last-send-${billId}`)).toContainText('Emailed to accounts@lantern.e2e');
  await expect(page.getByTestId(`sales-bill-last-send-${billId}`).getByTestId('mail-state')).toBeVisible();
  await expect(page.getByTestId(`sales-bill-status-${billId}`)).toHaveText('Sent');
  const mails = await withSql(async (sql) => sql<{ subject: string; text_body: string }[]>`
    select m.subject, m.text_body from sales_bill_sends s join mail_outbox m on m.id = s.mail_id where s.sales_bill_id = ${billId}::uuid`);
  expect(mails).toHaveLength(1);
  expect(mails[0]?.subject).toMatch(/^Bill INV-[0-9A-F]{8} from /);
  expect(mails[0]?.text_body).toContain('Total: ₹15,000');
});

test('at 320px nothing on the Billing tabs scrolls sideways, with each form open', async ({ page, context }) => {
  await signedIn(page, context, 'bf-320');
  await page.setViewportSize({ width: 320, height: 800 });
  for (const [route, open, form] of [
    ['/designer/billing/expenses', 'cash-expenses-new', 'cash-expense-form'],
    ['/designer/billing/vouchers', 'no-bill-new', 'no-bill-form'],
    ['/designer/billing/orders', 'po-new', 'po-form'],
  ] as const) {
    await page.goto(route);
    await pageReady(page);
    await page.getByTestId(open).click();
    await expect(page.getByTestId(form)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route} at 320px`).toBeLessThanOrEqual(0);
  }
});
