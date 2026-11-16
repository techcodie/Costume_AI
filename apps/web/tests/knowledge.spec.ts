/**
 * preview36 PHASE 4: ARTICLES & KNOWLEDGE — its seven tabs, the knowledge
 * base, the costume glossary, videos and references.
 *
 * What is asserted, and why it is the claim worth checking:
 *
 *   - the seven tabs are preview36's, in its order, and the two that were
 *     pages of their own (e-commerce, brands) carry the same strip;
 *   - a folder and an article are opened by their ids in the address, and an
 *     article is kept, edited, found by a word in its body and deleted;
 *   - the starter glossary is every term once (two were in both of the
 *     design's lists), a category filters to exactly its terms, and a note
 *     and a picture are held against the term's key across a reload;
 *   - a YouTube link plays in place through youtube-nocookie, only when asked.
 *
 * Text is typed key by key: these fields are saved as they are typed. The
 * YouTube hosts are answered here, so the suite never reaches the network.
 */
import { expect, test } from '@playwright/test';

import { STARTER_TERMS } from '../lib/costume-glossary';
import { KNOWLEDGE_TABS } from '../lib/designer-nav';
import { GLOSSARY } from '../lib/glossary';
import { seedOrg, useSession } from './fixtures';
import { png } from './moodboard-helpers';

test('the seven tabs, in preview36’s order; e-commerce and brands are their own pages, with the same strip', async ({ page, context }) => {
  const org = await seedOrg('know-tabs');
  await useSession(context, org);
  expect(KNOWLEDGE_TABS.map((t) => t.label)).toEqual([
    'Knowledge base', 'Saved links', 'E-commerce bookmarks', 'Favourite brands', 'Glossary', 'Videos', 'References',
  ]);
  for (const t of KNOWLEDGE_TABS) {
    await page.goto(t.href);
    await expect(page.getByTestId(`articles-tab-${t.key}`), t.key).toHaveAttribute('aria-current', 'page');
  }
});

