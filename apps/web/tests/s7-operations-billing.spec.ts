/**
 * SIR'S 7 DECEMBER BILLING & EXPENSES (/designer/billing, 0176): his app on
 * the studio's books. Every save is read back from the database and every
 * figure checked against rows written here, worked by hand. Documents,
 * expenses and statement lines are found by the id the server answered with,
 * never by position or by their text. Text is typed key by key, more than one
 * character.
 */
import { expect, test, type Page } from '@playwright/test';

import { pageReady, seedOrg, useSession, type Seeded } from './fixtures';
import { withOwner } from './moodboard-helpers';

const app = (page: Page) => page.getByTestId('s7-billing');

async function open(page: Page): Promise<void> {
  await page.goto('/designer/billing');
  await pageReady(page);
  await expect(app(page)).toHaveAttribute('data-view', 'home');
}

/** Fill his editor's one blank item and the customer, then save; the document's id from the server's answer. */
async function makeInvoice(page: Page, opts: { customer: string; item: string; qty: string; rate: string; tax: string; sent: boolean }): Promise<string> {
  await page.getByTestId('s7-bill-home-new-invoice').click();
  const editor = page.getByTestId('s7-bill-editor');
  await expect(editor).toHaveAttribute('data-doc', 'new');
  await editor.locator('[data-p="partyName"]').pressSequentially(opts.customer);
  const items = editor.locator('[data-line]');
  await expect(items).toHaveCount(1);
  await items.locator('[data-it="name"]').pressSequentially(opts.item);
  await items.locator('[data-it="qty"]').fill('');
  await items.locator('[data-it="qty"]').pressSequentially(opts.qty);
  await items.locator('[data-it="rate"]').fill('');
  await items.locator('[data-it="rate"]').pressSequentially(opts.rate);
  await items.locator('[data-it="tax"]').pressSequentially(opts.tax);
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/ledger/documents')),
    page.getByTestId(opts.sent ? 's7-bill-savesent' : 's7-bill-savedraft').click(),
  ]);
  expect(answer.status()).toBe(201);
  return ((await answer.json()) as { document: { id: string } }).document.id;
}

const docRow = (page: Page, id: string) => page.locator(`[data-testid="s7-bill-list-sales"] tr[data-doc="${id}"]`);

test('a fresh studio: his tabs and his ten figures, each a true sum of nothing', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-fresh');
  await useSession(context, org);
  await open(page);
  await expect(page.getByTestId('s7-billing-page')).toContainText('Invoices, expenses, products and bank in one place');
  await expect(app(page).locator('[role="tab"] b')).toHaveText(['Overview', 'Sales', 'Purchases', 'Expenses', 'Products', 'Cash & Bank', 'Reports']);
  await expect(page.getByTestId('s7-bill-kpi-sales')).toContainText('₹0.00');
  await expect(page.getByTestId('s7-bill-kpi-overdue')).toContainText('0');
  await expect(page.getByTestId('s7-bill-kpi-drafts')).toContainText('0');
  await page.getByTestId('s7-bill-tab-sales').click();
  await expect(page.getByTestId('s7-bill-list-sales')).toContainText('Nothing here yet.');
});

