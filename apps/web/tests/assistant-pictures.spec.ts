/**
 * A QUOTED NOTE'S PICTURES, AS A VISITOR SEES THEM — sir's 19 December call: costume is visual, so an answer that
 * quotes a note shows the pictures an admin put on it (0235; components/studio/AssistantPictures.tsx).
 *
 * The admin side is set up through its routes (the admin's own screen has its spec, assistant-pictures-admin): two
 * pictures built in code, uploaded, and put on a note, one with a caption and one without. Then, signed out:
 *   - the answer that quotes the note shows both, in the admin's order, each marked as the note's [1], each named by
 *     its caption or by the note's title, and each actually loading from its permanent address;
 *   - a picture opens in the lightbox, which takes focus, moves with the arrows, and gives focus back on Escape;
 *   - a picture that later turns out to have been on a mood board stops being shown, and the admin is told why.
 *
 * Every picture is found by its sha256 — the address of its own bytes — never by its place on the screen. Each is a
 * colour chosen at random, so nothing else in the run has the same bytes.
 */
import { createHash, randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import type { AssistantItemPicture, AssistantPictureInput } from '../lib/assistant-contract';
import { addNote, assistantAdmin, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { png, withOwner } from './moodboard-helpers';

const PATH = '/about/innovations';
const NOTE = [uniqueWord(), uniqueWord()] as const;
const TITLE = `Pictures note ${NOTE[0]}`;
const CAPTION = `Front of the ${uniqueWord()} kurta`;
const QUESTION = `${NOTE[0]} ${NOTE[1]}`;
/** 0227's sentence, word for word (the API's REFERENCE_ONLY_SENTENCE): why a picture an admin chose is refused. */
const REFERENCE_ONLY = 'This picture has been on a mood board or in the Image workspace. Those pictures are for reference only and cannot be published on the portal.';

/** A picture nothing else holds: 24 × 32, one colour picked at random. */
function picture(): Buffer {
  const c = randomBytes(3);
  return png(24, 32, [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]);
}

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
let noteId = '';
let front = '';
let back = '';

function who(): AssistantAdmin {
  if (admin === null) throw new Error('the admin was not made in beforeAll');
  return admin;
}

/** Uploaded as the admin's screen uploads it; the address it comes back with is the sha256 of exactly these bytes. */
async function upload(bytes: Buffer): Promise<string> {
  const r = await who().request.post('/api/admin/cms/images', { data: { dataUrl: `data:image/png;base64,${bytes.toString('base64')}`, purpose: 'assistant_note' } });
  expect(r.ok(), `uploading a picture: ${await r.text()}`).toBe(true);
  const { sha } = await r.json() as { sha: string };
  expect(sha).toBe(createHash('sha256').update(bytes).digest('hex'));
  return sha;
}

async function putPictures(pictures: AssistantPictureInput[]): Promise<AssistantItemPicture[]> {
  const r = await who().request.put(`/api/admin/cms/assistant/items/${noteId}/pictures`, { data: { pictures } });
  expect(r.status(), `putting the note's pictures: ${await r.text()}`).toBe(200);
  return await r.json() as AssistantItemPicture[];
}

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-pictures');
  await setSettings(admin, { onSite: true });
  const note = await addNote(admin, { title: TITLE, text: `${NOTE[0]} ${NOTE[1]} is the fitting note with pictures.`, places: ['all'] });
  made.itemIds.push(note.id);
  noteId = note.id;
  front = await upload(picture());
  back = await upload(picture());
  expect(front).not.toBe(back);
  const saved = await putPictures([{ sha256: front, caption: `  ${CAPTION} ` }, { sha256: back, caption: null }]);
  // The admin's order, the caption tidied, nothing withheld.
  expect(saved).toEqual([
    { sha256: front, position: 0, caption: CAPTION, withheld: false },
    { sha256: back, position: 1, caption: null, withheld: false },
  ]);
});

test.afterAll(async () => {
  if (admin !== null) await restore(admin, made);
});

