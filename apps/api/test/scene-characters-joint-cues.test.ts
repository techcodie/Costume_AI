/**
 * PERSIST STORES THE JOINT CUES EACH NAME SPOKE UNDER (0238), ON A PARSE AND ON
 * A RE-PARSE.
 *
 * Parser 0.7.0 splits a joint cue — two names saying one line together — into
 * the names it credits, when every name also speaks alone in the script, and
 * each name carries the joint cue in `SceneCharacter.jointCues`. The joint cue
 * keeps its lines, so without the stored list a reader cannot tell a split
 * joint cue from a cast member the parser missed, and the web added it back as
 * one more person.
 *
 * The fixture is the corpus's `text-joint-cue.txt`: one joint cue whose names
 * both speak alone (split) and one whose names never do (kept as printed).
 *
 * ── THE GROUND TRUTH IS THE PARSE, NOT A REMEMBERED VALUE ──
 *
 * Every assertion compares what was STORED with what `parseScreenplay` returns
 * for the same bytes, by identity (scene index from the parser, the character's
 * normalized name), never by matching script text and never against a list
 * typed into this file.
 *
 * ── AND THE RE-PARSE IS ASSERTED BY WHAT IT REPLACED ──
 *
 * Before re-parsing, every stored list is overwritten with a value the parser
 * cannot produce (a joint cue is printed text, never `u:` anything). After the
 * re-parse no row may still hold it, and every row must equal the parse again.
 * A re-parse that left the column to its default would write '{}' and fail on
 * the split names.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { parseScreenplay } from '@costume/screenplay-parser';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');
const FIXTURE = 'text-joint-cue.txt';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '7c1e27c1-e27c-4e27-8e27-c1e27c1e27c1';
const EMAIL = 'joint-cues@test';
/** A value the parser cannot produce: a joint cue is printed text. */
const STALE = 'u:stale';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
let bytes = new Uint8Array();

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

/** `<scene index>|<normalized name>` -> joint cues, as the parser found them. */
async function parsed(): Promise<Map<string, string[]>> {
  const result = await parseScreenplay(bytes, { diagnostics: false });
  const out = new Map<string, string[]>();
  // scene.index is what persist writes to scenes.scene_index.
  for (const scene of result.scenes) {
    for (const c of scene.characters) out.set(`${scene.index}|${c.normalized}`, c.jointCues ?? []);
  }
  return out;
}

/** The same, as stored for this script. */
async function stored(): Promise<Map<string, string[]>> {
  const rows = await owner<{ scene_index: number; normalized: string; joint_cues: string[] }[]>`
    select s.scene_index, c.normalized, sc.joint_cues
      from scene_characters sc
      join scenes s on s.id = sc.scene_id
      join characters c on c.id = sc.character_id
     where s.script_id = ${scriptId}::uuid`;
  return new Map(rows.map((r) => [`${r.scene_index}|${r.normalized}`, r.joint_cues]));
}

/** Stored equals parsed, row for row, and the parse split at least one joint cue. */
async function expectStoredEqualsParse(): Promise<void> {
  const want = await parsed();
  const have = await stored();
  // Non-vacuity: the fixture's split joint cue is in the parse, or this compares nothing that matters.
  const split = [...want.values()].filter((cues) => cues.length > 0);
  expect(split.length, `${FIXTURE} split no joint cue — the fixture no longer tests this`).toBeGreaterThan(0);
  // And one joint cue the parser kept as printed: a cast member with no joint cues of its own.
  expect([...want.keys()].some((k) => / AND /.test(k.split('|')[1] ?? '')), 'no unsplit joint cue in the parse')
    .toBe(true);

  expect(have.size, 'stored a different number of scene characters from the parse').toBe(want.size);
  for (const [key, cues] of want) {
    expect(have.get(key), `scene character ${key}`).toEqual(cues);
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Joint Cue Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Joint cues') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  bytes = new Uint8Array(await readFile(path.join(CORPUS, FIXTURE)));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'joint-cues-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('scene_characters.joint_cues (0238)', () => {
  it('a parse stores every name\'s joint cues as the parser found them, and none for a name that spoke alone', async () => {
    await expectStoredEqualsParse();
  });

  it('the scenes route sends them, so the web can tell a split joint cue from a missed cast member', async () => {
    const res = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?projectId=${projectId}`, headers: auth(),
    });
    expect(res.statusCode, res.body).toBe(200);
    const scenes = (res.json() as { scenes: { characters: { cue: string; jointCues?: string[] }[] }[] }).scenes;
    const characters = scenes.flatMap((s) => s.characters);
    expect(characters.length, 'no scene characters sent').toBeGreaterThan(0);
    expect(characters.filter((c) => !Array.isArray(c.jointCues)), 'a character sent without jointCues').toEqual([]);
    expect(characters.filter((c) => (c.jointCues ?? []).length > 0).length).toBeGreaterThan(0);
  });

  it('a re-parse rewrites them: no row keeps a value from before it', async () => {
    const overwritten = await owner`
      update scene_characters set joint_cues = array[${STALE}]::text[]
       where scene_id in (select id from scenes where script_id = ${scriptId}::uuid)`;
    expect(overwritten.count, 'nothing to overwrite').toBeGreaterThan(0);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const left = [...(await stored()).entries()].filter(([, cues]) => cues.includes(STALE));
    expect(left, 'a re-parse left a stored joint_cues untouched').toEqual([]);
    await expectStoredEqualsParse();
  });
});
