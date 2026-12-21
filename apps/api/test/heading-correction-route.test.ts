/**
 * EDIT SCENE, THROUGH THE API: a heading correction is written as a logged
 * operation, refused in words when it should be, undone like any other entry,
 * carried into the export a director reads, and — across a re-parse — either
 * still on its scene or LISTED as unresolved. Never silently gone.
 *
 * The revision half re-parses DIFFERENT bytes, the way a real one arrives:
 * re-parsing the same file matches every scene by fingerprint, so nothing could
 * orphan and the unresolved assertion would pass against a resolver that had
 * stopped working. Same method as `story-day-corrections.test.ts`.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const EMAIL = 'edit-scene@test';

/**
 * Two scenes, BOTH headed `INT. WAR ROOM - NIGHT` — which is the point: the
 * correction must land on the scene it names by key, and a test that found
 * "the scene" by its heading could not tell the two apart.
 */
const FIRST = 'text-short-excerpt.txt';
/** Its revision: the second scene's text changes, so its key does. */
const REVISED = 'text-standard.txt';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
/** The scene corrected, by its derived key — the identity the log holds. */
let correctedKey = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

interface SceneBody {
  id: string;
  fingerprint: string;
  origin: string;
  slug: string;
  location: string | null;
  timeOfDay: string | null;
  headingCorrection: null | {
    seq: number;
    heading: string;
    scriptHeading: string;
    intExt: { script: string | null; corrected: string } | null;
    location: { script: string | null; corrected: string; parts: string[] } | null;
    timeOfDay: { script: string | null; corrected: string } | null;
  };
}

async function scenes(): Promise<SceneBody[]> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500&projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { scenes: SceneBody[] }).scenes;
}

/** A scene found by its KEY. Never by position, never by its heading. */
async function sceneByKey(key: string): Promise<SceneBody | undefined> {
  return (await scenes()).find((s) => `p:${s.fingerprint}` === key || s.id === key);
}

const post = (payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(), payload,
});

async function unresolved(): Promise<{ seq: number; kind: string; pointsAt: string; says: string; fields: Record<string, { corrected: string }> }[]> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/heading-corrections?projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { unresolved: never[] }).unresolved;
}

