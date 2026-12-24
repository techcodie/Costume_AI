/**
 * LISTENING THROUGH ELEVENLABS (src/transcription/elevenlabs.ts, config.ts, clip.ts and provider.ts under
 * `TRANSCRIBE_PROVIDER=elevenlabs`), pinned against a local stand-in on port 0, and the admin's presence for it
 * (src/admin/connections.ts). Nothing reaches the network; no database is needed.
 *
 * Pinned:
 *   - the settings: its own key, required and named; scribe_v3 by default; a live model refused by name; production
 *     keeping ElevenLabs but never a stand-in address; the fake still refused under production;
 *   - the request: POST /v1/speech-to-text, the key in xi-api-key, multipart with `file`, `model_id`, no sound tags,
 *     word times only when lines need them, the language only when the person chose one;
 *   - a clip (a voice note, the chat corner's listening): its text, its length from `audio_duration_secs`, its cost
 *     by the second at the dated price; a refusal masks the key;
 *   - a chunk (a video, once the database allows it): Scribe's timed words joined into lines, offsets kept, a 429
 *     retried, and words with no time at all a failure rather than lines all claiming the first second;
 *   - `elevenlabs:<model>` fits `transcripts.transcribed_by` as 0122 shapes it, with no migration;
 *   - the admin's presence reports ElevenLabs' readiness, not OpenAI's.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { presenceFrom, serviceConfigured } from '../src/admin/connections.js';
import { transcribeClip } from '../src/transcription/clip.js';
import { readTranscribeConfig, type TranscribeConfig } from '../src/transcription/config.js';
import {
  isRealtimeScribe, LINE_MAX_SECONDS, parseScribe, SCRIBE_DEFAULT_MODEL, SCRIBE_PRICE_STALE_AFTER_DAYS, SCRIBE_PRICES, SCRIBE_PRICES_VERIFIED_AT,
  scribeCostUsd, scribeForm, scribePriceAgeDays, scribeSegments, type ScribeWord,
} from '../src/transcription/elevenlabs.js';
import { transcribeChunk } from '../src/transcription/provider.js';

const KEY = 'xi-test-NOT-A-REAL-KEY-3a9e5f1d6c20';

interface Seen { method: string; url: string; headers: IncomingMessage['headers']; body: Buffer }
type Answer = { status: number; body: string };

let server: Server;
let base = '';
let dir = '';
const seen: Seen[] = [];
const answers: Answer[] = [];
const savedKey = process.env['ELEVENLABS_API_KEY'];

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'scribe-test-'));
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body: Buffer.concat(chunks) });
      const a = answers.shift() ?? { status: 500, body: JSON.stringify({ detail: { code: 'internal_error', message: 'no answer queued' } }) };
      res.writeHead(a.status, { 'content-type': 'application/json' });
      res.end(a.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // The clip and chunk paths read the key from the server's environment, as they do in production.
  process.env['ELEVENLABS_API_KEY'] = KEY;
});

afterAll(async () => {
  if (savedKey === undefined) delete process.env['ELEVENLABS_API_KEY']; else process.env['ELEVENLABS_API_KEY'] = savedKey;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  seen.length = 0;
  answers.length = 0;
});

const config = (over: Record<string, string> = {}): TranscribeConfig => readTranscribeConfig({
  NODE_ENV: 'test', TRANSCRIBE_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: KEY, ELEVENLABS_API_BASE: base, ...over,
});
const ok = (value: unknown): Answer => ({ status: 200, body: JSON.stringify(value) });
/** The multipart body as text: field names and values are ASCII, so a search in it finds them. */
const formText = (s: Seen | undefined): string => (s === undefined ? '' : s.body.toString('latin1'));
const field = (s: Seen | undefined, name: string): string | null => {
  const m = new RegExp(`name="${name.replace(/[[\]]/g, '\\$&')}"\\r\\n\\r\\n([^\\r]*)\\r\\n`).exec(formText(s));
  return m?.[1] ?? null;
};
const word = (text: string, start: number | null, end: number | null): ScribeWord => ({ text, type: 'word', start, end });
const space: ScribeWord = { text: ' ', type: 'spacing', start: null, end: null };

