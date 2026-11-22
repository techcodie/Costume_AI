/**
 * UPDATE 5 · PROMPT 13f — Size Universe's read of every character's sizes.
 *
 * Pinned here:
 *   - every character of every production is listed, measured or not, each
 *     with its production, so the page can link it and filter by production;
 *   - a character with no measurements is `measured: false` with no sizes —
 *     nothing is filled in;
 *   - one production can be asked for alone; another organisation's is 404,
 *     and another organisation sees none of these characters.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids: Record<string, string> = {};
const get = (who: string, path: string, org: string) => app.inject({
  method: 'GET', url: path, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org },
});

interface Cast {
  productions: { id: string; title: string }[];
  characters: { id: string; name: string; projectId: string; measured: boolean; heightCm: number | null; chestCm: number | null; shoeSize: string | null }[];
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Sizes Co'], [OTHER, 'Elsewhere Co']] as const) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@sizes.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const [a] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Monsoon Film') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into projects (org_id, title, created_at) values (${ORG}, 'Quiet Reel', now() + interval '1 minute') returning id`;
  ids['film'] = a?.id ?? '';
  ids['reel'] = b?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count) values (${ORG}, ${ids['film'] ?? ''}, 'VESNA', 'Vesna', 9) returning id`;
  const [d] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count) values (${ORG}, ${ids['film'] ?? ''}, 'DRAGUTIN', 'Dragutin', 3) returning id`;
  const [q] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids['reel'] ?? ''}, 'VESNA', 'Vesna') returning id`;
  ids['vesna'] = v?.id ?? '';
  ids['dragutin'] = d?.id ?? '';
  ids['reelVesna'] = q?.id ?? '';
  await owner`insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, shoe_size)
    values (${ORG}, ${ids['film'] ?? ''}, ${ids['vesna'] ?? ''}, 168.5, 88, '38 EU')`;
  const [o] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`;
  await owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${OTHER}, ${o?.id ?? ''}, 'NOBODY', 'Nobody')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('GET /v1/size-universe/cast', () => {
  it('a projectId — which the web proxy adds to every request — does not narrow the list', async () => {
    const r = await get('designer', `/v1/size-universe/cast?projectId=${ids['reel'] ?? ''}`, ORG);
    expect(r.statusCode).toBe(200);
    expect((r.json() as Cast).characters).toHaveLength(3);
  });

  it('lists every character of every production, measured or not, with nothing filled in', async () => {
    const r = await get('designer', '/v1/size-universe/cast', ORG);
    expect(r.statusCode, r.body).toBe(200);
    const cast = r.json() as Cast;
    expect(cast.productions.map((p) => p.id)).toEqual([ids['film'], ids['reel']]);
    expect(cast.characters.map((c) => c.id)).toEqual([ids['vesna'], ids['dragutin'], ids['reelVesna']]);
    expect(cast.characters.find((c) => c.id === ids['vesna'])).toMatchObject({ measured: true, heightCm: 168.5, chestCm: 88, shoeSize: '38 EU', projectId: ids['film'] });
    expect(cast.characters.find((c) => c.id === ids['dragutin'])).toMatchObject({ measured: false, heightCm: null, chestCm: null, shoeSize: null });
  });

  it('answers one production alone', async () => {
    const r = await get('designer', `/v1/size-universe/cast?production=${ids['reel'] ?? ''}`, ORG);
    expect(r.statusCode).toBe(200);
    expect((r.json() as Cast).characters.map((c) => c.id)).toEqual([ids['reelVesna']]);
  });

  it('another organisation’s production is not found, and it sees none of these characters', async () => {
    expect((await get('outsider', `/v1/size-universe/cast?production=${ids['film'] ?? ''}`, OTHER)).statusCode).toBe(404);
    const theirs = await get('outsider', '/v1/size-universe/cast', OTHER);
    expect((theirs.json() as Cast).characters.map((c) => c.name)).toEqual(['Nobody']);
  });
});
