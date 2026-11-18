/**
 * preview36 PHASE 4: THE LIBRARY — every folder of what a designer saves.
 *
 * What is asserted: a folder the team's tables hold shows the count the API
 * read, rows seeded here (the knowledge folders since Update 5, Prompt 4); a
 * folder still kept in this browser counts what is kept, and only those carry
 * the Preview tag; a zero is said as a count of things, since it was read; a
 * failed read says so; and the Menu bar's My Library reaches the page.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { seedKnowledge } from './record-helpers';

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
  await seedKnowledge(page, 'knowledge-base', {
    folders: [{ id: 'f-1', name: 'Fitting days', category: '' }],
    articles: [{ id: 'a-1', folderId: 'f-1', title: 'How we run a fitting', tags: '', body: '' }],
  });
  await seedKnowledge(page, 'inspiration', { items: [
    { id: 'i-1', url: 'https://www.instagram.com/p/x', caption: 'Reel', category: 'Styling', platform: 'Instagram', fileId: '' },
    { id: 'i-2', url: 'https://example.com/y', caption: 'Page', category: 'Other', platform: 'Other', fileId: '' },
  ] });
  await page.reload();

  const folder = (key: string) => page.locator(`[data-testid="library-folder"][data-folder="${key}"]`);
  // Twelve since Phase 7: Image briefs and Transcripts, what the Image workspace and Video transcription keep.
  await expect(page.getByTestId('library-folder')).toHaveCount(12);
  await expect(folder('image-briefs').getByTestId('library-folder-count')).toHaveText('0 briefs, kept in this browser');
  await expect(folder('transcripts').getByTestId('library-folder-count')).toHaveText('0 transcripts, kept in this browser');
  await expect(folder('saved-links').getByTestId('library-folder-count')).toHaveText('2 links');
  await expect(folder('shops').getByTestId('library-folder-count')).toHaveText('1 bookmark');
  await expect(folder('brands').getByTestId('library-folder-count')).toHaveText('0 brands');
  await expect(folder('knowledge-base').getByTestId('library-folder-count')).toHaveText('1 article');
  await expect(folder('inspiration').getByTestId('library-folder-count')).toHaveText('2 saved items');
  await expect(folder('videos').getByTestId('library-folder-count')).toHaveText('0 videos');
  await expect(folder('saved-links')).toHaveAttribute('href', '/designer/articles?tab=links');
  // The Preview tag is on the folders still kept in this browser, and only those.
  await expect(folder('image-briefs').locator('.pvw__tag')).toHaveCount(1);
  await expect(folder('knowledge-base').locator('.pvw__tag')).toHaveCount(0);
  await expect(folder('saved-links').locator('.pvw__tag')).toHaveCount(0);

  // The Menu bar's My Library reaches it.
  await page.goto('/designer');
  await page.getByTestId('menu-library').click();
  await page.getByTestId('menu-entry-all-folders').click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByTestId('library')).toBeVisible();
});

test('a knowledge folder the server could not read says so, never a count of none', async ({ page, context }) => {
  const org = await seedOrg('library-unread');
  await useSession(context, org);
  await page.route('**/api/knowledge/videos', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.goto('/library');
  const folder = (key: string) => page.locator(`[data-testid="library-folder"][data-folder="${key}"]`);
  await expect(folder('videos').getByTestId('library-folder-count')).toHaveText('Could not be read');
  await expect(folder('references').getByTestId('library-folder-count')).toHaveText('0 pictures');
});
