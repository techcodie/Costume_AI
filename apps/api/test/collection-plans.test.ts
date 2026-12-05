/**
 * PLAN A COLLECTION FOR A MOVIE (0160) — the plan and its looks over HTTP.
 * Every total is checked against rows this test wrote; every refusal names
 * what was wrong; a viewer reads and cannot write; another organisation sees
 * nothing; an archived production is read-only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { collectionTotals, type CollectionLook, type CollectionTotals } from '../src/routes/collection-plans.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER_ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<'me' | 'viewer' | 'other', string> = { me: '', viewer: '', other: '' };
const ids: Record<string, string> = {};

const headers = (who: 'me' | 'viewer' | 'other' = 'me') => ({
  authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': who === 'other' ? OTHER_ORG : ORG,
});
interface Answer {
  plan: { budgetMinor: number | null; shootStarts: string | null; notes: string | null };
  looks: CollectionLook[]; characters: { id: string; name: string }[]; totals: CollectionTotals;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Collection Co')`;
  for (const who of ['me', 'viewer', 'other'] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`collection-${who}@test`}) returning id`;
    users[who] = u?.id ?? '';
  }
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users.me}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${users.viewer}::uuid, 'viewer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${users.other}::uuid, 'designer')`;
  const project = async (title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${title}) returning id`)[0]?.id ?? '';
  ids['film'] = await project('Winter Letters');
  ids['other'] = await project('Another Film');
  ids['archived'] = await project('Archived Reel');
  const character = async (p: string, name: string, scenes: number) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
    values (${ORG}, ${p}, ${name}, ${name}, ${scenes}, ${scenes}) returning id`)[0]?.id ?? '';
  ids['vesna'] = await character(ids['film'] ?? '', 'VESNA', 12);
  ids['dragutin'] = await character(ids['film'] ?? '', 'DRAGUTIN MILOSAVLJEVIC', 4);
  ids['elsewhere'] = await character(ids['other'] ?? '', 'VESNA', 3);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const plan = (project: string, who: 'me' | 'viewer' | 'other' = 'me') =>
  app.inject({ method: 'GET', url: `/v1/projects/${project}/collection-plan`, headers: headers(who) });
const putPlan = (project: string, body: unknown, who: 'me' | 'viewer' | 'other' = 'me') =>
  app.inject({ method: 'PUT', url: `/v1/projects/${project}/collection-plan`, headers: headers(who), payload: body as object });
const addLook = (project: string, body: unknown, who: 'me' | 'viewer' | 'other' = 'me') =>
  app.inject({ method: 'POST', url: `/v1/projects/${project}/collection-looks`, headers: headers(who), payload: body as object });
const patchLook = (id: string, body: unknown, who: 'me' | 'viewer' | 'other' = 'me') =>
  app.inject({ method: 'PATCH', url: `/v1/collection-looks/${id}`, headers: headers(who), payload: body as object });

describe('collectionTotals', () => {
  const look = (over: Partial<CollectionLook>) => ({ characterId: null, garments: 1, costMinor: 0, status: 'idea' as const, ...over });
  it('adds the looks up; "left" is null until a budget is set, and goes negative when over', () => {
    expect(collectionTotals([], null)).toEqual({ looks: 0, characters: 0, ensemble: 0, garments: 0, plannedMinor: 0, budgetMinor: null, leftMinor: null, ready: 0 });
    const looks = [look({ characterId: 'a', garments: 3, costMinor: 500 }), look({ characterId: 'a', status: 'ready', costMinor: 700 }), look({ garments: 2 })];
    expect(collectionTotals(looks, 1000)).toEqual({ looks: 3, characters: 1, ensemble: 1, garments: 6, plannedMinor: 1200, budgetMinor: 1000, leftMinor: -200, ready: 1 });
  });
});

describe('the plan', () => {
  it('reads as nothing set before anybody types, with the production’s characters, most scenes first', async () => {
    const r = await plan(ids['film'] ?? '');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as Answer;
    expect(body.plan).toMatchObject({ budgetMinor: null, shootStarts: null, notes: null });
    expect(body.looks).toEqual([]);
    expect(body.characters.map((c) => c.name)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(body.totals).toMatchObject({ looks: 0, plannedMinor: 0, budgetMinor: null, leftMinor: null });
  });

  it('keeps a budget, a shoot date and notes; a field left out is left alone, null clears one', async () => {
    const r = await putPlan(ids['film'] ?? '', { budgetMinor: 180_000_000, shootStarts: '2027-01-12', notes: '  Wool, fur and one ember accent.  ' });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Answer).plan).toMatchObject({ budgetMinor: 180_000_000, shootStarts: '2027-01-12', notes: 'Wool, fur and one ember accent.' });
    const cleared = await putPlan(ids['film'] ?? '', { notes: null });
    expect((cleared.json() as Answer).plan).toMatchObject({ budgetMinor: 180_000_000, shootStarts: '2027-01-12', notes: null });
    const [row] = await owner<{ budget_minor: string; notes: string | null }[]>`select budget_minor, notes from collection_plans where project_id = ${ids['film'] ?? ''}::uuid`;
    expect(row).toEqual({ budget_minor: '180000000', notes: null });
  });

  it('refuses what cannot be a budget, a date or a plan, with a sentence', async () => {
    const p = ids['film'] ?? '';
    for (const [body, words] of [
      [{ budgetMinor: -1 }, 'between'], [{ budgetMinor: 1.5 }, 'whole number'], [{ budgetMinor: '100' }, 'whole number'],
      [{ shootStarts: '2027-02-30' }, 'YYYY-MM-DD'], [{ shootStarts: 'next week' }, 'YYYY-MM-DD'],
      [{ notes: 'x'.repeat(4001) }, 'at most 4000'], [{ colour: 'red' }, 'unknown field'], [{}, 'at least one'],
    ] as const) {
      const r = await putPlan(p, body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect((r.json() as { error: string }).error).toContain(words);
    }
  });

  it('a viewer reads the plan and cannot change it; another organisation finds no production', async () => {
    expect((await plan(ids['film'] ?? '', 'viewer')).statusCode).toBe(200);
    expect((await putPlan(ids['film'] ?? '', { budgetMinor: 1 }, 'viewer')).statusCode).toBe(403);
    expect((await plan(ids['film'] ?? '', 'other')).statusCode).toBe(404);
  });
});

describe('the looks', () => {
  it('adds a look for the ensemble and one for a character, last each time, and works the totals out from the rows', async () => {
    const p = ids['film'] ?? '';
    const ensemble = await addLook(p, {});
    expect(ensemble.statusCode, ensemble.body).toBe(201);
    expect((ensemble.json() as { look: CollectionLook }).look).toMatchObject({ characterId: null, garments: 1, costMinor: 0, status: 'idea', position: 0 });
    const coat = await addLook(p, { characterId: ids['vesna'], scene: 'Sc 12', description: 'Officer greatcoat', garments: 3, costMinor: 8_600_000, status: 'sourcing' });
    expect(coat.statusCode, coat.body).toBe(201);
    const made = coat.json() as { look: CollectionLook; totals: CollectionTotals };
    expect(made.look).toMatchObject({ characterId: ids['vesna'], characterName: 'VESNA', scene: 'Sc 12', position: 1 });
    expect(made.totals).toEqual({ looks: 2, characters: 1, ensemble: 1, garments: 4, plannedMinor: 8_600_000, budgetMinor: 180_000_000, leftMinor: 171_400_000, ready: 0 });
    const read = (await plan(p)).json() as Answer;
    expect(read.looks.map((l) => l.description)).toEqual([null, 'Officer greatcoat']);
  });

  it('refuses another production’s character, an unknown status and figures out of range', async () => {
    const p = ids['film'] ?? '';
    for (const [body, words] of [
      [{ characterId: ids['elsewhere'] }, 'not in this production'], [{ characterId: 'VESNA' }, 'character’s id'],
      [{ status: 'done' }, 'status must be one of'], [{ garments: 501 }, 'between 0 and 500'], [{ costMinor: -5 }, 'between'],
      [{ description: 'x'.repeat(301) }, 'at most 300'], [{ scene: 'x'.repeat(61) }, 'at most 60'], [{ price: 1 }, 'unknown field'],
    ] as const) {
      const r = await addLook(p, body);
      expect(r.statusCode, JSON.stringify(body)).toBe(400);
      expect((r.json() as { error: string }).error).toContain(words);
    }
    expect((await addLook(p, {}, 'viewer')).statusCode).toBe(403);
  });

  it('changes a look’s fields, clears what is sent empty, and counts it ready', async () => {
    const p = ids['film'] ?? '';
    const coat = ((await plan(p)).json() as Answer).looks.find((l) => l.description === 'Officer greatcoat');
    const r = await patchLook(coat?.id ?? '', { status: 'ready', scene: '', characterId: null });
    expect(r.statusCode, r.body).toBe(200);
    const after = r.json() as { look: CollectionLook; totals: CollectionTotals };
    expect(after.look).toMatchObject({ status: 'ready', scene: null, characterId: null, characterName: null, garments: 3 });
    expect(after.totals).toMatchObject({ ready: 1, characters: 0, ensemble: 2 });
    expect((await patchLook(coat?.id ?? '', { status: 'ready' }, 'viewer')).statusCode).toBe(403);
    expect((await patchLook(coat?.id ?? '', { status: 'ready' }, 'other')).statusCode).toBe(404);
    expect((await patchLook(coat?.id ?? '', {})).statusCode).toBe(400);
  });

  it('two saves of one look at once both keep their field: neither puts back what the other changed', async () => {
    const p = ids['film'] ?? '';
    const made = await addLook(p, { scene: 'Sc 1', description: 'Before' });
    const id = (made.json() as { look: CollectionLook }).look.id;
    const [a, b] = await Promise.all([patchLook(id, { scene: 'Sc 2' }), patchLook(id, { description: 'After' })]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    const [row] = await owner<{ scene: string; description: string }[]>`select scene, description from collection_looks where id = ${id}::uuid`;
    expect(row).toEqual({ scene: 'Sc 2', description: 'After' });
  });

    it('removes a look; it is then not found', async () => {
    const p = ids['film'] ?? '';
    const before = ((await plan(p)).json() as Answer).looks;
    const gone = before[0]?.id ?? '';
    const r = await app.inject({ method: 'DELETE', url: `/v1/collection-looks/${gone}`, headers: headers() });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { totals: CollectionTotals }).totals.looks).toBe(before.length - 1);
    expect((await patchLook(gone, { status: 'idea' })).statusCode).toBe(404);
  });

  it('an archived production’s plan is read-only', async () => {
    const p = ids['archived'] ?? '';
    expect((await addLook(p, {})).statusCode).toBe(201);
    await owner`update projects set archived_at = now() where id = ${p}::uuid`;
    expect((await plan(p)).statusCode).toBe(200);
    expect((await addLook(p, {})).statusCode).toBe(409);
    expect((await putPlan(p, { budgetMinor: 100 })).statusCode).toBe(409);
  });
});
