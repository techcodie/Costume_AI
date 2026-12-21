/**
 * THE DESIGNER'S OPERATIONS, AS PREVIEW36 DRAWS THEM (24 November 2026).
 *
 * Billing (preview36 renderBilling, design 17223–17227): the section head
 * with the tab's one action, preview36's four tiles — Money out, Sales, Open
 * POs, Statements — from saved rows, and the six tabs each counting what it
 * lists. The figures are asserted against rows written here, never against
 * preview36's sample ones.
 *
 * Each test seeds its own org (a fresh one, so nothing is left from another);
 * rows are addressed by id; the first touch of async content is an
 * auto-retrying expect.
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

async function post(page: Page, url: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await page.request.post(url, { data: body });
  expect(r.ok(), `${url} answered ${r.status()}: ${await r.text()}`).toBe(true);
  return (await r.json()) as Record<string, unknown>;
}

/**
 * Every kind of record the tiles read, in amounts chosen so each tile's rule shows in its figure:
 * two purchase bills (₹200 overdue, ₹1,000 pending), a voucher with no bill (₹65), two cash expenses
 * (₹3,400.50 and $50), two sales bills (₹15,000, and ₹5,000 made void), two purchase orders (₹12,600 —
 * one sent, one cancelled).
 */
async function seedBilling(page: Page, org: Seeded): Promise<{ sentPo: string; cancelledPo: string }> {
  const ids = await withSql(async (sql) => {
    const [s] = await sql<{ id: string }[]>`
      insert into scripts (org_id, project_id, sha256, source_format, parser_version)
      values (${org.orgId}, ${org.projectId}, ${org.orgId.replace(/-/g, '').padEnd(64, '1')}, 'fountain', 'test') returning id`;
    for (const [key, amount, due] of [['c:VESNA:p:b1', 20_000, '2000-01-01'], ['c:VESNA:p:b2', 100_000, '2999-01-01']] as const) {
      await sql`
        insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, payee, incurred_on, due_on, created_by)
        values (${org.orgId}, ${s?.id ?? ''}, ${key}, ${amount}, 'INR', 'Workshop', current_date, ${due}::date, ${org.userId}::uuid)`;
    }
    const [h] = await sql<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by) values (${org.orgId}, 'Lantern Pictures', ${org.userId}::uuid) returning id`;
    return { houseId: h?.id ?? '' };
  });
  await post(page, '/api/cash-vouchers', { paidTo: 'Auto-rickshaw, fabric run', paidOn: '2026-11-09', amountMinor: 6_500, currency: 'INR', payMode: 'Cash', purpose: 'Auto fare; no bill is given' });
  await post(page, '/api/cash-expenses', { spentOn: '2026-11-10', vendorName: 'Market stall fourteen', category: 'Trims', amountMinor: 340_050, currency: 'INR', paidBy: 'UPI' });
  await post(page, '/api/cash-expenses', { spentOn: '2026-11-10', vendorName: 'Button shop abroad', category: 'Trims', amountMinor: 5_000, currency: 'USD', paidBy: 'Card' });
  await post(page, '/api/sales-bills', { productionHouseId: ids.houseId, issuedOn: '2026-11-01', currency: 'INR', lines: [{ description: 'Costume design, ten days', quantity: 10, rateMinor: 150_000 }] });
  const voided = await post(page, '/api/sales-bills', { productionHouseId: ids.houseId, issuedOn: '2026-11-02', currency: 'INR', lines: [{ description: 'Fittings, two days', quantity: 2, rateMinor: 250_000 }] });
  const order = (title: string) => post(page, '/api/purchase-orders', {
    issuedTo: 'freelancer', partyName: 'R. Iyer', orderedOn: '2026-11-05', currency: 'INR', projectId: org.projectId,
    lines: [{ description: title, quantity: 6, unit: 'pc', rateMinor: 210_000 }],
  });
  const sent = await order('Six waistcoats');
  const cancelled = await order('Six capes');
  const idOf = (b: Record<string, unknown>): string => String((b['order'] as { id?: string } | undefined)?.id ?? b['id'] ?? '');
  const voidId = String((voided['bill'] as { id?: string } | undefined)?.id ?? voided['id'] ?? '');
  await withSql(async (sql) => {
    await sql`update sales_bills set status = 'void' where id = ${voidId}::uuid`;
    await sql`update purchase_orders set status = 'sent' where id = ${idOf(sent)}::uuid`;
    await sql`update purchase_orders set status = 'cancelled' where id = ${idOf(cancelled)}::uuid`;
  });
  return { sentPo: idOf(sent), cancelledPo: idOf(cancelled) };
}

test.describe('Billing, as preview36 draws it', () => {
  test('the head, the four tiles from saved rows, and six tabs counting what each lists', async ({ page, context }) => {
    const org = await signedIn(page, context, 'p36-bill');
    await page.goto('/designer/billing/purchase');
    await pageReady(page);
    await seedBilling(page, org);
    await page.reload();
    await pageReady(page);

    const head = page.getByTestId('billing-head');
    // The head keeps its line and its action; its title repeated the page's head line, so it is left out (named once).
    await expect(head).toContainText('each tagged to a project, scene and character');
    await expect(head.getByRole('heading')).toHaveCount(0);

    /* Money out: the bills, the voucher and the expenses — ₹200 + ₹1,000 + ₹65 + ₹3,400.50 = ₹4,665.50, shown to two
       significant figures — and the dollars on their own. The ₹12,600 orders are not money out: counted, they would read ₹17,000. */
    await expect(page.getByTestId('billing-tile-money-out')).toContainText('₹4,700 · $50');
    // Sales: the ₹15,000 bill; the void ₹5,000 one is not a sale.
    await expect(page.getByTestId('billing-tile-sales')).toContainText('₹15,000');
    await expect(page.getByTestId('billing-tile-sales')).not.toContainText('₹20,000');
    // Open POs: the sent order; the cancelled one is closed.
    await expect(page.getByTestId('billing-tile-open-pos')).toContainText('1');
    await expect(page.getByTestId('billing-tile-statements')).toContainText('0');

    // Each tab counts what it lists. Vouchers list both: the one with no bill, and one per current invoice.
    for (const [tab, n] of [['purchase', '2'], ['sales', '2'], ['orders', '2'], ['vouchers', '3'], ['expenses', '2'], ['statements', '0']] as const) {
      await expect(page.getByTestId(`billing-tab-${tab}-count`), `the ${tab} tab's count`).toHaveText(n);
    }
    await expect(page.getByTestId('billing-tab-purchase')).toHaveAttribute('aria-current', 'page');
    // The table reads as preview36's: No. · Date · Party · Tagged to · Status · Amount.
    await expect(page.getByTestId('purchase-bills').locator('thead th')).toHaveText(['No.', 'Date', 'Party', 'Tagged to', 'Status', 'Amount', '']);
  });

  test('each tab\'s one action sits in the head: the purchase chooser, and the forms\' own toggles', async ({ page, context }) => {
    await signedIn(page, context, 'p36-bill-act');
    await page.goto('/designer/billing/purchase');
    await pageReady(page);
    const head = page.getByTestId('billing-head');
    // Purchase bills: preview36's "＋ New purchase bill" chooser — upload a paper bill, or record one on a costume's budget line.
    await head.getByText('＋ New purchase bill').click();
    await expect(head.getByTestId('billing-paper')).toHaveAttribute('href', '/designer/billing/upload');
    await expect(head.getByTestId('billing-create')).toHaveAttribute('href', '/budget/actuals');

    // Sales, orders, vouchers, expenses: the form's own toggle, rendered in the head, opens the form below.
    for (const [route, toggle, label, form] of [
      ['/designer/billing/sales', 'sales-bills-new', '＋ New sales bill', 'sales-bills-form'],
      ['/designer/billing/orders', 'po-new', '＋ New purchase order', 'po-form'],
      ['/designer/billing/vouchers', 'no-bill-new', '＋ New voucher', 'no-bill-form'],
      ['/designer/billing/expenses', 'cash-expenses-new', '＋ New expense', 'cash-expense-form'],
    ] as const) {
      await page.goto(route);
      await pageReady(page);
      await expect(head.getByTestId(toggle), `${route}: the toggle is in the head`).toHaveText(label);
      await expect(page.getByTestId(toggle)).toHaveCount(1);
      await head.getByTestId(toggle).click();
      await expect(page.getByTestId(form)).toBeVisible();
    }
    // Statements: the form is always open; the head's action goes to it.
    await page.goto('/designer/billing/statements');
    await pageReady(page);
    await expect(head.getByTestId('statement-new')).toHaveAttribute('href', '#bank-statement-form');
    await expect(page.locator('#bank-statement-form')).toBeVisible();
  });

  test('a list that could not be read says so on its tile, rather than waiting forever or reading as none', async ({ page, context }) => {
    await signedIn(page, context, 'p36-bill-unread');
    await page.route('**/api/cash-vouchers', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'down' }) }));
    await page.goto('/designer/billing/purchase');
    await pageReady(page);
    // Money out needs the vouchers; it cannot be summed without them.
    await expect(page.getByTestId('billing-tile-money-out')).toHaveText('Money outCould not be read');
    // Sales did not need them, and reads as it is.
    await expect(page.getByTestId('billing-tile-sales')).toHaveText('SalesNone yet');
    // The Vouchers tab's count is left off, never a 0 that was not read.
    await expect(page.getByTestId('billing-tab-vouchers')).toBeVisible();
    await expect(page.getByTestId('billing-tab-vouchers-count')).toHaveCount(0);
    await expect(page.getByTestId('billing-tab-sales-count')).toHaveText('0');
  });

  test('a fresh org: a money tile says nothing is recorded; a count read as nothing is a 0', async ({ page, context }) => {
    await signedIn(page, context, 'p36-bill-fresh');
    await page.goto('/designer/billing/purchase');
    await pageReady(page);
    await expect(page.getByTestId('billing-tile-money-out')).toHaveText('Money outNone yet');
    await expect(page.getByTestId('billing-tile-sales')).toHaveText('SalesNone yet');
    await expect(page.getByTestId('billing-tile-open-pos')).toHaveText('Open POs0');
    await expect(page.getByTestId('billing-tab-purchase-count')).toHaveText('0');
  });
});

