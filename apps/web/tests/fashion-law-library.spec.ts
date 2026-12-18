/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): THE LAW LIBRARY TAB AND THE CHAPTER READER.
 *
 * Everything is checked against the library's own index, read through the page's proxy in the test, so a count or a
 * list on the page is compared with what the library holds rather than with a number typed here. Rows are found by
 * identity — a book by its id, a chapter by its code, an answer by its id — never by where they sit.
 *
 * Who wrote an answer: this suite's API runs the FAKE text provider (playwright.config.ts LLM_PROVIDER), which
 * answers as a model named "the FAKE provider (no model ran)". The library's own text is reached the way it is in
 * production when no model may write: the month's AI budget set to nothing.
 */
import { readFile } from 'node:fs/promises';

import { expect, test, type Locator, type Page } from '@playwright/test';

import type { ChapterRead, IndexBook, LawStateRead, LibraryIndex } from '../lib/fashion-law/contract';
import { LAW_CATEGORIES, LAW_DEFAULT_QUESTIONS, LAW_BOOK_QUESTIONS } from '../lib/fashion-law/design-data';
import { pageReady, type Seeded, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

const FAKE_MODEL = 'the FAKE provider (no model ran)';

async function openLibrary(page: Page, label: string, options: { noModel?: boolean } = {}): Promise<{ org: Seeded; index: LibraryIndex }> {
  const org = await seedOrg(label);
  if (options.noModel === true) {
    // This month's AI budget is nothing, so no model may write: the library answers in its own words.
    await withOwner(async (sql) => {
      await sql`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
        values (${org.orgId}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${org.userId}::uuid)`;
    });
  }
  await useSession(page.context(), org);
  await page.goto('/fashion-law');
  await pageReady(page);
  await expect(page.getByTestId('fl-lib')).toBeVisible();
  const r = await page.request.get('/api/fashion-law/library');
  expect(r.status(), await r.text()).toBe(200);
  return { org, index: (await r.json()) as LibraryIndex };
}

function bookOf(index: LibraryIndex, id: string): IndexBook {
  const b = index.books.find((x) => x.id === id);
  if (b === undefined) throw new Error(`the library has no book ${id}`);
  return b;
}

function codesOf(index: LibraryIndex, id: string): string[] {
  return bookOf(index, id).chapters.map((c) => c.code);
}

/** A chapter code of the book, by its place in the book as the library orders it. */
function nth(index: LibraryIndex, id: string, i: number): string {
  const code = codesOf(index, id)[i];
  if (code === undefined) throw new Error(`book ${id} has no chapter ${i + 1}`);
  return code;
}

/** The ids or codes a list of rows carries, once the count is right (an auto-retrying wait comes first). */
async function attrs(page: Page, testId: string, attr: string, count: number): Promise<string[]> {
  return attrsIn(page.getByTestId(testId), attr, count);
}

async function attrsIn(rows: Locator, attr: string, count: number): Promise<string[]> {
  await expect(rows).toHaveCount(count);
  return rows.evaluateAll((els, a) => els.map((e) => e.getAttribute(a) ?? ''), attr);
}

async function state(page: Page): Promise<LawStateRead> {
  const r = await page.request.get('/api/fashion-law/state');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as LawStateRead;
}

/**
 * Every message the site-wide toast (components/Toast.tsx) is asked to show from here on. That toast says "Saved" after
 * any write it has not been told is something else. Asking a question saves nothing, and keeping an answer is already
 * said in the library's own toast. Recorded from the event itself, so a toast that came and went is still counted; a
 * page that lost the recorder reads as a message, never as none.
 */
async function recordSiteToasts(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate((name) => {
    const w = window as unknown as { flSiteToasts?: string[] };
    w.flSiteToasts = [];
    window.addEventListener(name, (e) => { w.flSiteToasts?.push(String((e as CustomEvent<unknown>).detail)); });
  }, 'toast:show');
  return () => page.evaluate(() => (window as unknown as { flSiteToasts?: string[] }).flSiteToasts ?? ['(the recorder is gone)']);
}

const card = (page: Page, code: string) => page.locator(`[data-testid="fl-chapter-card"][data-code="${code}"]`);
const turn = (page: Page, id: string) => page.locator(`[data-testid="fl-turn"][data-id="${id}"]`);

/** Asks what is in the box with Enter, and returns the new answer's id. */
async function askTyped(page: Page, question: string): Promise<string> {
  const before = await page.getByTestId('fl-turn').count();
  const box = page.getByTestId('fl-ask-input');
  await box.click();
  await box.pressSequentially(question);
  await expect(box).toHaveValue(question);
  await box.press('Enter');
  await expect(page.getByTestId('fl-turn')).toHaveCount(before + 1);
  // Newest first: the question just asked is at the top of the thread, found by its words only once, then by its id.
  const asked = page.getByTestId('fl-turn').filter({ has: page.locator('[data-testid="fl-turn-question"]', { hasText: question }) });
  await expect(asked).toHaveCount(1);
  const id = await asked.getAttribute('data-id');
  if (id === null || id === '') throw new Error('the new answer carries no id');
  await expect(turn(page, id)).toHaveAttribute('data-state', 'answered');
  return id;
}

test.describe('the index and the shelf', () => {
  test('the index lists the eleven books; its filter narrows them to the chapters that match, and says when none do', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-index');
    expect(index.books).toHaveLength(11);
    const total = index.books.reduce((n, b) => n + b.chapters.length, 0);
    await expect(page.getByTestId('fl-index-counts')).toHaveText(`${index.books.length} books · ${total} chapters`);
    // His order: by category, then the library's own order within one.
    const inOrder = LAW_CATEGORIES.flatMap((c) => index.books.filter((b) => b.cat === c.id).map((b) => b.id));
    expect(await attrs(page, 'fl-index-book', 'data-book', 11)).toEqual(inOrder);

    // His filter: a chapter's code, title and keywords run together, or its book's name.
    const word = 'customs';
    const matching = (b: IndexBook) => b.chapters.filter((c) => `${c.code}${c.title}${c.keywords}`.toLowerCase().includes(word) || b.name.toLowerCase().includes(word));
    const books = inOrder.filter((id) => matching(bookOf(index, id)).length > 0);
    const chapters = books.flatMap((id) => matching(bookOf(index, id)).map((c) => c.code));
    // Non-vacuous: the word narrows the index, and leaves something in it.
    expect(books.length).toBeGreaterThan(0);
    expect(books.length).toBeLessThan(11);
    const filter = page.getByTestId('fl-index-filter');
    await filter.pressSequentially(word);
    await expect(filter).toHaveValue(word);
    expect(await attrs(page, 'fl-index-book', 'data-book', books.length)).toEqual(books);
    expect(await attrs(page, 'fl-index-chapter', 'data-code', chapters.length)).toEqual(chapters);

    await filter.fill('');
    await expect(page.getByTestId('fl-index-book')).toHaveCount(11);
    await filter.pressSequentially('zzqxv');
    await expect(page.getByTestId('fl-index-book')).toHaveCount(0);
    await expect(page.getByTestId('fl-index-none')).toHaveText('Nothing matches that filter.');
  });

  test('a category tab narrows the shelf and opens its first book; choosing a book shows its chapters', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-shelf');
    await expect(page.getByTestId('fl-shelf-book')).toHaveCount(11);
    await expect(page.getByTestId('fl-lib')).toHaveAttribute('data-book', 'DA');
    // Each category tab counts the books it holds.
    for (const c of LAW_CATEGORIES) {
      await expect(page.locator(`[data-testid="fl-cat"][data-cat="${c.id}"] i`)).toHaveText(String(index.books.filter((b) => b.cat === c.id).length));
    }

    const enf = index.books.filter((b) => b.cat === 'enf');
    expect(enf.length).toBeGreaterThan(1);
    await page.locator('[data-testid="fl-cat"][data-cat="enf"]').click();
    expect(await attrs(page, 'fl-shelf-book', 'data-book', enf.length)).toEqual(enf.map((b) => b.id));
    const first = enf[0];
    if (first === undefined) throw new Error('no enforcement book');
    await expect(page.getByTestId('fl-lib')).toHaveAttribute('data-book', first.id);
    await expect(page.getByTestId('fl-book-name')).toHaveText(first.name);
    await expect(page.getByTestId('fl-shelf-totals')).toContainText(`Showing ${enf.length} Enforcement books, ${enf.reduce((n, b) => n + b.chapters.length, 0)} chapters`);

    await page.locator('[data-testid="fl-cat"][data-cat="all"]').click();
    await expect(page.getByTestId('fl-shelf-book')).toHaveCount(11);

    // A book on the shelf: its chapters, every one, in the library's order.
    await page.locator('[data-testid="fl-shelf-book"][data-book="TM"]').click();
    await expect(page.locator('[data-testid="fl-shelf-book"][data-book="TM"]')).toHaveAttribute('aria-pressed', 'true');
    const tm = codesOf(index, 'TM');
    expect(await attrs(page, 'fl-chapter-card', 'data-code', tm.length)).toEqual(tm);
    await expect(page.getByTestId('fl-book-count')).toHaveText(`There are ${tm.length} chapters`);
    // And a book from the index.
    await page.locator('[data-testid="fl-index-book"][data-book="CA"]').click();
    const ca = codesOf(index, 'CA');
    expect(await attrs(page, 'fl-chapter-card', 'data-code', ca.length)).toEqual(ca);
    expect(await attrs(page, 'fl-index-chapter', 'data-code', ca.length)).toEqual(ca);
  });
});

