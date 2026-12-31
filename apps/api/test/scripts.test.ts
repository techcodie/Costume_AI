/**
 * Upload, parse, persist — over HTTP, against a real MinIO and a real Postgres.
 *
 * The end-to-end case uses a PDF corpus fixture and asserts the scene count
 * against the corpus expectation, because the PDF geometry path is the one that
 * will break: everything else is a string, and this one goes through pdfjs,
 * margin histograms and page reconstruction. A .txt fixture passing would tell
 * us almost nothing.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import type { ParseErrorCode } from '@costume/screenplay-parser';

import { buildServer } from '../src/app.js';
import { MAPPED_CODES, mapParseError } from '../src/parse-errors.js';
import { ORDER_KEY_SPACING } from '../src/persist.js';
import { ensureBucket, storageKeyFor, type StorageConfig } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { answer, PER_DAY, SAID, startFakeCompat, useCompat } from './fake-compat.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'corpus');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'a1a1a1a1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'b1b1b1b1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
const ids = { alice: '', bob: '', projectA: '', projectB: '' };

async function fixture(name: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(path.join(CORPUS, 'scripts', name)));
}

async function expectation(name: string): Promise<{ scenes: unknown[]; pageCount?: number }> {
  return JSON.parse(await readFile(path.join(CORPUS, 'expected', `${name}.json`), 'utf8'));
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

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
    const a = await mk(ORG_A, 'Alpha', 'alice-scripts@alpha.test');
    const b = await mk(ORG_B, 'Beta', 'bob-scripts@beta.test');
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
  await ensureBucket(STORAGE);
  app = await buildServer({
    // 4, not 1: `POST .../analyse` calls `recordUsage`, which opens its OWN
    // connection on the SAME pool while the request's own `tx` still holds
    // one — a pool of 1 deadlocks every real analysis run waiting for a
    // connection that can never free up. Same fix `design-requests.test.ts`
    // and `garment-images.test.ts` already use for the identical reason.
    // Every existing test in this file reached `AlreadyAnalysed`/
    // `ScriptCostCeiling` before `onSpend` ever fired, so this was invisible
    // until Phase 21's own test ran a real end-to-end analysis for the
    // first time in this file.
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
});

const auth = (userId: string, orgId: string) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': orgId,
});

/**
 * The real flow: ask for a URL, PUT the bytes STRAIGHT TO STORAGE, then tell
 * the API the key. The file never passes through the API — which is the whole
 * architectural point, and the reason this helper does a real fetch rather than
 * an inject.
 */