test('Courier Partners: preview36\'s head, the banner, then shipments as one-line rows, then the couriers', async ({ page, context }) => {
  await signedIn(page, context, 'p36-courier');
  await page.goto('/designer/couriers');
  await pageReady(page);
  const courier = await post(page, '/api/couriers', { name: 'Swift Parcel', service: 'Express', usualDays: '1–2 days', trackingUrlPattern: null, usualCostMinor: null, currency: null });
  const courierId = String((courier['courier'] as { id?: string } | undefined)?.id ?? courier['id'] ?? '');
  const shipment = await post(page, '/api/project-shipments', {
    title: 'Greatcoat for approval', fromLabel: 'Workshop', toLabel: 'Production office', vendorId: null, courierId,
    trackingRef: 'SP2851', costMinor: 25_000, currency: 'INR', shippedOn: '2026-11-20', dueOn: null,
  });
  const shipmentId = String((shipment['shipment'] as { id?: string } | undefined)?.id ?? shipment['id'] ?? '');
  await page.reload();
  await pageReady(page);

  // Its title repeated the page's head line (Courier Partners), so the head keeps only its line (named once).
  await expect(page.getByTestId('courier-head').getByRole('heading')).toHaveCount(0);
  await expect(page.getByTestId('courier-head')).toContainText('Manage shipments across partners and connect Shiprocket for unified tracking.');
  const row = page.locator(`[data-testid="shipping-row"][data-shipment="${shipmentId}"]`);
  await expect(row).toContainText('Greatcoat for approval');
  await expect(row).toContainText('Workshop → Production office');
  await expect(row).toContainText('Swift Parcel · SP2851');
  await expect(row).toContainText('₹250');
  await expect(row.locator('.pvo-ship__pill')).toHaveText('Pickup pending');
  await expect(page.getByTestId('shipping-shipments').getByRole('heading', { level: 2 })).toHaveText('Active Shipments');

  // preview36's order: the banner, the shipments, and (kept, under them) the couriers.
  await expect(page.getByTestId('shipping-couriers')).toBeVisible();
  const order = await page.evaluate(() => ['shipping-shiprocket', 'shipping-shipments', 'shipping-couriers']
    .map((id) => document.querySelector(`[data-testid="${id}"]`))
    .every((el, i, all) => el !== null && (i === 0 || ((all[i - 1] as Element).compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)));
  expect(order, 'banner, then shipments, then couriers').toBe(true);
});

test('Inventory: Master Inventory with its count, every category tab counted, the status on each card, and the restock line', async ({ page, context }) => {
  await signedIn(page, context, 'p36-inv');
  await page.goto('/designer/inventory/master');
  await pageReady(page);
  for (const item of [
    { name: 'Charcoal wool, 14 oz', category: 'fabric', unit: 'm', onHand: 18, reorderLevel: 5, note: 'Heavy 60in' },
    { name: 'Oxblood lining silk', category: 'fabric', unit: 'm', onHand: 3, reorderLevel: 5, note: null },
    { name: 'Domed brass buttons', category: 'button', unit: 'pc', onHand: 0, reorderLevel: 10, note: null },
  ]) {
    await post(page, '/api/inventory', { ...item, vendorId: null });
  }
  await page.reload();
  await pageReady(page);

  const head = page.getByTestId('inventory-head');
  await expect(head.getByRole('heading', { level: 2 })).toHaveText('Master Inventory3 items');
  await expect(head).toContainText('Every garment, fabric, trim, accessory and prop across all projects.');
  // preview36's nine tabs, each with what the inventory holds — a tab with nothing in it reads 0, as read.
  await expect(page.getByTestId('inventory-chip-all')).toContainText('3');
  await expect(page.getByTestId('inventory-chip-fabric')).toHaveText('🧵 Fabrics 2');
  await expect(page.getByTestId('inventory-chip-button')).toHaveText('🔘 Buttons 1');
  await expect(page.getByTestId('inventory-chip-jewellery')).toHaveText('💍 Jewellery 0');
  await expect(page.getByTestId('inventory-chip-other')).toHaveCount(0);

  await expect(page.getByTestId('inventory-item')).toHaveCount(3);
  await expect(page.locator('[data-testid="inventory-item"][data-status="out"] .pvo-inv__status')).toHaveText('Out');
  await expect(page.locator('[data-testid="inventory-item"][data-status="low"] .pvo-inv__status')).toHaveText('Low Stock');
  await expect(page.locator('[data-testid="inventory-item"][data-status="in_stock"]')).toContainText('18 m');
  const restock = page.getByTestId('inventory-restock');
  await expect(restock).toContainText('⚠ Restock needed:');
  await expect(restock).toContainText('Domed brass buttons (out of stock)');
  await expect(restock).toContainText('Oxblood lining silk (3 m left)');
  await expect(restock).not.toContainText('Charcoal wool');

  await page.getByTestId('inventory-chip-button').click();
  await expect(page.getByTestId('inventory-item')).toHaveCount(1);
  await expect(page.getByTestId('inventory-item')).toContainText('Domed brass buttons');
});

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>\n');

test('Patterns: the Master Pattern Library head, the tailor filter, and a card with its drawing, line and download', async ({ page, context }) => {
  const org = await signedIn(page, context, 'p36-pat');
  await withSql((sql) => sql`insert into vendors (org_id, name, kind, created_by) values (${org.orgId}, 'Needle Row', 'tailor', ${org.userId}::uuid)`);
  await page.goto('/designer/patterns');
  await expect(page.getByTestId('patterns')).toHaveAttribute('data-hydrated', 'true');
  await expect(page.getByTestId('patterns-head').getByRole('heading', { level: 2 })).toHaveText('Master Pattern Library0 patterns');
  await expect(page.getByTestId('patterns-filter-tailor').locator('option').first()).toHaveText('All tailors');
  await expect(page.getByTestId('patterns-head').getByTestId('patterns-add')).toHaveText('+ Upload Pattern');

  await page.getByTestId('patterns-add').click();
  await page.getByTestId('patterns-name').fill('Greatcoat block');
  await page.getByTestId('patterns-garment').selectOption('coat');
  await page.getByTestId('patterns-version').fill('3.2');
  await page.getByTestId('patterns-file').setInputFiles({ name: 'greatcoat.svg', mimeType: 'image/svg+xml', buffer: SVG });
  await page.getByTestId('patterns-save').click();
  const card = page.getByTestId('patterns-card');
  await expect(card).toHaveCount(1);
  await expect(page.getByTestId('patterns-head-count')).toHaveText('1 pattern');
  await expect(card.locator('.pvo-pat__body b')).toHaveText('Greatcoat block');
  await expect(card.locator('.pvo-pat__body small')).toHaveText('v3.2');
  await expect(card.locator('svg[data-lineart="coat"]')).toHaveCount(1);
  const id = await card.getAttribute('data-pattern') ?? '';
  await expect(page.getByTestId(`patterns-download-${id}`)).toHaveText('⇩ SVG');
  await expect(page.getByTestId(`patterns-download-${id}`)).toHaveAttribute('href', `/api/pattern-file/${id}`);
});

test('Reports: the Reports Library head, and each report a card that opens where it lives, its count in the badge', async ({ page, context }) => {
  await signedIn(page, context, 'p36-rep');
  await page.goto('/reports');
  const head = page.getByTestId('reports-head');
  // The head keeps its line; its title repeated the page's head line (Reports), so it is left out (named once).
  await expect(head.getByRole('heading')).toHaveCount(0);
  await expect(head).toContainText('Each report opens exactly where it lives.');
  const cards = page.getByTestId('report');
  await expect(cards).toHaveCount(12);
  const summary = page.locator('[data-testid="report"][data-report="summary"] a');
  await expect(summary).toHaveAttribute('href', '/summary');
  await expect(summary).toContainText('Production Summary');
  await expect(summary).toContainText('Open →');
  // seedOrg makes one production; the summary counts productions, and the count sits in the card's badge.
  await expect(summary.locator('.pvo-badge')).toHaveText('1 exists');
});
