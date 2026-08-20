/**
 * THE CAST ENDPOINT ANSWERS FOR A SCRIPT, AND ITS COUNT MATCHES THE SUMMARY'S.
 *
 * ── WHY TWO SCRIPTS, ALWAYS ──
 *
 * This is the whole design of the test and it is not incidental. The bug was
 * `where c.project_id`, and with ONE script in a project a project-scoped query
 * and a script-scoped query return the same rows. A test with one script would
 * have passed against the broken code, permanently, and reported that scope was
 * checked.
 *
 * So every case here seeds two DIFFERENT screenplays into one project. The
 * project roster is strictly larger than either script's, which is the only
 * arrangement in which the two scopes can be told apart.
 *
 * ── AND WHY EQUALITY IS ASSERTED RATHER THAN ASSUMED ──
 *
 * `/summary` and `/cast` share one derivation now, so they cannot differ — but
 * "cannot" is a property of today's code. The pairing is what a reader of the
 * page depends on, and it survived being wrong for weeks because nothing
 * compared the two numbers. Same standing as the header-vs-contact-sheet
 * assertion in the web suite, for the same reason.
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
const ORG = 'cacacaca-caca-4aca-8aca-cacacacacaca';
const EMAIL = 'casting@test';

const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

let app: FastifyInstance;
let userId = '';
let projectId = '';
/** Two DIFFERENT screenplays, one project. See the header. */
const scripts: { name: string; id: string }[] = [];

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

async function ensureBucket(): Promise<void> {
  const response = await fetch(`${STORAGE.endpoint}/${STORAGE.bucket}`, { method: 'HEAD' })
    .catch(() => null);
  if (response !== null && response.status !== 404) return;
  // Never skipped when storage is absent: the upload below fails loudly.
}

async function upload(fixture: string, key: string): Promise<string> {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, fixture)));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/uploads`,
    headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': key },
    payload: { storageKey, sha256: digest, filename: fixture },
  });
  expect(created.statusCode, created.body).toBe(202);
  return created.json().scriptId as string;
}

interface CastRow {
  id: string | null;
  name: string;
  normalized: string;
  sceneCount: number;
  speakingSceneCount: number;
  cues: string[];
  aliases: string[];
}

async function castOf(scriptId: string): Promise<CastRow[]> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/cast`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { cast: CastRow[] }).cast;
}

async function speakingInSummary(scriptId: string): Promise<number> {
  const response = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/summary`, headers: auth(),
  });
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as { summary: { cast: { speaking: number } } }).summary.cast.speaking;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);

  const owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Casting Co')`;
    const [user] = await owner<{ id: string }[]>`
      insert into users (email) values (${EMAIL}) returning id`;
    userId = user?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG}, ${userId}::uuid, 'designer')`;
    const [project] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Casting') returning id`;
    projectId = project?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }

  await ensureBucket();
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
  });
  await app.ready();

  /*
   * TWO FIXTURES WITH DISJOINT ROSTERS, chosen by measurement rather than by
   * eye. The first pair tried was `pdf-standard` and `pdf-shooting-script`,
   * and the vacuity guard below rejected them: the corpus reuses one
   * anonymised cast across most fixtures, so project scope and script scope
   * would have agreed and every assertion here would have passed against the
   * broken code.
   *
   * These two share NO cue at all — 6 characters against 4.
   */
  for (const [i, name] of ['pdf-continued.pdf', 'pdf-realistic-density.pdf'].entries()) {
    scripts.push({ name, id: await upload(name, `cast-${i}`) });
  }
}, 120_000);

afterAll(async () => {
  await app?.close();
});

