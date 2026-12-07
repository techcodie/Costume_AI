/**
 * DESIGNER HOME, PART 2 (prototype parity, Prompt 6): Billing's five tabs and
 * its two A4 prints, Vendors with the previewed CSV import, Courier Partners,
 * Inventory and Patterns.
 *
 * Each test seeds its own org; rows are addressed by id; text fields are typed
 * with more than one character. Figures are asserted against rows written here.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { clickSideItem, OWNER_URL, type Seeded, seedOrg, useSession } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function signedIn(page: Page, context: BrowserContext, label: string): Promise<Seeded> {
  const org = await seedOrg(label);
  await useSession(context, org);
  return org;
}

/** A script, a vendor and two invoices: one overdue (no vendor), one pending (linked to the vendor). */
async function seedBills(org: Seeded): Promise<{ scriptId: string; vendorId: string; overdueId: string; pendingId: string }> {
  return withSql(async (sql) => {
    const [s] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}, ${org.projectId}, ${org.orgId.replace(/-/g, '').padEnd(64, '0')}, 'fountain', 'test') returning id`;
    const [v] = await sql<{ id: string }[]>`
      insert into vendors (org_id, name, kind, created_by) values (${org.orgId}, 'Needle Row', 'tailor', ${org.userId}::uuid) returning id`;
    const bill = async (key: string, amount: number, due: string, vendor: string | null) => {
      const [r] = await sql<{ id: string }[]>`
        insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, payee, incurred_on, due_on, vendor_id, created_by)
        values (${org.orgId}, ${s?.id ?? ''}, ${key}, ${amount}, 'INR', 'Workshop', current_date, ${due}::date, ${vendor}, ${org.userId}::uuid)
        returning id`;
      return r?.id ?? '';
    };
    return {
      scriptId: s?.id ?? '', vendorId: v?.id ?? '',
      overdueId: await bill('c:VESNA:p:a1', 20_000, '2000-01-01', null),
      pendingId: await bill('c:VESNA:p:a2', 100_000, '2999-01-01', v?.id ?? null),
    };
  });
}

/*
 * preview25 moved Operations from Designer Home's rail into the sidebar
 * (layer 23, markup 6161), and Vendors into the Menu bar's People (Prompt 2b
 * with Update 3's amendment d). preview36 moved Vendors again, into the
 * sidebar's Resources group, and Reports into Operations. Sidebar items are
 * `nav-<key>`, which reachability.spec counts.
 */
test('the Operations entries and Vendors are reachable from the sidebar', async ({ page, context }) => {
  await signedIn(page, context, 'dop-rail');
  await page.goto('/designer');
  for (const [key, href] of [['billing', '/designer/billing'], ['couriers', '/designer/couriers'],
    ['inventory', '/designer/inventory'], ['patterns', '/designer/patterns'], ['report-library', '/reports'],
    ['dh-vendors', '/designer/vendors']]) {
    await expect(page.getByTestId(`nav-${key}`)).toHaveAttribute('href', href ?? '');
  }
  await clickSideItem(page, 'billing');
  await expect(page.getByTestId('nav-billing')).toHaveAttribute('aria-current', 'page');
  // Sir's 7 December Billing & Expenses app is the page now; its Overview tab is the one open.
  await expect(page.locator('[data-testid="s7-billing"] [data-go="home"]')).toHaveAttribute('aria-selected', 'true');
});

test.describe('billing', () => {
  test('a fresh org: the summary, the lists and expenses say nothing is recorded — no zeros', async ({ page, context }) => {
    await signedIn(page, context, 'dop-fresh');
    await page.goto('/designer/billing/purchase');
    // preview36's tiles head every tab; a money tile with nothing recorded says so.
    await expect(page.getByTestId('billing-tile-money-out')).toContainText('None yet');
    await expect(page.getByTestId('purchase-bills-empty')).toBeVisible();
    await page.getByTestId('billing-tab-expenses').click();
    // The year's billed, expenses and net moved to the Expenses tab when preview36's tiles took their place.
    await expect(page.getByTestId('billing-summary-empty')).toBeVisible();
    await expect(page.getByTestId('expenses-invoices-empty')).toBeVisible();
    await expect(page.getByTestId('expenses-cashflow-empty')).toBeVisible();
  });

  test('purchase bills: overdue and pending from the dates; Mark paid moves one, by id; the voucher link names the script', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dop-purchase');
    const { scriptId, overdueId, pendingId } = await seedBills(org);
    await page.goto('/designer/billing/purchase');
    await expect(page.getByTestId('purchase-bill')).toHaveCount(2);
    await expect(page.locator(`[data-testid="purchase-bill"][data-bill="${overdueId}"]`)).toHaveAttribute('data-status', 'overdue');
    await expect(page.locator(`[data-testid="purchase-bill"][data-bill="${pendingId}"]`)).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('purchase-bills-filter-overdue')).toContainText('1');
    // 20,000 + 100,000 minor = ₹1,200 paid out: preview36's Money out tile.
    await expect(page.getByTestId('billing-tile-money-out')).toContainText('₹1,200');

    await page.getByTestId(`purchase-bill-pay-${pendingId}`).click();
    await expect(page.locator(`[data-testid="purchase-bill"][data-bill="${pendingId}"]`)).toHaveAttribute('data-status', 'paid');
    await expect(page.getByTestId(`purchase-bill-pay-${pendingId}`)).toHaveCount(0);
    await expect(page.locator(`[data-testid="purchase-bill"][data-bill="${overdueId}"]`)).toHaveAttribute('data-status', 'overdue');
    await page.reload();
    await expect(page.locator(`[data-testid="purchase-bill"][data-bill="${pendingId}"]`)).toHaveAttribute('data-status', 'paid');

    await page.getByTestId('billing-tab-vouchers').click();
    await expect(page.getByTestId(`voucher-open-${pendingId}`)).toHaveAttribute('href', `/budget/voucher/${pendingId}?script=${scriptId}`);

    await page.getByTestId('billing-tab-expenses').click();
    // The year's expenses, beside the quarter's (moved here from the head).
    await expect(page.getByTestId('billing-expenses-INR')).toContainText('₹1,200');
    await expect(page.locator('[data-testid="expenses-invoices"] [data-category="tailor"]')).toContainText('₹1,000');
    await expect(page.locator('[data-testid="expenses-invoices"] [data-category="unassigned"]')).toContainText('₹200');
  });

  test('a sales bill: drafted with a line, sent, printed on A4 with its reference, total and the amount in words', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dop-sales');
    await withSql((sql) => sql`insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid)`);
    await page.goto('/designer/billing/sales');
    await expect(page.getByTestId('sales-bills-empty')).toBeVisible();
    await page.getByTestId('sales-bills-new').click();
    await expect(page.getByTestId('sales-bills-client').locator('option', { hasText: 'Lantern Pictures' })).toHaveCount(1);
    await page.getByTestId('sales-bills-client').selectOption({ label: 'Lantern Pictures' });
    await page.getByTestId('sales-bills-line').fill('Costume design, ten days');
    await page.getByTestId('sales-bills-qty').fill('10');
    await page.getByTestId('sales-bills-rate').fill('1500');
    await page.getByTestId('sales-bills-save').click();
    const row = page.getByTestId('sales-bill');
    await expect(row).toHaveCount(1);
    const id = await row.getAttribute('data-bill');
    // 10 × ₹1,500 = ₹15,000
    await expect(page.getByTestId(`sales-bill-total-${id}`)).toHaveText('₹15,000');

    await page.goto(`/designer/billing/sales/${id}/print`);
    await expect(page.getByTestId('sales-bill-print-stamp')).toContainText('DRAFT');
    await page.goto('/designer/billing/sales');
    await page.getByTestId(`sales-bill-send-${id}`).click();
    await expect(page.getByTestId(`sales-bill-status-${id}`)).toHaveText('Sent');
    await expect(page.getByTestId(`sales-bill-delete-${id}`)).toHaveCount(0);

    await page.getByTestId(`sales-bill-print-${id}`).click();
    const sheet = page.getByTestId('sales-bill-print');
    await expect(sheet).toContainText(/Invoice INV-[0-9A-F]{8}/);
    await expect(sheet).toContainText('Lantern Pictures');
    await expect(page.getByTestId('sales-bill-print-total')).toHaveText('₹15,000');
    await expect(page.getByTestId('sales-bill-print-words')).toContainText('Fifteen Thousand');
    await expect(page.getByTestId('sales-bill-print-stamp')).toHaveCount(0);
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
  });

  test('purchase orders across productions, and one printed by id', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dop-orders');
    const poId = await withSql(async (sql) => {
      const [v] = await sql<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${org.orgId}, 'Gold Thread Co', ${org.userId}::uuid) returning id`;
      const [po] = await sql<{ id: string }[]>`
        insert into purchase_orders (org_id, project_id, vendor_id, title, status, ordered_on, currency, created_by)
        values (${org.orgId}, ${org.projectId}, ${v?.id ?? ''}, 'Six waistcoats', 'sent', current_date, 'INR', ${org.userId}::uuid) returning id`;
      await sql`insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, created_by)
        values (${org.orgId}, ${po?.id ?? ''}, 'Waistcoat', 6, 'pc', 250000, ${org.userId}::uuid)`;
      return po?.id ?? '';
    });
    await page.goto('/designer/billing/orders');
    const row = page.locator(`[data-testid="purchase-order"][data-order="${poId}"]`);
    await expect(row).toContainText('Six waistcoats');
    await expect(row).toContainText('dop-orders Feature');
    await page.getByTestId(`purchase-order-print-${poId}`).click();
    // 6 × ₹2,500 = ₹15,000
    await expect(page.getByTestId('po-print-total')).toHaveText('₹15,000');
    await expect(page.getByTestId('po-print')).toContainText('Gold Thread Co');
    await expect(page.getByTestId('po-print-stamp')).toHaveCount(0);
  });
});

