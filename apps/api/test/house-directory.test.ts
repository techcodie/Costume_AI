/**
 * THE PRODUCTION HOUSE DIRECTORY — the teacher's design (2 December 2026), 0146.
 *
 * His Add and Edit forms save a house and its profile whole; his Active and
 * "working together since" are read from productions, never stored; and a
 * retired house leaves his directory but is still the old list's to restore.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1';
const OTHER_ORG = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const otherAuth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`, 'x-org-id': OTHER_ORG });

interface House {
  id: string; name: string; city: string | null; foundedYear: number | null; tier: string | null; rating: number | null; payDays: number | null;
  tags: string[]; formats: string[]; about: string | null; status: string; since: number | null;
  contact: { person: string | null; email: string | null; phone: string | null; website: string | null };
  projects: { id: string; title: string }[];
}
interface Dir { houses: House[]; retired: number }

const dir = async (): Promise<Dir> => {
  const r = await app.inject({ method: 'GET', url: '/v1/production-houses/directory', headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Dir;
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Directory Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('directory@test') returning id`;
  userId = user?.id ?? '';
  const [other] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-directory@test') returning id`;
  otherUserId = other?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the house directory', () => {
  let id = '';

  it('adds a house with everything his form asks, saved whole', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/production-houses/directory', headers: auth(),
      payload: {
        name: 'Vesna Pictures', city: 'Mumbai', foundedYear: 2009, tier: 'studio', payDays: 28, rating: 4.5,
        formats: ['Series / OTT', 'Feature Film'], tags: ['Period drama', 'Repeat client', 'Period drama'],
        about: 'Large-cast period features.', contact: { person: 'Dragutin Milosavljevic', email: 'dm@vesna.example', phone: '+91 98200 00001', website: 'vesna.example' },
      },
    });
    expect(r.statusCode, r.body).toBe(201);
    id = (r.json() as { id: string }).id;
    const h = (await dir()).houses.find((x) => x.id === id);
    expect(h).toEqual(expect.objectContaining({
      name: 'Vesna Pictures', city: 'Mumbai', foundedYear: 2009, tier: 'studio', payDays: 28, rating: 4.5,
      // His category order, whatever order the form sent; a repeated tag kept once.
      formats: ['Feature Film', 'Series / OTT'], tags: ['Period drama', 'Repeat client'], about: 'Large-cast period features.',
      contact: expect.objectContaining({ person: 'Dragutin Milosavljevic', email: 'dm@vesna.example', website: 'https://vesna.example' }),
    }));
    // No production yet: a prospect, with no year of working together.
    expect(h?.status).toBe('prospect');
    expect(h?.since).toBeNull();
  });

  it('a house with a production is active since that production\'s year — read, not stored', async () => {
    await owner`insert into projects (org_id, title, production_house_id, created_at)
      values (${ORG}, 'NOVEMBER 3, 1991', ${id}::uuid, '2025-03-01T00:00:00Z')`;
    const h = (await dir()).houses.find((x) => x.id === id);
    expect(h?.status).toBe('active');
    expect(h?.since).toBe(2025);
    expect(h?.projects.map((p) => p.title)).toEqual(['NOVEMBER 3, 1991']);
  });

  it('edits a profile, and clearing a field clears it', async () => {
    const r = await app.inject({
      method: 'PUT', url: `/v1/production-houses/${id}/directory`, headers: auth(),
      payload: { city: '', payDays: null, tags: [], contact: { phone: null } },
    });
    expect(r.statusCode, r.body).toBe(200);
    const h = (r.json() as Dir).houses.find((x) => x.id === id);
    expect(h?.city).toBeNull();
    expect(h?.payDays).toBeNull();
    expect(h?.tags).toEqual([]);
    expect(h?.contact.phone).toBeNull();
    // What was not sent is untouched.
    expect(h?.contact.email).toBe('dm@vesna.example');
  });

  it('names every problem with a form in one answer', async () => {
    const r = await app.inject({
      method: 'POST', url: '/v1/production-houses/directory', headers: auth(),
      payload: { name: ' ', tier: 'major', rating: 3.7, payDays: 0, formats: ['Opera'], contact: { email: 'not-an-email', website: 'http://plain.example' } },
    });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { errors: string[] }).errors).toHaveLength(7);
  });

  it('refuses a second house of the same name, whatever its case and spacing', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/production-houses/directory', headers: auth(), payload: { name: '  vesna pictures ' } });
    expect(r.statusCode).toBe(409);
    expect((r.json() as { id: string }).id).toBe(id);
  });

  it('a retired house leaves the directory and cannot be edited from it', async () => {
    const [h] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by, retired_at)
      values (${ORG}, 'Retired House', ${userId}::uuid, now()) returning id`;
    const d = await dir();
    expect(d.houses.some((x) => x.id === h?.id)).toBe(false);
    expect(d.retired).toBe(1);
    const r = await app.inject({ method: 'PUT', url: `/v1/production-houses/${h?.id ?? ''}/directory`, headers: auth(), payload: { city: 'Pune' } });
    expect(r.statusCode).toBe(409);
  });

  it('another studio sees none of it and cannot edit it', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/production-houses/directory', headers: otherAuth() });
    expect((r.json() as Dir).houses).toEqual([]);
    const w = await app.inject({ method: 'PUT', url: `/v1/production-houses/${id}/directory`, headers: otherAuth(), payload: { city: 'Pune' } });
    expect(w.statusCode).toBe(404);
  });
});
