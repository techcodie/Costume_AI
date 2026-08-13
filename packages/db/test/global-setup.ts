/**
 * Runs ONCE before any test file. A failure here fails the whole run.
 *
 * Deliberately not a per-file `beforeAll`: when a beforeAll throws, vitest
 * reports the file as failed and its tests as SKIPPED, so the summary reads
 * "6 passed | 22 skipped" — which is what a person scanning a CI log sees, and
 * it reads as benign. Failing in globalSetup produces one unambiguous error
 * before any test is collected.
 */
import { DEFAULT_OWNER_URL, assertDatabaseReachable } from '../src/preflight.js';

export async function setup(): Promise<void> {
  // The OWNER url only. costume_app is created BY migration 0001, so it does
  // not exist on a fresh database and checking it here would fail every first
  // run for the wrong reason.
  await assertDatabaseReachable(process.env['DATABASE_URL'] ?? DEFAULT_OWNER_URL);
}
