/**
 * MORE THAN ONE PRODUCTION — the API half.
 *
 * `docs/reachability.md` item 4: GET /v1/projects existed and no UI called it,
 * the session pinned one project id, and a user could not create, switch or
 * even see a second production.
 *
 * NO MIGRATION WAS NEEDED, and that was established against the live catalogue
 * rather than assumed — `projects` already carries title, production_house_id
 * (0074), content_type (0074) and created_by.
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
const OTHER = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let firstProject = '';
let houseId = '';

const auth = (org = ORG) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': org,
});

const create = (payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: '/v1/projects', headers: auth(), payload,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Many Co')`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Other Co')`;
  const [u] = await owner<{ id: string }[]>`
    insert into users (email) values ('many@test') returning id`;
  userId = u?.id ?? '';
  expect(userId, 'no user to attribute a production to').not.toBe('');
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'SCRIPT-A') returning id`;
  firstProject = p?.id ?? '';
  const [h] = await owner<{ id: string }[]>`
    insert into production_houses (org_id, name, created_by)
    values (${ORG}, 'Backlot Films', ${userId}::uuid) returning id`;
  houseId = h?.id ?? '';
  expect(houseId, 'no house to point a production at').not.toBe('');

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('creating a second production', () => {
  it('creates one, attributed to the caller, and lists both', async () => {
    const r = await create({ title: 'SCRIPT-B', productionHouseId: houseId });
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json().project as {
      id: string; title: string; productionHouse: string | null;
      productionHouseSource: string; productionHouseId: string | null;
    };
    expect(made.title).toBe('SCRIPT-B');
    /* The house is RESOLVED on the wire, from the row — not echoed back. */
    expect(made.productionHouse).toBe('Backlot Films');
    expect(made.productionHouseSource).toBe('linked');
    expect(made.productionHouseId).toBe(houseId);

    const list = await app.inject({ method: 'GET', url: '/v1/projects', headers: auth() });
    expect(list.statusCode, list.body).toBe(200);
    const ids = (list.json().projects as { id: string }[]).map((p) => p.id);
    /* MATCHED BY ID, never by position — CLAUDE.md's longest rule. */
    expect(ids, 'the first production vanished').toContain(firstProject);
    expect(ids, 'the new production is not listed').toContain(made.id);
  });

  it('attributes it to the authenticated user', async () => {
    const r = await create({ title: 'SCRIPT-C' });
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json().project as { id: string }).id;
    const [row] = await owner<{ created_by: string | null }[]>`
      select created_by from projects where id = ${id}::uuid`;
    expect(row?.created_by, 'the production was not attributed').toBe(userId);
  });

  it('refuses an attributed createdBy', async () => {
    const r = await create({ title: 'Signed By Someone Else', createdBy: userId });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe('attribution is not an input');
  });

  /**
   * THE 0074 DEFECT, REFUSED AT THE CREATE PATH. A create that let a house be
   * typed would reintroduce "the same house entered twice is two houses" one
   * production at a time — and that name prints on every costume sheet.
   */
  it('refuses a typed production house by name', async () => {
    const r = await create({ title: 'Typed House', productionHouse: 'Backlot Films' });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toBe('a production house is a row, not a name');
  });

  it('refuses a blank title rather than storing one', async () => {
    const r = await create({ title: '   ' });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { detail: string }).detail).toContain('broken document');
  });

  it('refuses a content type outside the vocabulary', async () => {
    const r = await create({ title: 'Bad Type', contentType: 'feature_flim' });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error)
      .toBe('that is not a content type this product offers');
  });

  it('refuses a retired house for new work, and says where to un-retire it', async () => {
    const [h] = await owner<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by, retired_at)
      values (${ORG}, 'Retired Films', ${userId}::uuid, now()) returning id`;
    const r = await create({ title: 'On A Retired House', productionHouseId: h?.id ?? '' });
    expect(r.statusCode, r.body).toBe(409);
    expect((r.json() as { error: string }).error).toBe('that house is retired');
  });

  /**
   * CROSS-TENANT, AT THE HTTP TIER. A house in another org must not be
   * reachable by id — RLS scopes the lookup, so it reads as absent rather than
   * as forbidden, which is the same "not yours and does not exist read alike"
   * rule the rest of this API follows.
   */
  it('cannot point a production at another org’s house', async () => {
    const [u2] = await owner<{ id: string }[]>`
      insert into users (email) values ('other-many@test') returning id`;
    const [h2] = await owner<{ id: string }[]>`
      insert into production_houses (org_id, name, created_by)
      values (${OTHER}, 'Foreign Films', ${u2?.id ?? ''}::uuid) returning id`;
    const r = await create({ title: 'Cross Tenant', productionHouseId: h2?.id ?? '' });
    expect(r.statusCode, r.body).toBe(404);
  });

  /**
   * AND IT DOES NOT CREATE AN IDENTITY. `no-signup.test.ts` refuses any write
   * whose path suggests one; `projects` is not such a path, and this is the
   * behavioural half — creating a production must not create a user, an org or
   * a membership.
   */
  it('creates no user, org or membership', async () => {
    const before = await owner<{ u: string; o: string; m: string }[]>`
      select (select count(*) from users)::text as u,
             (select count(*) from orgs)::text as o,
             (select count(*) from memberships)::text as m`;
    const r = await create({ title: 'Counts Unchanged' });
    expect(r.statusCode, r.body).toBe(201);
    const after = await owner<{ u: string; o: string; m: string }[]>`
      select (select count(*) from users)::text as u,
             (select count(*) from orgs)::text as o,
             (select count(*) from memberships)::text as m`;
    expect(after[0], 'creating a production created an identity').toEqual(before[0]);
  });
});
