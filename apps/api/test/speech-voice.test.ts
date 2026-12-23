/**
 * THE VOICE-FIRST CORNER'S SERVER SIDE (22 December 2026), against a fresh database:
 *
 *   GET  /v1/speech/voice                 which voice a member's pages say reads aloud, and the piece length
 *   POST /v1/speech/hear                  a short clip turned into words, for a browser that cannot listen itself
 *   POST /v1/speech, at OpenAI             no credit left and the rate limit, answered so the page falls back
 *   GET  /v1/admin/cms/voice (+ /test)    the voice in use and why, and Test voice
 *   GET  /v1/human-assistant              her settings, for anyone (0243)
 *   GET/PUT /v1/admin/cms/assistant/human her tab, saved and checked
 *
 * No service is called: the fake transcriber (TRANSCRIBE_PROVIDER=fake reads a `FAKE-SPEECH:` clip), and a local
 * stand-in on port 0 for OpenAI, named by SPEECH_API_BASE.
 */
import { randomUUID } from 'node:crypto';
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
import { SPEECH_MODEL, SPEECH_VOICE, silentMp3 } from '../src/speech/provider.js';
import { resetSpeechHealth } from '../src/speech/status.js';
import { CLIP_MAX_BYTES, FAKE_SPEECH_MARK } from '../src/transcription/clip.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const STUDIO = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const BUSY = 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3';
const KEY = 'sk-test-NOT-A-REAL-KEY-2b8f6a1c';
const SAID = 'Silk is hand washed in cold water.';

const ENV = ['SPEECH_PROVIDER', 'SPEECH_API_BASE', 'SPEECH_API_KEY', 'OPENAI_API_KEY', 'TRANSCRIBE_PROVIDER', 'TRANSCRIBE_BASE_URL',
  'TRANSCRIBE_API_KEY', 'TRANSCRIBE_MODEL'] as const;
const savedEnv = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
const useEnv = (over: Partial<Record<(typeof ENV)[number], string>>): void => {
  for (const k of ENV) delete process.env[k];
  Object.assign(process.env, over);
};

let app: FastifyInstance;
let owner: postgres.Sql;
let standIn: Server | undefined;
let standInBase = '';
/** Requests that reached the stand-in: what "nothing is sent" is counted by. */
let standInHits = 0;
const standInAnswers: { status: number; body: Uint8Array | string; type: string; headers?: Record<string, string> }[] = [];
const ids = { boss: '', analyst: '', member: '', guest: '', busy: '' };
type Who = keyof typeof ids;
const orgOf: Record<Who, string> = { boss: HOME, analyst: HOME, member: STUDIO, guest: STUDIO, busy: BUSY };

