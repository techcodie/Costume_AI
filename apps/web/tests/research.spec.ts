/**
 * preview36 PHASE 7: COSTUME AI RESEARCH — a search of what you keep.
 *
 * What is asserted: a question finds a saved link and a research note (rows
 * seeded here) and a knowledge base article (kept in this browser), each by
 * its own key, with how many of the question's words it holds, most first; an
 * inspiration item that holds none is not found; the page says no AI wrote
 * it, and the AI button is disabled; a question nothing matches gets no
 * answer, and one with no words worth matching says so; saving makes a
 * knowledge base article in a new folder, which a second save goes to again
 * (remembered by id, not made twice); and the Menu bar reaches the page.
 */
import { expect, test } from '@playwright/test';

import { STARTER_TERMS } from '../lib/costume-glossary';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { keep } from './preview-helpers';

/*
 * THE FIXTURE'S PREMISE: none of these words is in a starter glossary term, so
 * everything the question finds was seeded here. Checked, not assumed: if a
 * term ever gains one of them, this fails here, naming it, rather than as a
 * count that is off by one further down.
 */
const WORDS = ['tarpaulin', 'oilcloth', 'dockworker', 'zeppelin'];

test('a question finds what you keep, each with its source; no AI wrote it; saving goes to one folder', async ({ page, context }) => {
  for (const w of WORDS) {
    const holders = STARTER_TERMS.filter((t) => `${t.term} ${t.definition} ${t.onSet} ${t.detail}`.toLowerCase().includes(w));
    expect(holders.map((t) => t.key), `starter terms holding "${w}"`).toEqual([]);
  }

  const org = await seedOrg('research');
  await useSession(context, org);
  const { linkId, noteId } = await withOwner(async (sql) => {
    const [link] = await sql<{ id: string }[]>`insert into saved_articles (org_id, title, url, note, created_by)
      values (${org.orgId}, 'Tarpaulin capes for dockworkers', 'https://notes.example/capes', 'Oilcloth weathers fast under rain bars', ${org.userId}::uuid) returning id`;
    const [note] = await sql<{ id: string }[]>`insert into research_notes (org_id, title, body, created_by)
      values (${org.orgId}, 'Dockworkers, 1920s', 'Tarpaulin and oilcloth, patched at the shoulder', ${org.userId}::uuid) returning id`;
    return { linkId: link?.id ?? '', noteId: note?.id ?? '' };
  });
  expect(linkId).not.toBe('');
  expect(noteId).not.toBe('');

  await page.goto('/research');
  await keep(page, `org:${org.orgId}:knowledge-base`, {
    folders: [{ id: 'f-1', name: 'Fitting days', category: '', updatedAt: '2026-11-18T10:00:00.000Z' }],
    articles: [{ id: 'a-1', folderId: 'f-1', title: 'Oilcloth through a long shoot', tags: '', body: 'Buy double; it cracks when folded.', updatedAt: '2026-11-18T10:00:00.000Z' }],
  });
  await keep(page, `org:${org.orgId}:inspiration`, [
    { id: 'i-1', url: 'https://example.com/harbour', caption: 'Harbour crews', category: 'Period', platform: 'Other', fileId: '', addedAt: '2026-11-18T10:00:00.000Z' },
  ]);
  await page.reload();

  const point = (key: string) => page.locator(`[data-testid="research-point"][data-source="${key}"]`);
  const question = page.getByTestId('research-question');
  await question.pressSequentially('Tarpaulin or oilcloth for dockworkers?');
  await page.getByTestId('research-search').click();

  await expect(page.getByTestId('research-no-ai')).toContainText('No AI wrote any of this.');
  await expect(page.getByTestId('research-point')).toHaveCount(3);
  await expect(page.getByTestId('research-count')).toHaveText('3 things you keep match, most of your words first.');
  await expect(point(`link:${linkId}`)).toContainText('3 of your 3 words');
  await expect(point(`note:${noteId}`)).toContainText('3 of your 3 words');
  await expect(point('kb:a-1')).toContainText('1 of your 3 words');
  await expect(point('insp:i-1')).toHaveCount(0);
  // Most words first: the one-word match comes after both three-word matches.
  const order = await page.getByTestId('research-point').evaluateAll((els) => els.map((e) => e.getAttribute('data-source')));
  expect(order).toHaveLength(3);
  expect(order.indexOf('kb:a-1')).toBe(2);
  // Each links to where it lives.
  await expect(point(`link:${linkId}`).getByRole('link')).toHaveAttribute('href', 'https://notes.example/capes');
  await expect(point('kb:a-1').getByRole('link')).toHaveAttribute('href', '/designer/articles?folder=f-1&article=a-1');
  await expect(page.getByTestId('research-ai').getByRole('button')).toBeDisabled();
  await expect(page.getByTestId('research-web-google')).toHaveAttribute('href', `https://www.google.com/search?q=${encodeURIComponent('Tarpaulin or oilcloth for dockworkers?')}`);

  // Save: a new folder, with the tags typed key by key, "research" first.
  await expect(page.getByTestId('research-folder')).toHaveValue('__new');
  await page.getByTestId('research-tags').pressSequentially('docks, period');
  await page.getByTestId('research-save').click();
  const open = page.getByTestId('research-saved-open');
  await expect(open).toBeVisible();
  // The results are as they stood when asked: the save does not find itself.
  await expect(page.getByTestId('research-point')).toHaveCount(3);
  const href = (await open.getAttribute('href')) ?? '';
  const folderId = new URL(href, 'http://x').searchParams.get('folder') ?? '';
  expect(folderId).not.toBe('');
  expect(folderId).not.toBe('f-1');
  await open.click();
  await expect(page.getByTestId('kb-article-read')).toBeVisible();
  await expect(page.getByTestId('kb-article-read').locator('.know__article-title')).toHaveText('Tarpaulin or oilcloth for dockworkers?');
  await expect(page.getByTestId('kb-article-read').locator('.know__tags li')).toHaveText(['research', 'docks', 'period']);
  await expect(page.getByTestId('kb-article-body-text')).toContainText('No AI wrote this.');

  // A second save goes to the same folder, chosen by its id; no second folder is
  // made. The first save is now found too: four things hold "oilcloth".
  await page.goto('/research');
  await question.pressSequentially('oilcloth');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-point')).toHaveCount(4);
  await expect(page.getByTestId('research-folder')).toHaveValue(folderId);
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toBeVisible();
  await page.goto('/designer/articles');
  await expect(page.getByTestId('kb-folder')).toHaveCount(2);
  await page.goto(`/designer/articles?folder=${folderId}`);
  await expect(page.getByTestId('kb-article')).toHaveCount(2);

  // A question nothing matches gets no answer; one with no words worth matching says so.
  await page.goto('/research');
  await question.pressSequentially('Zeppelin');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-nothing')).toBeVisible();
  await expect(page.getByTestId('research-point')).toHaveCount(0);
  await expect(page.getByTestId('research-save')).toHaveCount(0);
  await question.fill('');
  await question.pressSequentially('what is it?');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-no-words')).toBeVisible();

  // The Menu bar reaches it.
  await page.goto('/designer');
  await page.getByTestId('workspace-ai-research').click();
  await expect(page).toHaveURL(/\/research$/);
  await expect(page.getByTestId('research')).toBeVisible();
});
