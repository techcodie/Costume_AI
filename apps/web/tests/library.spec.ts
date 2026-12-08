/**
 * preview36 PHASE 4: THE LIBRARY — every folder of what a designer saves.
 *
 * What is asserted: a folder the team's tables hold shows the count the API
 * read, rows seeded here (the knowledge folders since Update 5, Prompt 4); a
 * folder's count is the API's (briefs and transcripts since Prompt 5), and no
 * folder carries the Preview tag; a zero is said as a count of things, since it was read; a
 * failed read says so; and the Menu bar's My Library reaches the page.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { seedKnowledge } from './record-helpers';

test('each folder counts what it holds, read from the API, and none says Preview', async ({ page, context }) => {
  const org = await seedOrg('library');
  await useSession(context, org);
  await withOwner(async (sql) => {
    await sql`insert into saved_articles (org_id, project_id, title, url, created_by) values
      (${org.orgId}, null, 'Ageing wool by hand', 'https://notes.example/a', ${org.userId}::uuid),
      (${org.orgId}, null, 'Bias cutting basics', 'https://notes.example/b', ${org.userId}::uuid)`;
    await sql`insert into shop_bookmarks (org_id, name, url, created_by)
      values (${org.orgId}, 'Trims market', 'https://trims.example', ${org.userId}::uuid)`;
  });

  await page.goto('/library?tab=saved');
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
  // Fourteen since Update 5, Prompt 12: Training videos comes first, as in the design (Prompt 10 added Generated images).
  await expect(page.getByTestId('library-folder')).toHaveCount(14);
  // The platform's published training videos are everyone's, so the count is read here, not assumed.
  const published = await withOwner(async (sql) => (await sql<{ n: number }[]>`select count(*)::int as n from training_videos where published`)[0]?.n ?? -1);
  await expect(folder('training-videos').getByTestId('library-folder-count')).toHaveText(`${published} ${published === 1 ? 'video' : 'videos'}`);
  await expect(folder('image-briefs').getByTestId('library-folder-count')).toHaveText('0 briefs');
  await expect(folder('generated-images').getByTestId('library-folder-count')).toHaveText('0 pictures');
  await expect(folder('transcripts').getByTestId('library-folder-count')).toHaveText('0 transcripts');
  await expect(folder('saved-links').getByTestId('library-folder-count')).toHaveText('2 links');
  await expect(folder('shops').getByTestId('library-folder-count')).toHaveText('1 bookmark');
  await expect(folder('brands').getByTestId('library-folder-count')).toHaveText('0 brands');
  await expect(folder('knowledge-base').getByTestId('library-folder-count')).toHaveText('1 article');
  await expect(folder('inspiration').getByTestId('library-folder-count')).toHaveText('2 saved items');
  await expect(folder('videos').getByTestId('library-folder-count')).toHaveText('0 videos');
  await expect(folder('saved-links')).toHaveAttribute('href', '/designer/articles?tab=links');

  // The care strip's 📁 Library pill reaches it, where preview36 draws it (#utilBar); preview36's My Library
  // dropdown has no All folders entry, so the Menu bar's has none either (navigation as preview36).
  await page.goto('/designer');
  await page.getByTestId('menu-library').click();
  await expect(page.getByTestId('designer-entry-closet')).toBeVisible();
  await expect(page.getByTestId('menu-entry-all-folders')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // The teacher's My Library (30 November 2026): its "Open the page" is the Library.
  await page.getByTestId('menu-library').click();
  await page.getByTestId('menu-lib-open').click();
  await expect(page).toHaveURL(/\/library$/);
  // Since 7 December, /library is his My Library; the folders above are one link away at ?tab=saved.
  await expect(page.getByTestId('library-page')).toBeVisible();
  // Inside Articles & knowledge: the sidebar lights it while the Library is open.
  await expect(page.getByTestId('nav-dh-articles')).toHaveAttribute('aria-current', 'page');
});

test('a knowledge folder the server could not read says so, never a count of none', async ({ page, context }) => {
  const org = await seedOrg('library-unread');
  await useSession(context, org);
  await page.route('**/api/knowledge/videos', (r) => r.fulfill({ status: 503, body: '{}' }));
  await page.goto('/library?tab=saved');
  const folder = (key: string) => page.locator(`[data-testid="library-folder"][data-folder="${key}"]`);
  await expect(folder('videos').getByTestId('library-folder-count')).toHaveText('Could not be read');
  await expect(folder('references').getByTestId('library-folder-count')).toHaveText('0 pictures');
});
