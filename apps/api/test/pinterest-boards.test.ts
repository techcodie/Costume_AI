/**
 * SIR'S PINTEREST MOOD BOARD, WIRED TO PINTEREST (0193), against a LOCAL FAKE of Pinterest's API — never the real one.
 *
 * The fake is a real HTTP server on port 0. It requires HTTP Basic auth on the token endpoint, rotates the refresh
 * token on every refresh and refuses a used one, pages a board's pins by `page_size` and `bookmark` the way v5 does,
 * serves Get Board and Get Pin, and can be told to answer the next API call with 401, 403
 * PINNER_DATA_ACCESS_DENIED, 429 or 500. Pin pictures are served through the importer's test origin as i.pinimg.com,
 * each pin's picture different, so a copied picture can be matched to its pin by its bytes.
 *
 * Pins are matched by their Pinterest id, never by their position on a page or on the board.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { readPinterestConfig, type PinterestConfig } from '../src/moodboards/pinterest.js';
import { IMPORT_PAGE_SIZE } from '../src/routes/pinterest-boards.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b';
const OTHER_ORG = '7c7c7c7c-7c7c-4c7c-8c7c-7c7c7c7c7c7c';
const APP_ID = 'fake-board-app-id';
const APP_SECRET = 'fake-board-app-secret';
const BOARD = '5001';
/** A pin Pinterest describes with no picture at all, and a pin whose picture is gone (404 on i.pinimg.com). */
const NO_MEDIA = '880000007';
const GONE = '880000013';

const storage = createS3Storage(TEST_STORAGE);

/* ── the fake ── */

const pinId = (n: number): string => String(880000000 + n);
const fake = {
  issued: new Set<string>(),
  refreshValid: new Set<string>(),
  refreshesSeen: [] as string[],
  failRefresh: false,
  next: null as null | 401 | 403 | 429 | 500,
  hits: [] as string[],
  counter: 0,
  /** The board's pins, newest first, as Pinterest lists them. */
  pins: Array.from({ length: 60 }, (_, i) => pinId(i + 1)),
};
let fakeOrigin = '';
let closeFake: () => Promise<void> = async () => {};

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function tokens(): Record<string, unknown> {
  fake.counter += 1;
  const access = `pina_boardaccess${fake.counter}${randomBytes(4).toString('hex')}`;
  const refresh = `pinr_boardrefresh${fake.counter}${randomBytes(4).toString('hex')}`;
  fake.issued.add(access);
  fake.refreshValid.add(refresh);
  return {
    access_token: access, refresh_token: refresh, response_type: 'authorization_code', token_type: 'bearer',
    expires_in: 2592000, refresh_token_expires_in: 5184000, scope: 'boards:read,pins:read,user_accounts:read',
  };
}

const PIN = (id: string): Record<string, unknown> => ({
  id, title: `Frost pin ${id}`, link: null,
  media: id === NO_MEDIA ? { media_type: 'image' } : { media_type: 'image', images: {
    '150x150': { width: 150, height: 150, url: `https://i.pinimg.com/150x150/fk/${id}.png` },
    '1200x': { width: 1200, height: 1600, url: `https://i.pinimg.com/1200x/fk/${id}.png` },
  } },
});

/** Each pin's picture is its own: a 4×4 PNG whose colour is read from its id. */
const pictureOf = (id: string): Buffer => png(4, 4, [Number(id.slice(-2)) % 255, Number(id.slice(-4, -2)) % 255, 77]);