describe('the cast endpoint is scoped to its script', () => {
  it('the two scripts have DIFFERENT rosters — otherwise nothing below is a test', async () => {
    const [a, b] = await Promise.all(scripts.map((s) => castOf(s.id)));
    const namesA = new Set((a ?? []).map((r) => r.normalized));
    const namesB = new Set((b ?? []).map((r) => r.normalized));

    /*
     * THE VACUITY GUARD, and it is the most important assertion in the file.
     * If both fixtures happen to name the same cast, project scope and script
     * scope agree and every case below passes against the broken code.
     */
    const shared = [...namesA].filter((n) => namesB.has(n));
    expect(
      shared.length,
      'the two fixtures must not share a whole roster, or scope cannot be observed',
    ).toBeLessThan(Math.min(namesA.size, namesB.size));
    expect(namesA.size).toBeGreaterThan(0);
    expect(namesB.size).toBeGreaterThan(0);
  });

  it('returns only characters who appear in THIS script', async () => {
    const [first, second] = scripts;
    if (first === undefined || second === undefined) throw new Error('fixtures missing');

    const rows = await castOf(first.id);
    const otherRows = await castOf(second.id);
    const mine = new Set(rows.map((r) => r.normalized));
    const theirs = new Set(otherRows.map((r) => r.normalized));

    // Somebody who is only in the OTHER script must not appear here. Before
    // the fix every one of them did.
    const foreign = [...theirs].filter((n) => !mine.has(n));
    expect(foreign.length, 'the fixtures must differ for this to mean anything')
      .toBeGreaterThan(0);
    for (const name of foreign) {
      expect(mine.has(name), `${name} belongs to the other script and is on this roster`)
        .toBe(false);
    }
  });

  it('the count matches the summary, on BOTH scripts', async () => {
    for (const script of scripts) {
      const [rows, summarySpeaking] = await Promise.all([
        castOf(script.id), speakingInSummary(script.id),
      ]);
      const speakingRows = rows.filter((r) => r.speakingSceneCount > 0).length;
      expect(
        speakingRows,
        `${script.name}: /cast says ${speakingRows} speaking, /summary says ${summarySpeaking}`,
      ).toBe(summarySpeaking);
    }
  });

  it('the scene counts are this script\'s, not a column holding another\'s', async () => {
    /*
     * The bug one layer quieter: a script-scoped ROSTER carrying project-wide
     * NUMBERS. `characters.speaking_scene_count` is written by whichever parse
     * ran last, so it is compared against the per-script figure here.
     */
    const [first] = scripts;
    if (first === undefined) throw new Error('fixture missing');
    const rows = await castOf(first.id);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const scenesInScript = await owner<{ normalized: string; n: string }[]>`
        select c.normalized, count(distinct sc.scene_id)::text as n
        from characters c
        join scene_characters sc on sc.character_id = c.id
        join scenes s on s.id = sc.scene_id
        where s.script_id = ${first.id}::uuid and not s.omitted
        group by c.normalized`;
      const truth = new Map(scenesInScript.map((r) => [r.normalized, Number(r.n)]));

      expect(truth.size, 'the join must find rows, or this test proves nothing')
        .toBeGreaterThan(0);
      for (const row of rows) {
        const expected = truth.get(row.normalized);
        if (expected === undefined) continue;
        expect(
          row.sceneCount,
          `${row.normalized}: endpoint says ${row.sceneCount}, this script has ${expected}`,
        ).toBe(expected);
      }
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('carries the cues printed in THIS draft, separately from project aliases', async () => {
    const [first] = scripts;
    if (first === undefined) throw new Error('fixture missing');
    const rows = await castOf(first.id);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.cues.length, `${row.normalized} has no cue behind it`).toBeGreaterThan(0);
      // `cues` is what this draft prints; `aliases` is what the project
      // asserts. Both fields exist even when the second is empty — an absent
      // field and an empty one are different claims.
      expect(Array.isArray(row.aliases)).toBe(true);
    }
  });

  it('is ordered most-seen first, deterministically', async () => {
    const [first] = scripts;
    if (first === undefined) throw new Error('fixture missing');
    const once = await castOf(first.id);
    const twice = await castOf(first.id);
    expect(twice.map((r) => r.normalized)).toEqual(once.map((r) => r.normalized));
    for (let i = 1; i < once.length; i += 1) {
      const previous = once[i - 1];
      const current = once[i];
      if (previous === undefined || current === undefined) continue;
      expect(previous.speakingSceneCount).toBeGreaterThanOrEqual(current.speakingSceneCount);
    }
  });
});
