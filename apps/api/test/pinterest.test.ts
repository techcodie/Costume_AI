/**
 * Pinterest connect against a LOCAL FAKE of Pinterest's API — never the real
 * one. The fake requires HTTP Basic auth on the token endpoint, rotates the
 * refresh token on every refresh (and refuses a used one), and can be told to
 * answer the next API call with 401, 403 PINNER_DATA_ACCESS_DENIED, 429 or 500.
 * Pin images are served through the importer's test origin as i.pinimg.com.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { PinterestConfigError, readPinterestConfig, type PinterestConfig } from '../src/moodboards/pinterest.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';
const OTHER_ORG = 'abababab-abab-4bab-8bab-abababababab';
const APP_ID = 'fake-app-id';
const APP_SECRET = 'fake-app-secret';

/* ── the fake ── */

const fake = {
  issued: new Set<string>(),
  refreshValid: new Set<string>(),
  refreshesSeen: [] as string[],
  next: null as null | 401 | 403 | 429 | 500,
  failRefresh: false,
  hits: [] as string[],
  counter: 0,
};
let fakeOrigin = '';
let closeFake: () => Promise<void> = async () => {};

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function tokens(): Record<string, unknown> {
  fake.counter += 1;
  const access = `pina_fakeaccess${fake.counter}${randomBytes(4).toString('hex')}`;
  const refresh = `pinr_fakerefresh${fake.counter}${randomBytes(4).toString('hex')}`;
  fake.issued.add(access);
  fake.refreshValid.add(refresh);
  return {
    access_token: access, refresh_token: refresh, response_type: 'authorization_code', token_type: 'bearer',
    expires_in: 2592000, refresh_token_expires_in: 5184000, scope: 'boards:read,pins:read,user_accounts:read',
  };
}

const PIN = (id: string) => ({
  id, title: `Fake pin ${id}`, link: null,
  media: { media_type: 'image', images: {
    '150x150': { width: 150, height: 150, url: `https://i.pinimg.com/150x150/fk/${id}.png` },
    '600x': { width: 600, height: 800, url: `https://i.pinimg.com/600x/fk/${id}.png` },
    '1200x': { width: 1200, height: 1600, url: `https://i.pinimg.com/1200x/fk/${id}.png` },
  } },
});

async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://fake');
  const host = String(req.headers['x-original-host'] ?? '');
  fake.hits.push(`${host || 'api'} ${url.pathname}`);
  if (host === 'i.pinimg.com') {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(png(4, 4, [10, 20, url.pathname.length % 255]));
    return;
  }
  if (url.pathname === '/v5/oauth/token' && req.method === 'POST') {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    const basic = `Basic ${Buffer.from(`${APP_ID}:${APP_SECRET}`).toString('base64')}`;
    if (req.headers.authorization !== basic) return json(res, 401, { code: 2, message: 'Authentication failed.' });
    if (form.get('grant_type') === 'authorization_code') {
      if (form.get('code') !== 'good-code') return json(res, 400, { code: 1, message: 'Invalid code' });
      return json(res, 200, tokens());
    }
    if (form.get('grant_type') === 'refresh_token') {
      const presented = form.get('refresh_token') ?? '';
      fake.refreshesSeen.push(presented);
      if (fake.failRefresh || !fake.refreshValid.has(presented)) return json(res, 400, { code: 1, message: 'Invalid refresh token' });
      fake.refreshValid.delete(presented);
      return json(res, 200, tokens());
    }
    return json(res, 400, { code: 1, message: 'unsupported grant' });
  }
  const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  if (fake.next !== null) {
    const status = fake.next;
    fake.next = null;
    if (status === 403) return json(res, 403, { code: 'PINNER_DATA_ACCESS_DENIED', message: 'Not allowed for this account' });
    if (status === 429) return json(res, 429, { code: 8, message: 'Rate limited' }, { 'x-ratelimit-reset': '42' });
    return json(res, status, { code: 1, message: 'nope' });
  }
  if (!fake.issued.has(bearer)) return json(res, 401, { code: 2, message: 'Authentication failed.' });
  if (url.pathname === '/v5/user_account') return json(res, 200, { username: 'costume_maker', account_type: 'BUSINESS' });
  if (url.pathname === '/v5/boards') {
    const page = url.searchParams.get('bookmark');
    return json(res, 200, page === null
      ? { items: [{ id: '111', name: 'Coats', pin_count: 2 }, { id: '222', name: 'Hats', pin_count: 1 }], bookmark: 'page-2' }
      : { items: [{ id: '333', name: 'Shoes', pin_count: 0 }], bookmark: null });
  }
  const pins = /^\/v5\/boards\/(\d+)\/pins$/.exec(url.pathname);
  if (pins !== null) return json(res, 200, { items: [PIN('7001'), PIN('7002')], bookmark: null });
  const pin = /^\/v5\/pins\/(\d+)$/.exec(url.pathname);
  if (pin?.[1] !== undefined) return json(res, 200, PIN(pin[1]));
  return json(res, 404, { code: 3, message: 'not found' });
}

