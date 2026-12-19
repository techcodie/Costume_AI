/**
 * SIR'S ASSISTANT IN THE CHAT CORNER, AS A VISITOR MEETS IT — his "CostumeAI assistant · version 1" (design/uploads/
 * assistant-v1-19-dec.html, 19 December 2026), drawn in his corner (components/studio/StudioChat.tsx).
 *
 * Signed out, on one of the About pages, with the assistant switched on and a note in its library (on alone leaves
 * no corner for a visitor while the library is empty), asserted where the visitor reads it:
 *   - the corner opens on the opening line and the quick questions an admin set for that page, and says its
 *     answers are quoted from the library;
 *   - a question answered from a note seeded through the admin API is quoted with [1], [1] names the note, and
 *     pressing [1] goes to it;
 *   - the first on-topic search that finds nothing brings no prompt; the second in a row brings "Talk to our team"
 *     and "Book a demo", to the contact page with ?type=team and ?type=demo;
 *   - a quiet visitor is offered the team or a demo after the admin's seconds of silence;
 *   - an attached .txt goes with the next question only, is read, and is quoted as the visitor's own file;
 *   - a file of the wrong type, and one over the limit, are refused in the browser: the next question carries
 *     no file at all.
 *
 * The questions are built from words nothing else holds (uniqueWord), so what the library already contains cannot
 * answer them or outrank the note. The assistant's switch, pages and library are the platform's, shared by every
 * spec: the settings are put back, and the note and the page removed, whatever happens.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { formatBytes, withType } from '../lib/assistant-chat';
import type { AssistantConfig } from '../lib/assistant-contract';
import { addNote, addPage, assistantAdmin, publicConfig, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';

/** One of the About pages: open to anybody, and drawn in sir's frame, which carries the corner. */
const PATH = '/about/innovations';
const TOPIC = uniqueWord();
const NOTE = [uniqueWord(), uniqueWord()] as const;
const FILE_WORDS = [uniqueWord(), uniqueWord()] as const;
const NOTE_TITLE = `Fitting note ${NOTE[0]}`;
const OPENING = `You are reading about what is new in the studio, ${uniqueWord()}. Ask me how any of it works.`;
const QUICK = [`What does the ${NOTE[0]} note say?`, 'Where are the fitting rooms?'];
/** The shortest silence the admin may set (3–600 seconds), so the nudge is seen without a long wait. */
const IDLE_SECONDS = 3;

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
let pageId = '';
let config: AssistantConfig | null = null;

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-corner');
  await setSettings(admin, { onSite: true, idleSeconds: IDLE_SECONDS, topicWords: `${admin.before.settings.topicWords} ${TOPIC}`.trim() });
  const note = await addNote(admin, { title: NOTE_TITLE, text: `${NOTE[0]} ${NOTE[1]} is the sample fitting note for the chat corner.`, places: ['all'] });
  made.itemIds.push(note.id);
  const opening = await addPage(admin, { name: 'Innovations', match: PATH, menuId: null, opening: OPENING, quick: QUICK });
  made.pageIds.push(opening.id);
  pageId = opening.id;
  config = await publicConfig(admin.request, PATH);
  expect(config.opening.pageId, 'the page opening read back is not the one just added').toBe(pageId);
});

test.afterAll(async () => {
  if (admin !== null) await restore(admin, made);
});

function cfg(): AssistantConfig {
  if (config === null) throw new Error('the corner’s config was not read in beforeAll');
  return config;
}

/** The About page, signed out, and its corner open. */
async function openCorner(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  return corner;
}

async function ask(corner: Locator, question: string): Promise<void> {
  const input = corner.getByTestId('ai-helper-input');
  await input.pressSequentially(question);
  await expect(input).toHaveValue(question);
  await input.press('Enter');
  await expect(input).toHaveValue('');
}

test('a visitor meets the page’s own opening line and quick questions, and is told the answers are quoted', async ({ page, context }) => {
  expect(await context.cookies(), 'this visitor is meant to be signed out').toEqual([]);
  const corner = await openCorner(page);
  await expect(corner.getByTestId('assistant-name')).toHaveText(cfg().bot);
  const opening = corner.getByTestId('assistant-opening');
  await expect(opening).toHaveAttribute('data-page', pageId);
  await expect(opening).toHaveText(OPENING);
  await expect(corner.getByTestId('assistant-quick')).toHaveText(QUICK);
  await expect(corner.getByTestId('assistant-how')).toHaveText('Answers are quoted from our library, with where each one comes from.');
  // His earlier chips belong to the members' helper, not to the assistant.
  await expect(corner.getByTestId('ai-helper-chip')).toHaveCount(0);
});

test('a question the library answers is quoted with [1], and [1] is the note it came from', async ({ page }) => {
  const corner = await openCorner(page);
  await ask(corner, `${NOTE[0]} ${NOTE[1]}`);
  const reply = corner.getByTestId('assistant-reply');
  await expect(reply).toHaveCount(1);
  await expect(reply).toHaveAttribute('data-kind', 'answer');
  await expect(reply.locator('[data-testid="assistant-passage"][data-source="1"]')).toContainText(`${NOTE[0]} ${NOTE[1]} is the sample fitting note`);
  const cite = reply.locator('[data-testid="assistant-cite"][data-source="1"]');
  await expect(cite).toHaveCount(1);
  await expect(cite).toHaveText('[1]');
  const source = reply.locator('[data-testid="assistant-source"][data-n="1"]');
  await expect(source).toHaveText(`[1] ${NOTE_TITLE}`);
  await expect(source).toHaveAttribute('data-own', 'no');
  await cite.click();
  await expect(source).toBeFocused();
});

