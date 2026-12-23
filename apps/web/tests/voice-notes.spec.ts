/**
 * VOICE NOTES AND MEERA ON ANOTHER WEBSITE (0246), as a member, a visitor and an admin meet them.
 *
 *   - In this app's corner, a signed-in member attaches a short WAV: it is turned into words by the fake transcriber
 *     (the e2e API runs TRANSCRIBE_PROVIDER=fake), shown with its length and "Show the words", its words are asked as
 *     the question, and the answer cites "Voice note, 0:01 · <name>".
 *   - In a website's chat frame, an anonymous visitor is told plainly that voice notes are not taken while the website
 *     says no, and once it says yes the same WAV is heard and answered.
 *   - Meera in a website's frame, for an anonymous visitor: she greets, listens, and opens THAT website's size chart
 *     when asked in Hinglish; where the browser cannot listen she says to type instead, checks in after the silence,
 *     and typed commands in English and Hindi open its pages, while a page it does not have is said plainly.
 *   - The admin hears her greeting with the voice, speed and pitch on the form before saving anything, and chooses
 *     her voice for the website.
 *
 * The WAV is made in code (tests/fixtures/tiny-wav.ts): silence, with the words it "says" in a chunk of its own. The
 * browser's recogniser and voice are stood in for (tests/speech-fakes.ts). Every word asked about is this run's own;
 * everything added is removed and every setting put back, whatever happens.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test, type Browser, type FrameLocator, type Page } from '@playwright/test';

import type { AssistantAdminState, AssistantItem, AssistantWebsite } from '../lib/assistant-contract';
import type { AssistantVoicePrefs } from '../lib/assistant-chats-contract';
import { commandOf, noPlaceLine } from '../lib/assistant-commands';
import { fillName, HER, HUMAN_DEFAULTS, placesFrom, type HumanSettings } from '../lib/human-assistant';
import { VOICE_OFF } from '../lib/voice-notes';
import { addNote, assistantAdmin, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { tinyWav } from './fixtures/tiny-wav';
import { seedOrg, useSession } from './fixtures';
import { WEB_ORIGIN } from './ports';
import { fakeSpeech, finishSaying, hear, record, type TalkWindow } from './speech-fakes';

const STATE = '/api/admin/cms/assistant';
const HER_PATH = `${STATE}/human`;
const VOICE_PATH = `${STATE}/voice-notes`;
const DEFAULT_VOICE: AssistantVoicePrefs = { maxMB: 5, maxMinutes: 10, forVisitors: false, forMembers: true };

/* A passing test's output folder is cleared, so a walk whose pictures are to be looked at names its own in VOICE_SHOTS. */
const shot = async (page: Page, name: string): Promise<void> => {
  const dir = process.env['VOICE_SHOTS'];
  await page.screenshot({ path: dir === undefined || dir === '' ? test.info().outputPath(`${name}.png`) : `${dir}/${name}.png` });
};

