/**
 * UPDATE 5 · PROMPT 15a — one registry of record kinds, and one read for any
 * record by kind and identity.
 *
 * Pinned here:
 *   - (the API's kinds equal the web registry's: held equal from the web side,
 *     in tests/links-from-registry.spec.ts, as scene-keys.spec.ts does for keys);
 *   - a record reads back with its name, its production and the identity its
 *     link is addressed under (a costume's character);
 *   - another organisation's record, a removed one and one that never existed
 *     answer the same 404 — so a chip can say "removed" without confirming
 *     anything about another studio;
 *   - an unknown kind is refused by name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { randomUUID } from 'node:crypto';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids = { project: '', character: '', costume: '', otherCharacter: '', doomed: '' };

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, path: string, org = ORG) => app.inject({ method: 'GET', url: path, headers: h(who, org) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${org === ORG ? 'Registry Co' : 'Elsewhere Co'})`;
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@entities.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Registry Film') returning id`;
  ids.project = p?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, 'VESNA', 'Vesna') returning id`;
  ids.character = c?.id ?? '';
  const [d] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${ids.project}, 'DRAGUTIN', 'Dragutin') returning id`;
  ids.doomed = d?.id ?? '';
  const [co] = await owner<{ id: string }[]>`
    insert into costumes (org_id, project_id, character_id, name, variation_label, status, config)
    values (${ORG}, ${ids.project}, ${ids.character}, 'Wedding', 'act two', 'draft', '{}'::jsonb) returning id`;
  ids.costume = co?.id ?? '';
  const [op] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`;
  const [oc] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${OTHER}, ${op?.id ?? ''}, 'VESNA', 'Vesna') returning id`;
  ids.otherCharacter = oc?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('GET /v1/entities/:kind/:id', () => {
  it('reads a character with its name and production', async () => {
    const r = await get('designer', `/v1/entities/character/${ids.character}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ kind: 'character', id: ids.character, label: 'Vesna', parent: null, projectId: ids.project });
  });

  it('reads a costume with the character its sheet is addressed under', async () => {
    const r = await get('designer', `/v1/entities/costume/${ids.costume}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ kind: 'costume', id: ids.costume, label: 'Wedding · act two', parent: ids.character, projectId: ids.project });
  });

  it('another organisation’s record, a removed one and one that never existed answer alike', async () => {
    await owner`delete from characters where id = ${ids.doomed}`;
    const answers = await Promise.all([
      get('designer', `/v1/entities/character/${ids.otherCharacter}`),
      get('designer', `/v1/entities/character/${ids.doomed}`),
      get('designer', `/v1/entities/character/${randomUUID()}`),
      get('designer', '/v1/entities/character/not-a-uuid'),
    ]);
    expect(answers.map((a) => a.statusCode)).toEqual([404, 404, 404, 404]);
    expect(new Set(answers.map((a) => a.body)).size, 'the four 404s must not be told apart').toBe(1);
    // And the other organisation reads its own.
    const theirs = await get('outsider', `/v1/entities/character/${ids.otherCharacter}`, OTHER);
    expect(theirs.statusCode).toBe(200);
  });

  it('refuses a kind the registry does not have, by name', async () => {
    const r = await get('designer', `/v1/entities/person/${ids.character}`);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'no kind of record is called "person"' });
  });
});