test('the answer shows the note’s pictures, named, in the admin’s order, and they open in the lightbox', async ({ page }) => {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  const input = corner.getByTestId('ai-helper-input');
  await input.pressSequentially(QUESTION);
  await expect(input).toHaveValue(QUESTION);
  await input.press('Enter');

  const reply = corner.getByTestId('assistant-reply');
  await expect(reply).toHaveCount(1);
  await expect(reply).toHaveAttribute('data-kind', 'answer');
  const thumbs = reply.getByTestId('assistant-picture');
  await expect(thumbs).toHaveCount(2);
  // The order is the claim here: the admin's, front then back.
  await expect.poll(() => thumbs.evaluateAll((els) => els.map((e) => e.getAttribute('data-sha')))).toEqual([front, back]);

  const frontThumb = reply.locator(`[data-testid="assistant-picture"][data-sha="${front}"]`);
  const backThumb = reply.locator(`[data-testid="assistant-picture"][data-sha="${back}"]`);
  for (const t of [frontThumb, backThumb]) {
    await expect(t).toHaveAttribute('data-item', noteId);
    await expect(t).toHaveAttribute('data-source', '1');
  }
  // Named by the caption, or by the note when there is none, and by the [1] of the source it is from: the same words
  // for the eye (the tooltip, and the badge on it) and the ear.
  await expect(frontThumb).toHaveAccessibleName(`${CAPTION} [1]`);
  await expect(frontThumb).toHaveAttribute('title', `${CAPTION} [1]`);
  await expect(backThumb).toHaveAccessibleName(`Picture from ${TITLE} [1]`);
  await expect(backThumb).toHaveAttribute('title', `Picture from ${TITLE} [1]`);
  await expect(frontThumb.locator('.sv-asst-pic-n')).toHaveText('[1]');
  // Each one loads, from its permanent address.
  for (const [t, sha] of [[frontThumb, front], [backThumb, back]] as const) {
    const img = t.locator('img');
    await expect(img).toHaveAttribute('src', `/api/cms-image/${sha}`);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0)), { message: `the picture ${sha} did not load` }).toBe(24);
  }

  await backThumb.click();
  const box = page.getByTestId('assistant-lightbox');
  await expect(box).toHaveAttribute('data-sha', back);
  await expect(box.getByTestId('mtm-lightbox')).toBeVisible();
  await expect(box.getByTestId('mtm-lightbox-count')).toHaveText('2 / 2');
  await expect(box).toContainText('Quoted from [1]');
  await expect(box.getByRole('img', { name: `Picture from ${TITLE}` })).toBeVisible();
  // In the design's own colours, though it opens outside the design's page: its red heading, as on Made to Measure.
  await expect(box.locator('.mtm__lbi h4')).toHaveCSS('color', 'rgb(179, 32, 47)');
  await expect(box.getByTestId('mtm-lightbox-close')).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(box).toHaveAttribute('data-sha', front);
  await expect(box.getByTestId('mtm-lightbox-count')).toHaveText('1 / 2');
  await expect(box.getByRole('img', { name: CAPTION })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  // Back to the thumbnail that opened it, and the corner still open.
  await expect(backThumb).toBeFocused();
  await expect(corner).toBeVisible();

  // Saved as a PDF, the pictures are on the sheet too, each arrived, and Print is offered once they have.
  await corner.getByTestId('assistant-doc-open').click();
  const sheet = page.getByTestId('assistant-doc');
  const printed = sheet.getByTestId('assistant-doc-picture');
  await expect(printed).toHaveCount(2);
  await expect.poll(() => printed.locator('img').evaluateAll((els) => els.map((el) => {
    const img = el as HTMLImageElement;
    return img.complete && img.naturalWidth > 0;
  })), { message: 'a picture on the sheet did not load' }).toEqual([true, true]);
  const print = sheet.getByTestId('assistant-doc-print');
  await expect(print).toHaveText('Print / Save as PDF');
  await expect(print).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('a picture that turns out to have been on a mood board is withheld, and the admin is told why', async ({ page }) => {
  // Marked the way a mood board marks what is saved to it (0227): after it was put on the note.
  await withOwner(async (sql) => { await sql`insert into reference_only_pictures (sha256, origin) values (${back}, 'moodboard')`; });

  const r = await who().request.get(`/api/admin/cms/assistant/items/${noteId}/pictures`);
  expect(r.status()).toBe(200);
  const listed = await r.json() as AssistantItemPicture[];
  expect(listed.map((p) => [p.sha256, p.withheld])).toEqual([[front, false], [back, true]]);

  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  const input = corner.getByTestId('ai-helper-input');
  await input.pressSequentially(QUESTION);
  await input.press('Enter');
  const reply = corner.getByTestId('assistant-reply');
  await expect(reply).toHaveAttribute('data-kind', 'answer');
  const thumbs = reply.getByTestId('assistant-picture');
  await expect(thumbs).toHaveCount(1);
  await expect(thumbs).toHaveAttribute('data-sha', front);
  // Withheld is not "unreadable": the visitor is not told a picture is missing.
  await expect(reply.getByTestId('assistant-pictures-unread')).toHaveCount(0);

  // Putting it back on is refused, with the register's own sentence.
  const again = await who().request.put(`/api/admin/cms/assistant/items/${noteId}/pictures`, { data: { pictures: [{ sha256: back, caption: null }] } });
  expect(again.status()).toBe(409);
  expect(await again.json()).toEqual({ error: REFERENCE_ONLY, code: 'reference_only' });
});
