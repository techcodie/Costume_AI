/**
 * UPDATE 5 · PROMPT 15i — data health.
 *
 * Pinned here:
 *   - a costume whose scene key is marked `u:` and a snapshot whose character
 *     was removed are each counted and listed, by identity;
 *   - the checks no query can make (a storage walk; a link that cannot say it
 *     was ever set) are reported as NOT CHECKED, with why — never as zero;
 *   - a check that fails says so while the others answer;
 *   - it is for owners and admins: a designer is refused by its sentence.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { HealthCheck } from '../src/routes/data-health.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b9b9b9b9-b9b9-4b9b-8b9b-b9b9b9b9b9b9';

let app: FastifyInstance;
let owner: postgres.Sql;
const u: Record<string, string> = {};
const ids: Record<string, string> = {};

const health = async (who: string): Promise<{ status: number; body: { checks?: HealthCheck[]; error?: string } }> => {
  const r = await app.inject({ method: 'GET', url: '/v1/org/data-health', headers: { authorization: `Bearer ${app.jwt.sign({ sub: u[who] ?? '' })}`, 'x-org-id': ORG } });
  return { status: r.statusCode, body: r.json() as { checks?: HealthCheck[]; error?: string } };
};
const check = (checks: HealthCheck[] | undefined, key: string): HealthCheck | undefined => checks?.find((c) => c.key === key);
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Health Co')`;
  for (const [who, role] of [['olive', 'owner'], ['dina', 'designer']] as const) {
    u[who] = await one(owner`insert into users (email) values (${`${who}@health.test`}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u[who] ?? ''}::uuid, ${role})`;
  }
  const project = await one(owner`insert into projects (org_id, title) values (${ORG}, 'Health Film') returning id`);
  const vesna = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, 'VESNA', 'Vesna') returning id`);
  ids['marked'] = await one(owner`insert into costumes (org_id, project_id, character_id, name, scene_key)
    values (${ORG}, ${project}, ${vesna}, 'Wedding', 'u:p:gone') returning id`);
  await owner`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${project}, ${vesna}, 'Healthy')`;
  const doomed = await one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${project}, 'DRAGUTIN', 'Dragutin') returning id`);
  const vendor = await one(owner`insert into vendors (org_id, name, created_by) values (${ORG}, 'Health Stitch', ${u['olive'] ?? ''}) returning id`);
  ids['request'] = await one(owner`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
    values (${ORG}, ${project}, ${vendor}, 'manual', 'Coat', 'new', ${u['olive'] ?? ''}) returning id`);
  await owner`insert into tailor_request_measurements (org_id, request_id, character_id, character_name, numbers, captured_by)
    values (${ORG}, ${ids['request'] ?? ''}, ${doomed}, 'Dragutin', ${owner.json({ chestCm: 100 })}, ${u['olive'] ?? ''})`;
  await owner`delete from characters where id = ${doomed}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('data health', () => {
  it('counts and lists what points at something no longer there, by identity', async () => {
    const r = await health('olive');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const marked = check(r.body.checks, 'scene-keys-unresolved');
    expect(marked?.state === 'ok' ? marked.items.map((i) => i.id) : marked).toEqual([ids['marked']]);
    const removed = check(r.body.checks, 'request-character-removed');
    expect(removed?.state === 'ok' ? [removed.count, removed.items.map((i) => i.id)] : removed).toEqual([1, [ids['request']]]);
    const missing = check(r.body.checks, 'costume-character-missing');
    expect(missing?.state === 'ok' ? missing.count : missing).toBe(0);
  });

  it('a check no query can make is reported as not checked, with why — never as zero', async () => {
    const r = await health('olive');
    for (const key of ['file-rows-without-files', 'files-without-rows', 'specification-character-removed']) {
      const c = check(r.body.checks, key);
      expect(c?.state, key).toBe('not-checked');
      expect(c !== undefined && c.state === 'not-checked' ? c.why.length : 0).toBeGreaterThan(20);
    }
  });

  it('a failing check says so while the others answer', async () => {
    await owner`revoke select on tailor_request_measurements from costume_app`;
    try {
      const r = await health('olive');
      expect(check(r.body.checks, 'request-character-removed')?.state).toBe('failed');
      expect(check(r.body.checks, 'scene-keys-unresolved')?.state).toBe('ok');
    } finally {
      await owner`grant select on tailor_request_measurements to costume_app`;
    }
  });

  it('is for owners and admins', async () => {
    const r = await health('dina');
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('Data health is for the studio’s owners and admins.');
  });
});
