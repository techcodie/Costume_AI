/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): THE GLOSSARY AND SAVED.
 *
 * The Glossary: his terms, narrowed by a search and by a letter; Read more opens the chapter with the term at its
 * head; Ask about this hands the term to the Law library — his question in the box, the chapter tagged.
 *
 * Saved: what a person keeps, written through the API the way the page writes it (an answer the library or the
 * model gave, a review request, a matter put aside) and read back on the tab. An answer says who wrote it; a
 * review says where it stands, and the reviewer's reply once there is one; a matter opens the Law library on itself.
 *
 * The Law library's own side of a hand-off — the question box, the tag row, the matter chips — is read by his
 * markup and its accessible names, the same ones his file gives them.
 */
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { blankDossier, type AskAnswer, type Dossier, type LawStateRead, type Review, type SavedAnswer } from '../lib/fashion-law/contract';
import { LAW_GLOSSARY } from '../lib/fashion-law/design-data';
import { answeredBy, checks, readinessPercent } from '../lib/fashion-law/docs';
import { pageReady, type Seeded, seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

async function state(request: APIRequestContext): Promise<LawStateRead> {
  const r = await request.get('/api/fashion-law/state');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as LawStateRead;
}

/** The tab, once its reads are in. */
async function ready(page: Page, hash: 'glossary' | 'saved'): Promise<Locator> {
  await pageReady(page);
  const tab = page.getByTestId(hash === 'glossary' ? 'fl-tab-glossary' : 'fl-tab-saved');
  await expect(tab).toBeVisible();
  await expect(tab.getByTestId(hash === 'glossary' ? 'fl-glossary-letters' : 'fl-saved-answers')).toBeVisible();
  return tab;
}

async function openTab(page: Page, hash: 'glossary' | 'saved'): Promise<Locator> {
  await page.goto(`/fashion-law#${hash}`);
  return ready(page, hash);
}

/** The same address read again from the server: a reload, never a goto to the address the page is already on. */
async function reopen(page: Page, hash: 'glossary' | 'saved'): Promise<Locator> {
  await page.reload();
  return ready(page, hash);
}

const term = (tab: Locator, name: string): Locator => tab.locator(`[data-testid="fl-term"][data-term="${name}"]`);
const letterButton = (tab: Locator, l: string): Locator => tab.locator(`[data-testid="fl-glossary-letters"] button[data-letter="${l}"]`);

/** The terms his filter keeps: the letter chosen, and the search in the term or its meaning. */
const kept = (letter: string, search: string): string[] => LAW_GLOSSARY
  .filter(([t, m]) => (letter === '' || t.charAt(0).toUpperCase() === letter) && `${t} ${m}`.toLowerCase().includes(search.toLowerCase()))
  .map(([t]) => t);

test.describe('the glossary', () => {
  test('a search narrows the terms as it is typed, a letter filters them, and both together', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-gloss-find'));
    const tab = await openTab(page, 'glossary');
    const cards = tab.getByTestId('fl-term');
    await expect(cards).toHaveCount(LAW_GLOSSARY.length);
    await expect(tab.locator('.fl-hero .fl-lead')).toHaveText(`${LAW_GLOSSARY.length} terms. Open one to read the chapter behind it.`);

    const search = tab.getByRole('textbox', { name: 'Search glossary' });
    await search.pressSequentially('injunction');
    await expect(search).toHaveValue('injunction');
    const found = kept('', 'injunction');
    expect(found).toEqual(['Injunction', 'Interim injunction']);
    await expect(cards).toHaveCount(found.length);
    for (const t of found) await expect(term(tab, t)).toBeVisible();

    // A search nothing matches says so.
    await search.fill('');
    await search.pressSequentially('zzqx');
    await expect(cards).toHaveCount(0);
    await expect(tab.getByTestId('fl-glossary-none')).toHaveText('No terms match.');
    await search.fill('');
    await expect(cards).toHaveCount(LAW_GLOSSARY.length);

    // A letter.
    await letterButton(tab, 'P').click();
    await expect(letterButton(tab, 'P')).toHaveAttribute('aria-pressed', 'true');
    const ps = kept('P', '');
    expect(ps.length).toBeGreaterThan(2);
    await expect(cards).toHaveCount(ps.length);
    for (const t of ps) await expect(term(tab, t)).toBeVisible();

    // The letter and a search together.
    await search.pressSequentially('passing');
    const both = kept('P', 'passing');
    expect(both).toEqual(['Passing off']);
    await expect(cards).toHaveCount(1);
    await expect(term(tab, 'Passing off')).toBeVisible();

    // All again, the search cleared: every term.
    await search.fill('');
    await letterButton(tab, '').click();
    await expect(cards).toHaveCount(LAW_GLOSSARY.length);
  });

  test('Read more opens the chapter in the reader with the term and its meaning at the head', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-gloss-read'));
    const tab = await openTab(page, 'glossary');
    const entry = LAW_GLOSSARY.find(([t]) => t === 'Cease and desist');
    if (entry === undefined) throw new Error('his glossary has no "Cease and desist"');
    const [name, meaning, code] = entry;
    const card = term(tab, name);
    await expect(card).toHaveAttribute('data-chapter', code);
    await expect(card.locator('.fl-gm', { hasText: 'Related chapter' })).toContainText(`Related chapter ${code}`);
    await expect(card.locator('.fl-gd')).toHaveText(meaning);

    await card.getByRole('button', { name: 'Read more' }).click();
    const reader = page.getByTestId('fl-reader');
    await expect(reader).toHaveAttribute('data-chapter', code);
    await expect(reader).toHaveAttribute('data-term', name);
    await expect(reader.locator('.fl-term')).toHaveCount(1);
    await expect(reader.locator('.fl-term b')).toHaveText(name);
    await expect(reader.locator('.fl-term p')).toHaveText(meaning);

    await page.getByTestId('fl-reader-close').click();
    await expect(reader).toHaveCount(0);
  });

  test('Ask about this lands on the Law library with his question in the box and the chapter tagged', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-gloss-ask'));
    const tab = await openTab(page, 'glossary');
    await term(tab, 'Cease and desist').getByRole('button', { name: 'Ask about this' }).click();
    await expect(page).toHaveURL(/\/fashion-law#library$/);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    const lib = page.getByTestId('fl-tab-library');
    await expect(lib).toBeVisible();
    await expect(lib.getByRole('textbox', { name: 'Your question' }))
      .toHaveValue('What does "Cease and desist" mean for a fashion brand, and why does it matter?');
    await expect(lib.locator('.fl-tagrow')).toContainText('EN-4');
  });
});

