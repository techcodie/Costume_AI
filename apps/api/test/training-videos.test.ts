/**
 * UPDATE 5 · PROMPT 12 — the platform's training videos (D19, D39; 0129).
 *
 * Everything runs for real: ffmpeg makes the clips here, they are uploaded
 * through the studio's own presign and confirm routes into MinIO, and ffprobe
 * measures them from storage. Pinned:
 *   - a training video's duration EQUALS ffprobe's measure of the same file,
 *     run here on the local copy — to the microsecond, as stored;
 *   - a duration in the request is refused by name, and nothing is stored;
 *   - a member who is not a platform administrator gets 403 on every admin
 *     route; another studio's file, or a picture, is not a video to add;
 *   - an unpublished video is the administrators' alone: absent from every
 *     member's list, and its address refused; published, every studio lists
 *     it, and the address serves the very bytes uploaded;
 *   - the address is reached by the TRAINING VIDEO's id only: an org_files
 *     id opens nothing (the storage tier);
 *   - order is by identity; a list that leaves one out is refused;
 *   - removing one removes its file row and its stored object;
 *   - a file that will not measure is refused with the reason, and a server
 *     without ffprobe says so.
 *
 * ffmpeg and ffprobe must be installed, as they must be on the server. The
 * setup fails, saying so, when they are not — nothing is skipped.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { FFPROBE_MISSING } from '../src/care/ffprobe.js';
import { ALREADY_TRAINING, DURATION_REFUSED, NOT_A_VIDEO, TITLE_REFUSED } from '../src/routes/training-videos.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
const ORG_B = 'c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4';
// Prompt 16: the console refuses anyone else before a route is reached, in one sentence.
const ADMIN_ONLY = 'The platform console is for the platform’s administrators.';
/** Prompt 16: every platform action carries a reason, kept in admin_audit. */
const R = 'Training library upkeep';

let app: FastifyInstance;
let owner: postgres.Sql;
let dir = '';
const users: Record<string, string> = {};
const storage = createS3Storage(TEST_STORAGE);

const h = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
/** An admin write carries the reason (a DELETE in its query, as the web's proxy sends it). */
const call = (who: string, org: string, method: Method, url: string, payload?: unknown) => {
  const admin = url.startsWith('/v1/admin/');
  const target = admin && method === 'DELETE' ? `${url}?reason=${encodeURIComponent(R)}` : url;
  const body = admin && (method === 'POST' || method === 'PUT') && payload !== undefined ? { ...(payload as Record<string, unknown>), reason: R } : payload;
  return app.inject({ method, url: target, headers: h(who, org), ...(body === undefined ? {} : { payload: body as Record<string, unknown> }) });
};
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function tool(bin: 'ffmpeg' | 'ffprobe', args: string[]): string {
  const r = spawnSync(bin, args);
  if (r.error !== undefined || r.status !== 0) {
    throw new Error(`these tests need ${bin}, as the server does (brew install ffmpeg / apt-get install ffmpeg): ${r.error?.message ?? r.stderr.toString()}`);
  }
  return r.stdout.toString();
}

