/**
 * Runs ONCE before any test file. A failure here fails the whole run.
 *
 * Deliberately not a per-file `beforeAll`: when a beforeAll throws, vitest
 * reports the file as failed and its tests as SKIPPED, so the summary reads
 * "6 passed | 22 skipped" — which is what a person scanning a CI log sees, and
 * it reads as benign. Failing in globalSetup produces one unambiguous error
 * before any test is collected.
 *
 * It also CREATES this suite's own database. Every file here calls
 * resetSchema(); until that database existed, the reset landed on `costume` and
 * a green test run destroyed the developer's dev stack — their login and an
 * 85-page breakdown with it. See test/db-url.ts.
 */
import { assertDatabaseReachable, ensureDatabase } from '../src/preflight.js';
import { OWNER_URL, SERVER_URL } from './db-url.js';

export async function setup(): Promise<void> {
  // The OWNER url only. costume_app is created BY migration 0001, so it does
  // not exist on a fresh database and checking it here would fail every first
  // run for the wrong reason.
  await assertDatabaseReachable(SERVER_URL);
  await ensureDatabase(OWNER_URL);
}
