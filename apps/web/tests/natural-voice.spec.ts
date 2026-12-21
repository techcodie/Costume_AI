/**
 * THE NATURAL VOICE ON THE ASK PAGE (sir's point of 20 December: "The voice should sound natural and human-like").
 *
 * "Read answers aloud" goes through the app's one Speaker (lib/speaker.ts). What is asserted, in a browser:
 *
 *   - the switch as a fresh platform has it (OFF, 0240): the browser's own voice reads, the line beside the toggle
 *     says so, and nothing is asked of /api/speech;
 *   - the switch on and the server answering: the answer is played from the server's audio, cleaned and in pieces,
 *     the line says it is OpenAI's AI-generated voice, and the browser's voice says nothing;
 *   - the switch on and the server not set up (the e2e API has no speech key): the real chain answers 503, the
 *     browser's voice reads the answer instead, and the page says so in one plain line — never silently.
 *
 * OpenAI is never called: the first case never asks, the second answers from a stand-in route, and the third
 * refuses to run at all if this shell — whose environment the e2e API inherits — holds an OpenAI key.
 * The browser's synthesiser and audio element are stood in for, recording what was said and what was played.
 */
import { expect, test, type Page } from '@playwright/test';

import { BROWSER_VOICE_NOTE, fallbackLine, VOICE_BY_OPENAI } from '../lib/voice';
import { seedOrg, useSession } from './fixtures';
import { withOwner } from './moodboard-helpers';

interface VoiceRecord { said: string[]; played: number; unlocks: number }
interface VoiceWindow { __voice: VoiceRecord }

/** The synthesiser and the audio element, stood in for. Silence played to wake the element is counted apart. */
async function standIn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record: VoiceRecord = { said: [], played: 0, unlocks: 0 };
    (window as unknown as VoiceWindow).__voice = record;
    class Utter {
      text: string;
      voice: unknown = null;
      lang = '';
      rate = 1;
      pitch = 1;
      onend: ((e: Event) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text?: string) { this.text = text ?? ''; }
    }
    const synth = {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [{ name: 'Microsoft Heera - English (India)', lang: 'en-IN', voiceURI: 'heera', localService: true, default: true }],
      speak(u: Utter): void {
        if (u.text !== '') record.said.push(u.text);
        setTimeout(() => u.onend?.(new Event('end')), 10);
      },
      cancel(): void { /* nothing queued in the stand-in */ },
      pause(): void { /* not used */ },
      resume(): void { /* not used */ },
      addEventListener(): void { /* the voices are there from the start */ },
      removeEventListener(): void { /* as above */ },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: Utter });
    // The size of every blob given an address, so a play can tell the waking silence from an answer's audio.
    const sizes = new Map<string, number>();
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (obj: Blob | MediaSource): string => {
      const url = make(obj);
      if (obj instanceof Blob) sizes.set(url, obj.size);
      return url;
    };
    class FakeAudio {
      src = '';
      onended: ((e: Event) => void) | null = null;
      onerror: ((e: Event) => void) | null = null;
      play(): Promise<void> {
        // Speaker.unlock's silence is ten 104-byte frames; the stand-in server answers eight.
        if (sizes.get(this.src) === 1040) record.unlocks += 1;
        else record.played += 1;
        setTimeout(() => this.onended?.(new Event('ended')), 10);
        return Promise.resolve();
      }
      pause(): void { /* stopped */ }
    }
    Object.defineProperty(window, 'Audio', { configurable: true, writable: true, value: FakeAudio });
  });
}

async function voiceRecord(page: Page): Promise<VoiceRecord> {
  return await page.evaluate(() => {
    const r = (window as unknown as VoiceWindow).__voice;
    return { said: [...r.said], played: r.played, unlocks: r.unlocks };
  });
}

const setVoiceSwitch = (on: boolean): Promise<unknown> =>
  withOwner((sql) => sql`update platform_settings set value = ${sql.json(on)} where key = 'feature.aiVoice'`);

/** 104-byte frames of MP3 silence: the stand-in server's answer. */
const silentMp3 = (frames: number): Buffer => {
  const out = Buffer.alloc(frames * 104);
  for (let i = 0; i < frames; i += 1) out.set([0xff, 0xfb, 0x10, 0xc0], i * 104);
  return out;
};

