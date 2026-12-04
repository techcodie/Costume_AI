/**
 * "MY SELECTED MOVIE MERCHANDISE" (0162): a person's picks from the studio's
 * merchandise designs, over HTTP, each read back from the rows. A pick is the
 * person's own; picking twice changes nothing; another studio's design is not
 * found; a design removed takes its picks with it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';
const OTHER = 'd8d8d8d8-d8d8-4d8d-8d8d-d8d8d8d8d8d8';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<'me' | 'colleague' | 'other', string> = { me: '', colleague: '', other: '' };
const ids: Record<string, string> = {};

const call = (who: keyof typeof users, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': who === 'other' ? OTHER : ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Picks Studio')`;
  for (const who of ['me', 'colleague', 'other'] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email) values (${`picks-${who}@test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${who === 'other' ? OTHER : ORG}, ${users[who]}::uuid, 'designer')`;
  }
  const design = async (org: string, name: string, who: string) => {
    const p = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${org}, ${`${name} film`}) returning id`);
    const c = await one(owner<{ id: string }[]>`insert into merchandise_collections (org_id, project_id, name, created_by) values (${org}, ${p}, 'Launch', ${who}::uuid) returning id`);
    const pr = await one(owner<{ id: string }[]>`insert into merchandise_products (org_id, collection_id, product_type, name, created_by) values (${org}, ${c}, 'tshirt', 'Crew tee', ${who}::uuid) returning id`);
    return one(owner<{ id: string }[]>`insert into merchandise_designs (org_id, product_id, name, created_by) values (${org}, ${pr}, ${name}, ${who}::uuid) returning id`);
  };
  ids['frost'] = await design(ORG, 'Frost tee', users.me);
  ids['meridian'] = await design(ORG, 'Meridian tee', users.me);
  ids['theirs'] = await design(OTHER, 'Their tee', users.other);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('my selected movie merchandise', () => {
  it('picks a design, newest first; picking it again changes nothing', async () => {
    expect((await call('me', 'POST', '/v1/merchandise/picks', { designId: ids['frost'] })).statusCode).toBe(201);
    expect((await call('me', 'POST', '/v1/merchandise/picks', { designId: ids['meridian'] })).statusCode).toBe(201);
    const again = await call('me', 'POST', '/v1/merchandise/picks', { designId: ids['frost'] });
    expect(again.statusCode).toBe(200);
    const r = await call('me', 'GET', '/v1/merchandise/picks');
    expect((r.json() as { picks: { designId: string }[] }).picks.map((p) => p.designId)).toEqual([ids['meridian'], ids['frost']]);
    expect(await owner`select design_id from merch_picks where user_id = ${users.me}::uuid`).toHaveLength(2);
  });

  it('a pick is the person’s own: a colleague’s list is theirs', async () => {
    const r = await call('colleague', 'GET', '/v1/merchandise/picks');
    expect((r.json() as { picks: unknown[] }).picks).toEqual([]);
  });

  it('refuses what is not a design of this studio, with a sentence', async () => {
    const theirs = await call('me', 'POST', '/v1/merchandise/picks', { designId: ids['theirs'] });
    expect(theirs.statusCode).toBe(404);
    expect((theirs.json() as { error: string }).error).toContain('no such design');
    for (const [body, words] of [[{ designId: 'Frost tee' }, 'design’s id'], [{ designId: ids['frost'], price: 1 }, 'unknown field'], [{}, 'design’s id']] as const) {
      const r = await call('me', 'POST', '/v1/merchandise/picks', body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect((r.json() as { error: string }).error).toContain(words);
    }
  });

  it('unpicks a design; unpicking it again says it is not picked', async () => {
    expect((await call('me', 'DELETE', `/v1/merchandise/picks/${ids['meridian'] ?? ''}`)).statusCode).toBe(200);
    expect((await call('me', 'DELETE', `/v1/merchandise/picks/${ids['meridian'] ?? ''}`)).statusCode).toBe(404);
    const r = await call('me', 'GET', '/v1/merchandise/picks');
    expect((r.json() as { picks: { designId: string }[] }).picks.map((p) => p.designId)).toEqual([ids['frost']]);
  });

  it('a design removed takes its picks with it', async () => {
    await owner`delete from merchandise_designs where id = ${ids['frost'] ?? ''}::uuid`;
    const r = await call('me', 'GET', '/v1/merchandise/picks');
    expect((r.json() as { picks: unknown[] }).picks).toEqual([]);
  });
});
