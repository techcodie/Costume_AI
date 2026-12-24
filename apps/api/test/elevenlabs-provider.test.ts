/**
 * ELEVENLABS AS THE NATURAL VOICE (src/speech/elevenlabs.ts, src/speech/provider.ts `SPEECH_PROVIDER=elevenlabs`,
 * src/speech/status.ts), pinned against a local stand-in on port 0. Nothing here reaches the network, no real key
 * exists on any machine these run on, and no database is needed.
 *
 * Pinned:
 *   - the settings: key and voice id required and named when missing (never a value), the model's default, a
 *     malformed id refused, production keeping ElevenLabs but never a stand-in address, and fake still ignored there;
 *   - the request: POST /v1/text-to-speech/<voice>?output_format=mp3_44100_128, the key in xi-api-key, `{ text,
 *     model_id }` as the body;
 *   - the answer: MP3 bytes kept as they came, marked as read as written (no transcript to check), no tokens, and the
 *     characters priced at the dated list price; a model with no price is NULL, never free;
 *   - every refusal named: 401 the key, 401 or 402 with a quota code no credit, an unknown voice the voice, 429 the
 *     limit with its wait, anything else other; a key the service echoes is masked; a timeout says so;
 *   - what the admin reads: the label naming ElevenLabs, the model and the voice's last four characters, and the
 *     plain reasons naming ElevenLabs' own variables.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  characterCount, ELEVENLABS_DEFAULT_MODEL, ELEVENLABS_PRICE_STALE_AFTER_DAYS, ELEVENLABS_PRICES_VERIFIED_AT, ELEVENLABS_TTS_PRICES,
  elevenLabsBase, elevenLabsPriceAgeDays, elevenLabsSpeechUsd, isElevenLabsCredit, isVoiceRefusal, readRefusal, speechRequest, voiceShown,
} from '../src/speech/elevenlabs.js';
import {
  elevenLabsSettings, isMp3, readSpeechConfig, silentMp3, SPEECH_MAX_CHARS, speechProviderFor, speechProviderNameFrom, SpeechUnavailable,
  type SpeakOutcome,
} from '../src/speech/provider.js';
import { plainProblem, resetSpeechHealth, voiceStatus } from '../src/speech/status.js';

const KEY = 'xi-test-NOT-A-REAL-KEY-7d41c0e9b2a6';
const VOICE = 'TestVoice00000000Ab12';

interface Seen { method: string; url: string; headers: IncomingMessage['headers']; body: string }
type Answer = { status: number; type: string; body: Uint8Array | string; headers?: Record<string, string> };

let server: Server;
let base = '';
const seen: Seen[] = [];
const answers: Answer[] = [];

const readBody = (req: IncomingMessage): Promise<string> => new Promise((resolve) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
});
const json = (value: unknown, status: number, headers?: Record<string, string>): Answer => ({ status, type: 'application/json', body: JSON.stringify(value), ...(headers === undefined ? {} : { headers }) });
const CLIP = silentMp3(5);
const audio = (bytes: Uint8Array = CLIP): Answer => ({ status: 200, type: 'audio/mpeg', body: bytes });

beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((body) => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      const a = answers.shift() ?? json({ detail: { code: 'internal_error', message: 'no answer queued' } }, 500);
      res.writeHead(a.status, { 'content-type': a.type, ...a.headers });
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
  resetSpeechHealth();
});

/** An environment for one test: never process.env, so nothing leaks between files. */
const env = (over: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  NODE_ENV: 'test', SPEECH_PROVIDER: 'elevenlabs', ELEVENLABS_API_BASE: base, ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: VOICE, ...over,
});

function spoken(outcome: SpeakOutcome) {
  if (outcome.kind !== 'spoken') throw new Error(`expected audio, got ${outcome.kind}: ${outcome.reason}`);
  return outcome.spoken;
}
function refused(outcome: SpeakOutcome): Exclude<SpeakOutcome, { kind: 'spoken' }> {
  if (outcome.kind === 'spoken') throw new Error('expected a refusal, got audio');
  return outcome;
}