/** Opens Ask, turns reading on, and asks the page's own question: the answer is the FAKE's, from the guides. */
async function askAloud(page: Page, voice: 'openai' | 'browser'): Promise<void> {
  await page.goto('/ask?from=gigs');
  await expect(page.getByTestId('ask-aloud')).toBeEnabled();
  await page.getByTestId('ask-aloud').check();
  await expect(page.getByTestId('ask-voice')).toHaveAttribute('data-voice', voice);
  await page.getByTestId('ask-chip').filter({ hasText: 'How do I use this page?' }).click();
  await expect(page.getByTestId('ask-answer')).toHaveAttribute('data-covered', 'yes');
}

test.afterEach(async () => { await setVoiceSwitch(false); });

test('switch off, as a fresh platform has it: the browser\'s voice reads, says so, and the server is never asked', async ({ page, context }) => {
  const [row] = await withOwner((sql) => sql<{ v: string }[]>`select value::text as v from platform_settings where key = 'feature.aiVoice'`);
  expect(row?.v).toBe('false');
  const org = await seedOrg('voice-off');
  await useSession(context, org);
  await standIn(page);
  const asked: string[] = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/speech') asked.push(r.url()); });

  await askAloud(page, 'browser');
  await expect(page.getByTestId('ask-voice')).toHaveText(BROWSER_VOICE_NOTE);
  await expect.poll(async () => (await voiceRecord(page)).said.length, { message: 'the browser never read the answer' }).toBeGreaterThan(0);
  expect((await voiceRecord(page)).played).toBe(0);
  expect(asked).toEqual([]);
  await expect(page.getByTestId('ask-voice-fallback')).toHaveText('');
});

test('switch on, server answering: the answer is played from the server\'s audio, cleaned and in pieces, with OpenAI named', async ({ page, context }) => {
  await setVoiceSwitch(true);
  const org = await seedOrg('voice-on');
  await useSession(context, org);
  await standIn(page);
  const sent: unknown[] = [];
  await page.route('**/api/speech', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'audio/mpeg', body: silentMp3(8) });
  });

  await askAloud(page, 'openai');
  await expect(page.getByTestId('ask-voice')).toHaveText(VOICE_BY_OPENAI);
  await expect.poll(async () => (await voiceRecord(page)).played, { message: 'no server audio was played' }).toBeGreaterThan(0);
  // Every piece asked for was played, and the browser's voice said nothing of the answer.
  await expect.poll(async () => (await voiceRecord(page)).played - sent.length, { message: 'a piece was asked for and not played' }).toBe(0);
  expect((await voiceRecord(page)).said).toEqual([]);
  for (const body of sent) {
    expect(Object.keys(body as Record<string, unknown>)).toEqual(['text']);
    const text = (body as { text: unknown }).text;
    expect(typeof text).toBe('string');
    expect(String(text).length).toBeGreaterThan(0);
    expect(String(text).length).toBeLessThanOrEqual(900);
    expect(String(text)).not.toMatch(/\*\*|^#|\]\(|https?:\/\//);
  }
  await expect(page.getByTestId('ask-voice-fallback')).toHaveText('');
});

test('switch on, server not set up: the real chain refuses, the browser\'s voice reads instead, and the page says so', async ({ page, context }) => {
  // The e2e API inherits this shell's environment: with a key here, the chain below would reach OpenAI. Refuse.
  for (const name of ['OPENAI_API_KEY', 'SPEECH_API_KEY']) {
    expect((process.env[name] ?? '').trim(), `${name} is set in this shell; unset it, so this test cannot reach OpenAI`).toBe('');
  }
  await setVoiceSwitch(true);
  const org = await seedOrg('voice-fallback');
  await useSession(context, org);
  await standIn(page);
  const statuses: number[] = [];
  page.on('response', (res) => { if (new URL(res.url()).pathname === '/api/speech') statuses.push(res.status()); });

  await askAloud(page, 'openai');
  await expect(page.getByTestId('ask-voice-fallback')).toHaveText(` ${fallbackLine('off')}`);
  await expect.poll(async () => (await voiceRecord(page)).said.length, { message: 'the browser never read the answer' }).toBeGreaterThan(0);
  expect((await voiceRecord(page)).played).toBe(0);
  expect(statuses.length).toBeGreaterThan(0);
  expect(statuses.every((s) => s === 503)).toBe(true);
});
