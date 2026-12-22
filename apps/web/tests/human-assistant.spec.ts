/**
 * THE HUMAN ASSISTANT, AS A VISITOR AND AN ADMIN MEET HER — the client's assistant v2, tab 08 (22 December 2026):
 * "A calm voice at the bottom of the chat that answers and takes spoken commands", by default, without fail
 * (components/studio/HumanAssistant.tsx, lib/human-assistant.ts, lib/assistant-commands.ts).
 *
 * The browser's recogniser and voice are stood in for (tests/speech-fakes.ts). Asserted where a person meets it:
 *   - the first time the corner opens it asks "Voice or text?", for the whole chat; Voice opens her panel, she greets
 *     in her voice at her speed, and listens; the answer is kept in this browser, and Back to chat makes it text;
 *   - her commands, spoken, typed on her line, and from her chips: what did I ask, slower, stop and Speak, read the
 *     summary, say that again, put it in a PDF, a menu opened by name (in English and in Hinglish) where her voice
 *     carries on, and the team's contact page;
 *   - a browser that cannot listen records a clip for a signed-in member, and "Done speaking" sends it;
 *   - her tab in the assistant's admin: renamed and saved, she is called by her new name; told she may not open
 *     pages, she says where the page is instead;
 *   - at phone width, the chooser and her panel stay inside the screen;
 *   - on another website (0242), in its chat frame: she speaks with THAT website's settings, and a menu she is asked
 *     for takes the website's own page there.
 *
 * The assistant's switch, library and her settings are the platform's, shared by every spec: put back whatever happens.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantItem, AssistantWebsite } from '../lib/assistant-contract';

import { noPlaceLine } from '../lib/assistant-commands';
import { CLIP_NOTE } from '../lib/clip-ear';
import { fillName, HER, HUMAN_DEFAULTS, slowerOf, styleOf, VOICE_CHOICE_KEY, type HumanSettings } from '../lib/human-assistant';
import { addNote, assistantAdmin, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { seedOrg, useSession } from './fixtures';
import { WEB_ORIGIN } from './ports';
import { fakeSpeech, finishSaying, hear, NEERJA, record, type TalkWindow } from './speech-fakes';

const PATH = '/about/innovations';
const NOTE = [uniqueWord(), uniqueWord()] as const;
const QUESTION = `${NOTE[0]} ${NOTE[1]}`;
const NOTE_SENTENCE = `${NOTE[0]} ${NOTE[1]} is the sample fitting note for the human assistant`;
const GREETING = fillName(HUMAN_DEFAULTS.greeting, HUMAN_DEFAULTS.name);
const HER_PATH = '/api/admin/cms/assistant/human';

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };
/** Her settings as this spec found them, put back after. */
let herBefore: HumanSettings | null = null;

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'human-assistant');
  await setSettings(admin, { onSite: true });
  const note = await addNote(admin, { title: `Human note ${NOTE[0]}`, text: `${NOTE_SENTENCE}.`, places: ['all'] });
  made.itemIds.push(note.id);
  const r = await admin.request.get(HER_PATH);
  expect(r.status(), `her settings: ${await r.text()}`).toBe(200);
  const { updatedAt: _at, ...settings } = await r.json() as HumanSettings & { updatedAt: string };
  herBefore = settings;
});

/** Set by a test that changes her settings, so the next test starts from them as found. */
let herChanged = false;

test.afterEach(async () => {
  if (!herChanged || admin === null || herBefore === null) return;
  const r = await admin.request.put(HER_PATH, { data: herBefore });
  expect(r.status(), `her settings put back: ${await r.text()}`).toBe(200);
  herChanged = false;
});

test.afterAll(async () => {
  if (admin === null) return;
  const problems: string[] = [];
  if (herBefore !== null) {
    const r = await admin.request.put(HER_PATH, { data: herBefore }).catch(() => null);
    if (r === null || !r.ok()) problems.push('her settings');
  }
  await restore(admin, made);
  expect(problems, 'not put back').toEqual([]);
});

