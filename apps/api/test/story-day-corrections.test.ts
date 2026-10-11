/**
 * A STORY-DAY CORRECTION IS WRITABLE, SURVIVES A RE-PARSE, AND IS VISIBLE WHEN
 * IT DOES NOT.
 *
 * ── WHAT THIS EXISTS TO CATCH ──
 *
 * Two failures, and they are opposites.
 *
 * The first is a correction that stops applying and says nothing. That is
 * `costume_looks.scene_keys` exactly: 0 of 304 keys resolved after one re-parse
 * and NOTHING FAILED, because every consumer is written as
 * `keys.map(get).filter(defined)` and an unresolvable key is not an error, it is
 * an absence. A designer who settled a night would simply be asked again, with
 * no event anywhere to point at.
 *
 * The second is the flow existing and being unreachable — migrations 0056 and
 * 0057 shipped, and nothing able to write either kind. A vocabulary nobody can
 * use is indistinguishable from one that does not work.
 *
 * ── AND WHY THE ORPHAN HALF RE-PARSES DIFFERENT BYTES ──
 *
 * Re-parsing the SAME file matches every scene by fingerprint, so nothing can
 * orphan and the test would pass against a resolution that had quietly stopped
 * working. The revision is simulated the way a real one arrives: the script row
 * is pointed at a different stored object and re-parsed. Same script, same log,
 * different scenes — which is the only condition under which any of this
 * matters.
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
const ORG = 'd0d0d0d0-d0d0-4d0d-8d0d-d0d0d0d0d0d0';
const EMAIL = 'storyday@test';

/**
 * The fixture with an unresolved night, and the one that replaces it.
 *
 * `text-short-excerpt.txt` measures as 2 of 2 headings timed, one candidate day
 * and ONE open `NIGHT -> NIGHT` — which is the whole subject here. Chosen from
 * the measured table in `docs/story-day.md` §8 rather than by guessing, and the
 * first assertion below re-measures it rather than trusting that note.
 */
const FIRST = 'text-short-excerpt.txt';
const REVISED = 'text-standard.txt';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

interface StoryDayBody {
  corrections: { seq: number; kind: string; sceneKey: string; sceneId: string }[];
  orphaned: { seq: number; kind: string; pointsAt: string; says: string }[];
  candidates: {
    dayCount: number | null;
    undecidable: number;
    settled: number;
    openTransitionScenes: number[];
    settledTransitionScenes: number[];
    days: { index: number; provenance: string; openTransitions: number; settledTransitions: number }[];
  };
}

async function storyDay(): Promise<StoryDayBody> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/story-day?projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as StoryDayBody;
}

