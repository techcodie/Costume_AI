/**
 * ANOTHER SPEECH SERVICE — Groq's free natural voice (Orpheus) through the OpenAI-compatible `POST /audio/speech`
 * (src/speech/provider.ts `compatProvider`), pinned against a local stand-in on port 0. Nothing here reaches the
 * network, and the key below is not a real one.
 *
 * Pinned:
 *   - the settings: SPEECH_BASE_URL names the service, and it needs its own model, voice and key (the OpenAI key is
 *     never sent elsewhere); a bad address, name, format, length or price says which variable, never a value;
 *   - the request: POST <base>/audio/speech, Bearer key, {model, input, voice, response_format: wav};
 *   - a long text goes in pieces of at most 200 characters, cut at sentences, and the WAV clips come back as one;
 *     square brackets (Orpheus's directions) are never sent;
 *   - the terms refusal (400 model_terms_required) is `terms`, a 429 is `limit` with its Retry-After, a refused key is
 *     `unavailable`, and the key never appears in what is kept;
 *   - the price: unknown is NULL (never free), a declared 0 is 0, and anything else is characters times the price;
 *   - what the admin is told (speech/status.ts): the voice in use, and the plain reason when it is the browser's.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { readSpeechConfig, speechPieces, speechProviderFor, SpeechUnavailable, type SpeakOutcome } from '../src/speech/provider.js';
import { noteSpeech, resetSpeechHealth, voiceStatus } from '../src/speech/status.js';
import { isWav, joinWav, silentWav, wavParts } from '../src/speech/wav.js';

const KEY = 'gsk_test-NOT-A-REAL-KEY-7d1c4e9a';
const MODEL = 'canopylabs/orpheus-v1-english';

interface Seen { url: string; authorization: string | undefined; body: Record<string, unknown> }
type Answer = { status: number; body: Uint8Array | string; type: string; headers?: Record<string, string> };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});
const wav = (ms: number): Answer => ({ status: 200, body: silentWav(ms), type: 'audio/wav' });
const refusal = (status: number, message: string, code: string | null, headers?: Record<string, string>): Answer => ({
  status, type: 'application/json', body: JSON.stringify({ error: { message, type: 'invalid_request_error', ...(code === null ? {} : { code }) } }),
  ...(headers === undefined ? {} : { headers }),
});
/** Groq's answer of 22 December 2026 to an account that has not accepted Orpheus's terms, as the console shows it. */
const TERMS = refusal(400, 'The model `canopylabs/orpheus-v1-english` requires terms acceptance. Please have the org admin accept the terms at https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english', 'model_terms_required');

