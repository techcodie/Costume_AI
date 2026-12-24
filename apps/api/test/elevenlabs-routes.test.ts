/**
 * ELEVENLABS THROUGH THE ROUTES, against a fresh database (SPEECH_PROVIDER=elevenlabs, TRANSCRIBE_PROVIDER=elevenlabs):
 *
 *   POST /v1/speech                    the answer read in an ElevenLabs voice: its audio played as it came (a speech
 *                                      engine reads as written, so nothing is checked), one row of spend, kind
 *                                      `speech`, priced by characters with no tokens; every refusal falls back as
 *                                      OpenAI's does, with the same sentences
 *   GET  /v1/speech/voice              names ElevenLabs, so every page says "Voice by ElevenLabs…"
 *   GET  /v1/admin/cms/voice (+ test)  the label naming ElevenLabs, and the plain reason when it cannot read
 *   a voice note in the chat           heard by ElevenLabs' Scribe, its words in the chat, cited as a voice note
 *   POST /v1/transcripts/:id/transcribe  refused in plain words under ElevenLabs, with nothing queued: the job table's
 *                                      provider CHECK (0194) does not take 'elevenlabs' yet
 *
 * ElevenLabs is never called: a local stand-in on port 0, named by ELEVENLABS_API_BASE, answers both
 * /v1/text-to-speech/<voice> and /v1/speech-to-text from queues of its own. No real key exists here.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { AssistantChatFile, AssistantChatFileStarted } from '../src/assistant/chats-contract.js';
import type { AssistantReply } from '../src/assistant/contract.js';
import { ELEVENLABS_VIDEO_NOT_YET } from '../src/routes/transcription.js';
import { SPEECH_FAILED, SPEECH_LIMITED, SPEECH_NOT_SET_UP } from '../src/routes/speech.js';
import { silentMp3 } from '../src/speech/provider.js';
import { resetSpeechHealth } from '../src/speech/status.js';
import { readTranscribeConfig } from '../src/transcription/config.js';
import { storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const STUDIO = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';
const KEY = 'xi-test-NOT-A-REAL-KEY-8c2d4e6f0a1b';
const VOICE = 'RouteVoice000000Zz99';
const TEXT = 'Silk is hand washed in cold water.';
const BASE = '/v1/admin/cms/assistant';

const ENV = ['SPEECH_PROVIDER', 'SPEECH_API_BASE', 'SPEECH_API_KEY', 'OPENAI_API_KEY', 'TRANSCRIBE_PROVIDER', 'TRANSCRIBE_BASE_URL', 'TRANSCRIBE_API_KEY',
  'TRANSCRIBE_MODEL', 'ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID', 'ELEVENLABS_MODEL', 'ELEVENLABS_API_BASE'] as const;
const savedEnv = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const useEnv = (over: Partial<Record<(typeof ENV)[number], string>>): void => {
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, over);
};

let app: FastifyInstance;
let owner: postgres.Sql;
let standIn: Server | undefined;
let standInBase = '';

interface Seen { url: string; key: string | undefined; body: Buffer }
type Answer = { status: number; type: string; body: Uint8Array | string; headers?: Record<string, string> };
const voiceAnswers: Answer[] = [];
const scribeAnswers: Answer[] = [];
const seen: Seen[] = [];

const ids = { boss: '', member: '', noter: '' };
type Who = keyof typeof ids;
const orgOf: Record<Who, string> = { boss: HOME, member: STUDIO, noter: HOME };
const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': orgOf[who] },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const elevenEnv = (): Partial<Record<(typeof ENV)[number], string>> => ({
  SPEECH_PROVIDER: 'elevenlabs', TRANSCRIBE_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: VOICE, ELEVENLABS_API_BASE: standInBase,
});
const mp3 = silentMp3(9);
const audio = (): Answer => ({ status: 200, type: 'audio/mpeg', body: mp3 });
const refusal = (status: number, code: string, message: string, headers?: Record<string, string>): Answer => ({
  status, type: 'application/json', body: JSON.stringify({ detail: { code, message } }), ...(headers === undefined ? {} : { headers }),
});
/** The studio's speech rows: all, those with no tokens, those priced UNKNOWN, and those at `usd` (to the column's 8 places). */
const speechRows = async (org: string, usd = -1): Promise<{ n: number; untokened: number; unpriced: number; at: number }> => {
  const [row] = await owner<{ n: number; untokened: number; unpriced: number; at: number }[]>`
    select count(*)::int as n,
           count(*) filter (where tokens_in is null and tokens_out is null)::int as untokened,
           count(*) filter (where cost_usd is null)::int as unpriced,
           count(*) filter (where cost_usd = round(${usd}::numeric, 8))::int as at
    from usage_events where org_id = ${org} and kind = 'speech'`;
  return { n: row?.n ?? -1, untokened: row?.untokened ?? -1, unpriced: row?.unpriced ?? -1, at: row?.at ?? -1 };
};
const setSwitch = async (on: boolean): Promise<void> => {
  await owner`update platform_settings set value = to_jsonb(${on}::boolean) where key = 'feature.aiVoice'`;
};

