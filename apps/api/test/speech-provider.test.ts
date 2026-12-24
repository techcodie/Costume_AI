/**
 * THE NATURAL VOICE'S PROVIDER (src/speech/provider.ts), pinned against a local stand-in for OpenAI's Chat
 * Completions (node:http on port 0). Nothing here reaches the network, and no real key exists on any machine these
 * run on.
 *
 * Pinned:
 *   - the request: POST /v1/chat/completions, Bearer key, gpt-audio-1.5 asked for text and audio, voice marin, mp3,
 *     told to read the text as written, and told about Hindi only when the text has Devanagari;
 *   - MP3 in `message.audio.data` is decoded and checked by its own bytes, and priced from the tokens reported;
 *   - a refused key is `unavailable`, any other failure `failed`, and a key echoed by the service is masked;
 *   - no key at all is refused before anything is sent; production never takes the fake or a stand-in base;
 *   - what was said is checked against what was sent (`faithful`), with figures read as words allowed for;
 *   - the prices carry a date and fail this file once it is stale; a model with no price is NULL, never free.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  checkWords, FAKE_SPEECH_MODEL, faithful, isCreditRefusal, isMp3, readSpeechConfig, silentMp3, speechBase, SPEECH_MODEL, SPEECH_PRICE_STALE_AFTER_DAYS,
  SPEECH_PRICES, SPEECH_PRICES_VERIFIED_AT, speechPriceAgeDays, speechPriceUsd, speechProviderFor,
  speechProviderNameFrom, SpeechUnavailable, SPEECH_VOICE, type SpeakOutcome,
} from '../src/speech/provider.js';

const KEY = 'sk-test-NOT-A-REAL-KEY-5c8e1d7a2b9f';

interface Seen { method: string; url: string; authorization: string | undefined; body: string }
type Answer = { status: number; body: string };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});
const json = (value: unknown, status = 200): Answer => ({ status, body: JSON.stringify(value) });

const CLIP = silentMp3(6);
const CLIP_B64 = Buffer.from(CLIP).toString('base64');
/** A Chat Completions answer with audio, as the reference documents it. */
const audioAnswer = (transcript: string, data = CLIP_B64, usage: Record<string, unknown> = {
  prompt_tokens: 120, completion_tokens: 300,
  prompt_tokens_details: { audio_tokens: 0 }, completion_tokens_details: { text_tokens: 20, audio_tokens: 280 },
}): Answer => json({ choices: [{ message: { role: 'assistant', content: null, audio: { id: 'audio_1', data, transcript, expires_at: 1 } } }], usage });

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', authorization: req.headers.authorization, body });
      const a = answers.shift() ?? json({ error: { message: 'no answer queued' } }, 500);
      res.writeHead(a.status, { 'content-type': 'application/json' });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  seen.length = 0;
  answers.length = 0;
});

/** An environment for one test: never process.env, so nothing leaks between files. */
const env = (over: Record<string, string>): NodeJS.ProcessEnv => ({ NODE_ENV: 'test', SPEECH_API_BASE: base, ...over });

function spoken(outcome: SpeakOutcome) {
  if (outcome.kind !== 'spoken') throw new Error(`expected audio, got ${outcome.kind}: ${outcome.reason}`);
  return outcome.spoken;
}
function failure(outcome: SpeakOutcome): { kind: string; reason: string; status: number | null } {
  if (outcome.kind === 'spoken') throw new Error('expected a failure, got audio');
  return { kind: outcome.kind, reason: outcome.reason, status: outcome.kind === 'failed' ? outcome.status : null };
}

