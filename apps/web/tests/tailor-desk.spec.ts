/**
 * THE WORKSHOP'S OWN DESK (Update 3, Prompt 4b, D8 = A), in two browsers.
 *
 * A member issues a link from the workshop's profile, and a SECOND browser
 * context — its own cookies, as the workshop's phone would have — opens it.
 * Then what the prompt's acceptance names, driven through the screens: a
 * request crosses from the member to the workshop and the reply comes back;
 * the board follows the status; a private client never reaches a member page;
 * a locked note prints; a proposal's total is the sum of its lines; a cost
 * sheet's margin; a revoked link stops the desk; every tab fits at 390px.
 *
 * Rows are found by their ids (`data-request`, `data-note`, `data-client`),
 * never by position, and every text field gets more than one character.
 *
 * ── WHY MOST TESTS DO NOT ENTER THROUGH THE LINK ──
 *
 * The way in is throttled: ten attempts a minute across the endpoint, whoever
 * is asking (routes/tailor-enter.ts, auth/throttle.ts). A suite that opened a
 * desk per test through the link would be refused by its own guard — which is
 * how this was found. So the link itself is driven only by the tests that are
 * about it (three, four attempts), and the rest set the workshop's session
 * directly, as `useSession` sets a member's: a live link row and a token signed
 * for it, which the API checks on every request exactly as it checks one it
 * minted.
 */
import { createHash, createHmac, randomUUID } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import postgres from 'postgres';

import { JWT_SECRET, OWNER_URL, WEB_BASE, seedOrg, useSession, type Seeded } from './fixtures';

async function withSql<T>(run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try { return await run(sql); } finally { await sql.end({ timeout: 5 }); }
}

interface Workshop { org: Seeded; vendorId: string; vendorName: string }
interface Desk extends Workshop { shopContext: BrowserContext; shop: Page }

/** A workshop in a fresh org, and a member's session for that org on `context`. */
async function workshopIn(context: BrowserContext, label: string): Promise<Workshop> {
  const org = await seedOrg(label);
  await useSession(context, org);
  const vendorId = randomUUID();
  const vendorName = `Needle Row ${label}`;
  await withSql((sql) => sql`insert into vendors (id, org_id, name, city, phone, created_by)
    values (${vendorId}, ${org.orgId}, ${vendorName}, 'Mumbai', '+91 98200 11111', ${org.userId}::uuid)`);
  return { org, vendorId, vendorName };
}