/** A WAV of silence, `seconds` long at 8,000 one-byte samples a second: what a voice note might be. */
function wav(seconds: number): Buffer {
  const data = Buffer.alloc(Math.round(seconds * 8000), 0x80);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8, 'latin1');
  head.write('fmt ', 12, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Eleven Studio')`;
  ids.boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
    values ('boss@eleven.test', 'Person boss', true, now(), 'designer') returning id`)[0]?.id ?? '';
  for (const who of ['member', 'noter'] as const) {
    ids[who] = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at, persona)
      values (${`${who}@eleven.test`}, ${`Person ${who}`}, now(), 'designer') returning id`)[0]?.id ?? '';
  }
  await owner`insert into memberships (org_id, user_id, role) values
    (${HOME}, ${ids.boss}::uuid, 'owner'), (${STUDIO}, ${ids.member}::uuid, 'designer'), (${HOME}, ${ids.noter}::uuid, 'designer')`;

  standIn = createServer((req: IncomingMessage, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = req.url ?? '';
      const key = req.headers['xi-api-key'];
      seen.push({ url, key: typeof key === 'string' ? key : undefined, body: Buffer.concat(chunks) });
      const queue = url.startsWith('/v1/speech-to-text') ? scribeAnswers : voiceAnswers;
      const a = queue.shift() ?? refusal(500, 'internal_error', 'no answer queued');
      res.writeHead(a.status, { 'content-type': a.type, ...a.headers });
      res.end(a.body);
    });
  });
  const listening = standIn;
  await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
  standInBase = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;

  useEnv(elevenEnv());
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example',
    // Video transcription read once, as the server reads it at start: ElevenLabs, set up.
    transcription: readTranscribeConfig({ NODE_ENV: 'test', TRANSCRIBE_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: KEY, ELEVENLABS_API_BASE: standInBase }),
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  for (const k of ENV) {
    const v = savedEnv[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await app?.close();
  await new Promise<void>((resolve) => { if (standIn === undefined) resolve(); else standIn.close(() => resolve()); });
  await owner?.end({ timeout: 5 });
});

beforeEach(() => {
  voiceAnswers.length = 0;
  scribeAnswers.length = 0;
  seen.length = 0;
  resetSpeechHealth();
  useEnv(elevenEnv());
});

