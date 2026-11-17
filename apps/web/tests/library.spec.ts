/**
 * preview36 PHASE 4: THE LIBRARY — every folder of what a designer saves.
 *
 * What is asserted: a folder the team's tables hold shows the count the API
 * read, rows seeded here; a folder kept in this browser counts what is kept,
 * and only those carry the Preview tag; a zero is said as a count of things,
 * since it was read; and the Menu bar's My Library reaches the page.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keep } from './preview-helpers';

test('each folder counts what it holds, read from the API or from this browser, and only kept folders say Preview', async ({ page, context }) => {
  const org = await seedOrg('library');
  await useSession(context, org);
  await withOwner(async (sql) => {
    await sql`insert into saved_articles (org_id, project_id, title, url, created_by) values
      (${org.orgId}, null, 'Ageing wool by hand', 'https://notes.example/a', ${org.userId}::uuid),
      (${org.orgId}, null, 'Bias cutting basics', 'https://notes.example/b', ${org.userId}::uuid)`;
    await sql`insert into shop_bookmarks (org_id, name, url, created_by)
      values (${org.orgId}, 'Trims market', 'https://trims.example', ${org.userId}::uuid)`;
  });

  await page.goto('/library');
  await keep(page, `org:${org.orgId}:knowledge-base`, {
    folders: [{ id: 'f-1', name: 'Fitting days', category: '', updatedAt: '2026-11-16T10:00:00.000Z' }],
    articles: [{ id: 'a-1', folderId: 'f-1', title: 'How we run a fitting', tags: '', body: '', updatedAt: '2026-11-16T10:00:00.000Z' }],
  });
  await keep(page, `org:${org.orgId}:inspiration`, [
    { id: 'i-1', url: 'https://www.instagram.com/p/x', caption: 'Reel', category: 'Styling', platform: 'Instagram', fileId: '', addedAt: '2026-11-16T10:00:00.000Z' },
    { id: 'i-2', url: 'https://example.com/y', caption: 'Page', category: 'Other', platform: 'Other', fileId: '', addedAt: '2026-11-16T10:00:00.000Z' },
  ]);
  await page.reload();

  const folder = (key: string) => page.locator(`[data-testid="library-folder"][data-folder="${key}"]`);
  // Twelve since Phase 7: Image briefs and Transcripts, what the Image workspace and Video transcription keep.
  await expect(page.getByTestId('library-folder')).toHaveCount(12);
  await expect(folder('image-briefs').getByTestId('library-folder-count')).toHaveText('0 briefs, kept in this browser');
  await expect(folder('transcripts').getByTestId('library-folder-count')).toHaveText('0 transcripts, kept in this browser');
  await expect(folder('saved-links').getByTestId('library-folder-count')).toHaveText('2 links');
  await expect(folder('shops').getByTestId('library-folder-count')).toHaveText('1 bookmark');
  await expect(folder('brands').getByTestId('library-folder-count')).toHaveText('0 brands');
  await expect(folder('knowledge-base').getByTestId('library-folder-count')).toHaveText('1 article, kept in this browser');
  await expect(folder('inspiration').getByTestId('library-folder-count')).toHaveText('2 saved items, kept in this browser');
  await expect(folder('saved-links')).toHaveAttribute('href', '/designer/articles?tab=links');
  // The Preview tag is on the folders kept in this browser, and only those.
  await expect(folder('knowledge-base').locator('.pvw__tag')).toHaveCount(1);
  await expect(folder('saved-links').locator('.pvw__tag')).toHaveCount(0);

  // The Menu bar's My Library reaches it.
  await page.goto('/designer');
  await page.getByTestId('menu-library').click();
  await page.getByTestId('menu-entry-all-folders').click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByTestId('library')).toBeVisible();
});
