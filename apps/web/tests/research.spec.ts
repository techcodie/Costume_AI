/**
 * COSTUME AI RESEARCH — the search of what you keep (preview36 phase 7), the
 * answer written from it (Update 5, Prompt 10a), and the panel in the Menu
 * bar's centre with its tag tray and Save & tag (Prompt 13a).
 *
 * What is asserted: a question finds a saved link and a research note (rows
 * seeded here) and a knowledge base article (saved for the team), each by its
 * own key, with how many of the question's words it holds, the closest first;
 * an inspiration item that holds none is not found; the list says no AI chose
 * or wrote it; "Write an answer" gives paragraphs whose every citation chip
 * links to one of the sources it was written from, under the line naming the
 * model and how many sources; Save & tag refuses without a tag (the HTML's
 * rule) and opens the tray; the tray lists the left menu, the top menus and
 * every production, searchable; a save lands in the person's Costume AI
 * Research folder with the answer under its line; a question nothing matches
 * says the library does not answer it; the month's budget used stops an
 * answer with the renewal date.
 *
 * And the panel: the Menu bar's centre pill opens it UNDER the menu, on the
 * same page; Enter runs the question; the chips are the HTML's four examples
 * until you have asked, then your own; a save tagged to a production makes its
 * profile read "Research · 1", which leads to the article; a page tag shows on
 * that page's guide band.
 *
 * The text model is the FAKE (playwright.config pins LLM_PROVIDER=fake), so the
 * label reads "Written by the FAKE provider (no model ran) …".
 */
import { expect, test, type Page } from '@playwright/test';