/** ffprobe's measure of a local file, exactly as it prints it. */
const probe = (file: string) => tool('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file]).trim();

/** Upload through the studio's own routes, as the admin page does: presign, PUT to storage, confirm. */
async function upload(who: string, org: string, file: string, kind: 'video' | 'picture', contentType: string): Promise<string> {
  const bytes = new Uint8Array(readFileSync(file));
  const claim = { kind, sha256: sha(bytes), byteSize: bytes.length, contentType, name: path.basename(file) };
  const p = await call(who, org, 'POST', '/v1/files/presign', claim);
  expect(p.statusCode, p.body).toBe(200);
  const putted = await fetch(p.json().uploadUrl as string, { method: 'PUT', body: bytes.slice().buffer });
  expect(putted.ok).toBe(true);
  const c = await call(who, org, 'POST', '/v1/files/confirm', claim);
  expect(c.statusCode, c.body).toBe(201);
  return (c.json() as { file: { id: string } }).file.id;
}

const files: Record<string, string> = {};

beforeAll(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'training-videos-test-'));
  const mk = (name: string, args: string[]) => tool('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, path.join(dir, name)]);
  mk('walkthrough.mp4', ['-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=3.5', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3.5', '-shortest', '-c:v', 'mpeg4', '-q:v', '31', '-c:a', 'aac', '-b:a', '32k']);
  mk('second.webm', ['-f', 'lavfi', '-i', 'color=c=white:s=64x64:d=2.25', '-c:v', 'libvpx', '-b:v', '50k']);
  mk('still.png', ['-f', 'lavfi', '-i', 'color=c=red:s=16x16', '-frames:v', '1']);
  // An MP4's first box (so the upload's magic-byte check accepts it) and then nothing a player can use.
  const real = readFileSync(path.join(dir, 'walkthrough.mp4'));
  writeFileSync(path.join(dir, 'broken.mp4'), Buffer.concat([real.subarray(0, 32), Buffer.alloc(4096, 7)]));

  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG_A, 'Platform team'], [ORG_B, 'Another studio']] as const) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  for (const [who, org, role, admin] of [['admin', ORG_A, 'owner', true], ['designer', ORG_A, 'designer', false], ['outsider', ORG_B, 'owner', false]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values (${`${who}@training.test`}, ${admin}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, ffprobePath: 'ffprobe' });
  await app.ready();
  files['walkthrough'] = await upload('admin', ORG_A, path.join(dir, 'walkthrough.mp4'), 'video', 'video/mp4');
  files['second'] = await upload('admin', ORG_A, path.join(dir, 'second.webm'), 'video', 'video/webm');
  files['broken'] = await upload('admin', ORG_A, path.join(dir, 'broken.mp4'), 'video', 'video/mp4');
  files['still'] = await upload('admin', ORG_A, path.join(dir, 'still.png'), 'picture', 'image/png');
  files['theirs'] = await upload('outsider', ORG_B, path.join(dir, 'second.webm'), 'video', 'video/webm');
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end();
  if (dir !== '') rmSync(dir, { recursive: true, force: true });
});

const ids: Record<string, string> = {};
const memberList = async (who: string, org: string) => (await call(who, org, 'GET', '/v1/care/training-videos')).json() as { videos: { id: string; title: string; durationSeconds: number }[] };