/** A website on an origin of its own, with the embed line on every page, its menus, a note, and published. */
interface Shop { origin: string; website: AssistantWebsite; done: () => Promise<string[]> }
async function shop(admin: AssistantAdmin, label: string, menus: { path: string; href: string }[], human?: Partial<HumanSettings>): Promise<Shop> {
  let line = '';
  const server: Server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>${label} ${path}</title></head><body><main><h1 data-page="${path}">${label} ${path}</h1></main>${line}</body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const items: string[] = [];
  let websiteId = '';
  const done = async (): Promise<string[]> => {
    const problems: string[] = [];
    for (const id of items) {
      const r = await admin.request.delete(`${STATE}/items/${encodeURIComponent(id)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`item ${id}`);
    }
    if (websiteId !== '') {
      const r = await admin.request.delete(`${STATE}/websites/${encodeURIComponent(websiteId)}`).catch(() => null);
      if (r === null || !r.ok()) problems.push(`website ${websiteId}`);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    return problems;
  };
  try {
    const add = await admin.request.post(`${STATE}/websites`, { data: { name: `${label} ${uniqueWord().slice(2, 8)}`, address: origin, origins: [origin] } });
    expect(add.status(), await add.text()).toBe(201);
    const website = (await add.json() as { website: AssistantWebsite }).website;
    websiteId = website.id;
    line = `<script src="${WEB_ORIGIN}/embed.js" data-site="${website.publicId}" async></script>`;
    if (menus.length > 0) {
      const imported = await admin.request.post(`${STATE}/websites/${websiteId}/menus/import`,
        { data: { rows: menus.map((m) => ({ path: m.path, keywords: m.path.toLowerCase(), href: m.href, laneId: null })) } });
      expect(imported.ok(), await imported.text()).toBe(true);
    }
    const state = await (await admin.request.get(`${STATE}?website=${websiteId}`)).json() as AssistantAdminState;
    const word = uniqueWord();
    const note = await admin.request.post(`${STATE}/items?website=${websiteId}`, {
      data: { projectId: state.projects[0]?.id ?? '', title: `Delivery ${word}`, text: `Delivery of ${word} orders takes three days.`, places: ['all'] },
    });
    expect(note.ok(), await note.text()).toBe(true);
    items.push((await note.json() as AssistantItem).id);
    if (human !== undefined) {
      const her = await admin.request.get(`${HER_PATH}?website=${websiteId}`);
      const { updatedAt: _at, ...settings } = await her.json() as HumanSettings & { updatedAt: string };
      const saved = await admin.request.put(`${HER_PATH}?website=${websiteId}`, { data: { ...settings, ...human } });
      expect(saved.status(), await saved.text()).toBe(200);
    }
    const published = await admin.request.post(`${STATE}/websites/${websiteId}/publish`);
    expect(published.status(), await published.text()).toBe(201);
    return { origin, website, done };
  } catch (e) {
    await done();
    throw e;
  }
}

/** The chat frame on a website's page, opened, with its chats read. */
async function openFrame(host: Page): Promise<FrameLocator> {
  await host.locator('[data-costumeai="open"]').click();
  const chat = host.frameLocator('iframe[data-costumeai="frame"]');
  await expect(chat.getByTestId('embed-corner')).toBeVisible();
  await expect(chat.getByTestId('chat-shell')).toHaveAttribute('data-chats', 'ready');
  return chat;
}

async function frameOf(host: Page): Promise<import('@playwright/test').Frame> {
  const frame = await (await host.locator('iframe[data-costumeai="frame"]').elementHandle())?.contentFrame();
  if (frame === null || frame === undefined) throw new Error('the chat frame has no document');
  return frame;
}

async function putVoice(admin: AssistantAdmin, website: string | null, prefs: AssistantVoicePrefs): Promise<void> {
  const r = await admin.request.put(`${VOICE_PATH}${website === null ? '' : `?website=${encodeURIComponent(website)}`}`, { data: prefs });
  expect(r.status(), `voice notes: ${await r.text()}`).toBe(200);
}

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'voice-notes');
  await setSettings(admin, { onSite: true });
  const word = uniqueWord();
  made.itemIds.push((await addNote(admin, { title: `Voice note library ${word}`, text: `The ${word} library note keeps the corner on.`, places: ['all'] })).id);
});

test.afterAll(async () => {
  if (admin === null) return;
  await putVoice(admin, null, DEFAULT_VOICE).catch(() => undefined);
  await restore(admin, made);
  await admin.ctx.close();
});

async function memberPage(browser: Browser, width: number): Promise<{ page: Page; close: () => Promise<void> }> {
  const org = await seedOrg('voice-notes-member');
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 } });
  await useSession(ctx, org);
  const page = await ctx.newPage();
  return { page, close: () => ctx.close() };
}

test("a member's voice note in this app's corner: heard, asked, shown with its words, and cited by the answer", async ({ browser }) => {
  test.setTimeout(180_000);
  const words = `how is the ${uniqueWord()} ${uniqueWord()} lining pressed`;
  const { page, close } = await memberPage(browser, 1440);
  try {
    await page.goto('/about/innovations');
    await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
    await page.getByTestId('ai-helper-toggle').click();
    const corner = page.getByTestId('ai-helper');
    await expect(page.getByTestId('chat-shell')).toHaveAttribute('data-chats', 'ready');
    // Members may send voice notes here by default: the picker takes them, and "Record a voice note" is offered.
    await expect(corner.getByTestId('assistant-file')).toHaveAttribute('accept', /\.wav/);
    await expect(corner.getByTestId('assistant-record')).toBeVisible();
    await corner.getByTestId('assistant-file').setInputFiles({ name: 'fitting-note.wav', mimeType: 'audio/wav', buffer: tinyWav(1, words) });
    const note = corner.locator('[data-testid="chat-file"][data-kind="voice"]');
    await expect(note).toHaveCount(1);
    await expect(note).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    await expect(note.getByTestId('chat-file-line')).toHaveText('Voice note · 0:01');
    // Its words are asked as the question, and the answer names the note it came from.
    await expect(corner.getByTestId('assistant-asked')).toHaveCount(1);
    await expect(corner.getByTestId('assistant-asked')).toContainText(words);
    const reply = corner.getByTestId('assistant-reply');
    await expect(reply).toHaveCount(1);
    const cited = reply.locator('[data-testid="assistant-source"][data-own="yes"]');
    await expect(cited).toHaveCount(1);
    await expect(cited).toContainText('Voice note, 0:01 · fitting-note.wav');
    await expect(cited).not.toHaveAttribute('data-page', /./);
    // "Show the words", and hidden again.
    await note.getByTestId('chat-voice-words-toggle').click();
    await expect(note.getByTestId('chat-voice-words')).toHaveText(words);
    await expect(note.getByTestId('chat-voice-words-toggle')).toHaveText('Hide the words');
    await shot(page, 'member-voice-note-1440');
    await note.getByTestId('chat-voice-words-toggle').click();
    await expect(note.getByTestId('chat-voice-words')).toHaveCount(0);
  } finally {
    await close();
  }
});

test("a signed-out visitor in this app's corner, on a phone, is not offered voice notes and is told so plainly", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await ctx.newPage();
    await page.goto('/about/innovations');
    await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
    await page.getByTestId('ai-helper-toggle').click();
    const corner = page.getByTestId('ai-helper');
    await expect(page.getByTestId('chat-shell')).toHaveAttribute('data-chats', 'ready');
    await expect(corner.getByTestId('assistant-file')).not.toHaveAttribute('accept', /\.wav/);
    await expect(corner.getByTestId('assistant-record')).toHaveCount(0);
    await corner.getByTestId('assistant-file').setInputFiles({ name: 'question.wav', mimeType: 'audio/wav', buffer: tinyWav(1, 'any words at all') });
    await expect(corner.getByTestId('assistant-log')).toContainText(VOICE_OFF);
    await shot(page, 'app-signed-out-390');
  } finally {
    await ctx.close();
  }
});

test("an anonymous visitor on another website: told plainly while voice notes are off, heard and answered once they are on", async ({ browser }) => {
  test.setTimeout(240_000);
  if (admin === null) throw new Error('no admin');
  const a = admin;
  const site = await shop(a, 'Voice shop', []);
  const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await visitor.newPage();
  const words = `do you stock ${uniqueWord()} ${uniqueWord()} in size twelve`;
  let problems: string[] = [];
  try {
    await host.goto(`${site.origin}/`);
    let chat = await openFrame(host);
    // Off for anonymous visitors, as every website starts: the picker does not offer them and the line says so.
    await expect(chat.getByTestId('assistant-file')).not.toHaveAttribute('accept', /\.wav/);
    await expect(chat.getByTestId('assistant-record')).toHaveCount(0);
    await chat.getByTestId('assistant-file').setInputFiles({ name: 'question.wav', mimeType: 'audio/wav', buffer: tinyWav(1, words) });
    await expect(chat.getByTestId('assistant-log')).toContainText(VOICE_OFF);
    await expect(chat.getByTestId('chat-file')).toHaveCount(0);

    await putVoice(a, site.website.id, { ...DEFAULT_VOICE, forVisitors: true });
    await host.reload();
    chat = await openFrame(host);
    await expect(chat.getByTestId('assistant-file')).toHaveAttribute('accept', /\.wav/);
    await chat.getByTestId('assistant-file').setInputFiles({ name: 'question.wav', mimeType: 'audio/wav', buffer: tinyWav(1, words) });
    const note = chat.locator('[data-testid="chat-file"][data-kind="voice"]');
    await expect(note).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    await expect(note.getByTestId('chat-file-line')).toHaveText('Voice note · 0:01');
    await expect(chat.getByTestId('assistant-asked')).toContainText(words);
    const cited = chat.getByTestId('assistant-reply').locator('[data-testid="assistant-source"][data-own="yes"]');
    await expect(cited).toHaveCount(1);
    await expect(cited).toContainText('Voice note, 0:01 · question.wav');
    await shot(host, 'site-voice-note-1440');
    await host.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await host.locator('iframe[data-costumeai="frame"]').boundingBox())?.width ?? 0).toBe(390);
    await shot(host, 'site-voice-note-390');
  } finally {
    await visitor.close();
    problems = await site.done();
  }
  expect(problems, 'what this test added could not all be removed').toEqual([]);
});

test("Meera on another website, for an anonymous visitor: she greets, listens, and opens its size chart when asked in Hinglish", async ({ browser }) => {
  test.setTimeout(180_000);
  if (admin === null) throw new Error('no admin');
  const site = await shop(admin, 'Size shop', [{ path: 'Size chart', href: '/sizes' }, { path: 'Shop › Delivery', href: '/delivery' }]);
  const visitor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await visitor.newPage();
  let problems: string[] = [];
  try {
    await fakeSpeech(host, true);
    await host.goto(`${site.origin}/`);
    const chat = await openFrame(host);
    await chat.getByTestId('assistant-choose-voice').click();
    await expect(chat.getByTestId('assistant-talk-bar')).toBeVisible();
    const frame = await frameOf(host);
    const greeting = fillName(HUMAN_DEFAULTS.greeting, HUMAN_DEFAULTS.name);
    await expect(chat.getByTestId('assistant-human-says')).toHaveText(greeting);
    await finishSaying(frame, async () => (await record(frame)).spoken.map((x) => x.text).join(' ').includes(greeting), 'she never greeted');
    await finishSaying(frame, async () => (await record(frame)).listening, 'she never listened after her greeting');
    // In the browser's own voice: this website has not chosen the natural one.
    await expect(chat.getByTestId('assistant-talk-privacy')).toHaveAttribute('data-voice', 'browser');
    await hear(frame, 'size chart dikhao');
    await expect(chat.getByTestId('assistant-human-says')).toHaveText('Opening Size chart for you.');
    await expect.poll(async () => {
      await frame.evaluate(() => (window as unknown as TalkWindow).__talk.finish()).catch(() => undefined);
      return host.url();
    }, { message: "the website's page never went to its size chart", timeout: 15_000 }).toBe(`${site.origin}/sizes`);
    await expect(host.locator('h1')).toHaveAttribute('data-page', '/sizes');
  } finally {
    await visitor.close();
    problems = await site.done();
  }
  expect(problems, 'what this test added could not all be removed').toEqual([]);
});

test('where the browser cannot listen, Meera says to type instead, checks in after the silence, and typed commands work', async ({ browser }) => {
  test.setTimeout(180_000);
  if (admin === null) throw new Error('no admin');
  const menus = [{ path: 'Size chart', href: '/sizes' }, { path: 'Shop › Delivery', href: '/delivery' }];
  const site = await shop(admin, 'Typed shop', menus, { patienceSeconds: 3 });
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const host = await visitor.newPage();
  let problems: string[] = [];
  try {
    await fakeSpeech(host, false);
    await host.goto(`${site.origin}/`);
    const chat = await openFrame(host);
    await chat.getByTestId('assistant-choose-voice').click();
    const panel = chat.getByTestId('assistant-talk-bar');
    await expect(panel).toBeVisible();
    await expect(chat.getByTestId('assistant-talk-unsupported')).toHaveText('');
    await expect(panel.getByTestId('assistant-human-speak')).toHaveCount(0);
    const frame = await frameOf(host);
    const opening = `${fillName(HUMAN_DEFAULTS.greeting, HUMAN_DEFAULTS.name)} ${HER.typeInstead}`;
    await expect(panel.getByTestId('assistant-human-says')).toHaveText(opening);
    await finishSaying(frame, async () => (await record(frame)).spoken.map((x) => x.text).join(' ').includes(HER.typeInstead), 'she never said to type instead');
    await expect(panel.getByTestId('assistant-talk-status')).toHaveText('Waiting for what you type');
    expect((await record(frame)).starts, 'a recogniser was started in a browser that has none').toBe(0);
    await shot(host, 'typed-meera-390');
    // Quiet for her patience (3 seconds here): the quiet line, once.
    const quiet = fillName(HUMAN_DEFAULTS.quietLine, HUMAN_DEFAULTS.name);
    await expect(panel.getByTestId('assistant-human-says')).toHaveText(quiet, { timeout: 15_000 });
    await finishSaying(frame, async () => (await record(frame)).spoken.map((x) => x.text).join(' ').includes('connect you with our team'), 'she never said the quiet line');
    // Her line has moved on, so the way in stays in view under it.
    await expect(panel.getByTestId('assistant-human-type-only')).toHaveText(HER.typeInstead);

    // A page it does not have: said plainly, and nothing opens.
    const input = panel.getByTestId('assistant-human-input');
    const nowhere = commandOf('take me to the returns page', placesFrom([], menus));
    if (nowhere.kind !== 'noPlace') throw new Error(`expected no place, got ${nowhere.kind}`);
    await input.fill('take me to the returns page');
    await panel.getByTestId('assistant-human-send').click();
    await expect(panel.getByTestId('assistant-human-says')).toHaveText(noPlaceLine(nowhere.said));
    await finishSaying(frame, async () => (await panel.getByTestId('assistant-talk-status').textContent()) === 'Waiting for what you type', 'she never waited again');
    expect(new URL(host.url()).pathname).toBe('/');

    // In Hindi: the website's own delivery page, and the website's page goes there.
    await input.fill('delivery पर ले चलो');
    await panel.getByTestId('assistant-human-send').click();
    await expect(panel.getByTestId('assistant-human-says')).toHaveText('Opening Delivery for you.');
    await expect.poll(async () => {
      await frame.evaluate(() => (window as unknown as TalkWindow).__talk.finish()).catch(() => undefined);
      return host.url();
    }, { message: "the website's page never went to its delivery page", timeout: 15_000 }).toBe(`${site.origin}/delivery`);
    await expect(host.locator('h1')).toHaveAttribute('data-page', '/delivery');
  } finally {
    await visitor.close();
    problems = await site.done();
  }
  expect(problems, 'what this test added could not all be removed').toEqual([]);
});

test('Hear her: the admin hears the greeting with the voice, speed and pitch on the form before saving, and chooses her voice for the website', async () => {
  test.setTimeout(120_000);
  if (admin === null) throw new Error('no admin');
  const a = admin;
  const before = await a.request.get(HER_PATH);
  expect(before.status(), await before.text()).toBe(200);
  const { updatedAt: _at, ...her } = await before.json() as HumanSettings & { updatedAt: string };
  const page = await a.ctx.newPage();
  try {
    await fakeSpeech(page, false);
    await page.goto('/admin/assistant?tab=human');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const tab = page.getByTestId('cms-as-human');
    const name = tab.locator('[data-h="name"]');
    await expect(name).toHaveValue(her.name);
    await name.fill('');
    await name.pressSequentially('Asha');
    await expect(name).toHaveValue('Asha');
    await tab.locator('[data-h="voice"]').selectOption('Daniel');
    // Speed 0.90 → 1.05, pitch 1.00 → 0.95: by the keyboard, a step of 0.05 at a time.
    await tab.locator('[data-h="rate"]').focus();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowRight');
    await expect(tab.getByTestId('cms-ha-rate-value')).toHaveText('1.05');
    await tab.locator('[data-h="pitch"]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tab.getByTestId('cms-ha-pitch-value')).toHaveText('0.95');
    await tab.getByTestId('cms-ha-hear').click();
    await expect.poll(async () => (await record(page)).spoken.length, { message: 'Hear her said nothing' }).toBeGreaterThan(0);
    const first = (await record(page)).spoken[0];
    // A named voice speaks in its own English: Daniel's is en-GB.
    expect(first).toEqual({ text: 'Hello, I am Asha.', voice: 'Daniel', lang: 'en-GB', rate: 1.05, pitch: 0.95 });
    // Heard, not saved.
    const unsaved = await (await a.request.get(HER_PATH)).json() as HumanSettings;
    expect(unsaved.name).toBe(her.name);
    await finishSaying(page, async () => (await tab.getByTestId('cms-ha-hear').textContent()) === 'Hear her', 'Hear her never finished');

    // Her voice for this website: this app's own starts with the natural voice; the browser's is chosen and saved.
    const source = tab.getByTestId('cms-ha-source');
    await expect(source.locator('[data-h="voiceSource-natural"]')).toBeChecked();
    await source.locator('[data-h="voiceSource-browser"]').check();
    await expect(tab.getByTestId('cms-ha-source-note')).toContainText('visitors on another website');
    await page.setViewportSize({ width: 1440, height: 900 });
    await tab.getByTestId('cms-ha-source').scrollIntoViewIfNeeded();
    await shot(page, 'admin-hear-her-1440');
    await tab.getByTestId('cms-ha-save').click();
    await expect.poll(async () => ((await (await a.request.get(HER_PATH)).json()) as HumanSettings).voiceSource).toBe('browser');
    expect(((await (await a.request.get(HER_PATH)).json()) as HumanSettings).name).toBe('Asha');

    // The voice-notes card beside the website's files: his defaults, and a change kept.
    await page.goto('/admin/assistant?tab=sites');
    await expect(page.locator('[data-testid="cms-root"][data-hydrated="true"]')).toBeVisible();
    const card = page.getByTestId('cms-as-voice-notes');
    await expect(card.locator('[data-v="maxMB"]')).toHaveValue('5');
    await expect(card.locator('[data-v="maxMinutes"]')).toHaveValue('10');
    await card.locator('[data-v="maxMinutes"]').fill('');
    await card.locator('[data-v="maxMinutes"]').pressSequentially('12');
    await card.getByTestId('cms-as-voice-notes-save').click();
    await expect.poll(async () => ((await (await a.request.get(VOICE_PATH)).json()) as AssistantVoicePrefs).maxMinutes).toBe(12);
    await card.scrollIntoViewIfNeeded();
    await shot(page, 'admin-voice-notes-card');
  } finally {
    await page.close();
    const back = await a.request.put(HER_PATH, { data: her });
    expect(back.status(), `her settings put back: ${await back.text()}`).toBe(200);
    await putVoice(a, null, DEFAULT_VOICE);
  }
});