test('the knowledge base: a folder, an article written in it, edited, found by a word, and deleted', async ({ page, context }) => {
  const org = await seedOrg('know-kb');
  await useSession(context, org);
  await page.goto('/designer/articles');
  await expect(page.getByTestId('kb-empty')).toBeVisible();

  await page.getByTestId('kb-new-folder').click();
  await page.getByTestId('kb-folder-name').pressSequentially('Fitting days');
  await page.getByTestId('kb-folder-category').pressSequentially('Process');
  await page.getByTestId('kb-folder-create').click();
  await expect(page.getByTestId('kb-folder')).toHaveCount(1);
  const folderId = await page.getByTestId('kb-folder').getAttribute('data-folder') ?? '';
  expect(folderId).toMatch(/.+/);
  await page.locator(`[data-testid="kb-folder"][data-folder="${folderId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`\\?folder=${folderId}$`));

  await page.getByTestId('kb-new-article').click();
  await page.getByTestId('kb-article-title').pressSequentially('How we run a fitting');
  await page.getByTestId('kb-article-body').pressSequentially('Confirm measurements the day before.');
  await page.getByTestId('kb-article-tags').pressSequentially('fitting, process');
  await page.getByTestId('kb-article-save').click();
  await expect(page.getByTestId('kb-article')).toHaveCount(1);
  const articleId = await page.getByTestId('kb-article').getAttribute('data-article') ?? '';
  expect(articleId).toMatch(/.+/);
  await page.locator(`[data-testid="kb-article"][data-article="${articleId}"]`).click();
  await expect(page.getByTestId('kb-article-body-text')).toHaveText('Confirm measurements the day before.');

  await page.getByTestId('kb-edit').click();
  const body = page.getByTestId('kb-edit-body');
  await body.fill('');
  await body.pressSequentially('Confirm measurements the day before. Keep three toiles ready.');
  await page.getByTestId('kb-edit-save').click();
  await expect(page.getByTestId('kb-article-body-text')).toHaveText('Confirm measurements the day before. Keep three toiles ready.');

  // Kept in this browser, and found by a word that is only in its body.
  await page.goto('/designer/articles');
  await page.getByTestId('kb-search').pressSequentially('toiles');
  await expect(page.getByTestId('kb-hit')).toHaveCount(1);
  await expect(page.locator(`[data-testid="kb-hit"][data-article="${articleId}"]`)).toContainText('How we run a fitting');

  await page.goto(`/designer/articles?folder=${folderId}&article=${articleId}`);
  await page.getByTestId('kb-delete').click();
  await page.getByTestId('kb-delete-confirm').click();
  await expect(page).toHaveURL(new RegExp(`\\?folder=${folderId}$`));
  await expect(page.getByTestId('kb-folder-empty')).toBeVisible();
});

test('the glossary: every starter term once, a category, a note and a picture held by the term’s key, and a term of your own', async ({ page, context }) => {
  const org = await seedOrg('know-gl');
  await useSession(context, org);
  // Non-vacuous: the design's two lists hold 45 rows, two of them the same terms twice.
  expect(STARTER_TERMS.length).toBe(43);
  expect(new Set(STARTER_TERMS.map((t) => t.key)).size).toBe(STARTER_TERMS.length);

  await page.goto('/designer/articles?tab=glossary');
  await expect(page.getByTestId('costume-term')).toHaveCount(STARTER_TERMS.length);
  await expect(page.locator('[data-testid="costume-term"][data-term="s:zardozi"]')).toHaveCount(1);
  // The product's own words are still on the tab.
  await expect(page.getByTestId('glossary-term')).toHaveCount(GLOSSARY.length);

  const embroidery = STARTER_TERMS.filter((t) => t.category === 'Embroidery').length;
  expect(embroidery).toBeGreaterThan(0);
  await page.locator('[data-testid="glossary-category"][data-category="Embroidery"]').click();
  await expect(page.getByTestId('costume-term')).toHaveCount(embroidery);

  await page.locator('[data-testid="costume-term"][data-term="s:zardozi"]').click();
  await expect(page.getByTestId('glossary-term-view')).toHaveAttribute('data-term', 's:zardozi');
  const notes = page.getByTestId('glossary-notes');
  await notes.pressSequentially('Real zari from the Surat supplier.');
  await expect(notes).toHaveValue('Real zari from the Surat supplier.');
  await page.getByTestId('glossary-picture-add').setInputFiles({ name: 'zari.png', mimeType: 'image/png', buffer: png(6, 6, [200, 160, 40]) });
  await expect(page.getByTestId('glossary-picture')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('glossary-notes')).toHaveValue('Real zari from the Surat supplier.');
  await expect(page.getByTestId('glossary-picture')).toHaveCount(1);

  await page.goto('/designer/articles?tab=glossary');
  await page.getByTestId('glossary-add').click();
  await page.getByTestId('glossary-form-term').pressSequentially('Kantha');
  await page.getByTestId('glossary-form-category').pressSequentially('Embroidery');
  await page.getByTestId('glossary-form-definition').pressSequentially('Running-stitch embroidery from Bengal.');
  await page.getByTestId('glossary-form-save').click();
  await expect(page.getByTestId('costume-term')).toHaveCount(STARTER_TERMS.length + 1);
  const own = page.locator('[data-testid="costume-term"][data-term^="o:"]');
  await expect(own).toHaveCount(1);
  await expect(own).toContainText('Kantha');
});

test('a video in a folder plays in place through youtube-nocookie, only when asked; a reference keeps its picture', async ({ page, context }) => {
  const org = await seedOrg('know-media');
  await useSession(context, org);
  await page.route('https://img.youtube.com/**', (r) => r.abort());
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>player</title>' }));

  await page.goto('/designer/articles?tab=videos');
  await expect(page.getByTestId('videos-empty')).toBeVisible();
  await page.getByTestId('videos-folder-name').pressSequentially('Draping');
  await page.getByTestId('videos-folder-create').click();
  await expect(page.getByTestId('videos-folder')).toHaveCount(1);
  const folderId = await page.getByTestId('videos-folder').getAttribute('data-folder') ?? '';
  expect(folderId).toMatch(/.+/);
  await page.locator(`[data-testid="videos-folder"][data-folder="${folderId}"]`).click();

  await page.getByTestId('videos-add').click();
  await page.getByTestId('videos-form-title').pressSequentially('Saree pleats for screen');
  // Not a web address: refused in words, and nothing saved.
  await page.getByTestId('videos-form-url').pressSequentially('javascript:alert(1)');
  await page.getByTestId('videos-form-save').click();
  await expect(page.getByTestId('videos-form')).toContainText('That link is not a web address.');
  await expect(page.getByTestId('video')).toHaveCount(0);

  await page.getByTestId('videos-form-url').fill('');
  await page.getByTestId('videos-form-url').pressSequentially('https://youtu.be/AbCdEfGhIjK');
  await page.getByTestId('videos-form-save').click();
  const video = page.getByTestId('video');
  await expect(video).toHaveCount(1);
  await expect(video.getByTestId('youtube-player')).toHaveCount(0);
  await video.getByTestId('youtube-play').click();
  await expect(video.getByTestId('youtube-player')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/AbCdEfGhIjK?autoplay=1');

  await page.goto('/designer/articles?tab=refs');
  await expect(page.getByTestId('references-empty')).toBeVisible();
  await page.getByTestId('references-title').pressSequentially('Monsoon colour story');
  await page.getByTestId('references-file').setInputFiles({ name: 'monsoon.png', mimeType: 'image/png', buffer: png(6, 6, [40, 90, 120]) });
  await page.getByTestId('references-save').click();
  await expect(page.getByTestId('reference')).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('img', { name: 'Monsoon colour story' })).toBeVisible();
});
