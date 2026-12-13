/**
 * POST /v1/moodboards/:id/images/from-link — the route around the importer.
 *
 * Real Postgres, real MinIO, real HTTP to a local server standing in for
 * Pinterest through the test origin. Every failure is asserted to store
 * nothing: no row, and (for the happy path) the object is where the derived
 * key says.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { ImportLimiter } from '../src/moodboards/link-import/limiter.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { pinPage, png, startFake, type FakeServer } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '1e1e1e1e-1e1e-4e1e-8e1e-1e1e1e1e1e1e';
const OTHER_ORG = '2f2f2f2f-2f2f-4f2f-8f2f-2f2f2f2f2f2f';

const IMAGE = png(6, 6, [10, 120, 200]);
const IMAGE_2 = png(6, 6, [200, 120, 10]);
const IMAGE_3 = png(6, 6, [90, 90, 90]);

let app: FastifyInstance;
let off: FastifyInstance;
let owner: postgres.Sql;
let fake: FakeServer;
let userId = '';
let otherUserId = '';
let projectId = '';
let otherProjectId = '';
let boardId = '';

const auth = (as: 'me' | 'other' = 'me', server: FastifyInstance = app) => ({
  authorization: `Bearer ${server.jwt.sign({ sub: as === 'me' ? userId : otherUserId })}`,
  'x-org-id': as === 'me' ? ORG : OTHER_ORG,
});

const importLink = (payload: Record<string, unknown>, opts: { server?: FastifyInstance; board?: string; project?: string; as?: 'me' | 'other' } = {}) => {
  const server = opts.server ?? app;
  return server.inject({
    method: 'POST',
    url: `/v1/moodboards/${opts.board ?? boardId}/images/from-link?projectId=${opts.project ?? projectId}`,
    headers: auth(opts.as ?? 'me', server),
    payload,
  });
};

async function rowCount(): Promise<number> {
  const [row] = await owner<{ n: number }[]>`
    select count(*)::int as n from moodboard_images where moodboard_id = ${boardId}::uuid`;
  return row?.n ?? -1;
}

beforeAll(async () => {
  fake = await startFake((host, path) => {
    if (host === 'www.pinterest.com' && path === '/pin/1001/') {
      return { body: pinPage({ image: 'https://i.pinimg.com/736x/aa/bb/one.png', title: 'Striped collar dress', author: 'Costume Maker' }) };
    }
    if (host === 'www.pinterest.com' && path === '/pin/1002/') return { body: pinPage({ title: 'No picture' }) };
    if (host === 'www.pinterest.com' && path === '/pin/1003/') return { body: pinPage({ image: 'https://i.pinimg.com/originals/cc/two.png' }) };
    if (host === 'www.pinterest.com' && path === '/pin/1004/') return { body: pinPage({ image: 'https://i.pinimg.com/originals/cc/html.png' }) };
    if (host === 'www.pinterest.com' && path === '/pin/1005/') return { status: 503 };
    if (host === 'pin.it' && path === '/Short1') {
      return { status: 308, headers: { location: 'https://api.pinterest.com/url_shortener/Short1/redirect/' } };
    }
    if (host === 'api.pinterest.com' && path === '/url_shortener/Short1/redirect/') {
      return { status: 302, headers: { location: 'https://www.pinterest.com/pin/1003/' } };
    }
    if (host === 'i.pinimg.com' && path === '/originals/aa/bb/one.png') return { body: IMAGE };
    if (host === 'i.pinimg.com' && path === '/originals/cc/two.png') return { body: IMAGE_2 };
    if (host === 'i.pinimg.com' && path === '/originals/cc/html.png') return { body: '<html></html>' };
    if (host === 'i.pinimg.com' && path === '/originals/dd/three.png') return { body: IMAGE_3 };
    return undefined;
  });

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  for (const [org, name] of [[ORG, 'Import Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('importer@test') returning id`;
  userId = u?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere@test') returning id`;
  otherUserId = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'owner')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Imports') returning id`;
  projectId = p?.id ?? '';
  const [p2] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Second') returning id`;
  otherProjectId = p2?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`;
  const [b] = await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${c?.id ?? ''}::uuid, 'Imports board', ${userId}::uuid) returning id`;
  boardId = b?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    moodboards: { ...readMoodboardConfig({}), linkFetch: true, fetchTestOrigin: fake.origin },
  });
  off = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
    moodboards: { ...readMoodboardConfig({}), linkFetch: false, fetchTestOrigin: fake.origin },
  });
  await app.ready();
  await off.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await off?.close();
  await owner?.end({ timeout: 5 });
  await fake?.close();
});

/*
 * THE LINK IMPORT IS GONE. Reading a pin's page to take its picture is the
 * scraping Pinterest's guidelines ban, and keeping it is the storing they ban
 * (src/moodboards/pinterest-policy.ts). What is asserted is what became
 * impossible: a row, a stored picture, and any request to Pinterest.
 */
describe('the Pinterest link import', () => {
  it('capabilities report linkFetch false, whatever the switch says', async () => {
    const on = await app.inject({ method: 'GET', url: '/v1/moodboards/capabilities', headers: auth() });
    expect(on.json()).toMatchObject({ linkFetch: false, pinterestConnect: false });
    const offAnswer = await off.inject({ method: 'GET', url: '/v1/moodboards/capabilities', headers: auth('me', off) });
    expect(offAnswer.json()).toMatchObject({ linkFetch: false });
  });

  it('a pin link with the rights confirmed answers 410, stores nothing and fetches nothing', async () => {
    fake.hits.length = 0;
    for (const text of ['https://www.pinterest.com/pin/1001/', 'https://pin.it/Short1', 'https://i.pinimg.com/originals/cc/two.png']) {
      const res = await importLink({ text, confirmRights: true });
      expect(res.statusCode, res.body).toBe(410);
      expect(res.json()).toMatchObject({ error: 'pinterest_not_copied' });
    }
    const switchedOff = await importLink({ text: 'https://www.pinterest.com/pin/1001/', confirmRights: true }, { server: off });
    expect(switchedOff.statusCode).toBe(410);
    expect(await rowCount()).toBe(0);
    expect(fake.hits).toEqual([]);
  });
});

describe('the per-org limit (the limiter on its own)', () => {
  it('one at a time: a second start while one runs is refused, and released afterwards', () => {
    const limiter = new ImportLimiter();
    const first = limiter.tryStart(ORG);
    expect(first.ok).toBe(true);
    expect(limiter.tryStart(ORG).ok).toBe(false);
    expect(limiter.tryStart(OTHER_ORG).ok).toBe(true);
    if (first.ok) first.release();
    expect(limiter.tryStart(ORG).ok).toBe(true);
  });

  it('the window slides: the 21st start is allowed once the first is ten minutes old', () => {
    let now = 0;
    const limiter = new ImportLimiter(() => now);
    for (let i = 0; i < 20; i += 1) {
      const s = limiter.tryStart(ORG);
      if (s.ok) s.release();
      now += 1000;
    }
    expect(limiter.tryStart(ORG).ok).toBe(false);
    now = 10 * 60 * 1000 + 1;
    expect(limiter.tryStart(ORG).ok).toBe(true);
  });
});
