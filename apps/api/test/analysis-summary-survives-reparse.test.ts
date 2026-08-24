/**
 * THE ANALYSIS SUMMARY COUNTS WORK THAT WAS PAID FOR, AFTER A RE-PARSE.
 *
 * The scenes endpoint reports, over the whole script, how many scenes have an
 * analysis and what those analyses cost. It computed both through
 *
 *     left join scene_analyses a on a.scene_id = s.id
 *
 * and `scene_analyses.scene_id` is ON DELETE SET NULL. A re-parse replaces
 * every scene row, so every `scene_id` went NULL, the join matched nothing, and
 * the endpoint reported `generated: 0` with `cost: null`.
 *
 * Measured on the dev database before the fix: **0 against 196 analyses that
 * exist and cost $0.0298.**
 *
 * A zero meaning "no work done" over work that WAS done and billed is the worst
 * direction for this particular figure: the screen reading it is the one that
 * offers to run the analysis. It would have offered to re-buy all of it.
 *
 * ── WHY THE RE-PARSE IS IN THE TEST AND NOT ASSUMED AWAY ──
 *
 * Before a re-parse the broken join and the fixed one agree perfectly. Every
 * assertion here would pass on the old code if it stopped at the first GET.
 * The row replacement is the whole test.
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
import type { StorageConfig } from '../src/storage.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';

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

/** The cost per seeded analysis. Small, distinct, and it must survive. */
const COST_EACH = 0.0002;

/**
 * A parser version the script is NOT on, so `olderParser` must be true.
 *
 * The flag is derived from the analyses' own recorded versions, which reach the
 * response through the same join. When the join broke, the array came back
 * empty and the flag read FALSE — provenance reporting "up to date" because the
 * evidence had disappeared, which is the worst way for a staleness signal to
 * fail.
 */
const OLD_PARSER = '0.0.1-old';

interface Summary {
  scenesWithMetadata: number;
  scenesTotal: number;
  costUsd: number | null;
  providers: string[];
  parserVersions: string[];
  olderParser: boolean;
  anyFake: boolean;
}

async function summary(): Promise<Summary> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/scenes`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { metadataSummary: Summary }).metadataSummary;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Analysis Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('analysis@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Analysis') returning id`;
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
    headers: { ...auth(), 'idempotency-key': 'analysis-1' },
    payload: { storageKey, sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  // One analysis per parsed scene, keyed the way the analyse path keys them.
  await owner`
    insert into scene_analyses (
      org_id, script_id, breakdown_key, provider, model, prompt_version,
      parser_version, input_hash, costume_brief, cost_usd, is_current, status
    )
    select ${ORG}, ${scriptId}::uuid, 'p:' || s.fingerprint, 'fake', 'fake-1', 'v6',
           ${OLD_PARSER}, md5(s.body), 'a coat', ${COST_EACH}, true, 'ok'
    from scenes s where s.script_id = ${scriptId}::uuid`;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the analysis summary', () => {
  it('reports the cost, the provider and the provenance of what was analysed', async () => {
    const before = await summary();
    expect(before.scenesTotal, 'no scenes — the assertions below are vacuous')
      .toBeGreaterThan(0);
    expect(before.costUsd).toBeCloseTo(before.scenesTotal * COST_EACH, 6);
    expect(before.providers).toContain('fake');
    expect(before.parserVersions).toContain(OLD_PARSER);
    expect(before.olderParser).toBe(true);
    expect(before.anyFake).toBe(true);
  });

  it('still reports all of it after a re-parse replaces every scene row', async () => {
    const idsBefore = (await owner<{ id: string }[]>`
      select id::text from scenes where script_id = ${scriptId}::uuid`).map((r) => r.id);
    expect(idsBefore.length, 'no scene rows to replace').toBeGreaterThan(0);

    /*
     * THE RE-PARSE, REPRODUCED EXACTLY: same content, same fingerprints, new
     * row uuids. That is what `persist` does, and it is what emptied every
     * `scene_id` in the dev database.
     *
     * Before the replacement the broken join and the fixed one agree
     * perfectly. The row replacement is the whole test.
     *
     * ── WHAT WENT WRONG IS NOT MAINLY THE COST ──
     *
     * `anyFake` and `olderParser` are derived from arrays that came through
     * this join. Empty arrays make both read FALSE — so a script analysed by
     * the FAKE provider stopped being flagged as such, under a field whose own
     * comment says a fake run must never be mistaken for a real one anywhere.
     * A safety flag that answers "no" because its evidence vanished is worse
     * than a cost that reads null.
     */
    const before = await summary();

    /*
     * THE REAL RE-PARSE ROUTE, not a hand-built row replacement.
     *
     * An `insert ... select` would need the scenes column list written out
     * here, in order — a positional dependency on a table definition that is
     * free to change, which is the exact tell CLAUDE.md names. Calling the
     * production path also means this test tracks what a re-parse actually
     * does rather than what it did when the test was written.
     */
    const reparsed = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`, headers: auth(),
      payload: {},
    });
    expect(reparsed.statusCode, reparsed.body).toBe(200);

    const [replaced] = await owner<{ n: string }[]>`
      select count(*)::text as n from scenes
      where script_id = ${scriptId}::uuid and id = any(${owner.array(idsBefore)}::uuid[])`;
    expect(
      Number(replaced?.n ?? -1),
      'the re-parse did not replace the scene rows — nothing is being tested',
    ).toBe(0);

    const after = await summary();
    expect(after.scenesTotal, 'the scenes did not come back').toBe(before.scenesTotal);
    expect(after.costUsd, 'the cost went null over money that was spent')
      .toBeCloseTo(before.costUsd ?? 0, 6);
    expect(after.providers, 'the provider record vanished').toContain('fake');
    expect(
      after.anyFake,
      'a FAKE run stopped being flagged — the comment on this field says that '
      + 'must never happen anywhere',
    ).toBe(true);
    expect(after.olderParser, 'provenance read up-to-date because its evidence vanished')
      .toBe(true);
  });
});
