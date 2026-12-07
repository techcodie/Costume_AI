/**
 * DUE DATES IN WORDS, AND WHAT IS COMING UP — on Tailor Requests and on the
 * workshop's desk.
 *
 * Five requests to one workshop, each with a due date set relative to the test
 * machine's own day (the browser's too): two days late, due tomorrow, due in
 * ten days, done although its date has passed, and open with no date at all.
 * The cards say how near each is; "Coming up" lists only the three open dated
 * ones, the late one first and then the nearest, and counts the undated one
 * rather than dropping it. A done request is never "overdue". On Tailor
 * Requests it is folded to one line that opens; on the desk it is open.
 *
 * Rows are found by `data-request` (an id), never by position; where ORDER is
 * the claim — the strip's own sort — it is read as the sequence of those ids,
 * once the row count says the strip has rendered.
 */
import { expect, test, type Locator } from '@playwright/test';

import { insertRequest, localDay, setupDesk, workshopIn, type Workshop } from './desk-session';

interface Five { late: string; tomorrow: string; later: string; doneLate: string; undated: string }

async function fiveRequests(w: Workshop): Promise<Five> {
  return {
    late: await insertRequest(w, { subject: 'Greatcoat — collar alteration', status: 'in_progress', dueOn: localDay(-2) }),
    tomorrow: await insertRequest(w, { subject: 'Waistcoat — fitting pins', status: 'new', dueOn: localDay(1) }),
    later: await insertRequest(w, { subject: 'Evening gown — full make', status: 'quoted', dueOn: localDay(10) }),
    doneLate: await insertRequest(w, { subject: 'Cape — hem', status: 'done', dueOn: localDay(-5) }),
    undated: await insertRequest(w, { subject: 'Trousers — two pairs', status: 'new', dueOn: null }),
  };
}

async function idsInOrder(rows: Locator): Promise<string[]> {
  return rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-request') ?? ''));
}

async function expectCardsAndStrip(cardOf: (id: string) => Locator, strip: Locator, ids: Five): Promise<void> {
  await expect(cardOf(ids.late).getByTestId('request-due')).toHaveText('2 days overdue');
  await expect(cardOf(ids.late).getByTestId('request-due')).toHaveAttribute('data-tone', 'overdue');
  await expect(cardOf(ids.tomorrow).getByTestId('request-due')).toHaveText('Due tomorrow');
  await expect(cardOf(ids.tomorrow).getByTestId('request-due')).toHaveAttribute('data-tone', 'soon');
  await expect(cardOf(ids.later).getByTestId('request-due')).toHaveAttribute('data-tone', 'later');
  await expect(cardOf(ids.later).getByTestId('request-due')).toHaveText(/^Due \d{1,2} \S+ \d{4}$/);
  // Done is never late, though its date has passed: the date, and no urgency.
  await expect(cardOf(ids.doneLate).getByTestId('request-due')).toHaveAttribute('data-tone', 'none');
  await expect(cardOf(ids.doneLate).getByTestId('request-due')).not.toContainText('overdue');
  await expect(cardOf(ids.undated).getByTestId('request-due')).toHaveText('No due date');

  const rows = strip.getByTestId('coming-up-row');
  await expect(rows).toHaveCount(3);
  expect(await idsInOrder(rows)).toEqual([ids.late, ids.tomorrow, ids.later]);
  await expect(strip.getByTestId('coming-up-summary')).toHaveText('1 overdue · 1 due in the next 7 days · 1 open without a due date');
  await expect(strip.locator(`[data-request="${ids.late}"]`)).toHaveAttribute('data-tone', 'overdue');
}

test('a production reads how near each due date is, and Coming up leads with what is late', async ({ context, page }) => {
  const w = await workshopIn(context, 'due-member');
  const ids = await fiveRequests(w);
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  const strip = page.getByTestId('coming-up');
  // On Tailor Requests it is one line at the head of the Requests tab (preview36 has the cards straight under the tabs); it opens.
  await expect(strip).not.toHaveAttribute('open');
  await page.getByTestId('coming-up-open').click();
  await expect(strip).toHaveAttribute('open', '');
  await expectCardsAndStrip((id) => page.locator(`[data-testid="request-card"][data-request="${id}"]`), strip, ids);
  // Across every workshop, each row names the workshop it went to.
  await expect(strip.locator(`[data-request="${ids.late}"] small`)).toContainText(w.vendorName);

  // The request itself keeps the date and says how late it is.
  await strip.locator(`[data-request="${ids.late}"] a`).click();
  await expect(page.getByTestId('request-view')).toHaveAttribute('data-request', ids.late);
  await expect(page.getByTestId('request-view-due')).toHaveText(/^Due \d{1,2} \S+ \d{4} · 2 days overdue$/);
  await expect(page.getByTestId('request-view-due')).toHaveAttribute('data-tone', 'overdue');
  // Marked done, it stops being late — on the request and on the strip, which no longer lists it.
  await page.getByTestId('request-view-status').selectOption('done');
  await expect(page.getByTestId('request-view-due')).toHaveAttribute('data-tone', 'none');
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId('coming-up-row')).toHaveCount(2);
  await expect(page.locator(`[data-testid="coming-up-row"][data-request="${ids.late}"]`)).toHaveCount(0);
});

test('the workshop’s inbox has the same Coming up, without its own name on every row', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'due-desk');
  try {
    const ids = await fiveRequests(desk);
    await desk.shop.goto('/tailor');
    await expect(desk.shop.getByTestId('desk-inbox')).toHaveAttribute('data-phase', 'ready');
    const strip = desk.shop.getByTestId('coming-up');
    await expectCardsAndStrip((id) => desk.shop.locator(`[data-testid="request-card"][data-request="${id}"]`), strip, ids);
    await expect(strip.locator(`[data-request="${ids.late}"] small`)).not.toContainText(desk.vendorName);
    await strip.locator(`[data-request="${ids.tomorrow}"] a`).click();
    await expect(desk.shop.getByTestId('request-view')).toHaveAttribute('data-request', ids.tomorrow);
    await expect(desk.shop.getByTestId('request-view-due')).toHaveText(/^Due \d{1,2} \S+ \d{4} · tomorrow$/);
  } finally {
    await desk.shopContext.close();
  }
});

test('with nothing dated and open, there is no Coming up — and none before the requests are read', async ({ context, page }) => {
  const w = await workshopIn(context, 'due-none');
  await insertRequest(w, { subject: 'Cape — hem', status: 'done', dueOn: localDay(-5) });
  await insertRequest(w, { subject: 'Trousers — two pairs', status: 'new', dueOn: null });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/tailor-requests', async (route) => { await held; await route.continue(); });
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'loading');
  await expect(page.getByTestId('coming-up')).toHaveCount(0);
  release();
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  await expect(page.locator('[data-testid="request-card"]')).toHaveCount(2);
  await expect(page.getByTestId('coming-up')).toHaveCount(0);
});