const status = (corner: Locator): Locator => corner.getByTestId('assistant-talk-status');
const spokenTexts = async (page: Page): Promise<string[]> => (await record(page)).spoken.map((s) => s.text);

/** The About page with its corner open; the corner is the assistant (the note above is in its library). */
async function openCorner(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  return corner;
}

/**
 * Whatever she is saying, said to its end (a sentence at a time, with her pause between), until she listens: with the
 * recogniser open, or (`clip`) a clip being recorded.
 */
async function untilListening(page: Page, corner: Locator, clip = false): Promise<void> {
  await finishSaying(page, async () => (await status(corner).textContent()) === 'Listening…', 'she never went back to listening');
  await expect.poll(async () => { const r = await record(page); return clip ? r.recording : r.listening; }, { message: 'listening, with no microphone open' }).toBe(true);
}

/**
 * She says `line`, and it is on her panel. She says it a sentence at a time with her pause between, so the stand-in
 * voice is told to finish each sentence until the whole line has been given to it.
 */
async function sheSays(page: Page, corner: Locator, line: string): Promise<void> {
  await expect(corner.getByTestId('assistant-human-says')).toHaveText(line);
  await finishSaying(page, async () => (await spokenTexts(page)).join(' ').includes(line), `she never said: ${line}`);
}

/** Voice, chosen in the corner's first question, and her greeting said to its end. */
async function voiceChosen(page: Page, clip = false): Promise<Locator> {
  const corner = await openCorner(page);
  await expect(corner.getByTestId('assistant-choose')).toBeVisible();
  await corner.getByTestId('assistant-choose-voice').click();
  await expect(corner.getByTestId('assistant-talk-bar')).toBeVisible();
  await sheSays(page, corner, GREETING);
  await untilListening(page, corner, clip);
  return corner;
}

async function oneMicrophone(page: Page): Promise<void> {
  expect((await record(page)).overlaps, 'a recogniser was started while another was still listening').toBe(0);
}

test('the corner asks Voice or text first; Voice opens her, she greets in her voice and listens, and the choice is kept', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await openCorner(page);
  const chooser = corner.getByTestId('assistant-choose');
  await expect(chooser).toContainText('Do you want answers in voice or text?');
  await expect(chooser).toContainText('Your choice applies to the whole chat. You can switch at any time.');
  await expect(corner.getByTestId('assistant-talk')).toHaveText('Human assistant');

  await corner.getByTestId('assistant-choose-voice').click();
  await expect(chooser).toHaveCount(0);
  const panel = corner.getByTestId('assistant-talk-bar');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('assistant-human-name')).toHaveText('Meera');
  await sheSays(page, corner, GREETING);
  // In her voice: the most natural Indian English one the browser has, at her speed and pitch (his 0.9 and 1).
  const first = (await record(page)).spoken[0];
  expect(first, 'nothing was said').toBeDefined();
  expect([first?.text, first?.voice, first?.lang, first?.rate, first?.pitch]).toEqual(['Hello, I am Meera.', NEERJA, 'en-IN', 0.9, 1]);
  // Her lines are in the chat too, under her name ("show text in chat" is on).
  await expect(corner.getByTestId('assistant-voice-line').filter({ hasText: GREETING })).toHaveCount(1);
  await expect(corner.getByTestId('assistant-voice-line').first()).toContainText('Meera · voice');
  await untilListening(page, corner);
  // A sentence at a time, the three of his greeting.
  expect((await record(page)).spoken.map((s) => s.text)).toEqual(['Hello, I am Meera.', 'Take your time.', 'Ask me anything, or tell me what you would like to do.']);
  expect(await page.evaluate((k) => window.localStorage.getItem(k), VOICE_CHOICE_KEY)).toBe('voice');

  // Kept in this browser: the next visit is not asked again, and the corner opens with her greeting.
  await page.reload();
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  await expect(corner.getByTestId('assistant-talk-bar')).toBeVisible();
  await expect(corner.getByTestId('assistant-choose')).toHaveCount(0);
  await sheSays(page, corner, GREETING);
  await untilListening(page, corner);

  // Back to chat: her panel closes, the question box is back, and from now on the corner opens as a chat.
  await corner.getByTestId('assistant-talk-end').click();
  await expect(corner.getByTestId('assistant-talk-bar')).toHaveCount(0);
  await expect(corner.getByTestId('ai-helper-input')).toBeVisible();
  await expect.poll(async () => (await record(page)).listening, { message: 'Back to chat left the microphone open' }).toBe(false);
  expect(await page.evaluate((k) => window.localStorage.getItem(k), VOICE_CHOICE_KEY)).toBe('text');
  await page.reload();
  await page.getByTestId('ai-helper-toggle').click();
  await expect(corner).toBeVisible();
  await expect(corner.getByTestId('assistant-choose')).toHaveCount(0);
  await expect(corner.getByTestId('assistant-talk-bar')).toHaveCount(0);
  // The Human assistant is one tap away, always.
  await expect(corner.getByTestId('assistant-talk')).toBeVisible();
  await oneMicrophone(page);
});