async function upload(
  userId: string, orgId: string, projectId: string, bytes: Uint8Array,
): Promise<{ storageKey: string; digest: string }> {
  const digest = sha256(bytes);
  const presigned = await app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/uploads`,
    headers: auth(userId, orgId),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json();

  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.status, `presigned PUT failed: ${await put.text()}`).toBe(200);
  /*
   * `storageKey` is returned so a test can ASSERT ITS SHAPE. It is no longer
   * sent to the create route — that route derives its own from the org, the
   * project and the digest, and refuses a body that names one.
   */
  return { storageKey, digest };
}

const createScript = (
  userId: string, orgId: string, projectId: string,
  body: Record<string, unknown>, key: string,
) =>
  app.inject({
    method: 'POST',
    url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(userId, orgId), 'idempotency-key': key },
    payload: body,
  });

describe('upload goes browser-to-storage, never through the API', () => {
  it('signs a URL that MinIO actually accepts', async () => {
    // The signature is hand-written SigV4. This is the assertion that makes
    // that defensible: a real PUT to a real S3-compatible server. A unit test
    // over the signing string would pass with a subtly wrong canonical request.
    const bytes = await fixture('pdf-standard.pdf');
    const { storageKey } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    expect(storageKey).toBe(storageKeyFor(ORG_A, ids.projectA, sha256(bytes)));
  });

  it('refuses to sign without a digest, because the key is content-addressed', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/projects/${ids.projectA}/uploads`,
      headers: auth(ids.alice, ORG_A),
      payload: { sha256: 'not-a-digest' },
    });
    expect(response.statusCode).toBe(400);
  });

  it('will not sign for another org project — it does not exist to this caller', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/projects/${ids.projectB}/uploads`,
      headers: auth(ids.alice, ORG_A),
      payload: { sha256: sha256(new Uint8Array([1, 2, 3])) },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('end to end: a PDF fixture becomes a breakdown', () => {
  it('parses pdf-standard.pdf to the scene count the corpus expects', async () => {
    const bytes = await fixture('pdf-standard.pdf');
    const expected = await expectation('pdf-standard');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);

    const created = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { sha256: digest, filename: 'pdf-standard.pdf', mime: 'application/pdf' },
      'e2e-key-1',
    );
    expect(created.statusCode, created.body).toBe(202);
    const body = created.json();

    // The corpus expectation is the independent statement of truth. Asserting
    // against it rather than against whatever the parser returned today is what
    // makes this a test instead of a snapshot.
    expect(body.sceneCount).toBe(expected.scenes.length);
    expect(body.pageCount).toBe(expected.pageCount);

    const script = await app.inject({
      method: 'GET', url: `/v1/scripts/${body.scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(script.statusCode).toBe(200);
    expect(script.json().sceneCount).toBe(expected.scenes.length);
    expect(script.json().sourceFormat).toBe('pdf');
    expect(script.json().parseProfile).not.toBeNull();

    const scenes = await app.inject({
      method: 'GET',
      url: `/v1/scripts/${body.scriptId}/scenes?limit=200&projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(scenes.statusCode).toBe(200);
    const list = scenes.json().scenes as { slug: string; eighthsSource: string | null }[];
    expect(list).toHaveLength(expected.scenes.length);
    expect(list[0]?.slug).toBe((expected.scenes[0] as { slug: string }).slug);
    // eighths never travels without its source. An estimate presented as a
    // measurement is a day of shooting nobody costed.
    for (const scene of list) expect(scene.eighthsSource).not.toBeNull();
  }, 60_000);

  it('spaced the order keys widely, so early inserts never rebalance', async () => {
    // 1000 apart, not 1. At 1 apart the first "insert a scene here" would be
    // ten operations from exhausting numeric(30,15) and rewriting the script.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner<{ order_key: string }[]>`
        select order_key from scenes where project_id = ${ids.projectA}::uuid
        order by order_key limit 2`;
      expect(rows).toHaveLength(2);
      const gap = Number(rows[1]?.order_key) - Number(rows[0]?.order_key);
      expect(gap).toBe(ORDER_KEY_SPACING);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });

  it('populated characters and scene_characters from the parser roster', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [characters] = await owner<{ n: string }[]>`
        select count(*)::text as n from characters where project_id = ${ids.projectA}::uuid`;
      const [links] = await owner<{ n: string }[]>`
        select count(*)::text as n from scene_characters sc
        join scenes s on s.id = sc.scene_id where s.project_id = ${ids.projectA}::uuid`;
      const [aliases] = await owner<{ n: string }[]>`
        select count(*)::text as n from character_aliases ca
        join characters c on c.id = ca.character_id
        where c.project_id = ${ids.projectA}::uuid`;
      expect(Number(characters?.n)).toBeGreaterThan(0);
      expect(Number(links?.n)).toBeGreaterThan(0);
      expect(Number(aliases?.n)).toBeGreaterThan(0);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

describe('idempotency and de-duplication', () => {
  it('the same Idempotency-Key twice produces one script and one parse', async () => {
    const bytes = await fixture('pdf-numbered.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const payload = { sha256: digest, filename: 'pdf-numbered.pdf' };

    const first = await createScript(ids.alice, ORG_A, ids.projectA, payload, 'idem-1');
    const second = await createScript(ids.alice, ORG_A, ids.projectA, payload, 'idem-1');

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.json().scriptId).toBe(first.json().scriptId);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner`select id from scripts where sha256 = ${digest}`;
      expect(rows, 'a second script row was created').toHaveLength(1);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('the same key with a DIFFERENT body is a 409, not a wrong replay', async () => {
    // Replaying the old answer would hide a real client bug behind a success.
    const bytes = await fixture('pdf-parentheticals.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const other = await fixture('pdf-dual-dialogue.pdf');
    const otherUpload = await upload(ids.alice, ORG_A, ids.projectA, other);

    const first = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'idem-clash');
    expect(first.statusCode).toBe(202);

    const clash = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { sha256: otherUpload.digest }, 'idem-clash');
    expect(clash.statusCode).toBe(409);
  }, 60_000);

  it('the same sha256 under a NEW key returns the existing script, without re-parsing', async () => {
    // A different question from the key: the same FILE again, possibly weeks
    // later from a different person. Re-parsing would bill twice for identical
    // content.
    const bytes = await fixture('pdf-shooting-script.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);

    const first = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'dedupe-a');
    expect(first.statusCode).toBe(202);

    const again = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'dedupe-b');
    expect(again.statusCode).toBe(200);
    expect(again.json().duplicateOf).toBe('sha256');
    expect(again.json().scriptId).toBe(first.json().scriptId);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner`select id from scripts where sha256 = ${digest}`;
      expect(rows).toHaveLength(1);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('requires an Idempotency-Key at all, and says why', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/v1/projects/${ids.projectA}/scripts`,
      headers: auth(ids.alice, ORG_A),
      payload: { sha256: 'a'.repeat(64) },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toMatch(/second breakdown and a second bill/);
  });

  /*
   * ── THIS TEST CHANGED MEANING WHEN THE KEY STOPPED BEING AN INPUT ──
   *
   * It used to read: name a real object, claim the wrong digest, get 400
   * "sha256 does not match". That was the only thing standing between a caller
   * and a colleague's script, because the caller chose both halves.
   *
   * Now the key IS derived from the digest, so claiming a digest you do not
   * have does not address somebody else's object — it addresses one that does
   * not exist. The refusal is 409, and it is structural rather than checked.
   */
  it('a digest you do not have names no object at all, so it cannot collide', async () => {
    const bytes = await fixture('pdf-titlepage.pdf');
    await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: 'b'.repeat(64) }, 'bad-digest');
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error).toMatch(/not readable/);
  }, 60_000);

  /*
   * AND THE DIGEST CHECK IS STILL LIVE, which is why it was not deleted with
   * the case above. A presigned PUT is issued for a CLAIMED digest, so a
   * client can still upload bytes that are not the bytes it named. The object
   * then exists at the derived key with the wrong contents, and only the
   * comparison against the fetched bytes catches it.
   */
  it('rejects bytes that are not the bytes their own key claims', async () => {
    const claimed = await fixture('pdf-titlepage.pdf');
    const digest = sha256(claimed);
    const presigned = await app.inject({
      method: 'POST',
      url: `/v1/projects/${ids.projectA}/uploads`,
      headers: auth(ids.alice, ORG_A),
      payload: { sha256: digest },
    });
    expect(presigned.statusCode, presigned.body).toBe(200);
    // DIFFERENT BYTES, at the key minted for `claimed`.
    const put = await fetch(presigned.json().url, {
      method: 'PUT', body: await fixture('pdf-standard.pdf'),
    });
    expect(put.status).toBe(200);

    const response = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'bytes-lie');
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toMatch(/sha256 does not match/);
  }, 60_000);
});

