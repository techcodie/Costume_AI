/**
 * This suite's OWN bucket, never the developer's.
 *
 * ── WHY THIS EXISTS, GIVEN NOTHING WAS BROKEN ──
 *
 * Fourteen files each rebuilt this object from raw environment variables, and
 * every one of them typed `costume-test` by hand. The dev stack's bucket is
 * `costume-dev` and `pnpm dev` exports `S3_BUCKET` pointing at it, so isolation
 * held only because fourteen separate literals happened to be right.
 *
 * That is `db-url.ts`'s defect with the fuse not yet lit. There, one file out
 * of eight read `DATABASE_URL` directly instead of going through the helper;
 * it was green on every developer's machine because that URL resolves to their
 * seeded stack, it deleted rows from that stack on every run, and it went red
 * only in CI where the same URL is an unmigrated container. A fifteenth copy
 * here typing `costume-dev` — or simply taking `S3_BUCKET` from the
 * environment, which reads like the careful thing to do — would put a test
 * suite's writes in a developer's bucket, and nothing would say so.
 *
 * ── WHAT COMES FROM THE ENVIRONMENT AND WHAT NEVER DOES ──
 *
 * Host, port and credentials come from the environment: those are what varies
 * between a laptop, CI and a container. The BUCKET NAME is this suite's to
 * decide and is never read from the environment, for exactly the reason
 * `db-url.ts` never reads the database name.
 *
 * `test/storage-isolation.test.ts` fails if a file reaches around this.
 */
import type { StorageConfig } from '../src/storage.js';

/** Suffixed, so it is obvious in a bucket listing which suite owns it. */
export const API_TEST_BUCKET = 'costume-test';

const PORT = process.env['MINIO_PORT'] ?? '9000';

/** The server the bucket lives on. Host and port are the environment's. */
export const S3_ENDPOINT = process.env['S3_ENDPOINT'] ?? `http://localhost:${PORT}`;

/**
 * The whole config, ready to hand to `buildServer` or `createS3Storage`.
 *
 * One object rather than a factory: every call site wanted identical values,
 * and a factory taking overrides would be a way to pass a different bucket.
 */
export const TEST_STORAGE: StorageConfig = {
  endpoint: S3_ENDPOINT,
  region: 'us-east-1',
  bucket: API_TEST_BUCKET,
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};
