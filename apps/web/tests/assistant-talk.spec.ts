/**
 * TALK IN THE CHAT CORNER, AS A VISITOR USES IT — the hands-free loop sir asked about on the 19 December call
 * (lib/useTalk.ts runs it). Since 22 December it is the human assistant's loop (components/studio/HumanAssistant.tsx,
 * the client's assistant v2, tab 08): "Human assistant" opens her panel, she greets, and then listens; End talk is
 * her "Back to chat". tests/human-assistant.spec.ts holds what is hers alone: Voice or text, the commands, her settings.
 *
 * The browser's recogniser and voice are stood in for (fakeSpeech): the spec says what the microphone "hears" and
 * when the voice has finished, and reads back what was said and in which voice. Asserted where a visitor meets it:
 *   - Talk listens, shows the words as they are heard, asks the question, says the quoted note word for word — no
 *     "[1]" read out — in the most natural Indian English voice the browser has, then listens again; End talk turns all
 *     of it off;
 *   - "stop" said over the answer stops the voice and listens again, with the answer still on the screen; a question
 *     said over it is asked, without the "wait" in front of it;
 *   - three silences in a row pause Talk, and Listen again carries on;
 *   - a question typed while Talk is on, or sent from the command palette, is answered aloud too;
 *   - a browser that cannot listen, for somebody not signed in, opens her panel for typing: she says to type instead,
 *     and a typed question is answered aloud (0246).
 * The microphone is only ever open once at a time: every test ends asserting no recogniser started over another.
 *
 * The note's words are ones nothing else holds (uniqueWord), so nothing already in the library can answer instead.
 * The assistant's switch and library are the platform's, shared by every spec: they are put back whatever happens.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { HELPER_ASK_EVENT } from '../lib/actions';
import { fillName, HER, HUMAN_DEFAULTS } from '../lib/human-assistant';
import { TALK_NOTE } from '../lib/speech';
import { addNote, assistantAdmin, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';
import { fakeSpeech, hear, NEERJA, record, type TalkWindow } from './speech-fakes';

/** One of the About pages: open to anybody, and drawn in sir's frame, which carries the corner. */
const PATH = '/about/innovations';
const NOTE = [uniqueWord(), uniqueWord()] as const;
const OTHER = [uniqueWord(), uniqueWord()] as const;
const QUESTION = `${NOTE[0]} ${NOTE[1]}`;
const NOTE_SENTENCE = `${NOTE[0]} ${NOTE[1]} is the sample fitting note for Talk`;

let admin: AssistantAdmin | null = null;
const made: { itemIds: string[]; pageIds: string[] } = { itemIds: [], pageIds: [] };

test.beforeAll(async ({ browser }) => {
  admin = await assistantAdmin(browser, 'assistant-talk');
  await setSettings(admin, { onSite: true });
  const note = await addNote(admin, { title: `Talk note ${NOTE[0]}`, text: `${NOTE_SENTENCE}.`, places: ['all'] });
  made.itemIds.push(note.id);
});

test.afterAll(async () => {
  if (admin !== null) await restore(admin, made);
});

const GREETING = fillName(HUMAN_DEFAULTS.greeting, HUMAN_DEFAULTS.name);

/**
 * Her greeting, said to its end. She says it a sentence at a time with a pause between, so the stand-in voice is told
 * to finish until she is listening; then the microphone is open, with nothing heard yet.
 */
async function greeted(page: Page, corner: Locator): Promise<void> {
  await expect(corner.getByTestId('assistant-human-says')).toHaveText(GREETING);
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
    return await corner.getByTestId('assistant-talk-status').textContent();
  }, { message: 'her greeting never finished', timeout: 15_000 }).toBe('Listening…');
  await expect.poll(async () => (await record(page)).listening).toBe(true);
}

/** The About page, signed out, its corner open, and the human assistant listening after her greeting. */
async function talkOn(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  const talk = corner.getByTestId('assistant-talk');
  await expect(talk).toHaveText('Human assistant');
  await expect(talk).toHaveAttribute('aria-pressed', 'false');
  await talk.click();
  await expect(corner.getByTestId('assistant-talk-bar')).toBeVisible();
  await expect(corner.getByTestId('assistant-human-name')).toHaveText(HUMAN_DEFAULTS.name);
  await greeted(page, corner);
  return corner;
}

async function oneMicrophone(page: Page): Promise<void> {
  expect((await record(page)).overlaps, 'a recogniser was started while another was still listening').toBe(0);
}

