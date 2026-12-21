/**
 * TALK IN THE CHAT CORNER, AS A VISITOR USES IT — the hands-free loop sir asked about on the 19 December call
 * (lib/useTalk.ts runs it, components/studio/AssistantTalk.tsx draws it).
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
 *   - a browser that cannot listen says so, and Talk does not start.
 * The microphone is only ever open once at a time: every test ends asserting no recogniser started over another.
 *
 * The note's words are ones nothing else holds (uniqueWord), so nothing already in the library can answer instead.
 * The assistant's switch and library are the platform's, shared by every spec: they are put back whatever happens.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { HELPER_ASK_EVENT } from '../lib/actions';
import { TALK_NOTE } from '../lib/speech';
import { addNote, assistantAdmin, restore, setSettings, uniqueWord, type AssistantAdmin } from './assistant-corner-helpers';

/** One of the About pages: open to anybody, and drawn in sir's frame, which carries the corner. */
const PATH = '/about/innovations';
const NOTE = [uniqueWord(), uniqueWord()] as const;
const OTHER = [uniqueWord(), uniqueWord()] as const;
const QUESTION = `${NOTE[0]} ${NOTE[1]}`;
const NOTE_SENTENCE = `${NOTE[0]} ${NOTE[1]} is the sample fitting note for Talk`;

/**
 * The voices a device might list, the most natural Indian English one neither first nor the default: the choice is
 * by name and language, never by place in the list. Zarvox is one of the joke voices macOS ships.
 */
const NEERJA = 'Microsoft Neerja Online (Natural) - English (India)';
const VOICES: FakeVoice[] = [
  { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English', localService: false, default: true },
  { name: 'Zarvox', lang: 'en-US', voiceURI: 'com.apple.speech.synthesis.voice.Zarvox', localService: true, default: false },
  { name: 'Rishi', lang: 'en-IN', voiceURI: 'com.apple.voice.compact.en-IN.Rishi', localService: true, default: false },
  { name: NEERJA, lang: 'en-IN', voiceURI: NEERJA, localService: false, default: false },
  { name: 'Lekha', lang: 'hi-IN', voiceURI: 'com.apple.voice.compact.hi-IN.Lekha', localService: true, default: false },
];

interface FakeVoice { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean }
interface Said { text: string; voice: string | null; lang: string }
/** The stand-in's record, and its controls. */
interface TalkFake {
  /** Recognisers started, ever. */
  starts: number;
  /** A recogniser started while another was still open: two microphones at once. */
  overlaps: number;
  /** Whether a recogniser is open now. */
  readonly listening: boolean;
  /** What the voice was given, in order — without the empty line the Talk tap says to wake the voice on iPhone. */
  spoken: Said[];
  /** The empty lines the Talk tap said. */
  unlocks: number;
  /** Utterances queued and not yet finished. */
  readonly queued: number;
  /** The open recogniser hears `text`, as a final result, and ends. */
  hear: (text: string) => void;
  /** The open recogniser has heard `text` so far: an interim result, and it keeps listening. */
  hearPart: (text: string) => void;
  /** The open recogniser hears nothing and ends, as Chrome's does after a few seconds of silence. */
  quiet: () => void;
  /** The voice finishes everything queued. */
  finish: () => void;
}
type TalkWindow = Window & { __talk: TalkFake };

/** The browser's recogniser and voice, replaced before the page loads; with `listen` false, no recogniser at all. */
async function fakeSpeech(page: Page, listen: boolean): Promise<void> {
  await page.addInitScript(({ listen: canListen, voices }: { listen: boolean; voices: FakeVoice[] }) => {
    type Results = ({ transcript: string }[] & { isFinal: boolean })[];
    interface Utterance { text: string; voice: { name: string } | null; lang: string; onend: ((e: Event) => void) | null }
    const queue: Utterance[] = [];
    let current: Recogniser | null = null;

    class Recogniser {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult: ((e: { resultIndex: number; results: Results }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      startedAt = 0;
      start(): void {
        if (current !== null) fake.overlaps += 1;
        current = this;
        this.startedAt = Date.now();
        fake.starts += 1;
      }
      stop(): void { this.close(); }
      abort(): void { this.close(); }
      close(): void {
        if (current !== this) return;
        current = null;
        const end = this.onend;
        setTimeout(() => end?.(), 0);
      }
    }

    class Utter implements Utterance {
      text: string;
      voice: { name: string } | null = null;
      lang = '';
      onend: ((e: Event) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text?: string) { this.text = text ?? ''; }
    }

    const fake: TalkFake = {
      starts: 0,
      overlaps: 0,
      get listening(): boolean { return current !== null; },
      spoken: [],
      unlocks: 0,
      get queued(): number { return queue.length; },
      hear(text: string): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
        r.close();
      },
      hearPart(text: string): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] });
      },
      quiet(): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        // Never sooner than 400 ms after it started: a recogniser that ends at once is a broken one, not a quiet room.
        setTimeout(() => {
          if (current !== r) return;
          r.onerror?.({ error: 'no-speech' });
          r.close();
        }, Math.max(0, 400 - (Date.now() - r.startedAt)));
      },
      finish(): void {
        for (const u of queue.splice(0, queue.length)) u.onend?.(new Event('end'));
      },
    };
    (window as unknown as TalkWindow).__talk = fake;

    const synth = {
      get speaking(): boolean { return queue.length > 0; },
      get pending(): boolean { return queue.length > 1; },
      paused: false,
      onvoiceschanged: null,
      getVoices: (): FakeVoice[] => voices,
      speak(u: Utterance): void {
        if (u.text === '') {
          fake.unlocks += 1;
          setTimeout(() => u.onend?.(new Event('end')), 0);
          return;
        }
        fake.spoken.push({ text: u.text, voice: u.voice?.name ?? null, lang: u.lang });
        queue.push(u);
      },
      cancel(): void { queue.splice(0, queue.length); },
      pause(): void { /* not used */ },
      resume(): void { /* not used */ },
      addEventListener(): void { /* the voices are there from the start */ },
      removeEventListener(): void { /* as above */ },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: Utter });
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, name, { configurable: true, writable: true, value: canListen ? Recogniser : undefined });
    }
  }, { listen, voices: VOICES });
}

