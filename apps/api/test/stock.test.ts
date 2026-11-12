/**
 * Stock photos (Pexels) against a LOCAL FAKE: the fake requires the key,
 * sends rate-limit headers on successful answers only (as Pexels does), and
 * can be told to answer the next call 429 or 500. Originals are served as
 * images.pexels.com through the importer's test origin.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { readStockConfig, resetStockRateMemory, StockConfigError } from '../src/moodboards/stock.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd';
const KEY = 'fake-pexels-key-0123456789';

const fake = { next: null as null | 429 | 500, hits: [] as string[] };
let origin = '';
let close: () => Promise<void> = async () => {};

const photo = (id: number) => ({
  id, width: 4000, height: 6000, alt: `Brown wool coat ${id}`,
  url: `https://www.pexels.com/photo/brown-wool-coat-${id}/`,
  photographer: 'Ana Photographer', photographer_url: 'https://www.pexels.com/@ana-photographer',
  src: {
    original: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.png`,
    medium: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.png?h=350`,
  },
});

function handler(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://fake');
  const host = String(req.headers['x-original-host'] ?? '');
  fake.hits.push(`${host || 'api'} ${url.pathname}`);
  if (host === 'images.pexels.com') {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(png(5, 5, [100, 80, url.pathname.length % 255]));
    return;
  }
  const json = (status: number, body: unknown, headers: Record<string, string> = {}): void => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== KEY) return json(401, { error: 'unauthorized' });
  if (fake.next !== null) { const s = fake.next; fake.next = null; return json(s, { error: 'nope' }); }
  const limits = { 'x-ratelimit-limit': '200', 'x-ratelimit-remaining': '150', 'x-ratelimit-reset': '1792800000' };
  if (url.pathname === '/v1/search') {
    if (url.searchParams.get('query') === 'nothing at all') return json(200, { page: 1, per_page: 30, total_results: 0, photos: [] }, limits);
    return json(200, { page: 1, per_page: Number(url.searchParams.get('per_page')), total_results: 2, photos: [photo(501), photo(502)], next_page: 'https://api.pexels.com/v1/search?page=2' }, limits);
  }
  const one = /^\/v1\/photos\/(\d+)$/.exec(url.pathname);
  if (one?.[1] !== undefined) return json(200, photo(Number(one[1])), limits);
  return json(404, { error: 'not found' });
}

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let boardId = '';
const responses: string[] = [];
const logLines: string[] = [];

async function call(method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) {
  const res = await app.inject({
    method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG },
    ...(payload === undefined ? {} : { payload }),
  });
  responses.push(res.body);
  return res;
}

beforeAll(async () => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Stock Co')`;
  userId = (await owner<{ id: string }[]>`insert into users (email) values ('stock@test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Stock') returning id`)[0]?.id ?? '';
  const characterId = (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  boardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Stock board', ${userId}::uuid) returning id`)[0]?.id ?? '';
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    logger: { stream: { write: (line: string) => { logLines.push(line); } } },
    moodboards: { ...readMoodboardConfig({}), fetchTestOrigin: new URL(origin) },
    stock: { apiKey: KEY, apiBase: origin },
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await close();
});

beforeEach(() => { fake.next = null; });

describe('search', () => {
  it('asks Pexels for 30 a page and answers with the credit and both links, never the original address', async () => {
    fake.hits = [];
    const res = await call('GET', '/v1/stock/search?q=wool%20coat');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { photos: Record<string, unknown>[]; hasMore: boolean };
    expect(body.hasMore).toBe(true);
    expect(body.photos[0]).toEqual({
      id: '501', alt: 'Brown wool coat 501', photographer: 'Ana Photographer',
      photographerUrl: 'https://www.pexels.com/@ana-photographer', pexelsUrl: 'https://www.pexels.com/photo/brown-wool-coat-501/',
      width: 4000, height: 6000, imageUrl: 'https://images.pexels.com/photos/501/pexels-photo-501.png?h=350',
    });
    expect(fake.hits).toEqual(['api /v1/search']);
  });

  it('refuses a query under 2 or over 100 characters', async () => {
    expect((await call('GET', '/v1/stock/search?q=a')).statusCode).toBe(400);
    expect((await call('GET', `/v1/stock/search?q=${'x'.repeat(101)}`)).statusCode).toBe(400);
  });

  it('a 429 is stock_rate_limited, with the reset time remembered from the last success', async () => {
    resetStockRateMemory();
    fake.next = 429;
    const before = await call('GET', '/v1/stock/search?q=velvet');
    expect(before.json()).toEqual({ error: 'stock_rate_limited', resetAt: null });
    await call('GET', '/v1/stock/search?q=velvet');
    fake.next = 429;
    const after = await call('GET', '/v1/stock/search?q=velvet');
    expect(after.statusCode).toBe(429);
    expect((after.json() as { resetAt: string }).resetAt).toBe(new Date(1792800000 * 1000).toISOString());
  });

  it('a 5xx or no answer is 502 stock_unavailable', async () => {
    fake.next = 500;
    const res = await call('GET', '/v1/stock/search?q=linen');
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'stock_unavailable' });
  });
});

describe('adding a photo', () => {
  it('looks the photo up by id, downloads the original from images.pexels.com, and stores the credit', async () => {
    fake.hits = [];
    const res = await call('POST', `/v1/moodboards/${boardId}/images/from-stock?projectId=${projectId}`, { photoId: '502', category: 'fabric' });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ image: {
      sourceKind: 'stock', sourceUrl: 'https://www.pexels.com/photo/brown-wool-coat-502/', sourceTitle: 'Brown wool coat 502',
      sourceAuthor: 'Ana Photographer', sourceAuthorUrl: 'https://www.pexels.com/@ana-photographer', category: 'fabric',
    } });
    expect(fake.hits).toEqual(['api /v1/photos/502', 'images.pexels.com /photos/502/pexels-photo-502.png']);
    const [row] = await owner<{ rights_confirmed_by: string | null }[]>`
      select rights_confirmed_by from moodboard_images where moodboard_id = ${boardId}::uuid and source_kind = 'stock'`;
    expect(row?.rights_confirmed_by).toBeNull();
    const again = await call('POST', `/v1/moodboards/${boardId}/images/from-stock?projectId=${projectId}`, { photoId: '502' });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ duplicate: true });
  });

  it('ignores nothing from the client: an address in the body is an unknown field', async () => {
    const res = await call('POST', `/v1/moodboards/${boardId}/images/from-stock?projectId=${projectId}`,
      { photoId: '501', url: 'https://images.pexels.com/photos/9/evil.png' });
    expect(res.statusCode).toBe(400);
    expect(res.body).toContain('unknown field');
  });
});

describe('the key', () => {
  it('appears in no response and no log line', () => {
    expect(responses.length).toBeGreaterThan(5);
    expect(logLines.length).toBeGreaterThan(0);
    for (const text of [...responses, ...logLines]) expect(text).not.toContain(KEY);
  });
});

describe('readStockConfig', () => {
  it('is off without a key; refuses a test base in production', () => {
    expect(readStockConfig({})).toBeNull();
    expect(readStockConfig({ PEXELS_API_KEY: 'k' })).toEqual({ apiKey: 'k', apiBase: 'https://api.pexels.com' });
    expect(() => readStockConfig({ PEXELS_API_KEY: 'k', PEXELS_API_BASE: 'http://127.0.0.1:1', NODE_ENV: 'production' })).toThrow(StockConfigError);
  });
});
