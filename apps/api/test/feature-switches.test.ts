/**
 * UPDATE 5 · PROMPT 16e — feature switches, enforced by the server.
 *
 * Pinned:
 *   - every route the switch table names is a registered route (a renamed
 *     route cannot silently lose its switch);
 *   - a switch that is off answers 503 with its sentence, on a member's route
 *     and on the sign-up (which has no session), and GET /v1/features says so
 *     to anyone; on again, the route answers as before;
 *   - email sending off: the outbox worker leaves mail queued.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { FEATURE_KEYS, FEATURE_OFF, FEATURE_ROUTES } from '../src/admin/features.js';
import { startMailWorker } from '../src/mail/worker.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const STUDIO = 'e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e8e8';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { admin: '', member: '' };

const as = (k: keyof typeof ids, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': k === 'admin' ? HOME : STUDIO },
  ...(payload === undefined ? {} : { payload }),
});
const flip = async (key: string, on: boolean) => {
  const r = await as('admin', 'PUT', `/v1/admin/features/${key}`, { on, reason: on ? 'Provider back' : 'Provider outage' });
  expect(r.statusCode, r.body).toBe(200);
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Switch Studio')`;
  ids.admin = (await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values ('admin@switch.test', true) returning id`)[0]?.id ?? '';
  ids.member = (await owner<{ id: string }[]>`insert into users (email) values ('member@switch.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.admin}::uuid, 'owner'), (${STUDIO}, ${ids.member}::uuid, 'owner')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the switch table', () => {
  it('names only routes that exist, for all nine switches', () => {
    const registered = new Set(app.registeredRoutes.map((r) => `${r.method} ${r.url}`));
    expect(FEATURE_KEYS).toHaveLength(9);
    const missing: string[] = [];
    for (const key of FEATURE_KEYS) {
      expect(FEATURE_ROUTES[key].length, key).toBeGreaterThan(0);
      for (const [method, url] of FEATURE_ROUTES[key]) if (!registered.has(`${method} ${url}`)) missing.push(`${key}: ${method} ${url}`);
    }
    expect(missing).toEqual([]);
  });

  it('every switch is on to start with but pictures from mood-board notes (0234) and the natural voice (0240), and GET /v1/features answers without a session', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/features' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, k !== 'aiBoardImages' && k !== 'aiVoice'])) });
  });
});

describe('a switch that is off', () => {
  it('AI text off: the helper answers 503 with the sentence, and on again it does not', async () => {
    const before = await as('member', 'POST', '/v1/ask', { question: 'How do I add a costume?' });
    expect(before.statusCode).not.toBe(503);
    await flip('aiText', false);
    const off = await as('member', 'POST', '/v1/ask', { question: 'How do I add a costume?' });
    expect(off.statusCode).toBe(503);
    expect(off.json()).toEqual({ error: FEATURE_OFF, feature: 'aiText' });
    expect((await app.inject({ method: 'GET', url: '/v1/features' })).json().features.aiText).toBe(false);
    await flip('aiText', true);
    expect((await as('member', 'POST', '/v1/ask', { question: 'How do I add a costume?' })).statusCode).not.toBe(503);
  });

  it('pictures from mood-board notes: off answers 503 naming itself; AI pictures off answers 503 naming the broader switch; both on, it is reached', async () => {
    const url = '/v1/moodboards/00000000-0000-4000-8000-0000000000b1/generations?projectId=00000000-0000-4000-8000-0000000000b2';
    // Starts off (0234).
    const off = await as('member', 'POST', url, { framing: 'whole' });
    expect(off.statusCode, off.body).toBe(503);
    expect(off.json()).toEqual({ error: FEATURE_OFF, feature: 'aiBoardImages' });
    try {
      await flip('aiBoardImages', true);
      const reached = await as('member', 'POST', url, { framing: 'whole' });
      expect(reached.statusCode, reached.body).not.toBe(503);
      await flip('aiImages', false);
      const parentOff = await as('member', 'POST', url, { framing: 'whole' });
      expect(parentOff.statusCode).toBe(503);
      expect(parentOff.json()).toEqual({ error: FEATURE_OFF, feature: 'aiImages' });
      // The two picture routes no switch covered before 0234 are under AI pictures now.
      expect((await as('member', 'POST', '/v1/reference-boards/00000000-0000-4000-8000-0000000000b3/generations', { prompt: 'words' })).statusCode).toBe(503);
      expect((await as('member', 'POST', '/v1/characters/00000000-0000-4000-8000-0000000000b4/hairstyles/generate', { prompt: 'words' })).statusCode).toBe(503);
    } finally {
      // Back as 0234 left them, even when an expectation above failed: later files read these switches.
      await flip('aiImages', true);
      await flip('aiBoardImages', false);
    }
    expect((await app.inject({ method: 'GET', url: '/v1/features' })).json().features.aiBoardImages).toBe(false);
  });

  it('the natural voice starts off (0240): reading aloud answers 503 with the sentence; on, it is reached', async () => {
    const off = await as('member', 'POST', '/v1/speech', { text: 'Silk is hand washed.' });
    expect(off.statusCode, off.body).toBe(503);
    expect(off.json()).toEqual({ error: FEATURE_OFF, feature: 'aiVoice' });
    const provider = process.env['SPEECH_PROVIDER'];
    process.env['SPEECH_PROVIDER'] = 'fake'; // never OpenAI from a test
    try {
      await flip('aiVoice', true);
      const reached = await as('member', 'POST', '/v1/speech', { text: 'Silk is hand washed.' });
      expect(reached.statusCode, reached.body).toBe(200);
      expect(reached.headers['content-type']).toBe('audio/mpeg');
    } finally {
      await flip('aiVoice', false);
      if (provider === undefined) delete process.env['SPEECH_PROVIDER'];
      else process.env['SPEECH_PROVIDER'] = provider;
    }
    expect((await app.inject({ method: 'GET', url: '/v1/features' })).json().features.aiVoice).toBe(false);
  });

  it('sign-ups off: the sign-up answers 503 before anyone has a session', async () => {
    await flip('signUps', false);
    const r = await app.inject({ method: 'POST', url: '/v1/auth/signup', payload: { persona: 'designer', name: 'New Person', email: 'new@switch.test', password: 'pleated organza hem 42', answers: {} } });
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toBe(FEATURE_OFF);
    expect((await owner`select 1 from users where email = 'new@switch.test'`).length).toBe(0);
    await flip('signUps', true);
  });

  it('public boards off: the boards answer 503, a studio’s own work does not', async () => {
    await flip('publicBoards', false);
    expect((await as('member', 'GET', '/v1/leads/board')).statusCode).toBe(503);
    expect((await as('member', 'GET', '/v1/leads/mine')).statusCode).toBe(200);
    // 0177: crew requirements and the Global forum are shared across studios too; the studio's own rooms are not.
    expect((await as('member', 'GET', '/v1/gigs')).statusCode).toBe(503);
    expect((await as('member', 'GET', '/v1/forum')).statusCode).toBe(503);
    expect((await as('member', 'GET', '/v1/people/active')).statusCode).toBe(200);
    await flip('publicBoards', true);
    expect((await as('member', 'GET', '/v1/leads/board')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/gigs')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/forum')).statusCode).toBe(200);
  });

  it('email sending off: the worker leaves mail queued, and sends nothing', async () => {
    await owner`insert into mail_outbox (org_id, to_email, subject, text_body, kind, created_by)
      values (${STUDIO}, 'someone@switch.test', 'Held', 'Held while sending is off', 'notify', ${ids.member})`;
    await flip('emailSending', false);
    const worker = startMailWorker({ sql: owner, config: { host: '127.0.0.1', port: 1, from: 'CostumeAI Studio <no-reply@costumedesigner.live>', intervalMs: 3_600_000 }, storage: createS3Storage(TEST_STORAGE), log: () => {} });
    try {
      await worker.runOnce();
      const [m] = await owner<{ status: string; attempts: number }[]>`select status, attempts from mail_outbox where subject = 'Held'`;
      expect(m).toEqual({ status: 'queued', attempts: 0 });
    } finally {
      await worker.stop();
    }
    await flip('emailSending', true);
  });
});
