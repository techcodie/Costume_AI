/**
 * A RE-READ LEAVES A NAME IN THE PRODUCTION THAT THE SCRIPT NO LONGER PRINTS — AND EVERY ROSTER SAYS SO.
 *
 * The defect, as a person saw it: one production, one script, read twice. Scene Studio counted the characters of
 * the script and Sizes & Measurements counted the production's character rows, and the two numbers differed. The
 * difference was the rows an earlier reading had made: a re-read upserts the names it reads and never removes one,
 * so a name the new reading does not print keeps its row, with whatever a person recorded on it.
 *
 * Reproduced here the way it happens: a script is uploaded and read, its stored file is replaced by a version that
 * no longer prints one cue, and it is read again. Then every roster is asked where the script names each row now
 * (cast/in-script.ts), and the answer is compared, BY ID, with the script's own cast (`/v1/scripts/:id/cast`).
 * Then every count of people — the nav counts and the size analytics — is checked to leave that row out, and a
 * production with no reading at all to leave nothing out.
 *
 * Corpus names only: the fixture is the anonymised `text-vo-os.txt`.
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
import { createS3Storage, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts/text-vo-os.txt');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

/** The cue the second reading no longer prints: its one scene is given to another speaker. */
const DROPPED = 'NARRATOR';
const KEPT = 'MARIA';

let app: FastifyInstance;
let userId = '';
let projectId = '';
let scriptId = '';
let digest = '';

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });

interface InScript { scriptId: string; scenes: number }
interface RosterEntry { id: string; normalized: string; hasMeasurements: boolean; inScripts: InScript[]; leftBehind: boolean }

async function roster(): Promise<RosterEntry[]> {
  const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/characters`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { characters: RosterEntry[] }).characters;
}

type Card = { id: string; inScripts: InScript[]; leftBehind: boolean };

async function studioCards(): Promise<Card[]> {
  const r = await app.inject({ method: 'GET', url: `/v1/studio/characters?projectId=${projectId}`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { characters: Card[] }).characters;
}

/** The script's own cast, from its breakdown — the ids of the rows it names. */
async function castIds(): Promise<string[]> {
  const r = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptId}/cast?projectId=${projectId}`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  const cast = (r.json() as { cast: { id: string | null; normalized: string }[] }).cast;
  // Every cue of this fixture has a row: a null id here would make the comparison below vacuous.
  for (const c of cast) expect(c.id, `${c.normalized} has no roster row`).not.toBeNull();
  return cast.map((c) => c.id ?? '').sort();
}