describe('the settings', () => {
  it('its own key, required and named; scribe_v3 unless TRANSCRIBE_MODEL says; its own address', () => {
    expect(SCRIBE_DEFAULT_MODEL).toBe('scribe_v3');
    expect(config()).toMatchObject({ provider: 'elevenlabs', model: 'scribe_v3', baseUrl: base, pricePerMinuteUsd: null, unavailable: null });
    expect(config({ TRANSCRIBE_MODEL: 'scribe_v2' }).model).toBe('scribe_v2');
    expect(config({ ELEVENLABS_API_KEY: ' ' }).unavailable).toBe('TRANSCRIBE_PROVIDER is elevenlabs, so ELEVENLABS_API_KEY must be set.');
    // The OpenAI key and TRANSCRIBE_API_KEY are not ElevenLabs': neither stands in for its key.
    expect(config({ ELEVENLABS_API_KEY: '', OPENAI_API_KEY: 'k', TRANSCRIBE_API_KEY: 'k' }).unavailable).toMatch(/ELEVENLABS_API_KEY must be set/);
    // TRANSCRIBE_BASE_URL is OpenAI-compatible services' only.
    expect(config({ TRANSCRIBE_BASE_URL: 'https://api.groq.com/openai/v1' }).baseUrl).toBe(base);
  });

  it('a live model is refused by name, and a malformed one in words', () => {
    expect(isRealtimeScribe('scribe_v3_live')).toBe(true);
    expect(isRealtimeScribe('scribe_v2_realtime')).toBe(true);
    expect(isRealtimeScribe('scribe_v3')).toBe(false);
    expect(config({ TRANSCRIBE_MODEL: 'scribe_v3_live' }).unavailable).toBe('TRANSCRIBE_MODEL is scribe_v3_live, an ElevenLabs model for live connections, which a recording cannot be sent to. Use scribe_v3.');
    expect(config({ TRANSCRIBE_MODEL: 'scribe v3' }).unavailable).toMatch(/^TRANSCRIBE_MODEL may use letters, digits/);
  });

  it('production keeps ElevenLabs but never a stand-in address; the fake is still refused there', () => {
    const live = readTranscribeConfig({ NODE_ENV: 'production', TRANSCRIBE_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: KEY, ELEVENLABS_API_BASE: base });
    expect(live).toMatchObject({ provider: 'elevenlabs', baseUrl: 'https://api.elevenlabs.io', unavailable: null });
    expect(readTranscribeConfig({ NODE_ENV: 'production', TRANSCRIBE_PROVIDER: 'fake' }).provider).not.toBe('fake');
  });

  it('elevenlabs:<model> fits transcripts.transcribed_by as 0122 shapes it, so no migration is needed for it', () => {
    // transcripts_transcribed_by_shape, copied from packages/db/migrations/0122_operations_people.sql.
    const shape = /^(person|[a-z0-9-]+:[A-Za-z0-9._-]+)$/;
    const c = config();
    expect(`${c.provider}:${c.model}`).toBe('elevenlabs:scribe_v3');
    expect(shape.test(`${c.provider}:${c.model}`)).toBe(true);
    expect(shape.test('elevenlabs:scribe_v2')).toBe(true);
  });
});

