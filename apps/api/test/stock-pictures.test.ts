/**
 * UPDATE 5 · PROMPT 10e — stock pictures for the Image workspace (D16).
 *
 * Against a LOCAL FAKE of both sources: Pexels (its search, a photo by id,
 * images.pexels.com) and Freepik's Magnific API (search, a resource by
 * `filters[ids]`, its download address on downloadscdn<N>.freepik.com). Each
 * insists on its key. Pinned:
 *   - the sources answer names Envato as not offered, "Not available";
 *   - a search answers in one shape whichever the source, and asks Freepik
 *     for photos only;
 *   - a pick is COPIED into the studio's files with its licence — the page it
 *     came from, the licence's name and address, and whose it is;
 *   - a premium Freepik picture is refused, and nothing is kept; a download
 *     address on a host that is not Freepik's is refused;
 *   - removing the file removes its licence with it.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { PEXELS_LICENCE_URL } from '../src/routes/stock-pictures.js';
import { FreepikConfigError, readFreepikConfig } from '../src/stock/freepik.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';
const PEXELS_KEY = 'fake-pexels-key-0123456789';
const FREEPIK_KEY = 'fake-freepik-key-0123456789';

const hits: string[] = [];
let origin = '';
let close: () => Promise<void> = async () => {};

const pexelsPhoto = (id: number) => ({
  id, width: 3000, height: 4000, alt: `Velvet waistcoat ${id}`,
  url: `https://www.pexels.com/photo/velvet-waistcoat-${id}/`,
  photographer: 'Ravi Lens', photographer_url: 'https://www.pexels.com/@ravi-lens',
  src: { original: `https://images.pexels.com/photos/${id}/original.png`, medium: `https://images.pexels.com/photos/${id}/medium.png` },
});
const freepikResource = (id: number) => ({
  id, title: `Silk saree drape ${id}`, url: `https://www.freepik.com/free-photo/silk-saree-drape_${id}.htm`,
  licenses: [{ type: 'freemium', url: `https://www.freepik.com/profile/license/pdf/${id}?lang=en` }],
  image: { type: 'photo', orientation: 'vertical', source: { url: `https://img.freepik.com/free-photo/${id}.jpg`, key: 'large', size: '626x417' } },
  author: { id: 9, name: 'Meera Frames', slug: 'meera' },
});

function handler(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? '/', 'http://fake');
  const host = String(req.headers['x-original-host'] ?? '');
  hits.push(`${host || 'api'} ${url.pathname}${url.search}`);
  if (host === 'images.pexels.com' || /^downloadscdn\d+\.freepik\.com$/.test(host)) {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(png(6, 6, [120, 40, url.pathname.length % 255]));
    return;
  }
  const json = (status: number, body: unknown): void => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (url.pathname.startsWith('/v1/resources')) {
    if (req.headers['x-magnific-api-key'] !== FREEPIK_KEY) return json(401, { message: 'no key' });
    const download = /^\/v1\/resources\/(\d+)\/download$/.exec(url.pathname);
    if (download?.[1] !== undefined) {
      if (download[1] === '403') return json(403, { message: 'premium' });
      const cdn = download[1] === '666' ? 'evil.example' : 'downloadscdn5.freepik.com';
      return json(200, { data: { filename: `photo-${download[1]}.jpg`, url: `https://${cdn}/d/${download[1]}/photo.jpg` } });
    }
    const ids = url.searchParams.get('filters[ids]');
    if (ids !== null) return json(200, { data: [freepikResource(Number(ids))], meta: { current_page: 1, last_page: 1, total: 1 } });
    return json(200, { data: [freepikResource(901), freepikResource(902)], meta: { current_page: 1, last_page: 3, total: 61 } });
  }
  if (req.headers['authorization'] !== PEXELS_KEY) return json(401, { error: 'no key' });
  if (url.pathname === '/v1/search') return json(200, { page: 1, per_page: 30, total_results: 2, next_page: null, photos: [pexelsPhoto(501), pexelsPhoto(502)] });
  const one = /^\/v1\/photos\/(\d+)$/.exec(url.pathname);
  if (one?.[1] !== undefined) return json(200, pexelsPhoto(Number(one[1])));
  return json(404, { error: 'not found' });
}

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';

const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG }, ...(payload === undefined ? {} : { payload }),
});
const licences = async (): Promise<number> => ((await owner<{ n: number }[]>`select count(*)::int as n from stock_licences where org_id = ${ORG}`)[0]?.n ?? 0);

beforeAll(async () => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Stock Pictures Co')`;
  userId = (await owner<{ id: string }[]>`insert into users (email) values ('stock-pictures@test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    moodboards: { ...readMoodboardConfig({}), fetchTestOrigin: new URL(origin) },
    stock: { apiKey: PEXELS_KEY, apiBase: origin },
    freepik: { apiKey: FREEPIK_KEY, apiBase: origin },
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await close();
});

describe('the sources and the search', () => {
  it('offers Pexels and Freepik, and lists Envato as not available', async () => {
    expect((await call('GET', '/v1/stock/pictures/sources')).json()).toEqual({ sources: [
      { key: 'pexels', name: 'Pexels', offered: true },
      { key: 'freepik', name: 'Freepik', offered: true },
      { key: 'envato', name: 'Envato', offered: false, why: 'Not available' },
    ] });
  });

  it('answers Pexels and Freepik in one shape, and asks Freepik for photos only', async () => {
    const pexels = (await call('GET', '/v1/stock/pictures/search?source=pexels&q=waistcoat')).json() as { results: Record<string, unknown>[] };
    expect(pexels.results[0]).toEqual({
      source: 'pexels', id: '501', title: 'Velvet waistcoat 501', author: 'Ravi Lens',
      pageUrl: 'https://www.pexels.com/photo/velvet-waistcoat-501/', previewUrl: 'https://images.pexels.com/photos/501/medium.png', licence: 'Pexels licence',
    });
    hits.length = 0;
    const freepik = (await call('GET', '/v1/stock/pictures/search?source=freepik&q=saree')).json() as { results: Record<string, unknown>[]; hasMore: boolean };
    expect(freepik.hasMore).toBe(true);
    expect(freepik.results[0]).toEqual({
      source: 'freepik', id: '901', title: 'Silk saree drape 901', author: 'Meera Frames',
      pageUrl: 'https://www.freepik.com/free-photo/silk-saree-drape_901.htm', previewUrl: 'https://img.freepik.com/free-photo/901.jpg', licence: 'Freepik freemium licence',
    });
    expect(hits.some((h) => h.includes('filters[content_type][photo]=1'))).toBe(true);
  });

  it('refuses an unknown source and a short query', async () => {
    expect((await call('GET', '/v1/stock/pictures/search?source=envato&q=coat')).statusCode).toBe(400);
    expect((await call('GET', '/v1/stock/pictures/search?source=pexels&q=a')).statusCode).toBe(400);
  });
});

describe('keeping a stock picture', () => {
  it('copies a Pexels photo into the studio’s files with its licence, the photographer and the page', async () => {
    const r = await call('POST', '/v1/stock/pictures', { source: 'pexels', id: '501' });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { file: { id: string; contentType: string }; licence: Record<string, unknown> };
    expect(body.file.contentType).toBe('image/png');
    expect(body.licence).toEqual({
      source: 'pexels', sourceId: '501', pageUrl: 'https://www.pexels.com/photo/velvet-waistcoat-501/', licenceName: 'Pexels licence',
      licenceUrl: PEXELS_LICENCE_URL, author: 'Ravi Lens', authorUrl: 'https://www.pexels.com/@ravi-lens',
    });
    const [file] = await owner<{ kind: string; content_type: string }[]>`select kind, content_type from org_files where id = ${body.file.id}::uuid`;
    expect(file).toEqual({ kind: 'picture', content_type: 'image/png' });
    expect((await call('GET', `/v1/stock/licences/${body.file.id}`)).json()).toEqual({ licence: body.licence });
  });

  it('copies a Freepik photo from its download host, with its licence document and author', async () => {
    const r = await call('POST', '/v1/stock/pictures', { source: 'freepik', id: '901' });
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { licence: Record<string, unknown> }).licence).toEqual({
      source: 'freepik', sourceId: '901', pageUrl: 'https://www.freepik.com/free-photo/silk-saree-drape_901.htm',
      licenceName: 'Freepik freemium licence', licenceUrl: 'https://www.freepik.com/profile/license/pdf/901?lang=en', author: 'Meera Frames', authorUrl: null,
    });
  });

  it('refuses a premium Freepik picture, and keeps nothing', async () => {
    const before = await licences();
    const r = await call('POST', '/v1/stock/pictures', { source: 'freepik', id: '403' });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toMatchObject({ error: 'stock_premium' });
    expect(await licences()).toBe(before);
  });

  it('refuses a download address that is not on Freepik’s own hosts', async () => {
    const before = await licences();
    expect((await call('POST', '/v1/stock/pictures', { source: 'freepik', id: '666' })).statusCode).toBe(502);
    expect(await licences()).toBe(before);
  });

  it('removing the file removes its licence with it', async () => {
    const made = (await call('POST', '/v1/stock/pictures', { source: 'pexels', id: '502' })).json() as { file: { id: string } };
    const before = await licences();
    expect((await call('DELETE', `/v1/files/${made.file.id}`)).statusCode).toBe(204);
    expect(await licences()).toBe(before - 1);
  });
});

describe('the Freepik configuration', () => {
  it('is off without a key, and refuses a test address under production', () => {
    expect(readFreepikConfig({})).toBeNull();
    expect(readFreepikConfig({ FREEPIK_API_KEY: 'k' })).toEqual({ apiKey: 'k', apiBase: 'https://api.magnific.com' });
    expect(() => readFreepikConfig({ FREEPIK_API_KEY: 'k', FREEPIK_API_BASE: 'http://localhost:1', NODE_ENV: 'production' })).toThrow(FreepikConfigError);
  });
});
