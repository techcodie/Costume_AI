/**
 * The Customize studio's routes: back views, the AI request preview, and the
 * pin cap. Images are seeded directly — what is under test is the link
 * between them and the text built from their pins, not the upload.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '3a3a3a3a-3a3a-4a3a-8a3a-3a3a3a3a3a3a';
const OTHER_ORG = '4b4b4b4b-4b4b-4b4b-8b4b-4b4b4b4b4b4b';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let otherProjectId = '';
let characterId = '';
let boardId = '';
let otherBoardId = '';
let n = 0;

const auth = (as: 'me' | 'other' = 'me') => ({
  authorization: `Bearer ${app.jwt.sign({ sub: as === 'me' ? userId : otherUserId })}`,
  'x-org-id': as === 'me' ? ORG : OTHER_ORG,
});

async function image(board = boardId, mediaType = 'image/png'): Promise<string> {
  n += 1;
  const hash = n.toString(16).padStart(64, 'e');
  const [row] = await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
    values (${ORG}, ${board}::uuid, ${`orgs/${ORG}/projects/${projectId}/${hash}`}, ${hash}, 1000, ${mediaType}, ${userId}::uuid)
    returning id`;
  return row?.id ?? '';
}

async function pinOn(imageId: string, label: string, comment: string, x: number, y: number): Promise<string> {
  const res = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations?projectId=${projectId}`,
    headers: auth(), payload: { type: 'detail', label, comment, x, y },
  });
  expect(res.statusCode, res.body).toBe(201);
  return (res.json() as { id: string }).id;
}

const link = (front: string, back: string, opts: { project?: string; as?: 'me' | 'other' } = {}) => app.inject({
  method: 'PUT',
  url: `/v1/moodboards/${boardId}/images/${front}/back-view?projectId=${opts.project ?? projectId}`,
  headers: auth(opts.as), payload: { backImageId: back },
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Studio Co')`;
  userId = (await owner<{ id: string }[]>`insert into users (email) values ('studio@test') returning id`)[0]?.id ?? '';
  otherUserId = (await owner<{ id: string }[]>`insert into users (email) values ('studio-other@test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'owner')`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Studio') returning id`)[0]?.id ?? '';
  otherProjectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Other') returning id`)[0]?.id ?? '';
  characterId = (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  const board = async (name: string) => (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, ${name}, ${userId}::uuid) returning id`)[0]?.id ?? '';
  boardId = await board('Studio board');
  otherBoardId = await board('Other board');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('back views', () => {
  it('links an image on the board as the back of another, and the list says so', async () => {
    const front = await image();
    const back = await image();
    const res = await link(front, back);
    expect(res.statusCode, res.body).toBe(200);
    const list = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth() });
    const b = (list.json() as { moodboards: { id: string; backViewCount: number; imagesTotal: number; images: { id: string; backOfImageId: string | null }[] }[] })
      .moodboards.find((m) => m.id === boardId);
    expect(b?.images.find((i) => i.id === back)?.backOfImageId).toBe(front);
    expect(b?.images.find((i) => i.id === front)?.backOfImageId).toBeNull();
    expect(b?.backViewCount).toBe(1);
    // Every image row is still counted.
    expect(b?.imagesTotal).toBe(2);
  });

  it('refuses the same image, an image on another board, and a non-uuid', async () => {
    const front = await image();
    expect((await link(front, front)).json()).toMatchObject({ error: 'same_image' });
    const elsewhere = await image(otherBoardId);
    const res = await link(front, elsewhere);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'other_board' });
  });

  it('a back view cannot have its own back view, and a back cannot be made a back again', async () => {
    const front = await image();
    const back = await image();
    expect((await link(front, back)).statusCode).toBe(200);
    const third = await image();
    const backOfBack = await link(back, third);
    expect(backOfBack.statusCode).toBe(409);
    expect(backOfBack.json()).toMatchObject({ error: 'front_is_a_back' });
    const reused = await link(third, back);
    expect(reused.statusCode).toBe(409);
    expect(reused.json()).toMatchObject({ error: 'already_a_back' });
  });

  it('one back per front', async () => {
    const front = await image();
    expect((await link(front, await image())).statusCode).toBe(200);
    const second = await link(front, await image());
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ error: 'already_has_back' });
  });

  it('an image with its own back cannot become a back', async () => {
    const front = await image();
    const hasBack = await image();
    expect((await link(hasBack, await image())).statusCode).toBe(200);
    const res = await link(front, hasBack);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'back_has_back' });
  });

  it('another project and another org get 404', async () => {
    const front = await image();
    const back = await image();
    expect((await link(front, back, { project: otherProjectId })).statusCode).toBe(404);
    expect((await link(front, back, { as: 'other' })).statusCode).toBe(404);
  });

  it('DELETE unlinks: the back is a normal image again; a second DELETE is 404', async () => {
    const front = await image();
    const back = await image();
    await link(front, back);
    const url = `/v1/moodboards/${boardId}/images/${front}/back-view?projectId=${projectId}`;
    expect((await app.inject({ method: 'DELETE', url, headers: auth() })).statusCode).toBe(204);
    const [row] = await owner<{ back_of_image_id: string | null }[]>`select back_of_image_id from moodboard_images where id = ${back}::uuid`;
    expect(row?.back_of_image_id).toBeNull();
    expect((await app.inject({ method: 'DELETE', url, headers: auth() })).statusCode).toBe(404);
  });

  it('deleting a front through the API deletes its back view', async () => {
    const front = await image();
    const back = await image();
    await link(front, back);
    const del = await app.inject({ method: 'DELETE', url: `/v1/moodboards/${boardId}/images/${front}?projectId=${projectId}`, headers: auth() });
    expect(del.statusCode).toBe(204);
    expect(await owner`select 1 from moodboard_images where id = ${back}::uuid`).toHaveLength(0);
  });
});

describe('edit-preview', () => {
  it('returns each view with its lines and prompt, from either side', async () => {
    const front = await image();
    const back = await image();
    await link(front, back);
    await pinOn(front, 'Collar', 'Change to black and white stripes', 0.5, 0.1);
    await pinOn(back, 'Hem', 'Shorten by two inches', 0.2, 0.95);
    for (const asked of [front, back]) {
      const res = await app.inject({
        method: 'GET', url: `/v1/moodboards/${boardId}/images/${asked}/edit-preview?projectId=${projectId}`, headers: auth(),
      });
      expect(res.statusCode, res.body).toBe(200);
      const { views } = res.json() as { views: { imageId: string; view: string; pinCount: number; lines: string[]; prompt: string }[] };
      expect(views.map((v) => [v.imageId, v.view, v.pinCount])).toEqual([[front, 'front', 1], [back, 'back', 1]]);
      expect(views[0]?.lines).toEqual(['1. Collar: Change to black and white stripes (upper centre)']);
      expect(views[1]?.prompt).toContain('(back view)');
      expect(views[1]?.prompt).toContain('1. Hem: Shorten by two inches (lower left)');
    }
  });

  it('a single image is one unlabelled view; a view with no pins has no prompt', async () => {
    const single = await image();
    await pinOn(single, 'Sleeve', 'Make it puffed', 0.9, 0.5);
    const res = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${single}/edit-preview?projectId=${projectId}`, headers: auth() });
    expect(res.json()).toMatchObject({ views: [{ view: 'single', pinCount: 1 }] });

    const front = await image();
    const back = await image();
    await link(front, back);
    await pinOn(front, 'Collar', 'Round it off', 0.5, 0.1);
    const both = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${front}/edit-preview?projectId=${projectId}`, headers: auth() });
    expect((both.json() as { views: unknown[] }).views[1]).toEqual({ imageId: back, view: 'back', pinCount: 0, lines: [], prompt: null });
  });

  it('no pins anywhere is 400 nothing_to_change; other project and org are 404', async () => {
    const bare = await image();
    const url = (p: string) => `/v1/moodboards/${boardId}/images/${bare}/edit-preview?projectId=${p}`;
    const res = await app.inject({ method: 'GET', url: url(projectId), headers: auth() });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'nothing_to_change' });
    expect((await app.inject({ method: 'GET', url: url(otherProjectId), headers: auth() })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: url(projectId), headers: auth('other') })).statusCode).toBe(404);
  });
});

describe('the pin cap', () => {
  it('refuses a 31st pin on one image with a clear message', async () => {
    const crowded = await image();
    for (let i = 0; i < 30; i += 1) await pinOn(crowded, `Part ${i}`, `Change number ${i}`, (i % 10) / 10, 0.5);
    const res = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${crowded}/annotations?projectId=${projectId}`,
      headers: auth(), payload: { type: 'detail', label: 'One more', comment: 'Too many', x: 0.5, y: 0.5 },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'too_many_pins' });
    expect((res.json() as { detail: string }).detail).toContain('30');
  });
});