test.describe('the chapter reader', () => {
  test('a chapter opens at its code; previous and next walk the book; a swipe pages too; Escape closes it', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-reader');
    const da = codesOf(index, 'DA');
    const third = nth(index, 'DA', 2);
    await card(page, third).getByTestId('fl-card-open').click();
    const reader = page.getByTestId('fl-reader');
    await expect(reader).toHaveAttribute('data-chapter', third);
    await expect(page.getByTestId('fl-reader-code')).toHaveText(third);
    await expect(page.getByTestId('fl-reader-pos')).toHaveText(`3 / ${da.length}`);
    await expect(card(page, third)).toHaveClass(/fl-cur/);
    // The text is the chapter's own, every paragraph of it.
    const read = (await (await page.request.get(`/api/fashion-law/chapters/${third}`)).json()) as ChapterRead;
    expect(read.chapter.body.length).toBeGreaterThan(0);
    await expect(page.getByTestId('fl-reader-body').locator('p')).toHaveCount(read.chapter.body.length);
    await expect(page.getByTestId('fl-reader-title')).toHaveText(read.chapter.title);
    await expect(page.getByTestId('fl-reader-related')).toHaveCount(read.related.length);

    await page.getByTestId('fl-reader-next').click();
    await expect(reader).toHaveAttribute('data-chapter', nth(index, 'DA', 3));
    await expect(page.getByTestId('fl-reader-pos')).toHaveText(`4 / ${da.length}`);
    for (const i of [2, 1, 0]) {
      await page.getByTestId('fl-reader-prev').click();
      await expect(reader).toHaveAttribute('data-chapter', nth(index, 'DA', i));
    }
    await expect(page.getByTestId('fl-reader-pos')).toHaveText(`1 / ${da.length}`);
    await expect(page.getByTestId('fl-reader-prev')).toBeDisabled();
    await expect(page.getByTestId('fl-reader-page-prev')).toBeDisabled();
    await expect(page.getByTestId('fl-reader-page-prev')).toHaveText('Start');
    await expect(page.getByTestId('fl-reader-page-next')).toHaveText(bookOf(index, 'DA').chapters[1]?.title ?? '');

    // His swipe: a long stroke right-to-left is the next chapter, left-to-right the previous.
    const swipe = async (from: number, to: number): Promise<void> => {
      await page.getByTestId('fl-reader-page').evaluate((el, { a, b }) => {
        const at = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 });
        el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [at(a)], changedTouches: [at(a)] }));
        el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [at(b)] }));
      }, { a: from, b: to });
    };
    await swipe(300, 120);
    await expect(reader).toHaveAttribute('data-chapter', nth(index, 'DA', 1));
    await swipe(120, 300);
    await expect(reader).toHaveAttribute('data-chapter', nth(index, 'DA', 0));
    // A short stroke is not a swipe.
    await swipe(300, 260);
    await expect(reader).toHaveAttribute('data-chapter', nth(index, 'DA', 0));

    // The last chapter, from the index: no next.
    const last = nth(index, 'DA', da.length - 1);
    await page.keyboard.press('Escape');
    await expect(reader).toHaveCount(0);
    await page.locator(`[data-testid="fl-index-chapter"][data-code="${last}"]`).click();
    await expect(reader).toHaveAttribute('data-chapter', last);
    await expect(page.getByTestId('fl-reader-next')).toBeDisabled();
    await expect(page.getByTestId('fl-reader-page-next')).toHaveText('End');
    await page.keyboard.press('Escape');
    await expect(reader).toHaveCount(0);
  });

  test('tagging from a card and from the reader shows in the tag row; Clear tags empties it', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-tags');
    const a = nth(index, 'DA', 0);
    const b = nth(index, 'DA', 4);
    await expect(page.getByTestId('fl-scope')).toHaveText(bookOf(index, 'DA').name);

    await card(page, a).getByTestId('fl-card-tag').click();
    expect(await attrs(page, 'fl-tag', 'data-code', 1)).toEqual([a]);
    await expect(card(page, a)).toHaveAttribute('data-tagged', 'true');
    await expect(card(page, a).getByTestId('fl-card-tag')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fl-reading')).toHaveText('Reading the chapters you tagged');
    await expect(page.getByTestId('fl-book-count')).toContainText('· 1 tagged');
    await expect(page.getByTestId('fl-scope')).toHaveCount(0);

    // The reader's Tag is the same list.
    await card(page, b).getByTestId('fl-card-open').click();
    await expect(page.getByTestId('fl-reader-tag')).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('fl-reader-tag').click();
    await expect(page.getByTestId('fl-reader-tag')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fl-reader-tag')).toHaveText('Tagged');
    expect(await attrs(page, 'fl-tag', 'data-code', 2)).toEqual([a, b]);
    await expect(card(page, b)).toHaveAttribute('data-tagged', 'true');
    await page.getByTestId('fl-reader-tag').click();
    expect(await attrs(page, 'fl-tag', 'data-code', 1)).toEqual([a]);
    await expect(card(page, b)).toHaveAttribute('data-tagged', 'false');
    // A chapter that is tagged reads as tagged when the reader opens on it.
    await page.getByTestId('fl-reader-close').click();
    await card(page, a).getByTestId('fl-card-open').click();
    await expect(page.getByTestId('fl-reader-tag')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('fl-reader-close').click();

    // A tag in the row untags on a click; Clear tags empties the row.
    await card(page, b).getByTestId('fl-card-tag').click();
    expect(await attrs(page, 'fl-tag', 'data-code', 2)).toEqual([a, b]);
    await page.locator(`[data-testid="fl-tag"][data-code="${a}"]`).click();
    expect(await attrs(page, 'fl-tag', 'data-code', 1)).toEqual([b]);
    await card(page, a).getByTestId('fl-card-tag').click();
    await page.getByTestId('fl-tags-clear').click();
    await expect(page.getByTestId('fl-tag')).toHaveCount(0);
    await expect(card(page, a)).toHaveAttribute('data-tagged', 'false');
    await expect(page.getByTestId('fl-scope')).toBeVisible();
    // With nothing tagged, the scope switches between the open book and every book.
    await page.getByTestId('fl-scope').click();
    await expect(page.getByTestId('fl-scope')).toHaveText('All books');
    await expect(page.getByTestId('fl-reading')).toHaveText('Reading all books');
  });
});

