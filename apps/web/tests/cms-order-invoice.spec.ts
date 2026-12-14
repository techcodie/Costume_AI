/**
 * SIR'S 14 DECEMBER ORDER PAGE AND TAX INVOICE (0207): an order opens on a
 * page of its own from Orders and payments, a paid one gets its invoice at the
 * rate the admin types, and the invoice prints the company's GST details and
 * the tax split the database worked out.
 *
 *   - before an invoice, the page says the tax is worked out on the invoice
 *     and claims no figure for it;
 *   - Generate invoice at 12% to Maharashtra (the company's own state) splits
 *     CGST and SGST; the row is written once and Orders and payments shows its
 *     number in the order's row;
 *   - the invoice page prints the supplier, the billed-to party, each line's
 *     taxable value and the totals, and the sidebar lights Orders and payments.
 *
 * The arithmetic and the refusals are the API's (apps/api/test/cms-invoices.test.ts).
 * The company's details are platform settings, shared by every spec in this
 * database, so they are put back as they were afterwards.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const COMPANY: Record<string, string> = {
  'company.legalName': 'Lantern Costume Works Pvt Ltd',
  'company.gstin': '27AABCL1234F1Z5',
  'company.state': '27',
  'company.address': '4 Linking Road, Mumbai 400050',
};
let before: { key: string; value: unknown }[] = [];

test.beforeAll(async () => {
  await withOwner(async (sql) => {
    before = await sql<{ key: string; value: unknown }[]>`select key, value from platform_settings where key = any(${Object.keys(COMPANY)})`;
    for (const [key, value] of Object.entries(COMPANY)) await sql`update platform_settings set value = ${sql.json(value)} where key = ${key}`;
  });
});
test.afterAll(async () => {
  await withOwner(async (sql) => {
    for (const { key, value } of before) await sql`update platform_settings set value = ${value === null ? null : sql.json(value as string)} where key = ${key}`;
  });
});

/* Starts with a letter no uuid has, so a search for it matches these rows and nobody's id. */
const tag = (): string => `q${Math.random().toString(36).slice(2, 7)}`;

test('a paid order gets its tax invoice on its own page, and the invoice prints the split', async ({ page, context }) => {
  test.setTimeout(120_000);
  const t = tag();
  const admin = await seedOrg(`inv-admin-${t}`);
  await withOwner((sql) => sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${admin.userId}::uuid`);
  const buyer = await seedOrg(`inv-buyer-${t}`);
  const customer = `Vesna Buyer ${t}`;
  // Orders and payments and the invoice name the buyer by their account, as app.cms_orders() does.
  await withOwner((sql) => sql`update users set display_name = ${customer} where id = ${buyer.userId}::uuid`);
  const orderId = await withOwner(async (sql) => (await sql<{ id: string }[]>`
    insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, status, deliver_to, paid_at)
    values (${buyer.orgId}, ${buyer.userId}::uuid, ${customer}, 'shop',
      ${sql.json([{ name: 'Hand-block kurta', qty: 2, priceMinor: 112000 }, { name: 'Zari dupatta', qty: 1, priceMinor: 33333 }])}, 257333,
      'upi', 'paid', '12 Hill Road, Bandra, Mumbai', now()) returning id`)[0]?.id ?? '');
  expect(orderId).not.toBe('');

  await useSession(context, admin);
  await page.goto('/admin/orders');
  await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
  await page.getByTestId('cms-search-or').pressSequentially(customer);
  const row = page.locator(`[data-row="${orderId}"]`);
  await expect(row).toContainText('None');
  await row.locator('[data-action="View order"]').click();

  await expect(page).toHaveURL(new RegExp(`/admin/orderview\\?id=${orderId}$`));
  const view = page.locator(`[data-testid="order-page"][data-order="${orderId}"]`);
  await expect(view).toBeVisible();
  await expect(page.getByTestId('cms-title')).toHaveText('Order');
  // Orders and payments is in Overview and in Commerce, as in sir's 14 December file: both are lit.
  await expect(page.locator('[data-nav="orders"]')).toHaveClass([/cms-on/, /cms-on/]);
  // No figure for the tax until there is an invoice: the rate is the admin's to say.
  await expect(view.getByTestId('order-totals')).toContainText('The tax is worked out on the invoice');
  await expect(view.getByTestId('order-totals')).toContainText('₹2,573.33');

  await view.getByTestId('order-make-invoice').click();
  const form = page.getByTestId('order-invoice-form');
  await expect(form.locator('#cms-f-place')).toHaveValue('Maharashtra (27)');
  await form.locator('#cms-f-gst').fill('');
  await form.locator('#cms-f-gst').pressSequentially('12');
  await form.getByTestId('cms-form-save').click();
  await expect(form).toBeHidden();

  const link = view.getByTestId('order-view-invoice');
  await expect(link).toContainText(/View invoice CAI\/\d{4}-\d{2}\/\d{4}/);
  await expect(view.getByTestId('order-totals')).toContainText('CGST + SGST');
  await expect(view.getByTestId('order-totals')).toContainText('₹275.71');
  const [inv] = await withOwner((sql) => sql<{ number: string; gst: number; place: string; taxable: string; cgst: string; sgst: string; igst: string; total: string }[]>`
    select number, gst_percent as gst, place_of_supply as place, taxable_minor::text as taxable, cgst_minor::text as cgst,
           sgst_minor::text as sgst, igst_minor::text as igst, total_minor::text as total
      from cms_order_invoices where order_id = ${orderId}::uuid`);
  expect(inv).toMatchObject({ gst: 12, place: '27', taxable: '229762', cgst: '13785', sgst: '13786', igst: '0', total: '257333' });
  const number = inv?.number ?? '';

  await link.click();
  await expect(page).toHaveURL(new RegExp(`/admin/invoice\\?id=${orderId}$`));
  await expect(page.getByTestId('invoice-number')).toHaveText(number);
  const doc = page.getByTestId('invoice-doc');
  await expect(doc).toContainText('TAX INVOICE');
  await expect(doc).toContainText(`Invoice no. ${number}`);
  await expect(doc).toContainText('Lantern Costume Works Pvt Ltd');
  await expect(doc).toContainText('GSTIN: 27AABCL1234F1Z5');
  await expect(doc).toContainText(customer);
  await expect(doc).toContainText('Place of supply: Maharashtra (27)');
  await expect(doc).toContainText('CGST 6%₹137.85');
  await expect(doc).toContainText('SGST 6%₹137.86');
  await expect(doc).toContainText('Total₹2,573.33');
  await expect(doc.locator('tbody tr', { hasText: 'Hand-block kurta' })).toContainText('₹2,000.00');
  await expect(doc.getByTestId('invoice-stamp')).toHaveText('PAID');
  await expect(page.locator('[data-nav="orders"]')).toHaveClass([/cms-on/, /cms-on/]);

  // His print rule: on paper only the invoice shows. (That the rule does not blank OTHER pages' print is held by
  // the costume sheet's and the production sheet's own print tests.)
  await page.emulateMedia({ media: 'print' });
  await expect(doc).toBeVisible();
  await expect(page.locator('[data-nav="orders"]')).toHaveCount(2);
  await expect(page.locator('[data-nav="orders"]:visible')).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });

  await page.goto('/admin/orders');
  await page.getByTestId('cms-search-or').pressSequentially(customer);
  await expect(page.locator(`[data-row="${orderId}"]`)).toContainText(number);
});