async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://fake');
  const host = String(req.headers['x-original-host'] ?? '');
  fake.hits.push(`${host || 'api'} ${url.pathname}${url.search}`);
  if (host === 'i.pinimg.com') {
    const id = /\/fk\/(\d+)\.png$/.exec(url.pathname)?.[1] ?? '';
    if (id === GONE) { res.writeHead(404); res.end('gone'); return; }
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(pictureOf(id));
    return;
  }
  if (url.pathname === '/v5/oauth/token' && req.method === 'POST') {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    if (req.headers.authorization !== `Basic ${Buffer.from(`${APP_ID}:${APP_SECRET}`).toString('base64')}`) {
      return json(res, 401, { code: 2, message: 'Authentication failed.' });
    }
    if (form.get('grant_type') === 'authorization_code') {
      return form.get('code') === 'good-code' ? json(res, 200, tokens()) : json(res, 400, { code: 1, message: 'Invalid code' });
    }
    const presented = form.get('refresh_token') ?? '';
    fake.refreshesSeen.push(presented);
    if (form.get('grant_type') === 'refresh_token' && !fake.failRefresh && fake.refreshValid.delete(presented)) return json(res, 200, tokens());
    return json(res, 400, { code: 1, message: 'Invalid refresh token' });
  }
  if (fake.next !== null) {
    const status = fake.next;
    fake.next = null;
    if (status === 403) return json(res, 403, { code: 'PINNER_DATA_ACCESS_DENIED', message: 'Not allowed for this account' });
    if (status === 429) return json(res, 429, { code: 8, message: 'Rate limited' }, { 'x-ratelimit-reset': '42' });
    return json(res, status, { code: 1, message: 'nope' });
  }
  if (!fake.issued.has((req.headers.authorization ?? '').replace(/^Bearer /, ''))) return json(res, 401, { code: 2, message: 'Authentication failed.' });
  if (url.pathname === '/v5/user_account') return json(res, 200, { username: 'frost_board_maker', account_type: 'BUSINESS' });
  if (url.pathname === `/v5/boards/${BOARD}`) return json(res, 200, { id: BOARD, name: 'Frost palette', pin_count: fake.pins.length });
  if (url.pathname === `/v5/boards/${BOARD}/pins`) {
    const size = Math.min(250, Number(url.searchParams.get('page_size') ?? '25'));
    const offset = Number((url.searchParams.get('bookmark') ?? 'o0').slice(1));
    const items = fake.pins.slice(offset, offset + size).map(PIN);
    return json(res, 200, { items, bookmark: offset + size < fake.pins.length ? `o${offset + size}` : null });
  }
  const pin = /^\/v5\/pins\/(\d+)$/.exec(url.pathname);
  if (pin?.[1] !== undefined) return json(res, 200, PIN(pin[1]));
  return json(res, 404, { code: 3, message: 'not found' });
}

/* ── the app ── */

let app: FastifyInstance;
let unset: FastifyInstance;
let noFetch: FastifyInstance;
let owner: postgres.Sql;
let config: PinterestConfig;
const users: Record<'a' | 'b' | 'viewer' | 'outsider', string> = { a: '', b: '', viewer: '', outsider: '' };
const responses: string[] = [];

