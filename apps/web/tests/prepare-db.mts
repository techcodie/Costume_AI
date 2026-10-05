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
import postgres from 'postgres';

import { assertDatabaseReachable, ensureDatabase, migrate, migrationDrift, resetSchema } from '@costume/db';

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

/*
 * ── A LEDGER FROM ANOTHER BRANCH IS RESET HERE, BEFORE THE API BOOTS ──
 *
 * `migrate()` applies what is missing. It cannot un-apply what is present, and
 * one database serves every worktree that points at this port: run the suite
 * on a branch carrying `0078`, switch to a branch that ships up to `0077`, and
 * the ledger now records a migration this code has never heard of. The API's
 * boot-time drift guard refuses exactly that — correctly — so Playwright
 * reports
 *
 *     Error: Process from config.webServer was not able to start. Exit code: 1
 *
 * and the suite is red before a single test runs, for a reason that is in
 * the server's output and not in the harness's. `globalSetup` would have reset
 * the schema — one step too late, the same ordering this file's header is
 * about.
 *
 * So the harness asks the API's OWN question first, with the API's own
 * `migrationDrift`: are there applied names this tree does not ship? If so the
 * schema is reset and rebuilt from this tree's files, and the API boots on a
 * database that matches its code. A tree merely AHEAD of the database (names
 * missing) needs no reset — `migrate` below handles that as it always has.
 *
 * What this cannot see, said plainly: a migration with the SAME NAME and
 * different content on two branches. Names are the ledger's identity, and two
 * branches minting one number is a conflict for the merge to catch, not this.
 *
 * On a brand-new database the ledger table does not exist yet (42P01). That
 * is not drift — it is the empty case `migrate` was written for.
 */
async function alienMigrations(url: string): Promise<string[]> {
  const probe = postgres(url, { max: 1, onnotice: () => {} });
  try {
    return (await migrationDrift(probe)).unknown;
  } catch (error) {
    if ((error as { code?: string } | null)?.code === '42P01') return [];
    throw error;
  } finally {
    await probe.end({ timeout: 5 });
  }
}

const alien = await alienMigrations(OWNER_URL);
if (alien.length > 0) {
  process.stdout.write(
    `e2e database records ${alien.length} migration${alien.length === 1 ? '' : 's'} this tree does not ship ` +
    `(${alien.join(', ')}) — resetting the schema before the API boots\n`,
  );
  await resetSchema(OWNER_URL);
}

const applied = await migrate(OWNER_URL);
process.stdout.write(
  applied.length === 0
    ? 'e2e database already current\n'
    : `e2e database migrated: ${applied.length} file${applied.length === 1 ? '' : 's'}\n`,
);

/**
 * ── THE SIGN-IN IDENTITY, SEEDED BEFORE THE API IS ALLOWED TO BOOT ──
 *
 * `server.ts` verifies at boot that AUTH_USER_ID / AUTH_ORG_ID /
 * AUTH_PROJECT_ID name a real user, org, membership and project, and exits 2
 * if they do not. That check is the whole point of it — a typo must fail where
 * the typo is rather than as a confusing 403 later — so the rows have to exist
 * before the process starts, which is here and not in `globalSetup`.
 *
 * Fixed uuids rather than generated ones, because `playwright.config.ts` has to
 * name the same three in the API's environment and the two cannot be allowed to
 * disagree. Deliberately NOT the ids `scripts/seed.mts` uses: this suite resets
 * its own schema, and sharing an id with the dev seed would make a test depend
 * on whether somebody had run `pnpm dev` first.
 */
const AUTH_USER_ID = 'a11ce000-0000-4000-8000-000000000001';
const AUTH_ORG_ID = 'a11ce000-0000-4000-8000-000000000002';
const AUTH_PROJECT_ID = 'a11ce000-0000-4000-8000-000000000003';

const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
try {
  await owner`
    insert into orgs (id, org_id, name)
    values (${AUTH_ORG_ID}, ${AUTH_ORG_ID}, 'Sign-in E2E')
    on conflict (id) do nothing`;
  await owner`
    insert into users (id, email, display_name)
    values (${AUTH_USER_ID}, 'e2e@costume.test', 'E2E Operator')
    on conflict (email) do nothing`;
  await owner`
    insert into memberships (org_id, user_id, role)
    values (${AUTH_ORG_ID}, ${AUTH_USER_ID}, 'owner')
    on conflict (org_id, user_id) do nothing`;
  await owner`
    insert into projects (id, org_id, title)
    values (${AUTH_PROJECT_ID}, ${AUTH_ORG_ID}, 'Sign-in E2E Feature')
    on conflict (id) do nothing`;
  process.stdout.write('e2e sign-in identity present\n');
} finally {
  await owner.end({ timeout: 5 });
}