describe('the settings', () => {
  it('SPEECH_PROVIDER=elevenlabs is a provider, under production too; fake is still ignored there', () => {
    expect(speechProviderNameFrom({ NODE_ENV: 'test', SPEECH_PROVIDER: 'elevenlabs' })).toBe('elevenlabs');
    expect(speechProviderNameFrom({ NODE_ENV: 'production', SPEECH_PROVIDER: ' ElevenLabs ' })).toBe('elevenlabs');
    expect(speechProviderNameFrom({ NODE_ENV: 'production', SPEECH_PROVIDER: 'fake' })).toBe('openai');
    expect(() => speechProviderNameFrom({ NODE_ENV: 'test', SPEECH_PROVIDER: 'eleven' })).toThrow(/Use openai or elevenlabs/);
  });

  it('the key and the voice id are required, named when missing, and no voice is chosen by default', () => {
    const none = elevenLabsSettings({ SPEECH_PROVIDER: 'elevenlabs' });
    expect(none.unavailable).toMatch(/ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID must be set/);
    expect(none.unavailable).toMatch(/none is chosen by default/);
    expect(none.voiceId).toBe('');
    expect(elevenLabsSettings({ ELEVENLABS_API_KEY: KEY }).unavailable).toMatch(/so ELEVENLABS_VOICE_ID must be set/);
    expect(elevenLabsSettings({ ELEVENLABS_VOICE_ID: VOICE }).unavailable).toBe('SPEECH_PROVIDER is elevenlabs, so ELEVENLABS_API_KEY must be set.');
    expect(() => speechProviderFor(env({ ELEVENLABS_VOICE_ID: ' ' }))).toThrow(SpeechUnavailable);
    expect(() => speechProviderFor(env({ ELEVENLABS_API_KEY: '' }))).toThrow(/ELEVENLABS_API_KEY must be set/);
    expect(seen).toHaveLength(0);
  });

  it('the model defaults to eleven_multilingual_v2, another may be named, and a malformed id is refused in words', () => {
    expect(ELEVENLABS_DEFAULT_MODEL).toBe('eleven_multilingual_v2');
    expect(elevenLabsSettings(env())).toMatchObject({ model: 'eleven_multilingual_v2', voiceId: VOICE, unavailable: null });
    expect(elevenLabsSettings(env({ ELEVENLABS_MODEL: 'eleven_flash_v2_5' })).model).toBe('eleven_flash_v2_5');
    expect(elevenLabsSettings(env({ ELEVENLABS_VOICE_ID: '../voices/x' })).unavailable).toMatch(/^ELEVENLABS_VOICE_ID may use letters, digits/);
    expect(elevenLabsSettings(env({ ELEVENLABS_MODEL: 'eleven v2' })).unavailable).toMatch(/^ELEVENLABS_MODEL may use letters, digits/);
  });

  it('a stand-in address is taken outside production only', () => {
    expect(elevenLabsBase({ NODE_ENV: 'test', ELEVENLABS_API_BASE: `${base}//` })).toBe(base);
    expect(elevenLabsBase({ NODE_ENV: 'production', ELEVENLABS_API_BASE: base })).toBe('https://api.elevenlabs.io');
    expect(elevenLabsBase({})).toBe('https://api.elevenlabs.io');
  });

  it('the admin\'s settings: ElevenLabs, its model, the voice by its last four characters; never the key', () => {
    const config = readSpeechConfig(env());
    expect(config).toEqual({
      provider: 'elevenlabs', service: 'ElevenLabs', model: 'eleven_multilingual_v2', voice: '…Ab12', maxInputChars: SPEECH_MAX_CHARS, unavailable: null,
    });
    expect(JSON.stringify(config)).not.toContain(KEY.slice(-4));
    expect(readSpeechConfig({ SPEECH_PROVIDER: 'elevenlabs' })).toMatchObject({ provider: 'elevenlabs', voice: 'not set' });
    expect(readSpeechConfig({ SPEECH_PROVIDER: 'elevenlabs' }).unavailable).toMatch(/ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID/);
    expect(voiceShown('abcd')).toBe('abcd');
  });
});

