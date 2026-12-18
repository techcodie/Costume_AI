/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): WHAT THE PAGE READS AND WRITES, THROUGH ITS PROXIES.
 *
 * The frame is fashion-law-shell.spec.ts's, and passes whatever the API answers. This file is the other half: the
 * proxies carry the library's reads and a person's writes to the API and back (apps/web/app/api/fashion-law/*,
 * fashion-law-image, law-review-image), and with the API in place no tab says a read failed.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { blankLetter, type AskAnswer, type LawStateRead, type LibraryIndex, type SavedAnswer } from '../lib/fashion-law/contract';
import { LAW_TAB_LIST } from '../lib/fashion-law/tabs';
import { pageReady, seedOrg, useSession } from './fixtures';

async function state(request: APIRequestContext): Promise<LawStateRead> {
  const r = await request.get('/api/fashion-law/state');
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as LawStateRead;
}

/**
 * Asks as the page asks, in the book that holds `code` with `code` tagged, and saves what came back unchanged, as
 * the page saves it. A library answer is checked against the library's own text, so a spec cannot invent one.
 */
async function askAndSave(request: APIRequestContext, id: string, question: string, code: string): Promise<{ status: number; text: string }> {
  const lib = await request.get('/api/fashion-law/library');
  expect(lib.status(), await lib.text()).toBe(200);
  const book = ((await lib.json()) as LibraryIndex).books.find((b) => b.chapters.some((c) => c.code === code));
  if (book === undefined) throw new Error(`no book of the library holds ${code}`);
  const asked = await request.post('/api/fashion-law/ask', { data: { question, tags: [code], book: book.id, everyBook: false, matterId: null } });
  expect(asked.status(), await asked.text()).toBe(200);
  const a = (await asked.json()) as AskAnswer;
  expect(a.chapters).toContain(code);
  const saved = await request.post('/api/fashion-law/answers', { data: {
    id, question, answer: a.answer, chapters: a.chapters, matter: '', writtenBy: a.writtenBy, modelLabel: a.modelLabel, askedOn: '2026-12-16',
  } });
  return { status: saved.status(), text: await saved.text() };
}

/** A JPEG made in the page, noisy enough to be large: the size a phone photo shrinks to before it is sent. */
async function bigJpeg(page: Page): Promise<{ dataUrl: string; width: number; height: number }> {
  return page.evaluate(() => {
    const width = 1600;
    const height = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    const px = g.createImageData(width, height);
    let seed = 7;
    for (let i = 0; i < px.data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      px.data[i] = i % 4 === 3 ? 255 : seed % 256;
    }
    g.putImageData(px, 0, 0);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), width, height };
  });
}

test('the library reads whole through its proxy: eleven books, 202 chapters, each code once', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-data-lib'));
  const r = await page.request.get('/api/fashion-law/library');
  expect(r.status(), await r.text()).toBe(200);
  const index = (await r.json()) as LibraryIndex;
  expect(index.books).toHaveLength(11);
  const codes = index.books.flatMap((b) => b.chapters.map((c) => c.code));
  expect(codes).toHaveLength(202);
  expect(new Set(codes).size).toBe(202);
});

test('a draft, a saved answer and a picture go through the proxies and come back', async ({ page, context }) => {
  test.setTimeout(90_000);
  await useSession(context, await seedOrg('fl-data-writes'));
  await page.goto('/fashion-law');
  await pageReady(page);
  const request = page.request;

  // A draft: what is put is what is read, and putting a letter leaves the stored dossier as it was.
  // (Until a dossier is stored, each read offers a fresh blank one: there is nothing to keep the same.)
  // Each write names the version its copy was read at (null: nothing stored yet), as the page's saver does.
  const first = await state(request);
  const kept = await request.put('/api/fashion-law/drafts/dossier', { data: { body: { ...first.dossier, title: 'Monsoon capsule' }, basedOn: first.versions.dossier } });
  expect(kept.status(), await kept.text()).toBe(200);
  const before = await state(request);
  expect(before.dossier.title).toBe('Monsoon capsule');
  const letter = { ...blankLetter(), me: 'Marigold Studio', product: 'Block-print kurta' };
  const put = await request.put('/api/fashion-law/drafts/letter', { data: { body: letter, basedOn: before.versions.letter } });
  expect(put.status(), await put.text()).toBe(200);
  expect(((await put.json()) as { version?: unknown }).version).toEqual(expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/));
  expect((await state(request)).letter).toEqual(letter);
  expect((await state(request)).dossier).toEqual(before.dossier);

  // A saved answer: kept, then removed with a 204 that the proxy passes on empty.
  const id = '6f1c3c39-2a55-4c1e-9f8a-0d0c2f7e1a11';
  const saved = await askAndSave(request, id, 'How long does a registered design last?', 'DA-4');
  expect(saved.status, saved.text).toBe(201);
  expect((JSON.parse(saved.text) as { answer: SavedAnswer }).answer.id).toBe(id);
  expect((await state(request)).answers.map((a) => a.id)).toContain(id);
  const removed = await request.delete(`/api/fashion-law/answers/${id}`);
  expect(removed.status()).toBe(204);
  expect(await removed.text()).toBe('');
  expect((await state(request)).answers.map((a) => a.id)).not.toContain(id);

  // A large picture: a data URL of more than a megabyte goes through, and its bytes come back as a JPEG.
  const jpeg = await bigJpeg(page);
  expect(jpeg.dataUrl.length).toBeGreaterThan(1_000_000);
  const up = await request.post('/api/fashion-law/images', { data: jpeg });
  expect(up.status(), await up.text()).toBeLessThan(300);
  const { sha } = (await up.json()) as { sha: string };
  expect(sha).toMatch(/^[0-9a-f]{64}$/);
  const img = await request.get(`/api/fashion-law-image/${sha}`);
  expect(img.status()).toBe(200);
  expect(img.headers()['content-type']).toBe('image/jpeg');
  expect((await img.body()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  // A picture that is not one of this person's is not served.
  const other = await request.get(`/api/fashion-law-image/${'0'.repeat(64)}`);
  expect(other.status()).toBe(404);
});

test('with the API in place no tab says a read failed, and Saved counts what is kept', async ({ page, context }) => {
  await useSession(context, await seedOrg('fl-data-tabs'));
  const answer = await askAndSave(page.request, '0c7d8a52-3b8e-4a8f-8d1f-5b3c2a9e7f10', 'How long does a registered design last?', 'DA-4');
  expect(answer.status, answer.text).toBe(201);
  await page.goto('/fashion-law');
  await pageReady(page);
  for (const t of LAW_TAB_LIST) {
    await page.getByTestId(`fl-tabbtn-${t.key}`).click();
    await expect(page.getByTestId('fl-app')).toHaveAttribute('data-tab', t.key);
    await expect(page.getByTestId('fl-loading')).toHaveCount(0);
    await expect(page.getByTestId('fl-read-failed')).toHaveCount(0);
  }
  await expect(page.getByTestId('fl-saved-count')).toHaveText('1');
});
