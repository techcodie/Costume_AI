/**
 * Same discipline as packages/db: a missing database FAILS, it never skips.
 *
 * The reason is stronger here, not weaker. These tests are the only thing that
 * proves the API drives the isolation policies correctly — that the org context
 * is set on every request and gone afterwards. A suite that stands down when
 * Postgres is absent reports success with that unverified.
 */
import { assertDatabaseReachable, ensureDatabase } from '@costume/db';

import { OWNER_URL, SERVER_URL } from './db-url.js';

export async function setup(): Promise<void> {
  // Reachability is checked against the SERVER's default database, because the
  // suite's own database may not exist yet — and "cannot connect at all" and
  // "that database is missing" need different messages.
  await assertDatabaseReachable(SERVER_URL);
  await ensureDatabase(OWNER_URL);
  await assertDatabaseReachable(OWNER_URL);
}