describe('the natural voice through ElevenLabs', () => {
  beforeAll(async () => { await setSwitch(true); });
  afterAll(async () => { await setSwitch(false); });

  it('GET /v1/speech/voice names ElevenLabs, so the pages say whose voice it is', async () => {
    const r = await call('member', 'GET', '/v1/speech/voice');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ on: true, provider: 'elevenlabs', service: 'ElevenLabs', pieceChars: 1000 });
    expect(r.body).not.toContain(KEY.slice(-4));
  });

  it('reads the text in the chosen voice: the audio as it came, unchecked, and one row of spend priced by characters', async () => {
    const usd = (TEXT.length / 1000) * 0.08;
    const before = await speechRows(STUDIO, usd);
    voiceAnswers.push(audio());
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-type']).toBe('audio/mpeg');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-speech-model']).toBe('eleven_multilingual_v2');
    expect(r.rawPayload.equals(Buffer.from(mp3))).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`);
    expect(seen[0]?.key).toBe(KEY);
    expect(JSON.parse(seen[0]?.body.toString('utf8') ?? '{}')).toEqual({ text: TEXT, model_id: 'eleven_multilingual_v2' });
    // One more row, with no tokens, at exactly the characters' list price.
    expect(await speechRows(STUDIO, usd)).toEqual({ n: before.n + 1, untokened: before.untokened + 1, unpriced: before.unpriced, at: before.at + 1 });
  });

  it('a text a model might have answered instead of reading is still played: an engine reads as written', async () => {
    voiceAnswers.push(audio());
    const r = await call('member', 'POST', '/v1/speech', { text: 'What is the best fabric for a summer kurta?' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.body).not.toMatch(/speech_unfaithful/);
  });

  it('a model with no price on file is spent as UNKNOWN, never as free', async () => {
    const before = await speechRows(STUDIO);
    useEnv({ ...elevenEnv(), ELEVENLABS_MODEL: 'eleven_some_future_model' });
    voiceAnswers.push(audio());
    expect((await call('member', 'POST', '/v1/speech', { text: TEXT })).statusCode).toBe(200);
    const after = await speechRows(STUDIO);
    expect(after.n).toBe(before.n + 1);
    expect(after.unpriced).toBe(before.unpriced + 1);
  });

  it('with no voice chosen it is "not set up", nothing is sent and nothing spent', async () => {
    const before = await speechRows(STUDIO);
    useEnv({ ...elevenEnv(), ELEVENLABS_VOICE_ID: '' });
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    expect(seen).toHaveLength(0);
    expect(await speechRows(STUDIO)).toEqual(before);
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as { why: string; inUse: string };
    expect(s.inUse).toBe('browser');
    expect(s.why).toMatch(/^The natural voice is not set up on the server: SPEECH_PROVIDER is elevenlabs, so ELEVENLABS_VOICE_ID must be set/);
  });

  it('a refused key is "not set up"; the studio never hears the key or the service\'s words; the admin is told which variable', async () => {
    const before = await speechRows(STUDIO);
    voiceAnswers.push(refusal(401, 'invalid_api_key', `Invalid API key ${KEY}`));
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    expect(r.body).not.toContain(KEY.slice(-4));
    expect(r.body).not.toMatch(/Invalid API key/);
    expect(await speechRows(STUDIO)).toEqual(before);
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as { why: string; label: string; lastProblem: { problem: string } | null };
    expect(s).toMatchObject({ label: 'Browser voice, for now', lastProblem: { problem: 'key' } });
    expect(s.why).toMatch(/^ElevenLabs refused the key: check ELEVENLABS_API_KEY on the server\./);
    expect(s.why).not.toContain(KEY);
  });

  it('no credit left (402) is "not set up" for the studio, and named for the admin', async () => {
    voiceAnswers.push(refusal(402, 'insufficient_credits', 'Not enough credits.'));
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as { why: string };
    expect(s.why).toBe('ElevenLabs has no credit left on the platform\'s account (HTTP 402, insufficient_credits): add credit in ElevenLabs\'s billing settings. Until then answers are read in the browser\'s own voice.');
  });

  it('its rate limit answers 429 with the wait it gave, so the page says the natural voice has reached its limit', async () => {
    voiceAnswers.push(refusal(429, 'rate_limit_exceeded', 'Too many requests.', { 'retry-after': '9' }));
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(429);
    expect(r.headers['retry-after']).toBe('9');
    expect(r.json()).toEqual({ error: 'speech_limited', message: SPEECH_LIMITED, retryAfterSeconds: 9 });
  });

  it('any other failure answers 502 in plain words and records no spend', async () => {
    const before = await speechRows(STUDIO);
    voiceAnswers.push(refusal(500, 'internal_error', 'Something broke.'));
    const r = await call('member', 'POST', '/v1/speech', { text: TEXT });
    expect(r.statusCode, r.body).toBe(502);
    expect(r.json()).toEqual({ error: 'speech_failed', message: SPEECH_FAILED });
    expect(await speechRows(STUDIO)).toEqual(before);
  });

  it('the admin\'s label names ElevenLabs, the model and the voice\'s last four; Test voice plays it', async () => {
    voiceAnswers.push(audio());
    const t = await call('boss', 'POST', '/v1/admin/cms/voice/test', {});
    expect(t.statusCode, t.body).toBe(200);
    const body = t.json() as { ok: boolean; audio: string; contentType: string; label: string };
    expect(body).toMatchObject({ ok: true, contentType: 'audio/mpeg', label: 'ElevenLabs natural voice (eleven_multilingual_v2, voice …Zz99)' });
    expect(Buffer.from(body.audio, 'base64').equals(Buffer.from(mp3))).toBe(true);
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as Record<string, unknown>;
    expect(s).toMatchObject({
      switchOn: true, provider: 'elevenlabs', service: 'ElevenLabs', model: 'eleven_multilingual_v2', voice: '…Zz99', inUse: 'server',
      label: 'ElevenLabs natural voice (eleven_multilingual_v2, voice …Zz99)', lastProblem: null,
    });
    expect(JSON.stringify(s)).not.toContain(KEY.slice(-4));
  });
});

describe('a voice note heard by ElevenLabs', () => {
  it('lands in the chat as its words, timed by what Scribe heard, and an answer cites it as a voice note', async () => {
    // As the voice-note suite does: the admin's assistant page read once, one library note (the corner answers only
    // while its library has something in it), then the month's cap set above nothing.
    const state = await call('boss', 'GET', BASE);
    expect(state.statusCode).toBe(200);
    const projects = (state.json() as { projects: { id: string }[] }).projects;
    expect(projects, 'a fresh assistant has exactly one library project').toHaveLength(1);
    const library = projects.find(() => true)?.id ?? '';
    const note = await call('boss', 'POST', `${BASE}/items`, { projectId: library, title: 'Workroom hours', text: 'The plimbet workroom opens at ten.', places: ['all'] });
    expect(note.statusCode, note.body).toBe(201);
    const outputs = await call('boss', 'PUT', `${BASE}/outputs`, {
      aiAnswers: false, longAs: 'ask', longPages: 20, capUsd: 10,
      letterhead: { company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true, footer: '', signOff: '', confidential: '' },
    });
    expect(outputs.statusCode, outputs.body).toBe(200);
    const words = 'marigold brocade needs four metres for the wedding scene';
    scribeAnswers.push({ status: 200, type: 'application/json', body: JSON.stringify({ language_code: 'eng', text: words, words: [], audio_duration_secs: 2 }) });
    const bytes = wav(2);
    const who = { authorization: `Bearer ${app.jwt.sign({ sub: ids.noter })}` };
    const started = await app.inject({
      method: 'POST', url: '/v1/chats/home/files', headers: who,
      payload: { chatId: null, path: '/voice', name: 'fitting-note.wav', type: 'audio/wav', size: bytes.length, seconds: 2 },
    });
    expect(started.statusCode, started.body).toBe(201);
    const s = started.json() as AssistantChatFileStarted;
    expect((await fetch(s.upload.url, { method: 'PUT', body: bytes })).status).toBe(200);
    const done = await app.inject({ method: 'POST', url: `/v1/chats/home/files/${s.file.id}/uploaded`, headers: who });
    expect(done.statusCode, done.body).toBe(200);
    let file = done.json() as AssistantChatFile;
    for (let i = 0; i < 100 && (file.status === 'reading' || file.status === 'waiting'); i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      file = (await app.inject({ method: 'GET', url: `/v1/chats/home/files/${s.file.id}`, headers: who })).json() as AssistantChatFile;
    }
    expect(file.status, file.reason ?? '').toBe('ready');
    expect(file.seconds).toBe(2);
    // Scribe was asked, the documented way, with ElevenLabs' key.
    const asked = seen.filter((x) => x.url === '/v1/speech-to-text');
    expect(asked).toHaveLength(1);
    expect(asked[0]?.key).toBe(KEY);
    expect(asked[0]?.body.toString('latin1')).toMatch(/name="model_id"\r\n\r\nscribe_v3\r\n/);
    const text = await app.inject({ method: 'GET', url: `/v1/chats/home/files/${s.file.id}/text`, headers: who });
    expect(text.statusCode).toBe(200);
    expect(text.body.trim()).toBe(words);
    const reply = await app.inject({
      method: 'POST', url: '/v1/assistant/chat', headers: who, payload: { question: 'How much marigold brocade for the wedding?', chatId: s.chat.id, path: '/voice' },
    });
    expect(reply.statusCode, reply.body).toBe(200);
    const r = reply.json() as AssistantReply;
    expect(r.kind).toBe('answer');
    expect(r.sources.find((x) => x.title === 'Voice note, 0:02 · fitting-note.wav'), JSON.stringify(r.sources)).toBeDefined();
  });

  it('a refusal from Scribe leaves the note failed in one plain line, never "reading" for ever', async () => {
    scribeAnswers.push(refusal(401, 'invalid_api_key', 'Invalid API key'));
    const bytes = wav(1);
    const who = { authorization: `Bearer ${app.jwt.sign({ sub: ids.noter })}` };
    const started = await app.inject({
      method: 'POST', url: '/v1/chats/home/files', headers: who, payload: { chatId: null, path: '/voice', name: 'refused.wav', type: 'audio/wav', size: bytes.length },
    });
    expect(started.statusCode, started.body).toBe(201);
    const s = started.json() as AssistantChatFileStarted;
    expect((await fetch(s.upload.url, { method: 'PUT', body: bytes })).status).toBe(200);
    let file = (await app.inject({ method: 'POST', url: `/v1/chats/home/files/${s.file.id}/uploaded`, headers: who })).json() as AssistantChatFile;
    for (let i = 0; i < 100 && (file.status === 'reading' || file.status === 'waiting'); i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      file = (await app.inject({ method: 'GET', url: `/v1/chats/home/files/${s.file.id}`, headers: who })).json() as AssistantChatFile;
    }
    expect(file.status).toBe('failed');
    expect(file.reason).toBe('This voice note could not be turned into words just now. You can type the question instead.');
  });
});

describe('a video, under ElevenLabs', () => {
  it('is refused in plain words, with nothing queued, rather than written into a row the database would refuse', async () => {
    const sha = createHash('sha256').update(`video-${randomUUID()}`).digest('hex');
    const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${STUDIO}, 'video', ${storageKeyFor(STUDIO, 'org', sha)}, ${sha}, 1000, 'video/mp4', 'fitting.mp4', ${ids.member}) returning id`;
    const [v] = await owner<{ id: string }[]>`insert into transcript_videos (org_id, client_id, title, file_id, created_by)
      values (${STUDIO}, ${`v-${randomUUID()}`}, 'Fitting', ${f?.id ?? ''}, ${ids.member}) returning id`;
    await owner`insert into transcripts (org_id, client_id, video_id, title, created_by) values (${STUDIO}, 't-eleven', ${v?.id ?? ''}, 'Fitting', ${ids.member})`;
    const r = await call('member', 'POST', '/v1/transcripts/t-eleven/transcribe');
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: 'transcription_unavailable', message: 'Automatic transcription is not switched on for this studio yet.', detail: ELEVENLABS_VIDEO_NOT_YET });
    const [jobs] = await owner<{ n: number }[]>`select count(*)::int as n from transcription_jobs where org_id = ${STUDIO}`;
    expect(jobs?.n).toBe(0);
    expect(seen).toHaveLength(0);
  });

  it('and the reason it is refused is real: the job table refuses the provider by its CHECK', async () => {
    const [t] = await owner<{ id: string }[]>`select id from transcripts where client_id = 't-eleven'`;
    const failure = await owner`insert into transcription_jobs (org_id, transcript_id, provider, model, created_by)
      values (${STUDIO}, ${t?.id ?? ''}, 'elevenlabs', 'scribe_v3', ${ids.member})`.then(() => null, (e: unknown) => e as { constraint_name?: string });
    expect(failure?.constraint_name).toBe('transcription_jobs_provider_valid');
  });
});