test('a tax invoice: the preview works the sums as you type, the server stores the lines, and his Overview counts it', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-invoice');
  await useSession(context, org);
  await open(page);
  await page.getByTestId('s7-bill-home-new-invoice').click();
  const editor = page.getByTestId('s7-bill-editor');
  await editor.locator('[data-p="partyName"]').pressSequentially('Lantern Pictures');
  const item = editor.locator('[data-line]');
  await item.locator('[data-it="name"]').pressSequentially('Costume design, 12 looks');
  await item.locator('[data-it="qty"]').fill('');
  await item.locator('[data-it="qty"]').pressSequentially('12');
  await item.locator('[data-it="rate"]').fill('');
  await item.locator('[data-it="rate"]').pressSequentially('9500');
  await item.locator('[data-it="tax"]').pressSequentially('18');
  // 12 × ₹9,500 = ₹1,14,000; 18% = ₹20,520; rounded total ₹1,34,520.00.
  await expect(page.getByTestId('s7-bill-grand')).toHaveText('₹1,34,520.00');
  await expect(page.getByTestId('s7-bill-preview-grand')).toHaveText('₹1,34,520.00');
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/ledger/documents')),
    page.getByTestId('s7-bill-savesent').click(),
  ]);
  expect(answer.status()).toBe(201);
  const id = ((await answer.json()) as { document: { id: string } }).document.id;
  await expect(docRow(page, id)).toHaveAttribute('data-status', 'sent');
  await expect(docRow(page, id)).toContainText('₹1,34,520.00');
  const [stored] = await withOwner((sql) => sql<{ party_name: string; status: string; lines: number }[]>`
    select party_name, status, (select count(*)::int from bill_document_lines l where l.document_id = d.id) as lines
    from bill_documents d where d.id = ${id}::uuid`);
  expect(stored).toEqual({ party_name: 'Lantern Pictures', status: 'sent', lines: 1 });
  await page.getByTestId('s7-bill-tab-home').click();
  await expect(page.getByTestId('s7-bill-kpi-sales')).toContainText('₹1,34,520.00');
  await expect(page.getByTestId('s7-bill-kpi-receivables')).toContainText('₹1,34,520.00');
  await page.getByTestId('s7-bill-tab-reports').click();
  await expect(page.getByTestId('s7-bill-gst-net')).toHaveText('₹20,520.00');
});

test('his Add Expense: saved as a cash expense, a voucher when asked, and counted in Total Expenses', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-expense');
  await useSession(context, org);
  await open(page);
  await page.getByTestId('s7-bill-home-add-expense').click();
  const form = page.getByTestId('s7-bill-expense-form');
  await page.getByTestId('s7-bill-expense-amount').pressSequentially('1200');
  await expect(page.getByTestId('s7-bill-expense-total')).toHaveText('₹1,200.00');
  await form.locator('[data-mode="Bank Transfer"]').click();
  await page.getByTestId('s7-bill-expense-who').pressSequentially('Taxi to the fitting');
  await form.locator('[data-cat="Travel"]').click();
  await page.getByTestId('s7-bill-expense-voucher').check();
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/ledger/expenses')),
    page.getByTestId('s7-bill-expense-save').click(),
  ]);
  expect(answer.status()).toBe(201);
  const id = ((await answer.json()) as { expense: { id: string } }).expense.id;
  await expect(page.locator(`[data-testid="s7-bill-expenses"] tr[data-expense="${id}"]`)).toContainText('Taxi to the fitting');
  const [row] = await withOwner((sql) => sql<{ vendor_name: string; category: string; paid_by: string; pay_mode: string }[]>`
    select e.vendor_name, e.category, e.paid_by, v.pay_mode from cash_expenses e join cash_vouchers v on v.id = e.voucher_id where e.id = ${id}::uuid`);
  expect(row).toEqual({ vendor_name: 'Taxi to the fitting', category: 'Travel', paid_by: 'Bank Transfer', pay_mode: 'Bank transfer' });
  await page.getByTestId('s7-bill-tab-home').click();
  await expect(page.getByTestId('s7-bill-kpi-expenses')).toContainText('₹1,200.00');
});

test('a bank statement: refused by line and nothing kept, then imported, matched to the invoice it pays', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-bank');
  await useSession(context, org);
  await open(page);
  const id = await makeInvoice(page, { customer: 'Lotus Frame Studios', item: 'Tailoring, period coat', qty: '6', rate: '4500', tax: '18', sent: true });
  const lines = async () => withOwner((sql) => sql<{ id: string }[]>`select id from bank_statement_lines where org_id = ${org.orgId}::uuid`);
  await page.getByTestId('s7-bill-tab-bank').click();
  await page.getByTestId('s7-bill-bank-stmt').click();
  await page.getByTestId('s7-bill-stmt-csv').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv',
    buffer: Buffer.from('date,description,debit,credit\n2026-12-04,NEFT LOTUS FRAME STUDIOS,,31860\n04/12/2026,BAD DATE,,10\n') });
  await expect(page.locator('[data-testid="s7-bill-refused"] tr[data-line="3"]')).toContainText('The date must be YYYY-MM-DD');
  expect(await lines()).toHaveLength(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByTestId('s7-bill-stmt-csv').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv',
    buffer: Buffer.from('date,description,debit,credit\n2026-12-04,NEFT LOTUS FRAME STUDIOS,,31860\n') });
  await expect(page.getByTestId('s7-bill-toast')).toHaveText('1 line imported');
  const [line] = await lines();
  // 6 × ₹4,500 = ₹27,000 + 18% = ₹31,860: the line is suggested for that invoice, and Match records the payment.
  await page.getByTestId('s7-bill-bank-recon').click();
  await page.locator(`[data-match="${line?.id ?? ''}"]`).click();
  await expect(page.getByTestId('s7-bill-toast')).toContainText('Matched to');
  const [paid] = await withOwner((sql) => sql<{ amount: string }[]>`select amount_minor::text as amount from bill_payments where document_id = ${id}::uuid`);
  expect(paid?.amount).toBe('3186000');
  await page.getByTestId('s7-bill-tab-sales').click();
  await expect(docRow(page, id)).toHaveAttribute('data-status', 'paid');
});

