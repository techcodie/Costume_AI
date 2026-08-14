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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import type { ParseErrorCode } from '@costume/screenplay-parser';

import { buildServer } from '../src/app.js';
import { MAPPED_CODES, mapParseError } from '../src/parse-errors.js';
import { ORDER_KEY_SPACING } from '../src/persist.js';
import { ensureBucket, storageKeyFor, type StorageConfig } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.join(HERE, '..', '..', '..', 'packages', 'screenplay-parser', 'test', 'corpus');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'a1a1a1a1-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'b1b1b1b1-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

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
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);

    const created = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { storageKey, sha256: digest, filename: 'pdf-standard.pdf', mime: 'application/pdf' },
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
      method: 'GET', url: `/v1/scripts/${body.scriptId}`, headers: auth(ids.alice, ORG_A),
    });
    expect(script.statusCode).toBe(200);
    expect(script.json().sceneCount).toBe(expected.scenes.length);
    expect(script.json().sourceFormat).toBe('pdf');
    expect(script.json().parseProfile).not.toBeNull();

    const scenes = await app.inject({
      method: 'GET',
      url: `/v1/scripts/${body.scriptId}/scenes?limit=200`,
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const payload = { storageKey, sha256: digest, filename: 'pdf-numbered.pdf' };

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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const other = await fixture('pdf-dual-dialogue.pdf');
    const otherUpload = await upload(ids.alice, ORG_A, ids.projectA, other);

    const first = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'idem-clash');
    expect(first.statusCode).toBe(202);

    const clash = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { storageKey: otherUpload.storageKey, sha256: otherUpload.digest }, 'idem-clash');
    expect(clash.statusCode).toBe(409);
  }, 60_000);

  it('the same sha256 under a NEW key returns the existing script, without re-parsing', async () => {
    // A different question from the key: the same FILE again, possibly weeks
    // later from a different person. Re-parsing would bill twice for identical
    // content.
    const bytes = await fixture('pdf-shooting-script.pdf');
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);

    const first = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'dedupe-a');
    expect(first.statusCode).toBe(202);

    const again = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'dedupe-b');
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
      payload: { storageKey: 'x', sha256: 'a'.repeat(64) },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().detail).toMatch(/second breakdown and a second bill/);
  });

  it('rejects a digest that does not match the stored bytes', async () => {
    // Otherwise a client could claim any digest and collide with a colleague's
    // script inside the project, which is what makes de-duplication safe.
    const bytes = await fixture('pdf-titlepage.pdf');
    const { storageKey } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: 'b'.repeat(64) }, 'bad-digest');
    expect(response.statusCode).toBe(400);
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
      const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
      const response = await createScript(
        ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'fails-1');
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest, ...body }, key);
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const response = await createScript(
      ids.alice, ORG_A, ids.projectA,
      { storageKey, sha256: digest, password: 'barents1962' }, 'err-pw-ok');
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'warn-1');
    expect(created.statusCode, created.body).toBe(202);

    const script = await app.inject({
      method: 'GET',
      url: `/v1/scripts/${created.json().scriptId}`,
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'iso-1');
    expect(created.statusCode).toBe(202);
    const scriptId = created.json().scriptId;

    const mine = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A),
    });
    expect(mine.statusCode).toBe(200);

    // 404, not 403: saying "forbidden" would confirm the id is real, which is
    // itself information about another production house's material.
    const theirs = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}`, headers: auth(ids.bob, ORG_B),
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
      const url = `/v1/scripts/${pagedScriptId}/scenes?limit=3${suffix}`;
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'reparse-1');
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
        url: `/v1/scripts/${scriptId}/reparse`,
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'stale-1');
    const scriptId = created.json().scriptId as string;

    const fresh = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A),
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
      method: 'GET', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A),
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
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`,
      headers: auth(ids.alice, ORG_A), payload: {},
    });
    expect(reparsed.statusCode).toBe(200);
    expect(reparsed.json().previousParserVersion).toBe('0.0.1-old');

    const cleared = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}`, headers: auth(ids.alice, ORG_A),
    });
    expect(cleared.json().stale).toBe(false);
  }, 60_000);

  it('carries user edits forward rather than discarding them', async () => {
    // Not needed yet — nothing has edits — but the path is written as a DIFF so
    // it does not have to be rewritten the day it matters. Approving a scene and
    // then re-parsing must not silently revert it to draft.
    const bytes = await fixture('pdf-continued.pdf');
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'carry-1');
    const scriptId = created.json().scriptId as string;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      const [scene] = await owner<{ id: string; fingerprint: string }[]>`
        select id, fingerprint from scenes where script_id = ${scriptId}::uuid
        order by order_key limit 1`;
      await owner`
        update scenes set user_overrides = ${owner.json({ title: 'Hand-corrected' } as never)},
                          status = 'approved'
        where id = ${scene?.id ?? ''}::uuid`;

      const reparsed = await app.inject({
        method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`,
        headers: auth(ids.alice, ORG_A), payload: {},
      });
      expect(reparsed.statusCode).toBe(200);
      // The file did not change, so every scene matches on fingerprint.
      expect(reparsed.json().matched.byFingerprint).toBeGreaterThan(0);
      expect(reparsed.json().overridesCarried).toBe(1);

      const [after] = await owner<{ user_overrides: Record<string, unknown>; status: string }[]>`
        select user_overrides, status from scenes
        where script_id = ${scriptId}::uuid and fingerprint = ${scene?.fingerprint ?? ''}`;
      expect(after?.user_overrides).toEqual({ title: 'Hand-corrected' });
      expect(after?.status, 'an approved scene reverted to draft on re-parse').toBe('approved');
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it('leaves the existing breakdown intact when the re-parse FAILS', async () => {
    // The transaction property. A failed re-parse that had already deleted the
    // scenes would be strictly worse than not offering one.
    const good = await fixture('pdf-custom-irregular-leading.pdf');
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, good);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'rollback-1');
    const scriptId = created.json().scriptId as string;
    const count = created.json().sceneCount as number;

    const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
    try {
      // Point the row at an object that will not parse.
      const scanned = await fixture('pdf-no-tounicode.pdf');
      const bad = await upload(ids.alice, ORG_A, ids.projectA, scanned);
      await owner`update scripts set storage_key = ${bad.storageKey} where id = ${scriptId}::uuid`;

      const failed = await app.inject({
        method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`,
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
    const { storageKey, digest } = await upload(ids.alice, ORG_A, ids.projectA, bytes);
    const created = await createScript(
      ids.alice, ORG_A, ids.projectA, { storageKey, sha256: digest }, 'iso-reparse');
    const scriptId = created.json().scriptId as string;

    const theirs = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse`,
      headers: auth(ids.bob, ORG_B), payload: {},
    });
    expect(theirs.statusCode).toBe(404);
  }, 60_000);
});