describe('the request', () => {
  it('is built as documented: the voice in the path, the format in the query, xi-api-key, { text, model_id }', () => {
    const r = speechRequest('https://api.elevenlabs.io', KEY, VOICE, 'eleven_multilingual_v2', 'Silk is hand washed.');
    expect(r.url).toBe(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`);
    expect(r.init.method).toBe('POST');
    expect(r.init.headers).toEqual({ 'content-type': 'application/json', accept: 'audio/mpeg', 'xi-api-key': KEY });
    expect(JSON.parse(r.init.body)).toEqual({ text: 'Silk is hand washed.', model_id: 'eleven_multilingual_v2' });
  });

  it('reaches the stand-in that way, and the audio comes back as it was sent, read as written, priced by characters', async () => {
    answers.push(audio());
    const provider = speechProviderFor(env());
    expect(provider).toMatchObject({ name: 'elevenlabs', service: 'ElevenLabs', model: 'eleven_multilingual_v2', voice: '…Ab12' });
    const text = 'Silk is hand washed in cold water, then dried flat.';
    const out = spoken(await provider.speak(text));
    expect(seen).toHaveLength(1);
    expect(seen[0]?.method).toBe('POST');
    expect(seen[0]?.url).toBe(`/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`);
    expect(seen[0]?.headers['xi-api-key']).toBe(KEY);
    expect(seen[0]?.headers.authorization).toBeUndefined();
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ text, model_id: 'eleven_multilingual_v2' });
    expect(Buffer.from(out.audio).equals(Buffer.from(CLIP))).toBe(true);
    expect(isMp3(out.audio)).toBe(true);
    expect(out).toMatchObject({ contentType: 'audio/mpeg', model: 'eleven_multilingual_v2', transcript: '', usage: null, readsAsWritten: true, characters: text.length });
    expect(out.costUsd ?? -1).toBeCloseTo((text.length / 1000) * 0.08, 12);
  });

  it('Hindi is sent as it is, and its characters are counted as code points', async () => {
    answers.push(audio());
    const text = 'रेशम को ठंडे पानी में धोएँ।';
    const out = spoken(await speechProviderFor(env({ ELEVENLABS_MODEL: 'eleven_flash_v2_5' })).speak(text));
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ text, model_id: 'eleven_flash_v2_5' });
    expect(out.characters).toBe([...text].length);
    expect(out.costUsd ?? -1).toBeCloseTo(([...text].length / 1000) * 0.04, 12);
  });

  it('a model with no price on file is NULL, never free', async () => {
    answers.push(audio());
    const out = spoken(await speechProviderFor(env({ ELEVENLABS_MODEL: 'eleven_some_future_model' })).speak('Hello there.'));
    expect(out.costUsd).toBeNull();
    expect(out.characters).toBe(12);
  });

  it('an answer that is not MP3 is failed, not played', async () => {
    answers.push({ status: 200, type: 'audio/wav', body: Buffer.from('RIFF....WAVEfmt ') });
    expect(refused(await speechProviderFor(env()).speak('Hello.'))).toMatchObject({ kind: 'failed', problem: 'other', reason: expect.stringMatching(/not MP3/) as unknown });
  });

  it('an empty text is the caller\'s mistake, and nothing is sent', async () => {
    await expect(speechProviderFor(env()).speak('   ')).rejects.toThrow(/caller mistake/);
    expect(seen).toHaveLength(0);
  });
});

describe('every refusal, named', () => {
  it('401 invalid_api_key is the key: unavailable, ELEVENLABS_API_KEY named, the echoed key masked', async () => {
    answers.push(json({ detail: { type: 'authentication_error', code: 'invalid_api_key', message: `Invalid API key: ${KEY}`, status: 'invalid_api_key' } }, 401));
    const r = refused(await speechProviderFor(env()).speak('Hello.'));
    expect(r).toMatchObject({ kind: 'unavailable', refused: 'key', setting: 'ELEVENLABS_API_KEY', status: 401 });
    expect(r.reason).toMatch(/HTTP 401 \(invalid_api_key\)/);
    expect(r.reason).toMatch(/Check ELEVENLABS_API_KEY\.$/);
    expect(r.reason).not.toContain(KEY);
    expect(r.reason).toContain(`****${KEY.slice(-4)}`);
  });

  it('402 insufficient_credits is no credit left', async () => {
    answers.push(json({ detail: { type: 'payment_required', code: 'insufficient_credits', message: 'Not enough credits.' } }, 402));
    expect(refused(await speechProviderFor(env()).speak('Hello.'))).toMatchObject({ kind: 'failed', problem: 'credit', status: 402, code: 'insufficient_credits' });
  });

  it('the older shape — 401 with detail.status quota_exceeded — is no credit too, not the key', async () => {
    answers.push(json({ detail: { status: 'quota_exceeded', message: 'You have insufficient quota to complete the request.' } }, 401));
    expect(refused(await speechProviderFor(env()).speak('Hello.'))).toMatchObject({ kind: 'failed', problem: 'credit', status: 401, code: 'quota_exceeded' });
  });

  it('an unknown voice is the voice: unavailable, ELEVENLABS_VOICE_ID named', async () => {
    answers.push(json({ detail: { type: 'not_found', code: 'voice_not_found', message: 'A voice with that id was not found.' } }, 404));
    expect(refused(await speechProviderFor(env()).speak('Hello.'))).toMatchObject({ kind: 'unavailable', refused: 'voice', setting: 'ELEVENLABS_VOICE_ID', status: 404 });
  });

  it('429 is the limit, with the wait it gives', async () => {
    answers.push(json({ detail: { type: 'rate_limit_error', code: 'concurrent_limit_exceeded', message: 'Too many concurrent requests.' } }, 429, { 'retry-after': '7' }));
    expect(refused(await speechProviderFor(env()).speak('Hello.'))).toMatchObject({ kind: 'failed', problem: 'limit', status: 429, retryAfterSeconds: 7 });
  });

  it('a 5xx, and a validation error\'s list, are other, with the service\'s own words', async () => {
    answers.push(json({ detail: { type: 'internal_error', code: 'internal_error', message: 'Something broke.' } }, 500));
    const five = refused(await speechProviderFor(env()).speak('Hello.'));
    expect(five).toMatchObject({ kind: 'failed', problem: 'other', status: 500 });
    expect(five.reason).toBe('The speech service answered HTTP 500 (internal_error): Something broke.');
    answers.push(json({ detail: [{ loc: ['body', 'text'], msg: 'field required', type: 'value_error.missing' }] }, 422));
    const v = refused(await speechProviderFor(env()).speak('Hello.'));
    expect(v).toMatchObject({ kind: 'failed', problem: 'other', status: 422 });
    expect(v.reason).toMatch(/field required/);
  });

  it('a service that cannot be reached is failed with no status', async () => {
    const r = refused(await speechProviderFor(env({ ELEVENLABS_API_BASE: 'http://127.0.0.1:9' })).speak('Hello.'));
    expect(r).toMatchObject({ kind: 'failed', status: null, problem: 'other' });
    expect(r.reason).toMatch(/could not be reached/);
  });

  it('a timeout says how long it waited', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' }));
    try {
      const r = refused(await speechProviderFor(env()).speak('Hello.'));
      expect(r).toMatchObject({ kind: 'failed', status: null, problem: 'other' });
      expect(r.reason).toBe('The speech service could not be reached: no answer within 45 seconds.');
    } finally {
      spy.mockRestore();
    }
  });

  it('the readers, on their own: every documented error shape, credit, and the voice', () => {
    expect(readRefusal('{"detail":{"code":"rate_limit_exceeded","status":"old","message":"Slow down."}}')).toEqual({ code: 'rate_limit_exceeded', said: 'Slow down.' });
    expect(readRefusal('{"detail":{"status":"quota_exceeded","message":"No quota."}}')).toEqual({ code: 'quota_exceeded', said: 'No quota.' });
    expect(readRefusal('{"detail":"Unauthorized"}')).toEqual({ code: null, said: 'Unauthorized' });
    expect(readRefusal('<html>Bad gateway</html>')).toEqual({ code: null, said: '<html>Bad gateway</html>' });
    expect(isElevenLabsCredit(402, null)).toBe(true);
    expect(isElevenLabsCredit(401, 'quota_exceeded')).toBe(true);
    expect(isElevenLabsCredit(401, 'invalid_api_key')).toBe(false);
    expect(isElevenLabsCredit(429, 'rate_limit_exceeded')).toBe(false);
    expect(isVoiceRefusal(400, 'voice_not_found')).toBe(true);
    expect(isVoiceRefusal(404, null)).toBe(true);
    expect(isVoiceRefusal(404, 'model_not_found')).toBe(false);
  });
});

describe('what the admin reads', () => {
  it('the label names ElevenLabs, the model and the voice\'s last four characters', () => {
    const s = voiceStatus(readSpeechConfig(env()), true);
    expect(s).toMatchObject({ provider: 'elevenlabs', service: 'ElevenLabs', inUse: 'server', label: 'ElevenLabs natural voice (eleven_multilingual_v2, voice …Ab12)' });
    expect(voiceStatus(readSpeechConfig(env()), false).why).toMatch(/ElevenLabs natural voice \(eleven_multilingual_v2, voice …Ab12\) is set up/);
  });

  it('not set up says why, by the variables\' names', () => {
    const s = voiceStatus(readSpeechConfig({ SPEECH_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: KEY }), true);
    expect(s.inUse).toBe('browser');
    expect(s.why).toMatch(/^The natural voice is not set up on the server: SPEECH_PROVIDER is elevenlabs, so ELEVENLABS_VOICE_ID must be set/);
  });

  it('a refused key, an unknown voice and no credit are each said in plain words, naming ElevenLabs', async () => {
    answers.push(json({ detail: { code: 'invalid_api_key', message: 'Invalid API key' } }, 401));
    answers.push(json({ detail: { code: 'voice_not_found', message: 'No such voice.' } }, 404));
    answers.push(json({ detail: { code: 'insufficient_credits', message: 'Not enough credits.' } }, 402));
    const provider = speechProviderFor(env());
    const key = plainProblem(provider.service, refused(await provider.speak('Hello.')));
    expect(key).toMatchObject({ problem: 'key', status: 401 });
    expect(key.message).toMatch(/^ElevenLabs refused the key: check ELEVENLABS_API_KEY on the server\./);
    const voice = plainProblem(provider.service, refused(await provider.speak('Hello.')));
    expect(voice).toMatchObject({ problem: 'voice', status: 404 });
    expect(voice.message).toMatch(/^ElevenLabs could not use the voice ELEVENLABS_VOICE_ID names: check ELEVENLABS_VOICE_ID on the server\./);
    const credit = plainProblem(provider.service, refused(await provider.speak('Hello.')));
    expect(credit).toMatchObject({ problem: 'credit', status: 402, code: 'insufficient_credits' });
    expect(credit.message).toMatch(/^ElevenLabs has no credit left on the platform's account \(HTTP 402, insufficient_credits\)/);
  });
});

describe('the prices', () => {
  it(`were read no more than ${ELEVENLABS_PRICE_STALE_AFTER_DAYS} days ago — re-read https://elevenlabs.io/pricing/api and move ELEVENLABS_PRICES_VERIFIED_AT`, () => {
    expect(ELEVENLABS_PRICES_VERIFIED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const age = elevenLabsPriceAgeDays();
    expect(age).toBeGreaterThanOrEqual(0);
    expect(age).toBeLessThanOrEqual(ELEVENLABS_PRICE_STALE_AFTER_DAYS);
  });

  it('are the list prices as read, per 1,000 characters; an unknown model or a nonsense count is NULL', () => {
    expect(ELEVENLABS_TTS_PRICES).toEqual({
      eleven_v4: 0.08, eleven_v4_turbo: 0.04, eleven_v3: 0.08, eleven_multilingual_v2: 0.08, eleven_flash_v2_5: 0.04, eleven_turbo_v2_5: 0.04,
    });
    expect(elevenLabsSpeechUsd('eleven_multilingual_v2', 1000)).toBeCloseTo(0.08, 12);
    expect(elevenLabsSpeechUsd('eleven_flash_v2_5', 2500)).toBeCloseTo(0.1, 12);
    expect(elevenLabsSpeechUsd('eleven_monolingual_v1', 1000)).toBeNull();
    expect(elevenLabsSpeechUsd('eleven_multilingual_v2', Number.NaN)).toBeNull();
    expect(characterCount('ab')).toBe(2);
  });
});