test('a product added in Billing is a row of the Inventory sheet: one catalogue', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-product');
  await useSession(context, org);
  await open(page);
  await page.getByTestId('s7-bill-home-add-product').click();
  await page.getByTestId('s7-bill-np-name').pressSequentially('Satin lining (per metre)');
  await page.getByTestId('s7-bill-np-rate').pressSequentially('210');
  await page.getByTestId('s7-bill-np-stock').pressSequentially('84');
  const [answer] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/catalogue/products')),
    page.getByTestId('s7-bill-np-save').click(),
  ]);
  const id = ((await answer.json()) as { product: { id: string } }).product.id;
  await page.getByTestId('s7-bill-tab-products').click();
  await page.getByTestId('s7-bill-products-stock').click();
  await expect(page.getByTestId(`s7-bill-stock-${id}`)).toContainText('84');
  await page.goto('/designer/inventory');
  await pageReady(page);
  await expect(page.locator(`[data-testid="s7-inv-grid"] tr[data-row="${id}"] input[data-c="name"]`)).toHaveValue('Satin lining (per metre)');
});

test('a sales bill recorded before this page is in his Sales list and his totals, named as what it is', async ({ page, context }) => {
  const org: Seeded = await seedOrg('s7-bill-earlier');
  const billId = await withOwner(async (sql) => {
    const [h] = await sql<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${org.orgId}::uuid, 'Moonrise Pictures', ${org.userId}::uuid) returning id`;
    const [b] = await sql<{ id: string }[]>`
      insert into sales_bills (org_id, production_house_id, issued_on, status, currency, created_by)
      values (${org.orgId}::uuid, ${h?.id ?? ''}, current_date, 'sent', 'INR', ${org.userId}::uuid) returning id`;
    await sql`insert into sales_bill_lines (org_id, sales_bill_id, description, quantity, rate_minor, created_by)
      values (${org.orgId}::uuid, ${b?.id ?? ''}, 'Fittings', 2, 500000, ${org.userId}::uuid)`;
    return b?.id ?? '';
  });
  await useSession(context, org);
  await open(page);
  await expect(page.getByTestId('s7-bill-kpi-sales')).toContainText('₹10,000.00');
  await page.getByTestId('s7-bill-tab-sales').click();
  const earlier = page.locator(`[data-testid="s7-bill-list-sales"] tr[data-doc="${billId}"]`);
  await expect(earlier).toHaveAttribute('data-source', 'sales-bill');
  await expect(earlier).toContainText('Sales bill');
});

test('at 390px nothing on the Billing page scrolls sideways, the editor included', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-390');
  await useSession(context, org);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const overflow = async (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow(), 'horizontal overflow on the Overview').toBeLessThanOrEqual(0);
  await page.getByTestId('s7-bill-home-new-invoice').click();
  await expect(page.getByTestId('s7-bill-editor')).toBeVisible();
  expect(await overflow(), 'horizontal overflow in the editor').toBeLessThanOrEqual(0);
  // His Back returns to the document's own list (Sales), not the Overview: Add Expense is reached from the Expenses tab.
  await page.getByTestId('s7-bill-editor').getByRole('button', { name: '← Back' }).click();
  await expect(app(page)).toHaveAttribute('data-view', 'sales');
  expect(await overflow(), 'horizontal overflow on the Sales list').toBeLessThanOrEqual(0);
  await page.getByTestId('s7-bill-tab-expenses').click();
  await expect(app(page)).toHaveAttribute('data-view', 'expenses');
  await page.getByTestId('s7-bill-expenses-add').click();
  await expect(page.getByTestId('s7-bill-expense-form')).toBeVisible();
  expect(await overflow(), 'horizontal overflow on Add Expense').toBeLessThanOrEqual(0);
});

test('Save & e-mail sends the invoice to the party’s e-mail and only then marks it sent; no e-mail, no button', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-email');
  await useSession(context, org);
  await open(page);
  await page.getByTestId('s7-bill-home-new-invoice').click();
  const editor = page.getByTestId('s7-bill-editor');
  await expect(editor).toHaveAttribute('data-doc', 'new');
  await editor.locator('[data-p="partyName"]').pressSequentially('Lantern Pictures');
  // With no e-mail for the party there is nobody to send it to.
  await expect(page.getByTestId('s7-bill-saveemail')).toBeDisabled();
  const to = `accounts-${org.orgId.slice(0, 8)}@lantern.test`;
  await editor.locator('[data-p="partyEmail"]').pressSequentially(to);
  const items = editor.locator('[data-line]');
  await expect(items).toHaveCount(1);
  await items.locator('[data-it="name"]').pressSequentially('Costume design, 4 looks');
  await items.locator('[data-it="qty"]').fill('');
  await items.locator('[data-it="qty"]').pressSequentially('4');
  await items.locator('[data-it="rate"]').fill('');
  await items.locator('[data-it="rate"]').pressSequentially('12500');
  const [mailed] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/ledger\/documents\/[0-9a-f-]+\/email$/.test(r.url())),
    page.getByTestId('s7-bill-saveemail').click(),
  ]);
  expect(mailed.status()).toBe(201);
  const id = ((await mailed.json()) as { document: { id: string } }).document.id;
  await expect(page.getByTestId('s7-bill-toast')).toContainText(`Saved and e-mailed to ${to}`);
  const row = await withOwner(async (sql) => (await sql<{ status: string; mails: number }[]>`
    select d.status, (select count(*)::int from mail_outbox m where m.to_email = ${to}) as mails from bill_documents d where d.id = ${id}::uuid`)[0]);
  expect(row).toEqual({ status: 'sent', mails: 1 });
});

test('a payment by hand: cash against a sent invoice lowers what is owed, never past it, and can be taken back; a draft takes none', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-hand');
  await useSession(context, org);
  await open(page);
  const id = await makeInvoice(page, { customer: 'Lantern Pictures', item: 'Costume design, 2 looks', qty: '2', rate: '10000', tax: '', sent: true });
  await docRow(page, id).click();
  const editor = page.getByTestId('s7-bill-editor');
  await expect(editor).toHaveAttribute('data-doc', id);
  const card = page.getByTestId('s7-bill-payments');
  await expect(card.getByTestId('s7-bill-balance')).toHaveText('₹20,000.00');
  await expect(card.getByTestId('s7-bill-nopay')).toBeVisible();

  await card.getByTestId('s7-bill-payamount').fill('');
  await card.getByTestId('s7-bill-payamount').pressSequentially('8000');
  const [paid] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/api/ledger/documents/${id}/payments`)),
    card.getByTestId('s7-bill-pay').click(),
  ]);
  expect(paid.status()).toBe(201);
  await expect(page.getByTestId('s7-bill-toast')).toContainText('₹8,000.00 recorded on');
  await expect(card.getByTestId('s7-bill-payment')).toHaveCount(1);
  await expect(card.getByTestId('s7-bill-payment')).toContainText('Recorded by hand');
  await expect(card.getByTestId('s7-bill-paid')).toHaveText('₹8,000.00');
  await expect(card.getByTestId('s7-bill-balance')).toHaveText('₹12,000.00');
  const rows = await withOwner(async (sql) => sql<{ amount: string; line: string | null }[]>`
    select amount_minor::text as amount, bank_line_id::text as line from bill_payments where document_id = ${id}::uuid`);
  expect(rows).toEqual([{ amount: '800000', line: null }]);

  // More than is owed cannot be sent at all.
  await card.getByTestId('s7-bill-payamount').fill('');
  await card.getByTestId('s7-bill-payamount').pressSequentially('13000');
  await expect(card.getByTestId('s7-bill-paywhy')).toHaveText('That is more than the ₹12,000.00 still owed.');
  await expect(card.getByTestId('s7-bill-pay')).toBeDisabled();

  const [gone] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'DELETE' && /\/api\/ledger\/payments\/[0-9a-f-]+$/.test(r.url())),
    card.getByTestId('s7-bill-unpay').click(),
  ]);
  expect(gone.status()).toBe(200);
  await expect(card.getByTestId('s7-bill-payment')).toHaveCount(0);
  await expect(card.getByTestId('s7-bill-balance')).toHaveText('₹20,000.00');

  // A draft is not owed yet: the card says so and offers no payment. Back leaves the editor for the Sales list.
  await editor.getByRole('button', { name: '← Back' }).click();
  await page.getByTestId('s7-bill-tab-home').click();
  const draft = await makeInvoice(page, { customer: 'Lantern Pictures', item: 'Fitting, 1 day', qty: '1', rate: '4000', tax: '', sent: false });
  await docRow(page, draft).click();
  await expect(editor).toHaveAttribute('data-doc', draft);
  await expect(card.getByTestId('s7-bill-paywhy')).toHaveText('A draft is not owed yet; save it as sent first.');
  await expect(card.getByTestId('s7-bill-pay')).toHaveCount(0);
});