test.describe('vendors', () => {
  test('cards by category with what each was paid; View and + Create PO go to the profile', async ({ page, context }) => {
    const org = await signedIn(page, context, 'dop-vendors');
    const { vendorId } = await seedBills(org);
    await page.goto('/designer/vendors');
    const card = page.locator(`[data-testid="designer-vendor"][data-vendor="${vendorId}"]`);
    await expect(card).toBeVisible();
    await expect(page.getByTestId(`designer-vendor-spend-${vendorId}`)).toContainText('₹1,000 over 1 invoice');
    await expect(page.getByTestId(`designer-vendor-view-${vendorId}`)).toHaveAttribute('href', `/vendors/${vendorId}`);
    await expect(page.getByTestId(`designer-vendor-po-${vendorId}`)).toHaveAttribute('href', `/vendors/${vendorId}?order=new#orders`);
    await page.getByTestId('designer-vendors-cat-dyer').click();
    await expect(page.getByTestId('designer-vendor')).toHaveCount(0);
  });

  test('CSV import: a preview names the bad row and blocks it; a clean file imports every row', async ({ page, context }) => {
    await signedIn(page, context, 'dop-import');
    await page.goto('/designer/vendors');
    await expect(page.getByTestId('designer-vendors-empty')).toBeVisible();
    await page.getByTestId('designer-vendors-import').setInputFiles({
      name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('name,kind,city\nGold Thread Co,embroidery,Jaipur\nNobody,wizard,\n'),
    });
    await expect(page.getByTestId('designer-vendors-preview-row')).toHaveCount(2);
    await expect(page.locator('[data-testid="designer-vendors-preview-row"][data-ok="false"]')).toContainText('Row 2');
    await expect(page.getByTestId('designer-vendors-commit')).toBeDisabled();

    await page.getByTestId('designer-vendors-import').setInputFiles({
      name: 'good.csv', mimeType: 'text/csv', buffer: Buffer.from('name,kind,city\n"Gold Thread, Co",embroidery,Jaipur\nIndigo Vats,dyer,Surat\n'),
    });
    await expect(page.locator('[data-testid="designer-vendors-preview-row"][data-ok="true"]')).toHaveCount(2);
    await page.getByTestId('designer-vendors-commit').click();
    await expect(page.getByText('Imported 2 vendors')).toBeVisible();
    await expect(page.getByTestId('designer-vendor')).toHaveCount(2);
    await expect(page.getByTestId('designer-vendor').filter({ hasText: 'Gold Thread, Co' })).toHaveCount(1);
  });
});

