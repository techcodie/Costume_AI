/**
 * THE TAILOR NETWORK, PART 2 (prototype parity, Prompt 4; reshaped by preview25,
 * Update 3 Prompt 3b): Patterns, the team thread, Inventory, the quote and
 * Shipping — where each of Prompt 4's surfaces lives now.
 *
 * preview25 made every profile tab a way of SENDING (tailor-sends.spec.ts). The
 * boards Prompt 4 built are still in the product and still tested here, where
 * they now live: the patterns library and the courier board on their Operations
 * pages, the team thread in a fold on Raw Material, stock held at a workshop in
 * a fold on Inventory, the quote in a fold on Budgeting. Material Requests
 * became the Raw Material tab, and Message on the hero opens Tailor Requests.
 *
 * Each test seeds its own org. Rows are addressed by id. The thread test uses a
 * SECOND MEMBER in a second browser context, so a message is shown reaching
 * somebody other than its author — the only thing a thread is for.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import postgres from 'postgres';

import { OWNER_URL, WEB_BASE, seedOrg, signToken, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

async function setup(page: Page, context: BrowserContext, label: string): Promise<{ org: Seeded; vendorId: string }> {
  const org = await seedOrg(label);
  await useSession(context, org);
  const vendorId = randomUUID();
  await withSql((sql) => sql`insert into vendors (id, org_id, name, created_by) values (${vendorId}, ${org.orgId}, 'Needle Row', ${org.userId}::uuid)`);
  return { org, vendorId };
}

/** Open a fold on a tab and wait for what is inside it. */
async function openFold(page: Page, fold: string): Promise<void> {
  const el = page.getByTestId(fold);
  await expect(el).toBeVisible();
  if ((await el.getAttribute('open')) === null) await el.locator('summary').click();
}

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>\n');

