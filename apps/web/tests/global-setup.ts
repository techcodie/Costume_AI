/**
 * A missing database or object store FAILS the run, loudly, with instructions.
 * It never skips.
 *
 * Identical discipline to packages/db and apps/api. The reason repeats because
 * the failure repeats: a suite that stands down when a dependency is absent
 * reports success while verifying nothing, and "N skipped" reads as benign in a
 * CI log.
 */
import { assertDatabaseReachable, ensureDatabase, migrate, resetSchema } from '@costume/db';
import { ensureBucket } from '@costume/api';

import { seedSignInIdentity } from './e2e-identity';
import { OWNER_URL, SERVER_URL } from './fixtures';

export default async function globalSetup(): Promise<void> {
  // The SERVER first: this suite's own database may not exist yet, and
  // "cannot connect at all" needs a different message from "that database is
  // missing".
  await assertDatabaseReachable(SERVER_URL);
  await ensureDatabase(OWNER_URL);
  await assertDatabaseReachable(OWNER_URL);
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  // The reset just wiped what prepare-db.mts seeded for the sign-in identity (tests/e2e-identity.ts).
  await seedSignInIdentity(OWNER_URL);

  const endpoint = process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`;
  try {
    await ensureBucket({
      endpoint,
      region: 'us-east-1',
      bucket: 'costume-web-e2e',
      accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
      secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
    });
  } catch (cause) {
    throw new Error(
      '\n  OBJECT STORAGE IS NOT REACHABLE — these tests upload a real file through a\n' +
      '  presigned URL and will NOT be skipped.\n\n' +
      `  tried:  ${endpoint}\n` +
      `  because: ${cause instanceof Error ? cause.message : String(cause)}\n\n` +
      '  To start it:\n\n' +
      '      docker compose up -d          # from the repository root\n\n' +
      '  If 9000 is taken, move it and tell the tests:\n\n' +
      '      MINIO_PORT=9100 docker compose up -d\n' +
      '      MINIO_PORT=9100 pnpm --filter @costume/web test\n',
    );
  }
}