/* ── the app ── */

let app: FastifyInstance;
let off: FastifyInstance;
let owner: postgres.Sql;
let userA = '';
let userB = '';
let projectId = '';
let boardId = '';
let config: PinterestConfig;
const responses: string[] = [];

const auth = (user: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: user })}`, 'x-org-id': ORG });

async function call(method: 'GET' | 'POST', url: string, user = userA, payload?: Record<string, unknown>) {
  const res = await app.inject({ method, url, headers: auth(user), ...(payload === undefined ? {} : { payload }) });
  responses.push(res.body);
  return res;
}

async function connect(user = userA): Promise<void> {
  const start = await call('GET', '/v1/pinterest/connect/start', user);
  const state = new URL((start.json() as { url: string }).url).searchParams.get('state') ?? '';
  const done = await call('POST', '/v1/pinterest/connect/callback', user, { code: 'good-code', state });
  expect(done.statusCode, done.body).toBe(200);
}

beforeAll(async () => {
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fakeOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  closeFake = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Pin Co')`;
  userA = (await owner<{ id: string }[]>`insert into users (email) values ('a@pinterest.test') returning id`)[0]?.id ?? '';
  userB = (await owner<{ id: string }[]>`insert into users (email) values ('b@pinterest.test') returning id`)[0]?.id ?? '';
  for (const u of [userA, userB]) await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u}::uuid, 'designer')`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Pins') returning id`)[0]?.id ?? '';
  const characterId = (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  boardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Pinterest board', ${userA}::uuid) returning id`)[0]?.id ?? '';

  const read = readPinterestConfig({
    PINTEREST_APP_ID: APP_ID, PINTEREST_APP_SECRET: APP_SECRET, PINTEREST_REDIRECT_URI: 'http://localhost:3000/api/pinterest/callback',
    PINTEREST_TOKEN_KEY: randomBytes(32).toString('base64'), PINTEREST_API_BASE: fakeOrigin, PINTEREST_OAUTH_URL: `${fakeOrigin}/oauth/`,
  });
  if (read.config === null) throw new Error('fake config did not read');
  config = read.config;
  const moodboards = { ...readMoodboardConfig({}), fetchTestOrigin: new URL(fakeOrigin) };
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, moodboards, pinterest: read });
  off = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
    moodboards: { ...moodboards, linkFetch: false }, pinterest: read,
  });
  await app.ready();
  await off.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await off?.close();
  await owner?.end({ timeout: 5 });
  await closeFake();
});

beforeEach(() => { fake.next = null; fake.failRefresh = false; });

