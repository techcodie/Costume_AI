/**
 * Team comments: permissions, anchors, mentions, unread counts, what a deleted
 * pin leaves behind, and the delete-impact counts. Three people in one org —
 * an owner, a designer, a viewer — and one in another org.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { png } from './fake-pinterest.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e';
const OTHER_ORG = '8f8f8f8f-8f8f-4f8f-8f8f-8f8f8f8f8f8f';
const storage = createS3Storage(TEST_STORAGE);
const previousProvider = process.env['IMAGE_PROVIDER'];

let app: FastifyInstance;
let owner: postgres.Sql;
const people: Record<'owner' | 'designer' | 'viewer' | 'outsider', string> = { owner: '', designer: '', viewer: '', outsider: '' };
let projectId = '';
let otherProjectId = '';
let boardId = '';
let n = 0;

type Who = keyof typeof people;
const auth = (who: Who) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: people[who] })}`,
  'x-org-id': who === 'outsider' ? OTHER_ORG : ORG,
});
const q = (project = projectId) => `?projectId=${project}`;

async function image(): Promise<string> {
  n += 1;
  const bytes = png(6, 6, [n * 11 % 255, 100, 50]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  const key = storageKeyFor(ORG, projectId, sha);
  await storage.put(key, new Uint8Array(bytes), 'image/png');
  const [row] = await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
    values (${ORG}, ${boardId}::uuid, ${key}, ${sha}, ${bytes.length}, 'image/png', ${people.owner}::uuid) returning id`;
  return row?.id ?? '';
}

async function pin(imageId: string, label: string): Promise<string> {
  const res = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations${q()}`, headers: auth('designer'),
    payload: { type: 'detail', label, comment: `Change the ${label.toLowerCase()}`, x: 0.4, y: 0.4 },
  });
  expect(res.statusCode, res.body).toBe(201);
  return (res.json() as { id: string }).id;
}

const startThread = (imageId: string, anchor: Record<string, unknown>, body: string, who: Who = 'designer', project = projectId) => app.inject({
  method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/threads${q(project)}`, headers: auth(who), payload: { anchor, body },
});

const threadsOf = async (imageId: string, who: Who = 'designer', status = 'all') => {
  const res = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${imageId}/threads${q()}&status=${status}`, headers: auth(who) });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as {
    threads: { id: string; anchor: Record<string, unknown>; status: string; comments: Record<string, unknown>[]; unread: number }[];
    openCount: number; resolvedCount: number; unreadCount: number; me: { canWrite: boolean };
  };
};

beforeAll(async () => {
  process.env['IMAGE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  for (const org of [ORG, OTHER_ORG]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Comment Co')`;
  for (const [who, name] of [['owner', 'Olga Owner'], ['designer', ''], ['viewer', 'Vera Viewer'], ['outsider', 'Otto Outside']] as const) {
    const [u] = await owner<{ id: string }[]>`
      insert into users (email, display_name) values (${`${who}.person@comments.test`}, ${name === '' ? null : name}) returning id`;
    people[who] = u?.id ?? '';
  }
  for (const who of ['owner', 'designer', 'viewer'] as const) {
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${people[who]}::uuid, ${who})`;
  }
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${people.outsider}::uuid, 'owner')`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Comments') returning id`)[0]?.id ?? '';
  otherProjectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Elsewhere') returning id`)[0]?.id ?? '';
  const characterId = (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`)[0]?.id ?? '';
  boardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}::uuid, 'character', ${characterId}::uuid, 'Comment board', ${people.owner}::uuid) returning id`)[0]?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
  else process.env['IMAGE_PROVIDER'] = previousProvider;
});

describe('GET /v1/org/members', () => {
  it('lists the org with display names (or the email\'s local part), and never an email address', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/org/members', headers: auth('designer') });
    expect(res.statusCode).toBe(200);
    const members = res.json() as { id: string; displayName: string; role: string }[];
    expect(members).toHaveLength(3);
    expect(members.find((m) => m.id === people.designer)?.displayName).toBe('designer.person');
    expect(members.find((m) => m.id === people.owner)).toMatchObject({ displayName: 'Olga Owner', role: 'owner' });
    expect(res.body).not.toContain('@comments.test');
    expect(members.some((m) => m.id === people.outsider)).toBe(false);
  });
});

describe('permissions', () => {
  it('a viewer reads but cannot post, reply, resolve or reopen', async () => {
    const img = await image();
    expect((await startThread(img, { kind: 'image' }, 'The whole look works', 'viewer')).statusCode).toBe(403);
    const ok = await startThread(img, { kind: 'image' }, 'The whole look works');
    const threadId = (ok.json() as { id: string }).id;
    const reply = await app.inject({ method: 'POST', url: `/v1/moodboard-threads/${threadId}/comments${q()}`, headers: auth('viewer'), payload: { body: 'Agreed with this' } });
    expect(reply.statusCode).toBe(403);
    expect(reply.json()).toMatchObject({ error: 'Viewers can read comments but not post' });
    expect((await app.inject({ method: 'POST', url: `/v1/moodboard-threads/${threadId}/resolve${q()}`, headers: auth('viewer') })).statusCode).toBe(403);
    const seen = await threadsOf(img, 'viewer');
    expect(seen.threads).toHaveLength(1);
    expect(seen.me.canWrite).toBe(false);
  });

  it('only the author edits; the owner may delete another\'s comment; delete clears the body', async () => {
    const img = await image();
    const started = await startThread(img, { kind: 'image' }, 'First thoughts on the coat');
    const thread = started.json() as { comments: { id: string }[] };
    const commentId = thread.comments[0]?.id ?? '';
    const byOwner = await app.inject({ method: 'PATCH', url: `/v1/moodboard-comments/${commentId}${q()}`, headers: auth('owner'), payload: { body: 'Rewritten by somebody else' } });
    expect(byOwner.statusCode).toBe(403);
    const byAuthor = await app.inject({ method: 'PATCH', url: `/v1/moodboard-comments/${commentId}${q()}`, headers: auth('designer'), payload: { body: 'Second thoughts on the coat' } });
    expect(byAuthor.statusCode).toBe(200);
    const del = await app.inject({ method: 'DELETE', url: `/v1/moodboard-comments/${commentId}${q()}`, headers: auth('owner') });
    expect(del.statusCode).toBe(204);
    const [row] = await owner<{ body: string; deleted_at: Date | null }[]>`select body, deleted_at from moodboard_comments where id = ${commentId}::uuid`;
    expect(row?.body).toBe('');
    expect(row?.deleted_at).not.toBeNull();
    const shown = (await threadsOf(img)).threads[0]?.comments[0];
    expect(shown).toMatchObject({ deleted: true });
    expect(shown).not.toHaveProperty('body');
    const editDeleted = await app.inject({ method: 'PATCH', url: `/v1/moodboard-comments/${commentId}${q()}`, headers: auth('designer'), payload: { body: 'Back from the dead' } });
    expect(editDeleted.statusCode).toBe(409);
  });

  it('a designer cannot delete somebody else\'s comment', async () => {
    const img = await image();
    const started = await startThread(img, { kind: 'image' }, 'Owner note on lining', 'owner');
    const commentId = (started.json() as { comments: { id: string }[] }).comments[0]?.id ?? '';
    expect((await app.inject({ method: 'DELETE', url: `/v1/moodboard-comments/${commentId}${q()}`, headers: auth('designer') })).statusCode).toBe(403);
  });

  it('another org and a wrong project get 404 on every route', async () => {
    const img = await image();
    const started = await startThread(img, { kind: 'image' }, 'Project scoped thread');
    const threadId = (started.json() as { id: string }).id;
    const commentId = (started.json() as { comments: { id: string }[] }).comments[0]?.id ?? '';
    expect((await startThread(img, { kind: 'image' }, 'From outside', 'outsider')).statusCode).toBe(404);
    expect((await startThread(img, { kind: 'image' }, 'Wrong project', 'designer', otherProjectId)).statusCode).toBe(404);
    for (const [method, url] of [
      ['POST', `/v1/moodboard-threads/${threadId}/comments`],
      ['POST', `/v1/moodboard-threads/${threadId}/resolve`],
      ['PATCH', `/v1/moodboard-comments/${commentId}`],
      ['DELETE', `/v1/moodboard-comments/${commentId}`],
    ] as const) {
      const wrongProject = await app.inject({ method, url: `${url}${q(otherProjectId)}`, headers: auth('designer'), payload: method === 'DELETE' ? undefined : { body: 'Should not land' } });
      expect(wrongProject.statusCode, `${method} ${url}`).toBe(404);
      const outsider = await app.inject({ method, url: `${url}${q()}`, headers: auth('outsider'), payload: method === 'DELETE' ? undefined : { body: 'Should not land' } });
      expect(outsider.statusCode, `${method} ${url} as outsider`).toBe(404);
    }
  });
});

describe('anchors', () => {
  it('pin, point and edit anchors must belong to this image', async () => {
    const a = await image();
    const b = await image();
    const pinOnB = await pin(b, 'Cuff');
    expect((await startThread(a, { kind: 'pin', annotationId: pinOnB }, 'Wrong image pin')).statusCode).toBe(400);
    expect((await startThread(a, { kind: 'point', x: 1.2, y: 0.5 }, 'Off the picture')).statusCode).toBe(400);
    expect((await startThread(a, { kind: 'point', x: 0.5 }, 'Half a point')).statusCode).toBe(400);
    await pin(b, 'Belt');
    const edit = await app.inject({ method: 'POST', url: `/v1/moodboards/${boardId}/images/${b}/edits${q()}`, headers: { ...auth('designer'), 'idempotency-key': `anchor-${b}` }, payload: {} });
    expect(edit.statusCode, edit.body).toBe(201);
    const editId = (edit.json() as { edits: { id: string }[] }).edits[0]?.id ?? '';
    expect((await startThread(a, { kind: 'edit', editId }, 'Wrong image version')).statusCode).toBe(400);
    const onVersion = await startThread(b, { kind: 'edit', editId, x: 0.2, y: 0.3 }, 'The cuff came out well');
    expect(onVersion.statusCode).toBe(201);
    expect(onVersion.json()).toMatchObject({ anchor: { kind: 'edit', editId, seq: 1, x: 0.2, y: 0.3 } });
  });

  it('a point stored as 0.1234567 reads back as the number 0.123457', async () => {
    const img = await image();
    const res = await startThread(img, { kind: 'point', x: 0.1234567, y: 0.5 }, 'Precision check here');
    expect(res.statusCode).toBe(201);
    expect((res.json() as { anchor: { x: number } }).anchor.x).toBe(0.123457);
  });

  it('a deleted pin turns its threads into "removed" with the snapshot', async () => {
    const img = await image();
    const pinId = await pin(img, 'Collar');
    await startThread(img, { kind: 'pin', annotationId: pinId }, 'Collar looks too wide');
    expect((await threadsOf(img)).threads[0]?.anchor).toMatchObject({ kind: 'pin', removed: false, label: 'Collar', pinNumber: 1 });
    await app.inject({ method: 'DELETE', url: `/v1/moodboards/${boardId}/images/${img}/annotations/${pinId}${q()}`, headers: auth('designer') });
    expect((await threadsOf(img)).threads[0]?.anchor).toEqual({ kind: 'pin', removed: true, snapshot: 'Collar' });
  });
});

describe('bodies and mentions', () => {
  it('refuses an empty body and one over 4,000 characters, stating the limit', async () => {
    const img = await image();
    const empty = await startThread(img, { kind: 'image' }, '   ');
    expect(empty.statusCode).toBe(400);
    const long = await startThread(img, { kind: 'image' }, 'x'.repeat(4001));
    expect(long.statusCode).toBe(400);
    expect((long.json() as { error: string }).error).toContain('4000');
  });

  it('refuses a mention of somebody outside the org, accepts a member', async () => {
    const img = await image();
    const outside = await startThread(img, { kind: 'image' }, `Ask @[user:${people.outsider}] about it`);
    expect(outside.statusCode).toBe(400);
    const inside = await startThread(img, { kind: 'image' }, `Ask @[user:${people.owner}] about it`);
    expect(inside.statusCode).toBe(201);
  });
});

describe('unread', () => {
  it('counts others\' comments since you last read; your own never count; reading clears it', async () => {
    const img = await image();
    const started = await startThread(img, { kind: 'image' }, 'Owner opens the thread', 'owner');
    const threadId = (started.json() as { id: string }).id;
    expect((await threadsOf(img, 'owner')).unreadCount).toBe(0);
    expect((await threadsOf(img, 'designer')).unreadCount).toBe(1);
    await app.inject({ method: 'POST', url: `/v1/moodboard-threads/${threadId}/comments${q()}`, headers: auth('designer'), payload: { body: 'Designer replies here' } });
    expect((await threadsOf(img, 'owner')).unreadCount).toBe(1);
    await app.inject({ method: 'POST', url: `/v1/moodboards/${boardId}/images/${img}/threads/read${q()}`, headers: auth('owner') });
    expect((await threadsOf(img, 'owner')).unreadCount).toBe(0);

    const list = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth('designer') });
    const shown = (list.json() as { moodboards: { images: { id: string; openThreads: number; unreadComments: number }[] }[] })
      .moodboards.flatMap((b) => b.images).find((i) => i.id === img);
    expect(shown).toMatchObject({ openThreads: 1, unreadComments: 1 });
  });

  it('resolve and reopen change the counts', async () => {
    const img = await image();
    const started = await startThread(img, { kind: 'image' }, 'Resolve me later');
    const threadId = (started.json() as { id: string }).id;
    await app.inject({ method: 'POST', url: `/v1/moodboard-threads/${threadId}/resolve${q()}`, headers: auth('designer') });
    let seen = await threadsOf(img);
    expect([seen.openCount, seen.resolvedCount]).toEqual([0, 1]);
    expect((await threadsOf(img, 'designer', 'open')).threads).toHaveLength(0);
    await app.inject({ method: 'POST', url: `/v1/moodboard-threads/${threadId}/reopen${q()}`, headers: auth('designer') });
    seen = await threadsOf(img);
    expect([seen.openCount, seen.resolvedCount]).toEqual([1, 0]);
  });
});

describe('what deleting an image takes with it', () => {
  it('counts pins, the back view, versions and threads exactly', async () => {
    const front = await image();
    const back = await image();
    await app.inject({ method: 'PUT', url: `/v1/moodboards/${boardId}/images/${front}/back-view${q()}`, headers: auth('designer'), payload: { backImageId: back } });
    await pin(front, 'Hem');
    await pin(front, 'Sleeve');
    await pin(back, 'Yoke');
    await app.inject({ method: 'POST', url: `/v1/moodboards/${boardId}/images/${front}/edits${q()}`, headers: { ...auth('designer'), 'idempotency-key': `impact-${front}` }, payload: {} });
    await startThread(front, { kind: 'image' }, 'One thread on the front');
    await startThread(back, { kind: 'image' }, 'One thread on the back');
    const impact = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${front}/delete-impact${q()}`, headers: auth('designer') });
    expect(impact.json()).toEqual({ pins: 3, versions: 2, threads: 2, backView: true });
    const backOnly = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/images/${back}/delete-impact${q()}`, headers: auth('designer') });
    expect(backOnly.json()).toEqual({ pins: 1, versions: 1, threads: 1, backView: false });
  });
});
