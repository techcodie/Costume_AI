/**
 * Stock photos against tests/fake-sources.mts's Pexels endpoints: search,
 * add to a board, and the photographer's credit kept on the card.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { boardsNow, seedBoard } from './moodboard-helpers';

test.describe('stock photos', () => {
  test('search, add with the credit visible, and an honest empty state', async ({ page, context }) => {
    const org = await seedOrg('stock');
    await seedBoard(org, 'Stock board');
    await useSession(context, org);
    await page.goto('/moodboards?view=stock');
    await expect(page.getByTestId('moodboards-page')).toHaveAttribute('data-hydrated', 'true');

    await page.getByTestId('stock-query').fill('velvet cape');
    await page.getByTestId('stock-search').click();
    const tiles = page.getByTestId('stock-photo');
    await expect(tiles).toHaveCount(2);
    const tile = page.locator('[data-testid="stock-photo"][data-photo-id="9002"]');
    await expect(tile.getByTestId('stock-credit')).toHaveText('Photo by Fake Photographer on Pexels');
    await expect(tile.getByTestId('stock-pexels-link')).toHaveAttribute('href', 'https://www.pexels.com/photo/velvet-cape-9002/');
    await tile.getByTestId('stock-add').click();
    await tile.getByTestId('stock-add-confirm').click();
    await expect(tile.getByTestId('stock-added')).toHaveText('Added to the board.');

    const stored = (await boardsNow(page)).find((b) => b.name === 'Stock board')?.images ?? [];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ sourceKind: 'stock', sourceAuthor: 'Fake Photographer' });

    await page.getByTestId('moodboards-view-boards').click();
    await expect(page.locator('[data-board-name="Stock board"]').getByTestId('moodboards-stock-credit'))
      .toHaveText('Photo by Fake Photographer on Pexels');

    await page.getByTestId('moodboards-view-stock').click();
    await page.getByTestId('stock-query').fill('nothing');
    await page.getByTestId('stock-search').click();
    await expect(page.getByTestId('stock-empty')).toHaveText('No photos for nothing');
  });
});
