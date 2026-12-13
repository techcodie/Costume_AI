/**
 * AI edits of a reference, with the fake provider (IMAGE_PROVIDER=fake for
 * the file) or a stand-in passed to the server. Real Postgres, real MinIO.
 *
 * Asserted as what must be IMPOSSIBLE, never as timings: no edit without a
 * stored object, no edit without a pins snapshot, no overwrite of an earlier
 * version, no second payment for one click, no row past the limit.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readMoodboardConfig } from '../src/moodboards/config.js';
import { editGarmentImage, ImageRefused, type GeneratedImage } from '../src/images/provider.js';
import { fakeGarmentImage } from '../src/images/fake-image.js';
import type { EditImageFn } from '../src/routes/moodboard-edits.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c';
const OTHER_ORG = '6d6d6d6d-6d6d-4d6d-8d6d-6d6d6d6d6d6d';
const storage = createS3Storage(TEST_STORAGE);

let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let otherProjectId = '';
let boardId = '';
let app: FastifyInstance;
const servers: FastifyInstance[] = [];
let n = 0;
const previousProvider = process.env['IMAGE_PROVIDER'];

async function server(over: { ceiling?: number; editImage?: EditImageFn; poolSize?: number } = {}): Promise<FastifyInstance> {
  const s = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: over.poolSize ?? 2, storage: TEST_STORAGE,
    moodboards: { ...readMoodboardConfig({}), ...(over.ceiling === undefined ? {} : { editMonthlyCeilingUsd: over.ceiling }) },
    ...(over.editImage === undefined ? {} : { moodboardEdits: { editImage: over.editImage } }),
  });
  await s.ready();
  servers.push(s);
  return s;
}

const auth = (s: FastifyInstance, as: 'me' | 'other' = 'me') => ({
  authorization: `Bearer ${s.jwt.sign({ sub: as === 'me' ? userId : otherUserId })}`,
  'x-org-id': as === 'me' ? ORG : OTHER_ORG,
});

/** A real stored image on the board: the bytes PUT to storage under the derived key. */
async function image(mediaType = 'image/png'): Promise<string> {
  n += 1;
  const bytes = png(8, 8, [n * 7 % 255, 40, 90]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = storageKeyFor(ORG, projectId, sha);
  await storage.put(key, new Uint8Array(bytes), mediaType);
  const [row] = await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
    values (${ORG}, ${boardId}::uuid, ${key}, ${sha}, ${bytes.length}, ${mediaType}, ${userId}::uuid) returning id`;
  return row?.id ?? '';
}

async function pin(s: FastifyInstance, imageId: string, label: string, comment: string, x = 0.5, y = 0.5): Promise<string> {
  const res = await s.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations?projectId=${projectId}`,
    headers: auth(s), payload: { type: 'detail', label, comment, x, y },
  });
  expect(res.statusCode, res.body).toBe(201);
  return (res.json() as { id: string }).id;
}

async function linkBack(s: FastifyInstance, front: string, back: string): Promise<void> {
  const res = await s.inject({
    method: 'PUT', url: `/v1/moodboards/${boardId}/images/${front}/back-view?projectId=${projectId}`,
    headers: auth(s), payload: { backImageId: back },
  });
  expect(res.statusCode, res.body).toBe(200);
}

