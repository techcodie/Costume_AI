/**
 * A CATALOGUE PIECE, LARGE — and "a piece like this", which starts a request
 * that names it.
 *
 * The lightbox walks the pieces the page is showing, in the page's own order
 * (read from the grid, by id), with buttons and with ← →; Escape closes it and
 * focus returns to the piece it was on. From a production's side it opens a
 * new request to the workshop with the piece named by id in the address; the
 * form finds the piece and starts the subject and note from it — and says so
 * when the piece no longer exists rather than naming nothing silently. On the
 * workshop's own desk there is nothing to ask itself for.
 */
import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { setupDesk, withSql, workshopIn, type Workshop } from './desk-session';

async function addPiece(w: Workshop, p: { title: string; category: string; year: number; consumption?: string; priceMinor?: number }): Promise<string> {
  return withSql(async (sql) => {
    const [row] = await sql<{ id: string }[]>`
      insert into library_items (org_id, library, vendor_id, title, category, year, consumption, price_minor, currency, created_by)
      values (${w.org.orgId}, 'vendor_work', ${w.vendorId}, ${p.title}, ${p.category}, ${p.year}, ${p.consumption ?? null},
        ${p.priceMinor ?? null}, ${p.priceMinor === undefined ? null : 'INR'}, ${w.org.userId}::uuid)
      returning id`;
    return row?.id ?? '';
  });
}

/** The pieces in the order the grid shows them, by id — read once the grid holds all `n`. */
async function gridOrder(page: Page, n: number): Promise<string[]> {
  const cards = page.getByTestId('catalogue-piece');
  await expect(cards).toHaveCount(n);
  return cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-piece') ?? ''));
}

test('the lightbox walks the pieces shown, by buttons and arrows, and hands focus back on Escape', async ({ context, page }) => {
  const w = await workshopIn(context, 'lightbox-walk');
  await addPiece(w, { title: 'Battle-worn greatcoat', category: 'Coat', year: 2024, consumption: '4.5 m wool', priceMinor: 4_600_000 });
  await addPiece(w, { title: 'Day dress', category: 'Dress', year: 2020 });
  await addPiece(w, { title: 'Officer tunic', category: 'Military', year: 2023 });
  // The filter chips are the workshop's own category tags, as a member files them on its profile.
  await withSql((sql) => sql`insert into vendor_tags (org_id, vendor_id, tag, kind, created_by)
    values (${w.org.orgId}, ${w.vendorId}, 'Dress', 'category', ${w.org.userId}::uuid)`);
  await page.goto(`/vendors/${w.vendorId}`);
  await expect(page.getByTestId('catalogue')).toHaveAttribute('data-phase', 'ready');
  const order = await gridOrder(page, 3);
  const [first, second, third] = order;
  if (first === undefined || second === undefined || third === undefined) throw new Error('impossible: three pieces counted');

  await page.locator(`[data-testid="catalogue-piece-open"][data-piece="${first}"]`).click();
  const box = page.getByTestId('piece-lightbox');
  await expect(box).toHaveAttribute('data-piece', first);
  await expect(page.getByTestId('piece-close')).toBeFocused();
  await expect(page.getByTestId('piece-prev')).toBeDisabled();
  await page.getByTestId('piece-next').click();
  await expect(box).toHaveAttribute('data-piece', second);
  await page.keyboard.press('ArrowRight');
  await expect(box).toHaveAttribute('data-piece', third);
  await expect(page.getByTestId('piece-next')).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(box).toHaveAttribute('data-piece', second);
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(page.locator(`[data-testid="catalogue-piece-open"][data-piece="${second}"]`)).toBeFocused();

  // With a category chosen, the lightbox walks only what is shown: one piece, nowhere to go.
  await page.locator('[data-testid="catalogue-filter"][data-filter="Dress"]').click();
  await gridOrder(page, 1);
  await page.getByTestId('catalogue-piece-open').click();
  await expect(box).toBeVisible();
  await expect(page.getByTestId('piece-prev')).toBeDisabled();
  await expect(page.getByTestId('piece-next')).toBeDisabled();
  // The backdrop closes it too.
  await page.getByTestId('piece-lightbox-backdrop').click({ position: { x: 5, y: 5 } });
  await expect(box).toHaveCount(0);
});

test('“a piece like this” opens a request that names the piece, by id — and says so when it is gone', async ({ context, page }) => {
  const w = await workshopIn(context, 'lightbox-ask');
  const coat = await addPiece(w, { title: 'Battle-worn greatcoat', category: 'Coat', year: 2024, consumption: '4.5 m wool', priceMinor: 4_600_000 });
  await page.goto(`/vendors/${w.vendorId}`);
  await gridOrder(page, 1);
  await page.locator(`[data-testid="catalogue-piece-open"][data-piece="${coat}"]`).click();
  await expect(page.getByTestId('piece-lightbox')).toContainText('₹46,000');
  await page.getByTestId('piece-ask').click();
  await expect(page).toHaveURL(new RegExp(`/tailor-requests\\?vendorId=${w.vendorId}&new=1&like=${coat}$`));

  await expect(page.getByTestId('new-request-like')).toHaveAttribute('data-piece', coat);
  await expect(page.getByTestId('new-request-subject')).toHaveValue('A piece like your Battle-worn greatcoat');
  await expect(page.getByTestId('new-request-note')).toHaveValue(
    'Like “Battle-worn greatcoat” from your catalogue (Coat, 2024).\nConsumption then: 4.5 m wool.');
  // The designer finishes the note, and it is the note that is sent.
  await page.getByTestId('new-request-note').press('End');
  await page.getByTestId('new-request-note').pressSequentially('\nTwo copies, one aged harder.');
  await page.getByTestId('new-request-send').click();
  await expect(page).toHaveURL(/\/tailor-requests\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('request-view-subject')).toHaveText('A piece like your Battle-worn greatcoat');
  await expect(page.getByTestId('request-message').first()).toContainText('Two copies, one aged harder.');

  // A piece that is not in the catalogue is said to be gone, and nothing is filled in for it.
  await page.goto(`/tailor-requests?vendorId=${w.vendorId}&new=1&like=${randomUUID()}`);
  await expect(page.getByTestId('new-request-like')).toHaveAttribute('data-state', 'gone');
  await expect(page.getByTestId('new-request-subject')).toHaveValue('');
});

test('on the workshop’s own gallery the lightbox opens, with nothing to ask itself for', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'lightbox-desk');
  try {
    const coat = await addPiece(desk, { title: 'Battle-worn greatcoat', category: 'Coat', year: 2024 });
    await desk.shop.goto('/tailor/gallery');
    await gridOrder(desk.shop, 1);
    await desk.shop.locator(`[data-testid="catalogue-piece-open"][data-piece="${coat}"]`).click();
    await expect(desk.shop.getByTestId('piece-lightbox')).toHaveAttribute('data-piece', coat);
    await expect(desk.shop.getByTestId('piece-ask')).toHaveCount(0);
  } finally {
    await desk.shopContext.close();
  }
});