/** The stand-in's record as it is now. A one-shot read: only ever after a retrying wait has seen what it reads. */
async function record(page: Page): Promise<Omit<TalkFake, 'hear' | 'hearPart' | 'quiet' | 'finish'>> {
  return await page.evaluate(() => {
    const f = (window as unknown as TalkWindow).__talk;
    return { starts: f.starts, overlaps: f.overlaps, listening: f.listening, spoken: f.spoken, unlocks: f.unlocks, queued: f.queued };
  });
}

/** Waits for the microphone to be open, then it hears `text`. */
async function hear(page: Page, text: string): Promise<void> {
  await expect.poll(async () => (await record(page)).listening, { message: 'the microphone never opened' }).toBe(true);
  await page.evaluate((t) => (window as unknown as TalkWindow).__talk.hear(t), text);
}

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

/** The About page, signed out, its corner open, and Talk on. */
async function talkOn(page: Page): Promise<Locator> {
  await page.goto(PATH);
  await expect(page.getByTestId('ai-helper-root')).toHaveAttribute('data-mode', 'assistant');
  await page.getByTestId('ai-helper-toggle').click();
  const corner = page.getByTestId('ai-helper');
  await expect(corner).toBeVisible();
  const talk = corner.getByTestId('assistant-talk');
  await expect(talk).toHaveText('Talk');
  await expect(talk).toHaveAttribute('aria-pressed', 'false');
  await talk.click();
  await expect(talk).toHaveAttribute('aria-pressed', 'true');
  await expect(corner.getByTestId('assistant-talk-status')).toHaveText('Listening…');
  return corner;
}