const edit = (s: FastifyInstance, imageId: string, key: string, payload: Record<string, unknown> = {}, opts: { project?: string; as?: 'me' | 'other' } = {}) => s.inject({
  method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/edits?projectId=${opts.project ?? projectId}`,
  headers: { ...auth(s, opts.as), 'idempotency-key': key }, payload,
});

async function editRows(imageId?: string): Promise<{ id: string; seq: number; storage_key: string; provider: string; prompt: string; pins_snapshot: unknown }[]> {
  return imageId === undefined
    ? owner`select id, seq, storage_key, provider, prompt, pins_snapshot from moodboard_image_edits order by created_at`
    : owner`select id, seq, storage_key, provider, prompt, pins_snapshot from moodboard_image_edits where moodboard_image_id = ${imageId}::uuid order by seq`;
}

beforeAll(async () => {
  process.env['IMAGE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Edit Co')`;
  userId = (await owner<{ id: string }[]>`insert into users (email) values ('edits@test') returning id`)[0]?.id ?? '';
  otherUserId = (await owner<{ id: string }[]>`insert into users (email) values ('edits-other@test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'owner')`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Edits') returning id`)[0]?.id ?? '';
  otherProjectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Elsewhere') returning id`)[0]?.id ?? '';
  const characterId = (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  boardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Edit board', ${userId}::uuid) returning id`)[0]?.id ?? '';
  app = await server();
}, 60_000);

afterAll(async () => {
  for (const s of servers) await s.close();
  await owner?.end({ timeout: 5 });
  if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
  else process.env['IMAGE_PROVIDER'] = previousProvider;
});

describe('estimate, then edit', () => {
  it('stores exactly the previewed prompt and pins, as fake; seq 1 then 2; earlier bytes untouched; base chaining', async () => {
    const front = await image();
    await pin(app, front, 'Collar', 'Change to black and white stripes', 0.5, 0.1);

    const estimate = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${front}/edit-estimate?projectId=${projectId}`, headers: auth(app) });
    expect(estimate.statusCode, estimate.body).toBe(200);
    const est = estimate.json() as { views: { calls: number; costPerCallUsd: number }[]; totalUsd: number; provider: { state: string }; limit: { ceilingUsd: number; spentUsd: number; remainingUsd: number } };
    expect(est.views[0]?.calls).toBe(1);
    expect(est.totalUsd).toBeGreaterThan(0);
    expect(est.provider.state).toBe('fake');
    expect(est.limit).toMatchObject({ ceilingUsd: 10, spentUsd: 0, remainingUsd: 10 });

    const preview = (await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${front}/edit-preview?projectId=${projectId}`, headers: auth(app) })).json() as { views: { prompt: string }[] };

    const first = await edit(app, front, 'click-1');
    expect(first.statusCode, first.body).toBe(201);
    const [row1] = await editRows(front);
    expect(row1).toMatchObject({ seq: 1, provider: 'fake', prompt: preview.views[0]?.prompt });
    expect(row1?.pins_snapshot).toEqual([expect.objectContaining({ label: 'Collar', comment: 'Change to black and white stripes', x: 0.5, y: 0.1 })]);
    const bytes1 = await storage.get(row1?.storage_key ?? '');
    const sha1 = createHash('sha256').update(bytes1).digest('hex');

    await pin(app, front, 'Hem', 'Shorten by a hand', 0.5, 0.9);
    const second = await edit(app, front, 'click-2', { base: { front: row1?.id } });
    expect(second.statusCode, second.body).toBe(201);
    const rows = await editRows(front);
    expect(rows.map((r) => r.seq)).toEqual([1, 2]);
    const [base] = await owner<{ base_edit_id: string | null }[]>`select base_edit_id from moodboard_image_edits where id = ${rows[1]?.id ?? ''}::uuid`;
    expect(base?.base_edit_id).toBe(row1?.id);
    // The first version's object is byte-identical afterwards.
    expect(createHash('sha256').update(await storage.get(row1?.storage_key ?? '')).digest('hex')).toBe(sha1);
    expect(rows[1]?.storage_key).not.toBe(row1?.storage_key);

    const list = (await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${front}/edits?projectId=${projectId}`, headers: auth(app) })).json() as { edits: { seq: number; url: string; provider: string; baseEditId: string | null }[] };
    expect(list.edits.map((e) => e.seq)).toEqual([2, 1]);
    expect(list.edits.every((e) => e.url.startsWith('http'))).toBe(true);
  });

  it('a base edit from another image is refused', async () => {
    const a = await image();
    const b = await image();
    await pin(app, a, 'Sleeve', 'Make it longer');
    await pin(app, b, 'Sleeve', 'Make it shorter');
    expect((await edit(app, b, 'b-1')).statusCode).toBe(201);
    const [onB] = await editRows(b);
    const res = await edit(app, a, 'a-1', { base: { front: onB?.id } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'base_not_this_image' });
    expect(await editRows(a)).toHaveLength(0);
  });
});

describe('refusals', () => {
  it('nothing_to_change, cannot_edit_gif, a missing Idempotency-Key, other project and other org', async () => {
    const bare = await image();
    expect((await edit(app, bare, 'k')).json()).toMatchObject({ error: 'nothing_to_change' });
    const gif = await image('image/gif');
    await pin(app, gif, 'Bow', 'Make the bow larger');
    const gifRes = await edit(app, gif, 'g');
    expect(gifRes.statusCode).toBe(415);
    expect(gifRes.json()).toMatchObject({ error: 'cannot_edit_gif' });
    const res = await app.inject({ method: 'POST', url: `/v1/moodboards/${boardId}/images/${gif}/edits?projectId=${projectId}`, headers: auth(app), payload: {} });
    expect(res.statusCode).toBe(400);
    const ok = await image();
    await pin(app, ok, 'Cuff', 'Add a button');
    expect((await edit(app, ok, 'p', {}, { project: otherProjectId })).statusCode).toBe(404);
    expect((await edit(app, ok, 'o', {}, { as: 'other' })).statusCode).toBe(404);
    expect(await editRows(ok)).toHaveLength(0);
  });

  it('a picture that came from Pinterest is refused before any spend: 422 pinterest_not_editable, no row', async () => {
    // Pinterest's guidelines forbid making new content from a pin (src/moodboards/pinterest-policy.ts).
    const fromPin = await image();
    await owner`update moodboard_images set source_kind = 'pinterest_link', source_url = 'https://www.pinterest.com/pin/4242/',
      rights_confirmed_by = ${userId}::uuid, rights_confirmed_at = now() where id = ${fromPin}::uuid`;
    await pin(app, fromPin, 'Hem', 'Shorten the hem');
    const res = await edit(app, fromPin, 'pinterest-1');
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json()).toMatchObject({ error: 'pinterest_not_editable' });
    expect(await editRows(fromPin)).toHaveLength(0);
    // An upload with the same pin text is still edited: the refusal is about the source, nothing else.
    const own = await image();
    await pin(app, own, 'Hem', 'Shorten the hem');
    expect((await edit(app, own, 'own-1')).statusCode).toBe(201);
  });

  it('the same Idempotency-Key twice is one run, and pays once', async () => {
    const img = await image();
    await pin(app, img, 'Belt', 'Make it narrower');
    let calls = 0;
    const counting = await server({ editImage: async (prompt, ref) => { calls += 1; return editGarmentImage(prompt, ref); } });
    expect((await edit(counting, img, 'same')).statusCode).toBe(201);
    const again = await edit(counting, img, 'same');
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ replayed: true });
    expect(calls).toBe(1);
    expect(await editRows(img)).toHaveLength(1);
  });

  it('a second request while the first holds the lock gets 409 edit_in_progress; exactly one row results', async () => {
    const img = await image();
    await pin(app, img, 'Collar', 'Round the collar');
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let entered: () => void = () => {};
    const inProvider = new Promise<void>((resolve) => { entered = resolve; });
    const waiting = await server({
      poolSize: 3,
      editImage: async (prompt) => { entered(); await gate; return fakeGarmentImage(prompt); },
    });
    const firstRun = edit(waiting, img, 'first');
    await inProvider; // the first request now holds the lock, inside the provider call
    const second = await edit(waiting, img, 'second');
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ error: 'edit_in_progress' });
    const retry = await edit(waiting, img, 'first');
    expect(retry.statusCode).toBe(409);
    release();
    expect((await firstRun).statusCode).toBe(201);
    expect(await editRows(img)).toHaveLength(1);
  });
});

describe('one click, two requests', () => {
  it('front then back under one Idempotency-Key are one run; repeating either replays it', async () => {
    const front = await image();
    const back = await image();
    await linkBack(app, front, back);
    await pin(app, front, 'Collar', 'Change to corduroy');
    await pin(app, back, 'Yoke', 'Add smocking');
    const a = await edit(app, front, 'one-click', { views: ['front'] });
    const b = await edit(app, front, 'one-click', { views: ['back'] });
    expect(a.statusCode, a.body).toBe(201);
    expect(b.statusCode, b.body).toBe(201);
    expect((a.json() as { runId: string }).runId).toBe((b.json() as { runId: string }).runId);
    const replay = await edit(app, front, 'one-click', { views: ['back'] });
    expect(replay.statusCode).toBe(200);
    expect(await editRows(back)).toHaveLength(1);
    expect(await editRows(front)).toHaveLength(1);
  });
});

describe('the spending limit', () => {
  it('answers 409 ceiling_reached with the figures, and creates no row and no object', async () => {
    const img = await image();
    await pin(app, img, 'Lining', 'Change to silk');
    // Spend already recorded this month, seeded as rows.
    const seededHash = 'a'.repeat(63) + '1';
    const seedImage = await image();
    await owner`
      insert into moodboard_image_edits (org_id, project_id, moodboard_image_id, run_id, seq, request_key, prompt, pins_snapshot,
        storage_key, content_hash, byte_size, media_type, width, height, provider, model, input_tokens, output_tokens, cost_usd, created_by)
      values (${ORG}, ${projectId}::uuid, ${seedImage}::uuid, gen_random_uuid(), 1, 'seed', 'seeded spend', ${owner.json([{ id: 'x' }])},
        ${storageKeyFor(ORG, projectId, seededHash)}, ${seededHash}, 10, 'image/png', 1, 1, 'fake', 'gpt-image-2', 1, 1, 0.5, ${userId}::uuid)`;
    let calls = 0;
    const tiny = await server({ ceiling: 0.5, editImage: async (prompt) => { calls += 1; return fakeGarmentImage(prompt); } });
    const before = (await editRows()).length;
    const objectsBefore = await owner<{ n: number }[]>`select count(*)::int as n from moodboard_image_edits`;
    const res = await edit(tiny, img, 'over');
    expect(res.statusCode).toBe(409);
    const body = res.json() as { error: string; spentUsd: number; ceilingUsd: number };
    expect(body.error).toBe('ceiling_reached');
    expect(body.ceilingUsd).toBe(0.5);
    expect(body.spentUsd).toBeGreaterThanOrEqual(0.5);
    expect((await editRows()).length).toBe(before);
    expect(objectsBefore[0]?.n).toBe(before);
    // The provider was never asked, so nothing was stored or paid.
    expect(calls).toBe(0);
  });
});

describe('providers that fail', () => {
  it('no key and no fake: 503 with the provider message', async () => {
    const img = await image();
    await pin(app, img, 'Hood', 'Add a hood');
    const saved = { p: process.env['IMAGE_PROVIDER'], i: process.env['IMAGE_API_KEY'], o: process.env['OPENAI_API_KEY'] };
    delete process.env['IMAGE_PROVIDER'];
    delete process.env['IMAGE_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      const res = await edit(app, img, 'nokey');
      expect(res.statusCode).toBe(503);
      expect((res.json() as { detail: string }).detail).toContain('IMAGE_API_KEY');
    } finally {
      process.env['IMAGE_PROVIDER'] = saved.p ?? 'fake';
      if (saved.i !== undefined) process.env['IMAGE_API_KEY'] = saved.i;
      if (saved.o !== undefined) process.env['OPENAI_API_KEY'] = saved.o;
    }
    expect(await editRows(img)).toHaveLength(0);
  });

  it('null for the back only: the front is kept, failedViews is [back], 201', async () => {
    const front = await image();
    const back = await image();
    await linkBack(app, front, back);
    await pin(app, front, 'Collar', 'Change to velvet');
    await pin(app, back, 'Yoke', 'Add a pleat');
    const backFails = await server({
      editImage: async (prompt): Promise<GeneratedImage | null> => (prompt.includes('(back view)') ? null : fakeGarmentImage(prompt)),
    });
    const res = await edit(backFails, front, 'partial');
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ failedViews: ['back'] });
    expect(await editRows(front)).toHaveLength(1);
    expect(await editRows(back)).toHaveLength(0);
  });

  it('null for every view: 502 and nothing stored', async () => {
    const img = await image();
    await pin(app, img, 'Sash', 'Widen the sash');
    const none = await server({ editImage: async () => null });
    const res = await edit(none, img, 'none');
    expect(res.statusCode).toBe(502);
    expect(await editRows(img)).toHaveLength(0);
  });
  it('refused by the safety system: 422 image_refused with a reason, nothing stored', async () => {
    const img = await image();
    await pin(app, img, 'Logo', 'Swap the logo');
    const refusing = await server({ editImage: async () => { throw new ImageRefused(); } });
    const res = await edit(refusing, img, 'refused');
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json()).toMatchObject({ error: 'image_refused' });
    expect(await editRows(img)).toHaveLength(0);
  });
});

describe('append-only, enforced', () => {
  it('UPDATE and DELETE on moodboard_image_edits as the app role are refused', async () => {
    const appSql = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      await appSql`select set_config('app.current_org', ${ORG}, false)`;
      const [some] = await appSql<{ id: string }[]>`select id from moodboard_image_edits limit 1`;
      expect(some).toBeDefined();
      for (const attempt of [
        () => appSql`update moodboard_image_edits set prompt = 'rewritten' where id = ${some?.id ?? ''}::uuid`,
        () => appSql`delete from moodboard_image_edits where id = ${some?.id ?? ''}::uuid`,
      ]) {
        let caught: unknown;
        try { await attempt(); } catch (error) { caught = error; }
        expect((caught as { code?: string } | undefined)?.code).toBe('42501');
      }
    } finally {
      await appSql.end({ timeout: 5 });
    }
  });

  it('every edit row has its stored object and a non-empty pins snapshot', async () => {
    const rows = await editRows();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows.filter((r) => r.prompt !== 'seeded spend')) {
      expect(await storage.head(row.storage_key)).not.toBeNull();
      expect(Array.isArray(row.pins_snapshot) && (row.pins_snapshot as unknown[]).length > 0).toBe(true);
    }
  });
});
