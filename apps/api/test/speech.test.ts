/**
 * THE NATURAL VOICE'S ROUTE — POST /v1/speech (src/routes/speech.ts), against a fresh database.
 *
 * Pinned:
 *   - a fresh platform has the switch OFF (0240), and the route answers the switch's plain sentence until it is on;
 *   - signed-in members only: no token is 401, a guest of the studio is refused with the guests' sentence;
 *   - the text is capped: empty and over SPEECH_MAX_CHARS are refused by their sentence, the cap itself is not;
 *   - the fake answers MP3 bytes, and every answer is one row of spend, kind `speech`, with its tokens and cost;
 *   - a service failure records no spend; a refused key says the voice is not set up, and never the key;
 *   - audio that did not read the text as written is refused — and its spend recorded, because it was spent;
 *   - the month's AI budget stops it, and so does the per-studio limit, with when to try again.
 *
 * OpenAI is never called: the fake, or a local stand-in on port 0 named by SPEECH_API_BASE.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { FEATURE_OFF } from '../src/admin/features.js';
import { GUEST_REFUSED } from '../src/auth/guests.js';
import { silentMp3, SPEECH_MAX_CHARS } from '../src/speech/provider.js';
import { SPEECH_FAILED, SPEECH_NOT_SET_UP, SPEECH_PER_MINUTE, SPEECH_TOO_LONG, SPEECH_UNFAITHFUL } from '../src/routes/speech.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const BUSY = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8';
const SPENT = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';
const KEY = 'sk-test-NOT-A-REAL-KEY-3e6b0c9d4a1f';
const TEXT = 'Silk is hand washed in cold water.';

// Every voice setting, the other service's too: one inherited from the shell would send these tests elsewhere.
const SPEECH_ENV = ['SPEECH_PROVIDER', 'SPEECH_API_BASE', 'SPEECH_API_KEY', 'OPENAI_API_KEY', 'SPEECH_BASE_URL', 'SPEECH_MODEL', 'SPEECH_VOICE',
  'SPEECH_FORMAT', 'SPEECH_MAX_INPUT_CHARS', 'SPEECH_PRICE_PER_MILLION_CHARS_USD'] as const;
const savedEnv = Object.fromEntries(SPEECH_ENV.map((k) => [k, process.env[k]]));

let app: FastifyInstance;
let owner: postgres.Sql;
let standIn: Server | undefined;
let standInBase = '';
const standInAnswers: { status: number; body: string }[] = [];
const ids = { member: '', guest: '', busy: '', spent: '' };

type Who = keyof typeof ids;
const orgOf: Record<Who, string> = { member: STUDIO, guest: STUDIO, busy: BUSY, spent: SPENT };
const speak = (who: Who | null, payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: '/v1/speech',
  headers: who === null ? { 'x-org-id': STUDIO } : { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': orgOf[who] },
  payload,
});
const spend = async (org: string): Promise<{ n: number; priced: number }> => {
  const [row] = await owner<{ n: number; priced: number }[]>`
    select count(*)::int as n, count(*) filter (where cost_usd > 0 and tokens_in > 0 and tokens_out > 0)::int as priced
    from usage_events where org_id = ${org} and kind = 'speech'`;
  return { n: row?.n ?? -1, priced: row?.priced ?? -1 };
};
const setSwitch = async (on: boolean): Promise<void> => {
  await owner`update platform_settings set value = to_jsonb(${on}::boolean) where key = 'feature.aiVoice'`;
};
/** The env for one stretch of a test: the speech variables only, restored by `restoreEnv`. */
const useEnv = (over: Partial<Record<(typeof SPEECH_ENV)[number], string>>): void => {
  for (const k of SPEECH_ENV) delete process.env[k];
  Object.assign(process.env, over);
};
const restoreEnv = (): void => {
  for (const k of SPEECH_ENV) {
    const v = savedEnv[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Voice Studio'), (${BUSY}, ${BUSY}, 'Busy Studio'), (${SPENT}, ${SPENT}, 'Spent Studio')`;
  for (const who of Object.keys(ids) as Who[]) {
    ids[who] = (await owner<{ id: string }[]>`insert into users (email) values (${`${who}@speech.test`}) returning id`)[0]?.id ?? '';
  }
  await owner`insert into memberships (org_id, user_id, role) values
    (${STUDIO}, ${ids.member}::uuid, 'designer'), (${STUDIO}, ${ids.guest}::uuid, 'guest'),
    (${BUSY}, ${ids.busy}::uuid, 'owner'), (${SPENT}, ${ids.spent}::uuid, 'owner')`;
  standIn = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const a = standInAnswers.shift() ?? { status: 500, body: JSON.stringify({ error: { message: 'no answer queued' } }) };
      res.writeHead(a.status, { 'content-type': 'application/json' });
      res.end(a.body);
    });
  });
  const listening = standIn;
  await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
  standInBase = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  useEnv({ SPEECH_PROVIDER: 'fake' });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
}, 120_000);