describe('adding a training video', () => {
  it('a member who is not a platform administrator gets 403 on every admin route, with the sentence', async () => {
    const any = '00000000-0000-4000-8000-000000000000';
    for (const [who, org] of [['designer', ORG_A], ['outsider', ORG_B]] as const) {
      for (const [method, url, body] of [
        ['GET', '/v1/admin/training-videos', undefined],
        ['POST', '/v1/admin/training-videos', { fileId: files['walkthrough'], title: 'Mine now' }],
        ['PUT', `/v1/admin/training-videos/${any}`, { title: 'x', description: null, published: true }],
        ['PUT', '/v1/admin/training-videos/order', { ids: [] }],
        ['DELETE', `/v1/admin/training-videos/${any}`, undefined],
      ] as const) {
        const r = await call(who, org, method, url, body);
        expect(r.statusCode, `${who} ${method} ${url}`).toBe(403);
        expect(r.json().error).toBe(ADMIN_ONLY);
      }
    }
    expect((await owner`select 1 from training_videos`).length).toBe(0);
  });

  it('a duration in the request is refused BY NAME, and nothing is stored', async () => {
    for (const field of ['durationSeconds', 'duration']) {
      const r = await call('admin', ORG_A, 'POST', '/v1/admin/training-videos', { fileId: files['walkthrough'], title: 'Getting started', [field]: 1 });
      expect(r.statusCode, field).toBe(400);
      expect(r.json().error).toBe(DURATION_REFUSED);
    }
    expect((await owner`select 1 from training_videos`).length).toBe(0);
  });

  it('its duration EQUALS ffprobe’s measure of the same file, to the microsecond, and it starts unpublished', async () => {
    const measured = probe(path.join(dir, 'walkthrough.mp4'));
    expect(measured).toMatch(/^[0-9]+\.[0-9]{6}$/);
    const r = await call('admin', ORG_A, 'POST', '/v1/admin/training-videos', { fileId: files['walkthrough'], title: '  Getting started  ', description: 'Your first production, end to end.' });
    expect(r.statusCode, r.body).toBe(201);
    const v = (r.json() as { video: { id: string; title: string; durationSeconds: number; published: boolean; file: { id: string; name: string } } }).video;
    ids['walkthrough'] = v.id;
    expect(v.durationSeconds).toBe(Number(measured));
    expect(v).toMatchObject({ title: 'Getting started', published: false, file: { id: files['walkthrough'], name: 'walkthrough.mp4' } });
    const [row] = await owner<{ d: string }[]>`select duration_seconds::text as d from training_videos where id = ${v.id}::uuid`;
    expect(row?.d).toBe(measured);
    // Prompt 16: one audit row for the addition, with its reason.
    const audit = await owner<{ action: string; reason: string }[]>`select action, reason from admin_audit where target_id = ${v.id}`;
    expect(audit).toEqual([{ action: 'training.add', reason: R }]);
  });

  it('a WebM is measured the same way', async () => {
    const r = await call('admin', ORG_A, 'POST', '/v1/admin/training-videos', { fileId: files['second'], title: 'Scene Studio in five minutes' });
    expect(r.statusCode, r.body).toBe(201);
    ids['second'] = (r.json() as { video: { id: string } }).video.id;
    expect((r.json() as { video: { durationSeconds: number } }).video.durationSeconds).toBe(Number(probe(path.join(dir, 'second.webm'))));
  });

  it('another studio’s file, a picture, a file used twice, and a missing title are each refused with the reason', async () => {
    const cases: [Record<string, unknown>, number, string][] = [
      [{ fileId: files['theirs'], title: 'Not ours' }, 404, NOT_A_VIDEO],
      [{ fileId: files['still'], title: 'A picture' }, 404, NOT_A_VIDEO],
      [{ fileId: files['walkthrough'], title: 'Again' }, 409, ALREADY_TRAINING],
      [{ fileId: files['walkthrough'], title: '   ' }, 400, TITLE_REFUSED],
      [{ fileId: files['walkthrough'], title: 'x'.repeat(121) }, 400, TITLE_REFUSED],
    ];
    for (const [body, status, sentence] of cases) {
      const r = await call('admin', ORG_A, 'POST', '/v1/admin/training-videos', body);
      expect(r.statusCode, JSON.stringify(body).slice(0, 80)).toBe(status);
      expect(r.json().error).toBe(sentence);
    }
    expect((await owner`select 1 from training_videos`).length).toBe(2);
  });

  it('a file that will not measure is refused with ffprobe’s reason — and never the address it read', async () => {
    const r = await call('admin', ORG_A, 'POST', '/v1/admin/training-videos', { fileId: files['broken'], title: 'Broken' });
    expect(r.statusCode, r.body).toBe(400);
    expect(r.json().error).toMatch(/^This video’s length could not be measured, so it was not added \(.+\)\. Upload an MP4, WebM or MOV that plays\.$/);
    expect(r.body).not.toMatch(/X-Amz|http:\/\/|https:\/\//);
    expect((await owner`select 1 from training_videos where file_id = ${files['broken'] ?? ''}::uuid`).length).toBe(0);
  });

  it('a server without ffprobe says so, and adds nothing', async () => {
    const blind = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, ffprobePath: path.join(dir, 'no-such-ffprobe') });
    try {
      await blind.ready();
      const r = await blind.inject({ method: 'POST', url: '/v1/admin/training-videos', headers: { authorization: `Bearer ${blind.jwt.sign({ sub: users['admin'] ?? '' })}`, 'x-org-id': ORG_A }, payload: { fileId: files['broken'], title: 'Blind', reason: R } });
      expect(r.statusCode, r.body).toBe(503);
      expect(r.json().error).toBe(FFPROBE_MISSING);
    } finally {
      await blind.close();
    }
  });
});