test('couriers: Shiprocket is not connected, and shipments from every production are listed', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dop-couriers');
  const id = await withSql(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${org.orgId}, 'Second Feature') returning id`;
    const [s] = await sql<{ id: string }[]>`insert into shipments (org_id, project_id, title, from_label, to_label, created_by)
      values (${org.orgId}, ${p?.id ?? ''}, 'Capes to set', 'Workshop', 'Stage 4', ${org.userId}::uuid) returning id`;
    return s?.id ?? '';
  });
  await page.goto('/designer/couriers');
  await expect(page.getByTestId('shipping-shiprocket')).toContainText('Not connected');
  await expect(page.locator(`[data-testid="shipment-across"][data-shipment="${id}"]`)).toContainText('Second Feature');
});

test('inventory and patterns render the org-wide boards', async ({ page, context }) => {
  await signedIn(page, context, 'dop-boards');
  await page.goto('/designer/inventory/master');
  await expect(page.getByTestId('inventory')).toBeVisible();
  await page.goto('/designer/patterns');
  await expect(page.getByTestId('patterns')).toBeVisible();
});

test('at 390px nothing scrolls sideways on the Operations screens', async ({ page, context }) => {
  const org = await signedIn(page, context, 'dop-390');
  await seedBills(org);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['/designer/billing/purchase', '/designer/billing/sales', '/designer/billing/orders', '/designer/billing/vouchers',
    '/designer/billing/expenses', '/designer/vendors', '/designer/couriers', '/designer/inventory/master', '/designer/patterns']) {
    await page.goto(route);
    await expect(page.getByTestId('designer-home')).toBeVisible();
    await expect(page.getByTestId('billing-tiles').or(page.getByTestId('designer-vendors')).or(page.getByTestId('shipments-across'))
      .or(page.getByTestId('inventory')).or(page.getByTestId('patterns')).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