test('Text keeps the corner a chat, and is not asked again', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await openCorner(page);
  await corner.getByTestId('assistant-choose-text').click();
  await expect(corner.getByTestId('assistant-choose')).toHaveCount(0);
  await expect(corner.getByTestId('assistant-talk-bar')).toHaveCount(0);
  const input = corner.getByTestId('ai-helper-input');
  await input.pressSequentially(QUESTION);
  await expect(input).toHaveValue(QUESTION);
  await input.press('Enter');
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  // Nothing is said aloud in a text chat.
  expect(await spokenTexts(page)).toEqual([]);
  await page.reload();
  await page.getByTestId('ai-helper-toggle').click();
  await expect(corner).toBeVisible();
  await expect(corner.getByTestId('assistant-choose')).toHaveCount(0);
});

test('her commands: what did I ask, slower, stop and Speak, and a page opened by name, where she carries on listening', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await voiceChosen(page);

  await hear(page, 'what did I ask');
  await sheSays(page, corner, HER.nothingAsked);
  // What she took it to be is on her panel, so a wrong hearing is seen.
  await expect(corner.getByTestId('assistant-human-heard')).toHaveText('You said: “what did I ask”');
  // What was said to her, and what she said, are in the chat as well.
  await expect(corner.getByTestId('assistant-voice-said').filter({ hasText: 'what did I ask' })).toHaveCount(1);
  await expect(corner.getByTestId('assistant-voice-line').filter({ hasText: HER.nothingAsked })).toHaveCount(1);
  // A command is answered by her, never sent to the library as a question.
  await expect(corner.getByTestId('assistant-asked')).toHaveCount(0);
  await untilListening(page, corner);

  await hear(page, 'slower please');
  await sheSays(page, corner, HER.slower);
  const slower = styleOf(HUMAN_DEFAULTS, slowerOf(1)).rate;
  expect(slower).toBeLessThan(HUMAN_DEFAULTS.rate);
  // Said at the new speed already, both its sentences.
  expect((await record(page)).spoken.filter((s) => HER.slower.includes(s.text)).map((s) => s.rate)).toEqual([slower, slower]);
  await untilListening(page, corner);

  // Tapping Speak while she speaks stops her at once, mid-line, and she listens.
  const second = 'I will speak more slowly.';
  const secondBefore = (await spokenTexts(page)).filter((t) => t === second).length;
  await hear(page, 'phir se bolo');
  await expect(status(corner)).toHaveText('Speaking…');
  await expect.poll(async () => (await record(page)).queued, { message: 'nothing queued to be said' }).toBeGreaterThan(0);
  await corner.getByTestId('assistant-human-speak').click();
  await expect(status(corner)).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).queued).toBe(0);
  await expect.poll(async () => (await record(page)).listening).toBe(true);
  // A place in no menu: she says so, and opens nothing. Her cut-off line never comes back after it.
  await hear(page, 'take me to the moon');
  await sheSays(page, corner, noPlaceLine('the moon'));
  await untilListening(page, corner);
  expect(new URL(page.url()).pathname).toBe(PATH);
  expect((await spokenTexts(page)).filter((t) => t === second)).toHaveLength(secondBefore);

  await hear(page, 'stop');
  await sheSays(page, corner, HER.wait);
  await finishSaying(page, async () => (await status(corner).textContent()) === 'Waiting for you', 'she never waited');
  await expect.poll(async () => (await record(page)).listening, { message: 'waiting, and still listening' }).toBe(false);
  const speak = corner.getByTestId('assistant-human-speak');
  await expect(speak).toHaveText('Speak');
  const before = (await record(page)).spoken.length;
  await speak.click();
  await expect(status(corner)).toHaveText('Listening…');
  await expect(speak).toHaveText('Listening…');
  // Listening again, with no greeting said over it.
  expect((await record(page)).spoken.length).toBe(before);

  // In Hinglish, as a person in Mumbai says it: the page is named, and she says she is opening it.
  await hear(page, 'contact us kholo');
  await sheSays(page, corner, 'Opening Contact us for you.');
  await finishSaying(page, async () => new URL(page.url()).pathname === '/about/us', 'the page she named was never opened');
  // There, her panel is open and she is listening, without greeting again.
  await expect(page.getByTestId('ai-helper')).toBeVisible();
  await expect(page.getByTestId('assistant-talk-bar')).toBeVisible();
  await expect(page.getByTestId('assistant-talk-status')).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).listening).toBe(true);
  expect((await spokenTexts(page)).filter((t) => t === 'Hello, I am Meera.')).toHaveLength(1);
  await oneMicrophone(page);
});