/** The workshop's desk in a second browser, its session set directly — see the head of this file. */
async function setupDesk(browser: Browser, context: BrowserContext, label: string): Promise<Desk> {
  const w = await workshopIn(context, label);
  const linkId = await withSql(async (sql) => {
    const [l] = await sql<{ id: string }[]>`insert into vendor_access_links (org_id, vendor_id, token_sha256, label, created_by)
      values (${w.org.orgId}, ${w.vendorId}, ${createHash('sha256').update(randomUUID()).digest('hex')}, 'Set by the test', ${w.org.userId}::uuid)
      returning id`;
    return l?.id ?? '';
  });
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({
    sub: `vendor:${linkId}`, kind: 'vendor', orgId: w.org.orgId, vendorId: w.vendorId, linkId, iat: now, exp: now + 2 * 60 * 60,
  })}`;
  const token = `${data}.${createHmac('sha256', JWT_SECRET).update(data).digest('base64url')}`;
  const shopContext = await browser.newContext();
  await shopContext.addCookies([
    { name: 'costume_tailor', value: token, domain: new URL(WEB_BASE).hostname, path: '/', httpOnly: true, sameSite: 'Strict' },
  ]);
  const shop = await shopContext.newPage();
  await shop.goto('/tailor');
  await expect(shop.getByTestId('desk-name')).toHaveText(w.vendorName);
  return { ...w, shopContext, shop };
}

/** A workshop, and the member's own link for it issued through the Workshop access dialog. */
async function issueLink(context: BrowserContext, page: Page, label: string): Promise<Workshop & { link: string }> {
  const { org, vendorId, vendorName } = await workshopIn(context, label);
  await page.goto(`/vendors/${vendorId}`);
  await page.getByTestId('workshop-access').click();
  await expect(page.getByTestId('workshop-access-none')).toBeVisible();
  await page.getByTestId('workshop-access-label').fill('Sent to the master tailor on WhatsApp');
  await page.getByTestId('workshop-access-issue').click();
  const url = page.getByTestId('workshop-access-url');
  await expect(url).toHaveValue(/\/tailor\/enter\?t=/);
  const link = await url.inputValue();
  await expect(page.locator('[data-testid="workshop-access-link"][data-state="live"]')).toHaveCount(1);
  await page.getByTestId('workshop-access-close').click();
  return { org, vendorId, vendorName, link };
}

/** The link opened in a second browser — through the throttled way in, so only where the way in is the subject. */
async function openDesk(browser: Browser, context: BrowserContext, page: Page, label: string): Promise<Desk & { link: string }> {
  const issued = await issueLink(context, page, label);
  const shopContext = await browser.newContext();
  const shop = await shopContext.newPage();
  await shop.goto(issued.link);
  await shop.getByTestId('desk-enter-open').click();
  await expect(shop).toHaveURL(/\/tailor$/);
  await expect(shop.getByTestId('desk-name')).toHaveText(issued.vendorName);
  return { ...issued, shopContext, shop };
}

test.describe('the workshop opens its desk from a link', () => {
  test('a member issues a link once; the workshop enters with it and sees its own name; the member browser is told it is not the desk', async ({ browser, context, page }) => {
    const desk = await openDesk(browser, context, page, 'td-enter');
    try {
      await expect(desk.shop.getByTestId('desk-where')).toHaveText('Mumbai · +91 98200 11111');
      // The link is shown once: reopening the dialog lists it by label, never its address.
      await page.goto(`/vendors/${desk.vendorId}`);
      await page.getByTestId('workshop-access').click();
      const row = page.locator('[data-testid="workshop-access-link"][data-state="live"]');
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('Sent to the master tailor on WhatsApp');
      await expect(row).toContainText(/Last opened/);
      await expect(page.getByTestId('workshop-access-url')).toHaveCount(0);
      // Two sign-ins, never mixed: the member's browser on the desk, and the workshop's on a member page.
      await page.goto('/tailor');
      await expect(page.getByTestId('desk-no-session')).toBeVisible();
      await expect(page.getByTestId('desk-member-browser')).toBeVisible();
      await desk.shop.goto('/dashboard');
      await expect(desk.shop.getByTestId('no-session')).toBeVisible();
      await expect(desk.shop.getByTestId('workshop-browser')).toBeVisible();
    } finally {
      await desk.shopContext.close();
    }
  });

  test('a revoked link stops the desk on its next page, and cannot be used to enter again', async ({ browser, context, page }) => {
    const desk = await openDesk(browser, context, page, 'td-revoke');
    try {
      await page.goto(`/vendors/${desk.vendorId}`);
      await page.getByTestId('workshop-access').click();
      const live = page.locator('[data-testid="workshop-access-link"][data-state="live"]');
      await expect(live).toHaveCount(1);
      await live.getByTestId('workshop-access-revoke').click();
      await live.getByTestId('workshop-access-revoke-confirm').click();
      await expect(page.locator('[data-testid="workshop-access-link"][data-state="revoked"]')).toHaveCount(1);
      // The workshop's token was issued before the revoke and has not expired — the live link is what is checked.
      await desk.shop.goto('/tailor/gallery');
      await expect(desk.shop.getByTestId('desk-no-session')).toBeVisible();
      await expect(desk.shop.getByTestId('desk-gate-sentence')).toContainText('no longer opens it');
      await desk.shop.goto(desk.link);
      await desk.shop.getByTestId('desk-enter-open').click();
      await expect(desk.shop.getByTestId('desk-enter-error')).toBeVisible();
      await expect(desk.shop).toHaveURL(/\/tailor\/enter\?t=/);
    } finally {
      await desk.shopContext.close();
    }
  });

  test('a throttled attempt says how long to wait, in words, not the API’s', async ({ page }) => {
    // The throttle itself is the API's (and tested there); this is what the screen says when it answers.
    await page.route('**/api/tailor-enter', (r) => r.fulfill({
      status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'too many attempts', retryAfterSeconds: 42 }),
    }));
    await page.goto(`/tailor/enter?t=${randomUUID()}.${'x'.repeat(43)}`);
    await page.getByTestId('desk-enter-open').click();
    await expect(page.getByTestId('desk-enter-error')).toHaveText('Too many attempts. Try again in 42 seconds.');
  });

  test('a link that was never issued is refused with the same sentence', async ({ page }) => {
    await page.goto(`/tailor/enter?t=${randomUUID()}.${'x'.repeat(43)}`);
    await page.getByTestId('desk-enter-open').click();
    await expect(page.getByTestId('desk-enter-error')).toBeVisible();
    await expect(page.getByTestId('desk-no-session')).toHaveCount(0);
  });
});

test.describe('the desk and the production, each in its own browser', () => {
  test('a request the member sends reaches the workshop; its reply reaches the member; the board follows the status', async ({ browser, context, page }) => {
    const desk = await setupDesk(browser, context, 'td-roundtrip');
    try {
      await page.goto(`/tailor-requests?vendorId=${desk.vendorId}&new=1`);
      await page.getByTestId('new-request-subject').fill('Greatcoat — full make');
      await page.getByTestId('new-request-note').fill('Made to the guide; quote with fabric.');
      await page.getByTestId('new-request-send').click();
      await expect(page).toHaveURL(/\/tailor-requests\/[0-9a-f-]{36}$/);
      const requestId = page.url().split('/').pop() ?? '';

      // The workshop's inbox, in the other browser: the card by its id.
      await desk.shop.goto('/tailor');
      const card = desk.shop.locator(`[data-testid="request-card"][data-request="${requestId}"]`);
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAttribute('data-status', 'new');
      await card.click();
      await expect(desk.shop.getByTestId('request-view')).toBeVisible();
      await desk.shop.getByTestId('reply-body').fill('Received. Cutting starts Monday; quote by Friday.');
      await desk.shop.getByTestId('reply-send').click();
      await expect(desk.shop.locator('[data-testid="request-message"][data-author="workshop"]')).toHaveCount(1);

      // Back at the production: the reply is there, from the workshop, and the reply moved the status off New.
      await page.goto(`/tailor-requests/${requestId}`);
      const reply = page.locator('[data-testid="request-message"][data-author="workshop"]');
      await expect(reply).toHaveCount(1);
      await expect(reply).toContainText('Cutting starts Monday');
      await expect(page.getByTestId('request-view-status')).toHaveValue('in_progress');

      // The workshop marks it quoted; the orders board moves the card to that column and out of the others.
      await desk.shop.goto(`/tailor/requests/${requestId}`);
      await desk.shop.getByTestId('request-view-status').selectOption('quoted');
      await expect(desk.shop.getByTestId('request-view-status')).toHaveValue('quoted');
      await desk.shop.goto('/tailor/orders');
      await expect(desk.shop.getByTestId('desk-col-quoted').locator(`[data-request="${requestId}"]`)).toHaveCount(1);
      for (const other of ['new', 'in_progress', 'done']) {
        await expect(desk.shop.getByTestId(`desk-col-${other}`).locator(`[data-request="${requestId}"]`)).toHaveCount(0);
      }
      await expect(desk.shop.getByTestId('desk-kpi-quoted').locator('dd')).toHaveText('1');
    } finally {
      await desk.shopContext.close();
    }
  });

  test('a private client stays on the desk: no member page names it', async ({ browser, context, page }) => {
    const desk = await setupDesk(browser, context, 'td-private');
    const name = `Mehra family ${randomUUID().slice(0, 8)}`;
    try {
      await desk.shop.goto('/tailor/clientele');
      await desk.shop.getByTestId('desk-clientele-tab-private').click();
      await desk.shop.getByTestId('desk-private-name').fill(name);
      await desk.shop.getByTestId('desk-private-kind').fill('Wedding');
      await desk.shop.getByTestId('desk-private-city').fill('Pune');
      await desk.shop.getByTestId('desk-private-add').click();
      await expect(desk.shop.getByTestId('desk-private-client').filter({ hasText: name })).toHaveCount(1);

      // Every tab of the workshop's profile, and the requests, as the member. An absence proves nothing until the
      // tab has read its rows, so each is checked only once its panel says it is ready.
      const panels: Record<string, string> = {
        '': 'catalogue', '/guide': 'guide', '/glossary': 'glossary', '/moodboard': 'mood', '/patterns': 'patterns-send',
        '/raw-material': 'raw', '/inventory': 'inv', '/budgeting': 'budget-lines', '/shipping': 'ship-form',
      };
      for (const [path, panel] of Object.entries(panels)) {
        await page.goto(`/vendors/${desk.vendorId}${path}`);
        await expect(page.getByTestId('tprof-name')).toHaveText(desk.vendorName);
        await expect(page.getByTestId(panel)).toHaveAttribute('data-phase', 'ready');
        await expect(page.getByText(name), `/vendors/<id>${path} names the private client`).toHaveCount(0);
      }
      await page.goto('/tailor-requests');
      await expect(page.getByTestId('trq-empty')).toBeVisible();
      await expect(page.getByText(name)).toHaveCount(0);
    } finally {
      await desk.shopContext.close();
    }
  });
});

test.describe('the workshop’s own documents', () => {
  test('a note saves as it is typed, locks, and its PDF prints the note and "Locked <date> · <workshop>"', async ({ browser, context }) => {
    const desk = await setupDesk(browser, context, 'td-note');
    try {
      await desk.shop.goto('/tailor/notes');
      await desk.shop.getByTestId('desk-note-new').click();
      const editor = desk.shop.getByTestId('desk-note-editor');
      await expect(editor).toBeVisible();
      const noteId = await editor.getAttribute('data-note');
      expect(noteId, 'the new note has an id').toMatch(/^[0-9a-f-]{36}$/);
      await desk.shop.getByTestId('desk-note-title').fill('Greatcoat — first fitting changes');
      await desk.shop.getByTestId('desk-note-body').fill('Lift the back vent 2 cm. Age the epaulettes with a tea wash.');
      await expect(desk.shop.getByTestId('desk-note-save-state')).toHaveText('Saved');
      const popup = desk.shopContext.waitForEvent('page');
      await desk.shop.getByTestId('desk-note-lock').click();
      await expect(desk.shop.getByTestId('desk-note-locked')).toBeVisible();
      await expect(desk.shop.getByTestId('desk-note-body')).toBeDisabled();
      const print = await popup;
      await expect(print).toHaveURL(new RegExp(`/tailor/notes/${noteId}/print$`));
      await expect(print.getByTestId('desk-note-print-title')).toHaveText('Greatcoat — first fitting changes');
      await expect(print.getByTestId('desk-note-print-body')).toHaveText('Lift the back vent 2 cm. Age the epaulettes with a tea wash.');
      // "15 Nov 2026" — and "Sept" is four letters in en-GB, so the month is three or four.
      await expect(print.getByTestId('desk-note-print-foot')).toHaveText(new RegExp(`^Locked \\d{1,2} \\w{3,4} \\d{4} · ${desk.vendorName}$`));
    } finally {
      await desk.shopContext.close();
    }
  });

  test('a proposal’s total is the sum of its lines — on the editor, the card and the PDF', async ({ browser, context }) => {
    const desk = await setupDesk(browser, context, 'td-proposal');
    try {
      await desk.shop.goto('/tailor/proposals');
      await expect(desk.shop.getByTestId('desk-proposals')).toHaveAttribute('data-phase', 'ready');
      await desk.shop.getByTestId('desk-proposal-new').click();
      await desk.shop.getByTestId('desk-proposal-title').fill('Evening wear — two looks');
      await desk.shop.getByTestId('desk-proposal-client').fill('Rana Osei');
      await desk.shop.getByTestId('desk-proposal-days').fill('18');
      const fillLine = async (line: Locator, style: string, qty: string, rate: string): Promise<void> => {
        await line.getByTestId('desk-proposal-style').fill(style);
        await line.getByTestId('desk-proposal-qty').fill(qty);
        await line.getByTestId('desk-proposal-rate').fill(rate);
      };
      // 2 × ₹38,000 + 1 × ₹52,000 = ₹1,28,000. The second row is found as the one that is not the first, by its id.
      const lines = desk.shop.getByTestId('desk-proposal-line');
      await expect(lines).toHaveCount(1);
      await fillLine(lines, 'Frock coat', '2', '38000');
      const first = await lines.getAttribute('data-line');
      await desk.shop.getByTestId('desk-proposal-add-line').click();
      await expect(lines).toHaveCount(2);
      const second = desk.shop.locator(`[data-testid="desk-proposal-line"]:not([data-line="${first ?? ''}"])`);
      await expect(second).toHaveCount(1);
      await fillLine(second, 'Evening gown', '1', '52000');
      await expect(desk.shop.getByTestId('desk-proposal-total')).toHaveText('₹1,28,000');
      await desk.shop.getByTestId('desk-proposal-save').click();
      const editor = desk.shop.getByTestId('desk-proposal-editor');
      await expect(editor).toHaveAttribute('data-proposal', /^[0-9a-f-]{36}$/);
      const proposalId = await editor.getAttribute('data-proposal');
      await desk.shop.goto('/tailor/proposals');
      await expect(desk.shop.locator(`[data-testid="desk-proposal"][data-proposal="${proposalId}"]`).getByTestId('desk-proposal-card-total')).toHaveText('₹1,28,000');
      await desk.shop.goto(`/tailor/proposals/${proposalId}/print`);
      await expect(desk.shop.getByTestId('desk-proposal-print-line')).toHaveCount(2);
      await expect(desk.shop.getByTestId('desk-proposal-print-total')).toHaveText('₹1,28,000');
    } finally {
      await desk.shopContext.close();
    }
  });

  test('a cost sheet: what the workshop types is its cost, and the margin is the designer’s budget less it', async ({ browser, context, page }) => {
    const desk = await setupDesk(browser, context, 'td-cost');
    try {
      const requestId = await withSql(async (sql) => {
        const [r] = await sql<{ id: string }[]>`
          insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, budget_minor, currency, created_by)
          values (${desk.org.orgId}, ${desk.org.projectId}, ${desk.vendorId}, 'manual', 'Lead greatcoat', 'new', 2400000, 'INR', ${desk.org.userId}::uuid)
          returning id`;
        await sql`insert into tailor_request_messages (org_id, request_id, body, author_user_id)
          values (${desk.org.orgId}, ${r?.id ?? ''}, 'Quote with fabric, please.', ${desk.org.userId}::uuid)`;
        return r?.id ?? '';
      });
      await desk.shop.goto('/tailor/costing');
      await desk.shop.getByTestId('desk-costing-job').selectOption(requestId);
      const sheet = desk.shop.locator(`[data-testid="desk-costing-sheet"][data-request="${requestId}"]`);
      await expect(sheet).toBeVisible();
      await expect(sheet.getByTestId('desk-costing-budget')).toHaveText('₹24,000');
      // Nothing typed is nothing spent: the empty sheet costs ₹0, not a figure somebody made up.
      await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹0');
      const line = sheet.getByTestId('desk-cost-line');
      await expect(line).toHaveCount(1);
      await line.getByTestId('desk-cost-master').fill('3000');
      await line.getByTestId('desk-cost-stitching').fill('4500');
      await line.getByTestId('desk-cost-raw_material').fill('9000');
      await line.getByTestId('desk-cost-raw_material').blur();
      await expect(sheet.getByTestId('desk-costing-save-state')).toHaveText('Saved');
      await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹16,500');
      await expect(sheet.getByTestId('desk-costing-margin')).toHaveText('₹7,500');
      // A style added by hand is not saved until it is named — nothing names it for the workshop — and it can go again.
      const original = await line.getAttribute('data-line');
      await sheet.getByTestId('desk-cost-add').click();
      await expect(line).toHaveCount(2);
      const added = sheet.locator(`[data-testid="desk-cost-line"]:not([data-line="${original ?? ''}"])`);
      await expect(added).toHaveCount(1);
      await added.getByTestId('desk-cost-master').fill('500');
      await added.getByTestId('desk-cost-master').blur();
      await expect(sheet.getByTestId('desk-costing-save-error')).toHaveText('Name each style before it is saved.');
      await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹16,500');
      await added.getByTestId('desk-cost-label').fill('Lining');
      await added.getByTestId('desk-cost-label').blur();
      await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹17,000');
      await expect(sheet.getByTestId('desk-costing-save-error')).toHaveCount(0);
      await added.getByTestId('desk-cost-remove').click();
      await expect(line).toHaveCount(1);
      await expect(sheet.getByTestId('desk-costing-cost')).toHaveText('₹16,500');
      await expect(sheet.getByTestId('desk-costing-save-state')).toHaveText('Saved');
      // It is the workshop's: the member's request shows the conversation and nothing of the breakup.
      await page.goto(`/tailor-requests/${requestId}`);
      await expect(page.getByTestId('request-message')).toHaveCount(1);
      await expect(page.getByText('₹16,500')).toHaveCount(0);
      // Sharing posts one sentence, the count and the total, and never the lines.
      await sheet.getByTestId('desk-cost-share').click();
      await expect(sheet.getByTestId('desk-cost-shared')).toContainText('Costing done for 1 style — total ₹16,500.');
      await page.reload();
      const shared = page.locator('[data-testid="request-message"][data-author="workshop"]');
      await expect(shared).toHaveCount(1);
      await expect(shared).toContainText('Costing done for 1 style — total ₹16,500. Detailed breakup available on request.');
      await expect(page.getByText('₹4,500')).toHaveCount(0);
    } finally {
      await desk.shopContext.close();
    }
  });
});

test.describe('the desk says what it could not read', () => {
  test('an inbox that failed to load is not an empty inbox', async ({ browser, context }) => {
    const desk = await setupDesk(browser, context, 'td-unreadable');
    try {
      await desk.shop.route('**/api/tailor-desk/inbox**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }));
      await desk.shop.goto('/tailor');
      await expect(desk.shop.getByTestId('desk-inbox-failed')).toBeVisible();
      await expect(desk.shop.getByTestId('desk-inbox-empty')).toHaveCount(0);
    } finally {
      await desk.shopContext.close();
    }
  });
});

test('at 390px nothing on the desk scrolls sideways, on any of its tabs', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'td-390');
  try {
    await desk.shop.setViewportSize({ width: 390, height: 844 });
    /* Each tab's own panel, which says when it has read its rows; overflow is measured once it has. */
    const panels: Record<string, string> = {
      '': 'desk-inbox', '/gallery': 'catalogue', '/orders': 'desk-board', '/clientele': 'desk-clientele', '/vendors': 'desk-vendors',
      '/team': 'desk-team', '/notes': 'desk-notes', '/proposals': 'desk-proposals', '/costing': 'desk-costing-empty', '/services': 'desk-services',
      '/glossary': 'desk-glossary',
    };
    for (const [path, panel] of Object.entries(panels)) {
      await desk.shop.goto(`/tailor${path}`);
      await expect(desk.shop.getByTestId('desk-name')).toHaveText(desk.vendorName);
      const el = desk.shop.getByTestId(panel);
      await expect(el).toBeVisible();
      if (await el.getAttribute('data-phase') !== null) await expect(el).toHaveAttribute('data-phase', 'ready');
      const overflow = await desk.shop.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on /tailor${path}`).toBeLessThanOrEqual(0);
    }
  } finally {
    await desk.shopContext.close();
  }
});
