/**
 * THE DEPLOY'S MIGRATION STEP — Update 5, Prompt 19.3.
 *
 * Run by the `migrate` service in docker-compose.prod.yml, before the API is
 * allowed to start. Three things, in order, and any failure exits non-zero so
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
 *   3. The bootstrap owner's organisation, user, membership and first
 *      production, from AUTH_EMAIL, AUTH_USER_ID, AUTH_ORG_ID and
 *      AUTH_PROJECT_ID, when they do not exist yet. Under production the API
 *      refuses to start unless that identity names existing rows, and a fresh
 *      database has none (`ensureBootstrapIdentity`, packages/db/src/bootstrap.ts).
 *      Idempotent; it never attaches the owner to somebody else's rows.
 *
 * Nothing is printed but the migration names and which bootstrap rows were
 * made. Never the password, never an email, never a URL.
 */
import postgres from 'postgres';

import { ensureBootstrapIdentity, migrate } from '@costume/db';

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

  // 3. The bootstrap owner's rows. All four variables or none, as the API asks.
  const names = ['AUTH_EMAIL', 'AUTH_USER_ID', 'AUTH_ORG_ID', 'AUTH_PROJECT_ID'] as const;
  const set = names.filter((n) => (process.env[n] ?? '').trim() !== '');
  if (set.length === 0) {
    process.stdout.write('bootstrap owner: not configured (the API needs the AUTH_* variables in production)\n');
    return;
  }
  if (set.length < names.length) {
    throw new Error(`The bootstrap owner is half-configured: ${names.filter((n) => !set.includes(n)).join(', ')} not set. Set all four or none.`);
  }
  const created = await ensureBootstrapIdentity(ownerUrl, {
    email: process.env['AUTH_EMAIL'] ?? '',
    userId: (process.env['AUTH_USER_ID'] ?? '').trim(),
    orgId: (process.env['AUTH_ORG_ID'] ?? '').trim(),
    projectId: (process.env['AUTH_PROJECT_ID'] ?? '').trim(),
    studioName: process.env['STUDIO_NAME'] ?? '',
    productionTitle: process.env['FIRST_PRODUCTION_TITLE'] ?? '',
  });
  process.stdout.write(`bootstrap owner: ${created.length === 0 ? 'already present' : `created ${created.join(', ')}`}\n`);
}

main().catch((error: unknown) => {
  // The message names the migration that failed (MigrationFailed) and what to do; nothing here holds a secret.
  process.stderr.write(`The deploy's migration step failed, so the API will not start:\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
