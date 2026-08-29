/**
 * THE LOOK WRITE PATH, EXERCISED — which until now it never was.
 *
 * `completeJson` went straight to OpenAI with no dispatch, so `runLooks` could
 * not run without a key and nothing here could reach it. Two columns written by
 * that function had no coverage at all:
 *
 *   `scene_keys`       held scene ROW UUIDS. A re-parse replaces every scene
 *                      row, so after one, 0 of 304 stored keys resolved.
 *   `draw_violations`  did not exist; `violations` recorded the first draw's
 *                      only when zero were accepted, so 91 rows said `[]` while
 *                      `refused_draws` summed to 47.
 *
 * A database CHECK now refuses both mistakes, and a CHECK is not a test. It
 * catches the ROW; it does not catch the code, and it says nothing until
 * something tries to write. These assertions watch the code produce the right
 * value, which is the different claim.
 *
 * ── IT CALLS `runLooks` DIRECTLY, NOT THE ROUTE ──
 *
 * The route refuses the fake provider on purpose: a fake run would write canned
 * outfits over real ones in a developer's database and drop those costumes from
 * the total silently. That guard is correct and stays. The unit under test is
 * the write path, so the write path is what is called.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { setFakeJsonPlan } from '@costume/llm';

import { buildServer } from '../src/app.js';
import { withOrgContext } from '../src/org-context.js';
import { projectLooks, runLooks, LOOK_DRAWS } from '../src/budget/looks.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd0dd0d0d-0dd0-4d0d-8d0d-d0dd0dd0dd0d';
const EMAIL = 'writepath@test';

const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Write Path Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Write Path') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: STORAGE,
  });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'write-path-1' },
    payload: { storageKey, sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;
}, 120_000);

afterAll(async () => {
  setFakeJsonPlan(null);
  await app?.close();
  await owner?.end({ timeout: 5 });
});

/** Run the real write path against the fake, and return the run summary. */
async function runOnly(): Promise<Awaited<ReturnType<typeof runLooks>>> {
  return withOrgContext(owner, userId, ORG, async (tx) =>
    runLooks(tx, { orgId: ORG, scriptId, model: 'fake-1' }));
}

/** Run the real write path against the fake, and return what it wrote. */
async function runAndRead(): Promise<{
  costume_key: string; scene_keys: string[]; draws: number;
  refused_draws: number; accepted_draws: number;
  draw_violations: { code: string }[][] | null;
}[]> {
  await withOrgContext(owner, userId, ORG, async (tx) => {
    await runLooks(tx, { orgId: ORG, scriptId, model: 'fake-1' });
  });
  return owner`
    select costume_key, scene_keys, draws, refused_draws, accepted_draws, draw_violations
    from costume_looks where script_id = ${scriptId}::uuid and is_current
    order by costume_key`;
}