test.describe('asking', () => {
  test('asked from tagged chapters with no model to write, the answer is the library text from exactly those chapters, and its codes open them', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-ask', { noModel: true });
    const siteToasts = await recordSiteToasts(page);
    const tags = [nth(index, 'DA', 3), nth(index, 'TM', 0)];
    await card(page, tags[0] ?? '').getByTestId('fl-card-tag').click();
    await page.locator('[data-testid="fl-shelf-book"][data-book="TM"]').click();
    await card(page, tags[1] ?? '').getByTestId('fl-card-tag').click();
    expect(await attrs(page, 'fl-tag', 'data-code', 2)).toEqual(tags);

    // Shift+Enter is a new line, not a question.
    const box = page.getByTestId('fl-ask-input');
    await box.click();
    // His box is the ring: the text inside it is drawn with none, and the site's own focus ring stays out of his page.
    await expect(box).toHaveCSS('box-shadow', 'none');
    await expect(box).toHaveCSS('outline-style', 'none');
    await box.pressSequentially('A first line');
    await box.press('Shift+Enter');
    await box.pressSequentially('and a second');
    await expect(box).toHaveValue('A first line\nand a second');
    await expect(page.getByTestId('fl-turn')).toHaveCount(0);
    await box.fill('');

    const id = await askTyped(page, 'Who owns my design, and how long does protection last?');
    await expect(box).toHaveValue('');
    const t = turn(page, id);
    await expect(t.getByTestId('fl-answer-label')).toHaveText('From the library text');
    await expect(t.getByTestId('fl-answer-label')).toHaveAttribute('data-written-by', 'library');
    await expect(t.getByTestId('fl-answer-note')).toHaveText(/^This month’s AI budget is used, so this shows the library text\. It renews on /);
    // The site's own toast stays quiet: an answer arriving is not something saved.
    expect(await siteToasts()).toEqual([]);
    expect(await attrsIn(t.getByTestId('fl-source'), 'data-code', tags.length)).toEqual(tags);
    await expect(t.getByTestId('fl-answer-body')).toContainText('Here is what the library says on this.');
    // Each [CODE] the library holds is a reference, and opens its chapter.
    expect(await attrsIn(t.getByTestId('fl-ref'), 'data-code', tags.length)).toEqual(tags);
    await t.locator(`[data-testid="fl-ref"][data-code="${tags[1] ?? ''}"]`).click();
    await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', tags[1] ?? '');
    await page.keyboard.press('Escape');
    await t.locator(`[data-testid="fl-source"][data-code="${tags[0] ?? ''}"]`).click();
    await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', tags[0] ?? '');
  });

  test('Save answer keeps it, Saved removes it, and a kept answer is still kept after a reload', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-save', { noModel: true });
    const siteToasts = await recordSiteToasts(page);
    const tag = nth(index, 'DA', 1);
    await card(page, tag).getByTestId('fl-card-tag').click();
    const id = await askTyped(page, 'What counts as a design under the Act?');
    const save = turn(page, id).getByTestId('fl-save');
    await expect(save).toHaveText('Save answer');

    await save.click();
    await expect(save).toHaveText('Saved');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fl-toast')).toHaveText('Saved');
    await expect(page.getByTestId('fl-saved-count')).toHaveText('1');
    await expect.poll(async () => (await state(page)).answers.map((a) => a.id)).toEqual([id]);

    await save.click();
    await expect(save).toHaveText('Save answer');
    await expect(page.getByTestId('fl-toast')).toHaveText('Removed from saved');
    await expect(page.getByTestId('fl-saved-count')).toHaveCount(0);
    await expect.poll(async () => (await state(page)).answers.map((a) => a.id)).toEqual([]);

    await save.click();
    await expect(save).toHaveText('Saved');
    // Only the library's toast spoke: the site's generic "Saved" / "Deleted" would have said it twice.
    expect(await siteToasts()).toEqual([]);
    await page.reload();
    await pageReady(page);
    await expect(page.getByTestId('fl-saved-count')).toHaveText('1');
    const kept = (await state(page)).answers;
    expect(kept.map((a) => a.id)).toEqual([id]);
    expect(kept[0]).toMatchObject({ question: 'What counts as a design under the Act?', chapters: [tag], writtenBy: 'library', modelLabel: null });
    // The thread is the page's, as in his: a reload starts it empty.
    await expect(page.getByTestId('fl-turn')).toHaveCount(0);
  });

  test('a suggested question asks it; with nothing tagged the model writes from the chapters the library found, and says so', async ({ page }) => {
    await openLibrary(page, 'fl-lib-suggest');
    const asked = LAW_BOOK_QUESTIONS['DA']?.[0] ?? '';
    const shown = [...(LAW_BOOK_QUESTIONS['DA'] ?? []), ...LAW_DEFAULT_QUESTIONS].slice(0, 6);
    await expect(page.getByTestId('fl-suggestion')).toHaveText(shown);
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/fashion-law/ask') && r.request().method() === 'POST'),
      page.getByTestId('fl-suggestion').filter({ hasText: asked }).click(),
    ]);
    const answer = (await response.json()) as { chapters: string[]; writtenBy: string; tagged: boolean };
    expect(answer).toMatchObject({ writtenBy: 'model', tagged: false });
    const t = page.getByTestId('fl-turn');
    await expect(t).toHaveCount(1);
    await expect(t.getByTestId('fl-turn-question')).toHaveText(asked);
    await expect(t).toHaveAttribute('data-state', 'answered');
    await expect(t.getByTestId('fl-answer-label')).toHaveText(`Written by ${FAKE_MODEL} from the chapters the library found`);
    await expect(t.getByTestId('fl-answer-note')).toHaveCount(0);
    expect(answer.chapters.length).toBeGreaterThan(0);
    expect(await attrsIn(t.getByTestId('fl-source'), 'data-code', answer.chapters.length)).toEqual(answer.chapters);
  });

  test('Stop stops a question on its way, and the answer says it was stopped', async ({ page }) => {
    await openLibrary(page, 'fl-lib-stop');
    // The question is held on its way, so it is still being asked when Stop is pressed.
    await page.route('**/api/fashion-law/ask', () => undefined);
    const box = page.getByTestId('fl-ask-input');
    await box.click();
    await box.pressSequentially('Can I stop this question?');
    await page.getByTestId('fl-ask-send').click();
    const t = page.getByTestId('fl-turn');
    await expect(t).toHaveAttribute('data-state', 'asking');
    await expect(page.getByTestId('fl-ask-send')).toHaveCount(0);
    await page.getByTestId('fl-ask-stop').click();
    await expect(t).toHaveAttribute('data-state', 'stopped');
    await expect(t.getByTestId('fl-answer-body')).toHaveText('Stopped before an answer was written.');
    await expect(page.getByTestId('fl-ask-send')).toBeVisible();
  });

  test('a named matter is a chip; a question about it is answered about that matter', async ({ page }) => {
    await openLibrary(page, 'fl-lib-matter');
    // A dossier whose matter is named, stored as File a design stores it.
    const kept = await state(page);
    const named = { ...kept.dossier, matter: { ...kept.dossier.matter, name: 'Marigold kurta', date: '2026-11-02', event: 'Buyer preview' } };
    const put = await page.request.put('/api/fashion-law/drafts/dossier', { data: { body: named, basedOn: kept.versions.dossier } });
    expect(put.status(), await put.text()).toBe(200);
    await page.reload();
    await pageReady(page);
    const chip = page.locator(`[data-testid="fl-matter-chip"][data-matter="${named.matter.id}"]`);
    await expect(chip).toContainText('Marigold kurta');
    await expect(page.locator('[data-testid="fl-matter-chip"][data-matter=""]')).toHaveAttribute('aria-pressed', 'true');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('fl-ask-matter')).toContainText('Marigold kurta');
    await expect(page.getByTestId('fl-ask-input')).toHaveAttribute('placeholder', 'Ask about this matter…');
    const id = await askTyped(page, 'Is this matter still new enough to file?');
    await expect(turn(page, id).getByTestId('fl-answer-label')).toContainText(' · Marigold kurta');
    await page.getByTestId('fl-ask-matter-remove').click();
    await expect(page.getByTestId('fl-ask-matter')).toHaveCount(0);
  });
});