/* ── Saved ─────────────────────────────────────────────────────────────────── */

async function ask(request: APIRequestContext, question: string, tags: readonly string[], book: string, matterId: string | null = null): Promise<AskAnswer> {
  const r = await request.post('/api/fashion-law/ask', { data: { question, tags, book, everyBook: false, matterId } });
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as AskAnswer;
}

/** Saves an answer as the page's Save answer does: the API's words and chapters, unchanged. */
async function save(request: APIRequestContext, a: AskAnswer): Promise<SavedAnswer> {
  const r = await request.post('/api/fashion-law/answers', { data: {
    id: randomUUID(), question: a.question, answer: a.answer, chapters: a.chapters, matter: a.matter,
    writtenBy: a.writtenBy, modelLabel: a.modelLabel, askedOn: a.askedOn,
  } });
  expect(r.status(), await r.text()).toBe(201);
  return ((await r.json()) as { answer: SavedAnswer }).answer;
}

/** This month's research budget, used: the library answers in its own words. */
async function budgetUsed(org: Seeded): Promise<void> {
  await withOwner(async (sql) => {
    await sql`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${org.orgId}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${org.userId}::uuid)`;
  });
}

/** Written as the page writes it: based on the version stored now. */
async function putDossier(request: APIRequestContext, d: Dossier): Promise<void> {
  const basedOn = (await state(request)).versions.dossier;
  const r = await request.put('/api/fashion-law/drafts/dossier', { data: { body: d, basedOn } });
  expect(r.status(), await r.text()).toBe(200);
}