describe('OpenAI, against a local stand-in', () => {
  it('sends the documented request: POST /v1/chat/completions, Bearer key, gpt-audio-1.5, voice marin, mp3, the text as the user message', async () => {
    answers.push(audioAnswer('Silk is hand washed in cold water.'));
    const provider = speechProviderFor(env({ SPEECH_API_KEY: KEY }));
    expect(provider).toMatchObject({ name: 'openai', model: SPEECH_MODEL });
    const out = spoken(await provider.speak('Silk is hand washed in cold water.'));
    expect(seen).toHaveLength(1);
    const req = seen[0];
    expect(req?.method).toBe('POST');
    expect(req?.url).toBe('/v1/chat/completions');
    expect(req?.authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(req?.body ?? '{}') as { model: string; modalities: string[]; audio: unknown; messages: { role: string; content: string }[] };
    expect(body.model).toBe('gpt-audio-1.5');
    expect(body.modalities).toEqual(['text', 'audio']);
    expect(body.audio).toEqual({ voice: 'marin', format: 'mp3' });
    expect(SPEECH_VOICE).toBe('marin');
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0]?.role).toBe('system');
    expect(body.messages[0]?.content).toMatch(/exactly as it is written, word for word/);
    expect(body.messages[0]?.content).not.toMatch(/Hindi/);
    expect(body.messages[1]).toEqual({ role: 'user', content: 'Silk is hand washed in cold water.' });
    expect(out.contentType).toBe('audio/mpeg');
    expect(Buffer.from(out.audio).equals(Buffer.from(CLIP))).toBe(true);
    expect(out.transcript).toBe('Silk is hand washed in cold water.');
    expect(out.model).toBe(SPEECH_MODEL);
    expect(out.usage).toEqual({ inputTokens: 120, outputTokens: 300, inputAudioTokens: 0, outputTextTokens: 20, outputAudioTokens: 280 });
    expect(out.costUsd).toBeCloseTo((120 * 2.5 + 20 * 10 + 280 * 64) / 1e6, 12);
  });

  it('tells the voice about Hindi when the text has Devanagari', async () => {
    answers.push(audioAnswer('रेशम को ठंडे पानी में धोएँ।'));
    spoken(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('रेशम को ठंडे पानी में धोएँ।'));
    const body = JSON.parse(seen[0]?.body ?? '{}') as { messages: { content: string }[] };
    expect(body.messages[0]?.content).toMatch(/Read the Hindi in natural Hindi/);
  });

  it('falls back to OPENAI_API_KEY, the server\'s existing key, when SPEECH_API_KEY is blank', async () => {
    answers.push(audioAnswer('Hello.'));
    spoken(await speechProviderFor(env({ SPEECH_API_KEY: '  ', OPENAI_API_KEY: KEY })).speak('Hello.'));
    expect(seen[0]?.authorization).toBe(`Bearer ${KEY}`);
  });

  it('a refused key is unavailable, names the variables, and masks the key the service echoed', async () => {
    answers.push(json({ error: { message: `Incorrect API key provided: ${KEY}.` } }, 401));
    const f = failure(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('Hello.'));
    expect(f.kind).toBe('unavailable');
    expect(f.reason).toMatch(/SPEECH_API_KEY/);
    expect(f.reason).not.toContain(KEY);
    expect(f.reason).toContain(`****${KEY.slice(-4)}`);
  });

  it('any other answer is failed, with its status', async () => {
    answers.push(json({ error: { message: 'The server had an error.' } }, 500));
    const f = failure(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('Hello.'));
    expect(f).toMatchObject({ kind: 'failed', status: 500 });
    expect(f.reason).toMatch(/HTTP 500: The server had an error\./);
  });

  it('an answer without audio, or with bytes that are not MP3, is failed', async () => {
    answers.push(json({ choices: [{ message: { content: 'Silk is hand washed.' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    expect(failure(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('Hello.')).reason).toMatch(/without audio/);
    answers.push(audioAnswer('Hello.', Buffer.from('RIFF....WAVEfmt ').toString('base64')));
    expect(failure(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('Hello.')).reason).toMatch(/not MP3/);
  });

  it('a service that cannot be reached is failed with no status', async () => {
    const f = failure(await speechProviderFor({ NODE_ENV: 'test', SPEECH_API_BASE: 'http://127.0.0.1:9', SPEECH_API_KEY: KEY }).speak('Hello.'));
    expect(f).toMatchObject({ kind: 'failed', status: null });
    expect(f.reason).toMatch(/could not be reached/);
  });

  it('with no key at all, no provider is made and nothing is sent', () => {
    expect(() => speechProviderFor(env({}))).toThrow(SpeechUnavailable);
    expect(() => speechProviderFor(env({ SPEECH_API_KEY: ' ', OPENAI_API_KEY: '' }))).toThrow(/SPEECH_API_KEY \(or OPENAI_API_KEY\)/);
    expect(seen).toHaveLength(0);
  });

  it('a split the service leaves out is priced as the dearer kind: every output token as audio', async () => {
    answers.push(audioAnswer('Hello.', CLIP_B64, { prompt_tokens: 100, completion_tokens: 50 }));
    const out = spoken(await speechProviderFor(env({ SPEECH_API_KEY: KEY })).speak('Hello.'));
    expect(out.costUsd).toBeCloseTo((100 * 2.5 + 50 * 64) / 1e6, 12);
  });
});

describe('the settings', () => {
  it('production never takes the fake or a stand-in base', () => {
    expect(speechProviderNameFrom({ NODE_ENV: 'test', SPEECH_PROVIDER: 'fake' })).toBe('fake');
    expect(speechProviderNameFrom({ NODE_ENV: 'production', SPEECH_PROVIDER: 'fake' })).toBe('openai');
    expect(speechProviderNameFrom({ NODE_ENV: 'production' })).toBe('openai');
    expect(speechBase({ NODE_ENV: 'test', SPEECH_API_BASE: `${base}/` })).toBe(base);
    expect(speechBase({ NODE_ENV: 'production', SPEECH_API_BASE: base })).toBe('https://api.openai.com');
    // Under production the fake setting is OpenAI, which then needs its key like any other.
    expect(() => speechProviderFor({ NODE_ENV: 'production', SPEECH_PROVIDER: 'fake' })).toThrow(SpeechUnavailable);
  });

  it('a provider this app does not know is refused by name', () => {
    // ElevenLabs became a provider on 24 December (test/elevenlabs-provider.test.ts); an invented name stands in.
    expect(() => speechProviderNameFrom({ NODE_ENV: 'test', SPEECH_PROVIDER: 'acme-voice' })).toThrow(/SPEECH_PROVIDER is set to a provider this app does not know/);
  });
});

describe('the fake', () => {
  it('answers real MP3 silence, a transcript that is the text, and a price through the real table; nothing is sent', async () => {
    const provider = speechProviderFor({ NODE_ENV: 'test', SPEECH_PROVIDER: 'fake' });
    expect(provider).toMatchObject({ name: 'fake', model: FAKE_SPEECH_MODEL });
    const short = spoken(await provider.speak('A'));
    const long = spoken(await provider.speak('Silk is hand washed in cold water, dried flat in the shade, and pressed inside out.'));
    expect(isMp3(short.audio)).toBe(true);
    expect(short.audio.length).toBe(4 * 104);
    expect(long.audio.length).toBeGreaterThan(short.audio.length);
    expect(long.transcript).toBe('Silk is hand washed in cold water, dried flat in the shade, and pressed inside out.');
    expect(long.model).toBe(FAKE_SPEECH_MODEL);
    expect(long.costUsd).toBe(speechPriceUsd(SPEECH_MODEL, long.usage));
    expect(long.costUsd ?? -1).toBeGreaterThan(0);
    expect(seen).toHaveLength(0);
  });

  it('silentMp3 is frame after frame of an MPEG-1 Layer III header', () => {
    const clip = silentMp3(3);
    expect(clip.length).toBe(312);
    for (const at of [0, 104, 208]) expect([...clip.slice(at, at + 4)]).toEqual([0xff, 0xfb, 0x10, 0xc0]);
  });

  it('isMp3 knows an ID3 tag and a frame sync, and refuses a PNG and a WAV', () => {
    expect(isMp3(new Uint8Array([0x49, 0x44, 0x33, 4, 0]))).toBe(true);
    expect(isMp3(new Uint8Array([0xff, 0xf3, 0x84]))).toBe(true);
    expect(isMp3(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isMp3(new Uint8Array(Buffer.from('RIFF')))).toBe(false);
    expect(isMp3(new Uint8Array([]))).toBe(false);
  });
});

describe('what was said, checked against what was sent', () => {
  it('the same words are faithful', () => {
    expect(faithful('Silk is hand washed in cold water.', 'Silk is hand-washed in cold water.')).toMatchObject({ said: 1, added: 0, before: 0, after: 0, ok: true });
  });

  it('figures and units read as words are neither missing nor added', () => {
    expect(checkWords('Bust 36 in, waist 30 cm, ₹1,200 & 5%')).toEqual(['bust', 'in', 'waist', 'cm', 'rs', 'and', 'percent']);
    expect(faithful('Bust 36 in, waist 30 cm.', 'Bust thirty-six inches, waist thirty centimetres.').ok).toBe(true);
    expect(faithful('Budget ₹12,500 for 3 kurtas.', 'Budget twelve thousand five hundred rupees for three kurtas.').ok).toBe(true);
  });

  it('a plural or an ending said differently still counts', () => {
    expect(faithful('Pin the dupatta to the blouse.', 'Pin the dupattas to the blouse.').ok).toBe(true);
  });

  it('a preface the voice added is refused', () => {
    const r = faithful('Silk is hand washed in cold water.', 'Sure, here is the text read aloud. Silk is hand washed in cold water.');
    expect(r.said).toBe(1);
    expect(r.before).toBeGreaterThan(2);
    expect(r.ok).toBe(false);
  });

  it('a closing remark the voice added is refused', () => {
    const r = faithful('Silk is hand washed in cold water.', 'Silk is hand washed in cold water. Let me know if you need anything else.');
    expect(r.after).toBeGreaterThan(2);
    expect(r.ok).toBe(false);
  });

  it('an answer instead of a reading is refused', () => {
    const r = faithful('What is the best fabric for a summer kurta?', 'For a summer kurta, cotton or linen works best.');
    expect(r.said).toBeLessThan(0.85);
    expect(r.ok).toBe(false);
  });

  it('a reading that stops early is refused', () => {
    const text = 'Fit the jacket first, then the trousers, then the shirt, and keep the waistcoat for the second fitting on Friday.';
    const r = faithful(text, 'Fit the jacket first, then the trousers.');
    expect(r.said).toBeLessThan(0.85);
    expect(r.ok).toBe(false);
  });

  it('Hindi is checked word by word too', () => {
    expect(faithful('रेशम को ठंडे पानी में धोएँ।', 'रेशम को ठंडे पानी में धोएँ').ok).toBe(true);
    expect(faithful('रेशम को ठंडे पानी में धोएँ।', 'सूती कपड़ा गरम पानी में धोएँ').ok).toBe(false);
  });

  it('a text of figures only, read as words, is faithful; an empty transcript for words is not', () => {
    expect(faithful('36', 'thirty-six').ok).toBe(true);
    expect(faithful('Silk.', '').ok).toBe(false);
  });
});

describe('the prices', () => {
  it(`were read no more than ${SPEECH_PRICE_STALE_AFTER_DAYS} days ago — re-read OpenAI's pricing page and move SPEECH_PRICES_VERIFIED_AT`, () => {
    expect(SPEECH_PRICES_VERIFIED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const age = speechPriceAgeDays();
    expect(age).toBeGreaterThanOrEqual(0);
    expect(age).toBeLessThanOrEqual(SPEECH_PRICE_STALE_AFTER_DAYS);
  });

  it('gpt-audio-1.5 is priced as read; a model with no row is NULL, never free', () => {
    expect(SPEECH_PRICES['gpt-audio-1.5']).toEqual({ textInputPerMillion: 2.5, textOutputPerMillion: 10, audioInputPerMillion: 32, audioOutputPerMillion: 64 });
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, inputAudioTokens: 0, outputTextTokens: 0, outputAudioTokens: 1_000_000 };
    expect(speechPriceUsd('gpt-audio-1.5', usage)).toBeCloseTo(2.5 + 64, 9);
    expect(speechPriceUsd('gpt-4o-mini-tts', usage)).toBeNull();
  });
});

describe('what the admin is told went wrong (22 December)', () => {
  it('no credit left is told apart from the rate limit: by its code, else by its words on a 429', () => {
    expect(isCreditRefusal(429, 'insufficient_quota', '')).toBe(true);
    expect(isCreditRefusal(429, 'credit_balance_exhausted', '')).toBe(true);
    expect(isCreditRefusal(429, null, 'You exceeded your current quota, please check your plan and billing details.')).toBe(true);
    expect(isCreditRefusal(429, 'rate_limit_exceeded', 'Rate limit reached for requests')).toBe(false);
    expect(isCreditRefusal(429, null, 'Rate limit reached for requests')).toBe(false);
    expect(isCreditRefusal(500, null, 'The server had an error while processing your request. Sorry about that! Check your billing? No.')).toBe(false);
  });

  it('the settings, for the admin: OpenAI with or without a key, or the fake; never a key\'s value', () => {
    expect(readSpeechConfig({ OPENAI_API_KEY: KEY })).toEqual({
      provider: 'openai', service: 'OpenAI', model: SPEECH_MODEL, voice: SPEECH_VOICE, maxInputChars: 1000, unavailable: null,
    });
    expect(readSpeechConfig({}).unavailable).toBe(new SpeechUnavailable().message);
    expect(readSpeechConfig({ SPEECH_PROVIDER: 'fake' })).toMatchObject({ provider: 'fake', service: 'the fake voice', model: FAKE_SPEECH_MODEL });
    expect(JSON.stringify(readSpeechConfig({ SPEECH_API_KEY: KEY }))).not.toContain(KEY.slice(-4));
  });
});
