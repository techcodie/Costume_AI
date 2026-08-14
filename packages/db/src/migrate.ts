/**
 * Apply every migration in order.
 *
 * Deliberately NOT drizzle's own migrator: 0001_rls.sql is hand-written, and a
 * migrator that only replays what drizzle-kit generated would apply the tables
 * and skip the isolation. Every .sql file in migrations/ runs, in filename
 * order, and the RLS file is as much a migration as the schema.
 *
 * Statements are split on drizzle's `--> statement-breakpoint` marker, so the
 * hand-written file uses the same marker and the two are indistinguishable to
 * this runner.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.join(HERE, '..', 'migrations');

/**
 * Where applied migrations are recorded.
 *
 * Not drizzle's own table: this runner applies the hand-written RLS and
 * constraint migrations too, which drizzle does not know about, so it needs its
 * own ledger of what it has run.
 */
/**
 * Its own schema, NOT public.
 *
 * `public` holds tenant tables and nothing else, and the RLS suite asserts that
 * EVERY table there has a policy — an assertion that is only worth having while
 * it needs no exception list. Putting bookkeeping beside the data would mean
 * adding the first exception, and an exception list is where the second one
 * hides. The app role is granted nothing here, so it cannot read it at all.
 */
const LEDGER_SCHEMA = 'costume_meta';
const LEDGER = `${LEDGER_SCHEMA}.migrations`;

/**
 * Apply the migrations that have not been applied yet.
 *
 * IDEMPOTENT, and it has to be. The test suites reset the schema before every
 * run so a replay-everything migrator worked for them, and it worked right up
 * until `pnpm dev` was started a second time against a persistent volume:
 *
 *     PostgresError: relation "character_aliases" already exists
 *
 * — from step three of a six-step boot, on a database that was completely
 * fine. Found by running it twice, which is the only way that class of bug
 * shows up.
 *
 * Each file runs in ONE TRANSACTION with its own ledger row, so a migration
 * that fails half way leaves nothing behind and nothing recorded. Partially
 * applied and marked-as-applied is the state that needs a human and a backup.
 */
export async function migrate(url: string): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const applied: string[] = [];
  try {
    await client.unsafe(`create schema if not exists ${LEDGER_SCHEMA}`);
    await client.unsafe(
      `create table if not exists ${LEDGER} (
         name text primary key,
         applied_at timestamptz not null default now()
       )`,
    );
    const done = new Set(
      (await client.unsafe(`select name from ${LEDGER}`)).map((r) => String(r['name'])),
    );

    for (const file of files) {
      if (done.has(file)) continue;
      const body = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.begin(async (tx) => {
        for (const statement of body.split('--> statement-breakpoint')) {
          const trimmed = statement.trim();
          if (trimmed === '') continue;
          await tx.unsafe(trimmed);
        }
        await tx.unsafe(`insert into ${LEDGER} (name) values ($1)`, [file]);
      });
      applied.push(file);
    }
  } finally {
    await client.end({ timeout: 5 });
  }
  return applied;
}

/** Drop and recreate public. Tests only — it is not conditional on anything. */
export async function resetSchema(url: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    // The ledger goes too: a reset schema with a full ledger would skip every
    // migration and leave an empty database that claims to be migrated.
    await client.unsafe(
      'drop schema if exists public cascade; create schema public; ' +
      'drop schema if exists costume_meta cascade;',
    );
  } finally {
    await client.end({ timeout: 5 });
  }
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const url = process.env['DATABASE_URL'];
  if (url === undefined) {
    process.stderr.write('DATABASE_URL is not set.\n');
    process.exit(2);
  }
  const applied = await migrate(url);
  process.stdout.write(`applied ${applied.length} migration(s): ${applied.join(', ')}\n`);
}
