/**
 * THE ORDERS BOARD MOVES CARDS — by dragging, and by "Move to…" for a keyboard
 * or a phone — on the workshop's desk and on Tailor Requests.
 *
 * A move is only real once the server holds it, so each test asks the database
 * for the request's status by its id, and reloads the board to see the card
 * where the server says it is. And the opposite: when the save is refused, the
 * card goes back to its column and the refusal is said — the board never shows
 * a status the server does not hold.
 *
 * Cards are found by `data-request` (the card) or `data-board-item` (its
 * draggable wrapper) — ids, never positions.
 */
import { expect, test } from '@playwright/test';

import { insertRequest, setupDesk, withSql, workshopIn } from './desk-session';

async function statusInDb(id: string): Promise<string | undefined> {
  return withSql(async (sql) => (await sql<{ status: string }[]>`select status from tailor_requests where id = ${id}`)[0]?.status);
}

test('the workshop drags a card from New to Quoted: the column, the tile and the database all say Quoted', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'board-drag');
  try {
    const moving = await insertRequest(desk, { subject: 'Greatcoat — full make', status: 'new', dueOn: null });
    const staying = await insertRequest(desk, { subject: 'Waistcoat — fitting pins', status: 'new', dueOn: null });
    const shop = desk.shop;
    await shop.goto('/tailor/orders');
    await expect(shop.getByTestId('desk-board')).toHaveAttribute('data-phase', 'ready');
    await expect(shop.getByTestId('desk-col-new').locator('[data-testid="request-card"]')).toHaveCount(2);
    await expect(shop.getByTestId('desk-kpi-quoted').locator('dd')).toHaveText('0');

    await shop.locator(`[data-board-item="${moving}"]`).dragTo(shop.getByTestId('desk-col-quoted'));
    await expect(shop.getByTestId('desk-col-quoted').locator(`[data-request="${moving}"]`)).toHaveCount(1);
    await expect(shop.getByTestId('desk-col-new').locator(`[data-request="${moving}"]`)).toHaveCount(0);
    await expect(shop.getByTestId('desk-col-new').locator(`[data-request="${staying}"]`)).toHaveCount(1);
    // The tile is the server's count, read again after the move.
    await expect(shop.getByTestId('desk-kpi-quoted').locator('dd')).toHaveText('1');
    await expect.poll(() => statusInDb(moving)).toBe('quoted');
    expect(await statusInDb(staying)).toBe('new');

    await shop.reload();
    await expect(shop.getByTestId('desk-board')).toHaveAttribute('data-phase', 'ready');
    await expect(shop.getByTestId('desk-col-quoted').locator(`[data-request="${moving}"]`)).toHaveCount(1);
  } finally {
    await desk.shopContext.close();
  }
});

test('a production moves a card with “Move to…”, no dragging, and the tiles follow', async ({ context, page }) => {
  const w = await workshopIn(context, 'board-keys');
  const id = await insertRequest(w, { subject: 'Evening gown — full make', status: 'in_progress', dueOn: null });
  await page.goto('/tailor-requests?tab=requests');
  await page.getByTestId('trq-tab-board').click();
  await expect(page.getByTestId('trq-board')).toHaveAttribute('data-phase', 'ready');
  await expect(page.getByTestId('trq-col-in_progress').locator(`[data-request="${id}"]`)).toHaveCount(1);
  await expect(page.getByTestId('trq-kpi-done').locator('dd')).toHaveText('0');

  const move = page.locator(`[data-board-item="${id}"]`).getByTestId('board-move');
  // It offers the other three, never the column the card is already in.
  await expect(move.locator('option')).toHaveText(['Move to…', 'New', 'Quoted', 'Done']);
  await move.selectOption('done');
  await expect(page.getByTestId('trq-col-done').locator(`[data-request="${id}"]`)).toHaveCount(1);
  await expect(page.getByTestId('trq-col-in_progress').locator(`[data-request="${id}"]`)).toHaveCount(0);
  await expect(page.getByTestId('trq-kpi-done').locator('dd')).toHaveText('1');
  await expect(page.getByTestId('trq-kpi-in_progress').locator('dd')).toHaveText('0');
  await expect.poll(() => statusInDb(id)).toBe('done');
});

test('a refused move puts the card back and says why — the board never shows what the server does not hold', async ({ browser, context }) => {
  const desk = await setupDesk(browser, context, 'board-refused');
  try {
    const id = await insertRequest(desk, { subject: 'Cape — hem', status: 'new', dueOn: null });
    const shop = desk.shop;
    await shop.route('**/api/tailor-desk/requests/**', (route) => (route.request().method() === 'PATCH'
      ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'the request changed while you were looking' }) })
      : route.continue()));
    await shop.goto('/tailor/orders');
    await expect(shop.getByTestId('desk-board')).toHaveAttribute('data-phase', 'ready');
    await shop.locator(`[data-board-item="${id}"]`).getByTestId('board-move').selectOption('quoted');
    await expect(shop.getByTestId('desk-board-error')).toHaveText('“Cape — hem” was not moved: the request changed while you were looking');
    await expect(shop.getByTestId('desk-col-new').locator(`[data-request="${id}"]`)).toHaveCount(1);
    await expect(shop.getByTestId('desk-col-quoted').locator(`[data-request="${id}"]`)).toHaveCount(0);
    expect(await statusInDb(id)).toBe('new');
  } finally {
    await desk.shopContext.close();
  }
});
