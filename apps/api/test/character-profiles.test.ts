/**
 * CHARACTER PROFILES (prototype parity, Prompt 8) — the profile, palettes and
 * swatches, hair & makeup with one chosen hairstyle, and an actor's contact.
 * A second org shows the scope.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { png } from './fake-pinterest.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3';
const OTHER = 'b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b4b4';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let outsider = '';
let projectId = '';
let characterId = '';
let performerId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

async function stored(seed: number): Promise<string> {
  const bytes = png(6, 6, [seed, 80, 40]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  await storage.put(storageKeyFor(ORG, projectId, sha), new Uint8Array(bytes), 'image/png');
  return sha;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@p.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';
  const [pf] = await owner<{ id: string }[]>`insert into performers (org_id, name, created_by) values (${ORG}, 'Mara Quill', ${ana}::uuid) returning id`;
  performerId = pf?.id ?? '';
  await owner`insert into character_performers (org_id, character_id, performer_id, linked_by) values (${ORG}, ${characterId}, ${performerId}, ${ana}::uuid)`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the profile', () => {
  it('is null until written; then saves, clears a field sent empty, and takes a photo', async () => {
    const empty = await call('GET', `/v1/characters/${characterId}/profile`);
    expect(empty.json()).toMatchObject({ profile: null, actors: [{ id: performerId, name: 'Mara Quill' }] });
    expect((await call('PUT', `/v1/characters/${characterId}/profile`, { gender: 'unknown' })).statusCode).toBe(400);
    const r = await call('PUT', `/v1/characters/${characterId}/profile`, { ageText: '40s', gender: 'female', roleNote: 'Lead — the widow', tags: ['lead', 'Lead', 'period'] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().profile).toMatchObject({ ageText: '40s', gender: 'female', roleNote: 'Lead — the widow', tags: ['lead', 'period'], photoUrl: null, updatedBy: 'Ana Brook' });
    const cleared = await call('PUT', `/v1/characters/${characterId}/profile`, { roleNote: '', sha256: await stored(10), mediaType: 'image/png' });
    expect(cleared.json().profile).toMatchObject({ ageText: '40s', roleNote: null });
    expect(cleared.json().profile.photoUrl).toBeTruthy();
    const list = await call('GET', `/v1/projects/${projectId}/character-profiles`);
    expect(list.json().profiles).toHaveLength(1);
  });

  it('another org can neither read nor write it', async () => {
    expect((await call('GET', `/v1/characters/${characterId}/profile`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('PUT', `/v1/characters/${characterId}/profile`, { ageText: '30s' }, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('palettes', () => {
  let paletteId = '';
  it('a palette with swatches, deduplicated and lower-cased; a scene key only on a scene palette', async () => {
    expect((await call('POST', `/v1/characters/${characterId}/palettes`, { name: 'Act one', kind: 'film', sceneKey: 'p:abc' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/characters/${characterId}/palettes`, { name: 'Act one', kind: 'scene', sceneKey: '6f1c2d3e-0000-4000-8000-000000000000' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/characters/${characterId}/palettes`, { name: 'Act one', swatches: ['red'] })).statusCode).toBe(400);
    const r = await call('POST', `/v1/characters/${characterId}/palettes`, { name: 'Widow’s blacks', kind: 'film', swatches: ['#1A1A1A', '#1a1a1a', '#6b2d2a'] });
    expect(r.statusCode, r.body).toBe(201);
    paletteId = r.json().palette.id as string;
    expect(r.json().palette.swatches.map((s: { hex: string }) => s.hex)).toEqual(['#1a1a1a', '#6b2d2a']);
  });

  it('edit replaces the swatches; delete removes it', async () => {
    const r = await call('PATCH', `/v1/character-palettes/${paletteId}`, { name: 'Mourning', swatches: ['#2f4f3a'] });
    expect(r.json().palette).toMatchObject({ name: 'Mourning', swatches: [{ hex: '#2f4f3a' }] });
    expect((await call('PATCH', `/v1/character-palettes/${paletteId}`, { sceneKey: 'p:abc' })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/character-palettes/${paletteId}`, { name: 'x' }, as(outsider, OTHER))).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/character-palettes/${paletteId}`)).statusCode).toBe(204);
    expect((await call('GET', `/v1/characters/${characterId}/palettes`)).json().count).toBe(0);
  });
});

describe('hair & makeup', () => {
  it('one chosen hairstyle: choosing another moves the mark; a lip reference cannot be chosen', async () => {
    const add = async (title: string, section: string, seed: number) => {
      const r = await call('POST', `/v1/characters/${characterId}/hair-makeup?projectId=${projectId}`, { title, section, sha256: await stored(seed), mediaType: 'image/png' });
      expect(r.statusCode, r.body).toBe(201);
      return r.json().item.id as string;
    };
    expect((await call('POST', `/v1/characters/${characterId}/hair-makeup?projectId=${projectId}`, { title: 'X', section: 'hair', chosen: true })).statusCode).toBe(400);
    const a = await add('Low chignon', 'hair', 20);
    const b = await add('Finger waves', 'hair', 21);
    const lips = await add('Matte berry', 'lips', 22);
    expect((await call('POST', `/v1/hair-makeup/${a}/choose`)).statusCode).toBe(200);
    expect((await call('POST', `/v1/hair-makeup/${b}/choose`)).statusCode).toBe(200);
    expect((await call('POST', `/v1/hair-makeup/${lips}/choose`)).statusCode).toBe(400);
    const items = (await call('GET', `/v1/characters/${characterId}/hair-makeup`)).json().items as { id: string; chosen: boolean; section: string }[];
    expect(items.filter((i) => i.chosen).map((i) => i.id)).toEqual([b]);
    expect((await call('POST', `/v1/hair-makeup/${a}/choose`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('an actor’s contact', () => {
  it('saves inside the org, refuses a bad email, and another org cannot read it', async () => {
    expect((await call('PATCH', `/v1/performers/${performerId}/contact`, { email: 'nope' })).statusCode).toBe(400);
    const r = await call('PATCH', `/v1/performers/${performerId}/contact`, { phone: '+91 98200 00000', email: 'mara@agency.example', agent: 'North Star Talent' });
    expect(r.json().contact).toEqual({ phone: '+91 98200 00000', email: 'mara@agency.example', agent: 'North Star Talent' });
    expect((await call('GET', `/v1/characters/${characterId}/profile`)).json().actors[0]).toMatchObject({ agent: 'North Star Talent' });
    expect((await call('GET', `/v1/performers/${performerId}/contact`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});
