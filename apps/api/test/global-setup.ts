/**
 * Same discipline as packages/db: a missing dependency FAILS, it never skips.
 *
 * The reason is stronger here, not weaker. These tests are the only thing that
 * proves the API drives the isolation policies correctly — that the org context
 * is set on every request and gone afterwards.
 *
 * OBJECT STORAGE IS CHECKED TOO, and it was not. Its absence surfaced as an
 * AggregateError inside a beforeAll, which vitest reports as the FILE failing
 * and its tests SKIPPED:
 *
 *     Tests  19 passed | 24 skipped (43)
 *
 * — the exact shape this project refuses everywhere else, in the one suite that
 * had a preflight for the database and none for the thing beside it. A guard
 * that covers one dependency and not its neighbour is a guard with a hole in
 * the shape of whatever was added last.
 */
import { assertDatabaseReachable, ensureDatabase } from '@costume/db';

import { ensureBucket } from '../src/storage.js';
import { OWNER_URL, SERVER_URL } from './db-url.js';
import { S3_ENDPOINT, TEST_STORAGE } from './s3-url.js';

export async function setup(): Promise<void> {
  // Reachability is checked against the SERVER's default database, because the
  // suite's own database may not exist yet — and "cannot connect at all" and
  // "that database is missing" need different messages.
  await assertDatabaseReachable(SERVER_URL);
  await ensureDatabase(OWNER_URL);
  await assertDatabaseReachable(OWNER_URL);

  // THE SAME CONFIG THE TESTS USE. Creating one bucket here and writing to
  // another in the suite is a green setup over a failing run — and it is what
  // two copies of these five lines would eventually produce.
  const endpoint = S3_ENDPOINT;
  try {
    await ensureBucket(TEST_STORAGE);
  } catch (cause) {
    throw new Error(
      '\n  ┌───────────────────────────────────────────────────────────────────┐\n' +
      '  │  OBJECT STORAGE IS NOT REACHABLE — these tests upload a real file │\n' +
      '  │  through a presigned URL and will NOT be skipped.                 │\n' +
      '  └───────────────────────────────────────────────────────────────────┘\n\n' +
      `  tried:   ${endpoint}\n` +
      `  because: ${cause instanceof Error ? cause.message : String(cause)}\n\n` +
      '  To start it:\n\n' +
      '      docker compose up -d          # from the repository root\n\n' +
      '  If 9000 is taken, or the container is already published elsewhere, point\n' +
      '  the suite at it — `docker ps` shows where it actually is:\n\n' +
      '      MINIO_PORT=9100 pnpm --filter @costume/api test\n',
    );
  }
}