const auth = (user: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: user })}`, 'x-org-id': org });

async function call(method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>, user = users.a, org = ORG) {
  const res = await app.inject({ method, url, headers: auth(user, org), ...(payload === undefined ? {} : { payload }) });
  responses.push(res.body);
  return res;
}

async function connect(user = users.a): Promise<void> {
  const start = await call('GET', '/v1/pinterest/connect/start', undefined, user);
  const state = new URL((start.json() as { url: string }).url).searchParams.get('state') ?? '';
  const done = await call('POST', '/v1/pinterest/connect/callback', { code: 'good-code', state }, user);
  expect(done.statusCode, done.body).toBe(200);
}

async function newBoard(name: string): Promise<string> {
  const res = await call('POST', '/v1/reference-boards', { name });
  expect(res.statusCode, res.body).toBe(201);
  return (res.json() as { id: string }).id;
}

interface Page { pinterestBoard: { id: string; name: string; pinCount: number | null } | null; added: number; alreadyOnBoard: number; failed: { pinId: string; reason: string }[]; bookmark: string | null }

/** What the screen does: ask for a page, then the next, until Pinterest has no next bookmark. */
async function importWhole(board: string): Promise<{ pages: Page[]; added: number; alreadyOnBoard: number; failed: { pinId: string; reason: string }[] }> {
  const pages: Page[] = [];
  let bookmark: string | null = null;
  do {
    const res = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true, bookmark });
    expect(res.statusCode, res.body).toBe(200);
    const page = res.json() as Page;
    pages.push(page);
    bookmark = page.bookmark;
  } while (bookmark !== null && pages.length < 20);
  return {
    pages,
    added: pages.reduce((n, p) => n + p.added, 0),
    alreadyOnBoard: pages.reduce((n, p) => n + p.alreadyOnBoard, 0),
    failed: pages.flatMap((p) => p.failed),
  };
}

const boardPins = (board: string) => owner<{ pinterest_pin_id: string; pin_url: string; caption: string | null; storage_key: string; kind: string; consented: boolean }[]>`
  select i.pinterest_pin_id, i.pin_url, i.caption, f.storage_key, f.kind, i.pin_consented_at is not null as consented
  from reference_board_items i join org_files f on f.id = i.file_id
  where i.board_id = ${board}::uuid and i.pinterest_pin_id is not null`;

const imageHits = (): string[] => fake.hits.filter((h) => h.startsWith('i.pinimg.com ')).map((h) => /\/fk\/(\d+)\.png/.exec(h)?.[1] ?? '?');

beforeAll(async () => {
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fakeOrigin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  closeFake = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Board Co')`;
  for (const [who, org, role] of [['a', ORG, 'designer'], ['b', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['outsider', OTHER_ORG, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@pinterest-boards.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who]}::uuid, ${role})`;
  }

  const read = readPinterestConfig({
    PINTEREST_APP_ID: APP_ID, PINTEREST_APP_SECRET: APP_SECRET, PINTEREST_REDIRECT_URI: 'http://localhost:3000/api/pinterest/callback',
    PINTEREST_TOKEN_KEY: randomBytes(32).toString('base64'), PINTEREST_API_BASE: fakeOrigin, PINTEREST_OAUTH_URL: `${fakeOrigin}/oauth/`,
  });
  if (read.config === null) throw new Error('fake config did not read');
  config = read.config;
  const moodboards = { ...readMoodboardConfig({}), fetchTestOrigin: new URL(fakeOrigin) };
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 3, storage: TEST_STORAGE, moodboards, pinterest: read });
  unset = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, moodboards, pinterest: readPinterestConfig({}) });
  noFetch = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, moodboards: { ...moodboards, linkFetch: false }, pinterest: read });
  await Promise.all([app.ready(), unset.ready(), noFetch.ready()]);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await unset?.close();
  await noFetch?.close();
  await owner?.end({ timeout: 5 });
  await closeFake();
});

beforeEach(() => { fake.next = null; fake.failRefresh = false; });

describe('connecting', () => {
  it('exchanges the code with HTTP Basic auth, stores the tokens encrypted and shows the account', async () => {
    await connect();
    const [row] = await owner<{ access_token_enc: string; refresh_token_enc: string }[]>`
      select access_token_enc, refresh_token_enc from pinterest_connections where user_id = ${users.a}::uuid`;
    expect(row?.access_token_enc).toMatch(/^v1:/);
    for (const token of [...fake.issued, ...fake.refreshValid]) {
      expect(row?.access_token_enc).not.toContain(token);
      expect(row?.refresh_token_enc).not.toContain(token);
    }
    expect((await call('GET', '/v1/pinterest/status')).json()).toEqual({ connected: true, username: 'frost_board_maker', status: 'active' });
  });

  it('without the Pinterest settings the import and the status say the feature is not set up, and nothing is fetched', async () => {
    const board = await newBoard('Not set up');
    const h = { authorization: `Bearer ${unset.jwt.sign({ sub: users.a })}`, 'x-org-id': ORG };
    const status = await unset.inject({ method: 'GET', url: '/v1/pinterest/status', headers: h });
    expect(status.statusCode).toBe(404);
    expect(status.json()).toEqual({ error: 'pinterest connect is not set up on this server' });
    fake.hits = [];
    const res = await unset.inject({ method: 'POST', url: `/v1/reference-boards/${board}/pinterest/import`, headers: h, payload: { pinterestBoardId: BOARD, confirmRights: true } });
    expect(res.statusCode).toBe(404);
    expect(fake.hits).toEqual([]);
  });
});

describe('importing a whole Pinterest board', () => {
  it('pages through every pin by bookmark, copies each picture into storage with its canonical link, and counts the pins it could not copy', async () => {
    await connect();
    const board = await newBoard('Frost references');
    fake.hits = [];
    const run = await importWhole(board);

    // Every page asked for the page size and the bookmark the last page gave; the board itself read once.
    const pageCalls = fake.hits.filter((h) => h.startsWith(`api /v5/boards/${BOARD}/pins`));
    expect(pageCalls).toEqual([
      `api /v5/boards/${BOARD}/pins?page_size=${IMPORT_PAGE_SIZE}`,
      `api /v5/boards/${BOARD}/pins?page_size=${IMPORT_PAGE_SIZE}&bookmark=o25`,
      `api /v5/boards/${BOARD}/pins?page_size=${IMPORT_PAGE_SIZE}&bookmark=o50`,
    ]);
    expect(fake.hits.filter((h) => h === `api /v5/boards/${BOARD}`)).toHaveLength(1);
    expect(run.pages[0]?.pinterestBoard).toEqual({ id: BOARD, name: 'Frost palette', pinCount: 60 });
    expect(run.pages.slice(1).every((p) => p.pinterestBoard === null)).toBe(true);

    // The arithmetic: every listed pin was added or counted as failed, with its reason — none vanished.
    expect(run.added).toBe(58);
    expect(run.alreadyOnBoard).toBe(0);
    expect(run.failed.sort((x, y) => x.pinId.localeCompare(y.pinId))).toEqual([
      { pinId: NO_MEDIA, reason: 'no_image_found' },
      { pinId: GONE, reason: 'pin_unavailable' },
    ]);

    const rows = await boardPins(board);
    expect(rows).toHaveLength(58);
    const byPin = new Map(rows.map((r) => [r.pinterest_pin_id, r]));
    for (const id of fake.pins.filter((p) => p !== NO_MEDIA && p !== GONE)) {
      const row = byPin.get(id);
      expect(row, `pin ${id} is on the board`).toBeDefined();
      expect(row?.pin_url).toBe(`https://www.pinterest.com/pin/${id}/`);
      expect(row?.caption).toBe(`Frost pin ${id}`);
      expect(row?.kind).toBe('picture');
      expect(row?.consented).toBe(true);
    }
    // The picture is OURS now: the stored bytes are that pin's own picture.
    const sample = byPin.get(pinId(42));
    const kept = await storage.get(sample?.storage_key ?? '');
    expect(createHash('sha256').update(kept).digest('hex')).toBe(createHash('sha256').update(pictureOf(pinId(42))).digest('hex'));

    const [b] = await owner<{ pinterest_board_id: string | null; pinterest_board_name: string | null; imported: boolean }[]>`
      select pinterest_board_id, pinterest_board_name, pinterest_imported_at is not null as imported from reference_boards where id = ${board}::uuid`;
    expect(b).toEqual({ pinterest_board_id: BOARD, pinterest_board_name: 'Frost palette', imported: true });
    const listed = (await call('GET', '/v1/reference-boards')).json() as { boards: { id: string; pinterest: unknown; items: { pinterestPinId: string | null }[] }[] };
    const shown = listed.boards.find((x) => x.id === board);
    expect(shown?.pinterest).toMatchObject({ boardId: BOARD, name: 'Frost palette' });
    expect(shown?.items.filter((i) => i.pinterestPinId !== null)).toHaveLength(58);
  });

  it('a re-import adds only the pins that are new, and fetches no picture it already has', async () => {
    await connect();
    const board = await newBoard('Frost, again');
    await importWhole(board);
    const before = (await boardPins(board)).length;

    // Pinterest lists newest first: three pins arrive at the top of the board.
    const fresh = [pinId(101), pinId(102), pinId(103)];
    fake.pins = [...fresh, ...fake.pins];
    try {
      fake.hits = [];
      const again = await importWhole(board);
      expect(again.added).toBe(3);
      expect(again.alreadyOnBoard).toBe(58);
      expect(again.failed.map((f) => f.pinId).sort()).toEqual([NO_MEDIA, GONE].sort());
      // Pictures fetched: the three new pins, and the one whose picture failed before. Nothing already on the board.
      expect(imageHits().sort()).toEqual([...fresh, GONE].sort());
      const after = await boardPins(board);
      expect(after.length).toBe(before + 3);
      expect(new Set(after.map((r) => r.pinterest_pin_id)).size).toBe(after.length);
      for (const id of fresh) expect(after.some((r) => r.pinterest_pin_id === id), `new pin ${id} arrived`).toBe(true);
    } finally {
      fake.pins = fake.pins.filter((p) => !fresh.includes(p));
    }
  });

  it('two imports of the same page at once still put each pin on the board once', async () => {
    await connect();
    const board = await newBoard('Raced');
    const both = await Promise.all([0, 1].map(() => call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true })));
    for (const res of both) expect(res.statusCode, res.body).toBe(200);
    const pages = both.map((r) => r.json() as Page);
    // The first 25 pins hold both failing pins, so 23 can be copied: once, by whichever import ran first.
    expect(pages.map((p) => p.added).sort()).toEqual([0, 23]);
    expect(pages.map((p) => p.alreadyOnBoard).sort()).toEqual([0, 23]);
    const rows = await boardPins(board);
    expect(rows).toHaveLength(23);
    expect(new Set(rows.map((r) => r.pinterest_pin_id)).size).toBe(23);
  });

  it('refreshes an expired token mid-import, and the next refresh uses the refresh token the last one returned', async () => {
    await connect();
    const board = await newBoard('Refreshed');
    fake.refreshesSeen = [];
    for (let i = 0; i < 2; i += 1) {
      await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${users.a}::uuid`;
      const res = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true, bookmark: `o${25 * (i + 1)}` });
      expect(res.statusCode, res.body).toBe(200);
    }
    // The fake refuses a used refresh token, so two successes mean the second presented the NEW one.
    expect(fake.refreshesSeen).toHaveLength(2);
    expect(fake.refreshesSeen[0]).not.toBe(fake.refreshesSeen[1]);
  });

  it('403 PINNER_DATA_ACCESS_DENIED is its own state, adds nothing, is not retried and leaves the connection active', async () => {
    await connect();
    const board = await newBoard('Denied');
    fake.next = 403;
    fake.hits = [];
    const denied = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toEqual({ error: 'pinterest_access_denied' });
    expect(fake.hits.filter((h) => h.startsWith('api '))).toHaveLength(1);
    expect(await boardPins(board)).toHaveLength(0);
    const [b] = await owner<{ pinterest_board_id: string | null }[]>`select pinterest_board_id from reference_boards where id = ${board}::uuid`;
    expect(b?.pinterest_board_id).toBeNull();
    expect((await call('GET', '/v1/pinterest/status')).json()).toMatchObject({ status: 'active' });

    // The same on a later page: the pins page itself refused.
    fake.next = 403;
    const later = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true, bookmark: 'o25' });
    expect(later.json()).toEqual({ error: 'pinterest_access_denied' });
  });

  it('429 and 500 are their own states, and a failed refresh asks to reconnect', async () => {
    await connect();
    const board = await newBoard('Limited');
    fake.next = 429;
    const limited = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true });
    expect(limited.statusCode).toBe(429);
    expect((limited.json() as { error: string; resetAt: string | null }).error).toBe('pinterest_rate_limited');
    fake.next = 500;
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true })).json()).toEqual({ error: 'pinterest_unavailable' });
    await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${users.a}::uuid`;
    fake.failRefresh = true;
    const reconnect = await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true });
    expect(reconnect.statusCode).toBe(409);
    expect(reconnect.json()).toEqual({ error: 'pinterest_reconnect' });
  });

  it('refuses without the rights confirmation, with an unknown field, for a viewer, for another person\'s connection, and when fetching is switched off', async () => {
    await connect();
    const board = await newBoard('Refusals');
    fake.hits = [];
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD })).json()).toMatchObject({ error: 'rights_not_confirmed' });
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true, imageUrl: 'https://i.pinimg.com/x.png' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: 'abc', confirmRights: true })).statusCode).toBe(400);
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true }, users.viewer)).statusCode).toBe(403);
    await owner`delete from pinterest_connections where user_id = ${users.b}::uuid`;
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true }, users.b)).json()).toEqual({ error: 'pinterest_not_connected' });
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/import`, { pinterestBoardId: BOARD, confirmRights: true }, users.outsider, OTHER_ORG)).statusCode).toBe(404);
    const off = await noFetch.inject({
      method: 'POST', url: `/v1/reference-boards/${board}/pinterest/import`,
      headers: { authorization: `Bearer ${noFetch.jwt.sign({ sub: users.a })}`, 'x-org-id': ORG }, payload: { pinterestBoardId: BOARD, confirmRights: true },
    });
    expect(off.statusCode).toBe(404);
    expect(fake.hits).toEqual([]);
  });
});

describe('one pin', () => {
  it('is looked up through the API, copied once, and a second add is a duplicate that fetches nothing', async () => {
    await connect();
    const board = await newBoard('Single pins');
    fake.hits = [];
    const first = await call('POST', `/v1/reference-boards/${board}/pinterest/pin`, { pinId: pinId(5), confirmRights: true });
    expect(first.statusCode, first.body).toBe(201);
    expect(fake.hits).toEqual([`api /v5/pins/${pinId(5)}`, `i.pinimg.com /1200x/fk/${pinId(5)}.png`]);
    fake.hits = [];
    const again = await call('POST', `/v1/reference-boards/${board}/pinterest/pin`, { pinId: pinId(5), confirmRights: true });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ duplicate: true, itemId: (first.json() as { itemId: string }).itemId });
    expect(fake.hits).toEqual([]);
    expect((await call('POST', `/v1/reference-boards/${board}/pinterest/pin`, { pinId: NO_MEDIA, confirmRights: true })).json()).toEqual({ error: 'no_image_found' });
    expect((await boardPins(board)).map((r) => r.pinterest_pin_id)).toEqual([pinId(5)]);
  });
});

describe('his plan sheet', () => {
  const FULL = { madeFor: 'Lead actress', model: 'Long wool coat', fabric: 'Melton wool', lining: 'Silk', colour: 'Frost blue', features: 'Shawl collar, deep cuffs', origin: 'India' };

  it('is empty until saved, then written whole: a field left out is cleared, not kept', async () => {
    const board = await newBoard('Planned');
    expect((await call('GET', `/v1/reference-boards/${board}/plan`)).json()).toEqual({
      plan: { fields: { madeFor: null, model: null, fabric: null, lining: null, colour: null, features: null, origin: null }, name: null, prompt: null, savedAt: null },
    });
    const saved = await call('PUT', `/v1/reference-boards/${board}/plan`, { fields: FULL, name: ' Mood board 1 ', prompt: 'Costume design brief (planned on a mood board)' });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((saved.json() as { plan: { fields: unknown; name: string } }).plan).toMatchObject({ fields: FULL, name: 'Mood board 1' });
    const again = await call('PUT', `/v1/reference-boards/${board}/plan`, { fields: { madeFor: 'Lead actor', colour: '  ' } });
    expect((again.json() as { plan: unknown }).plan).toMatchObject({
      fields: { madeFor: 'Lead actor', model: null, fabric: null, lining: null, colour: null, features: null, origin: null }, name: null, prompt: null,
    });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from reference_board_plans where board_id = ${board}::uuid`;
    expect(n?.n).toBe(1);
  });

  it('refuses an unknown field, a field too long, a viewer, and another studio', async () => {
    const board = await newBoard('Plan refusals');
    expect((await call('PUT', `/v1/reference-boards/${board}/plan`, { fields: { era: '1940s' } })).statusCode).toBe(400);
    expect((await call('PUT', `/v1/reference-boards/${board}/plan`, { fields: { model: 'm'.repeat(201) } })).statusCode).toBe(400);
    expect((await call('PUT', `/v1/reference-boards/${board}/plan`, { prompt: 'p'.repeat(8001) })).statusCode).toBe(400);
    expect((await call('PUT', `/v1/reference-boards/${board}/plan`, { fields: FULL }, users.viewer)).statusCode).toBe(403);
    expect((await call('GET', `/v1/reference-boards/${board}/plan`, undefined, users.outsider, OTHER_ORG)).statusCode).toBe(404);
  });
});

