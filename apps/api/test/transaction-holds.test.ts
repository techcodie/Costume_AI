/**
 * A NETWORK CALL MUST NOT HOLD A POOLED CONNECTION.
 *
 * ── WHAT THIS PINS ──
 *
 * `storage.get` is an S3 request and it used to run between BEGIN and COMMIT on
 * both parse routes, so a Postgres connection sat idle for the whole round
 * trip. The parse is CPU we have to spend; that is somebody else's latency,
 * with their retries and their tail behaviour, and it is the part that stops
 * degrading smoothly under load.
 *
 * ── HOW IT IS MEASURED ──
 *
 * A pool of ONE, an upload in flight, and a second trivial request. That second
 * request's entire duration is the time it spent waiting for the only
 * connection — so its wait IS the hold time, measured the way a second user
 * experiences it rather than by instrumenting the transaction.
 *
 * Storage is stubbed with an injected delay because local MinIO answers in
 * 2-5ms, which is inside the noise: before and after the fix both measured a
 * median of 18ms against it, and that comparison proves nothing. Real S3 is
 * tens to hundreds of milliseconds. The delay is the only difference between a
 * run that shows the property and one that cannot.
 *
 * Measured against the unfixed route, same probe, 200ms injected: the wait was
 * a median of 248ms. Fixed: 3ms.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, type Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '99999999-9999-4999-8999-999999999999';

/** Big enough to dominate everything else in the transaction, and obvious. */
const STORAGE_DELAY_MS = 400;

let app: FastifyInstance;
let base = '';
let userId = '';
let projectId = '';
let token = '';
let getCalls = 0;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);

  const owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Holds')`;
    const [user] = await owner<{ id: string }[]>`
      insert into users (email) values ('holds@test') returning id`;
    userId = user?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG}, ${userId}::uuid, 'designer')`;
    const [project] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Holds') returning id`;
    projectId = project?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }

  const real = createS3Storage({
    endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
    region: 'us-east-1',
    bucket: 'costume-test',
    accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
    secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
  });
  // The upload PUT still goes to real MinIO — only the READ is slowed, because
  // only the read was ever inside the transaction.
  const slow: Storage = {
    presignUpload: real.presignUpload.bind(real),
    presignDownload: real.presignDownload.bind(real),
    head: real.head.bind(real),
    put: real.put.bind(real),
    get: async (key: string) => {
      getCalls += 1;
      await new Promise((resolve) => { setTimeout(resolve, STORAGE_DELAY_MS); });
      return real.get(key);
    },
  };

  /*
   * poolSize 1 IS THE INSTRUMENT. With one connection, a second request cannot
   * start until the first transaction releases it, so its wait is exactly the
   * hold time. Any larger pool measures nothing here.
   */
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: slow,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not listen');
  base = `http://127.0.0.1:${address.port}`;
  token = app.jwt.sign({ sub: userId });
}, 120_000);

afterAll(async () => { await app?.close(); });

const headers = () => ({
  'content-type': 'application/json',
  authorization: `Bearer ${token}`,
  'x-org-id': ORG,
});

it('an upload does not hold a connection across the storage read', async () => {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');

  const presigned = await fetch(`${base}/v1/projects/${projectId}/uploads`, {
    method: 'POST', headers: headers(), body: JSON.stringify({ sha256: digest }),
  }).then((r) => r.json()) as { url: string; storageKey: string };
  const put = await fetch(presigned.url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const before = getCalls;
  const upload = fetch(`${base}/v1/projects/${projectId}/scripts`, {
    method: 'POST',
    headers: { ...headers(), 'idempotency-key': 'holds-1' },
    body: JSON.stringify({
      storageKey: presigned.storageKey, sha256: digest, filename: 'holds.pdf',
    }),
  });

  // Let the upload get as far as the storage read before queueing behind it.
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const started = process.hrtime.bigint();
  const queued = await fetch(`${base}/v1/projects`, { headers: headers() });
  const waitedMs = Number(process.hrtime.bigint() - started) / 1e6;

  const created = await upload;
  const createdBody = await created.text();
  expect(created.status, createdBody).toBe(202);
  expect(queued.status).toBe(200);
  // The read HAPPENED — otherwise this test would pass by not exercising it.
  expect(getCalls, 'storage.get was never called').toBe(before + 1);

  process.stdout.write(
    `\n  a concurrent request waited ${waitedMs.toFixed(0)}ms `
    + `while storage took ${STORAGE_DELAY_MS}ms\n`,
  );

  /*
   * Well under the storage delay. Not "0", because the transaction still holds
   * the connection for the parse and the inserts, which is work we own — the
   * assertion is that SOMEBODY ELSE'S latency is no longer in there.
   */
  expect(waitedMs).toBeLessThan(STORAGE_DELAY_MS / 2);
});

/**
 * THE REGRESSION THIS FIX INTRODUCED ONCE, KEPT PINNED.
 *
 * The first version answered 409 from the preload when the object could not be
 * read. That reordered validation: a request missing its Idempotency-Key, which
 * the route answers 400, started getting 409 from a fetch that should never
 * have been attempted at all. Moving work earlier moves its ERRORS earlier too,
 * and that is easy to miss because the work itself is unchanged.
 */
it('a missing Idempotency-Key is still 400, even when the object is unreadable', async () => {
  const response = await fetch(`${base}/v1/projects/${projectId}/scripts`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      storageKey: 'orgs/nobody/projects/nobody/does-not-exist',
      sha256: 'a'.repeat(64),
    }),
  });
  // Read ONCE. `await response.text()` inside an expect message consumes the
  // body and the following .json() then throws "Body has already been read",
  // which reports as a failure of the assertion rather than of the test.
  const body = await response.json() as { error: string };
  expect(response.status, JSON.stringify(body)).toBe(400);
  expect(body.error).toMatch(/Idempotency-Key/i);
});

it('an unreadable object is still 409 once the request is otherwise valid', async () => {
  const response = await fetch(`${base}/v1/projects/${projectId}/scripts`, {
    method: 'POST',
    headers: { ...headers(), 'idempotency-key': 'holds-missing-object' },
    body: JSON.stringify({
      storageKey: 'orgs/nobody/projects/nobody/does-not-exist',
      sha256: 'a'.repeat(64),
    }),
  });
  const body = await response.json() as { error: string };
  expect(response.status, JSON.stringify(body)).toBe(409);
  expect(body.error).toMatch(/not readable/i);
});