describe('connecting', () => {
  it('start asks for read scopes only, with a fresh state', async () => {
    const res = await call('GET', '/v1/pinterest/connect/start');
    const url = new URL((res.json() as { url: string }).url);
    expect(url.origin + url.pathname).toBe(`${fakeOrigin}/oauth/`);
    expect(url.searchParams.get('client_id')).toBe(APP_ID);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('boards:read,pins:read,user_accounts:read');
    expect(url.searchParams.get('state')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a missing, mismatched, expired or replayed state', async () => {
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code' })).json()).toMatchObject({ error: 'invalid_state' });
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code', state: 'a'.repeat(64) })).statusCode).toBe(400);
    const theirs = new URL(((await call('GET', '/v1/pinterest/connect/start', userB)).json() as { url: string }).url).searchParams.get('state');
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code', state: theirs })).statusCode).toBe(400);
    const expired = 'e'.repeat(64);
    await owner`insert into pinterest_oauth_states (state, org_id, user_id, expires_at) values (${expired}, ${ORG}, ${userA}::uuid, now() - interval '1 minute')`;
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code', state: expired })).statusCode).toBe(400);
    const once = new URL(((await call('GET', '/v1/pinterest/connect/start')).json() as { url: string }).url).searchParams.get('state');
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code', state: once })).statusCode).toBe(200);
    expect((await call('POST', '/v1/pinterest/connect/callback', userA, { code: 'good-code', state: once })).statusCode).toBe(400);
  });

  it('stores the tokens encrypted: the token text is nowhere in the columns', async () => {
    await connect();
    const [row] = await owner<{ access_token_enc: string; refresh_token_enc: string }[]>`
      select access_token_enc, refresh_token_enc from pinterest_connections where user_id = ${userA}::uuid`;
    expect(row?.access_token_enc).toMatch(/^v1:/);
    for (const token of [...fake.issued, ...fake.refreshValid]) {
      expect(row?.access_token_enc).not.toContain(token);
      expect(row?.refresh_token_enc).not.toContain(token);
    }
    expect((await call('GET', '/v1/pinterest/status')).json()).toEqual({ connected: true, username: 'costume_maker', status: 'active' });
  });
});

describe('browsing', () => {
  it('lists boards with paging, and a board\'s pins with canonical links and a display image', async () => {
    await connect();
    const first = (await call('GET', '/v1/pinterest/boards')).json() as { boards: { id: string }[]; bookmark: string };
    expect(first.boards.map((b) => b.id)).toEqual(['111', '222']);
    expect(first.bookmark).toBe('page-2');
    const second = (await call('GET', `/v1/pinterest/boards?bookmark=${first.bookmark}`)).json() as { boards: { id: string }[]; bookmark: null };
    expect(second).toEqual({ boards: [{ id: '333', name: 'Shoes', pinCount: 0 }], bookmark: null });
    const pins = (await call('GET', '/v1/pinterest/boards/111/pins')).json() as { pins: unknown[] };
    expect(pins.pins[0]).toEqual({ id: '7001', title: 'Fake pin 7001', link: 'https://www.pinterest.com/pin/7001/', imageUrl: 'https://i.pinimg.com/600x/fk/7001.png' });
  });

  it('refreshes on expiry, and the second refresh uses the refresh token the first returned', async () => {
    await connect();
    fake.refreshesSeen = [];
    for (let i = 0; i < 2; i += 1) {
      await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${userA}::uuid`;
      expect((await call('GET', '/v1/pinterest/boards')).statusCode).toBe(200);
    }
    expect(fake.refreshesSeen).toHaveLength(2);
    // The fake refuses a used refresh token, so success twice means the
    // second presented the NEW one; and they differ.
    expect(fake.refreshesSeen[0]).not.toBe(fake.refreshesSeen[1]);
  });

  it('refreshes once on a 401 and retries', async () => {
    await connect();
    fake.next = 401;
    fake.refreshesSeen = [];
    expect((await call('GET', '/v1/pinterest/boards')).statusCode).toBe(200);
    expect(fake.refreshesSeen).toHaveLength(1);
  });

  it('a failed refresh sets needs_reconnect and answers 409 pinterest_reconnect', async () => {
    await connect();
    await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${userA}::uuid`;
    fake.failRefresh = true;
    const res = await call('GET', '/v1/pinterest/boards');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'pinterest_reconnect' });
    expect((await call('GET', '/v1/pinterest/status')).json()).toMatchObject({ status: 'needs_reconnect' });
  });

  it('429, 403 PINNER_DATA_ACCESS_DENIED and 500 become their own states; the 403 leaves the connection active', async () => {
    await connect();
    fake.next = 429;
    const limited = await call('GET', '/v1/pinterest/boards');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: 'pinterest_rate_limited' });
    expect((limited.json() as { resetAt: string | null }).resetAt).not.toBeNull();
    fake.next = 403;
    const denied = await call('GET', '/v1/pinterest/boards/111/pins');
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({ error: 'pinterest_access_denied' });
    expect((await call('GET', '/v1/pinterest/status')).json()).toMatchObject({ status: 'active' });
    fake.next = 500;
    expect((await call('GET', '/v1/pinterest/boards')).json()).toEqual({ error: 'pinterest_unavailable' });
  });

  it('another person\'s connection cannot be used', async () => {
    await connect(userA);
    await owner`delete from pinterest_connections where user_id = ${userB}::uuid`;
    const res = await call('GET', '/v1/pinterest/boards', userB);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'pinterest_not_connected' });
  });
});