describe('his generated images', () => {
  const saved = { provider: process.env['IMAGE_PROVIDER'], image: process.env['IMAGE_API_KEY'], openai: process.env['OPENAI_API_KEY'] };
  const restore = (): void => {
    for (const [name, value] of [['IMAGE_PROVIDER', saved.provider], ['IMAGE_API_KEY', saved.image], ['OPENAI_API_KEY', saved.openai]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  };

  it('with no image service set up, the list says so before anybody clicks, and a click keeps nothing', async () => {
    delete process.env['IMAGE_PROVIDER'];
    delete process.env['IMAGE_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      const board = await newBoard('No service');
      const list = (await call('GET', '/v1/reference-board-generations')).json() as { imageService: { ready: boolean; message: string | null } };
      expect(list.imageService).toEqual({ ready: false, fake: false, message: 'Image generation is not set up for this studio yet, so no picture can be generated.' });
      const res = await call('POST', `/v1/reference-boards/${board}/generations`, { prompt: 'A long wool coat, flat, front view.' });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ error: 'image_provider_unavailable' });
      const [n] = await owner<{ n: number }[]>`select count(*)::int as n from reference_board_generations where board_id = ${board}::uuid`;
      expect(n?.n).toBe(0);
    } finally {
      restore();
    }
  });

  it('draws from the prompt, keeps the receipt, names the model from the result, and Save to board adds it once', async () => {
    process.env['IMAGE_PROVIDER'] = 'fake';
    try {
      const board = await newBoard('Drawn');
      expect(((await call('GET', '/v1/reference-board-generations')).json() as { imageService: unknown }).imageService).toEqual({ ready: true, fake: true, message: null });
      expect((await call('POST', `/v1/reference-boards/${board}/generations`, { prompt: '   ' })).json()).toMatchObject({ error: 'nothing_to_draw' });
      const prompt = 'Costume design brief (planned on a mood board)\n\nGARMENT DETAILS\n- model: Long wool coat';
      const res = await call('POST', `/v1/reference-boards/${board}/generations`, { prompt });
      expect(res.statusCode, res.body).toBe(201);
      const g = (res.json() as { generation: { generationId: string; fileId: string; model: string; modelLabel: string; prompt: string; savedItemId: string | null; boardId: string } }).generation;
      expect(g).toMatchObject({ boardId: board, model: 'fake-image', modelLabel: 'the FAKE image provider (no model ran)', prompt, savedItemId: null });
      const [receipt] = await owner<{ model: string; prompt: string; brief_id: string | null }[]>`select model, prompt, brief_id from image_generations where id = ${g.generationId}::uuid`;
      expect(receipt).toEqual({ model: 'fake-image', prompt, brief_id: null });

      const list = (await call('GET', '/v1/reference-board-generations')).json() as { total: number; generations: { generationId: string; boardName: string }[] };
      expect(list.generations.find((x) => x.generationId === g.generationId)?.boardName).toBe('Drawn');
      // The total is counted, not the length of a capped list.
      const [all] = await owner<{ n: number }[]>`select count(*)::int as n from reference_board_generations where org_id = ${ORG}::uuid`;
      expect(list.total).toBe(all?.n);
      expect(list.total).toBeGreaterThan(0);

      const save = await call('POST', `/v1/reference-boards/${board}/generations/${g.generationId}/save`);
      expect(save.statusCode, save.body).toBe(201);
      const again = await call('POST', `/v1/reference-boards/${board}/generations/${g.generationId}/save`);
      expect(again.json()).toMatchObject({ duplicate: true, itemId: (save.json() as { itemId: string }).itemId });
      const boards = (await call('GET', '/v1/reference-boards')).json() as { boards: { id: string; items: { generationId: string | null; madeBy: string | null; kind: string }[] }[] };
      const items = boards.boards.find((b) => b.id === board)?.items ?? [];
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: 'image', generationId: g.generationId, madeBy: 'the FAKE image provider (no model ran)' });
      // Another board cannot save this board's picture.
      const other = await newBoard('Not drawn here');
      expect((await call('POST', `/v1/reference-boards/${other}/generations/${g.generationId}/save`)).statusCode).toBe(404);
    } finally {
      restore();
    }
  });
});