describe('the request', () => {
  it('is the documented form: file, model_id, no sound tags; word times and a language only when asked', async () => {
    const form = scribeForm({ bytes: new Uint8Array([1, 2, 3]), type: 'audio/mpeg', filename: 'part-1.mp3', model: 'scribe_v3', lang: 'hi', wordTimes: true });
    expect(form.get('model_id')).toBe('scribe_v3');
    expect(form.get('tag_audio_events')).toBe('false');
    expect(form.get('timestamps_granularity')).toBe('word');
    expect(form.get('language_code')).toBe('hi');
    const file = form.get('file');
    expect(file instanceof Blob).toBe(true);
    expect(file instanceof File ? file.name : '').toBe('part-1.mp3');
    expect(new Uint8Array(await (file as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    const plain = scribeForm({ bytes: new Uint8Array([1]), type: 'audio/webm', filename: 'clip.webm', model: 'scribe_v3', lang: null, wordTimes: false });
    expect(plain.get('timestamps_granularity')).toBeNull();
    expect(plain.get('language_code')).toBeNull();
    expect([...plain.keys()].sort()).toEqual(['file', 'model_id', 'tag_audio_events']);
  });
});

describe('a clip: a voice note, or the chat corner listening', () => {
  it('is sent to /v1/speech-to-text with xi-api-key, and comes back as its words, its length and its cost', async () => {
    answers.push(ok({ language_code: 'eng', language_probability: 0.98, text: '  Marigold brocade,\n four metres. ', words: [], audio_duration_secs: 90 }));
    const heard = await transcribeClip(config(), new Uint8Array(Buffer.from('a short recording')), 'audio/webm', 'en');
    expect(heard).toEqual({ kind: 'heard', text: 'Marigold brocade, four metres.', seconds: 90, costUsd: (90 / 3600) * 0.2 });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.method).toBe('POST');
    expect(seen[0]?.url).toBe('/v1/speech-to-text');
    expect(seen[0]?.headers['xi-api-key']).toBe(KEY);
    expect(seen[0]?.headers.authorization).toBeUndefined();
    expect(seen[0]?.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(field(seen[0], 'model_id')).toBe('scribe_v3');
    expect(field(seen[0], 'language_code')).toBe('en');
    expect(field(seen[0], 'tag_audio_events')).toBe('false');
    expect(field(seen[0], 'timestamps_granularity')).toBeNull();
    expect(formText(seen[0])).toContain('filename="clip.webm"');
    expect(formText(seen[0])).toContain('a short recording');
  });

  it('without a length from the service, the length and the cost are UNKNOWN, never 0', async () => {
    answers.push(ok({ text: 'Saffron dupatta.' }));
    expect(await transcribeClip(config(), new Uint8Array([1, 2, 3, 4]), 'audio/wav', null)).toEqual({ kind: 'heard', text: 'Saffron dupatta.', seconds: null, costUsd: null });
    expect(field(seen[0], 'language_code')).toBeNull();
  });

  it('a refusal is failed with its status, and the key the service echoes is redacted', async () => {
    answers.push({ status: 401, body: JSON.stringify({ detail: { code: 'invalid_api_key', message: `Invalid API key ${KEY}` } }) });
    const r = await transcribeClip(config(), new Uint8Array([1, 2]), 'audio/webm', null);
    expect(r.kind).toBe('failed');
    if (r.kind !== 'failed') return;
    expect(r.status).toBe(401);
    expect(r.reason).not.toContain(KEY);
    expect(r.reason).toContain('[redacted]');
    answers.push({ status: 200, body: 'not json' });
    expect(await transcribeClip(config(), new Uint8Array([1, 2]), 'audio/webm', null)).toMatchObject({ kind: 'failed', reason: expect.stringMatching(/not JSON/) as unknown });
  });
});

describe('a chunk: a video\'s sound, once the database allows it', () => {
  const chunkFile = (): string => {
    const p = path.join(dir, `part-${Math.random().toString(36).slice(2)}.mp3`);
    writeFileSync(p, Buffer.from([0xff, 0xfb, 0x10, 0xc0, 0, 0, 0, 0]));
    return p;
  };

  it('is sent with word times, and its words become timed lines; its cost is by the second', async () => {
    answers.push(ok({
      text: 'Fit the jacket first. Then the trousers.',
      words: [
        word('Fit', 0.2, 0.4), space, word('the', 0.4, 0.5), space, word('jacket', 0.5, 0.9), space, word('first.', 0.9, 1.3), space,
        { text: '(laughter)', type: 'audio_event', start: 1.3, end: 1.8 }, space,
        word('Then', 2.0, 2.2), space, word('the', 2.2, 2.3), space, word('trousers.', 2.3, 2.9),
      ],
      audio_duration_secs: 60,
    }));
    const r = await transcribeChunk(config(), { path: chunkFile(), seconds: 61 }, 2);
    expect(r.segments).toEqual([{ start: 0.2, end: 1.3, text: 'Fit the jacket first.' }, { start: 2.0, end: 2.9, text: 'Then the trousers.' }]);
    expect(r.seconds).toBe(60);
    expect(r.costUsd ?? -1).toBeCloseTo((60 / 3600) * 0.2, 12);
    expect(seen[0]?.url).toBe('/v1/speech-to-text');
    expect(seen[0]?.headers['xi-api-key']).toBe(KEY);
    expect(field(seen[0], 'timestamps_granularity')).toBe('word');
    expect(formText(seen[0])).toContain('filename="part-3.mp3"');
  });

  it('a 429 is retried once its wait is over', async () => {
    answers.push({ status: 429, body: JSON.stringify({ detail: { code: 'system_busy', message: 'Busy.' } }) });
    answers.push(ok({ text: 'Ready.', words: [word('Ready.', 0, 0.5)] }));
    const r = await transcribeChunk(config(), { path: chunkFile(), seconds: 3 }, 0);
    expect(seen).toHaveLength(2);
    expect(r.segments).toEqual([{ start: 0, end: 0.5, text: 'Ready.' }]);
    expect(r.seconds).toBe(3);
  });

  it('words with no time at all fail the chunk; no words at all is an empty chunk, not a failure', async () => {
    answers.push(ok({ text: 'Untimed words.', words: [word('Untimed', null, null), space, word('words.', null, null)] }));
    await expect(transcribeChunk(config(), { path: chunkFile(), seconds: 5 }, 0)).rejects.toThrow(/without timestamps/);
    answers.push(ok({ text: '', words: [] }));
    expect((await transcribeChunk(config(), { path: chunkFile(), seconds: 5 }, 0)).segments).toEqual([]);
  });

  it('a refusal fails the chunk with its status, the key redacted', async () => {
    answers.push({ status: 402, body: JSON.stringify({ detail: { code: 'insufficient_credits', message: `No credit for ${KEY}` } }) });
    const failure = await transcribeChunk(config(), { path: chunkFile(), seconds: 5 }, 0).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
    expect(failure).toMatch(/answered 402/);
    expect(failure).not.toContain(KEY);
  });
});

describe('Scribe\'s words, joined into lines', () => {
  it('a sentence\'s end closes a line, Devanagari\'s too', () => {
    expect(scribeSegments([word('रेशम', 0, 0.4), space, word('धोएँ।', 0.4, 0.9), space, word('Next', 1, 1.2)]))
      .toEqual([{ start: 0, end: 0.9, text: 'रेशम धोएँ।' }, { start: 1, end: 1.2, text: 'Next' }]);
  });

  it('a pause of more than a second and a half closes a line', () => {
    expect(scribeSegments([word('one', 0, 0.5), space, word('two', 0.6, 1), space, word('three', 2.6, 3)]))
      .toEqual([{ start: 0, end: 1, text: 'one two' }, { start: 2.6, end: 3, text: 'three' }]);
  });

  it(`a line that has run ${LINE_MAX_SECONDS} seconds ends at its next word`, () => {
    const words: ScribeWord[] = [];
    for (let t = 0; t < 40; t += 1) words.push(word(`w${t}`, t, t + 0.9), space);
    const lines = scribeSegments(words);
    expect(lines.length).toBe(2);
    expect(lines[0]?.start).toBe(0);
    expect(lines[1]?.start).toBe(LINE_MAX_SECONDS);
    expect(lines.map((l) => l.text.split(' ').length).reduce((a, b) => a + b, 0)).toBe(40);
  });

  it('a word with no time joins the line it falls in; a line never starts on one', () => {
    expect(scribeSegments([word('lost', null, null), space, word('Silk', 1, 1.3), space, word('drapes', null, null), space, word('well.', 1.6, 2)]))
      .toEqual([{ start: 1, end: 2, text: 'Silk drapes well.' }]);
  });

  it('the answer read: its text, its words, its length; anything else is null', () => {
    expect(parseScribe(JSON.stringify({ text: ' a  b ', words: [{ text: 'a', type: 'word', start: 0, end: 0.2 }, { text: 'x' }, { nope: 1 }], audio_duration_secs: 2.5 })))
      .toEqual({ text: 'a b', words: [{ text: 'a', type: 'word', start: 0, end: 0.2 }, { text: 'x', type: 'word', start: null, end: null }], seconds: 2.5 });
    expect(parseScribe('[]')).toBeNull();
    expect(parseScribe('nope')).toBeNull();
    expect(parseScribe('{}')).toEqual({ text: '', words: [], seconds: null });
  });
});

describe('the prices', () => {
  it(`were read no more than ${SCRIBE_PRICE_STALE_AFTER_DAYS} days ago — re-read https://elevenlabs.io/pricing/api and move SCRIBE_PRICES_VERIFIED_AT`, () => {
    expect(SCRIBE_PRICES_VERIFIED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const age = scribePriceAgeDays();
    expect(age).toBeGreaterThanOrEqual(0);
    expect(age).toBeLessThanOrEqual(SCRIBE_PRICE_STALE_AFTER_DAYS);
  });

  it('are $0.20 an hour for Scribe v3 and v2, by the second; an unknown model or length is NULL, never free', () => {
    expect(SCRIBE_PRICES).toEqual({ scribe_v3: { perHourUsd: 0.2 }, scribe_v2: { perHourUsd: 0.2 } });
    expect(scribeCostUsd('scribe_v3', 3600)).toBeCloseTo(0.2, 12);
    expect(scribeCostUsd('scribe_v2', 1)).toBeCloseTo(0.2 / 3600, 15);
    expect(scribeCostUsd('scribe_v1', 3600)).toBeNull();
    expect(scribeCostUsd('scribe_v3', null)).toBeNull();
    expect(scribeCostUsd('scribe_v3', -1)).toBeNull();
  });
});

describe('the admin\'s presence', () => {
  const none = { mail: false, razorpay: false, stock: false, freepik: false, redis: false };
  it('transcription under ElevenLabs is ElevenLabs\' readiness, and the fake is still never set up', () => {
    expect(serviceConfigured(presenceFrom({ TRANSCRIBE_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: 'k' }, none), 'transcription')).toBe(true);
    // OpenAI's key does not make ElevenLabs ready.
    expect(serviceConfigured(presenceFrom({ TRANSCRIBE_PROVIDER: 'elevenlabs', OPENAI_API_KEY: 'k' }, none), 'transcription')).toBe(false);
    expect(serviceConfigured(presenceFrom({ TRANSCRIBE_PROVIDER: 'fake', ELEVENLABS_API_KEY: 'k' }, none), 'transcription')).toBe(false);
  });

  it('ElevenLabs itself is set up when its key is', () => {
    expect(presenceFrom({ ELEVENLABS_API_KEY: 'k' }, none).elevenlabs).toBe(true);
    expect(presenceFrom({ ELEVENLABS_API_KEY: ' ' }, none).elevenlabs).toBe(false);
    expect(presenceFrom({}, none).elevenlabs).toBe(false);
  });
});
