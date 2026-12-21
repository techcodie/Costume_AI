/**
 * NARROWING AN INBOX — by status (the tiles), by production (the chips) and by
 * words (the search) — on the workshop's desk and on Tailor Requests.
 *
 * Three requests over two productions. Each narrowing is checked by WHICH
 * cards remain, as a set of ids, and by "Showing N of M"; letting go of it
 * brings every card back. On the desk the status lives in the address
 * (`/tailor?status=quoted`), so it survives a reload; on Tailor Requests a tile
 * pressed while the board is open switches to the list it narrows.
 *
 * The search is typed a whole word at a time — never one character, which
 * proves nothing about a text field.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { insertRequest, setupDesk, withSql, workshopIn, type Workshop } from './desk-session';

interface Three { coat: string; vest: string; rain: string; monsoon: string }

async function threeRequests(w: Workshop): Promise<Three> {
  const monsoon = await withSql(async (sql) => {
    const [p] = await sql<{ id: string }[]>`insert into projects (org_id, title) values (${w.org.orgId}, 'Monsoon Unit') returning id`;
    return p?.id ?? '';
  });
  return {
    monsoon,
    coat: await insertRequest(w, { subject: 'Greatcoat — full make', status: 'quoted', dueOn: null, note: 'Charcoal wool, double-breasted.' }),
    vest: await insertRequest(w, { subject: 'Waistcoat — fitting pins', status: 'new', dueOn: null }),
    rain: await insertRequest(w, { subject: 'Raincoats to hire — six', status: 'new', dueOn: null, projectId: monsoon }),
  };
}

async function cardIds(page: Page, expected: number): Promise<string[]> {
  const cards = page.locator('.trq__grid [data-testid="request-card"]');
  await expect(cards).toHaveCount(expected);
  return (await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-request') ?? ''))).sort();
}

const sorted = (...ids: string[]): string[] => [...ids].sort();

async function searchFor(page: Page, words: string): Promise<Locator> {
  const box = page.getByTestId('request-search');
  await box.fill(words);
  await expect(box).toHaveValue(words);
  return box;
}

test('the workshop narrows its inbox by status, production and words — and the status is an address', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'filter-desk');
  try {
    const ids = await threeRequests(desk);
    const shop = desk.shop;
    await shop.goto('/tailor');
    await expect(shop.getByTestId('desk-inbox')).toHaveAttribute('data-phase', 'ready');
    expect(await cardIds(shop, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));
    await expect(shop.getByTestId('request-showing')).toHaveCount(0);

    // A tile opens the inbox at its status; the address carries it through a reload.
    await shop.getByTestId('desk-kpi-quoted-link').click();
    await expect(shop).toHaveURL(/\/tailor\?status=quoted$/);
    expect(await cardIds(shop, 1)).toEqual([ids.coat]);
    await expect(shop.getByTestId('desk-kpi-quoted-link')).toHaveAttribute('aria-current', 'true');
    await expect(shop.getByTestId('request-showing')).toContainText('Showing 1 of 3');
    await shop.reload();
    expect(await cardIds(shop, 1)).toEqual([ids.coat]);
    // Pressed again, it lets go.
    await shop.getByTestId('desk-kpi-quoted-link').click();
    await expect(shop).toHaveURL(/\/tailor$/);
    expect(await cardIds(shop, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));

    // Words: found in the subject — and in the note, which the card does not show.
    await searchFor(shop, 'raincoats');
    expect(await cardIds(shop, 1)).toEqual([ids.rain]);
    await searchFor(shop, 'double-breasted');
    expect(await cardIds(shop, 1)).toEqual([ids.coat]);
    await shop.getByTestId('request-clear').click();
    await expect(shop.getByTestId('request-search')).toHaveValue('');
    expect(await cardIds(shop, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));

    // A production, by its id; with a status, both must hold.
    await shop.locator(`[data-testid="request-production"][data-project="${ids.monsoon}"]`).click();
    expect(await cardIds(shop, 1)).toEqual([ids.rain]);
    await shop.locator(`[data-testid="request-production"][data-project="${desk.org.projectId}"]`).click();
    expect(await cardIds(shop, 2)).toEqual(sorted(ids.coat, ids.vest));
    await shop.getByTestId('desk-kpi-new-link').click();
    await expect(shop).toHaveURL(/\/tailor\?status=new$/);
    expect(await cardIds(shop, 1)).toEqual([ids.vest]);

    // Nothing matching is said, not shown as an empty inbox.
    await searchFor(shop, 'velvet cape');
    await expect(shop.getByTestId('desk-no-match')).toBeVisible();
    await expect(shop.getByTestId('desk-inbox-empty')).toHaveCount(0);
    await expect(shop.getByTestId('request-showing')).toContainText('Showing 0 of 3');
  } finally {
    await desk.shopContext.close();
  }
});

test('a production’s tiles narrow Tailor Requests, and pressing one on the board opens the list', async ({ context, page }) => {
  const w = await workshopIn(context, 'filter-member');
  const ids = await threeRequests(w);
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  expect(await cardIds(page, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));

  await page.getByTestId('trq-kpi-new-toggle').click();
  await expect(page.getByTestId('trq-kpi-new-toggle')).toHaveAttribute('aria-pressed', 'true');
  expect(await cardIds(page, 2)).toEqual(sorted(ids.vest, ids.rain));
  await searchFor(page, 'waistcoat');
  expect(await cardIds(page, 1)).toEqual([ids.vest]);
  await page.getByTestId('request-clear').click();
  await expect(page.getByTestId('trq-kpi-new-toggle')).toHaveAttribute('aria-pressed', 'false');
  expect(await cardIds(page, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));

  // On the board, a tile is a way back to the list, narrowed.
  await page.getByTestId('trq-tab-board').click();
  await expect(page.getByTestId('trq-board')).toHaveAttribute('data-phase', 'ready');
  await page.getByTestId('trq-kpi-done-toggle').click();
  await expect(page.getByTestId('trq-tab-requests')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trq-no-match')).toBeVisible();
  await expect(page.getByTestId('request-showing')).toContainText('Showing 0 of 3');
  await page.getByTestId('trq-kpi-done-toggle').click();
  expect(await cardIds(page, 3)).toEqual(sorted(ids.coat, ids.vest, ids.rain));
});

test('Tailor Requests has preview36’s head and three tabs; the Gallery asks whose, then opens that workshop’s catalogue', async ({ page, context }) => {
  const w = await workshopIn(context, 'trq-gallery');
  await page.goto('/tailor-requests?tab=requests');
  await expect(page.getByTestId('tailor-requests')).toHaveAttribute('data-phase', 'ready');
  // The head keeps its line; its title is left out because the page's head line already says Tailor Requests (named once).
  await expect(page.getByTestId('trq-head')).toContainText('Requests your team has sent to tailors');
  await expect(page.getByTestId('trq-head').getByRole('heading')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Tailor Requests$/i })).toHaveCount(1);
  await expect(page.getByRole('tablist', { name: 'Views' }).getByRole('tab')).toHaveText([/^Requests/, 'Gallery', 'Orders board']);

  await page.getByTestId('trq-tab-gallery').click();
  await expect(page.getByTestId('trq-tab-gallery')).toHaveAttribute('aria-selected', 'true');
  const pick = page.locator(`[data-testid="trq-gallery-workshop"][data-vendor="${w.vendorId}"]`);
  await expect(pick).toHaveText(w.vendorName);
  await pick.click();
  await expect(page).toHaveURL(new RegExp(`/tailor-requests\\?vendorId=${w.vendorId}&tab=gallery$`));
  await expect(page.getByTestId('trq-tab-gallery')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('trq-filter-vendor')).toContainText(w.vendorName);
  await expect(page.getByTestId('catalogue')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId('trq-gallery-pick')).toHaveCount(0);
});

