/**
 * UPDATE 5 · PROMPT 15i — deleting something others depend on shows what depends on it.
 *
 *   - a workshop named by a tailor request and a purchase order (both RESTRICT)
 *     is refused with 409 `{ dependents }` — counted from the tables, and
 *     nothing is deleted (it used to reach the delete and fail as a 500);
 *   - an actor's delete cascades: the read before the confirm says what goes
 *     with it (the character link, the family membership) and what stays (the
 *     sizes already copied onto a character);
 *   - another organisation's record is a 404.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const ORG = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
let app: FastifyInstance;
let owner: postgres.Sql;
let user = '';
const ids: Record<string, string> = {};
const h = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: user })}`, 'x-org-id': ORG });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Depends Co')`;
  user = await one(owner`insert into users (email) values ('d@depends.test') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${user}::uuid, 'designer')`;
  const project = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Depends Film') returning id`);
  ids['vendor'] = await one(owner`insert into vendors (org_id, name, created_by) values (${ORG}, 'Busy Stitch', ${user}) returning id`);
  await owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
    values (${ORG}, ${project}, ${ids['vendor'] ?? ''}, 'manual', 'Coat', 'new', ${user})`;
  await owner`insert into purchase_orders (org_id, project_id, vendor_id, title, status, ordered_on, currency, created_by)
    values (${ORG}, ${project}, ${ids['vendor'] ?? ''}, 'Buttons', 'draft', '2026-11-20', 'INR', ${user})`;
  ids['performer'] = await one(owner`insert into performers (org_id, name, created_by) values (${ORG}, 'An Actor', ${user}) returning id`);
  const character = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, 'VESNA', 'Vesna') returning id`);
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${character}, ${ids['performer'] ?? ''}, ${ORG}, ${user})`;
  const family = await one(owner`insert into performer_groups (org_id, name, created_by) values (${ORG}, 'Ensemble', ${user}) returning id`);
  await owner`insert into performer_group_members (group_id, performer_id, org_id, added_by) values (${family}, ${ids['performer'] ?? ''}, ${ORG}, ${user})`;
  await owner`insert into character_measurements (org_id, project_id, character_id, chest_cm, copied_from_performer_id, copied_at)
    values (${ORG}, ${project}, ${character}, 96, ${ids['performer'] ?? ''}, now())`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: 'test-secret-that-is-at-least-32-characters-long', poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('what depends on a record', () => {
  it('a workshop with a request and an order is refused 409 with its dependents, and stays', async () => {
    const r = await app.inject({ method: 'DELETE', url: `/v1/vendors/${ids['vendor'] ?? ''}`, headers: h() });
    expect(r.statusCode, r.body).toBe(409);
    const body = r.json() as { dependents: { kind: string; noun: string; count: number }[]; detail: string };
    expect(body.dependents).toEqual([
      { kind: 'tailor-request', noun: 'tailor request', count: 1 },
      { kind: 'purchase-order', noun: 'purchase order', count: 1 },
    ]);
    expect(body.detail).toContain('1 tailor request and 1 purchase order name this workshop');
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from vendors where id = ${ids['vendor'] ?? ''}`;
    expect(left?.n).toBe(1);
  });

  it('an actor’s delete says what goes with it and what stays, before anyone confirms', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/entities/performer/${ids['performer'] ?? ''}/dependents`, headers: h() });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      blocking: [],
      cascading: [{ kind: 'character', noun: 'character it plays', count: 1 }, { kind: 'family', noun: 'family membership', count: 1 }],
      kept: [{ kind: 'character', noun: 'character’s copied sizes', count: 1 }],
    });
  });

  it('a record this organisation does not have is a 404', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/entities/vendor/00000000-0000-4000-8000-000000000000/dependents', headers: h() });
    expect(r.statusCode).toBe(404);
  });
});