async function navCounts(project = projectId): Promise<{ characters: number; charactersCurrent: number }> {
  const r = await app.inject({ method: 'GET', url: `/v1/nav-counts?projectId=${project}`, headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { counts: { characters: number; charactersCurrent: number } }).counts;
}

/** The size analytics' population: who Sizes & Measurements' Analytics tab counts. */
async function population(): Promise<{ total: number; ids: string[] }> {
  const r = await app.inject({
    method: 'GET', url: `/v1/projects/${projectId}/measurement-analytics?scope=production`, headers: auth(),
  });
  expect(r.statusCode, r.body).toBe(200);
  const a = r.json() as { population: { total: number }; unmeasured: { id: string }[] };
  return { total: a.population.total, ids: a.unmeasured.map((u) => u.id) };
}

/** The rule's own impossibilities, asserted before anything is read off the answer. */
function assertPossible(rows: readonly { id: string; inScripts: InScript[]; leftBehind: boolean }[]): void {
  for (const row of rows) {
    if (row.leftBehind && row.inScripts.length > 0) throw new Error(`impossible: ${row.id} is named and left behind`);
    for (const s of row.inScripts) {
      if (s.scenes < 1) throw new Error(`impossible: ${row.id} listed in a script with ${s.scenes} scenes`);
      if (s.scriptId !== scriptId) throw new Error(`impossible: ${row.id} listed in ${s.scriptId}, not this production's script`);
    }
    if (new Set(row.inScripts.map((s) => s.scriptId)).size !== row.inScripts.length) {
      throw new Error(`impossible: ${row.id} lists one script twice`);
    }
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Reading Co')`;
    const [user] = await owner<{ id: string }[]>`insert into users (email) values ('reread@test') returning id`;
    userId = user?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
    const [project] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Reading') returning id`;
    projectId = project?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const bytes = new Uint8Array(await readFile(FIXTURE));
  digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'reread-1' }, payload: { sha256: digest, filename: 'text-vo-os.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = (created.json() as { scriptId: string }).scriptId;
}, 120_000);

afterAll(async () => { await app?.close(); });

describe('a name only an earlier reading printed', () => {
  let before: RosterEntry[] = [];
  let droppedId = '';

  it('before the re-read, every row is named by the script, and the roster is the script\'s cast', async () => {
    before = await roster();
    assertPossible(before);
    const dropped = before.find((c) => c.normalized === DROPPED);
    // THE VACUITY GUARD: the cue this test removes must be in the first reading, or the re-read proves nothing.
    expect(dropped, `${DROPPED} must be in the first reading`).toBeDefined();
    droppedId = dropped?.id ?? '';
    expect(dropped?.inScripts).toEqual([{ scriptId, scenes: 1 }]);
    expect(before.filter((c) => c.inScripts.length === 0 || c.leftBehind)).toHaveLength(0);
    expect(before.map((c) => c.id).sort()).toEqual(await castIds());
    expect(await navCounts()).toEqual(expect.objectContaining({ characters: before.length, charactersCurrent: before.length }));
    expect((await population()).total).toBe(before.length);
  });

  it('after a re-read that no longer prints the cue, the row is kept, with its measurements, and named nowhere', async () => {
    // Somebody measured them before the script changed: that is the data a count must never cost.
    const measured = await app.inject({
      method: 'PUT', url: `/v1/characters/${droppedId}/measurements?projectId=${projectId}`, headers: auth(), payload: { chestCm: 96 },
    });
    expect(measured.statusCode, measured.body).toBe(200);

    // The stored file becomes the second version, and the script is read again from it.
    const text = await readFile(FIXTURE, 'utf8');
    expect(text.split(`${DROPPED} (V.O.)`).length - 1, 'the fixture prints the dropped cue once').toBe(1);
    const second = new TextEncoder().encode(text.replace(`${DROPPED} (V.O.)`, `${KEPT} (V.O.)`));
    await createS3Storage(TEST_STORAGE).put(storageKeyFor(ORG, projectId, digest), second, 'text/plain');
    const reread = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reread.statusCode, reread.body).toBe(200);

    const after = await roster();
    assertPossible(after);
    // Kept: the same row, by id, with what a person recorded on it.
    const dropped = after.find((c) => c.id === droppedId);
    expect(dropped, 'the earlier reading\'s row is not deleted').toBeDefined();
    expect(dropped?.hasMeasurements).toBe(true);
    // ...and named by no script as it reads now: left behind.
    expect(dropped?.inScripts).toEqual([]);
    expect(dropped?.leftBehind).toBe(true);
    expect(after).toHaveLength(before.length);
    expect(after.filter((c) => c.leftBehind).map((c) => c.id)).toEqual([droppedId]);

    // Everybody else is named, and the named rows ARE the script's cast — compared by id, both ways.
    const named = after.filter((c) => c.inScripts.length > 0).map((c) => c.id).sort();
    expect(named).toEqual(await castIds());
    expect(named).toHaveLength(before.length - 1);
    // The speaker who took the scene is in one more scene of it.
    const keptBefore = before.find((c) => c.normalized === KEPT)?.inScripts[0]?.scenes ?? -1;
    expect(after.find((c) => c.normalized === KEPT)?.inScripts).toEqual([{ scriptId, scenes: keptBefore + 1 }]);

    // The other roster says the same of every row, and the count says it once.
    const cards = await studioCards();
    assertPossible(cards);
    const standing = (c: Card) => [c.id, { inScripts: c.inScripts, leftBehind: c.leftBehind }] as const;
    expect(new Map(cards.map(standing))).toEqual(new Map(after.map(standing)));
    expect(await navCounts()).toEqual(expect.objectContaining({ characters: after.length, charactersCurrent: named.length }));
    // The size analytics count the same people: the left-behind row, measured, is not among them.
    const pop = await population();
    expect(pop.total).toBe(named.length);
    expect(pop.ids).not.toContain(droppedId);
  });
});

describe('a production with no reading', () => {
  it('calls none of its rows left behind: there is no script to say they are not in', async () => {
    // FORCE ROW LEVEL SECURITY: even the owner writes inside an org context.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let unread = '';
    let character = '';
    try {
      await owner.begin(async (t) => {
        await t`select set_config('app.current_org', ${ORG}, true)`;
        const [p] = await t<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Unread') returning id`;
        unread = p?.id ?? '';
        const [c] = await t<{ id: string }[]>`
          insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${unread}::uuid, 'VESNA', 'Vesna')
          returning id`;
        character = c?.id ?? '';
      });
    } finally {
      await owner.end({ timeout: 5 });
    }
    const r = await app.inject({ method: 'GET', url: `/v1/projects/${unread}/characters`, headers: auth() });
    expect(r.statusCode, r.body).toBe(200);
    const rows = (r.json() as { characters: RosterEntry[] }).characters;
    expect(rows.map((c) => [c.id, c.inScripts, c.leftBehind])).toEqual([[character, [], false]]);
    expect(await navCounts(unread)).toEqual(expect.objectContaining({ characters: 1, charactersCurrent: 1 }));
  });
});
