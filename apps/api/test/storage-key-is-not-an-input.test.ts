/**
 * ONE ORGANISATION MUST NOT BE ABLE TO NAME ANOTHER'S OBJECT.
 *
 * ── THE DEFECT THIS PINS ──
 *
 * `POST /v1/projects/:id/scripts` used to take `storageKey` from the request
 * body and check one thing about it: that it was a non-empty string. The
 * preload then called `storage.get` on that string BEFORE the transaction
 * opened. So a caller in org A could send
 *
 *     { storageKey: "orgs/<B>/projects/<B's project>/<B's sha256>", sha256: ... }
 *
 * and the server would fetch org B's screenplay, parse it, and file the
 * breakdown under org A.
 *
 * ── WHY THE EXISTING ISOLATION TESTS DID NOT CATCH IT ──
 *
 * This suite has had two organisations from the start, and `scripts.test.ts`
 * already asserts that org B cannot GET org A's script and sees none of its
 * rows. Both of those hold, and both were passing while this was open, because
 * **they test the DATABASE and the attack went around it.** RLS scopes queries;
 * it has no opinion about an S3 key, and the read happened before any query
 * ran. An isolation test that only exercises rows is blind to a whole tier.
 *
 * So the thing under test here is not "does RLS work" — it is "can a client
 * influence which object is fetched at all". The answer must be no, and the
 * reason must be that there is nothing in the request to influence it with.
 *
 * ── WHAT A FAILING VERSION OF THIS FILE LOOKS LIKE ──
 *
 * Stated before it was ever run, so a green here means something:
 *
 *  - `names another org's key` goes from 400 to 202, and `scripts.storage_key`
 *    for the new row holds `orgs/<B>/...` — A's row pointing at B's object.
 *  - `a digest you do not own reaches nothing` goes from 409 to 202, and the
 *    parsed scene count equals B's file rather than nothing at all.
 *  - `what A stored is A's own` finds a key that does not start `orgs/<A>/`.
 *  - `B's object is untouched` finds B's bytes changed, or B's row repointed.
 *
 * Verified by reverting the fix — restoring `storageKey` on `CreateScriptBody`
 * and in the preload — and watching these go red, then restoring it.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(HERE, '../../../packages/screenplay-parser/test/corpus');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'aaaa1111-aaaa-4aaa-8aaa-aaaa11112222';
const ORG_B = 'bbbb1111-bbbb-4bbb-8bbb-bbbb11112222';

const ids = { alice: '', bob: '', projectA: '', projectB: '' };
let app: FastifyInstance;
const storage = createS3Storage(TEST_STORAGE);

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

async function fixture(name: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(path.join(CORPUS, 'scripts', name)));
}

/**
 * TWO ORGANISATIONS, EACH WITH ITS OWN DATA.
 *
 * Not decoration. A cross-org assertion written against a single-org database
 * passes for free: there is no second prefix to reach into, so "A cannot read
 * B" is true because B does not exist. Both orgs get a project and a real
 * uploaded object below, and the test asserts B's is readable BY B before it
 * asserts anything about A being unable to reach it.
 */
async function seed(): Promise<void> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const mk = async (orgId: string, name: string, email: string) => {
      await owner`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${name})`;
      const [user] = await owner<{ id: string }[]>`
        insert into users (email) values (${email}) returning id`;
      await owner`insert into memberships (org_id, user_id, role)
                  values (${orgId}, ${user?.id ?? ''}, 'designer')`;
      const [project] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${orgId}, ${`${name} Feature`}) returning id`;
      return { userId: user?.id ?? '', projectId: project?.id ?? '' };
    };
    const a = await mk(ORG_A, 'Alpha', 'alice-keys@alpha.test');
    const b = await mk(ORG_B, 'Beta', 'bob-keys@beta.test');
    ids.alice = a.userId; ids.projectA = a.projectId;
    ids.bob = b.userId; ids.projectB = b.projectId;
  } finally {
    await owner.end({ timeout: 5 });
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  await ensureBucket(TEST_STORAGE);
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
}, 120_000);

afterAll(async () => { await app?.close(); });

const auth = (userId: string, orgId: string) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': orgId,
});

/** The real flow: presign, PUT straight to storage, then tell the API nothing but the digest. */
async function upload(
  userId: string, orgId: string, projectId: string, bytes: Uint8Array,
): Promise<string> {
  const digest = sha256(bytes);
  const presigned = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/uploads`,
    headers: auth(userId, orgId),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch(presigned.json().url, { method: 'PUT', body: bytes });
  expect(put.status, `presigned PUT failed: ${await put.text()}`).toBe(200);
  return digest;
}

const create = (
  userId: string, orgId: string, projectId: string,
  body: Record<string, unknown>, key: string,
) => app.inject({
  method: 'POST',
  url: `/v1/projects/${projectId}/scripts`,
  headers: { ...auth(userId, orgId), 'idempotency-key': key },
  payload: body,
});

