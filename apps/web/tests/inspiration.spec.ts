/**
 * preview36 PHASE 4: THE INSPIRATION BOARD, a tab of Content Types (D18's
 * recommendation: both kept, as two tabs of one page).
 *
 * What is asserted: a link is saved with its caption and category and the
 * site it is on, read from its host; a new category becomes a filter with its
 * count; the site and category filters and the search narrow to exactly the
 * matching cards; a YouTube video plays in place only when asked; a link that
 * is not a web address is refused in words; all of it is saved for the team —
 * a second browser context reads it (Update 5, Prompt 4) — and an item can be
 * removed. The YouTube hosts are answered here, so the
 * suite never reaches the network.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';

test('links saved by site and category, filtered and searched, kept, played in place and removed', async ({ page, context, browser }) => {
  const org = await seedOrg('insp');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>player</title>' }));

  // The board opens first, as preview36 draws Content Types; the formats are its second tab, and back again.
  await page.goto('/content');
  await expect(page.getByTestId('content-tab-inspiration')).toHaveAttribute('aria-current', 'page');
  await page.getByTestId('content-tab-types').click();
  await expect(page).toHaveURL(/\/content\?tab=types$/);
  await page.getByTestId('content-tab-inspiration').click();
  await expect(page).toHaveURL(/\/content$/);
  await expect(page.getByTestId('inspiration-empty')).toBeVisible();

  // Not a web address: refused, nothing saved.
  await page.getByTestId('inspiration-link').pressSequentially('javascript:alert(1)');
  await page.getByTestId('inspiration-add').click();
  await expect(page.getByTestId('inspiration-problem')).toHaveText('That is not a web address.');
  await expect(page.getByTestId('inspiration-item')).toHaveCount(0);

  const link = page.getByTestId('inspiration-link');
  await link.fill('');
  await link.pressSequentially('https://www.youtube.com/watch?v=AbCdEfGhIjK');
  await page.getByTestId('inspiration-caption').pressSequentially('Pleating a saree for screen');
  await page.getByTestId('inspiration-category').selectOption('Draping & construction');
  await page.getByTestId('inspiration-add').click();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(1);

  await link.pressSequentially('instagram.com/p/angarkha-cut');
  await page.getByTestId('inspiration-caption').pressSequentially('Angarkha cut, step by step');
  await page.getByTestId('inspiration-new-category').pressSequentially('Bridal reels');
  await page.getByTestId('inspiration-add').click();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(2);

  // The site is read from the host, not from the caption.
  await expect(page.locator('[data-testid="inspiration-item"][data-platform="YouTube"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="inspiration-item"][data-platform="Instagram"]')).toContainText('Angarkha cut, step by step');
  await expect(page.locator('[data-testid="inspiration-filter"][data-category="Bridal reels"]')).toContainText('1');

  await page.locator('[data-testid="inspiration-platform"][data-platform="Instagram"]').click();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(1);
  await page.locator('[data-testid="inspiration-platform"][data-platform="All"]').click();
  await page.getByTestId('inspiration-search').pressSequentially('saree');
  await expect(page.getByTestId('inspiration-item')).toHaveCount(1);
  await expect(page.getByTestId('inspiration-item')).toContainText('Pleating a saree for screen');

  const video = page.locator('[data-testid="inspiration-item"][data-platform="YouTube"]');
  await expect(video.getByTestId('youtube-player')).toHaveCount(0);
  await video.getByTestId('youtube-play').click();
  await expect(video.getByTestId('youtube-player')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/AbCdEfGhIjK?autoplay=1');

  await page.reload();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(2);
  // Saved for the team: a second browser context, with nothing in its own storage, reads both, and the new category.
  const other = await browser.newContext();
  try {
    await useSession(other, org);
    const second = await other.newPage();
    await second.goto('/content?tab=inspiration');
    await expect(second.getByTestId('inspiration-item')).toHaveCount(2);
    await expect(second.locator('[data-testid="inspiration-filter"][data-category="Bridal reels"]')).toContainText('1');
  } finally {
    await other.close();
  }
  const instagram = page.locator('[data-testid="inspiration-item"][data-platform="Instagram"]');
  await expect(instagram.getByRole('link', { name: 'Open link ↗' })).toHaveAttribute('href', 'https://instagram.com/p/angarkha-cut');
  await instagram.getByTestId('inspiration-remove').click();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('inspiration-item')).toHaveCount(1);
  await expect(page.locator('[data-testid="inspiration-item"][data-platform="YouTube"]')).toHaveCount(1);
});
