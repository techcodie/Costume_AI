/**
 * What the chrome reads: GET /v1/me, GET /v1/nav-counts, and projects.director.
 *
 * Every count is asserted against rows this file inserted, written out by hand,
 * and a second org's rows are inserted beside them so a count that forgot its
 * scope would come out high rather than coincidentally right.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const ORG_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

let app: FastifyInstance;
let owner: postgres.Sql;
let alice = '';
let bob = '';
let carol = '';
let projectA = '';
let projectA2 = '';
let projectB = '';

const as = (userId: string, org: string) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': org,
});

async function inOrg<T>(org: string, run: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  await owner`select set_config('app.current_org', ${org}, false)`;
  return run(owner);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });

  const user = async (email: string, name: string | null): Promise<string> => {
    const [u] = await owner<{ id: string }[]>`
      insert into users (email, display_name) values (${email}, ${name}) returning id`;
    return u?.id ?? '';
  };
  alice = await user('alice@nav.test', 'Alice Marlowe');
  bob = await user('bob@nav.test', 'Bob Quill');
  carol = await user('carol@nav.test', null);

  await inOrg(ORG_A, async (sql) => {
    await sql`insert into orgs (id, org_id, name) values (${ORG_A}, ${ORG_A}, 'Alpha Wardrobe')`;
    await sql`insert into memberships (org_id, user_id, role) values
      (${ORG_A}, ${alice}::uuid, 'owner'), (${ORG_A}, ${carol}::uuid, 'designer')`;
    const [p] = await sql<{ id: string }[]>`
      insert into projects (org_id, title, genre) values (${ORG_A}, 'Alpha One', ${sql.array(['Drama', 'Period'])})
      returning id`;
    projectA = p?.id ?? '';
    const [p2] = await sql<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG_A}, 'Alpha Two') returning id`;
    projectA2 = p2?.id ?? '';
    // Three characters in A, one in A2 — the count is per production.
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values
      (${ORG_A}, ${projectA}, 'VESNA', 'Vesna'),
      (${ORG_A}, ${projectA}, 'DRAGUTIN', 'Dragutin'),
      (${ORG_A}, ${projectA}, 'THE CAPTAIN', 'The Captain'),
      (${ORG_A}, ${projectA2}, 'OTHER', 'Other')`;
    await sql`insert into production_houses (org_id, name, created_by) values
      (${ORG_A}, 'Alpha House', ${alice}::uuid)`;
    await sql`insert into production_houses (org_id, name, created_by, retired_at) values
      (${ORG_A}, 'Old House', ${alice}::uuid, now())`;
    await sql`insert into vendors (org_id, name, kind, created_by) values
      (${ORG_A}, 'Stitch One', 'tailor', ${alice}::uuid),
      (${ORG_A}, 'Stitch Two', 'tailor', ${alice}::uuid)`;
    await sql`insert into vendors (org_id, name, kind, created_by, retired_at, retired_reason) values
      (${ORG_A}, 'Gone', 'tailor', ${alice}::uuid, now(), 'closed')`;
    await sql`insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
      values (${ORG_A}, ${projectA}, 'sha-nav-1', 'text', '1.0.0', 2)`;
    // Tailor requests (0111): one of each kind of state, and one in the other production.
    const [stitch] = await sql<{ id: string }[]>`select id from vendors where name = 'Stitch One'`;
    await sql`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by) values
      (${ORG_A}, ${projectA}, ${stitch?.id ?? ''}, 'manual', 'Open one', 'new', ${alice}::uuid),
      (${ORG_A}, ${projectA}, ${stitch?.id ?? ''}, 'manual', 'Quoted one', 'quoted', ${alice}::uuid),
      (${ORG_A}, ${projectA}, ${stitch?.id ?? ''}, 'manual', 'Finished one', 'done', ${alice}::uuid),
      (${ORG_A}, ${projectA2}, ${stitch?.id ?? ''}, 'manual', 'Elsewhere', 'new', ${alice}::uuid)`;
  });

  await inOrg(ORG_B, async (sql) => {
    await sql`insert into orgs (id, org_id, name) values (${ORG_B}, ${ORG_B}, 'Beta Costume')`;
    await sql`insert into memberships (org_id, user_id, role) values (${ORG_B}, ${bob}::uuid, 'designer')`;
    const [p] = await sql<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG_B}, 'Beta One') returning id`;
    projectB = p?.id ?? '';
    await sql`insert into characters (org_id, project_id, normalized, canonical_name) values
      (${ORG_B}, ${projectB}, 'B ONE', 'B One')`;
    await sql`insert into production_houses (org_id, name, created_by) values
      (${ORG_B}, 'Beta House', ${bob}::uuid)`;
    await sql`insert into vendors (org_id, name, kind, created_by) values
      (${ORG_B}, 'Beta Stitch', 'tailor', ${bob}::uuid)`;
  });

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('GET /v1/me', () => {
  it('names the caller, their role and their organisation', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/me', headers: as(alice, ORG_A) });
    expect(r.statusCode, r.body).toBe(200);
    // Update 5, Prompt 6 adds who they are as an account; a user made before accounts has no persona and no answers.
    // 0181 adds what they asked to be called, null until they say (Settings › General).
    expect(r.json()).toEqual({
      userId: alice, displayName: 'Alice Marlowe', callName: null, email: 'alice@nav.test',
      role: 'owner', orgName: 'Alpha Wardrobe',
      persona: null, verified: false, isPlatformAdmin: false, answers: {}, projectRoles: [],
    });
  });

  it('says null for a display name nobody set, rather than inventing one', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/me', headers: as(carol, ORG_A) });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().displayName).toBeNull();
    expect(r.json().role).toBe('designer');
  });

  it('refuses an org the caller is not a member of', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/me', headers: as(alice, ORG_B) });
    expect(r.statusCode).toBe(403);
  });
});

describe('GET /v1/nav-counts', () => {
  it('counts each thing from stored rows, scoped to this org and production', async () => {
    const r = await app.inject({
      method: 'GET', url: `/v1/nav-counts?projectId=${projectA}`, headers: as(alice, ORG_A),
    });
    expect(r.statusCode, r.body).toBe(200);
    // Written out by hand from the inserts above. B's rows would push every
    // org-wide figure up by one if the scope were missing.
    expect(r.json().counts).toEqual({
      projects: 2, // Alpha One, Alpha Two
      scripts: 1, // one script in Alpha One
      characters: 3, // Alpha One's three; Alpha Two's one is another production
      charactersCurrent: 3, // Alpha One has no scene, so no reading leaves any of its rows behind
      houses: 1, // Old House is retired
      vendors: 2, // Gone is retired
      moodboards: 0,
      members: 2, // Alice, Carol
      tailorRequestsOpen: 2, // new + quoted in Alpha One; done is not open, Alpha Two is another production
    });
  });

  it('counts the other production separately', async () => {
    const r = await app.inject({
      method: 'GET', url: `/v1/nav-counts?projectId=${projectA2}`, headers: as(alice, ORG_A),
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().counts.characters).toBe(1);
    expect(r.json().counts.scripts).toBe(0);
  });

  it("answers 404 for another org's production, the same as for none", async () => {
    const foreign = await app.inject({
      method: 'GET', url: `/v1/nav-counts?projectId=${projectB}`, headers: as(alice, ORG_A),
    });
    const absent = await app.inject({
      method: 'GET', url: '/v1/nav-counts?projectId=00000000-0000-4000-8000-000000000000',
      headers: as(alice, ORG_A),
    });
    expect(foreign.statusCode).toBe(404);
    expect(absent.statusCode).toBe(404);
    expect(foreign.body).toBe(absent.body);
  });

  it('refuses a missing or malformed projectId', async () => {
    const none = await app.inject({ method: 'GET', url: '/v1/nav-counts', headers: as(alice, ORG_A) });
    const bad = await app.inject({
      method: 'GET', url: '/v1/nav-counts?projectId=nope', headers: as(alice, ORG_A),
    });
    expect(none.statusCode).toBe(400);
    expect(bad.statusCode).toBe(400);
  });
});

describe('projects.director and genre', () => {
  const patch = (payload: Record<string, unknown>, project = projectA) => app.inject({
    method: 'PATCH', url: `/v1/projects/${project}`, headers: as(alice, ORG_A), payload,
  });

  it('lists genre and a null director before anybody sets one', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/projects', headers: as(alice, ORG_A) });
    expect(r.statusCode, r.body).toBe(200);
    const one = (r.json().projects as { id: string; genre: string[]; director: string | null }[])
      .find((p) => p.id === projectA);
    expect(one?.genre).toEqual(['Drama', 'Period']);
    expect(one?.director).toBeNull();
  });

  it('sets a director alone, trimmed, and leaves the title as it was', async () => {
    const r = await patch({ director: '  R. Okafor-Lind  ' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().project.director).toBe('R. Okafor-Lind');
    expect(r.json().project.title).toBe('Alpha One');
  });

  it('sets a director together with a title', async () => {
    const r = await patch({ title: 'Alpha One Revised', director: 'M. Ferrante' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().project).toMatchObject({ title: 'Alpha One Revised', director: 'M. Ferrante' });
  });

  it('clears a director with null, and with a blank string', async () => {
    expect((await patch({ director: null })).json().project.director).toBeNull();
    await patch({ director: 'Someone' });
    expect((await patch({ director: '   ' })).json().project.director).toBeNull();
  });

  it('refuses a director that is not text, or longer than 120 characters', async () => {
    expect((await patch({ director: 7 })).statusCode).toBe(400);
    expect((await patch({ director: 'd'.repeat(121) })).statusCode).toBe(400);
  });

  it("cannot set another org's director", async () => {
    const r = await patch({ director: 'Intruder' }, projectB);
    expect(r.statusCode).toBe(404);
  });
});