afterAll(async () => {
  restoreEnv();
  await app?.close();
  await new Promise<void>((resolve) => { if (standIn === undefined) resolve(); else standIn.close(() => resolve()); });
  await owner?.end({ timeout: 5 });
});

describe('the switch, on a fresh platform', () => {
  it('starts off, and the route answers the switch\'s plain sentence without reaching the voice', async () => {
    const [row] = await owner<{ value: unknown }[]>`select value from platform_settings where key = 'feature.aiVoice'`;
    expect(row?.value).toBe(false);
    const r = await speak('member', { text: TEXT });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: FEATURE_OFF, feature: 'aiVoice' });
    expect(FEATURE_OFF).toMatch(/^This is turned off for now/);
    expect(await spend(STUDIO)).toEqual({ n: 0, priced: 0 });
  });
});

describe('with the switch on', () => {
  beforeAll(async () => { await setSwitch(true); });
  afterAll(async () => { await setSwitch(false); });

  it('signed-in members only: no token is 401, and a guest of the studio is refused', async () => {
    expect((await speak(null, { text: TEXT })).statusCode).toBe(401);
    const guest = await speak('guest', { text: TEXT });
    expect(guest.statusCode, guest.body).toBe(403);
    expect(guest.json()).toEqual({ error: GUEST_REFUSED });
  });

  it('the text is capped: empty and too long are refused by their sentence, an unknown field by name; the cap itself is read', async () => {
    const before = await spend(STUDIO);
    for (const text of ['', '   ', 'x'.repeat(SPEECH_MAX_CHARS + 1), 42]) {
      const r = await speak('member', { text });
      expect(r.statusCode, `text ${String(text).slice(0, 12)}`).toBe(400);
      expect(r.json()).toEqual({ error: 'speech_text', message: SPEECH_TOO_LONG });
    }
    expect(SPEECH_TOO_LONG).toBe('Send 1 to 1,000 characters to be read aloud.');
    expect((await speak('member', { text: TEXT, voice: 'alloy' })).json()).toEqual({ error: 'unknown field(s): voice' });
    expect(await spend(STUDIO)).toEqual(before);
    const atCap = await speak('member', { text: 'x'.repeat(SPEECH_MAX_CHARS) });
    expect(atCap.statusCode, atCap.body).toBe(200);
  });

  it('the fake answers MP3 bytes, not to be cached, and records exactly one priced row of spend', async () => {
    const before = await spend(STUDIO);
    const r = await speak('member', { text: TEXT });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-type']).toBe('audio/mpeg');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-speech-model']).toBe('fake-voice');
    const bytes = r.rawPayload;
    expect(bytes.length).toBeGreaterThanOrEqual(4 * 104);
    expect(bytes.length % 104).toBe(0);
    expect([...bytes.subarray(0, 4)]).toEqual([0xff, 0xfb, 0x10, 0xc0]);
    expect(await spend(STUDIO)).toEqual({ n: before.n + 1, priced: before.priced + 1 });
  });

  it('with no key, the voice is "not set up" and nothing is spent', async () => {
    const before = await spend(STUDIO);
    try {
      useEnv({ SPEECH_PROVIDER: 'openai', SPEECH_API_BASE: standInBase });
      const r = await speak('member', { text: TEXT });
      expect(r.statusCode, r.body).toBe(503);
      expect(r.json()).toEqual({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
    } finally {
      useEnv({ SPEECH_PROVIDER: 'fake' });
    }
    expect(await spend(STUDIO)).toEqual(before);
  });

  it('a refused key is "not set up" too, and the studio never hears the key or the service\'s words', async () => {
    const before = await spend(STUDIO);
    standInAnswers.push({ status: 401, body: JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}` } }) });
    try {
      useEnv({ SPEECH_PROVIDER: 'openai', SPEECH_API_BASE: standInBase, SPEECH_API_KEY: KEY });
      const r = await speak('member', { text: TEXT });
      expect(r.statusCode, r.body).toBe(503);
      expect(r.json()).toEqual({ error: 'speech_unavailable', message: SPEECH_NOT_SET_UP });
      expect(r.body).not.toContain(KEY.slice(-4));
      expect(r.body).not.toMatch(/Incorrect/);
    } finally {
      useEnv({ SPEECH_PROVIDER: 'fake' });
    }
    expect(await spend(STUDIO)).toEqual(before);
  });

  it('a service failure answers 502 in plain words and records no spend', async () => {
    const before = await spend(STUDIO);
    standInAnswers.push({ status: 500, body: JSON.stringify({ error: { message: 'The server had an error.' } }) });
    try {
      useEnv({ SPEECH_PROVIDER: 'openai', SPEECH_API_BASE: standInBase, SPEECH_API_KEY: KEY });
      const r = await speak('member', { text: TEXT });
      expect(r.statusCode, r.body).toBe(502);
      expect(r.json()).toEqual({ error: 'speech_failed', message: SPEECH_FAILED });
    } finally {
      useEnv({ SPEECH_PROVIDER: 'fake' });
    }
    expect(await spend(STUDIO)).toEqual(before);
  });

  it('audio that did not read the text as written is refused, and its spend is still recorded', async () => {
    const before = await spend(STUDIO);
    const clip = Buffer.from(silentMp3(8)).toString('base64');
    const usage = { prompt_tokens: 90, completion_tokens: 140, prompt_tokens_details: { audio_tokens: 0 }, completion_tokens_details: { text_tokens: 20, audio_tokens: 120 } };
    const answer = (transcript: string) => ({ status: 200, body: JSON.stringify({ choices: [{ message: { audio: { data: clip, transcript } } }], usage }) });
    standInAnswers.push(answer(`Sure! Here is your text, read aloud for you. ${TEXT}`), answer(TEXT));
    try {
      useEnv({ SPEECH_PROVIDER: 'openai', SPEECH_API_BASE: standInBase, SPEECH_API_KEY: KEY });
      const refused = await speak('member', { text: TEXT });
      expect(refused.statusCode, refused.body).toBe(502);
      expect(refused.json()).toEqual({ error: 'speech_unfaithful', message: SPEECH_UNFAITHFUL });
      expect(await spend(STUDIO)).toEqual({ n: before.n + 1, priced: before.priced + 1 });
      // The same stand-in, read as written: played, and the openai model named.
      const played = await speak('member', { text: TEXT });
      expect(played.statusCode, played.body).toBe(200);
      expect(played.headers['x-speech-model']).toBe('gpt-audio-1.5');
      expect(played.rawPayload.equals(Buffer.from(silentMp3(8)))).toBe(true);
    } finally {
      useEnv({ SPEECH_PROVIDER: 'fake' });
    }
    const [row] = await owner<{ tokens_in: number; tokens_out: number; cost: string }[]>`
      select tokens_in, tokens_out, cost_usd::text as cost from usage_events where org_id = ${STUDIO} and kind = 'speech' order by ts desc, id limit 1`;
    expect(row?.tokens_in).toBe(90);
    expect(row?.tokens_out).toBe(140);
    expect(Number(row?.cost ?? -1)).toBeCloseTo((90 * 2.5 + 20 * 10 + 120 * 64) / 1e6, 8);
    expect(await spend(STUDIO)).toEqual({ n: before.n + 2, priced: before.priced + 2 });
  });

  it(`one studio may ask ${SPEECH_PER_MINUTE} times a minute; the next is told when to try again, and another studio is not held up`, async () => {
    const before = await spend(BUSY);
    for (let i = 0; i < SPEECH_PER_MINUTE; i += 1) {
      const r = await speak('busy', { text: TEXT });
      expect(r.statusCode, `request ${i + 1}: ${r.body}`).toBe(200);
    }
    const r = await speak('busy', { text: TEXT });
    expect(r.statusCode, r.body).toBe(429);
    const body = r.json() as { error: string; message: string; retryAfterSeconds: number };
    expect(body.error).toBe('speech_rate_limited');
    expect(body.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(r.headers['retry-after']).toBe(String(body.retryAfterSeconds));
    expect(body.message).toMatch(/^The natural voice has been asked for a lot this minute\. Try again in \d+ seconds?\.$/);
    expect(await spend(BUSY)).toEqual({ n: before.n + SPEECH_PER_MINUTE, priced: before.priced + SPEECH_PER_MINUTE });
    expect((await speak('member', { text: TEXT })).statusCode).toBe(200);
  });

  it('a month whose AI budget is used stops it, with the date it renews, and spends nothing', async () => {
    await owner`insert into org_ai_budgets (org_id, month, text_cap_usd, created_by)
      values (${SPENT}, date_trunc('month', now() at time zone 'UTC')::date, 0, ${ids.spent}::uuid)`;
    const r = await speak('spent', { text: TEXT });
    expect(r.statusCode, r.body).toBe(429);
    expect(r.json()).toMatchObject({ error: 'ai_budget_used' });
    expect((r.json() as { message: string }).message).toMatch(/^This month’s AI budget is used — it renews on 1 [A-Z][a-z]+ \d{4}\.$/);
    expect(await spend(SPENT)).toEqual({ n: 0, priced: 0 });
  });
});

describe('after the switch is put back', () => {
  it('is off again', async () => {
    const r = await speak('member', { text: TEXT });
    expect(r.statusCode, r.body).toBe(503);
    expect(r.json()).toEqual({ error: FEATURE_OFF, feature: 'aiVoice' });
  });
});