describe('what runLooks actually writes', () => {
  it('stores DERIVED scene keys, and every one of them resolves', async () => {
    /*
     * THE DEFECT, WATCHED FROM THE CODE SIDE.
     *
     * The column held `scene.id`. Nothing failed when those went stale —
     * consumers do `.map(get).filter(defined)`, so an unresolvable key is an
     * absence and a four-scene span quietly becomes a one-scene span.
     *
     * Asserted by RESOLVING them against the scenes table rather than by
     * matching a prefix. A prefix check passes on `p:` + garbage, which is the
     * same shape of nearly-right the original bug had.
     */
    setFakeJsonPlan({ draws: [{ items: ['linen shirt', 'work trousers'] }] });
    const rows = await runAndRead();
    expect(rows.length, 'no looks written — the assertions below prove nothing')
      .toBeGreaterThan(0);

    const keys = rows.flatMap((r) => r.scene_keys);
    expect(keys.length, 'no scene keys stored').toBeGreaterThan(0);

    const uuidShaped = keys.filter((k) => /^[0-9a-f-]{36}$/.test(k));
    expect(uuidShaped, 'a scene ROW UUID reached the column').toEqual([]);

    const [resolved] = await owner<{ n: string }[]>`
      select count(*)::text as n from unnest(${owner.array(keys)}::text[]) k
      where exists (select 1 from scenes s
                    where s.script_id = ${scriptId}::uuid and 'p:' || s.fingerprint = k)`;
    expect(
      Number(resolved?.n ?? 0),
      'a stored key did not resolve to a scene — the span is short and nothing said so',
    ).toBe(keys.length);
  });

  it('records ONE violation entry per draw, empty where the draw was accepted', async () => {
    // Every draw accepted, so every entry is `[]` — present and empty rather
    // than omitted. Compacting is how the positions come apart.
    setFakeJsonPlan({ draws: [{ items: ['linen shirt'] }] });
    const rows = await runAndRead();
    for (const row of rows) {
      expect(row.draw_violations, `${row.costume_key}: nothing recorded`).not.toBeNull();
      expect(row.draw_violations?.length, 'one entry per draw').toBe(row.draws);
      expect(row.draws).toBe(LOOK_DRAWS);
      expect(row.draw_violations?.every((v) => v.length === 0), 'nothing was refused').toBe(true);
      expect(row.refused_draws).toBe(0);
    }
  });

  it('records WHY a refused draw was refused, against that draw and no other', async () => {
    /*
     * THE THING THE COLUMN EXISTS FOR. `violations` would still be `[]` here,
     * because at least one draw was accepted — which is exactly how 47
     * refusals came to be counted with no cause attached to any of them.
     *
     * The plan puts the duplicate on draw 2 of 5 specifically, so the
     * assertion is about POSITION and not merely about presence.
     */
    setFakeJsonPlan({
      draws: [
        { items: ['linen shirt'] },
        // "dress shirt" repeats "shirt" by normalised head noun — the real
        // duplicate rule, not a contrived string.
        { items: ['shirt', 'dress shirt'] },
        { items: ['linen shirt'] },
        { items: ['linen shirt'] },
        { items: ['linen shirt'] },
      ],
    });
    const rows = await runAndRead();
    const refusedSomewhere = rows.filter((r) => r.refused_draws > 0);
    expect(refusedSomewhere.length, 'the plan refused nothing — it proves nothing')
      .toBeGreaterThan(0);

    for (const row of refusedSomewhere) {
      const entries = row.draw_violations ?? [];
      expect(entries.length).toBe(row.draws);
      const offending = entries
        .map((v, i) => ({ i, codes: v.map((x) => x.code) }))
        .filter((e) => e.codes.length > 0);
      expect(offending.length, 'more draws were refused than the plan refused').toBe(1);
      expect(offending[0]?.i, 'the refusal is recorded against the wrong draw').toBe(1);
      expect(offending[0]?.codes).toContain('outfit_duplicate_item');
      // And the old column is still empty, which is the whole point.
      expect(row.accepted_draws).toBe(row.draws - 1);
    }
  });
});

describe('a costume that is not asked about is COUNTED', () => {
  /*
   * ── THE SILENT SKIP ──
   *
   * `if (spanScenes.length === 0) continue` made a dead span disappear:
   * `runLooks` wrote no row and moved no counter, `projectLooks` priced
   * nothing, and both still reported `costumes: N`. A run where every span was
   * dead read as a successful run of N costumes.
   *
   * ── THE BRANCH IS CURRENTLY UNREACHABLE, AND THAT IS THE POINT ──
   *
   * `byKey` and `costume.sceneRowIds` are both built from the one `scenes` array
   * `loadBreakdown` returns, so every key resolves by construction. The known
   * cause — row uuids going stale across a re-parse — was removed by moving
   * the column to derived identity.
   *
   * That removed the TRIGGER, not the MECHANISM. Rather than assert on a
   * branch nothing can enter, these assert the IDENTITY that the silent skip
   * violated and that any future cause would violate again: every costume the
   * run claims is accounted for by exactly one outcome.
   */
  it('every costume the run reports is accounted for by exactly one outcome', async () => {
    setFakeJsonPlan({ draws: [{ items: ['linen shirt'] }] });
    const run = await runOnly();
    expect(run.costumes, 'no costumes — the identity below is vacuous').toBeGreaterThan(0);
    expect(
      run.ok + run.invalid + run.failed + run.skipped,
      'costumes went missing between the count and the outcomes',
    ).toBe(run.costumes);
  });

  it('reports the skip count on the summary rather than in a log', async () => {
    // On the interface, because the caller decides what a run MEANT. A number
    // only a log carries is a number the response silently rounds off.
    setFakeJsonPlan({ draws: [{ items: ['linen shirt'] }] });
    const run = await runOnly();
    expect(run.skipped, 'nothing should be skipped on a healthy breakdown').toBe(0);
    expect(Object.keys(run)).toContain('skipped');
  });

  it('the projection prices what it will ask, and says what it left out', async () => {
    /*
     * The same defect on the money side, and worse: a projection quoting
     * `costumes: N` while pricing fewer reads LOW on a figure a user approves
     * spend against.
     */
    const projected = await withOrgContext(owner, userId, ORG, async (tx) =>
      projectLooks(tx, { scriptId, model: 'gpt-5-nano' }));
    expect(projected.costumes).toBeGreaterThan(0);
    expect(projected.skipped).toBe(0);
    expect(projected.inputTokens, 'priced nothing at all').toBeGreaterThan(0);
  });
});