test('the second search in a row that finds nothing offers the team and a demo, at the contact page', async ({ page }) => {
  const corner = await openCorner(page);
  const misses = corner.locator('[data-testid="assistant-reply"][data-kind="notfound"]');
  const offer = corner.locator('[data-testid="assistant-prompt"][data-why="misses"]');

  // On topic (the topic word the spec added), and in no passage: nothing found, and no offer yet.
  await ask(corner, TOPIC);
  await expect(misses).toHaveCount(1);
  await expect(misses).toHaveText(cfg().messages.notfound);
  await expect(offer).toHaveCount(0);

  await ask(corner, `${TOPIC} ${uniqueWord()}`);
  await expect(misses).toHaveCount(2);
  await expect(offer).toHaveCount(1);
  await expect(offer.locator('p')).toHaveText(cfg().messages.confused);
  const team = offer.getByTestId('assistant-team');
  const demo = offer.getByTestId('assistant-demo');
  await expect(team).toHaveText(cfg().messages.team);
  await expect(team).toHaveAttribute('href', withType(cfg().contactHref, 'team'));
  await expect(demo).toHaveText(cfg().messages.demo);
  await expect(demo).toHaveAttribute('href', withType(cfg().contactHref, 'demo'));
});

test('a visitor who goes quiet after an answer is offered the team or a demo', async ({ page }) => {
  const corner = await openCorner(page);
  await ask(corner, `${NOTE[0]} ${NOTE[1]}`);
  await expect(corner.locator('[data-testid="assistant-reply"][data-kind="answer"]')).toHaveCount(1);
  const nudge = corner.locator('[data-testid="assistant-prompt"][data-why="idle"]');
  await expect(nudge).toHaveCount(1, { timeout: (IDLE_SECONDS + 10) * 1000 });
  await expect(nudge.locator('p')).toHaveText(cfg().messages.nudge);
  await expect(nudge.getByTestId('assistant-team')).toHaveAttribute('href', withType(cfg().contactHref, 'team'));
});

test('an attached .txt goes with the next question, is read, and is quoted as the visitor’s own file', async ({ page }) => {
  const corner = await openCorner(page);
  const name = 'fitting-notes.txt';
  await corner.getByTestId('assistant-file').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(`${FILE_WORDS[0]} ${FILE_WORDS[1]} is written in the visitor’s own notes.`),
  });
  await expect(corner.getByTestId('assistant-attached')).toContainText(name);
  await expect(corner.getByTestId('assistant-line')).toHaveText(cfg().messages.fileOk);

  await ask(corner, `${FILE_WORDS[0]} ${FILE_WORDS[1]}`);
  await expect(corner.getByTestId('assistant-asked-file')).toHaveText(`Attached: ${name}`);
  const reply = corner.getByTestId('assistant-reply');
  await expect(reply).toHaveCount(1);
  await expect(reply.getByTestId('assistant-file-read')).toHaveAttribute('data-read', 'text');
  await expect(reply.getByTestId('assistant-file-read')).toHaveText(`Your file “${name}” was read with your question.`);
  await expect(reply).toHaveAttribute('data-kind', 'answer');
  const own = reply.locator('[data-testid="assistant-source"][data-own="yes"]');
  await expect(own).toHaveCount(1);
  await expect(own).toContainText('your file');
  // For that question only.
  await expect(corner.getByTestId('assistant-attached')).toHaveCount(0);
});

test('a file of the wrong type, or over the limit, is refused in the browser and never sent', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/assistant/chat') sent.push(r.postData() ?? ''); });
  const corner = await openCorner(page);
  const picker = corner.getByTestId('assistant-file');

  await picker.setInputFiles({ name: 'sketch.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
  await expect(corner.locator('[data-testid="assistant-note"][data-problem="type"]')).toHaveText(`sketch.png: ${cfg().messages.fileType}`);

  const limitMB = Math.min(5, cfg().maxFileMB);
  const big = Buffer.alloc(limitMB * 1024 * 1024 + 1, 0x61);
  await picker.setInputFiles({ name: 'lookbook.pdf', mimeType: 'application/pdf', buffer: big });
  await expect(corner.locator('[data-testid="assistant-note"][data-problem="size"]'))
    .toHaveText(`lookbook.pdf (${formatBytes(big.length)}): ${cfg().messages.fileSize} The limit is ${limitMB} MB.`);
  await expect(corner.getByTestId('assistant-attached')).toHaveCount(0);

  // The next question goes with no file.
  await ask(corner, `${NOTE[0]} ${NOTE[1]}`);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  await expect(corner.getByTestId('assistant-asked-file')).toHaveCount(0);
  expect(sent, 'one question was asked').toHaveLength(1);
  const body = JSON.parse(sent[0] ?? '{}') as Record<string, unknown>;
  expect(body['question']).toBe(`${NOTE[0]} ${NOTE[1]}`);
  expect(body['path']).toBe(PATH);
  expect(body).not.toHaveProperty('file');
});
