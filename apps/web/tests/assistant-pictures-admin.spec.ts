/**
 * A NOTE'S PICTURES, AS AN ADMIN PUTS THEM ON — /admin ▸ Site ▸ Assistant ▸ Add data ▸ a note's View
 * (components/cms/assistant/PicturesEditor.tsx; 0235).
 *
 * Asserted where the admin works, and checked against what the server kept:
 *   - two pictures uploaded from the drawer appear under the addresses of their own bytes;
 *   - a caption typed a letter at a time stays in its field, and the order changes with Earlier and Later;
 *   - nothing is kept until Save, and Unsaved says so; after Save the server holds this order and these captions;
 *   - the same picture twice, and a file that is not a picture, are refused one by one, by name;
 *   - a picture that has since been on a mood board is flagged and its place says it is withheld (its address no
 *     longer opens it, 0237), and Save waits until it is removed;
 *   - a file in the library says pictures go on notes.
 *
 * The pictures are built in code, a colour each picked at random: no media file, and nothing else in the run has
 * the same bytes. Every row is found by its sha256 or by the id the server gave it.
 */
import { createHash, randomBytes } from 'node:crypto';

import { expect, test, type Locator, type Page } from '@playwright/test';

import type { AssistantItem, AssistantItemPicture } from '../lib/assistant-contract';
import { addNote, adminState, restore, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { seedOrg, useSession } from './fixtures';
import { png, withOwner } from './moodboard-helpers';

const NOTE = uniqueWord();
const TITLE = `Pictures admin note ${NOTE}`;
const CAPTION = 'Front of the kurta, with the yoke';

function picture(): { bytes: Buffer; sha: string } {
  const c = randomBytes(3);
  const bytes = png(30, 40, [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
let noteId = '';
let fileId = '';

function who(): AssistantAdmin {
  if (admin === null) throw new Error('the admin was not made in beforeAll');
  return admin;
}

test.beforeAll(async ({ browser }) => {
  // A platform admin with a verified address, as the other /admin specs make one, so no page holds them at a banner.
  const org = await seedOrg('assistant-pictures-admin');
  await withOwner(async (sql) => { await sql`update users set is_platform_admin = true, email_verified_at = now() where id = ${org.userId}::uuid`; });
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  const found = await adminState(ctx.request);
  admin = { ctx, request: ctx.request, before: { settings: found.settings, messages: found.messages } };
  const note = await addNote(admin, { title: TITLE, text: `${NOTE} is the note the pictures go on.`, places: ['all'] });
  made.itemIds.push(note.id);
  noteId = note.id;
  // In the note's own project, named by its id: the file sits in the same library as the note.
  const r = await admin.request.post('/api/admin/cms/assistant/items/file', {
    data: { projectId: note.projectId, places: ['all'], file: { name: `${uniqueWord()}.txt`, type: 'text/plain', data: Buffer.from(`${uniqueWord()} is a line in a text file.`).toString('base64') } },
  });
  expect(r.ok(), `adding a file: ${await r.text()}`).toBe(true);
  fileId = (await r.json() as AssistantItem).id;
  made.itemIds.push(fileId);
});

test.afterAll(async () => {
  if (admin !== null) await restore(admin, made);
});

async function kept(): Promise<AssistantItemPicture[]> {
  const r = await who().request.get(`/api/admin/cms/assistant/items/${noteId}/pictures`);
  expect(r.status()).toBe(200);
  return await r.json() as AssistantItemPicture[];
}

/** /admin ▸ Site ▸ Assistant ▸ Add data, and the drawer of the item `id`. */
async function drawerOf(page: Page, id: string): Promise<Locator> {
  await page.goto('/admin/assistant');
  await expect(page.getByTestId('cms-assistant')).toBeVisible();
  await page.getByTestId('cms-assistant').locator('[data-tab="add"]').click();
  const view = page.getByTestId('cms-as-view-add');
  await expect(view).toBeVisible();
  await view.locator(`[data-testid="cms-as-item"][data-item="${id}"]`).getByTestId('cms-as-item-view').click();
  const drawer = page.getByTestId('cms-as-item-drawer');
  await expect(drawer).toBeVisible();
  return drawer;
}

const order = (pics: Locator): Promise<(string | null)[]> => pics.evaluateAll((els) => els.map((e) => e.getAttribute('data-sha')));

test('pictures go on a note with captions, in the admin’s order, and are kept only by Save', async () => {
  const page = await who().ctx.newPage();
  const front = picture();
  const back = picture();
  const drawer = await drawerOf(page, noteId);
  const section = drawer.getByTestId('cms-as-pics');
  await expect(section.getByTestId('cms-as-pics-none')).toHaveText('No pictures on this note.');

  await section.getByTestId('cms-as-pics-add').setInputFiles([
    { name: 'front.png', mimeType: 'image/png', buffer: front.bytes },
    { name: 'back.png', mimeType: 'image/png', buffer: back.bytes },
  ]);
  const pics = section.getByTestId('cms-as-pic');
  await expect(pics).toHaveCount(2);
  await expect.poll(() => order(pics)).toEqual([front.sha, back.sha]);
  await expect(section.getByTestId('cms-as-unsaved')).toBeVisible();
  expect(await kept(), 'uploading alone kept something on the note').toEqual([]);

  const frontRow = section.locator(`[data-testid="cms-as-pic"][data-sha="${front.sha}"]`);
  const caption = frontRow.getByLabel('Caption');
  await caption.pressSequentially(CAPTION);
  await expect(caption).toHaveValue(CAPTION);
  // The picture is named by its caption as it is typed; the other by the note.
  await expect(frontRow.getByRole('img')).toHaveAccessibleName(CAPTION);
  await expect(section.locator(`[data-testid="cms-as-pic"][data-sha="${back.sha}"]`).getByRole('img')).toHaveAccessibleName(`Picture from ${TITLE}`);

  await frontRow.getByRole('button', { name: 'Later' }).click();
  await expect.poll(() => order(pics)).toEqual([back.sha, front.sha]);
  await expect(caption).toHaveValue(CAPTION);

  await section.getByRole('button', { name: 'Save pictures' }).click();
  await expect(section.getByTestId('cms-as-unsaved')).toHaveCount(0);
  await expect.poll(kept).toEqual([
    { sha256: back.sha, position: 0, caption: null, withheld: false },
    { sha256: front.sha, position: 1, caption: CAPTION, withheld: false },
  ]);

  // The same picture again, and a text file, are refused by name; the list is as it was.
  await section.getByTestId('cms-as-pics-add').setInputFiles([
    { name: 'front-again.png', mimeType: 'image/png', buffer: front.bytes },
    { name: 'measurements.txt', mimeType: 'text/plain', buffer: Buffer.from('chest 38') },
  ]);
  const problems = section.getByTestId('cms-as-pics-problem');
  await expect(problems).toHaveText(['front-again.png: That picture is already on this note.', 'measurements.txt: upload a JPG, PNG or WebP image.']);
  await expect.poll(() => order(pics)).toEqual([back.sha, front.sha]);
  await expect(section.getByTestId('cms-as-unsaved')).toHaveCount(0);

  // A fresh drawer reads back what was saved.
  const again = await drawerOf(page, noteId);
  const againPics = again.getByTestId('cms-as-pic');
  await expect(againPics).toHaveCount(2);
  await expect.poll(() => order(againPics)).toEqual([back.sha, front.sha]);
  await expect(again.locator(`[data-testid="cms-as-pic"][data-sha="${front.sha}"]`).getByLabel('Caption')).toHaveValue(CAPTION);
  await page.close();
});

test('a picture since saved to a mood board is flagged, and Save waits until it is removed', async () => {
  const page = await who().ctx.newPage();
  const before = await kept();
  expect(before.length, 'the first test left no pictures to mark').toBe(2);
  const [first, second] = before;
  if (first === undefined || second === undefined) throw new Error('impossible: two pictures read back as fewer');
  await withOwner(async (sql) => { await sql`insert into reference_only_pictures (sha256, origin) values (${first.sha256}, 'moodboard')`; });

  const drawer = await drawerOf(page, noteId);
  const section = drawer.getByTestId('cms-as-pics');
  const held = section.locator(`[data-testid="cms-as-pic"][data-sha="${first.sha256}"]`);
  await expect(held).toHaveAttribute('data-withheld', 'yes');
  await expect(held.getByTestId('cms-as-pic-withheld')).toHaveText(
    'Not shown in the chat: this picture has been on a mood board or in the Image workspace, so it is for reference only.');
  await expect(section.locator(`[data-testid="cms-as-pic"][data-sha="${second.sha256}"]`)).toHaveAttribute('data-withheld', 'no');
  // Its address no longer opens it (0237), so its place says so and nothing is drawn broken; the other is still drawn.
  await expect(held.getByTestId('cms-as-pic-gone')).toHaveText('Picture withheld');
  await expect(held.locator('img')).toHaveCount(0);
  const shownRow = section.locator(`[data-testid="cms-as-pic"][data-sha="${second.sha256}"]`);
  await expect(shownRow.locator('img')).toHaveCount(1);
  await expect.poll(() => shownRow.locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  await expect(section.getByTestId('cms-as-pics-blocked')).toHaveText(
    'Remove the pictures that are not shown before saving: a reference-only picture cannot be put on a note again.');

  // An edit with it still there cannot be saved.
  const caption = section.locator(`[data-testid="cms-as-pic"][data-sha="${second.sha256}"]`).getByLabel('Caption');
  await caption.fill('');
  await caption.pressSequentially('Side view');
  await expect(caption).toHaveValue('Side view');
  await expect(section.getByRole('button', { name: 'Save pictures' })).toBeDisabled();

  await held.getByRole('button', { name: 'Remove' }).click();
  await expect(section.getByTestId('cms-as-pics-blocked')).toHaveCount(0);
  await section.getByRole('button', { name: 'Save pictures' }).click();
  await expect(section.getByTestId('cms-as-unsaved')).toHaveCount(0);
  await expect.poll(kept).toEqual([{ sha256: second.sha256, position: 0, caption: 'Side view', withheld: false }]);
  await page.close();
});

test('a file in the library says pictures go on notes', async () => {
  const page = await who().ctx.newPage();
  const drawer = await drawerOf(page, fileId);
  await expect(drawer.getByTestId('cms-as-pics-notes-only')).toHaveText('Pictures go on notes. Write a note about this file and add the pictures to it.');
  await expect(drawer.getByTestId('cms-as-pics')).toHaveCount(0);
  await page.close();
});
