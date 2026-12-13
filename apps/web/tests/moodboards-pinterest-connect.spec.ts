/**
 * Pinterest connect, end to end against tests/fake-sources.mts: its OAuth
 * page redirects straight back with a code, and its API serves boards, pins
 * and Get Pin. The browser never reaches the real Pinterest (a pin's picture
 * address is refused in the test); the API reaches the fake through
 * PINTEREST_API_BASE and MOODBOARD_FETCH_TEST_ORIGIN.
 *
 * Pins are SHOWN, never copied — Pinterest's rules for apps forbid keeping
 * them — so a pin offers "Open on Pinterest" and "Copy link", and no Add.
 */
import { expect, test, type Page } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { boardsNow, seedBoard } from './moodboard-helpers';
import { FAKE_SOURCES_ORIGIN } from './ports';

async function openPinterestTab(page: Page): Promise<void> {
  await page.goto('/moodboards?view=pinterest');
  await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');
}

async function connect(page: Page): Promise<void> {
  await openPinterestTab(page);
  await page.getByTestId('pinterest-connect').click();
  await expect(page).toHaveURL(/\/moodboards\?pinterest=connected/);
  await expect(page.getByTestId('pinterest-outcome')).toHaveText('Pinterest is connected.');
  await expect(page.getByTestId('pinterest-username')).toHaveText('Connected as fake_costume_maker');
}

test.describe('Pinterest connect', () => {
  test('connect through the fake, browse boards and pins, copy a pin\'s link, nothing stored, disconnect', async ({ page, context }) => {
    const org = await seedOrg('pinterest-connect');
    await seedBoard(org, 'From my Pinterest');
    await useSession(context, org);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route('https://i.pinimg.com/**', (r) => r.abort());
    await connect(page);

    const boards = page.getByTestId('pinterest-board');
    await expect(boards).toHaveCount(1);
    await expect(boards).toHaveText('Coats and capes · 2 pins');
    await page.getByTestId('pinterest-boards-more').click();
    await expect(boards).toHaveCount(2);
    await page.getByTestId('pinterest-filter').fill('hats');
    await expect(boards).toHaveCount(1);
    await expect(boards).toHaveText('Hats · 1 pin');
    await page.getByTestId('pinterest-filter').fill('');

    await page.locator('[data-testid="pinterest-board"][data-board-id="81001"]').click();
    const pins = page.getByTestId('pinterest-pin');
    await expect(pins).toHaveCount(2);
    const tile = page.locator('[data-testid="pinterest-pin"][data-pin-id="8100102"]');
    await expect(tile.getByTestId('pinterest-pin-open')).toHaveAttribute('href', 'https://www.pinterest.com/pin/8100102/');
    await expect(tile.locator('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
    await tile.getByTestId('pinterest-pin-copy').click();
    await expect(tile.getByTestId('pinterest-pin-copy')).toHaveText('Link copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://www.pinterest.com/pin/8100102/');
    await expect(tile.getByTestId('pinterest-pin-add')).toHaveCount(0);

    const board = (await boardsNow(page)).find((b) => b.name === 'From my Pinterest');
    expect(board?.name).toBe('From my Pinterest');
    expect(board?.images).toEqual([]);

    await page.getByTestId('pinterest-disconnect').click();
    await expect(page.getByTestId('pinterest-not-connected')).toBeVisible();
  });

  test('Pinterest\'s refusals are shown as states, never as an empty grid', async ({ page, context }) => {
    const org = await seedOrg('pinterest-states');
    await seedBoard(org, 'States board');
    await useSession(context, org);
    await connect(page);
    await expect(page.getByTestId('pinterest-board')).toHaveCount(1);

    await page.request.get(`${FAKE_SOURCES_ORIGIN}/__fake/next/403`);
    await page.locator('[data-testid="pinterest-board"][data-board-id="81001"]').click();
    await expect(page.getByTestId('pinterest-problem')).toHaveText("Pinterest doesn't let this app read that board yet. Boards you own still work.");
    await expect(page.getByTestId('pinterest-pin')).toHaveCount(0);

    await page.getByTestId('pinterest-back').click();
    await page.request.get(`${FAKE_SOURCES_ORIGIN}/__fake/next/429`);
    await page.getByTestId('pinterest-boards-more').click();
    await expect(page.getByTestId('pinterest-problem')).toHaveText('Pinterest is limiting requests - try again in a minute.');
  });
});
