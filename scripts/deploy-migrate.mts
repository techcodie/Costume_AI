/**
 * THE DEPLOY'S MIGRATION STEP — Update 5, Prompt 19.3.
 *
 * Run by the `migrate` service in docker-compose.prod.yml, before the API is
 * allowed to start. Two things, in order, and any failure exits non-zero so
 * compose never starts the API on a half-migrated database:
 *
 *   1. Every migration in packages/db/migrations not yet in the ledger, each in
 *      its own transaction (`migrate`, packages/db/src/migrate.ts). Applied
 *      migrations are skipped, so running it on every deploy is safe.
 *   2. The application role's password, set to DATABASE_APP_PASSWORD.
 *      0001_rls.sql creates `costume_app` with a password everyone can read in
 *      this repository; the API connects as that role (DATABASE_URL_APP), so a
 *      real deployment gives it its own (docs/deploy-plan.md §1.6). Setting it
 *      on every deploy is idempotent, and it is what lets a FIRST deploy start:
 *      the API's connection string already carries the new password.
 *
 * Nothing is printed but the migration names. Never the password, never a URL.
 */
import postgres from 'postgres';

import { migrate } from '@costume/db';

const APP_ROLE = 'costume_app';

/** A Postgres string literal. standard_conforming_strings is on (the default since 9.1), so only quotes double. */
function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

async function main(): Promise<void> {
  const ownerUrl = (process.env['DATABASE_URL'] ?? '').trim();
  if (ownerUrl === '') throw new Error('DATABASE_URL (the owner connection, used for migrations only) is not set.');
  const appPassword = process.env['DATABASE_APP_PASSWORD'] ?? '';
  if (appPassword.length < 16) {
    throw new Error(`DATABASE_APP_PASSWORD is not set, or is shorter than 16 characters: the ${APP_ROLE} role would keep the password written in 0001_rls.sql.`);
  }

  const applied = await migrate(ownerUrl);
  process.stdout.write(`migrations: ${applied.length === 0 ? 'none to apply' : `applied ${applied.join(', ')}`}\n`);

  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    // ALTER ROLE takes no bound parameters, hence the literal.
    await sql.unsafe(`ALTER ROLE ${APP_ROLE} PASSWORD ${literal(appPassword)}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.stdout.write(`${APP_ROLE}: password set from DATABASE_APP_PASSWORD\n`);
}

main().catch((error: unknown) => {
  // The message names the migration that failed (MigrationFailed) and what to do; nothing here holds a secret.
  process.stderr.write(`The deploy's migration step failed, so the API will not start:\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