describe('a failed parse leaves NOTHING behind', () => {
  it('no script row, no scenes, no characters', async () => {
    // The whole reason parse and persist share one transaction. A half-inserted
    // script says "ready" and shows forty scenes of a hundred and thirty, with
    // nothing to distinguish it from a script that genuinely has forty.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    const countAll = async () => {
      const [s] = await owner<{ n: string }[]>`select count(*)::text as n from scripts`;
      const [sc] = await owner<{ n: string }[]>`select count(*)::text as n from scenes`;
      const [c] = await owner<{ n: string }[]>`select count(*)::text as n from characters`;
      return { scripts: s?.n, scenes: sc?.n, characters: c?.n };
    };
    try {
      const before = await countAll();

      const bytes = await fixture('pdf-no-tounicode.pdf');
      const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
      const response = await createScript(
        ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'fails-1');
      expect(response.statusCode).toBe(422);

      expect(await countAll(), 'the failed parse left rows behind').toEqual(before);

      // And the idempotency row must NOT have been written either — otherwise a
      // retry would replay a failure the user could have fixed by re-uploading.
      const [keys] = await owner<{ n: string }[]>`
        select count(*)::text as n from idempotency_keys where key = 'fails-1'`;
      expect(keys?.n).toBe('0');
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);
});

describe('parse errors are a product surface', () => {
  const codeFor = async (
    name: string, key: string, body: Record<string, unknown> = {},
  ): Promise<{ status: number; json: { error: string; message: string; retryable: boolean } }> => {
    const bytes = await fixture(name);
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest, ...body }, key);
    return { status: response.statusCode, json: response.json() };
  };

  it('SCANNED_PDF_NO_TEXT_LAYER -> 422, and asks for the .fdx', async () => {
    // The most-read message this API will ever produce, and the "send us the
    // Final Draft file" nudge architecture.md §1.2 argues for.
    const { status, json } = await codeFor('pdf-no-tounicode.pdf', 'err-scanned');
    expect(status).toBe(422);
    expect(json.error).toBe('SCANNED_PDF_NO_TEXT_LAYER');
    expect(json.message).toMatch(/\.fdx/);
    expect(json.message).toMatch(/refuse to guess/i);
    expect(json.retryable).toBe(true);
  }, 60_000);

  it('EMPTY_DOCUMENT -> 422, with a different remedy', async () => {
    const { status, json } = await codeFor('text-empty.txt', 'err-empty');
    expect(status).toBe(422);
    expect(json.error).toBe('EMPTY_DOCUMENT');
    expect(json.message).toMatch(/no text/i);
    // Must NOT be the scanned-PDF advice: the two lead to different actions.
    expect(json.message).not.toMatch(/\.fdx/);
  }, 60_000);

  it('PDF_PASSWORD_REQUIRED -> 428', async () => {
    const { status, json } = await codeFor('pdf-encrypted.pdf', 'err-pw-required');
    expect(status).toBe(428);
    expect(json.error).toBe('PDF_PASSWORD_REQUIRED');
    expect(json.message).toMatch(/password protected/i);
  }, 60_000);

  it('PDF_PASSWORD_INCORRECT -> 428 with a DISTINCT code and message', async () => {
    // "We need a password" and "that password was wrong" are different facts to
    // a person. Collapsing them produces a prompt that reappears with no
    // explanation, so the user retypes the same password and it fails again.
    const { status, json } = await codeFor(
      'pdf-encrypted.pdf', 'err-pw-wrong', { password: 'definitely-not-it' });
    expect(status).toBe(428);
    expect(json.error).toBe('PDF_PASSWORD_INCORRECT');
    expect(json.message).toMatch(/did not open/i);
    expect(json.message).toMatch(/owner passwords/i);
  }, 60_000);

  it('the correct password parses the same file', async () => {
    // Proves the 428s above are about the password and not about the file.
    const bytes = await fixture('pdf-encrypted.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { sha256: digest, password: 'barents1962' }, 'err-pw-ok');
    expect(response.statusCode, response.body).toBe(202);
    expect(response.json().sceneCount).toBeGreaterThan(0);
  }, 60_000);

  it('every ParseErrorCode is mapped, with a status and an actionable remedy', () => {
    // Completeness, so a code added to the parser cannot ship unmapped and fall
    // through to a 500 with a stack trace.
    const codes: ParseErrorCode[] = [
      'UNSUPPORTED_FORMAT', 'SCANNED_PDF_NO_TEXT_LAYER', 'EMPTY_DOCUMENT', 'CORRUPT_FILE',
      'TOO_MANY_PAGES', 'PDF_PASSWORD_REQUIRED', 'PDF_PASSWORD_INCORRECT',
    ];
    expect(MAPPED_CODES.sort()).toEqual([...codes].sort());
    for (const code of codes) {
      const mapped = mapParseError(
        Object.assign(new Error('x'), { code, name: 'ParseError' }) as never);
      expect(mapped.status, code).toBeGreaterThanOrEqual(400);
      expect(mapped.status, code).toBeLessThan(500);
      // A remedy, not a diagnosis. Every message tells the reader what to do.
      expect(mapped.message.length, code).toBeGreaterThan(80);
      expect(
        /upload|send|check|re-export|try|separately/i.test(mapped.message),
        `${code} message names no action`,
      ).toBe(true);
    }
  });
});