test('with an answer: read the summary, say that again, what did I ask, put it in a PDF, and the team', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await voiceChosen(page);
  await hear(page, QUESTION);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  await expect.poll(async () => (await spokenTexts(page)).join(' ')).toContain(NOTE_SENTENCE);
  await untilListening(page, corner);

  // His chips: each is said to her as if spoken.
  const chip = (words: string): Locator => corner.getByTestId('assistant-human-chip').filter({ hasText: words });
  await expect(corner.getByTestId('assistant-human-chip')).toHaveText(['Say that again', 'Slower', 'Put it in a PDF', 'Read the summary', 'What did I ask?', 'Talk to the team']);
  await chip('Read the summary').click();
  const summary = corner.getByTestId('assistant-human-says');
  await expect(summary).toContainText('Here is the short version.');
  await expect(summary).toContainText(NOTE_SENTENCE);
  const summaryLine = await summary.textContent() ?? '';
  await untilListening(page, corner);
  const saidBefore = (await spokenTexts(page)).join(' ').split(NOTE_SENTENCE).length;
  await chip('Say that again').click();
  await finishSaying(page, async () => (await spokenTexts(page)).join(' ').split(NOTE_SENTENCE).length === saidBefore + 1, 'she did not say it again');
  await expect(summary).toHaveText(summaryLine);
  await untilListening(page, corner);

  // Typed on her line: "Or type what you would say".
  const line = corner.getByTestId('assistant-human-input');
  await line.pressSequentially('what did I ask');
  await expect(line).toHaveValue('what did I ask');
  await corner.getByTestId('assistant-human-send').click();
  await expect(line).toHaveValue('');
  await sheSays(page, corner, `You asked 1 question so far. 1, ${QUESTION}.`);
  await untilListening(page, corner);

  await hear(page, 'put it in a PDF');
  await sheSays(page, corner, HER.reportReady);
  const sheet = page.getByTestId('assistant-doc');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('assistant-doc-asked').filter({ hasText: QUESTION })).toHaveCount(1);
  await sheet.getByTestId('assistant-doc-close').click();
  await expect(sheet).toHaveCount(0);
  await untilListening(page, corner);

  // Leaving the chat for the team is asked first: no stays, yes goes.
  await hear(page, 'book a demo');
  await sheSays(page, corner, HER.confirmDemo);
  await untilListening(page, corner);
  await hear(page, 'nahi');
  await sheSays(page, corner, HER.notNow);
  await untilListening(page, corner);
  expect(new URL(page.url()).pathname).toBe(PATH);
  await hear(page, 'talk to your team');
  await sheSays(page, corner, HER.confirmTeam);
  await untilListening(page, corner);
  expect(new URL(page.url()).pathname).toBe(PATH);
  await hear(page, 'haan');
  await sheSays(page, corner, HER.team);
  await finishSaying(page, async () => new URL(page.url()).searchParams.get('type') === 'team', 'the team’s contact page was never opened');
  expect(new URL(page.url()).pathname).toBe('/consult');
  await oneMicrophone(page);
});

