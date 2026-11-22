/**
 * COSTUME AI RESEARCH — the search of what you keep (preview36 phase 7), and
 * the answer written from it (Update 5, Prompt 10a).
 *
 * What is asserted: a question finds a saved link and a research note (rows
 * seeded here) and a knowledge base article (saved for the team), each by its
 * own key, with how many of the question's words it holds, the closest first;
 * an inspiration item that holds none is not found; the list says no AI chose
 * or wrote it; "Write an answer" gives paragraphs whose every citation chip
 * links to one of the sources it was written from, under the line naming the
 * model and how many sources; saving with an answer saves the answer under that
 * line; a question nothing matches says the library does not answer it and
 * offers no answer button; the month's budget used stops an answer with the
 * renewal date; and the Menu bar reaches the page.
 *
 * The text model is the FAKE (playwright.config pins LLM_PROVIDER=fake), so the
 * label reads "Written by the FAKE provider (no model ran) …".
 */
import { expect, test } from '@playwright/test';

import { STARTER_TERMS } from '../../api/src/knowledge/starter-terms';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { seedKnowledge } from './record-helpers';

/*
 * THE FIXTURE'S PREMISE: none of these words is in a starter glossary term, so
 * everything the question finds was seeded here. Checked, not assumed: if a
 * term ever gains one of them, this fails here, naming it, rather than as a
 * count that is off by one further down.
 */
const WORDS = ['tarpaulin', 'oilcloth', 'dockworker', 'zeppelin'];

test('a question finds what you keep; an answer is written from it, every citation a link to its source', async ({ page, context }) => {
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

  await seedKnowledge(page, 'knowledge-base', {
    folders: [{ id: 'f-1', name: 'Fitting days', category: '' }],
    articles: [{ id: 'a-1', folderId: 'f-1', title: 'Oilcloth through a long shoot', tags: '', body: 'Buy double; it cracks when folded.' }],
  });
  await seedKnowledge(page, 'inspiration', { items: [
    { id: 'i-1', url: 'https://example.com/harbour', caption: 'Harbour crews', category: 'Period', platform: 'Other', fileId: '' },
  ] });
  await page.goto('/research');

  const point = (key: string) => page.locator(`[data-testid="research-point"][data-source="${key}"]`);
  const question = page.getByTestId('research-question');
  await question.pressSequentially('Tarpaulin or oilcloth for dockworkers?');
  await page.getByTestId('research-search').click();

  await expect(page.getByTestId('research-no-ai')).toContainText('No AI chose or wrote this list.');
  await expect(page.getByTestId('research-point')).toHaveCount(3);
  await expect(page.getByTestId('research-count')).toHaveText('3 things you keep match, the closest first.');
  await expect(point(`link:${linkId}`)).toContainText('3 of your 3 words');
  await expect(point(`note:${noteId}`)).toContainText('3 of your 3 words');
  await expect(point('kb:a-1')).toContainText('1 of your 3 words');
  await expect(point('insp:i-1')).toHaveCount(0);
  // The closest first: the one-word match comes after both three-word matches.
  const order = await page.getByTestId('research-point').evaluateAll((els) => els.map((e) => e.getAttribute('data-source')));
  expect(order).toHaveLength(3);
  expect(order.indexOf('kb:a-1')).toBe(2);
  // Each links to where it lives.
  await expect(point(`link:${linkId}`).getByRole('link')).toHaveAttribute('href', 'https://notes.example/capes');
  await expect(point('kb:a-1').getByRole('link')).toHaveAttribute('href', '/designer/articles?folder=f-1&article=a-1');
  await expect(page.getByTestId('research-web-google')).toHaveAttribute('href', `https://www.google.com/search?q=${encodeURIComponent('Tarpaulin or oilcloth for dockworkers?')}`);

  // Save before any answer: a new folder, tags typed key by key, "research" first, and "No AI wrote this".
  await expect(page.getByTestId('research-folder')).toHaveValue('__new');
  await page.getByTestId('research-tags').pressSequentially('docks, period');
  await page.getByTestId('research-save').click();
  const open = page.getByTestId('research-saved-open');
  await expect(open).toBeVisible();
  await expect(page.getByTestId('research-point')).toHaveCount(3);
  const href = (await open.getAttribute('href')) ?? '';
  const folderId = new URL(href, 'http://x').searchParams.get('folder') ?? '';
  expect(folderId).not.toBe('');
  expect(folderId).not.toBe('f-1');

  // The answer: written from the three sources, every chip one of them, each a link to it.
  await page.getByTestId('research-write').click();
  await expect(page.getByTestId('research-answer-by')).toHaveText('Written by the FAKE provider (no model ran) from 3 of your sources');
  await expect(page.getByTestId('research-answer-source')).toHaveCount(3);
  const paragraphs = page.getByTestId('research-answer-paragraph');
  await expect(paragraphs).toHaveCount(2);
  const chips = page.getByTestId('research-cite');
  await expect(chips).toHaveCount(2);
  const written = await page.getByTestId('research-answer-source').evaluateAll((els) => els.map((e) => e.getAttribute('data-source')));
  expect(written).toHaveLength(3);
  const cited = await chips.evaluateAll((els) => els.map((e) => e.getAttribute('data-source')));
  expect(cited).toHaveLength(2);
  for (const c of cited) expect(written).toContain(c);
  // Each chip goes where its source lives: the first two sources are the two three-word matches.
  for (const c of cited) {
    const expected = c === `link:${linkId}` ? 'https://notes.example/capes' : '/designer/research';
    await expect(page.locator(`[data-testid="research-cite"][data-source="${c}"]`)).toHaveAttribute('href', expected);
  }

  // Saving now saves the answer, under its line.
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toBeVisible();
  await page.getByTestId('research-saved-open').click();
  await expect(page.getByTestId('kb-article-read')).toBeVisible();
  await expect(page.getByTestId('kb-article-body-text')).toContainText('Written by the FAKE provider (no model ran) from 3 of your sources.');
  await page.goto(`/designer/articles?folder=${folderId}`);
  await expect(page.getByTestId('kb-article')).toHaveCount(2);

  // A question nothing matches: the library does not answer it, and there is nothing to write from.
  await page.goto('/research');
  await question.pressSequentially('Zeppelin');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-nothing')).toHaveText('Nothing you keep matches “Zeppelin”, so your library does not answer this.');
  await expect(page.getByTestId('research-point')).toHaveCount(0);
  await expect(page.getByTestId('research-write')).toHaveCount(0);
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

test('a month whose AI budget is used stops an answer, and says when it renews', async ({ page, context }) => {
  const org = await seedOrg('research-budget');
  await useSession(context, org);
  await withOwner(async (sql) => {
    await sql`insert into saved_articles (org_id, title, url, created_by)
      values (${org.orgId}, 'Oilcloth capes', 'https://notes.example/oilcloth', ${org.userId}::uuid)`;
    await sql`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${org.orgId}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${org.userId}::uuid)`;
  });
  await page.goto('/research');
  await page.getByTestId('research-question').pressSequentially('oilcloth');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-point')).toHaveCount(1);
  await page.getByTestId('research-write').click();
  await expect(page.getByTestId('research-budget-used')).toHaveText(/^This month’s research budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
  await expect(page.getByTestId('research-answer')).toHaveCount(0);
});