test('a credit note names the tax invoice it corrects: chosen in the editor, printed on the note, and the invoice cannot be deleted from under it', async ({ page, context }) => {
  const org = await seedOrg('s7-bill-note');
  await useSession(context, org);
  await open(page);
  const invoiceId = await makeInvoice(page, { customer: 'Lantern Pictures', item: 'Costume design, 3 looks', qty: '3', rate: '10000', tax: '', sent: true });
  const invoiceNumber = await withOwner(async (sql) => (await sql<{ number: string }[]>`select number from bill_documents where id = ${invoiceId}::uuid`)[0]?.number ?? '');
  expect(invoiceNumber).not.toBe('');

  await page.getByTestId('s7-bill-tab-home').click();
  await page.getByTestId('s7-bill-home-new-credit').click();
  const editor = page.getByTestId('s7-bill-editor');
  await expect(editor).toHaveAttribute('data-type', 'credit');
  await editor.locator('[data-p="partyName"]').pressSequentially('Lantern Pictures');
  const items = editor.locator('[data-line]');
  await expect(items).toHaveCount(1);
  await items.locator('[data-it="name"]').pressSequentially('One look returned');
  await items.locator('[data-it="rate"]').fill('');
  await items.locator('[data-it="rate"]').pressSequentially('10000');
  // The invoice is chosen by its id, never by its place in the list.
  await page.getByTestId('s7-bill-against').selectOption(invoiceId);
  await expect(page.getByTestId('s7-bill-preview-against')).toContainText(`Against Tax Invoice ${invoiceNumber} of`);

  const [saved, linked] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/ledger/documents')),
    page.waitForResponse((r) => r.request().method() === 'PUT' && /\/api\/ledger\/documents\/[0-9a-f-]+\/against$/.test(r.url())),
    page.getByTestId('s7-bill-savesent').click(),
  ]);
  expect([saved.status(), linked.status()]).toEqual([201, 200]);
  const noteId = ((await saved.json()) as { document: { id: string } }).document.id;
  const corrects = await withOwner(async (sql) => (await sql<{ corrects: string | null }[]>`select corrects_id::text as corrects from bill_documents where id = ${noteId}::uuid`)[0]?.corrects);
  expect(corrects).toBe(invoiceId);

  // Deleting the invoice is refused, in words that name the note.
  await docRow(page, invoiceId).click();
  await expect(editor).toHaveAttribute('data-doc', invoiceId);
  await page.getByTestId('s7-bill-delete').click();
  await expect(page.getByTestId('s7-bill-toast')).toContainText('corrects this document. Delete that note, or point it at another document, first.');
  const still = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from bill_documents where id = ${invoiceId}::uuid`)[0]?.n);
  expect(still).toBe(1);
});