test.describe('the patterns library (on Operations › Patterns)', () => {
  test('a pattern is uploaded, filtered and downloaded as an attachment with nosniff', async ({ page, context }) => {
    await setup(page, context, 'p2-patterns');
    await page.goto('/designer/patterns');
    await expect(page.getByTestId('patterns')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByTestId('patterns-empty')).toBeVisible();
    await page.getByTestId('patterns-add').click();
    await page.getByTestId('patterns-name').fill('Greatcoat block');
    await page.getByTestId('patterns-garment').selectOption('coat');
    await page.getByTestId('patterns-version').fill('3');
    await page.getByTestId('patterns-file').setInputFiles({ name: 'coat.svg', mimeType: 'image/svg+xml', buffer: SVG });
    await page.getByTestId('patterns-save').click();
    const card = page.getByTestId('patterns-card');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('v3');
    await expect(card.locator('svg[data-lineart="coat"]')).toHaveCount(1);
    const id = await card.getAttribute('data-pattern');
    const response = await page.request.get(`${WEB_BASE}/api/pattern-file/${id}`);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-disposition']).toBe('attachment; filename="coat.svg"');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
  });

  test('a file whose contents do not match its extension is refused', async ({ page, context }) => {
    await setup(page, context, 'p2-patterns-bad');
    await page.goto('/designer/patterns');
    await expect(page.getByTestId('patterns')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('patterns-add').click();
    await page.getByTestId('patterns-name').fill('Mislabelled');
    await page.getByTestId('patterns-file').setInputFiles({ name: 'coat.pdf', mimeType: 'application/pdf', buffer: SVG });
    await page.getByTestId('patterns-save').click();
    await expect(page.getByTestId('patterns-error')).toContainText('contents must match');
  });
});

test.describe('raw material and the team thread', () => {
  // Was "a request is sent and moved along": Material Requests became the Raw Material tab.
  test('a row is added to the list the workshop arranges, its status moves, and the tab counts what is open', async ({ page, context }) => {
    const { vendorId } = await setup(page, context, 'p2-requests');
    await page.goto(`/vendors/${vendorId}/raw-material`);
    await expect(page.getByTestId('raw')).toHaveAttribute('data-phase', 'ready');
    await page.getByTestId('raw-tab-arrange').click();
    await page.getByTestId('raw-title').fill('Brass buttons, domed');
    await page.getByTestId('raw-qty').fill('24');
    await page.getByTestId('raw-unit').fill('pcs');
    await expect(page.getByTestId('raw-add')).toBeEnabled();
    await page.getByTestId('raw-add').click();
    const row = page.getByTestId('raw-row');
    await expect(row).toHaveCount(1);
    await expect(page.getByTestId('raw-count-arrange')).toHaveText('1');
    await expect(page.getByTestId('raw-count-send')).toHaveText('0');
    await page.reload();
    await expect(page.getByTestId('tprof-tab-raw-material-count')).toHaveText('1 open');
    await page.getByTestId('raw-tab-arrange').click();
    const id = await page.getByTestId('raw-row').getAttribute('data-request');
    await page.locator(`[data-request="${id}"]`).getByTestId('raw-status').selectOption('approved');
    await expect(page.locator(`[data-request="${id}"]`).getByTestId('raw-status')).toHaveValue('approved');
    await page.reload();
    await expect(page.getByTestId('tprof-tab-raw-material-count')).toHaveText('0 open');
  });

  test("a message posted by one member appears in another member's browser", async ({ page, context, browser }) => {
    const { org, vendorId } = await setup(page, context, 'p2-thread');
    const second = randomUUID();
    await withSql(async (sql) => {
      await sql`insert into users (id, email, display_name) values (${second}, ${`second-${second}@e2e.test`}, 'Bea Lund')`;
      await sql`insert into memberships (org_id, user_id, role) values (${org.orgId}, ${second}, 'designer')`;
    });
    await page.goto(`/vendors/${vendorId}/raw-material`);
    await openFold(page, 'team-notes-fold');
    await expect(page.getByTestId('thread-empty')).toBeVisible();
    await page.getByTestId('thread-body').fill('Samples arrive Friday — can somebody check them?');
    await page.getByTestId('thread-send').click();
    await expect(page.getByTestId('message')).toHaveCount(1);

    const other = await browser.newContext();
    try {
      await useSession(other, { ...org, userId: second, token: signToken(second) });
      const theirs = await other.newPage();
      await theirs.goto(`/vendors/${vendorId}/raw-material`);
      await openFold(theirs, 'team-notes-fold');
      const message = theirs.getByTestId('message');
      await expect(message).toHaveCount(1);
      await expect(message).toContainText('Samples arrive Friday');
      await expect(message).not.toHaveClass(/is-mine/);
    } finally {
      await other.close();
    }
  });

  // Was "Message on the hero opens the thread": it now opens the conversation with the workshop.
  test('Message on the hero opens a new request when there is none, and the latest open one when there is', async ({ page, context }) => {
    const { org, vendorId } = await setup(page, context, 'p2-message');
    await page.goto(`/vendors/${vendorId}`);
    await page.getByTestId('tprof-message').click();
    await expect(page).toHaveURL(new RegExp(`/tailor-requests\\?vendorId=${vendorId}&new=1$`));
    await expect(page.getByTestId('new-request')).toBeVisible();
    await expect(page.getByTestId('trq-filter-vendor')).toContainText('Needle Row');
    const requestId = await withSql(async (sql) => {
      const [r] = await sql<{ id: string }[]>`
        insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
        values (${org.orgId}, ${org.projectId}, ${vendorId}, 'manual', 'Fittings on Friday', 'in_progress', ${org.userId}::uuid) returning id`;
      await sql`insert into tailor_request_messages (org_id, request_id, body, author_user_id)
        values (${org.orgId}, ${r?.id ?? ''}, 'Fittings on Friday at ten.', ${org.userId}::uuid)`;
      return r?.id ?? '';
    });
    await page.goto(`/vendors/${vendorId}`);
    await page.getByTestId('tprof-message').click();
    await expect(page).toHaveURL(new RegExp(`/tailor-requests/${requestId}$`));
    await expect(page.getByTestId('request-view-subject')).toHaveText('Fittings on Friday');
  });
});

test.describe('inventory held at a workshop (a fold on Inventory)', () => {
  test('the status pill is computed from on-hand and the reorder level, and the restock line names what is short', async ({ page, context }) => {
    const { org, vendorId } = await setup(page, context, 'p2-inventory');
    await withSql((sql) => sql`
      insert into inventory_items (org_id, name, category, unit, on_hand, reorder_level, vendor_id, created_by) values
        (${org.orgId}, 'Charcoal wool', 'fabric', 'm', 18, 8, ${vendorId}, ${org.userId}::uuid),
        (${org.orgId}, 'Lining silk', 'fabric', 'm', 3, 5, ${vendorId}, ${org.userId}::uuid),
        (${org.orgId}, 'Brass buttons', 'button', 'pc', 0, 24, ${vendorId}, ${org.userId}::uuid)`);
    await page.goto(`/vendors/${vendorId}/inventory`);
    await openFold(page, 'held-stock-fold');
    const items = page.getByTestId('inventory-item');
    await expect(items).toHaveCount(3);
    await expect(page.locator('[data-status="in_stock"]')).toContainText('In stock');
    await expect(page.locator('[data-status="low"]')).toContainText('Low');
    await expect(page.locator('[data-status="out"]')).toContainText('Out');
    await expect(page.getByTestId('inventory-chip-fabric')).toContainText('2');
    await expect(page.getByTestId('inventory-restock')).toContainText('Lining silk (low)');
    await page.getByTestId('inventory-restock-link').click();
    // The restock link opens Raw Material with the shortfall named, for the workshop to arrange.
    await expect(page.getByTestId('raw-title')).toHaveValue(/Restock: .*Brass buttons/);
  });

  test('an item is added through the form', async ({ page, context }) => {
    const { vendorId } = await setup(page, context, 'p2-inventory-add');
    await page.goto(`/vendors/${vendorId}/inventory`);
    await openFold(page, 'held-stock-fold');
    await expect(page.getByTestId('inventory')).toHaveAttribute('data-hydrated', 'true');
    await page.getByTestId('inventory-add').click();
    await page.getByTestId('inventory-name').fill('Horn toggles');
    await page.getByTestId('inventory-category').selectOption('button');
    await page.getByTestId('inventory-onhand').fill('36');
    await page.getByTestId('inventory-save').click();
    await expect(page.getByTestId('inventory-item')).toHaveCount(1);
    await expect(page.getByTestId('inventory-item')).toContainText('On hand 36');
  });
});

test.describe('the quote (a fold on Budgeting)', () => {
  test('hours × rate, subtotals, the grand total and the approved budget, as the API computes them', async ({ page, context }) => {
    const { vendorId } = await setup(page, context, 'p2-quote');
    await page.goto(`/vendors/${vendorId}/budgeting`);
    await openFold(page, 'quotes-fold');
    await expect(page.getByTestId('quote-empty')).toBeVisible();
    await page.getByTestId('quote-new-title').fill('Greatcoat');
    await page.getByTestId('quote-new').click();
    await expect(page.getByTestId('quote-picker')).toHaveValue(/.+/);
    await page.getByTestId('quote-add-label-labor').fill('Cutting and making');
    await page.getByTestId('quote-add-hours-labor').fill('12.5');
    await page.getByTestId('quote-add-rate-labor').fill('400');
    await page.getByTestId('quote-add-labor').click();
    // 12.5 h × ₹400 = ₹5,000
    await expect(page.getByTestId('quote-subtotal-labor')).toHaveText('₹5,000');
    await page.getByTestId('quote-add-label-misc_shipping').fill('Courier to set');
    await page.getByTestId('quote-add-amount-misc_shipping').fill('250');
    await page.getByTestId('quote-add-misc_shipping').click();
    // ₹5,000 + ₹250 = ₹5,250, over 12.5 hours
    await expect(page.getByTestId('quote-total')).toHaveText('₹5,250');
    await expect(page.getByTestId('quote-hours')).toHaveText('12.5');
    await page.getByTestId('quote-approved').fill('5000');
    await page.getByTestId('quote-approved-save').click();
    await expect(page.getByTestId('quote-difference')).toHaveText('₹250');
    await page.getByTestId('quote-lock').click();
    await expect(page.getByTestId('quote-status')).toHaveValue('under_review');
  });

  test('the A4 print view shows the quote and says it is not the budget plan', async ({ page, context }) => {
    const { org, vendorId } = await setup(page, context, 'p2-quote-print');
    const quoteId = await withSql(async (sql) => {
      const [q] = await sql<{ id: string }[]>`
        insert into style_quotes (org_id, project_id, vendor_id, title, currency, created_by)
        values (${org.orgId}, ${org.projectId}, ${vendorId}, 'Cape', 'INR', ${org.userId}::uuid) returning id`;
      await sql`insert into style_quote_lines (org_id, quote_id, section, label, amount_minor, created_by)
        values (${org.orgId}, ${q?.id ?? ''}, 'labor', 'Making', 240000, ${org.userId}::uuid)`;
      return q?.id ?? '';
    });
    // No quote named prints nothing — never "the first one".
    await page.goto(`/vendors/${vendorId}/budgeting/print`);
    await expect(page.getByTestId('quote-print-missing')).toBeVisible();
    await page.goto(`/vendors/${vendorId}/budgeting/print?quote=${quoteId}`);
    await expect(page.getByTestId('quote-print')).toContainText('Quote from Needle Row — Cape');
    await expect(page.getByTestId('quote-print')).toContainText('₹2,400');
    await expect(page.getByTestId('quote-print')).toContainText('not part of the production’s budget plan');
    await expect(page.getByTestId('sidebar')).toHaveCount(0);
  });
});

test.describe('the courier board (on Operations › Courier Partners)', () => {
  test('a courier and a shipment are recorded; Track uses the courier pattern; spend this month is summed', async ({ page, context }) => {
    await setup(page, context, 'p2-shipping');
    await page.goto('/designer/couriers');
    await expect(page.getByTestId('shipping-shiprocket')).toContainText('Not connected');
    await page.getByTestId('shipping-courier-add').click();
    await page.getByTestId('shipping-courier-name').fill('Swift Parcel');
    await page.getByTestId('shipping-courier-pattern').fill('https://track.example/{ref}');
    await page.getByTestId('shipping-courier-save').click();
    await expect(page.getByTestId('shipping-courier')).toHaveCount(1);
    await page.getByTestId('shipping-record').click();
    await page.getByTestId('shipping-title').fill('Fitting toiles');
    /* Off a workshop's page nothing prefills "From" with the workshop's name. */
    await page.getByTestId('shipping-from').fill('Needle Row');
    await page.getByTestId('shipping-to').fill('Stage 4');
    await page.getByTestId('shipping-ship-courier').selectOption({ label: 'Swift Parcel' });
    await page.getByTestId('shipping-ref').fill('AB12');
    await page.getByTestId('shipping-cost').fill('300');
    await page.getByTestId('shipping-save').click();
    const row = page.getByTestId('shipping-row');
    await expect(row).toHaveCount(1);
    const id = await row.getAttribute('data-shipment');
    await expect(page.getByTestId(`shipping-track-${id}`)).toHaveAttribute('href', 'https://track.example/AB12');
    await expect(page.getByTestId('shipping-spend')).toContainText('₹300');
    await page.getByTestId(`shipping-deliver-${id}`).click();
    await expect(page.locator(`[data-shipment="${id}"]`)).toHaveAttribute('data-status', 'delivered');
  });
});