const call = (who: Who | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({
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
const openaiEnv = { SPEECH_PROVIDER: 'openai', SPEECH_API_BASE: '', SPEECH_API_KEY: KEY, TRANSCRIBE_PROVIDER: 'fake' };
/** OpenAI's answer when it reads: the audio, its transcript, and the tokens it is priced by. */
const readAloud = (transcript: string): { status: number; type: string; body: string } => ({
  status: 200, type: 'application/json',
  body: JSON.stringify({
    choices: [{ message: { audio: { data: Buffer.from(silentMp3(8)).toString('base64'), transcript } } }],
    usage: { prompt_tokens: 90, completion_tokens: 140, prompt_tokens_details: { audio_tokens: 0 }, completion_tokens_details: { text_tokens: 20, audio_tokens: 120 } },
  }),
});
/** OpenAI's answer when the account has no credit left, under either code it has been seen to use. */
const noCredit = (code: string): { status: number; type: string; body: string } => ({
  status: 429, type: 'application/json',
  body: JSON.stringify({ error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code } }),
});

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
    standInHits += 1;
    req.resume();
    req.on('end', () => {
      const a = standInAnswers.shift() ?? { status: 500, type: 'application/json', body: JSON.stringify({ error: { message: 'no answer queued' } }) };
      res.writeHead(a.status, { 'content-type': a.type, ...a.headers });
      res.end(a.body);
    });
  });
  const listening = standIn;
  await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
  standInBase = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  openaiEnv.SPEECH_API_BASE = standInBase;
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
  it('says which voice a member\'s pages name, whether the switch is on, and the longest piece to send', async () => {
    useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' });
    const fake = await call('member', 'GET', '/v1/speech/voice');
    expect(fake.statusCode, fake.body).toBe(200);
    expect(fake.json()).toEqual({ on: false, provider: 'fake', service: 'the fake voice', pieceChars: 1000 });
    useEnv({ OPENAI_API_KEY: 'sk-test-NOT-REAL' });
    await setSwitch('aiVoice', true);
    try {
      expect((await call('member', 'GET', '/v1/speech/voice')).json()).toEqual({ on: true, provider: 'openai', service: 'OpenAI', pieceChars: 1000 });
    } finally {
      await setSwitch('aiVoice', false);
      useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' });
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

describe('POST /v1/speech at OpenAI: never a silent failure', () => {
  beforeAll(async () => { await setSwitch('aiVoice', true); });
  afterAll(async () => { await setSwitch('aiVoice', false); useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' }); });

  for (const code of ['insufficient_quota', 'credit_balance_exhausted']) {
    it(`no credit left (${code}): 503 "not set up" for the page, which reads in the browser's voice; the plain reason for the admin`, async () => {
      useEnv(openaiEnv);
      standInAnswers.push(noCredit(code));
      const r = await call('member', 'POST', '/v1/speech', { text: SAID });
      expect([r.statusCode, r.json()]).toEqual([503, { error: 'speech_unavailable', message: SPEECH_NOT_SET_UP }]);
      const status = await call('boss', 'GET', '/v1/admin/cms/voice');
      expect(status.statusCode, status.body).toBe(200);
      const s = status.json() as { why: string };
      expect(s).toMatchObject({ switchOn: true, provider: 'openai', inUse: 'browser', label: 'Browser voice, for now', lastProblem: { status: 429, code, problem: 'credit' } });
      expect(s.why).toBe(`OpenAI has no credit left on the platform's account (HTTP 429, ${code}): add credit in OpenAI's billing settings. Until then answers are read in the browser's own voice.`);
      expect(status.body).not.toContain(KEY.slice(-4));
    });
  }

  it('OpenAI\'s rate limit: 429 with when to try again, so the page says the voice reached its limit and the browser reads', async () => {
    useEnv(openaiEnv);
    standInAnswers.push({ status: 429, type: 'application/json', headers: { 'retry-after': '12' }, body: JSON.stringify({ error: { message: 'Rate limit reached for requests', code: 'rate_limit_exceeded' } }) });
    const r = await call('member', 'POST', '/v1/speech', { text: SAID });
    expect(r.statusCode, r.body).toBe(429);
    expect(r.json()).toEqual({ error: 'speech_limited', message: SPEECH_LIMITED, retryAfterSeconds: 12 });
    expect(r.headers['retry-after']).toBe('12');
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as { why: string };
    expect(s).toMatchObject({ inUse: 'browser', label: 'Browser voice, for now', lastProblem: { status: 429, code: 'rate_limit_exceeded', problem: 'limit' } });
    expect(s.why).toMatch(/^OpenAI refused for its rate limit \(HTTP 429\); it said to try again in 12 seconds\./);
  });

  it('once OpenAI reads again, the admin reads that members hear it, by name', async () => {
    useEnv(openaiEnv);
    standInAnswers.push(noCredit('insufficient_quota'), readAloud(SAID));
    expect((await call('member', 'POST', '/v1/speech', { text: SAID })).statusCode).toBe(503);
    const r = await call('member', 'POST', '/v1/speech', { text: SAID });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-type']).toBe('audio/mpeg');
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as Record<string, unknown>;
    expect(s).toMatchObject({ inUse: 'server', label: `OpenAI natural voice (${SPEECH_MODEL}, voice ${SPEECH_VOICE})`, lastProblem: null });
  });
});

describe('the admin: the voice in use, and Test voice', () => {
  afterAll(() => { useEnv({ SPEECH_PROVIDER: 'fake', TRANSCRIBE_PROVIDER: 'fake' }); });

  it('says the switch is off and which voice is set up, and Test voice reads the test line in it', async () => {
    useEnv(openaiEnv);
    const s = (await call('boss', 'GET', '/v1/admin/cms/voice')).json() as Record<string, unknown>;
    expect(s).toMatchObject({ switchOn: false, provider: 'openai', service: 'OpenAI', model: SPEECH_MODEL, voice: SPEECH_VOICE, inUse: 'browser', label: 'Browser voice' });
    expect(String(s['why'])).toMatch(/^The natural-voice switch is off/);
    standInAnswers.push(readAloud(VOICE_TEST_LINE));
    const t = await call('boss', 'POST', '/v1/admin/cms/voice/test', {});
    expect(t.statusCode, t.body).toBe(200);
    const body = t.json() as { ok: boolean; audio: string; contentType: string; label: string };
    expect(body).toMatchObject({ ok: true, contentType: 'audio/mpeg' });
    expect(Buffer.from(body.audio, 'base64').equals(Buffer.from(silentMp3(8)))).toBe(true);
    expect(VOICE_TEST_LINE.length).toBeLessThanOrEqual(300);
  });

  it('Test voice says the plain reason when it cannot: no credit left, or no key at all', async () => {
    useEnv(openaiEnv);
    standInAnswers.push(noCredit('insufficient_quota'));
    const t = (await call('boss', 'POST', '/v1/admin/cms/voice/test', { text: 'Hello there.' })).json() as { ok: boolean; message: string };
    expect(t.ok).toBe(false);
    expect(t.message).toMatch(/^OpenAI has no credit left on the platform's account/);
    useEnv({ ...openaiEnv, SPEECH_API_KEY: '' });
    const none = (await call('boss', 'POST', '/v1/admin/cms/voice/test', {})).json() as { ok: boolean; message: string };
    expect(none).toEqual({ ok: false, message: 'The natural voice is not set up on the server: No speech key is set: set SPEECH_API_KEY (or OPENAI_API_KEY).' });
  });

  it('needs the CMS\'s Settings permission: a member and an analyst are refused, and nothing is sent', async () => {
    useEnv(openaiEnv);
    const hits = standInHits;
    for (const who of ['member', 'analyst'] as const) {
      for (const [method, url] of [['GET', '/v1/admin/cms/voice'], ['POST', '/v1/admin/cms/voice/test']] as const) {
        const r = await call(who, method, url, method === 'POST' ? {} : undefined);
        expect(r.statusCode, `${who} ${method} ${url}: ${r.body}`).toBeGreaterThanOrEqual(403);
        expect(r.statusCode).toBeLessThan(500);
      }
    }
    expect(standInHits).toBe(hits);
  });
});

describe('the human assistant\'s settings (0243)', () => {
  const DEFAULTS = {
    name: 'Meera',
    greeting: 'Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.',
    quietLine: 'Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.',
    lang: 'en-IN', voice: '', rate: 0.9, pitch: 1, pauseMs: 600, patienceSeconds: 12, mayOpen: true, mayReport: true, mayTeam: true, showText: true,
  };
  // 0246: this app's own row speaks with the natural voice (as it did before the choice existed); a save without the
  // field keeps it.
  const HOME = { ...DEFAULTS, voiceSource: 'natural' };

  it('a fresh platform reads his tab 08, for anyone, with no session', async () => {
    const r = await call(null, 'GET', '/v1/human-assistant');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual(HOME);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('the admin saves every field, the corner reads the new ones, and the save is in the audit log', async () => {
    const next = { ...DEFAULTS, name: '  Asha ', lang: 'en-GB', voice: 'Samantha', rate: 1.05, pitch: 0.95, pauseMs: 400, patienceSeconds: 20, mayReport: false };
    const saved = await call('boss', 'PUT', '/v1/admin/cms/assistant/human', next);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ ...next, name: 'Asha' });
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual({ ...next, name: 'Asha', voiceSource: 'natural' });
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
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual(HOME);
  });

  it('each website has her own row: saved for one, the others keep theirs; a website that is not there is 404', async () => {
    const add = await call('boss', 'POST', '/v1/admin/cms/assistant/websites',
      { name: 'Voice check shop', address: 'https://voice-shop.example.com', origins: ['https://voice-shop.example.com'] });
    expect(add.statusCode, add.body).toBe(201);
    const site = (add.json() as { website: { id: string } }).website.id;
    try {
      // Made with the website: his tab 08 as it ships.
      expect((await call('boss', 'GET', `/v1/admin/cms/assistant/human?website=${site}`)).json()).toMatchObject(DEFAULTS);
      const theirs = { ...DEFAULTS, name: 'Priya', patienceSeconds: 30 };
      const saved = await call('boss', 'PUT', `/v1/admin/cms/assistant/human?website=${site}`, theirs);
      expect(saved.statusCode, saved.body).toBe(200);
      expect((await call('boss', 'GET', `/v1/admin/cms/assistant/human?website=${site}`)).json()).toMatchObject(theirs);
      // This app's own row, by no website and by its id, is untouched.
      expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual(HOME);
      const [home] = await owner<{ id: string }[]>`select id from assistant_websites where home`;
      expect((await call('boss', 'GET', `/v1/admin/cms/assistant/human?website=${home?.id ?? ''}`)).json()).toMatchObject(DEFAULTS);
      const [audit] = await owner<{ n: number }[]>`select count(*)::int as n from admin_audit
        where action = 'assistant.human_save' and "after" ->> 'websiteId' = ${site}`;
      expect(audit?.n, 'the save names its website in the audit log').toBe(1);
      for (const bad of [randomUUID(), 'not-a-website']) {
        for (const [method, body] of [['GET', undefined], ['PUT', DEFAULTS]] as const) {
          const r = await call('boss', method, `/v1/admin/cms/assistant/human?website=${bad}`, body);
          expect(r.statusCode, `${method} ${bad}: ${r.body}`).toBe(404);
          expect((r.json() as { error: string }).error).toBe('There is no such website.');
        }
      }
    } finally {
      const gone = await call('boss', 'DELETE', `/v1/admin/cms/assistant/websites/${site}`);
      expect(gone.statusCode, gone.body).toBe(200);
    }
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from human_assistant where website_id = ${site}::uuid`;
    expect(left?.n, 'her row went with its website').toBe(0);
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
    expect((await call(null, 'GET', '/v1/human-assistant')).json()).toEqual(HOME);
  });
});
