/**
 * A character's profile as the teacher's eight tabs ask it (0149): identity
 * and costume questions, the gallery and its profile photo, hair and makeup
 * looks, the colours that suit and to avoid, and the moodboard references
 * with their markers. Each write is read back from the rows; each refusal is
 * checked to have written nothing; another organisation sees none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let me = '';
let them = '';
let project = '';
let character = '';
let coStar = '';

const h = (who: 'me' | 'them' = 'me') => ({ authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? me : them })}`, 'x-org-id': who === 'me' ? ORG : OTHER });
const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, who: 'me' | 'them' = 'me') =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });

/** A real object in storage, where the presigned upload would have put it. */
async function uploaded(label: string): Promise<{ sha256: string; mediaType: string }> {
  const bytes = new TextEncoder().encode(`${label}-${Math.random()}`);
  const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  await storage.put(storageKeyFor(ORG, project, sha), bytes, 'image/png');
  return { sha256: sha, mediaType: 'image/png' };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Tabs Co')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('tabs@test') returning id`;
  me = u?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('tabs-other@test') returning id`;
  them = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${me}::uuid, 'designer'), (${OTHER}, ${them}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Winter Letters') returning id`;
  project = p?.id ?? '';
  const ch = async (name: string) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${project}, ${name}, ${name}) returning id`)[0]?.id ?? '';
  character = await ch('VESNA');
  coStar = await ch('DRAGUTIN MILOSAVLJEVIC');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('identity and costume questions', () => {
  it('saves what is sent and leaves the rest as it was; a blank clears one answer', async () => {
    let r = await call('PUT', `/v1/characters/${character}/identity`, { fullName: 'Anika Rao', qLayers: 'With breaks', email: 'anika@agency.example' });
    expect(r.statusCode, r.body).toBe(200);
    r = await call('PUT', `/v1/characters/${character}/identity`, { qAction: 'Maybe', email: '' });
    expect(r.json()).toMatchObject({ fullName: 'Anika Rao', qLayers: 'With breaks', qAction: 'Maybe', email: null, phone: null });
    const [row] = await owner<{ full_name: string; q_layers: string; q_action: string; email: string | null }[]>`
      select full_name, q_layers, q_action, email from character_identity where character_id = ${character}::uuid`;
    expect(row).toEqual({ full_name: 'Anika Rao', q_layers: 'With breaks', q_action: 'Maybe', email: null });
  });

  it('refuses an answer that is not one of his, and an unknown field, by name, writing nothing', async () => {
    const bad = await call('PUT', `/v1/characters/${character}/identity`, { qOwnPieces: 'Sometimes', fullName: 'Changed' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toMatch(/^qOwnPieces /);
    const unknown = await call('PUT', `/v1/characters/${character}/identity`, { favouriteFood: 'dal' });
    expect(unknown.json().error).toBe('unknown field: favouriteFood');
    const [row] = await owner<{ full_name: string }[]>`select full_name from character_identity where character_id = ${character}::uuid`;
    expect(row?.full_name).toBe('Anika Rao');
  });
});

describe('the gallery, the profile photo, and looks that use it', () => {
  it('adds photos in order, sets one as the profile photo, and a look on a removed photo keeps its notes', async () => {
    const a = await call('POST', `/v1/characters/${character}/gallery`, { ...(await uploaded('headshot')), caption: 'Headshot' });
    expect(a.statusCode, a.body).toBe(201);
    const b = await call('POST', `/v1/characters/${character}/gallery`, await uploaded('test shoot'));
    const photos = (b.json() as { photos: { id: string; caption: string | null; url: string }[] }).photos;
    expect(photos.map((p) => p.caption)).toEqual(['Headshot', null]);
    const first = photos[0]?.id ?? '';
    const second = photos[1]?.id ?? '';

    const pic = await call('POST', `/v1/character-gallery/${first}/profile-photo`);
    expect(pic.statusCode, pic.body).toBe(200);
    const [prof] = await owner<{ photo_sha256: string }[]>`select photo_sha256 from character_profiles where character_id = ${character}::uuid`;
    const [g] = await owner<{ sha256: string }[]>`select sha256 from character_gallery where id = ${first}::uuid`;
    expect(prof?.photo_sha256).toBe(g?.sha256);

    const look = await call('POST', `/v1/characters/${character}/looks`, { name: 'Day office', galleryId: second, hairStyle: 'Slicked back', wig: 'No' });
    expect(look.statusCode, look.body).toBe(201);
    const lookId = (look.json() as { id: string }).id;
    await call('DELETE', `/v1/character-gallery/${second}`);
    const looks = (await call('GET', `/v1/characters/${character}/looks`)).json() as { looks: Record<string, unknown>[] };
    expect(looks.looks).toEqual([expect.objectContaining({ id: lookId, name: 'Day office', galleryId: null, photoUrl: null, hairStyle: 'Slicked back', wig: 'No' })]);
  });

  it('refuses a look on another character’s photo, writing no look', async () => {
    const theirs = await call('POST', `/v1/characters/${coStar}/gallery`, await uploaded('co-star'));
    const photo = ((theirs.json() as { photos: { id: string }[] }).photos[0])?.id ?? '';
    const before = await owner<{ n: number }[]>`select count(*)::int as n from character_looks where character_id = ${character}::uuid`;
    const r = await call('POST', `/v1/characters/${character}/looks`, { name: 'Borrowed', galleryId: photo });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('galleryId must be one of this character’s gallery photos, or null');
    const after = await owner<{ n: number }[]>`select count(*)::int as n from character_looks where character_id = ${character}::uuid`;
    expect(after).toEqual(before);
  });

  it('an image that never arrived in storage is refused', async () => {
    const r = await call('POST', `/v1/characters/${character}/gallery`, { sha256: 'a'.repeat(64), mediaType: 'image/png' });
    expect(r.statusCode).toBe(409);
  });
});

describe('colours that suit and to avoid', () => {
  it('adds in order, once each, lower-cased; removes one; refuses a list or a colour it does not know', async () => {
    await call('POST', `/v1/characters/${character}/colours`, { list: 'suit', hex: '#1C2330' });
    await call('POST', `/v1/characters/${character}/colours`, { list: 'suit', hex: '#4a5560' });
    await call('POST', `/v1/characters/${character}/colours`, { list: 'suit', hex: '#1c2330' });
    const r = await call('POST', `/v1/characters/${character}/colours`, { list: 'avoid', hex: '#e8d84a' });
    expect(r.json()).toEqual({ suit: ['#1c2330', '#4a5560'], avoid: ['#e8d84a'] });
    const gone = await call('DELETE', `/v1/characters/${character}/colours/suit/1c2330`);
    expect(gone.json()).toEqual({ suit: ['#4a5560'], avoid: ['#e8d84a'] });
    expect((await call('POST', `/v1/characters/${character}/colours`, { list: 'maybe', hex: '#ffffff' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/characters/${character}/colours`, { list: 'suit', hex: 'navy' })).statusCode).toBe(400);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from character_palettes where character_id = ${character}::uuid and kind in ('suit','avoid')`;
    expect(n?.n).toBe(2);
    // The earlier palette list leaves his two lists to their own tab, so they are never drawn twice.
    const listed = await call('GET', `/v1/characters/${character}/palettes`);
    expect((listed.json() as { palettes: { kind: string }[] }).palettes.filter((p) => p.kind === 'suit' || p.kind === 'avoid')).toEqual([]);
  });
});

describe('moodboard references and markers', () => {
  it('lands a reference on the character’s own board, keeps his details, and marks it with scene, location and cost', async () => {
    const board = await call('POST', `/v1/characters/${character}/reference-board`);
    expect(board.statusCode, board.body).toBe(201);
    const boardId = (board.json() as { boardId: string }).boardId;
    // The same board the second time: the answer does not move.
    expect((await call('POST', `/v1/characters/${character}/reference-board`)).json()).toMatchObject({ boardId, created: false });

    const img = await call('POST', `/v1/moodboards/${boardId}/images?projectId=${project}`, await uploaded('greatcoat'));
    expect(img.statusCode, img.body).toBe(201);
    const imageId = (img.json() as { id?: string; image?: { id: string } }).image?.id ?? (img.json() as { id: string }).id;

    const d = await call('PATCH', `/v1/moodboard-images/${imageId}/reference`, { caption: 'Faded naval greatcoat', price: '4500', tags: 'coat, wool, coat, grey', sceneLabel: '3, 5', changeNote: 'Shorten the hem' });
    expect(d.statusCode, d.body).toBe(200);
    expect(d.json().reference).toMatchObject({ caption: 'Faded naval greatcoat', priceMinor: 450000, tags: ['coat', 'wool', 'grey'], sceneLabel: '3, 5', changeNote: 'Shorten the hem', markers: [] });

    const m = await call('POST', `/v1/moodboard-images/${imageId}/markers`, { x: 0.25, y: 0.4, note: 'Coat for the war room', sceneLabel: '5', location: 'War room', cost: '1200' });
    expect(m.statusCode, m.body).toBe(201);
    const markerId = (m.json() as { id: string }).id;
    expect(m.json().reference.markers).toEqual([{ id: markerId, x: 0.25, y: 0.4, note: 'Coat for the war room', comment: 'Coat for the war room', sceneLabel: '5', location: 'War room', costMinor: 120000 }]);

    const e = await call('PATCH', `/v1/moodboard-markers/${markerId}`, { cost: '', location: 'Hangar' });
    expect(e.json().reference.markers[0]).toMatchObject({ costMinor: null, location: 'Hangar', note: 'Coat for the war room' });

    // Refusals write nothing: a marker with no note, a negative price, a pin off the picture.
    expect((await call('POST', `/v1/moodboard-images/${imageId}/markers`, { x: 0.5, y: 0.5, note: ' ' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/moodboard-images/${imageId}/markers`, { x: 1.5, y: 0.5, note: 'Off' })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/moodboard-images/${imageId}/reference`, { price: '-1' })).json().error).toBe('price must be a non-negative amount in rupees');
    const [pins] = await owner<{ n: number }[]>`select count(*)::int as n from moodboard_image_annotations where moodboard_image_id = ${imageId}::uuid`;
    expect(pins?.n).toBe(1);

    const edited = await call('PUT', `/v1/moodboard-images/${imageId}/edited`, await uploaded('edited coat'));
    expect(edited.statusCode, edited.body).toBe(200);
    const listed = (await call('GET', `/v1/characters/${character}/references`)).json() as { references: { id: string; editedUrl: string | null }[] };
    expect(listed.references.map((x) => x.id)).toEqual([imageId]);
    expect(listed.references[0]?.editedUrl).not.toBeNull();
    await call('DELETE', `/v1/moodboard-markers/${markerId}`);
    const [left] = await owner<{ n: number }[]>`select count(*)::int as n from moodboard_image_annotations where moodboard_image_id = ${imageId}::uuid`;
    expect(left?.n).toBe(0);
  });
});

describe('boundaries', () => {
  it('another organisation finds none of it', async () => {
    for (const url of [`/v1/characters/${character}/identity`, `/v1/characters/${character}/gallery`, `/v1/characters/${character}/looks`, `/v1/characters/${character}/colours`, `/v1/characters/${character}/references`]) {
      expect((await call('GET', url, undefined, 'them')).statusCode, url).toBe(404);
    }
  });

  it('an archived production’s character is read-only, in the app’s one sentence', async () => {
    await owner`update projects set archived_at = now() where id = ${project}::uuid`;
    try {
      const r = await call('PUT', `/v1/characters/${character}/identity`, { fullName: 'Late change' });
      expect(r.statusCode).toBe(409);
      expect(r.json().error).toBe('This production is archived — restore it to change it.');
      expect((await call('POST', `/v1/characters/${character}/colours`, { list: 'suit', hex: '#000000' })).statusCode).toBe(409);
    } finally {
      await owner`update projects set archived_at = null where id = ${project}::uuid`;
    }
  });
});