async function store(filename: string): Promise<{ storageKey: string; sha256: string }> {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, filename)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256 },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  return { storageKey, sha256 };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Edit Scene Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Edit Scene') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const { sha256 } = await store(FIRST);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'edit-scene-1' },
    payload: { sha256, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('correct_heading through the operations route', () => {
  it('the fixture has two scenes under one heading — so only a key can tell them apart', async () => {
    const all = await scenes();
    expect(all.length, `${FIRST} must have two scenes for anything below to mean something`).toBe(2);
    expect(all[0]?.slug).toBe(all[1]?.slug);
    expect(all.every((s) => s.headingCorrection === null), 'nothing is corrected yet').toBe(true);
  });

  it('writes the correction, keyed and authored, beside the parse', async () => {
    const all = await scenes();
    const target = all[1];
    expect(target).toBeDefined();
    const response = await post({
      kind: 'correct_heading', sceneId: target?.id, intExt: 'INT', location: 'radio room', timeOfDay: 'DAY',
    });
    expect(response.statusCode, response.body).toBe(201);
    const body = response.json() as { operation: { seq: number; body: Record<string, unknown> } };
    correctedKey = body.operation.body['sceneKey'] as string;
    expect(correctedKey).toBe(`p:${target?.fingerprint}`);
    // Only what differs is stored, each beside what the script said.
    expect(body.operation.body).toEqual({
      kind: 'correct_heading',
      sceneKey: correctedKey,
      location: { script: 'WAR ROOM', corrected: 'RADIO ROOM' },
      timeOfDay: { script: 'NIGHT', corrected: 'DAY' },
    });

    const [row] = await owner<{ created_by: string | null }[]>`
      select created_by::text from breakdown_operations
      where script_id = ${scriptId}::uuid and kind = 'correct_heading'`;
    expect(row?.created_by, 'a correction names the person who made it').toBe(userId);

    const corrected = await sceneByKey(correctedKey);
    expect(corrected?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(corrected?.headingCorrection?.scriptHeading).toBe('INT. WAR ROOM - NIGHT');
    expect(corrected?.headingCorrection?.location?.script).toBe('WAR ROOM');
    // The parse is untouched.
    expect(corrected?.location).toBe('WAR ROOM');
    expect(corrected?.timeOfDay).toBe('NIGHT');
    const other = (await scenes()).find((s) => s.id !== corrected?.id);
    expect(other?.headingCorrection, 'the other WAR ROOM scene is not corrected').toBeNull();
  });

  it('REFUSES, in words, a place that carries a time of day', async () => {
    const target = await sceneByKey(correctedKey);
    const response = await post({
      kind: 'correct_heading', sceneId: target?.id, intExt: 'INT', location: 'RADIO ROOM - NIGHT', timeOfDay: 'DAY',
    });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid_heading',
      field: 'location',
      message: 'The location ends with a time of day (NIGHT). Choose the time in Time of day and type only the place.',
    });
  });

  it('REFUSES the same correction twice, and the script values on an uncorrected scene', async () => {
    const all = await scenes();
    const target = all.find((s) => `p:${s.fingerprint}` === correctedKey);
    const again = await post({
      kind: 'correct_heading', sceneId: target?.id, intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY',
    });
    expect(again.statusCode, again.body).toBe(409);
    expect(again.json().error).toBe('nothing_changed');

    const other = all.find((s) => s.id !== target?.id);
    const same = await post({
      kind: 'correct_heading', sceneId: other?.id, intExt: 'INT', location: 'WAR ROOM', timeOfDay: 'NIGHT',
    });
    expect(same.statusCode, same.body).toBe(409);
    expect(same.json()).toMatchObject({
      error: 'nothing_to_correct',
      message: 'These are the values the script already has, so there is nothing to correct.',
    });
  });

  it('REFUSES a scene that is not in the breakdown, and one added by hand', async () => {
    const missing = await post({ kind: 'correct_heading', sceneId: 'row-that-is-not-here', location: 'X' });
    expect(missing.statusCode, missing.body).toBe(400);
    expect(missing.json().message).toBe('That scene is not in this breakdown any more. Reload the page and try again.');

    const all = await scenes();
    const added = await post({ kind: 'add', afterSceneId: all[0]?.id, slug: 'INT. STAIRWELL - NIGHT', body: 'Steps.' });
    expect(added.statusCode, added.body).toBe(201);
    const addedSeq = (added.json() as { operation: { seq: number } }).operation.seq;
    const addedScene = (await scenes()).find((s) => s.origin === 'added');
    const refused = await post({ kind: 'correct_heading', sceneId: addedScene?.id, intExt: 'EXT', location: 'ROOF', timeOfDay: 'DAY' });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error).toBe('not_in_script');
    expect(refused.json().message).toContain('added by hand');

    const undo = await post({ kind: 'undo', undoes: addedSeq });
    expect(undo.statusCode, undo.body).toBe(201);
  });

  it('UNDO takes it back to the script heading; writing it again restores it', async () => {
    const [entry] = await owner<{ seq: number }[]>`
      select seq from breakdown_operations
      where script_id = ${scriptId}::uuid and kind = 'correct_heading' order by seq desc limit 1`;
    expect(entry).toBeDefined();
    const undo = await post({ kind: 'undo', undoes: entry?.seq });
    expect(undo.statusCode, undo.body).toBe(201);
    expect((await sceneByKey(correctedKey))?.headingCorrection).toBeNull();

    const target = await sceneByKey(correctedKey);
    const again = await post({
      kind: 'correct_heading', sceneId: target?.id, intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'DAY',
    });
    expect(again.statusCode, again.body).toBe(201);
    expect((await sceneByKey(correctedKey))?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
  });

  it('the master breakdown export carries it, beside the script heading', async () => {
    const response = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/breakdown-export?projectId=${projectId}`, headers: auth(),
    });
    expect(response.statusCode, response.body).toBe(200);
    const exported = response.json() as { scenes: { key: string; slug: string; headingCorrection: { heading: string; scriptHeading: string } | null }[] };
    const mine = exported.scenes.find((s) => s.key === correctedKey);
    expect(mine?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(mine?.headingCorrection?.scriptHeading).toBe('INT. WAR ROOM - NIGHT');
    expect(mine?.slug, 'the script heading is still the scene slug').toBe('INT. WAR ROOM - NIGHT');
    expect(exported.scenes.filter((s) => s.headingCorrection !== null).length).toBe(1);
  });

  it('SURVIVES a re-parse of the same file: new rows, the same key', async () => {
    const before = await sceneByKey(correctedKey);
    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const after = await sceneByKey(correctedKey);
    expect(after?.id, 'the row was replaced').not.toBe(before?.id);
    expect(after?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(await unresolved(), 'and nothing is unresolved').toEqual([]);
  }, 180_000);

  it('the re-parse PREVIEW lists the correction a revision would leave without its scene', async () => {
    const { storageKey } = await store(REVISED);
    await owner`update scripts set storage_key = ${storageKey} where id = ${scriptId}::uuid`;
    const preview = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/reparse/preview?projectId=${projectId}`, headers: auth(),
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const losing = (preview.json() as { operationsLosingTheirScene: { kind: string; pointsAt: string; says: string }[] })
      .operationsLosingTheirScene.filter((o) => o.kind === 'correct_heading');
    expect(losing.length).toBe(1);
    expect(losing[0]?.pointsAt).toBe(correctedKey);
    expect(losing[0]?.says).toBe('corrects the heading of this scene');
  }, 180_000);

  it('UNRESOLVED after the revision: drawn on no scene, LISTED, and still in the log', async () => {
    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const all = await scenes();
    expect(all.length, 'the revision must have scenes').toBeGreaterThan(2);
    expect(all.some((s) => `p:${s.fingerprint}` === correctedKey), 'the revision rewrote the corrected scene').toBe(false);
    expect(all.filter((s) => s.headingCorrection !== null), 'never moved onto a scene nobody corrected').toEqual([]);

    const listed = await unresolved();
    expect(listed.length, 'and it must not vanish either').toBe(1);
    expect(listed[0]?.kind).toBe('correct_heading');
    expect(listed[0]?.pointsAt).toBe(correctedKey);
    expect(listed[0]?.fields['location']?.corrected).toBe('RADIO ROOM');

    const rows = await owner<{ n: string }[]>`
      select count(*)::text as n from breakdown_operations
      where script_id = ${scriptId}::uuid and kind = 'correct_heading'`;
    expect(Number(rows[0]?.n ?? 0), 'both entries stay on the record').toBe(2);
  }, 180_000);
});
