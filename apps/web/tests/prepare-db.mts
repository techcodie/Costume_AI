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

import { OWNER_URL, SERVER_URL } from './fixtures.js';

await assertDatabaseReachable(SERVER_URL);
await ensureDatabase(OWNER_URL);
const applied = await migrate(OWNER_URL);
process.stdout.write(
  applied.length === 0
    ? 'e2e database already current\n'
    : `e2e database migrated: ${applied.length} file${applied.length === 1 ? '' : 's'}\n`,
);
