/**
 * GET /v1/studio/characters — the teacher's Characters list across every
 * production. Each figure is checked against rows this test wrote: scenes from
 * the roster, costumes counted, measurements filled out of his twenty-one,
 * actors by link. An archived production and another organisation are absent.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const OTHER_ORG = 'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
const ids: Record<string, string> = {};

const headers = (who: 'me' | 'other' = 'me') => ({
  authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? userId : otherUserId })}`, 'x-org-id': who === 'me' ? ORG : OTHER_ORG,
});

interface Card {
  id: string; name: string; projectId: string; projectTitle: string; sceneCount: number; speakingSceneCount: number;
  costumeCount: number; measured: number; actors: string[]; photoUrl: string | null; phone: string | null; whatsapp: string | null;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Characters Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('studio-chars@test') returning id`;
  userId = u?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('studio-chars-other@test') returning id`;
  otherUserId = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  const project = async (org: string, title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${org}, ${title}) returning id`)[0]?.id ?? '';
  ids['winter'] = await project(ORG, 'Winter Letters');
  ids['meridian'] = await project(ORG, 'Cold Meridian');
  ids['archived'] = await project(ORG, 'Archived Reel');
  ids['elsewhere'] = await project(OTHER_ORG, 'Elsewhere');
  const character = async (org: string, p: string, name: string, scenes: number, speaking: number) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized, scene_count, speaking_scene_count)
    values (${org}, ${p}, ${name}, ${name}, ${scenes}, ${speaking}) returning id`)[0]?.id ?? '';
  ids['vesna'] = await character(ORG, ids['winter'] ?? '', 'VESNA', 12, 9);
  ids['dragutin'] = await character(ORG, ids['winter'] ?? '', 'DRAGUTIN MILOSAVLJEVIC', 4, 4);
  // The same name in another production is another character: two cards, never one.
  ids['vesna2'] = await character(ORG, ids['meridian'] ?? '', 'VESNA', 3, 1);
  ids['ghost'] = await character(ORG, ids['archived'] ?? '', 'GHOST', 1, 1);
  ids['theirs'] = await character(OTHER_ORG, ids['elsewhere'] ?? '', 'THEIRS', 2, 2);
  // Two costumes for VESNA in Winter Letters, none for the others.
  for (const name of ['Greatcoat', 'Wedding dress']) {
    await owner`insert into costumes (org_id, project_id, character_id, name) values (${ORG}, ${ids['winter'] ?? ''}, ${ids['vesna'] ?? ''}, ${name})`;
  }
  // Four of his twenty-one measurements, plus a shoe size, which is not one of them.
  await owner`insert into character_measurements (org_id, project_id, character_id, height_cm, chest_cm, waist_cm, outseam_cm, shoe_size)
    values (${ORG}, ${ids['winter'] ?? ''}, ${ids['vesna'] ?? ''}, 168, 86, 70, 101, '6 UK')`;
  const [pf] = await owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Anika Rao', ${userId}::uuid) returning id`;
  await owner`insert into character_performers (character_id, performer_id, org_id, linked_by) values (${ids['vesna'] ?? ''}, ${pf?.id ?? ''}, ${ORG}, ${userId}::uuid)`;
  // The Identity tab's contact for VESNA only: a phone typed, no separate WhatsApp number.
  await owner`insert into character_identity (character_id, org_id, phone, updated_by) values (${ids['vesna'] ?? ''}, ${ORG}, '+91 98200 11111', ${userId}::uuid)`;
  await owner`update projects set archived_at = now() where id = ${ids['archived'] ?? ''}::uuid`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('GET /v1/studio/characters', () => {
  it('lists every live production’s characters, each figure a count of rows', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/studio/characters', headers: headers() });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { measureTotal: number; characters: Card[] };
    expect(body.measureTotal).toBe(21);
    // Cold Meridian before Winter Letters; within a production, most scenes first. No archived production, no other org.
    expect(body.characters.map((c) => [c.projectTitle, c.name])).toEqual([
      ['Cold Meridian', 'VESNA'], ['Winter Letters', 'VESNA'], ['Winter Letters', 'DRAGUTIN MILOSAVLJEVIC'],
    ]);
    const vesna = body.characters.find((c) => c.id === ids['vesna']);
    expect(vesna).toMatchObject({ sceneCount: 12, speakingSceneCount: 9, costumeCount: 2, measured: 4, actors: ['Anika Rao'], photoUrl: null });
    // The phone as typed on the Identity tab; nothing typed is null, never a made-up number.
    expect(vesna).toMatchObject({ phone: '+91 98200 11111', whatsapp: null });
    const other = body.characters.find((c) => c.id === ids['vesna2']);
    expect(other).toMatchObject({ projectId: ids['meridian'], costumeCount: 0, measured: 0, actors: [], phone: null, whatsapp: null });
  });

  it('narrows to one production by id, and refuses an id that is not a uuid', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/studio/characters?projectId=${ids['winter'] ?? ''}`, headers: headers() });
    expect((r.json() as { characters: Card[] }).characters.map((c) => c.id)).toEqual([ids['vesna'], ids['dragutin']]);
    const bad = await app.inject({ method: 'GET', url: '/v1/studio/characters?projectId=winter', headers: headers() });
    expect(bad.statusCode).toBe(400);
  });

  it('one card by its id, archived production included; another organisation’s is not found', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/studio/characters/${ids['ghost'] ?? ''}`, headers: headers() });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ measureTotal: 21, character: { name: 'GHOST', projectTitle: 'Archived Reel', archived: true } });
    const theirs = await app.inject({ method: 'GET', url: `/v1/studio/characters/${ids['theirs'] ?? ''}`, headers: headers() });
    expect(theirs.statusCode).toBe(404);
  });

  it('another organisation sees only its own', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/studio/characters', headers: headers('other') });
    expect((r.json() as { characters: Card[] }).characters.map((c) => c.name)).toEqual(['THEIRS']);
  });
});