import { STARTER_TERMS } from '../../api/src/knowledge/starter-terms';
import { RESEARCH_EXAMPLES } from '../lib/research';
import { pageReady, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';
import { seedKnowledge } from './record-helpers';

/*
 * THE FIXTURE'S PREMISE: none of these words is in a starter glossary term, so
 * everything the question finds was seeded here. Checked, not assumed: if a
 * term ever gains one of them, this fails here, naming it, rather than as a
 * count that is off by one further down.
 */
const WORDS = ['tarpaulin', 'oilcloth', 'dockworker', 'zeppelin'];

const point = (page: Page, key: string) => page.locator(`[data-testid="research-point"][data-source="${key}"]`);
const trayEntry = (page: Page, place: string) => page.locator(`[data-testid="research-tray-entry"][data-place="${place}"]`);

test('a question finds what you keep; an answer is written from it; Save & tag needs a tag and files it', async ({ page, context }) => {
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
  await pageReady(page);
  await expect(page.getByTestId('research-panel')).toHaveAttribute('data-mode', 'page');

  const question = page.getByTestId('research-question');
  await question.pressSequentially('Tarpaulin or oilcloth for dockworkers?');
  await page.getByTestId('research-search').click();

  await expect(page.getByTestId('research-no-ai')).toContainText('No AI chose or wrote this list.');
  await expect(page.getByTestId('research-point')).toHaveCount(3);
  await expect(page.getByTestId('research-count')).toHaveText('3 things you keep match, the closest first.');
  await expect(point(page, `link:${linkId}`)).toContainText('3 of your 3 words');
  await expect(point(page, `note:${noteId}`)).toContainText('3 of your 3 words');
  await expect(point(page, 'kb:a-1')).toContainText('1 of your 3 words');
  await expect(point(page, 'insp:i-1')).toHaveCount(0);
  // The closest first: the one-word match comes after both three-word matches.
  const order = await page.getByTestId('research-point').evaluateAll((els) => els.map((e) => e.getAttribute('data-source')));
  expect(order).toHaveLength(3);
  expect(order.indexOf('kb:a-1')).toBe(2);
  await expect(point(page, `link:${linkId}`).getByRole('link')).toHaveAttribute('href', 'https://notes.example/capes');
  await expect(point(page, 'kb:a-1').getByRole('link')).toHaveAttribute('href', '/designer/articles?folder=f-1&article=a-1');
  // 📚 Citations is on, as the HTML starts it: the citation list names all three, and switches off.
  await expect(page.getByTestId('research-citation')).toHaveCount(3);
  await page.getByTestId('research-cite-toggle').click();
  await expect(page.getByTestId('research-citations')).toHaveCount(0);
  await page.getByTestId('research-cite-toggle').click();
  await expect(page.getByTestId('research-citation')).toHaveCount(3);
  // 🌐 Web sources is off, as the HTML starts it, and shows the searches when switched on.
  await expect(page.getByTestId('research-web')).toHaveCount(0);
  await page.getByTestId('research-web-toggle').click();
  await expect(page.getByTestId('research-web-google')).toHaveAttribute('href', `https://www.google.com/search?q=${encodeURIComponent('Tarpaulin or oilcloth for dockworkers?')}`);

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
  for (const c of cited) {
    const expected = c === `link:${linkId}` ? 'https://notes.example/capes' : '/designer/research';
    await expect(page.locator(`[data-testid="research-cite"][data-source="${c}"]`)).toHaveAttribute('href', expected);
  }

  // Save & tag with no tag: refused, as the HTML refuses it, and the tray opens.
  await expect(page.getByTestId('research-tray')).toHaveCount(0);
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-notice')).toHaveText('Pick where to tag it — choose menus or projects in the Tag tray.');
  await expect(page.getByTestId('research-tray')).toBeVisible();
  await expect(page.getByTestId('research-saved')).toHaveCount(0);

  // The tray: the left menu, the top menus and the production, then searched key by key.
  const groups = page.getByTestId('research-tray-group');
  await expect(groups).toHaveCount(3);
  await expect(page.locator('[data-testid="research-tray-group"][data-group="Left menu"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="research-tray-group"][data-group="Top menus"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="research-tray-group"][data-group="Projects"]')).toHaveCount(1);
  await expect(trayEntry(page, 'menu:projects')).toHaveText('Projects');
  await expect(trayEntry(page, 'menu:dh-closet')).toHaveText('My Library › Closet');
  await expect(trayEntry(page, `project:${org.projectId}`)).toHaveText('research Feature');
  await page.getByTestId('research-tray-search').pressSequentially('closet');
  await expect(page.getByTestId('research-tray-entry')).toHaveCount(1);
  await trayEntry(page, 'menu:dh-closet').click();
  await expect(trayEntry(page, 'menu:dh-closet')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('research-tray-search').fill('');
  await trayEntry(page, `project:${org.projectId}`).click();
  await expect(page.getByTestId('research-tag-pill')).toHaveCount(2);
  await expect(page.getByTestId('research-tag-toggle')).toHaveText('🏷 Tag · 2');
  await expect(page.getByTestId('research-save')).toHaveText('🏷 Save & tag (2)');

  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toContainText('Saved to Knowledge base · tagged to 2 places.');
  // Twice is once: the same result saved again finds the article already there.
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toContainText('tagged to 2 places.');
  const saved = await withOwner((sql) => sql<{ title: string; tags: string[]; folder: string; n: number }[]>`
    select a.title, a.tags, f.name as folder, (select count(*)::int from research_tags t where t.article_id = a.id) as n
    from kb_articles a join kb_folders f on f.id = a.folder_id
    where a.org_id = ${org.orgId}::uuid and a.title = 'Tarpaulin or oilcloth for dockworkers?'`);
  expect(saved).toHaveLength(1);
  expect(saved[0]?.folder).toBe('Costume AI Research');
  expect(saved[0]?.tags).toEqual(['research', 'Closet', 'research Feature']);
  expect(saved[0]?.n).toBe(2);

  await page.getByTestId('research-saved-open').click();
  await expect(page.getByTestId('kb-article-read')).toBeVisible();
  await expect(page.getByTestId('kb-article-body-text')).toContainText('Written by the FAKE provider (no model ran) from 3 of your sources.');
  await expect(page.getByTestId('kb-article-body-text')).toContainText('Tagged to: My Library › Closet, research Feature');

  // A question nothing matches: the library does not answer it, the web searches show, and there is nothing to write from.
  await page.goto('/research');
  await pageReady(page);
  await question.pressSequentially('Zeppelin');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-nothing')).toHaveText('Nothing you keep matches “Zeppelin”, so your library does not answer this.');
  await expect(page.getByTestId('research-point')).toHaveCount(0);
  await expect(page.getByTestId('research-write')).toHaveCount(0);
  await expect(page.getByTestId('research-web-google')).toBeVisible();
  await question.fill('');
  await question.pressSequentially('what is it?');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-no-words')).toBeVisible();
});

test('the bar’s Costume AI Research opens his box under the menu and asks the Research page; a production tag reads "Research · 1" on its profile', async ({ page, context }) => {
  const org = await seedOrg('research-panel');
  await useSession(context, org);
  await withOwner((sql) => sql`insert into saved_articles (org_id, title, url, created_by)
    values (${org.orgId}, 'Selvedge denim for mill workers', 'https://notes.example/selvedge', ${org.userId}::uuid)`);

  // D30: nothing asked yet, so the HTML's four examples, labelled Examples.
  await page.goto('/research');
  const chips = page.getByTestId('research-chip');
  await expect(page.getByTestId('research-chips')).toHaveAttribute('data-chips', 'examples');
  await expect(page.getByTestId('research-chips')).toContainText('Examples');
  await expect(chips).toHaveCount(RESEARCH_EXAMPLES.length);

  // The teacher's box (30 November 2026): under the menu, on the same page — not a new page.
  await page.goto('/designer');
  await pageReady(page);
  const pill = page.getByTestId('workspace-ai-research');
  await expect(pill).toHaveText(/Costume AI Research/);
  await expect(pill).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('research-composer')).toHaveCount(0);
  await pill.click();
  const box = page.getByTestId('research-composer');
  await expect(box).toBeVisible();
  await expect(pill).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(/\/designer$/);
  const bar = await page.getByTestId('menubar').boundingBox();
  const under = await box.boundingBox();
  expect(bar, 'the Menu bar has no box').not.toBeNull();
  expect(under, 'the box has no box').not.toBeNull();
  expect((under?.y ?? -1) + 1).toBeGreaterThanOrEqual((bar?.y ?? 0) + (bar?.height ?? 0));

  // Its Research asks the Research page, which answers from the knowledge base.
  await box.locator('textarea').pressSequentially('selvedge denim');
  await page.getByTestId('research-composer-run').click();
  await expect(page).toHaveURL(/\/research\?q=selvedge(\+|%20)denim$/);
  await expect(page.getByTestId('research-point')).toHaveCount(1);
  // Now the chips are your own question.
  await expect(page.getByTestId('research-chips')).toHaveAttribute('data-chips', 'recent');
  await expect(chips).toHaveCount(1);
  await expect(chips).toHaveText('selvedge denim');

  // Tag it to the production and to a page, and save.
  await page.getByTestId('research-tag-toggle').click();
  await trayEntry(page, `project:${org.projectId}`).click();
  await trayEntry(page, 'menu:characters').click();
  await page.getByTestId('research-save').click();
  await expect(page.getByTestId('research-saved')).toContainText('tagged to 2 places.');

  // The production's profile reads Research · 1, and it leads to the article. The tag heads the production's
  // tabs (Team here); its first page is the teacher's project view since 2 December 2026.
  await page.goto(`/projects/${org.projectId}/team`);
  const research = page.getByTestId('project-research');
  await expect(research).toHaveText('Research · 1');
  await research.click();
  await expect(page.getByTestId('kb-research')).toBeVisible();
  await expect(page.getByTestId('kb-research-article')).toHaveCount(1);
  await expect(page.getByTestId('kb-research-article')).toContainText('selvedge denim');

  // The page tag shows on that page's guide band.
  await page.goto('/characters');
  await expect(page.getByTestId('section-guide-research')).toHaveText('🏷 Research · 1');
  // (Characters draws the teacher's own head, so the tag sits under its crumbs rather than on a band.)
  await expect(page.getByTestId('page-research')).toHaveAttribute('data-research', 'tagged');
  // And a page with nothing tagged shows nothing there, once the band has asked.
  await page.goto('/vendors');
  await expect(page.getByTestId('section-guide')).toBeVisible();
  await expect(page.getByTestId('section-guide')).toHaveAttribute('data-research', 'none');
  await expect(page.getByTestId('section-guide-research')).toHaveCount(0);

  // The chips remember across pages: Research opens with your question.
  await page.goto('/research');
  await expect(page.getByTestId('research-chips')).toHaveAttribute('data-chips', 'recent');
  await expect(page.getByTestId('research-chip')).toHaveText('selvedge denim');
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
  await pageReady(page);
  await page.getByTestId('research-question').pressSequentially('oilcloth');
  await page.getByTestId('research-search').click();
  await expect(page.getByTestId('research-point')).toHaveCount(1);
  await page.getByTestId('research-write').click();
  await expect(page.getByTestId('research-budget-used')).toHaveText(/^This month’s research budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
  await expect(page.getByTestId('research-answer')).toHaveCount(0);
});