const groq = (over: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test', SPEECH_BASE_URL: base, SPEECH_MODEL: MODEL, SPEECH_VOICE: 'hannah', SPEECH_API_KEY: KEY, ...over,
});

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      let parsed: Record<string, unknown> = {};
      try { parsed = JSON.parse(body) as Record<string, unknown>; } catch { parsed = {}; }
      seen.push({ url: req.url ?? '', authorization: req.headers.authorization, body: parsed });
      const a = answers.shift() ?? refusal(500, 'no answer queued', null);
      res.writeHead(a.status, { 'content-type': a.type, ...a.headers });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/openai/v1`;
});
afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });
beforeEach(() => { seen.length = 0; answers.length = 0; resetSpeechHealth(); });

const spoken = (o: SpeakOutcome) => {
  if (o.kind !== 'spoken') throw new Error(`expected audio, got ${JSON.stringify(o)}`);
  return o.spoken;
};

describe('the settings', () => {
  it('SPEECH_BASE_URL at Groq is the Groq voice, 200 characters a request, WAV, price unknown', () => {
    const c = readSpeechConfig({ ...groq(), SPEECH_BASE_URL: 'https://api.groq.com/openai/v1/' });
    expect(c).toMatchObject({
      provider: 'compat', service: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: MODEL, voice: 'hannah', format: 'wav',
      maxInputChars: 200, pricePerMillionCharsUsd: null, unavailable: null,
    });
  });

  it('another service needs its own model, voice and key, and says which by name: the OpenAI key is never sent to it', () => {
    const c = readSpeechConfig({ NODE_ENV: 'test', SPEECH_BASE_URL: 'https://api.groq.com/openai/v1', OPENAI_API_KEY: 'sk-openai-NOT-REAL' });
    expect(c.unavailable).toBe('SPEECH_BASE_URL points at api.groq.com, so SPEECH_MODEL, SPEECH_VOICE and SPEECH_API_KEY must be set too (the OpenAI key is never sent to another service).');
    expect(() => speechProviderFor({ NODE_ENV: 'test', SPEECH_BASE_URL: 'https://api.groq.com/openai/v1', OPENAI_API_KEY: 'sk-openai-NOT-REAL' }))
      .toThrow(SpeechUnavailable);
    expect(readSpeechConfig(groq({ SPEECH_API_KEY: '' })).unavailable).toMatch(/SPEECH_API_KEY must be set too/);
  });

  it('a bad address, name, format, length or price is refused by the variable it is in, never with a value', () => {
    expect(readSpeechConfig(groq({ SPEECH_BASE_URL: 'ftp://example.test' })).unavailable).toMatch(/^SPEECH_BASE_URL is not an http\(s\) address/);
    expect(readSpeechConfig(groq({ SPEECH_VOICE: 'hannah; rm' })).unavailable).toMatch(/^SPEECH_MODEL and SPEECH_VOICE may use/);
    expect(readSpeechConfig(groq({ SPEECH_FORMAT: 'ogg' })).unavailable).toBe('SPEECH_FORMAT is wav or mp3.');
    for (const n of ['49', '1001', '1.5', 'lots']) expect(readSpeechConfig(groq({ SPEECH_MAX_INPUT_CHARS: n })).unavailable, n).toMatch(/^SPEECH_MAX_INPUT_CHARS is a whole number/);
    for (const p of ['-1', 'free']) expect(readSpeechConfig(groq({ SPEECH_PRICE_PER_MILLION_CHARS_USD: p })).unavailable, p).toMatch(/^SPEECH_PRICE_PER_MILLION_CHARS_USD is not/);
    for (const c of [groq({ SPEECH_VOICE: 'hannah; rm' }), groq({ SPEECH_FORMAT: 'ogg' })]) {
      expect(JSON.stringify(readSpeechConfig(c))).not.toContain(KEY);
    }
  });

  it('unset, or OpenAI\'s own address, is OpenAI\'s voice as before', () => {
    expect(readSpeechConfig({ NODE_ENV: 'test', OPENAI_API_KEY: 'sk-x' })).toMatchObject({ provider: 'openai', service: 'OpenAI', unavailable: null });
    expect(readSpeechConfig({ NODE_ENV: 'test', SPEECH_BASE_URL: 'https://api.openai.com/v1', SPEECH_API_KEY: 'sk-x' }))
      .toMatchObject({ provider: 'openai', service: 'OpenAI', unavailable: null });
    expect(readSpeechConfig({ NODE_ENV: 'test' }).unavailable).toMatch(/SPEECH_API_KEY/);
  });
});

describe('pieces of at most 200 characters', () => {
  it('cuts at sentences, then commas, then words, and loses nothing', () => {
    const sentence = 'Silk is hand washed in cold water, rolled in a towel, and dried flat away from the sun.';
    const text = `${sentence} ${sentence} ${sentence}`;
    const pieces = speechPieces(text, 200);
    expect(pieces.length).toBe(2);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(200);
    expect(pieces.join(' ')).toBe(text);
    const long = `${'word '.repeat(60).trim()}.`;
    const cut = speechPieces(long, 50);
    expect(cut.length).toBeGreaterThan(1);
    for (const p of cut) expect(p.length).toBeLessThanOrEqual(50);
    expect(cut.join(' ')).toBe(long);
    expect(speechPieces('   ', 200)).toEqual([]);
  });

  it('joins WAV clips into one, and refuses clips laid out differently', () => {
    const a = silentWav(100);
    const b = silentWav(250);
    const joined = joinWav([a, b]);
    if (joined === null) throw new Error('two clips of one format did not join');
    expect(isWav(joined)).toBe(true);
    const parts = wavParts(joined);
    expect(parts?.data.length).toBe((wavParts(a)?.data.length ?? -1) + (wavParts(b)?.data.length ?? -1));
    const other = new Uint8Array(a);
    other[24] = 0x80; // another sample rate in the fmt chunk
    expect(joinWav([a, other])).toBeNull();
  });
});

describe('the Groq voice, against a stand-in', () => {
  it('sends POST /audio/speech with its own key, the model, the voice and WAV, and answers the audio', async () => {
    answers.push(wav(300));
    const s = spoken(await speechProviderFor(groq()).speak('Silk is hand washed in cold water.'));
    expect(seen).toEqual([{
      url: '/openai/v1/audio/speech', authorization: `Bearer ${KEY}`,
      body: { model: MODEL, input: 'Silk is hand washed in cold water.', voice: 'hannah', response_format: 'wav' },
    }]);
    expect(s.contentType).toBe('audio/wav');
    expect(isWav(s.audio)).toBe(true);
    // A speech engine reads; it writes no transcript to check.
    expect(s.transcript).toBeNull();
    expect(s.usage.inputTokens).toBe('Silk is hand washed in cold water.'.length);
    // No price declared: unknown, never free.
    expect(s.costUsd).toBeNull();
  });

  it('a long answer goes in pieces of at most 200 characters, comes back as one WAV, and its square brackets are never sent', async () => {
    const sentence = 'Khadi creases easily, which suits summer scenes [1] and long walks in the market.';
    const text = Array.from({ length: 5 }, () => sentence).join(' ');
    const expected = speechPieces(text.replace(/[[\]]/g, ' '), 200);
    for (let i = 0; i < expected.length; i += 1) answers.push(wav(100 + i * 10));
    const s = spoken(await speechProviderFor(groq()).speak(text));
    expect(seen.length).toBe(expected.length);
    expect(seen.length).toBeGreaterThan(1);
    for (const r of seen) {
      const input = String(r.body['input']);
      expect(input.length).toBeLessThanOrEqual(200);
      expect(input).not.toMatch(/[[\]]/);
    }
    expect(isWav(s.audio)).toBe(true);
    const total = Array.from({ length: expected.length }, (_, i) => wavParts(silentWav(100 + i * 10))?.data.length ?? -1).reduce((a, b) => a + b, 0);
    expect(wavParts(s.audio)?.data.length).toBe(total);
  });

  it('the terms refusal is `terms`, with Groq\'s code, and the admin is told to accept them in the Groq console', async () => {
    answers.push(TERMS);
    const p = speechProviderFor(groq());
    const o = await p.speak('Silk is hand washed in cold water.');
    expect(o).toMatchObject({ kind: 'failed', status: 400, problem: 'terms', code: 'model_terms_required', retryAfterSeconds: null });
    noteSpeech(p.service, p.model, o);
    const status = voiceStatus(readSpeechConfig(groq()), true);
    // The stand-in is named by its host; at api.groq.com this reads "The Groq voice … in the Groq console".
    expect(status).toMatchObject({ inUse: 'browser', label: 'Browser voice, for now' });
    expect(status.why).toBe(`The ${status.service} voice needs its terms accepted in the ${status.service} console: the account's owner opens the model ${MODEL} there and accepts its terms. Until then answers are read in the browser's own voice.`);
    expect(status.lastProblem).toMatchObject({ status: 400, code: 'model_terms_required', problem: 'terms' });
  });

  it('a 429 is `limit`, with the seconds Groq said to wait', async () => {
    answers.push(refusal(429, 'Rate limit reached for model `canopylabs/orpheus-v1-english`: Limit 10, Used 10, Requested 1.', 'rate_limit_exceeded', { 'retry-after': '7' }));
    const o = await speechProviderFor(groq()).speak('Silk is hand washed in cold water.');
    expect(o).toMatchObject({ kind: 'failed', status: 429, problem: 'limit', code: 'rate_limit_exceeded', retryAfterSeconds: 7 });
  });

  it('a refused key is `unavailable`, and the key never appears in what is kept, even when the service echoes it', async () => {
    answers.push(refusal(401, `Invalid API Key ${KEY}`, 'invalid_api_key'));
    const o = await speechProviderFor(groq()).speak('Silk is hand washed in cold water.');
    expect(o.kind).toBe('unavailable');
    expect(JSON.stringify(o)).not.toContain(KEY);
    answers.push(refusal(500, `upstream broke near ${KEY}`, null));
    const failed = await speechProviderFor(groq()).speak('Silk is hand washed in cold water.');
    expect(failed).toMatchObject({ kind: 'failed', status: 500, problem: 'other' });
    expect(JSON.stringify(failed)).not.toContain(KEY);
  });

  it('a 200 that is not WAV is refused, and nothing is joined from it', async () => {
    answers.push({ status: 200, body: 'not audio at all', type: 'audio/wav' });
    const o = await speechProviderFor(groq()).speak('Silk is hand washed in cold water.');
    expect(o).toMatchObject({ kind: 'failed', status: 200, problem: 'other' });
  });

  it('the price: a declared 0 is free, and a declared price is characters times it', async () => {
    const text = 'Silk is hand washed in cold water.';
    answers.push(wav(100));
    expect(spoken(await speechProviderFor(groq({ SPEECH_PRICE_PER_MILLION_CHARS_USD: '0' })).speak(text)).costUsd).toBe(0);
    answers.push(wav(100));
    expect(spoken(await speechProviderFor(groq({ SPEECH_PRICE_PER_MILLION_CHARS_USD: '22' })).speak(text)).costUsd).toBeCloseTo((text.length * 22) / 1e6, 12);
  });

  it('once it speaks again, the admin sees the Groq voice in use', async () => {
    answers.push(TERMS);
    const p = speechProviderFor(groq());
    noteSpeech(p.service, p.model, await p.speak('One.'));
    expect(voiceStatus(readSpeechConfig(groq()), true).inUse).toBe('browser');
    answers.push(wav(100));
    noteSpeech(p.service, p.model, await p.speak('Two.'));
    const status = voiceStatus(readSpeechConfig(groq()), true);
    expect(status).toMatchObject({ inUse: 'server', lastProblem: null });
    expect(status.label).toBe(`${status.service} natural voice (${MODEL}, voice hannah)`);
    // The switch off: the browser's voice, whatever the service can do.
    expect(voiceStatus(readSpeechConfig(groq()), false)).toMatchObject({ inUse: 'browser', label: 'Browser voice' });
  });
});