test('Talk hears a question, says the quoted note in the most natural Indian voice, and listens again', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  const status = corner.getByTestId('assistant-talk-status');
  // The voice reads each answer, so a screen reader is not also asked to; her panel is the chat's way in now, so the
  // question box and its microphone step aside for it.
  await expect(corner.getByTestId('assistant-log')).toHaveAttribute('aria-live', 'off');
  await expect(corner.getByTestId('ai-helper-mic')).toHaveCount(0);
  await expect(corner.getByTestId('ai-helper-input')).toHaveCount(0);

  // The words show as they are heard, before the question is finished.
  await expect.poll(async () => (await record(page)).listening).toBe(true);
  await page.evaluate((t) => (window as unknown as TalkWindow).__talk.hearPart(t), NOTE[0]);
  await expect(corner.getByTestId('assistant-talk-heard')).toHaveText(NOTE[0]);
  await expect(status).toHaveText('Listening…');
  // Never announced: a screen reader saying "Listening" on laptop speakers would come back as a question. The bar
  // says where the browser's listening and voice may run, as every microphone on the site does.
  await expect(status).not.toHaveAttribute('role', 'status');
  await expect(status).not.toHaveAttribute('aria-live', /.+/);
  await expect(corner.getByTestId('assistant-talk-privacy')).toHaveText(TALK_NOTE);
  await expect(corner.getByTestId('assistant-talk-paused')).toHaveText('');
  await hear(page, QUESTION);
  await expect(corner.getByTestId('assistant-asked').filter({ hasText: QUESTION })).toHaveCount(1);
  await expect(corner.getByTestId('assistant-talk-heard')).toHaveCount(0);
  const reply = corner.getByTestId('assistant-reply');
  await expect(reply).toHaveCount(1);
  await expect(reply).toHaveAttribute('data-kind', 'answer');
  await expect(reply.locator('[data-testid="assistant-cite"][data-source="1"]')).toHaveText('[1]');
  await expect(status).toHaveText('Speaking…');

  // What was said is the note's own sentence, with the [1] the screen shows left unsaid. Her greeting came first.
  await expect.poll(async () => (await record(page)).spoken.map((s) => s.text).join(' ')).toContain(NOTE_SENTENCE);
  const said = await record(page);
  expect(said.spoken.map((s) => s.text).join(' ')).toMatch(/^Hello, I am Meera\. Take your time\. /);
  expect(said.spoken.map((s) => s.text).join(' ')).not.toMatch(/\[\d+\]/);
  // Neerja, Edge's natural Indian English voice (lib/voice.ts): more human than Rishi, the device's compact one. A note
  // the visitor attached themselves would be said on the device only (unit/assistant-talk-controller.test.ts).
  expect(said.spoken.map((s) => s.voice), 'not the most natural Indian English voice the browser has').toEqual(said.spoken.map(() => NEERJA));
  expect(said.spoken.map((s) => s.lang)).toEqual(said.spoken.map(() => 'en-IN'));
  expect(said.unlocks, 'the Human assistant tap did not wake the voice').toBe(1);

  // The voice finishes: Talk listens again, on a fresh microphone (the one open while it spoke may still be finishing
  // the voice's own last words, which must not come back as a question). Counted, so keeping the old one fails here.
  // The answer is said a sentence at a time, with her pause between: finished until she listens.
  await expect.poll(async () => (await record(page)).listening, { message: 'no microphone open while the answer is said' }).toBe(true);
  const startsWhileSpeaking = (await record(page)).starts;
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
    return await status.textContent();
  }, { timeout: 15_000 }).toBe('Listening…');
  await expect.poll(async () => (await record(page)).starts, { message: 'Talk kept the microphone that heard the voice' }).toBe(startsWhileSpeaking + 1);
  await expect.poll(async () => (await record(page)).listening).toBe(true);

  await expect(corner.getByTestId('assistant-talk-end')).toHaveText('Back to chat');
  await corner.getByTestId('assistant-talk-end').click();
  await expect(corner.getByTestId('assistant-talk')).toHaveAttribute('aria-pressed', 'false');
  await expect(corner.getByTestId('assistant-talk-bar')).toHaveCount(0);
  await expect(corner.getByTestId('assistant-log')).toHaveAttribute('aria-live', 'polite');
  await expect(corner.getByTestId('ai-helper-mic')).toBeEnabled();
  await expect.poll(async () => (await record(page)).listening, { message: 'End talk left the microphone open' }).toBe(false);
  // The reply stays where it was: Talk only ever adds the voice.
  await expect(reply).toHaveCount(1);
  await oneMicrophone(page);
});