describe('warnings survive to the client', () => {
  it('a parse the parser is unsure about does not look confident', async () => {
    // The G2 fix, end to end. The warnings column exists so this cannot arrive
    // looking identical to a clean parse.
    const bytes = await fixture('pdf-watermarked.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'warn-1');
    expect(created.statusCode, created.body).toBe(202);

    const script = await app.inject({
      method: 'GET',
      url: `/v1/scripts/${created.json().scriptId}?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(script.statusCode).toBe(200);
    // Always an array, never null or absent — a client must not have to
    // distinguish "no warnings" from "this field was not sent".
    expect(Array.isArray(script.json().warnings)).toBe(true);
    expect(created.json().warnings).toBeDefined();
  }, 60_000);

  it('round-trips warning shape when the parser emits one', async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner<{ warnings: { code: string; severity: string }[] }[]>`
        select warnings from scripts
        where project_id = ${ids.projectA}::uuid and jsonb_array_length(warnings) > 0
        limit 1`;
      if (rows[0] === undefined) {
        // Not an error: it depends which fixtures warn. Stated out loud so the
        // absence of coverage here is visible rather than silent.
        console.log('\n  ⚠ no fixture in this run produced a parser warning — ' +
          '1 additional assertion NOT RUN (warning shape round-trip)');
        return;
      }
      const warning = rows[0].warnings[0];
      expect(warning).toHaveProperty('code');
      expect(warning).toHaveProperty('severity');
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

describe('org isolation holds on every new endpoint', () => {
  it("org B cannot fetch org A's script, and gets 404 rather than 403", async () => {
    const bytes = await fixture('pdf-irregular-leading.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'iso-1');
    expect(created.statusCode).toBe(202);
    const scriptId = created.json().scriptId;

    const mine = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(mine.statusCode).toBe(200);

    // 404, not 403: saying "forbidden" would confirm the id is real, which is
    // itself information about another production house's material.
    const theirs = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectB}`, headers: auth(ids.bob, ORG_B),
    });
    expect(theirs.statusCode).toBe(404);
  }, 60_000);

  it("org B sees none of org A's scripts, on its own project or A's", async () => {
    const own = await app.inject({
      method: 'GET', url: `/v1/projects/${ids.projectB}/scripts`, headers: auth(ids.bob, ORG_B),
    });
    expect(own.statusCode).toBe(200);
    expect(own.json().scripts).toEqual([]);

    // Naming org A's project id explicitly. The policy, not a hand-written
    // filter, is what returns nothing.
    const other = await app.inject({
      method: 'GET', url: `/v1/projects/${ids.projectA}/scripts`, headers: auth(ids.bob, ORG_B),
    });
    expect(other.statusCode).toBe(200);
    expect(other.json().scripts).toEqual([]);
  });

  it('there is NO endpoint that returns scenes across scripts', async () => {
    // The bug: a project holds every draft ever uploaded, so asking it for
    // "its scenes" returned the union — 84 from one script plus 1 from the
    // next. The fix is not a filter on that route; it is that the route does
    // not exist, so the question cannot be asked.
    const gone = await app.inject({
      method: 'GET', url: `/v1/projects/${ids.projectA}/scenes`, headers: auth(ids.alice, ORG_A),
    });
    expect(gone.statusCode).toBe(404);
  });

  it('scenes paginate by cursor without crossing the boundary', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${ids.projectA}/scripts`, headers: auth(ids.alice, ORG_A),
    });
    const pagedScriptId = listed.json().scripts[0].id as string;
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 40; page += 1) {
      const suffix: string = cursor === null ? '' : `&cursor=${cursor}`;
      const url = `/v1/scripts/${pagedScriptId}/scenes?limit=3&projectId=${ids.projectA}${suffix}`;
      const response = await app.inject({ method: 'GET', url, headers: auth(ids.alice, ORG_A) });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      seen.push(...body.scenes.map((s: { id: string }) => s.id));
      cursor = body.nextCursor;
      if (cursor === null) break;
    }
    expect(cursor, 'pagination never terminated').toBeNull();
    // No id twice — the failure mode that a truncated cursor produces.
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.length).toBeGreaterThan(3);
  }, 60_000);
});

describe('re-parse: one script, many parses', () => {
  /**
   * De-duplication is right and unchanged — the same file in the same project
   * must not become a second script row. But that made a parsed result
   * PERMANENT: a script parsed before a parser fix could never benefit from it,
   * because re-uploading returned the existing breakdown. A fix shipped, the
   * corpus went green, and the user kept seeing the old wrong answer.
   */
  it('replaces the breakdown without creating a second script row', async () => {
    const bytes = await fixture('pdf-realistic-density.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'reparse-1');
    // 202, not 200: a 200 means the sha256 dedupe returned an existing script,
    // which would make everything below assert against the wrong setup.
    expect(created.statusCode, 'fixture already uploaded to this project').toBe(202);
    const scriptId = created.json().scriptId as string;
    const firstCount = created.json().sceneCount as number;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const before = await owner`select id from scripts where sha256 = ${digest}`;
      expect(before).toHaveLength(1);

      const reparsed = await app.inject({
        method: 'PATCH',
        url: `/v1/scripts/${scriptId}/reparse?projectId=${ids.projectA}`,
        headers: auth(ids.alice, ORG_A),
        payload: {},
      });
      expect(reparsed.statusCode, reparsed.body).toBe(200);
      expect(reparsed.json().sceneCount).toBe(firstCount);
      expect(reparsed.json().scriptId).toBe(scriptId);

      // STILL ONE ROW. The dedupe rule is untouched.
      const after = await owner`select id from scripts where sha256 = ${digest}`;
      expect(after, 'a re-parse created a second script row').toHaveLength(1);

      // And exactly one breakdown, not two overlapping ones.
      const [scenes] = await owner<{ n: string }[]>`
        select count(*)::text as n from scenes where script_id = ${scriptId}::uuid`;
      expect(Number(scenes?.n)).toBe(firstCount);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('flags a script parsed by an older parser as STALE', async () => {
    // parser_version exists precisely so this is answerable. It sat at 0.1.0
    // through a fix that took a document from 1 scene to 112, so the field that
    // detects staleness reported "same version, nothing to do".
    const bytes = await fixture('pdf-fragmented.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'stale-1');
    const scriptId = created.json().scriptId as string;

    const fresh = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(fresh.json().stale, 'a just-parsed script is not stale').toBe(false);
    expect(fresh.json().parserVersion).toBe(fresh.json().currentParserVersion);

    // Age it, exactly as a real deploy would.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      await owner`update scripts set parser_version = '0.0.1-old' where id = ${scriptId}::uuid`;
    } finally {
      await owner.end({ timeout: 5 });
    }

    const aged = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(aged.json().stale, 'an older parser version was not flagged').toBe(true);
    expect(aged.json().parserVersion).toBe('0.0.1-old');
    expect(aged.json().currentParserVersion).not.toBe('0.0.1-old');

    // The draft listing carries it too, so the picker can mark them.
    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${ids.projectA}/scripts`, headers: auth(ids.alice, ORG_A),
    });
    const row = listed.json().scripts.find((s: { id: string }) => s.id === scriptId);
    expect(row.stale).toBe(true);

    // And a re-parse clears it.
    const reparsed = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: {},
    });
    expect(reparsed.statusCode).toBe(200);
    expect(reparsed.json().previousParserVersion).toBe('0.0.1-old');

    const cleared = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(cleared.json().stale).toBe(false);
  }, 60_000);

  it('carries user edits forward rather than discarding them', async () => {
    // Not needed yet — nothing has edits — but the path is written as a DIFF so
    // it does not have to be rewritten the day it matters. Approving a scene and
    // then re-parsing must not silently revert it to draft.
    const bytes = await fixture('pdf-continued.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'carry-1');
    const scriptId = created.json().scriptId as string;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [scene] = await owner<{ id: string; fingerprint: string }[]>`
        select id, fingerprint from scenes where script_id = ${scriptId}::uuid
        order by order_key limit 1`;
      await owner`
        update scenes set status = 'approved' where id = ${scene?.id ?? ''}::uuid`;

      const reparsed = await app.inject({
        method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${ids.projectA}`,
        headers: auth(ids.alice, ORG_A), payload: {},
      });
      expect(reparsed.statusCode).toBe(200);
      // The file did not change, so every scene matches on fingerprint.
      expect(reparsed.json().matched.byFingerprint).toBeGreaterThan(0);
      expect(reparsed.json().approvalsCarried).toBe(1);

      // `user_overrides` was the mutation-shaped edit mechanism and was dropped
      // in migration 0010. Edits are operations now and replay themselves onto
      // the new parse; what still has to survive here is the APPROVAL.
      const [after] = await owner<{ status: string }[]>`
        select status from scenes
        where script_id = ${scriptId}::uuid and fingerprint = ${scene?.fingerprint ?? ''}`;
      expect(after?.status, 'an approved scene reverted to draft on re-parse').toBe('approved');
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('leaves the existing breakdown intact when the re-parse FAILS', async () => {
    // The transaction property. A failed re-parse that had already deleted the
    // scenes would be strictly worse than not offering one.
    const good = await fixture('pdf-custom-irregular-leading.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, good);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'rollback-1');
    const scriptId = created.json().scriptId as string;
    const count = created.json().sceneCount as number;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      // Point the row at an object that will not parse.
      const scanned = await fixture('pdf-no-tounicode.pdf');
      const bad = await upload(ids.alice, ORG_A, ids.projectA, scanned);
      await owner`update scripts set storage_key = ${bad.storageKey} where id = ${scriptId}::uuid`;

      const failed = await app.inject({
        method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${ids.projectA}`,
        headers: auth(ids.alice, ORG_A), payload: {},
      });
      expect(failed.statusCode).toBe(422);
      expect(failed.json().error).toBe('SCANNED_PDF_NO_TEXT_LAYER');

      const [scenes] = await owner<{ n: string }[]>`
        select count(*)::text as n from scenes where script_id = ${scriptId}::uuid`;
      expect(Number(scenes?.n), 'a failed re-parse destroyed the breakdown').toBe(count);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('404s for another org — a re-parse is not a way to reach someone else\'s script', async () => {
    const bytes = await fixture('pdf-orphaned-wraps.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'iso-reparse');
    const scriptId = created.json().scriptId as string;

    const theirs = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${ids.projectB}`,
      headers: auth(ids.bob, ORG_B), payload: {},
    });
    expect(theirs.statusCode).toBe(404);
  }, 60_000);
});

/**
 * A DIRECTOR CAN CORRECT A COSTUME BOUNDARY, over the wire.
 *
 * The derivation is a guess — the deterministic rules cannot fire on a script
 * with no time-of-day, and the model's own detector found nothing on the real
 * one. A director who cannot correct that will not trust the total, and a total
 * nobody trusts is worse than no total. So this exercises the whole path the UI
 * drives: split, see the costume count change, join, see it come back.
 *
 * It goes through HTTP rather than calling deriveCostumes, because the unit
 * tests already prove the derivation and what was never proved is the WIRING —
 * the controls were built and never once exercised.
 */
describe('costume boundaries are correctable through the API', () => {
  let scriptId = '';
  let costumeId = '';
  let character = '';
  let splitAtSceneId = '';

  beforeAll(async () => {
    /*
     * A fixture NO OTHER TEST IN THIS FILE UPLOADS.
     *
     * De-duplication is per (project, sha256) and it is correct: re-uploading
     * the same bytes returns the existing script with 200 rather than making a
     * second one. That means sharing a fixture would mean sharing a script, and
     * the operations this test appends would land on somebody else's
     * assertions. A private fixture is cheaper than reasoning about order.
     */
    const bytes = await fixture('pdf-dialogue-mentions.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { sha256: digest, filename: 'boundaries.pdf' }, 'boundaries-1',
    );
    // 202: parsed and persisted. The route answers 202 with the script summary
    // rather than 201 with a nested object — read the shape it actually sends.
    expect(created.statusCode, created.body).toBe(202);
    scriptId = created.json().scriptId;
    expect(scriptId, created.body).toBeTruthy();
  }, 60_000);

  it('starts with derived costumes and no user boundaries', async () => {
    const budget = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(budget.statusCode, budget.body).toBe(200);
    const costumes = budget.json().costumes as {
      id: string; character: string; sceneCount: number; startedBy: string;
      scenes: { key: string }[]; joinableWith: string | null;
    }[];
    expect(costumes.length).toBeGreaterThan(0);

    // A costume spanning more than one scene is the only thing that can split.
    const splittable = costumes.find((c) => c.sceneCount > 1);
    expect(splittable, 'no multi-scene costume to split').toBeDefined();
    costumeId = splittable!.id;
    character = splittable!.character;
    // Not the first scene: a split there is where the costume already starts.
    splitAtSceneId = splittable!.scenes[1]!.key;
    expect(costumes.every((c) => c.startedBy !== 'costume.split.user.v1')).toBe(true);
  });

  it('splitting adds a costume, attributed to the person who did it', async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    const countBefore = (before.json().costumes as unknown[]).length;

    const split = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
      payload: { kind: 'costume_split', character, sceneId: splitAtSceneId },
    });
    expect(split.statusCode, split.body).toBe(201);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    const costumes = after.json().costumes as { startedBy: string; sceneRowIds: string[] }[];
    expect(costumes).toHaveLength(countBefore + 1);
    // The rule id says a PERSON did this, not a derivation. A director looking
    // at the span is entitled to know which it was.
    const made = costumes.find((c) => c.startedBy === 'costume.split.user.v1');
    expect(made, 'the split is not attributed to the user').toBeDefined();
    expect(made!.sceneRowIds[0]).toBe(splitAtSceneId);
  });

  it('the split is an operation in the same log as merge and add', async () => {
    const log = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/operations?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    const kinds = (log.json().operations as { body: { kind: string } }[]).map((o) => o.body.kind);
    expect(kinds).toContain('costume_split');
  });

  it('joining removes the boundary again — the last thing said is what counts', async () => {
    const join = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
      payload: { kind: 'costume_join', character, sceneId: splitAtSceneId },
    });
    expect(join.statusCode, join.body).toBe(201);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    const costumes = after.json().costumes as { startedBy: string }[];
    expect(costumes.every((c) => c.startedBy !== 'costume.split.user.v1')).toBe(true);
  });

  /*
   * Nothing above touched a scene row. The parse is the source of truth and an
   * edit is a layer over it, so a boundary correction must leave it alone —
   * asserted by the scene count being untouched across all of it.
   */
  it('never modifies the parse', async () => {
    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500&projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    const script = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect((scenes.json().scenes as unknown[]).length).toBe(script.json().sceneCount);
  });
});

/**
 * AN OMITTED SCENE IS NEVER MERGED.
 *
 * `47 OMITTED` keeps its number for the schedule. The merge route used to
 * accept one — replay spread the first constituent into the merged scene and
 * nothing anywhere asked about `omitted` — so the refusal is asserted over
 * HTTP, by its own error code, and the log is read back to show nothing was
 * written. A merge of two printed scenes still goes through afterwards, so the
 * refusal is about omission and not a merge path that is broken.
 */
describe('an omitted scene is never merged', () => {
  let scriptId = '';
  const byNumber = new Map<string, { id: string; omitted: boolean }>();

  beforeAll(async () => {
    // A fixture no other test in this file uploads: de-duplication would share the script, and its log.
    const bytes = await fixture('text-omitted.txt');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { sha256: digest, filename: 'omitted.txt' }, 'omitted-merge-1',
    );
    expect(created.statusCode, created.body).toBe(202);
    scriptId = created.json().scriptId;
    expect(scriptId, created.body).toBeTruthy();

    const scenes = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/scenes?limit=500&projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(scenes.statusCode, scenes.body).toBe(200);
    // By the production's own numbers, never by position.
    for (const s of scenes.json().scenes as { id: string; displayNumber: string | null; omitted: boolean }[]) {
      if (s.displayNumber !== null) byNumber.set(s.displayNumber, { id: s.id, omitted: s.omitted });
    }
  }, 60_000);

  const operations = async (): Promise<unknown[]> => {
    const log = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/operations?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(log.statusCode, log.body).toBe(200);
    return log.json().operations as unknown[];
  };
  const merge = (numbers: string[]) => app.inject({
    method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${ids.projectA}`,
    headers: auth(ids.alice, ORG_A),
    payload: { kind: 'merge', sceneIds: numbers.map((n) => byNumber.get(n)?.id ?? `missing-${n}`) },
  });

  it('the fixture prints 47 and 48 as omitted, between printed scenes', () => {
    expect(byNumber.get('46')?.omitted).toBe(false);
    expect(byNumber.get('47')?.omitted).toBe(true);
    expect(byNumber.get('48')?.omitted).toBe(true);
    expect(byNumber.get('49')?.omitted).toBe(false);
  });

  it('refuses a merge that names an omitted scene, with its own code, and writes nothing', async () => {
    const before = (await operations()).length;
    for (const pair of [['46', '47'], ['47', '48'], ['48', '49']]) {
      const refused = await merge(pair);
      expect(refused.statusCode, `${pair.join('+')}: ${refused.body}`).toBe(409);
      expect(refused.json().error, refused.body).toBe('scene_omitted');
    }
    expect(await operations()).toHaveLength(before);
  });

  it('still merges two printed scenes', async () => {
    const merged = await merge(['45', '46']);
    expect(merged.statusCode, merged.body).toBe(201);
  });
});

/**
 * THE SPEND CEILING, OVER HTTP, PROVING THE WHOLE CHAIN.
 *
 * `assertUnderCeiling` shipped with one caller — the eval CLI — so the server
 * spent unguarded: `analyse.ts` read the per-script ceiling AFTER the run and
 * only set `job.error`, which is a receipt, not a guard.
 *
 * This is the cheapest half of the fix to prove and the most valuable: a script
 * already over its allowance is refused BEFORE any call, so the guard runs for
 * free and no provider is involved in the test at all.
 */
describe('a script that has spent its allowance is refused before it spends more', () => {
  it('answers 409 with the spend so far, and calls no provider', async () => {
    // A fixture no other test uploads: the sha256 dedupe returns 200 for a
    // file this project already has, and the setup would then be asserting
    // against somebody else's script.
    const bytes = await fixture('pdf-long-locations.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'ceiling-1');
    expect(created.statusCode, 'fixture already uploaded to this project').toBe(202);
    const scriptId = created.json().scriptId as string;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [scene] = await owner<{ id: string }[]>`
        select id from scenes where script_id = ${scriptId}::uuid order by order_key limit 1`;
      expect(scene, 'the fixture produced no scenes').toBeDefined();

      /*
       * ONE ROW, PRICED ABSURDLY HIGH. Not a low ceiling but a high spend —
       * same test, and it exercises the constant that actually ships rather
       * than a value only this test ever sees.
       */
      await owner`
        insert into scene_analyses (
          org_id, script_id, breakdown_key, provider, model,
          prompt_version, input_hash, cost_usd, is_current
        ) values (
          ${ORG_A}::uuid, ${scriptId}::uuid,
          -- The DERIVED key. A row uuid here is rejected by
          -- scene_analyses_key_shape: it is the form that did not survive a
          -- re-parse, and it took ~500 analyses with it once.
          ${`p:${'0123abcd'.repeat(4)}`}, 'openai', 'gpt-5-nano', 'v6', 'deadbeef', 99.0, false
        )`;

      const response = await app.inject({
        method: 'POST',
        url: `/v1/scripts/${scriptId}/analyse?scope=all&projectId=${ids.projectA}`,
        headers: auth(ids.alice, ORG_A),
        payload: {},
      });
      expect(response.statusCode, response.body).toBe(409);
      const body = response.json() as { error: string; spentUsd: number; ceilingUsd: number };
      expect(body.error).toMatch(/ceiling/i);
      // The FIGURE, not just the refusal. "It stopped" without "it had spent
      // $x" sends somebody to the logs for a number the response already had.
      expect(body.spentUsd).toBeCloseTo(99.0, 4);
      expect(body.ceilingUsd).toBeGreaterThan(0);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);
});

/**
 * GET /v1/scripts/:id/analyse — ORG-SCOPED (Phase 21). Before this phase,
 * this route never had a test of any kind — confirmed by grep before
 * writing this one. It answered from a process-wide in-memory job map
 * keyed on the bare script id, with no org check whatsoever: org B could
 * poll org A's running analysis job, see its cost/provider/model/progress,
 * with no query ever touching `tx` and therefore no RLS ever in play. This
 * is the fix: the route now resolves the script through `tx` first,
 * identically to its sibling `POST .../analyse`, so a foreign-org script
 * id 404s before `jobFor` is ever called.
 */
describe('GET /v1/scripts/:id/analyse is org-scoped, not merely present (Phase 21)', () => {
  it('polls a real, running job for its own org, and refuses the same job to a different org', async () => {
    // A fixture no other test in this file uploads for Alice/project A — see
    // the ceiling test's own comment above for why that matters: the sha256
    // dedupe returns 200 "ready" for a file this project already has, not
    // 202 "processing", which this test needs to start a real job.
    const bytes = await fixture('pdf-a4-long-scenes.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'analyse-poll-1');
    expect(created.statusCode, created.body).toBe(202);
    const scriptId = created.json().scriptId as string;

    const started = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/analyse?scope=all&projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: {},
    });
    expect(started.statusCode, started.body).toBe(202);

    const mine = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/analyse?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(mine.statusCode, mine.body).toBe(200);
    expect(mine.json().job.scriptId).toBe(scriptId);

    // THE ACTUAL GAP, CLOSED: before this phase, this returned org A's job
    // (cost, provider, model, progress) to org B — 404, not 403, same
    // reasoning as every other cross-org check in this file: forbidden
    // would confirm the id is real.
    const theirs = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/analyse?projectId=${ids.projectB}`, headers: auth(ids.bob, ORG_B),
    });
    expect(theirs.statusCode).toBe(404);

    // Still polls correctly for its own org afterward — the fix narrows
    // the boundary, it does not break the legitimate poll.
    const mineAgain = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/analyse?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(mineAgain.statusCode, mineAgain.body).toBe(200);
  }, 60_000);

  it('404s a well-formed but nonexistent script id, identically for a missing script and a missing job', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/scripts/00000000-0000-0000-0000-000000000000/analyse?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(response.statusCode).toBe(404);
  });
});

/**
 * PROJECT ISOLATION ACROSS scripts.ts (Phase 22) — every route resolving a
 * script by id alone, or (for `GET`/`POST /v1/images/:id`/`.../images`) a
 * standalone `costume_images` row, trusted RLS's ORG boundary only before
 * this phase — the full audit (see this phase's checkpoint) found 32
 * confirmed defects, 9 of them writes. The "org isolation holds on every
 * new endpoint" describe block above already proves the ORG boundary; a
 * SECOND project in the SAME org as Alice's is the only way to exercise
 * the narrower PROJECT boundary those tests cannot reach. Representative
 * routes are tested per severity class and per shared root-cause helper
 * (`resolveScriptInProject`, `resolveImageInProject`) rather than all 32
 * individually — the helper is what closes the gap, and every route
 * sharing it is closed the same way, the same way Phase 20's merchandise
 * fix was verified without testing all 13 of its routes by hand.
 */
describe('project isolation across scripts.ts (Phase 22)', () => {
  let otherProjectId = '';
  let otherScriptId = '';

  beforeAll(async () => {
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [otherProject] = await owner<{ id: string }[]>`
        insert into projects (org_id, title) values (${ORG_A}, 'A different movie (Phase 22)') returning id`;
      otherProjectId = otherProject?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }
    // A fixture no other test in this file uploads for Alice at all — the
    // sha256 dedupe would otherwise return an existing script (200, not
    // 202) and every assertion below would be against the wrong setup.
    const bytes = await fixture('pdf-edge-slot-collision.pdf');
    const { digest } = await upload(ids.alice, ORG_A, otherProjectId, bytes);
    const created = await createScript(
      ids.alice, ORG_A, otherProjectId, { sha256: digest }, 'phase22-project-iso');
    expect(created.statusCode, created.body).toBe(202);
    otherScriptId = created.json().scriptId as string;
  });

  it('GET /v1/scripts/:id 400s when projectId is missing', async () => {
    const response = await app.inject({
      method: 'GET', url: `/v1/scripts/${otherScriptId}`, headers: auth(ids.alice, ORG_A),
    });
    expect(response.statusCode).toBe(400);
  });

  it("refuses GET /v1/scripts/:id against another project in the SAME org, identically to a nonexistent script", async () => {
    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/scripts/${otherScriptId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'GET',
      url: `/v1/scripts/00000000-0000-0000-0000-000000000000?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // Still resolves correctly against the script's own project.
    const rightProject = await app.inject({
      method: 'GET', url: `/v1/scripts/${otherScriptId}?projectId=${otherProjectId}`, headers: auth(ids.alice, ORG_A),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(200);
  });

  it("refuses POST /v1/scripts/:id/operations (the most severe write — permanent breakdown-log corruption) against another project, identically to a nonexistent script, and the log is left untouched", async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${otherScriptId}/operations?projectId=${otherProjectId}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(before.statusCode, before.body).toBe(200);
    const beforeCount = (before.json().operations as unknown[]).length;

    const wrongProject = await app.inject({
      method: 'POST', url: `/v1/scripts/${otherScriptId}/operations?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { kind: 'approve', sceneIds: ['does-not-matter'] },
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'POST',
      url: `/v1/scripts/00000000-0000-0000-0000-000000000000/operations?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { kind: 'approve', sceneIds: ['does-not-matter'] },
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // The log was never touched by the refused write.
    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${otherScriptId}/operations?projectId=${otherProjectId}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect((after.json().operations as unknown[]).length).toBe(beforeCount);
  });

  it("refuses PUT /v1/scripts/:id/palette (a structural overwrite) against another project, identically to a nonexistent script", async () => {
    const wrongProject = await app.inject({
      method: 'PUT', url: `/v1/scripts/${otherScriptId}/palette?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { name: 'Stolen', colours: ['red'] },
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'PUT',
      url: `/v1/scripts/00000000-0000-0000-0000-000000000000/palette?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { name: 'Stolen', colours: ['red'] },
    });
    expect(wrongProject.json()).toEqual(unknown.json());
  });

  it("refuses DELETE /v1/scripts/:id/states against another project, identically to a nonexistent script", async () => {
    const wrongProject = await app.inject({
      method: 'DELETE',
      url: `/v1/scripts/${otherScriptId}/states?projectId=${ids.projectA}`
        + '&costumeKey=c:X:p:deadbeef&item=coat&stateName=worn',
      headers: auth(ids.alice, ORG_A),
    });
    expect(wrongProject.statusCode).toBe(404);
  });

  it("GET /v1/images/:id 400s when projectId is missing, and refuses a real image in another project identically to a nonexistent one", async () => {
    const missing = await app.inject({
      method: 'GET', url: '/v1/images/00000000-0000-0000-0000-000000000000', headers: auth(ids.alice, ORG_A),
    });
    expect(missing.statusCode).toBe(400);

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    let imageId = '';
    try {
      const [image] = await owner<{ id: string }[]>`
        insert into costume_images (
          org_id, project_id, script_id, costume_key, scope, garment_count, garments, render_path, swatch_hex,
          prompt, prompt_source, storage_key, width, height, provider, model, created_by
        ) values (
          ${ORG_A}::uuid, ${otherProjectId}::uuid, ${otherScriptId}::uuid, 'c:X:p:deadbeef', 'costume', 1,
          ${owner.json(['a garment'])},
          'word', null, '1. a garment', 'generated', ${`orgs/${ORG_A}/projects/${otherProjectId}/phase22.png`},
          1024, 1024, 'fake', 'fake-model', ${ids.alice}::uuid
        ) returning id`;
      imageId = image?.id ?? '';
    } finally {
      await owner.end({ timeout: 5 });
    }

    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/images/${imageId}?projectId=${ids.projectA}`, headers: auth(ids.alice, ORG_A),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'GET',
      url: `/v1/images/00000000-0000-0000-0000-000000000000?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A),
    });
    expect(wrongProject.json()).toEqual(unknown.json());
  });

  it("refuses POST /v1/scripts/:id/images (spends money) against another project, identically to a nonexistent script, before anything is spent", async () => {
    const wrongProject = await app.inject({
      method: 'POST', url: `/v1/scripts/${otherScriptId}/images?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { costumeKey: 'c:X:p:deadbeef', item: 'coat' },
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'POST',
      url: `/v1/scripts/00000000-0000-0000-0000-000000000000/images?projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), payload: { costumeKey: 'c:X:p:deadbeef', item: 'coat' },
    });
    expect(wrongProject.json()).toEqual(unknown.json());
  });
});

/**
 * MOODS AND BRIEFS ON A FREE PLAN (LLM_PROVIDER=compat, both prices 0, as live).
 *
 * One request a scene, 100 requests a day per model. So the estimate says how
 * many requests a run makes and that it costs nothing; a run may be limited to
 * the next N scenes; and a run that meets the day's allowance stops there,
 * keeps every scene's earlier mood and brief, and counts what it left.
 */
describe('moods and briefs on a free plan', () => {
  const VALID = {
    present_characters: [], background_count: 0, setting_type: 'Indoor Briefing Room', weather: '', continuity_notes: [],
    costume_brief: 'VESNA in a pressed field uniform, sleeves rolled.', mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.7, garments: [],
  };

  it('says the requests and "nothing" before the run, takes the next N, and stops at the day keeping what was there', async () => {
    const bytes = await fixture('pdf-left-margin-numbered.pdf');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'free-plan-1');
    expect(created.statusCode, created.body).toBe(202);
    const scriptId = created.json().scriptId as string;
    const url = (path: string) => `/v1/scripts/${scriptId}/${path}${path.includes('?') ? '&' : '?'}projectId=${ids.projectA}`;

    // A first, earlier generation of every scene (the fake), to be kept.
    const first = await app.inject({ method: 'POST', url: url('analyse?scope=all'), headers: auth(ids.alice, ORG_A), payload: {} });
    expect(first.statusCode, first.body).toBe(202);
    const total = first.json().job.scenesTotal as number;
    expect(total).toBeGreaterThanOrEqual(3);

    const compat = await startFakeCompat();
    const undo = useCompat(compat);
    try {
      const est = (await app.inject({ method: 'GET', url: url('analyse/estimate?scope=all'), headers: auth(ids.alice, ORG_A) })).json();
      expect(est).toMatchObject({ provider: 'compat', model: 'openai/gpt-oss-120b', scenes: total, requests: total, tooLong: 0, costUsd: 0, limit: null, allowance: null });
      const two = (await app.inject({ method: 'GET', url: url('analyse/estimate?scope=all&limit=2'), headers: auth(ids.alice, ORG_A) })).json();
      expect(two).toMatchObject({ scenes: 2, requests: 2, limit: 2, totalScenes: total });
      const bad = await app.inject({ method: 'GET', url: url('analyse/estimate?scope=all&limit=0'), headers: auth(ids.alice, ORG_A) });
      expect(bad.statusCode).toBe(400);

      // The next one only.
      compat.replies.push(answer(VALID));
      const one = await app.inject({ method: 'POST', url: url('analyse?scope=all&limit=1'), headers: auth(ids.alice, ORG_A), payload: {} });
      expect(one.statusCode, one.body).toBe(202);
      expect(one.json().job).toMatchObject({ scenesTotal: 1, limited: 0, limitMessage: null, status: 'done' });
      expect(compat.seen).toHaveLength(1);

      // The whole script: the second request meets the day's allowance.
      compat.seen = [];
      compat.replies.push(answer(VALID), PER_DAY(), answer(VALID), answer(VALID));
      const run = await app.inject({ method: 'POST', url: url('analyse?scope=all'), headers: auth(ids.alice, ORG_A), payload: {} });
      expect(run.statusCode, run.body).toBe(202);
      expect(run.json().job).toMatchObject({
        status: 'done', scenesTotal: total, limited: total - 1, tooLong: 0, providerFailures: 0, limitMessage: SAID.perDay, costUsd: 0,
      });
      expect(compat.seen).toHaveLength(2);
      // The service's remaining figures are not invented: this stand-in sent none.
      expect((await app.inject({ method: 'GET', url: url('analyse/estimate?scope=all'), headers: auth(ids.alice, ORG_A) })).json().allowance).toBeNull();
    } finally {
      undo();
      await compat.close();
    }

    // Every scene still has exactly one current mood and brief: one new, the rest the earlier ones, none blanked.
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const rows = await owner<{ provider: string; status: string; n: number }[]>`
        select provider, status, count(*)::int as n from scene_analyses
        where script_id = ${scriptId}::uuid and is_current group by provider, status order by provider`;
      expect(rows).toEqual([
        { provider: 'compat', status: 'ok', n: 1 },
        { provider: 'fake', status: 'ok', n: total - 1 },
      ]);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});

/**
 * THE BREAKDOWN ON OPENAI, EVERYTHING ELSE ON A COMPATIBLE SERVICE AT PRICE 0 (BREAKDOWN_PROVIDER=openai).
 *
 * The compatible service's zero prices must not reach an OpenAI run: what it cost is what is quoted, what is
 * recorded, and what the two stops read. A run a stop ends was still billed, so it is on the receipt too.
 */
describe('the breakdown on OpenAI', () => {
  const BRIEF = {
    present_characters: [], background_count: 0, setting_type: 'Indoor Briefing Room', weather: '', continuity_notes: [],
    costume_brief: 'VESNA in a pressed field uniform, sleeves rolled.', mood_tag: 'tense', mood_label: 'Tense', mood_confidence: 0.7, garments: [],
  };

  it('quotes, asks, records and stops at OpenAI’s price, and never asks the other service', async () => {
    const bytes = await fixture('fdx-shooting-script.fdx');
    const { digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(ids.alice, ORG_A, ids.projectA, { sha256: digest }, 'breakdown-openai-1');
    expect(created.statusCode, created.body).toBeLessThan(300);
    const scriptId = created.json().scriptId as string;
    const call = (method: 'GET' | 'POST', path: string) => app.inject({
      method, url: `/v1/scripts/${scriptId}/${path}${path.includes('?') ? '&' : '?'}projectId=${ids.projectA}`,
      headers: auth(ids.alice, ORG_A), ...(method === 'POST' ? { payload: {} } : {}),
    });
    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    const receipts = async (kind: string): Promise<number[]> => (await owner<{ usd: string }[]>`
      select cost_usd::text as usd from usage_events where org_id = ${ORG_A}::uuid and kind = ${kind} order by ts, id`).map((r) => Number(r.usd));

    const compat = await startFakeCompat();
    const undo = useCompat(compat);
    vi.stubEnv('BREAKDOWN_PROVIDER', 'openai');
    vi.stubEnv('BREAKDOWN_OPENAI_API_KEY', 'test-not-a-key');
    vi.stubEnv('OPENAI_MODEL', '');
    const real = globalThis.fetch;
    let reply: { content: unknown; tokens: number } = { content: BRIEF, tokens: 1_000 };
    let asked = 0;
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      if (new URL(args[0] instanceof Request ? args[0].url : String(args[0])).host !== 'api.openai.com') return real(...args);
      asked += 1;
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(reply.content) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: reply.tokens, completion_tokens: 0 },
      }));
    });
    try {
      const est = (await call('GET', 'analyse/estimate?scope=all')).json();
      expect(est).toMatchObject({ provider: 'openai', model: 'gpt-6-luna', tooLong: 0 });
      expect(est.costUsd).toBeGreaterThan(0);
      const quote = (await call('GET', 'looks')).json();
      expect(quote).toMatchObject({ provider: 'openai', model: 'gpt-6-luna', draws: 5 });
      expect(quote.costUsd).toBeGreaterThan(0);

      // 1,000 tokens in at $0.10 a million is $0.0001.
      const one = await call('POST', 'analyse?scope=all&limit=1');
      expect(one.json().job, one.body).toMatchObject({ provider: 'openai', model: 'gpt-6-luna', status: 'done' });
      expect(one.json().job.costUsd).toBeCloseTo(0.0001 * asked, 8);
      expect((await receipts('analysis')).at(-1)).toBeCloseTo(0.0001 * asked, 8);

      // Each answer now bills $0.02 against the script's $0.10.
      reply = { content: BRIEF, tokens: 200_000 };
      const before = await receipts('analysis');
      const stopped = await call('POST', 'analyse?scope=all');
      expect(stopped.statusCode, stopped.body).toBe(409);
      const after = await receipts('analysis');
      expect(after).toHaveLength(before.length + 1);
      expect(after.at(-1)).toBeGreaterThan(0.08);

      // Looks: a run may spend $0.00195 an outfit, and each answer here bills $0.02.
      asked = 0;
      const looksBefore = await receipts('look');
      const look = await call('POST', 'looks');
      expect(look.statusCode, look.body).toBe(409);
      expect(look.json()).toMatchObject({ error: 'look run stopped at its cost ceiling' });
      expect(asked * 0.02).toBeCloseTo(look.json().spentUsd as number, 6);
      const looksAfter = await receipts('look');
      expect(looksAfter).toHaveLength(looksBefore.length + 1);
      expect(looksAfter.at(-1)).toBeCloseTo(look.json().spentUsd as number, 6);

      expect(compat.seen).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      undo();
      await compat.close();
      await owner.end({ timeout: 5 });
    }
  });
});