test('a browser that cannot listen records a clip for a signed-in member, and Done speaking sends it', async ({ browser }) => {
  const ctx = await memberContext(browser);
  try {
    const page = await ctx.newPage();
    await fakeSpeech(page, false, { clip: true });
    // Recording now, where a recogniser would be listening; never while she spoke her greeting.
    const corner = await voiceChosen(page, true);
    expect((await record(page)).clips, 'a clip was recorded over her own voice').toBe(1);
    // Where the words go now: to our speech service, once, as a clip.
    await expect(corner.getByTestId('assistant-talk-privacy')).toContainText(CLIP_NOTE);
    const done = corner.getByTestId('assistant-human-done');
    await expect(done).toHaveText('Done speaking');
    await page.evaluate(() => { (window as unknown as TalkWindow).__talk.next = 'what did I ask'; });
    await done.click();
    await sheSays(page, corner, HER.nothingAsked);
    await expect(corner.getByTestId('assistant-voice-said').filter({ hasText: 'what did I ask' })).toHaveCount(1);
    // And the next clip is recorded once she has said it.
    await untilListening(page, corner, true);
    expect((await record(page)).clips).toBe(2);
  } finally {
    await ctx.close();
  }
});

test('her tab in the admin: renamed and saved, she is called by her new name; told not to open pages, she says where', async ({ browser, page }) => {
  if (admin === null) throw new Error('no admin');
  // ── /admin ▸ Assistant ▸ Human assistant, as the admin ──
  const adminPage = await admin.ctx.newPage();
  try {
    await adminPage.goto('/admin/assistant?tab=human');
    await expect(adminPage.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const tab = adminPage.getByTestId('cms-as-human');
    await expect(tab).toBeVisible();
    const name = tab.locator('[data-h="name"]');
    await expect(name).toHaveValue('Meera');
    await expect(tab.locator('[data-h="lang"]')).toHaveValue('en-IN');
    await expect(tab.getByTestId('cms-ha-rate-value')).toHaveText('0.90');
    await expect(tab.getByTestId('cms-ha-understands')).toContainText('Put it in a PDF');
    herChanged = true;
    await name.fill('');
    await name.pressSequentially('Asha');
    await expect(name).toHaveValue('Asha');
    await expect(adminPage.getByTestId('cms-as-unsaved')).toBeVisible();
    await tab.getByTestId('cms-ha-save').click();
    await expect(adminPage.getByTestId('cms-as-unsaved')).toHaveCount(0);
    await expect.poll(async () => ((await (await admin?.request.get(HER_PATH))?.json()) as HumanSettings | undefined)?.name).toBe('Asha');
  } finally {
    await adminPage.close();
  }

  await fakeSpeech(page, true);
  const corner = await openCorner(page);
  await corner.getByTestId('assistant-choose-voice').click();
  await expect(corner.getByTestId('assistant-human-name')).toHaveText('Asha');
  await sheSays(page, corner, 'Hello, I am Asha. Take your time. Ask me anything, or tell me what you would like to do.');
  await untilListening(page, corner);

  // May not open menus: she says where the page is, and stays.
  const r = await admin.request.put(HER_PATH, { data: { ...(herBefore ?? HUMAN_DEFAULTS), name: 'Asha', mayOpen: false } });
  expect(r.status(), await r.text()).toBe(200);
  await page.reload();
  await page.getByTestId('ai-helper-toggle').click();
  await sheSays(page, corner, 'Hello, I am Asha. Take your time. Ask me anything, or tell me what you would like to do.');
  await untilListening(page, corner);
  await hear(page, 'open contact us');
  await sheSays(page, corner, 'I am not set up to open pages. You can find it under Contact us.');
  await untilListening(page, corner);
  expect(new URL(page.url()).pathname).toBe(PATH);
});

test('beside the voice switch the admin reads which voice members hear and why, and Test voice says why nothing played', async () => {
  if (admin === null) throw new Error('no admin');
  const adminPage = await admin.ctx.newPage();
  try {
    await adminPage.goto('/admin/settings?tab=flags');
    const box = adminPage.getByTestId('cms-voice-status');
    await expect(box.getByTestId('cms-voice-label')).toHaveText('Browser voice');
    // This run has no speech key, so the reason is the missing key, in words an admin can act on.
    await expect(box.getByTestId('cms-voice-why')).toContainText('No speech key is set');
    await box.getByTestId('cms-voice-test').click();
    await expect(box.getByTestId('cms-voice-test-result')).toHaveText(/^Tested just now: nothing was played/);
    await expect(box.getByTestId('cms-voice-test')).toHaveText('Test voice');
  } finally {
    await adminPage.close();
  }
});

test('at phone width the chooser and her panel stay inside the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeSpeech(page, true);
  const corner = await openCorner(page);
  const inside = async (l: Locator, what: string): Promise<void> => {
    await expect(l).toBeVisible();
    const box = await l.boundingBox();
    expect(box, `${what} has no box`).not.toBeNull();
    if (box === null) return;
    expect(box.x, `${what} starts off the left edge`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${what} runs off the right edge`).toBeLessThanOrEqual(390);
    expect(box.y, `${what} starts above the screen`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${what} runs below the screen`).toBeLessThanOrEqual(844);
  };
  await inside(corner, 'the corner');
  await inside(corner.getByTestId('assistant-choose'), 'Voice or text?');
  await corner.getByTestId('assistant-choose-voice').click();
  await sheSays(page, corner, GREETING);
  await untilListening(page, corner);
  await inside(corner.getByTestId('assistant-talk-bar'), 'her panel');
  await inside(corner.getByTestId('assistant-human-speak'), 'Speak');
  await inside(corner.getByTestId('assistant-human-send'), 'Send');
  await inside(corner.getByTestId('assistant-talk-end'), 'Back to chat');
  // The chips row scrolls sideways; it must still be as tall as a chip, not squashed to a sliver of their tops.
  const chips = corner.getByTestId('assistant-human-chips');
  const chip = chips.getByRole('button', { name: 'Say that again' });
  await chip.scrollIntoViewIfNeeded();
  await inside(chip, 'Say that again');
  const row = await chips.boundingBox();
  const one = await chip.boundingBox();
  expect(row !== null && one !== null, 'the chips have a box').toBe(true);
  if (row !== null && one !== null) expect(row.height, 'the chips row is cut short').toBeGreaterThanOrEqual(one.height);
});