async function sendReview(request: APIRequestContext, recipient: 'styleit' | 'admin' | 'lawyer', note: string): Promise<Review> {
  const r = await request.post('/api/fashion-law/reviews', { data: { recipient, note } });
  expect(r.status(), await r.text()).toBe(201);
  return ((await r.json()) as { review: Review }).review;
}

const savedRow = (tab: Locator, id: string): Locator => tab.locator(`[data-testid="fl-saved-answer"][data-answer="${id}"]`);
const reviewRow = (tab: Locator, id: string): Locator => tab.locator(`[data-testid="fl-review"][data-review="${id}"]`);
const matterRow = (tab: Locator, id: string): Locator => tab.locator(`[data-testid="fl-matter"][data-matter="${id}"]`);

/** The codes an answer names in square brackets that the library holds: each is drawn as a button. */
const refsIn = (text: string, known: ReadonlySet<string>): string[] => [...text.matchAll(/\[([A-Z]{2}-[0-9A-Za-z-]+)\]/g)]
  .map((m) => m[1] ?? '').filter((c) => known.has(c));

test.describe('saved', () => {
  test('answers saved through the API are listed whole, saying who wrote each; Remove takes one away; Export all downloads', async ({ page, context }) => {
    test.setTimeout(90_000);
    const org = await seedOrg('fl-saved-answers');
    await useSession(context, org);
    const request = page.request;

    // One the model wrote (the fake provider, in this suite), and one in the library's own words.
    const byModel = await save(request, await ask(request, 'Someone is copying my design. What do I do first?', ['EN-1', 'EN-4'], 'EN'));
    expect(byModel.writtenBy).toBe('model');
    await budgetUsed(org);
    const byLibrary = await save(request, await ask(request, 'How long does copyright last?', ['CA-13', 'CA-45'], 'CA'));
    expect(byLibrary.writtenBy).toBe('library');
    expect(byLibrary.modelLabel).toBeNull();

    const library = (await (await request.get('/api/fashion-law/library')).json()) as { books: { chapters: { code: string }[] }[] };
    const codes = new Set(library.books.flatMap((b) => b.chapters.map((c) => c.code)));

    const tab = await openTab(page, 'saved');
    await expect(tab.getByTestId('fl-saved-answer')).toHaveCount(2);
    for (const a of [byModel, byLibrary]) {
      const row = savedRow(tab, a.id);
      await expect(row.locator(':scope > b')).toHaveText(a.question);
      // Who wrote it, honestly: the library's text, or the model by its name — never one dressed as the other.
      await expect(row.getByTestId('fl-saved-by')).toHaveAttribute('data-written-by', a.writtenBy);
      await expect(row.getByTestId('fl-saved-by')).toContainText(answeredBy(a));
      // The answer whole, as the thread draws it: every chapter it names in brackets is a button.
      const refs = refsIn(a.answer, codes);
      expect(refs.length, 'the answer names no chapter in brackets: nothing to check').toBeGreaterThan(0);
      await expect(row.locator('.fl-ab .fl-ref')).toHaveText(refs);
      await expect(row.locator('.fl-srcs button')).toHaveCount(new Set(a.chapters).size);
    }
    await expect(savedRow(tab, byModel.id).getByTestId('fl-saved-by')).toContainText(byModel.modelLabel ?? 'no model named');
    await expect(savedRow(tab, byLibrary.id).getByTestId('fl-saved-by')).toContainText('The library text');
    // The library's own answer bolds each chapter's title, as his thread does: drawn bold, the stars gone.
    const bold = [...byLibrary.answer.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1] ?? '');
    expect(bold.length).toBeGreaterThan(0);
    await expect(savedRow(tab, byLibrary.id).locator('.fl-ab b')).toHaveText(bold);
    await expect(savedRow(tab, byLibrary.id).locator('.fl-ab')).not.toContainText('**');

    // A chapter named in the answer opens in the reader (the library's text names each of its chapters once).
    // A reference button's words are its code: the chapter's own identity.
    await savedRow(tab, byLibrary.id).locator('.fl-ab .fl-ref', { hasText: /^CA-45$/ }).click();
    await expect(page.getByTestId('fl-reader')).toHaveAttribute('data-chapter', 'CA-45');
    await page.getByTestId('fl-reader-close').click();

    // Export all: one PDF of every saved answer.
    const download = page.waitForEvent('download');
    await tab.getByTestId('fl-saved-export-all').locator('button[data-format="pdf"]').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('saved-fashion-law-answers-2-answers.pdf');
    const bytes = await readFile(await file.path());
    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(bytes.toString('latin1')).toContain(byLibrary.question);

    // Remove takes that one away, here and on the server; the other stays.
    await savedRow(tab, byModel.id).getByRole('button', { name: 'Remove' }).click();
    await expect(savedRow(tab, byModel.id)).toHaveCount(0);
    await expect(savedRow(tab, byLibrary.id)).toBeVisible();
    await expect(page.getByTestId('fl-saved-count')).toHaveText('1');
    expect((await state(request)).answers.map((a) => a.id)).toEqual([byLibrary.id]);

    const again = await reopen(page, 'saved');
    await expect(again.getByTestId('fl-saved-answer')).toHaveCount(1);
    await expect(savedRow(again, byLibrary.id)).toBeVisible();
  });

  test('each review sent shows where it stands, in plain words, and the reviewer’s reply once reviewed', async ({ page, context }) => {
    const org = await seedOrg('fl-saved-reviews');
    await useSession(context, org);
    const request = page.request;
    const before = await state(request);
    await putDossier(request, { ...before.dossier, title: 'Marigold block-print kurta', matter: { ...before.dossier.matter, name: 'Festive marigold kurta', date: '2026-12-01' } });

    const sent = await sendReview(request, 'styleit', 'Please confirm the class.');
    const reviewing = await sendReview(request, 'styleit', 'Is it still new?');
    const reviewed = await sendReview(request, 'admin', 'Check novelty before the show.');
    const lawyer = await sendReview(request, 'lawyer', '');
    expect([sent.status, reviewing.status, reviewed.status, lawyer.status]).toEqual(['sent', 'sent', 'sent', 'downloaded']);
    const reply = 'Class 02 is right. File before the buyer preview.';
    await withOwner(async (sql) => {
      await sql`update law_reviews set status = 'in_review' where id = ${reviewing.id}::uuid`;
      await sql`update law_reviews set status = 'reviewed', reply = ${reply}, replied_at = now() where id = ${reviewed.id}::uuid`;
    });

    const tab = await openTab(page, 'saved');
    await expect(tab.getByTestId('fl-review')).toHaveCount(4);
    for (const r of [sent, reviewing, reviewed, lawyer]) await expect(reviewRow(tab, r.id).locator(':scope > div > b')).toHaveText('Festive marigold kurta');

    await expect(reviewRow(tab, sent.id)).toHaveAttribute('data-status', 'sent');
    await expect(reviewRow(tab, sent.id).getByTestId('fl-review-status')).toContainText('Sent to the Styleit team');
    await expect(reviewRow(tab, sent.id).getByTestId('fl-review-note')).toHaveText('Please confirm the class.');
    await expect(reviewRow(tab, sent.id).getByTestId('fl-review-reply')).toHaveCount(0);

    await expect(reviewRow(tab, reviewing.id).getByTestId('fl-review-status')).toContainText('To the Styleit team');
    await expect(reviewRow(tab, reviewing.id).getByTestId('fl-review-status')).toContainText('Being reviewed');

    await expect(reviewRow(tab, reviewed.id).getByTestId('fl-review-status')).toContainText('To the Admin');
    await expect(reviewRow(tab, reviewed.id).getByTestId('fl-review-status')).toContainText('Reviewed');
    await expect(reviewRow(tab, reviewed.id).getByTestId('fl-review-reply').locator('p')).toHaveText(reply);

    await expect(reviewRow(tab, lawyer.id)).toHaveAttribute('data-status', 'downloaded');
    await expect(reviewRow(tab, lawyer.id).getByTestId('fl-review-status')).toContainText('Packet downloaded — send it to your lawyer');
    await expect(reviewRow(tab, lawyer.id).getByTestId('fl-review-note')).toHaveCount(0);
  });

  test('the dossier says how ready it is; a matter put aside and the current one show; Ask about it opens the Law library on it', async ({ page, context }) => {
    await useSession(context, await seedOrg('fl-saved-matters'));
    const request = page.request;

    // Nothing named yet: no design started, no matters.
    let tab = await openTab(page, 'saved');
    await expect(tab.getByTestId('fl-saved-dossier')).toContainText('No design started yet.');
    await expect(tab.getByTestId('fl-saved-matters')).toContainText('No saved matters yet.');
    await expect(tab.getByTestId('fl-matter')).toHaveCount(0);

    // A matter named and dated, then put aside by "Start a new design".
    const first = await state(request);
    const aside = { ...first.dossier.matter, name: 'Spring print capsule', date: '2026-11-20', event: 'Buyer meeting' };
    await putDossier(request, { ...first.dossier, matter: aside });
    const fresh = await request.post('/api/fashion-law/dossier/new', { data: {} });
    expect(fresh.status(), await fresh.text()).toBe(200);
    const { dossier: blank } = (await fresh.json()) as { dossier: Dossier };
    expect(blank.matter.id).not.toBe(aside.id);

    // The new dossier, named and titled: the current matter.
    const current: Dossier = { ...blankDossier(blank.matter.id), title: 'Marigold block-print kurta', applicant: 'Marigold Studio',
      matter: { ...blank.matter, name: 'Festive marigold kurta', date: '2026-12-01' } };
    await putDossier(request, current);
    const kept = (await state(request)).dossier;

    tab = await reopen(page, 'saved');
    const readiness = tab.getByTestId('fl-saved-readiness');
    await expect(readiness).toHaveAttribute('data-percent', String(readinessPercent(kept)));
    await expect(readiness).toContainText(`Marigold block-print kurta · ${readinessPercent(kept)}% ready`);
    const open = checks(kept).filter((c) => !c.done);
    expect(open.length).toBeGreaterThan(0);
    await expect(tab.getByTestId('fl-saved-open-checks').locator('li')).toHaveCount(open.length);
    for (const c of open) await expect(tab.locator(`[data-testid="fl-saved-open-checks"] li[data-check="${c.id}"]`)).toHaveText(c.label);

    await expect(tab.getByTestId('fl-matter')).toHaveCount(2);
    await expect(matterRow(tab, current.matter.id).locator('b')).toHaveText('Festive marigold kurta');
    await expect(matterRow(tab, aside.id).locator('b')).toHaveText('Spring print capsule');
    await expect(matterRow(tab, aside.id).locator('small')).toContainText('Buyer meeting');

    await matterRow(tab, aside.id).getByRole('button', { name: 'Ask about it' }).click();
    await expect(page).toHaveURL(/\/fashion-law#library$/);
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', 'lib');
    const lib = page.getByTestId('fl-tab-library');
    await expect(lib.locator('.fl-mchip.fl-on')).toContainText('Spring print capsule');

    // Open File a design, from the dossier panel.
    await page.getByTestId('fl-tabbtn-saved').click();
    await tab.getByTestId('fl-saved-open-file').click();
    await expect(page).toHaveURL(/\/fashion-law#file-a-design$/);
  });
});