describe('adding a pin through the API', () => {
  it('downloads only what Get Pin returned (1200x), stores the canonical link and title, and refuses a client address', async () => {
    await connect();
    const withAddress = await call('POST', `/v1/moodboards/${boardId}/images/from-pinterest?projectId=${projectId}`, userA,
      { pinId: '7002', confirmRights: true, imageUrl: 'https://i.pinimg.com/originals/evil.png' });
    expect(withAddress.statusCode).toBe(400);
    expect(withAddress.body).toContain('unknown field');

    fake.hits = [];
    const res = await call('POST', `/v1/moodboards/${boardId}/images/from-pinterest?projectId=${projectId}`, userA,
      { pinId: '7002', confirmRights: true, category: 'costume' });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ image: {
      sourceKind: 'pinterest_link', sourceUrl: 'https://www.pinterest.com/pin/7002/', sourceTitle: 'Fake pin 7002', category: 'costume',
    } });
    expect(fake.hits).toEqual(['api /v5/pins/7002', 'i.pinimg.com /1200x/fk/7002.png']);
    const again = await call('POST', `/v1/moodboards/${boardId}/images/from-pinterest?projectId=${projectId}`, userA, { pinId: '7002', confirmRights: true });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ duplicate: true });
  });

  it('refuses without the rights confirmation, and is 404 when link import is switched off', async () => {
    await connect();
    expect((await call('POST', `/v1/moodboards/${boardId}/images/from-pinterest?projectId=${projectId}`, userA, { pinId: '7001' })).json())
      .toMatchObject({ error: 'rights_not_confirmed' });
    const res = await off.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/from-pinterest?projectId=${projectId}`,
      headers: { authorization: `Bearer ${off.jwt.sign({ sub: userA })}`, 'x-org-id': ORG }, payload: { pinId: '7001', confirmRights: true },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('secrets stay secret', () => {
  it('no response in this file carried a token', () => {
    expect(responses.length).toBeGreaterThan(10);
    const tokens = [...fake.issued, ...fake.refreshValid, ...fake.refreshesSeen].filter((t) => t !== '');
    expect(tokens.length).toBeGreaterThan(0);
    for (const body of responses) for (const token of tokens) expect(body).not.toContain(token);
  });

  it('a captured log of a connect and a refresh holds no token', async () => {
    const lines: string[] = [];
    const logged = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
      logger: { stream: { write: (line: string) => { lines.push(line); } } },
      moodboards: readMoodboardConfig({}), pinterest: { config, missing: [] },
    });
    try {
      const h = { authorization: `Bearer ${logged.jwt.sign({ sub: userA })}`, 'x-org-id': ORG };
      const start = await logged.inject({ method: 'GET', url: '/v1/pinterest/connect/start', headers: h });
      const state = new URL((start.json() as { url: string }).url).searchParams.get('state');
      await logged.inject({ method: 'POST', url: '/v1/pinterest/connect/callback', headers: h, payload: { code: 'good-code', state } });
      await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${userA}::uuid`;
      await logged.inject({ method: 'GET', url: '/v1/pinterest/boards', headers: h });
    } finally {
      await logged.close();
    }
    expect(lines.length).toBeGreaterThan(0);
    const tokens = [...fake.issued, ...fake.refreshValid, ...fake.refreshesSeen].filter((t) => t !== '');
    for (const line of lines) for (const token of tokens) expect(line).not.toContain(token);
  });
});

describe('readPinterestConfig', () => {
  it('is off, naming what is missing, when a variable is absent', () => {
    expect(readPinterestConfig({})).toEqual({
      config: null, missing: ['PINTEREST_APP_ID', 'PINTEREST_APP_SECRET', 'PINTEREST_REDIRECT_URI', 'PINTEREST_TOKEN_KEY'],
    });
  });

  it('refuses the test overrides in production, and a key that is not 32 bytes', () => {
    expect(() => readPinterestConfig({ NODE_ENV: 'production', PINTEREST_API_BASE: 'http://127.0.0.1:1' })).toThrow(PinterestConfigError);
    expect(() => readPinterestConfig({
      PINTEREST_APP_ID: 'a', PINTEREST_APP_SECRET: 'b', PINTEREST_REDIRECT_URI: 'c', PINTEREST_TOKEN_KEY: 'c2hvcnQ=',
    })).toThrow(/32 random bytes/);
  });
});