test.describe('documents', () => {
  test('a chapter’s PDF downloads as a PDF; the whole book’s HTML opens the viewer, which closes', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-export');
    const code = nth(index, 'DA', 0);
    const [download] = await Promise.all([page.waitForEvent('download'), card(page, code).getByTestId('fl-card-pdf').click()]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    const path = await download.path();
    expect((await readFile(path)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    // The card's download did not open the reader.
    await expect(page.getByTestId('fl-reader')).toHaveCount(0);

    await page.locator('[data-testid="fl-book-export"][data-format="html"]').click();
    const viewer = page.getByTestId('fl-viewer');
    await expect(viewer).toBeVisible();
    await expect(page.getByTestId('fl-viewer-title')).toHaveText(bookOf(index, 'DA').name);
    await page.getByTestId('fl-viewer-close').click();
    await expect(viewer).toHaveCount(0);
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('at 390px the index is a drawer that opens and closes, and nothing on the page scrolls sideways', async ({ page }) => {
    const { index } = await openLibrary(page, 'fl-lib-phone');
    const sideways = async (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const drawer = page.getByTestId('fl-index');
    await expect(page.getByTestId('fl-index-open')).toBeVisible();
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await expect(drawer).not.toBeInViewport();
    await expect(page.getByTestId('fl-shelf-book')).toHaveCount(11);
    await expect.poll(sideways).toBeLessThanOrEqual(0);

    await page.getByTestId('fl-index-open').click();
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await expect(drawer).toBeInViewport();
    await expect(page.getByTestId('fl-scrim')).toBeVisible();
    await expect.poll(sideways).toBeLessThanOrEqual(0);
    // Choosing a book in the drawer closes it on that book.
    await page.locator('[data-testid="fl-index-book"][data-book="CA"]').click();
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('fl-lib')).toHaveAttribute('data-book', 'CA');
    await expect(drawer).not.toBeInViewport();

    // Its ×, Escape and the dimmed page each close it.
    await page.getByTestId('fl-index-open').click();
    await expect(drawer).toBeInViewport();
    await page.getByTestId('fl-index-close').click();
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await page.getByTestId('fl-index-open').click();
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await page.getByTestId('fl-index-open').click();
    await expect(drawer).toHaveAttribute('data-open', 'true');
    await page.getByTestId('fl-scrim').click({ position: { x: 380, y: 400 } });
    await expect(drawer).toHaveAttribute('data-open', 'false');
    await expect(drawer).not.toBeInViewport();

    // The reader fills the screen, and the page still does not scroll sideways.
    await card(page, nth(index, 'CA', 0)).getByTestId('fl-card-open').click();
    await expect(page.getByTestId('fl-reader')).toBeInViewport();
    await expect.poll(sideways).toBeLessThanOrEqual(0);
  });
});
