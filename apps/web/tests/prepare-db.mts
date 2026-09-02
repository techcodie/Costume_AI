/**
 * Migrate this suite's database BEFORE the API is allowed to boot on it.
 *
 * ── WHY THIS IS A SEPARATE STEP AND NOT PART OF globalSetup ──
 *
 * Playwright starts `webServer` FIRST and runs `globalSetup` after it. So the
 * API has always booted against whatever schema the previous run happened to
 * leave behind, and `globalSetup` reset and migrated underneath it a moment
 * later.
 *
 * That worked for as long as nothing checked. It was never correct — it just
 * had no symptom, because every query the API ran happened after globalSetup
 * had finished. The migration-drift guard checks at boot, which is exactly the
 * window this ordering leaves wrong, and it failed the whole suite on the
 * first run after being added:
 *
 *     PostgresError: permission denied for schema costume_meta
 *
 * — the API, booting against a database that predated the migration granting
 * it the read.
 *
 * The guard did not create the ordering problem. It made it observable, which
 * is the entire argument for having it.
 *
 * ── WHAT THIS DOES ──
 *
 * Creates the database if it is absent and applies every migration, so the API
 * boots on a schema that matches its code. `globalSetup` still resets and
 * migrates afterwards: that is what guarantees tests a clean slate, and it is a
 * different job from "the server can start at all".
 *
 * Not a reset. Dropping the schema here and again in globalSetup would be two
 * wipes for one run, and the second one is the one the tests depend on.
 */
import { assertDatabaseReachable, ensureDatabase, migrate } from '@costume/db';

import { OWNER_URL, SERVER_URL, setConnections } from './fixtures.js';

await assertDatabaseReachable(SERVER_URL);

/*
 * ── RECOVER FROM A RUN THAT DIED HOLDING CONNECTIONS OFF ──
 *
 * `unreadable-is-not-empty.spec.ts` disables connections to this database on
 * purpose and restores them in a `finally`. A `finally` does not survive the
 * process being killed, so a Ctrl-C at the wrong moment leaves the database
 * refusing everyone — and nothing on disk explains why.
 *
 * HERE AND NOT IN globalSetup, for the same ordering reason this whole file
 * exists: Playwright starts `webServer` FIRST. Recovery placed in globalSetup
 * is too late by one step, and the symptom is not subtle — the API cannot
 * connect, dies at boot, and Playwright reports
 *
 *     Error: Process from config.webServer was not able to start. Exit code: 1
 *
 * with the real cause (`CheckMyDatabase`) buried in the server's own output.
 * That was the first attempt, and it was caught by poisoning the database and
 * running the suite rather than by reasoning about the ordering — which this
 * file's own header had already written down.
 *
 * Idempotent: enabling connections that are already enabled is a no-op, so
 * this costs one round trip on every run and removes a failure mode nobody
 * could diagnose from the message.
 */
await setConnections(true);

await ensureDatabase(OWNER_URL);
const applied = await migrate(OWNER_URL);
process.stdout.write(
  applied.length === 0
    ? 'e2e database already current\n'
    : `e2e database migrated: ${applied.length} file${applied.length === 1 ? '' : 's'}\n`,
);