describe("a storage key is derived, never accepted", () => {
  /** B's own file, uploaded by B. The thing A must not be able to reach. */
  let bDigest = '';
  let bKey = '';
  let bBytes: Uint8Array;

  beforeAll(async () => {
    bBytes = await fixture('pdf-standard.pdf');
    bDigest = await upload(ids.bob, ORG_B, ids.projectB, bBytes);
    bKey = storageKeyFor(ORG_B, ids.projectB, bDigest);
  }, 120_000);

  /*
   * NON-VACUITY FIRST. Every refusal below is trivially true against an object
   * that is not there, so this establishes that B's object exists, is B's, and
   * really holds B's bytes.
   */
  it("B's object exists and is B's — otherwise nothing below is a test", async () => {
    expect(bKey).toMatch(new RegExp(`^orgs/${ORG_B}/`));
    const stored = await storage.get(bKey);
    expect(sha256(stored)).toBe(bDigest);
    expect(stored.byteLength).toBe(bBytes.byteLength);
  }, 60_000);

  it('refuses a request that names a storage key at all, rather than ignoring it', async () => {
    const response = await create(
      ids.alice, ORG_A, ids.projectA,
      { storageKey: bKey, sha256: bDigest, filename: 'not-mine.pdf' },
      'names-a-key',
    );
    /*
     * REFUSED, NOT IGNORED — and that is a choice, not the library's default.
     * Fastify accepts unknown properties without a JSON schema, so silence was
     * the free option: safe, because nothing reads the field any more, and
     * dishonest, because the caller would get a 202 believing it had named the
     * object. A 400 makes every stale call site fail loudly instead.
     */
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/unknown field/i);
    expect(response.json().error).toMatch(/storageKey/);
  }, 60_000);

  it("a digest A does not own reaches nothing, even named correctly", async () => {
    /*
     * THE STRUCTURAL ASSERTION, independent of the allow-list above.
     *
     * A sends no key — only B's digest, which it might have obtained from a
     * shared file or a public screenplay. The server derives
     * `orgs/<A>/projects/<A's>/<B's digest>`, which does not exist. There is
     * no request A can construct that names B's prefix, because the prefix is
     * not an input.
     */
    const response = await create(
      ids.alice, ORG_A, ids.projectA, { sha256: bDigest }, 'b-digest-only');
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error).toMatch(/not readable/i);
  }, 60_000);

  it("tells A nothing it could not have guessed — B's digest looks like any other", async () => {
    /*
     * NO EXISTENCE ORACLE. A digest that belongs to B and a digest that
     * belongs to nobody must be indistinguishable in the response, or the
     * endpoint answers "does org B hold this file?" for any file A can hash.
     */
    const real = await create(
      ids.alice, ORG_A, ids.projectA, { sha256: bDigest }, 'oracle-real');
    const invented = await create(
      ids.alice, ORG_A, ids.projectA, { sha256: 'c'.repeat(64) }, 'oracle-invented');
    expect(real.statusCode).toBe(invented.statusCode);
    expect(real.json().error).toBe(invented.json().error);
    expect(real.json().detail).toBe(invented.json().detail);
  }, 60_000);

  it("what A stored is A's own, at a key A did not choose", async () => {
    const aBytes = await fixture('pdf-numbered.pdf');
    const aDigest = await upload(ids.alice, ORG_A, ids.projectA, aBytes);
    expect(aDigest, 'the two orgs must hold DIFFERENT files').not.toBe(bDigest);

    // The body carries no key. That is the point — there is nothing to choose.
    const created = await create(
      ids.alice, ORG_A, ids.projectA,
      { sha256: aDigest, filename: 'mine.pdf' }, 'a-own',
    );
    expect(created.statusCode, created.body).toBe(202);
    const scriptId = created.json().scriptId as string;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [row] = await owner<{ storage_key: string; org_id: string }[]>`
        select storage_key, org_id from scripts where id = ${scriptId}::uuid`;
      expect(row?.org_id).toBe(ORG_A);
      // A's own prefix, and exactly the key the server would derive.
      expect(row?.storage_key).toBe(storageKeyFor(ORG_A, ids.projectA, aDigest));
      expect(row?.storage_key).toMatch(new RegExp(`^orgs/${ORG_A}/`));
      expect(row?.storage_key).not.toContain(ORG_B);
      expect(row?.storage_key).not.toBe(bKey);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 120_000);

  it("leaves B's object and B's row exactly as they were", async () => {
    /*
     * NOT OVERWRITTEN AND NOT REPOINTED. A's attempts above are the only
     * writes that have happened; this asserts neither tier moved.
     */
    const stored = await storage.get(bKey);
    expect(sha256(stored)).toBe(bDigest);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner<{ id: string }[]>`
        select id from scripts where org_id = ${ORG_B}::uuid`;
      // B never created a script row; A's attempts must not have made one for it.
      expect(rows).toHaveLength(0);
      const mine = await owner<{ storage_key: string }[]>`
        select storage_key from scripts where org_id = ${ORG_A}::uuid`;
      for (const r of mine) expect(r.storage_key).not.toBe(bKey);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);
});