describe('secrets stay secret', () => {
  it('no response in this file carried a token', () => {
    expect(responses.length).toBeGreaterThan(20);
    const tokens = [...fake.issued, ...fake.refreshValid, ...fake.refreshesSeen].filter((t) => t !== '');
    expect(tokens.length).toBeGreaterThan(0);
    for (const body of responses) for (const token of tokens) expect(body).not.toContain(token);
  });

  it('a captured log of a connect, a refresh and a whole import holds no token and no picture address', async () => {
    const lines: string[] = [];
    const logged = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
      logger: { stream: { write: (line: string) => { lines.push(line); } } },
      moodboards: { ...readMoodboardConfig({}), fetchTestOrigin: new URL(fakeOrigin) }, pinterest: { config, missing: [] },
    });
    try {
      const h = { authorization: `Bearer ${logged.jwt.sign({ sub: users.a })}`, 'x-org-id': ORG };
      const start = await logged.inject({ method: 'GET', url: '/v1/pinterest/connect/start', headers: h });
      const state = new URL((start.json() as { url: string }).url).searchParams.get('state');
      await logged.inject({ method: 'POST', url: '/v1/pinterest/connect/callback', headers: h, payload: { code: 'good-code', state } });
      await owner`update pinterest_connections set access_expires_at = now() - interval '1 minute' where user_id = ${users.a}::uuid`;
      const made = await logged.inject({ method: 'POST', url: '/v1/reference-boards', headers: h, payload: { name: 'Logged import' } });
      const board = (made.json() as { id: string }).id;
      let bookmark: string | null = null;
      let pages = 0;
      do {
        const res: { statusCode: number; body: string; json: () => unknown } = await logged.inject({ method: 'POST', url: `/v1/reference-boards/${board}/pinterest/import`, headers: h, payload: { pinterestBoardId: BOARD, confirmRights: true, bookmark } });
        expect(res.statusCode, res.body).toBe(200);
        bookmark = (res.json() as Page).bookmark;
        pages += 1;
      } while (bookmark !== null && pages < 10);
    } finally {
      await logged.close();
    }
    expect(lines.some((l) => l.includes('pinterest board import page'))).toBe(true);
    const tokens = [...fake.issued, ...fake.refreshValid, ...fake.refreshesSeen].filter((t) => t !== '');
    for (const line of lines) {
      for (const token of tokens) expect(line).not.toContain(token);
      expect(line).not.toContain('i.pinimg.com/1200x');
    }
  });
});