async function oneMicrophone(page: Page): Promise<void> {
  expect((await record(page)).overlaps, 'a recogniser was started while another was still listening').toBe(0);
}

test('Talk hears a question, says the quoted note in the most natural Indian voice, and listens again', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  const status = corner.getByTestId('assistant-talk-status');
  // The voice reads each answer, so a screen reader is not also asked to; the typing mic gives Talk the microphone.
  await expect(corner.getByTestId('assistant-log')).toHaveAttribute('aria-live', 'off');
  await expect(corner.getByTestId('ai-helper-mic')).toBeDisabled();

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

  // What was said is the note's own sentence, with the [1] the screen shows left unsaid.
  await expect.poll(async () => (await record(page)).spoken.map((s) => s.text).join(' ')).toContain(NOTE_SENTENCE);
  const said = await record(page);
  expect(said.spoken.length, 'nothing was said').toBeGreaterThan(0);
  expect(said.spoken.map((s) => s.text).join(' ')).not.toMatch(/\[\d+\]/);
  // Neerja, Edge's natural Indian English voice (lib/voice.ts): more human than Rishi, the device's compact one. A note
  // the visitor attached themselves would be said on the device only (unit/assistant-talk-controller.test.ts).
  expect(said.spoken.map((s) => s.voice), 'not the most natural Indian English voice the browser has').toEqual(said.spoken.map(() => NEERJA));
  expect(said.spoken.map((s) => s.lang)).toEqual(said.spoken.map(() => 'en-IN'));
  expect(said.unlocks, 'the Talk tap did not wake the voice').toBe(1);

  // The voice finishes: Talk listens again, on a fresh microphone (the one open while it spoke may still be finishing
  // the voice's own last words, which must not come back as a question). Counted, so keeping the old one fails here.
  await expect.poll(async () => (await record(page)).listening, { message: 'no microphone open while the answer is said' }).toBe(true);
  const startsWhileSpeaking = (await record(page)).starts;
  await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
  await expect(status).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).starts, { message: 'Talk kept the microphone that heard the voice' }).toBe(startsWhileSpeaking + 1);
  await expect.poll(async () => (await record(page)).listening).toBe(true);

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
  for (let n = 1; n <= 3; n += 1) {
    await expect.poll(async () => (await record(page)).starts, { message: `listening, time ${n}` }).toBe(n);
    await expect(status).toHaveText('Listening…');
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.quiet());
  }
  await expect(status).toHaveText('Talk paused: nothing was heard for a while.');
  // Said to the ear by a live region that was there, empty, before Talk paused.
  await expect(corner.getByTestId('assistant-talk-paused')).toHaveText('Talk paused: nothing was heard for a while.');
  await expect(corner.getByTestId('assistant-talk-paused')).toHaveAttribute('role', 'status');
  await expect(corner.getByTestId('assistant-talk')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await record(page)).listening, { message: 'paused, and still listening' }).toBe(false);

  await corner.getByRole('button', { name: 'Listen again' }).click();
  await expect(status).toHaveText('Listening…');
  await expect.poll(async () => (await record(page)).starts).toBe(4);
  await oneMicrophone(page);
});

test('a question typed while Talk is on is answered aloud too', async ({ page }) => {
  await fakeSpeech(page, true);
  const corner = await talkOn(page);
  const input = corner.getByTestId('ai-helper-input');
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

test('a browser that cannot listen is told so, and Talk does not start', async ({ page }) => {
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
  await expect(corner.getByTestId('assistant-talk-unsupported')).toHaveText('Talk needs a browser that can listen, such as Chrome, Edge or Safari.');
  await expect(talk).toHaveAttribute('aria-pressed', 'false');
  await expect(corner.getByTestId('assistant-talk-bar')).toHaveCount(0);
  // Typing still works as before.
  await expect(corner.getByTestId('assistant-log')).toHaveAttribute('aria-live', 'polite');
});