/** A signed-in member, in a browser context of their own. */
async function memberContext(browser: Browser): Promise<import('@playwright/test').BrowserContext> {
  const org = await seedOrg('human-assistant-member');
  const ctx = await browser.newContext();
  await useSession(ctx, org);
  return ctx;
}

test("on another website, in its chat frame, she speaks with that website's settings and opens its own page", async () => {
  test.setTimeout(180_000);
  if (admin === null) throw new Error('the admin was not made');
  const a = admin;
  const STATE = '/api/admin/cms/assistant';
  const word = uniqueWord();
  let websiteId = '';
  const items: string[] = [];
  let line = '';
  // The website's pages, on an origin of their own: each names its path and carries the embed line.
  const server: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>Voice shop</title></head><body><h1 data-page="${path}">Voice shop ${path}</h1>${line}</body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const host = await a.ctx.newPage();
  try {
    const add = await a.request.post(`${STATE}/websites`, { data: { name: `Voice shop ${word.slice(2, 8)}`, address: origin, origins: [origin] } });
    expect(add.status(), await add.text()).toBe(201);
    const website = (await add.json() as { website: AssistantWebsite }).website;
    websiteId = website.id;
    line = `<script src="${WEB_ORIGIN}/embed.js" data-site="${website.publicId}" async></script>`;
    const menus = await a.request.post(`${STATE}/websites/${websiteId}/menus/import`,
      { data: { rows: [{ path: 'Shop › Delivery', keywords: 'delivery', href: '/delivery', laneId: null }] } });
    expect(menus.ok(), await menus.text()).toBe(true);
    const state = await (await a.request.get(`${STATE}?website=${websiteId}`)).json() as AssistantAdminState;
    const note = await a.request.post(`${STATE}/items?website=${websiteId}`, {
      data: { projectId: state.projects[0]?.id ?? '', title: `Delivery ${word}`, text: `Delivery of ${word} orders takes three days.`, places: ['all'] },
    });
    expect(note.ok(), await note.text()).toBe(true);
    items.push((await note.json() as AssistantItem).id);
    // Her, for this website alone: another name. This app's own row is not touched.
    const theirs: HumanSettings = { ...(herBefore ?? HUMAN_DEFAULTS), name: 'Priya' };
    const saved = await a.request.put(`${HER_PATH}?website=${websiteId}`, { data: theirs });
    expect(saved.status(), await saved.text()).toBe(200);
    const published = await a.request.post(`${STATE}/websites/${websiteId}/publish`);
    expect(published.status(), await published.text()).toBe(201);

    await fakeSpeech(host, true);
    await host.goto(`${origin}/`);
    await host.locator('[data-costumeai="open"]').click();
    const chat = host.frameLocator('iframe[data-costumeai="frame"]');
    await expect(chat.getByTestId('embed-corner')).toBeVisible();
    await chat.getByTestId('assistant-choose-voice').click();
    const panel = chat.getByTestId('assistant-talk-bar');
    await expect(panel.getByTestId('assistant-human-name')).toHaveText('Priya');
    const frame = await (await host.locator('iframe[data-costumeai="frame"]').elementHandle())?.contentFrame();
    if (frame === null || frame === undefined) throw new Error('the chat frame has no document');
    const greeting = fillName(theirs.greeting, 'Priya');
    await expect(chat.getByTestId('assistant-human-says')).toHaveText(greeting);
    await finishSaying(frame, async () => (await record(frame)).spoken.map((x) => x.text).join(' ').includes(greeting), 'she never greeted');
    await finishSaying(frame, async () => (await record(frame)).listening, 'she never listened after her greeting');
    expect((await a.request.get('/api/human-assistant').then((r) => r.json()) as HumanSettings).name, 'this app\'s own corner was renamed').toBe((herBefore ?? HUMAN_DEFAULTS).name);

    // "Take me to delivery": the website's own menu, and the WEBSITE's page goes there, not the frame.
    await hear(frame, 'take me to delivery');
    await expect(chat.getByTestId('assistant-human-heard')).toHaveText('You said: “take me to delivery”');
    await expect(chat.getByTestId('assistant-human-says')).toHaveText('Opening Delivery for you.');
    await expect.poll(async () => {
      // She opens it once she has said so; the frame goes with the page it was in.
      await frame.evaluate(() => (window as unknown as TalkWindow).__talk.finish()).catch(() => undefined);
      return host.url();
    }, { message: 'the website\'s page never went to its delivery page', timeout: 15_000 }).toBe(`${origin}/delivery`);
    await expect(host.locator('h1')).toHaveAttribute('data-page', '/delivery');
  } finally {
    const problems: string[] = [];
    for (const id of items) {
      const r = await a.request.delete(`${STATE}/items/${encodeURIComponent(id)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`item ${id}`);
    }
    if (websiteId !== '') {
      const r = await a.request.delete(`${STATE}/websites/${encodeURIComponent(websiteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`website ${websiteId}`);
    }
    await host.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    expect(problems, 'what this test added could not all be removed').toEqual([]);
  }
});