test('"stop" said over the answer stops the voice; a question said over it is asked instead', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  const status = corner.getByTestId('assistant-talk-status');

  await hear(page, QUESTION);
  await expect(status).toHaveText('Speaking…');
  await expect.poll(async () => (await record(page)).queued).toBeGreaterThan(0);
  // The microphone stays open while the answer is said, so "stop" is heard.
  await hear(page, 'stop');
  await expect(status).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).queued, { message: 'Stop left the answer being said' }).toBe(0);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);

  // Asked again; while that answer is said, the person asks something else.
  await hear(page, QUESTION);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(2);
  await expect(status).toHaveText('Speaking…');
  await hear(page, `wait, what about ${OTHER[0]} ${OTHER[1]}`);
  const asked = corner.getByTestId('assistant-asked').filter({ hasText: OTHER[0] });
  await expect(asked).toHaveCount(1);
  await expect(asked).toHaveText(`what about ${OTHER[0]} ${OTHER[1]}`);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(3);
  await expect(status).toHaveText('Speaking…');
  await oneMicrophone(page);
});

test('three silences in a row pause Talk, and Listen again carries on', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  const status = corner.getByTestId('assistant-talk-status');
  // The microphones opened for her greeting are not silences: counted from where she started listening.
  const base = (await record(page)).starts;
  for (let n = 1; n <= 3; n += 1) {
    await expect.poll(async () => (await record(page)).starts, { message: `listening, time ${n}` }).toBe(base + n - 1);
    await expect(status).toHaveText('Listening…');
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.quiet());
  }
  await expect(status).toHaveText('Talk paused: nothing was heard for a while.');
  // Said to the ear by a live region that was there, empty, before Talk paused.
  await expect(corner.getByTestId('assistant-talk-paused')).toHaveText('Talk paused: nothing was heard for a while.');
  await expect(corner.getByTestId('assistant-talk-paused')).toHaveAttribute('role', 'status');
  await expect(corner.getByTestId('assistant-talk-bar')).toBeVisible();
  await expect.poll(async () => (await record(page)).listening, { message: 'paused, and still listening' }).toBe(false);

  await corner.getByRole('button', { name: 'Listen again' }).click();
  await expect(status).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).starts).toBe(base + 3);
  await oneMicrophone(page);
});

test('a question typed while Talk is on is answered aloud too', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  // Typed on her line, "Or type what you would say".
  const input = corner.getByTestId('assistant-human-input');
  await expect(input).toHaveAttribute('placeholder', 'Or type what you would say');
  await input.pressSequentially(QUESTION);
  await expect(input).toHaveValue(QUESTION);
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  await expect(corner.getByTestId('assistant-talk-status')).toHaveText('Speaking…');
  await expect.poll(async () => (await record(page)).spoken.map((s) => s.text).join(' ')).toContain(NOTE_SENTENCE);
  await oneMicrophone(page);
});

test('a question sent from the command palette while Talk is on is answered aloud too', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  await page.evaluate(({ name, question }) => { window.dispatchEvent(new CustomEvent(name, { detail: { question } })); }, { name: HELPER_ASK_EVENT, question: QUESTION });
  await expect(corner.getByTestId('assistant-asked').filter({ hasText: QUESTION })).toHaveCount(1);
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  await expect(corner.getByTestId('assistant-talk-status')).toHaveText('Speaking…');
  await expect.poll(async () => (await record(page)).spoken.map((s) => s.text).join(' ')).toContain(NOTE_SENTENCE);
  await oneMicrophone(page);
});

/*
 * 0246: where the browser cannot listen and nobody is signed in to send a recording (Firefox, a visitor), her panel
 * still opens: she greets, says plainly to type instead, and a typed question is answered aloud. Nothing listens.
 */
test('a browser that cannot listen opens her panel for typing: she says to type instead, and answers aloud', async ({ page }) => {
  await fakeSpeech(page, false);
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  const talk = corner.getByTestId('assistant-talk');
  // The live region is there, empty, before the tap: a screen reader announces what is put in one.
  await expect(corner.getByTestId('assistant-talk-unsupported')).toHaveAttribute('role', 'status');
  await expect(corner.getByTestId('assistant-talk-unsupported')).toHaveText('');
  await talk.click();
  const panel = corner.getByTestId('assistant-talk-bar');
  await expect(panel).toBeVisible();
  await expect(corner.getByTestId('assistant-talk-unsupported')).toHaveText('');
  await expect(panel.getByTestId('assistant-human-says')).toContainText(HER.typeInstead);
  await expect(panel.getByTestId('assistant-human-speak')).toHaveCount(0);
  // Her greeting is said a sentence at a time; the stand-in voice finishes one only when told to.
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
    return (await record(page)).spoken.map((s) => s.text).join(' ');
  }).toContain('so please type what you would like to say');
  await panel.getByTestId('assistant-human-input').fill(QUESTION);
  await panel.getByTestId('assistant-human-send').click();
  await expect(corner.getByTestId('assistant-reply')).toHaveCount(1);
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
    return (await record(page)).spoken.map((s) => s.text).join(' ');
  }).toContain(NOTE_SENTENCE);
  expect((await record(page)).starts, 'a recogniser was started in a browser that has none').toBe(0);
});