describe('who sees a training video', () => {
  it('unpublished, it is the administrators’ alone: in no member’s list, its address refused to members', async () => {
    for (const [who, org] of [['designer', ORG_A], ['outsider', ORG_B]] as const) {
      expect((await memberList(who, org)).videos, who).toEqual([]);
      expect((await call(who, org, 'GET', `/v1/care/training-videos/${ids['walkthrough'] ?? ''}/url`)).statusCode, who).toBe(404);
    }
    expect((await call('designer', ORG_A, 'GET', '/v1/care')).json().trainingVideos).toBe(0);
    const admin = (await call('admin', ORG_A, 'GET', '/v1/admin/training-videos')).json() as { videos: { id: string; published: boolean }[] };
    expect(admin.videos.map((v) => [v.id, v.published])).toEqual([[ids['walkthrough'], false], [ids['second'], false]]);
    // The administrator can play it before publishing.
    expect((await call('admin', ORG_A, 'GET', `/v1/care/training-videos/${ids['walkthrough'] ?? ''}/url`)).statusCode).toBe(200);
  });

  it('published, every studio lists it with its measured length, and its address serves the bytes uploaded', async () => {
    const r = await call('admin', ORG_A, 'PUT', `/v1/admin/training-videos/${ids['walkthrough'] ?? ''}`, { title: 'Getting started', description: 'Your first production, end to end.', published: true });
    expect(r.statusCode, r.body).toBe(200);
    const measured = Number(probe(path.join(dir, 'walkthrough.mp4')));
    for (const [who, org] of [['designer', ORG_A], ['outsider', ORG_B]] as const) {
      const list = await memberList(who, org);
      expect(list.videos.map((v) => [v.id, v.title, v.durationSeconds]), who).toEqual([[ids['walkthrough'], 'Getting started', measured]]);
    }
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from training_videos where published`;
    expect((await call('outsider', ORG_B, 'GET', '/v1/care')).json().trainingVideos).toBe(n?.n);
    const u = await call('outsider', ORG_B, 'GET', `/v1/care/training-videos/${ids['walkthrough'] ?? ''}/url`);
    expect(u.statusCode, u.body).toBe(200);
    expect(u.json().expiresInSeconds).toBe(60);
    const served = new Uint8Array(await (await fetch(u.json().url as string)).arrayBuffer());
    expect(sha(served)).toBe(sha(new Uint8Array(readFileSync(path.join(dir, 'walkthrough.mp4')))));
  });

  it('the address is reached by a training video’s id only: an org_files id — even of this video’s file — opens nothing', async () => {
    for (const fileId of [files['walkthrough'], files['theirs'], files['still']]) {
      expect((await call('outsider', ORG_B, 'GET', `/v1/care/training-videos/${fileId ?? ''}/url`)).statusCode).toBe(404);
    }
    expect((await call('outsider', ORG_B, 'GET', '/v1/care/training-videos/not-an-id/url')).statusCode).toBe(404);
  });
});

describe('order and removal', () => {
  it('order is by identity: every id once, in the order wanted; a list that leaves one out or repeats one is refused', async () => {
    const order = (list: unknown) => call('admin', ORG_A, 'PUT', '/v1/admin/training-videos/order', { ids: list });
    expect((await order([ids['second'], ids['walkthrough']])).statusCode).toBe(200);
    const after = (await call('admin', ORG_A, 'GET', '/v1/admin/training-videos')).json() as { videos: { id: string }[] };
    expect(after.videos.map((v) => v.id)).toEqual([ids['second'], ids['walkthrough']]);
    for (const bad of [[ids['second']], [ids['second'], ids['second']], [ids['second'], ids['walkthrough'], files['walkthrough']]]) {
      const r = await order(bad);
      expect(r.statusCode, JSON.stringify(bad)).toBe(400);
      expect(r.json().error).toBe('Name every training video once, in the order you want them.');
    }
  });

  it('removing one removes its file row and its stored object; the other stays', async () => {
    const [f] = await owner<{ storage_key: string }[]>`select storage_key from org_files where id = ${files['second'] ?? ''}::uuid`;
    expect(await storage.head(f?.storage_key ?? '')).not.toBeNull();
    const r = await call('admin', ORG_A, 'DELETE', `/v1/admin/training-videos/${ids['second'] ?? ''}`);
    expect(r.statusCode, r.body).toBe(204);
    expect((await owner`select 1 from training_videos where id = ${ids['second'] ?? ''}::uuid`).length).toBe(0);
    expect((await owner`select 1 from org_files where id = ${files['second'] ?? ''}::uuid`).length).toBe(0);
    expect(await storage.head(f?.storage_key ?? '')).toBeNull();
    // The other studio's copy of the same bytes is its own object, and is untouched.
    const [theirs] = await owner<{ storage_key: string }[]>`select storage_key from org_files where id = ${files['theirs'] ?? ''}::uuid`;
    expect(await storage.head(theirs?.storage_key ?? '')).not.toBeNull();
    expect((await call('admin', ORG_A, 'DELETE', `/v1/admin/training-videos/${ids['second'] ?? ''}`)).statusCode).toBe(404);
    expect((await memberList('outsider', ORG_B)).videos.map((v) => v.id)).toEqual([ids['walkthrough']]);
  });
});