async function scenes(): Promise<{ id: string }[]> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500&projectId=${projectId}`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { scenes: { id: string }[] }).scenes;
}

/** Upload a corpus fixture and return the storage key it landed on. */
async function store(filename: string): Promise<{ storageKey: string; sha256: string }> {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, filename)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256 },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  /*
   * The key is returned so the revision test can REPOINT AN EXISTING ROW at a
   * second file — an owner-role UPDATE, not a request. No route accepts a key
   * any more; this is the test reaching past the API on purpose.
   */
  return { storageKey, sha256 };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Story Day Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Story Day') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  const { sha256 } = await store(FIRST);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'story-day-1' },
    payload: { sha256, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the story-day correction flow', () => {
  it('reports an open transition BEFORE anything is corrected', async () => {
    /*
     * THE NON-VACUITY GUARD. Everything below is about answering an open
     * transition; if the fixture has none, every later assertion is true of
     * nothing and the file passes while testing air.
     */
    const state = await storyDay();
    expect(state.candidates.openTransitionScenes.length,
      `${FIRST} carries no open NIGHT -> NIGHT — nothing below is a test`)
      .toBeGreaterThan(0);
    expect(state.corrections, 'no corrections have been made yet').toEqual([]);
    expect(state.orphaned, 'and nothing is orphaned yet').toEqual([]);
    expect(state.candidates.settled).toBe(0);
  });

  it('REFUSES story_day_examined where there is no open transition', async () => {
    // The reachability guarantee in reverse. `examined` records that a person
    // looked at a silence; where the rule was not silent there is nothing to
    // look at, and accepting one would put an answer in the log to a question
    // nobody asked.
    const all = await scenes();
    const state = await storyDay();
    const clear = all.findIndex(
      (_, i) => !state.candidates.openTransitionScenes.includes(i),
    );
    expect(clear, 'every scene has an open transition — pick another fixture')
      .toBeGreaterThanOrEqual(0);

    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
      payload: { kind: 'story_day_examined', sceneId: all[clear]?.id },
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error).toBe('no_open_transition');
    // AND IT NAMES THE OTHER KIND. A client that got it wrong is one word from
    // the right request, and the API is the only thing that knows which.
    expect(response.json().message).toContain('story_day_start');
  });

  it('REFUSES story_day_continue where the rule proposed no boundary', async () => {
    /*
     * THE EVIDENCE FOR MIGRATION 0057. If `continue` were accepted at an open
     * transition it would be a no-op a client could not distinguish from a
     * correction that took effect — which is precisely why a third kind exists
     * rather than an overloaded second one.
     */
    const all = await scenes();
    const state = await storyDay();
    const open = state.candidates.openTransitionScenes[0] as number;

    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
      payload: { kind: 'story_day_continue', sceneId: all[open]?.id },
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error).toBe('no_boundary_proposed');
    expect(response.json().message).toContain('story_day_examined');
  });

  it('REFUSES a boundary at the first scene — there is no transition into it', async () => {
    const all = await scenes();
    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
      payload: { kind: 'story_day_start', sceneId: all[0]?.id },
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error).toBe('story_day_at_first_scene');
  });

  it('records story_day_examined, and the day stops being exposed', async () => {
    const all = await scenes();
    const before = await storyDay();
    const open = before.candidates.openTransitionScenes[0] as number;
    const target = all[open];
    expect(target, 'the open transition names a scene this parse does not have').toBeDefined();

    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
      payload: { kind: 'story_day_examined', sceneId: target?.id },
    });
    expect(response.statusCode, response.body).toBe(201);

    const after = await storyDay();
    expect(after.corrections.length, 'the correction resolved against this parse').toBe(1);
    expect(after.corrections[0]?.kind).toBe('story_day_examined');
    /*
     * ADDRESSED BY A DERIVED KEY, NOT A ROW ID. Migration 0056 refuses anything
     * else, and this is what makes the survival assertion below possible at all.
     */
    expect(after.corrections[0]?.sceneKey).toMatch(/^[pma]:/);
    expect(after.corrections[0]?.sceneKey).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);

    expect(after.candidates.undecidable,
      'the transition was answered, so it is no longer open')
      .toBe(before.candidates.undecidable - 1);
    expect(after.candidates.settled, 'and the looking is on the record').toBe(1);
    expect(after.candidates.dayCount,
      'settling a night does not change how many days there are')
      .toBe(before.candidates.dayCount);
  });

  it('names its author — a judgement nobody made is the one thing this cannot hold', async () => {
    const [row] = await owner<{ created_by: string | null; kind: string }[]>`
      select created_by::text, kind from breakdown_operations
      where script_id = ${scriptId}::uuid and kind like 'story_day_%'`;
    expect(row?.kind).toBe('story_day_examined');
    expect(row?.created_by, 'the CHECK would have refused it, but assert the value')
      .toBe(userId);
  });

  it('APPLIED: the correction survives a re-parse of the same file', async () => {
    const before = await storyDay();
    expect(before.corrections.length, 'nothing recorded, so nothing can survive').toBe(1);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await storyDay();
    expect(after.corrections.length,
      'the scene rows were replaced; a row-id reference would resolve to nothing here')
      .toBe(1);
    expect(after.orphaned, 'and nothing was lost').toEqual([]);
    expect(after.candidates.settled).toBe(before.candidates.settled);
    expect(after.candidates.undecidable).toBe(before.candidates.undecidable);
  }, 180_000);

  it('the PREVIEW enumerates what a revision would orphan, before it happens', async () => {
    /*
     * A number is a claim; the list is the evidence. "3 operations would be
     * orphaned" is not something a designer can decide on — which three, at
     * which scenes, saying what, is.
     *
     * The preview writes nothing, so this runs before the destructive half
     * below and against the same bytes it will use.
     */
    const { storageKey } = await store(REVISED);
    await owner`
      update scripts set storage_key = ${storageKey} where id = ${scriptId}::uuid`;

    const preview = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/reparse/preview?projectId=${projectId}`, headers: auth(),
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const body = preview.json() as {
      writes: string;
      operationsLosingTheirScene: { seq: number; kind: string; pointsAt: string; says: string }[];
    };
    expect(body.writes, 'a preview must not be readable as a dry run of the write')
      .toBe('nothing');

    const losing = body.operationsLosingTheirScene;
    expect(losing.length, 'the revision replaces every scene, so the correction cannot land')
      .toBe(1);
    expect(losing[0]?.kind).toBe('story_day_examined');
    expect(losing[0]?.says, 'and it says what the operation was trying to do')
      .toContain('night');
    expect(losing[0]?.pointsAt, 'named by the identity it holds, so a reader can match it')
      .toMatch(/^[pma]:/);
  }, 180_000);

  it('ORPHANED: a correction whose scene is gone is SHOWN, not dropped', async () => {
    /*
     * The failure this whole design is against. The operation is still in the
     * log — append-only, nothing rewrites history — pointing at an identity no
     * current scene has. Dropped silently it would be indistinguishable from a
     * correction never made, and the designer would answer the same question
     * again on a script where their answer still exists.
     */
    const before = await storyDay();
    const key = before.corrections[0]?.sceneKey;
    expect(key, 'the correction must still be applied going in').toBeDefined();

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await storyDay();
    expect(after.corrections, 'it cannot apply to a parse that has no such scene').toEqual([]);
    expect(after.orphaned.length, 'and it must not vanish either').toBe(1);
    expect(after.orphaned[0]?.seq, 'the same log entry, not a new one')
      .toBe(before.corrections[0]?.seq);
    expect(after.orphaned[0]?.pointsAt, 'still naming the identity it was written against')
      .toBe(key);

    // THE LOG IS UNTOUCHED. Orphaned is a property of the RESOLUTION, never a
    // deletion — a later revision may well make it applicable again.
    const rows = await owner<{ n: string }[]>`
      select count(*)::text as n from breakdown_operations
      where script_id = ${scriptId}::uuid and kind like 'story_day_%'`;
    expect(Number(rows[0]?.n ?? 0), 'the entry stays on the record').toBe(1);
  }, 180_000);

  it('a boundary a person asserts is CHOSEN, and never observed', async () => {
    // The guarantee: `observed` is a claim about the SCRIPT that a reader can
    // go and check. A designer's assertion is a claim about the STORY.
    const all = await scenes();
    expect(all.length, 'the revised script must have scenes to correct').toBeGreaterThan(2);

    const response = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
      payload: { kind: 'story_day_start', sceneId: all[1]?.id },
    });
    expect(response.statusCode, response.body).toBe(201);

    const state = await storyDay();
    const day = state.candidates.days.find((d) => d.provenance === 'chosen');
    expect(day, 'the asserted boundary must produce a chosen day').toBeDefined();
    expect(state.candidates.days[0]?.provenance,
      'and day one is still assumed — nothing observed the document starting')
      .toBe('assumed');
  });
});
