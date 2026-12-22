/**
 * THE VOICE-FIRST CORNER'S SERVER SIDE (22 December 2026), against a fresh database:
 *
 *   GET  /v1/speech/voice                 which voice a member's pages say reads aloud, and the piece length
 *   POST /v1/speech/hear                  a short clip turned into words, for a browser that cannot listen itself
 *   POST /v1/speech, at Groq               the terms refusal and the rate limit, answered so the page falls back
 *   GET  /v1/admin/cms/voice (+ /test)    the voice in use and why, and Test voice
 *   GET  /v1/human-assistant              her settings, for anyone (0243)
 *   GET/PUT /v1/admin/cms/assistant/human her tab, saved and checked
 *
 * No service is called: the fake transcriber (TRANSCRIBE_PROVIDER=fake reads a `FAKE-SPEECH:` clip), and a local
 * stand-in on port 0 for Groq's `/audio/speech`.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { FEATURE_OFF } from '../src/admin/features.js';
import { GUEST_REFUSED } from '../src/auth/guests.js';
import { HEAR_BAD_CLIP, HEAR_PER_MINUTE, SPEECH_LIMITED, SPEECH_NOT_SET_UP } from '../src/routes/speech.js';
import { VOICE_TEST_LINE } from '../src/routes/voice-admin.js';
import { resetSpeechHealth } from '../src/speech/status.js';
import { isWav, silentWav } from '../src/speech/wav.js';
import { CLIP_MAX_BYTES, FAKE_SPEECH_MARK } from '../src/transcription/clip.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const STUDIO = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const BUSY = 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3';
const KEY = 'gsk_test-NOT-A-REAL-KEY-2b8f6a1c';
const MODEL = 'canopylabs/orpheus-v1-english';

const ENV = ['SPEECH_PROVIDER', 'SPEECH_API_BASE', 'SPEECH_API_KEY', 'OPENAI_API_KEY', 'SPEECH_BASE_URL', 'SPEECH_MODEL', 'SPEECH_VOICE',
  'SPEECH_FORMAT', 'SPEECH_MAX_INPUT_CHARS', 'SPEECH_PRICE_PER_MILLION_CHARS_USD', 'TRANSCRIBE_PROVIDER', 'TRANSCRIBE_BASE_URL',
  'TRANSCRIBE_API_KEY', 'TRANSCRIBE_MODEL'] as const;
const savedEnv = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const useEnv = (over: Partial<Record<(typeof ENV)[number], string>>): void => {
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, over);
};

let app: FastifyInstance;
let owner: postgres.Sql;
let standIn: Server | undefined;
let groqBase = '';
const standInAnswers: { status: number; body: Uint8Array | string; type: string; headers?: Record<string, string> }[] = [];
const ids = { boss: '', analyst: '', member: '', guest: '', busy: '' };
type Who = keyof typeof ids;
const orgOf: Record<Who, string> = { boss: HOME, analyst: HOME, member: STUDIO, guest: STUDIO, busy: BUSY };

const call = (who: Who | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: who === null ? {} : { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': orgOf[who] },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const clip = (words: string, pad = 0): string => Buffer.concat([Buffer.from(`${FAKE_SPEECH_MARK} ${words}`), Buffer.alloc(pad)]).toString('base64');
const speechRows = async (org: string): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${org} and kind = 'speech'`;
  return row?.n ?? -1;
};
const setSwitch = async (key: string, on: boolean): Promise<void> => {
  await owner`update platform_settings set value = to_jsonb(${on}::boolean) where key = ${`feature.${key}`}`;
};
const groqEnv = { SPEECH_BASE_URL: '', SPEECH_MODEL: MODEL, SPEECH_VOICE: 'hannah', SPEECH_API_KEY: KEY, TRANSCRIBE_PROVIDER: 'fake' };

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Voice Studio'), (${BUSY}, ${BUSY}, 'Busy Studio')`;
  for (const who of Object.keys(ids) as Who[]) {
    const admin = who === 'boss' || who === 'analyst';
    ids[who] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at)
      values (${`${who}@voice.test`}, ${`Person ${who}`}, ${admin}, now()) returning id`)[0]?.id ?? '';
  }
  await owner`update users set admin_role = 'analyst' where id = ${ids.analyst}`;
  await owner`insert into memberships (org_id, user_id, role) values
    (${HOME}, ${ids.boss}::uuid, 'owner'), (${HOME}, ${ids.analyst}::uuid, 'designer'),
    (${STUDIO}, ${ids.member}::uuid, 'designer'), (${STUDIO}, ${ids.guest}::uuid, 'guest'), (${BUSY}, ${ids.busy}::uuid, 'owner')`;
  standIn = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const a = standInAnswers.shift() ?? { status: 500, type: 'application/json', body: JSON.stringify({ error: { message: 'no answer queued' } }) };
      res.writeHead(a.status, { 'content-type': a.type, ...a.headers });
      res.end(a.body);
    });
  });
  const listening = standIn;
  await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
  groqBase = `http://127.0.0.1:${(listening.address() as AddressInfo).port}/openai/v1`;
  groqEnv.SPEECH_BASE_URL = groqBase;
  useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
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
beforeEach(() => { standInAnswers.length = 0; resetSpeechHealth(); });

describe('GET /v1/speech/voice', () => {
  it('says which voice a member\'s pages name, and the piece to send: Groq\'s 200 characters, OpenAI\'s 1,000', async () => {
    useEnv(groqEnv);
    const groq = await call('member', 'GET', '/v1/speech/voice');
    expect(groq.statusCode, groq.body).toBe(200);
    expect(groq.json()).toEqual({ on: false, provider: 'compat', service: `127.0.0.1:${new URL(groqBase).port}`, pieceChars: 200 });
    useEnv({ OPENAI_API_KEY: 'sk-test-NOT-REAL' });
    await setSwitch('aiVoice', true);
    try {
      expect((await call('member', 'GET', '/v1/speech/voice')).json()).toEqual({ on: true, provider: 'openai', service: 'OpenAI', pieceChars: 1000 });
    } finally {
      await setSwitch('aiVoice', false);
    }
  });

  it('signed-in members only: no session is 401, a guest is refused', async () => {
    expect((await call(null, 'GET', '/v1/speech/voice')).statusCode).toBe(401);
    const guest = await call('guest', 'GET', '/v1/speech/voice');
    expect([guest.statusCode, guest.json()]).toEqual([403, { error: GUEST_REFUSED }]);
  });
});

describe('POST /v1/speech/hear — a clip, turned into words', () => {
  beforeAll(() => { useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' }); });

  it('hears what was said, keeps nothing, and records the listening as voice spend', async () => {
    const before = await speechRows(STUDIO);
    const r = await call('member', 'POST', '/v1/speech/hear', { audio: clip('open video analysis'), type: 'audio/webm;codecs=opus', lang: 'en' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ text: 'open video analysis' });
    expect(await speechRows(STUDIO)).toBe(before + 1);
  });

  it('refuses what is not a short recording, by one sentence: too big, not audio, not base64, empty; an unknown field by name', async () => {
    const big = Buffer.alloc(CLIP_MAX_BYTES + 1, 1).toString('base64');
    for (const [name, body] of [
      ['too big', { audio: big, type: 'audio/webm' }],
      ['a picture', { audio: clip('hello'), type: 'image/png' }],
      ['not base64', { audio: 'not base64 at all!', type: 'audio/webm' }],
      ['empty', { audio: '', type: 'audio/webm' }],
      ['no type', { audio: clip('hello') }],
    ] as const) {
      const r = await call('member', 'POST', '/v1/speech/hear', body);
      expect([r.statusCode, r.json()], name).toEqual([400, { error: 'hear_clip', message: HEAR_BAD_CLIP }]);
    }
    const extra = await call('member', 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/webm', keep: true });
    expect([extra.statusCode, extra.json()]).toEqual([400, { error: 'unknown field(s): keep' }]);
  });

  it('signed-in members only, behind the transcription switch', async () => {
    expect((await call(null, 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/webm' })).statusCode).toBe(401);
    const guest = await call('guest', 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/webm' });
    expect([guest.statusCode, guest.json()]).toEqual([403, { error: GUEST_REFUSED }]);
    await setSwitch('transcription', false);
    try {
      const off = await call('member', 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/webm' });
      expect([off.statusCode, off.json()]).toEqual([503, { error: FEATURE_OFF, feature: 'transcription' }]);
    } finally {
      await setSwitch('transcription', true);
    }
  });

  it('a studio that sends more than the minute\'s clips is told when to try again', async () => {
    let last = 0;
    for (let i = 0; i < HEAR_PER_MINUTE; i += 1) last = (await call('busy', 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/ogg' })).statusCode;
    expect(last).toBe(200);
    const r = await call('busy', 'POST', '/v1/speech/hear', { audio: clip('hello'), type: 'audio/ogg' });
    expect(r.statusCode).toBe(429);
    expect(r.json()).toMatchObject({ error: 'hear_rate_limited' });
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('POST /v1/speech at Groq: never a silent failure', () => {
  beforeAll(async () => { await setSwitch('aiVoice', true); });
  afterAll(async () => { await setSwitch('aiVoice', false); useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' }); });

  it('the terms not accepted: 503 "not set up" for the page, which reads in the browser\'s voice; the plain reason for the admin', async () => {
    useEnv(groqEnv);
    standInAnswers.push({
      status: 400, type: 'application/json',
      body: JSON.stringify({ error: { message: `The model \`${MODEL}\` requires terms acceptance.`, type: 'invalid_request_error', code: 'model_terms_required' } }),
    });
    const r = await call('member', 'POST', '/v1/speech', { text: 'Silk is hand washed in cold water.' });
    expect([r.statusCode, r.json()]).toEqual([503, { error: 'speech_unavailable', message: SPEECH_NOT_SET_UP }]);
    const status = await call('boss', 'GET', '/v1/admin/cms/voice');
    expect(status.statusCode, status.body).toBe(200);
    const s = status.json() as { inUse: string; label: string; why: string; lastProblem: { code: string; status: number } };
    expect(s).toMatchObject({ switchOn: true, provider: 'compat', inUse: 'browser', label: 'Browser voice, for now', lastProblem: { status: 400, code: 'model_terms_required', problem: 'terms' } });
    expect(s.why).toMatch(/needs its terms accepted in the .* console: the account's owner opens the model canopylabs\/orpheus-v1-english there and accepts its terms\./);
    expect(status.body).not.toContain(KEY);
  });

  it('Groq\'s rate limit: 429 with when to try again, so the page says the voice reached its limit and the browser reads', async () => {
    useEnv(groqEnv);
    standInAnswers.push({ status: 429, type: 'application/json', headers: { 'retry-after': '12' }, body: JSON.stringify({ error: { message: 'Rate limit reached', code: 'rate_limit_exceeded' } }) });
    const r = await call('member', 'POST', '/v1/speech', { text: 'Silk is hand washed in cold water.' });
    expect(r.statusCode, r.body).toBe(429);
    expect(r.json()).toEqual({ error: 'speech_limited', message: SPEECH_LIMITED, retryAfterSeconds: 12 });
    expect(r.headers['retry-after']).toBe('12');
  });

  it('when Groq reads, the page gets one WAV, and its spend is a row — free on the free plan, recorded all the same', async () => {
    useEnv({ ...groqEnv, SPEECH_PRICE_PER_MILLION_CHARS_USD: '0' });
    standInAnswers.push({ status: 200, type: 'audio/wav', body: silentWav(200) });
    const said = 'Silk is hand washed in cold water.';
    // Counted by what the row says, not by which row is newest: free (0, never NULL) and its characters.
    const free = async (): Promise<number> => {
      const [row] = await owner<{ n: number }[]>`
        select count(*)::int as n from usage_events where org_id = ${STUDIO} and kind = 'speech' and cost_usd = 0 and tokens_in = ${said.length}`;
      return row?.n ?? -1;
    };
    const before = await free();
    const r = await call('member', 'POST', '/v1/speech', { text: said });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-type']).toBe('audio/wav');
    expect(isWav(new Uint8Array(r.rawPayload))).toBe(true);
    expect(await free()).toBe(before + 1);
  });
});

describe('the admin: the voice in use, and Test voice', () => {
  afterAll(() => { useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' }); });

  it('says the switch is off and which voice is set up, and Test voice reads the test line in it', async () => {
    useEnv(groqEnv);
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as Record<string, unknown>;
    expect(s).toMatchObject({ switchOn: false, provider: 'compat', model: MODEL, voice: 'hannah', inUse: 'browser', label: 'Browser voice' });
    expect(String(s['why'])).toMatch(/^The natural-voice switch is off/);
    standInAnswers.push({ status: 200, type: 'audio/wav', body: silentWav(300) });
    const t = await call('boss', 'POST', '/v1/admin/cms/voice/test', {});
    expect(t.statusCode, t.body).toBe(200);
    const body = t.json() as { ok: boolean; audio: string; contentType: string; label: string };
    expect(body).toMatchObject({ ok: true, contentType: 'audio/wav' });
    expect(isWav(new Uint8Array(Buffer.from(body.audio, 'base64')))).toBe(true);
    expect(VOICE_TEST_LINE.length).toBeLessThanOrEqual(300);
  });

  it('Test voice says the plain reason when it cannot: the terms, or no key at all', async () => {
    useEnv(groqEnv);
    standInAnswers.push({ status: 400, type: 'application/json', body: JSON.stringify({ error: { message: 'requires terms acceptance', code: 'model_terms_required' } }) });
    const t = (await call('boss', 'POST', '/v1/admin/cms/voice/test', { text: 'Hello there.' })).json() as { ok: boolean; message: string };
    expect(t.ok).toBe(false);
    expect(t.message).toMatch(/needs its terms accepted/);
    useEnv({ ...groqEnv, SPEECH_API_KEY: '' });
    const none = (await call('boss', 'POST', '/v1/admin/cms/voice/test', {})).json() as { ok: boolean; message: string };
    expect(none.ok).toBe(false);
    expect(none.message).toMatch(/^The natural voice is not set up on the server: SPEECH_BASE_URL points at 127\.0\.0\.1:\d+, so SPEECH_API_KEY must be set too \(the OpenAI key is never sent to another service\)\.$/);
  });

  it('needs the CMS\'s Settings permission: a member and an analyst are refused, and nothing is sent', async () => {
    useEnv(groqEnv);
    for (const who of ['member', 'analyst'] as const) {
      for (const [method, url] of [['GET', '/v1/admin/cms/voice'], ['POST', '/v1/admin/cms/voice/test']] as const) {
        const r = await call(who, method, url, method === 'POST' ? {} : undefined);
        expect(r.statusCode, `${who} ${method} ${url}: ${r.body}`).toBeGreaterThanOrEqual(403);
        expect(r.statusCode).toBeLessThan(500);
      }
    }
    expect(standInAnswers.length).toBe(0);
  });
});

describe('the human assistant\'s settings (0243)', () => {
  const DEFAULTS = {
    name: 'Meera',
    greeting: 'Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.',
    quietLine: 'Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.',
    lang: 'en-IN', voice: '', rate: 0.9, pitch: 1, pauseMs: 600, patienceSeconds: 12, mayOpen: true, mayReport: true, mayTeam: true, showText: true,
  };

  it('a fresh platform reads his tab 08, for anyone, with no session', async () => {
    const r = await call(null, 'GET', '/v1/human-assistant');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual(DEFAULTS);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('the admin saves every field, the corner reads the new ones, and the save is in the audit log', async () => {
    const next = { ...DEFAULTS, name: '  Asha ', lang: 'en-GB', voice: 'Samantha', rate: 1.05, pitch: 0.95, pauseMs: 400, patienceSeconds: 20, mayReport: false };
    const saved = await call('boss', 'PUT', '/v1/admin/cms/assistant/human', next);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ ...next, name: 'Asha' });
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual({ ...next, name: 'Asha' });
    const [audit] = await owner<{ n: number }[]>`select count(*)::int as n from admin_audit where action = 'assistant.human_save' and target_id = 'human'`;
    expect(audit?.n).toBe(1);
    const back = await call('boss', 'PUT', '/v1/admin/cms/assistant/human', DEFAULTS);
    expect(back.statusCode, back.body).toBe(200);
    expect((await call('boss', 'GET', '/v1/admin/cms/assistant/human')).json()).toMatchObject(DEFAULTS);
  });

  it('a field out of range, missing or unknown is refused with a sentence, and nothing changes', async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [{ ...DEFAULTS, name: '  ' }, /^Give her a name/],
      [{ ...DEFAULTS, rate: 1.3 }, /^Speed is from 0\.6/],
      [{ ...DEFAULTS, rate: '0.9' }, /^Send rate as a number/],
      [{ ...DEFAULTS, pitch: 0.7 }, /^Pitch is from 0\.8/],
      [{ ...DEFAULTS, pauseMs: 12.5 }, /^The pause between sentences/],
      [{ ...DEFAULTS, patienceSeconds: 2 }, /^The seconds she waits/],
      [{ ...DEFAULTS, lang: 'hi-IN' }, /^She speaks English/],
      [{ ...DEFAULTS, mayOpen: 'yes' }, /^Each of what she may do/],
      [{ ...DEFAULTS, colour: 'red' }, /^There is no field called colour/],
      [Object.fromEntries(Object.entries(DEFAULTS).filter(([k]) => k !== 'greeting')), /greeting is missing/],
    ];
    for (const [body, said] of cases) {
      const r = await call('boss', 'PUT', '/v1/admin/cms/assistant/human', body);
      expect(r.statusCode, r.body).toBe(400);
      expect((r.json() as { error: string }).error).toMatch(said);
    }
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual(DEFAULTS);
  });

  it('her tab needs the CMS\'s Content permission: a member and an analyst are refused', async () => {
    for (const who of ['member', 'analyst'] as const) {
      const r = await call(who, 'GET', '/v1/admin/cms/assistant/human');
      expect(r.statusCode, `${who}: ${r.body}`).toBeGreaterThanOrEqual(403);
      expect(r.statusCode).toBeLessThan(500);
      const w = await call(who, 'PUT', '/v1/admin/cms/assistant/human', DEFAULTS);
      expect(w.statusCode, `${who}: ${w.body}`).toBeGreaterThanOrEqual(403);
      expect(w.statusCode).toBeLessThan(500);
    }
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual(DEFAULTS);
  });
});
