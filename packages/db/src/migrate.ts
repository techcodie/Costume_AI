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
      try {
        await client.begin(async (tx) => {
          for (const statement of body.split('--> statement-breakpoint')) {
            const trimmed = statement.trim();
            if (trimmed === '') continue;
            await tx.unsafe(trimmed);
          }
          await tx.unsafe(`insert into ${LEDGER} (name) values ($1)`, [file]);
        });
      } catch (error) {
        throw new MigrationFailed(file, error);
      }
      applied.push(file);
    }
  } finally {
    await client.end({ timeout: 5 });
  }
  return applied;
}

/**
 * A migration that failed, WITH the cause named rather than the symptom.
 *
 * The message this exists for: applying a migration by hand — with `psql`,
 * during development — leaves the database changed and the LEDGER UNCHANGED.
 * The next boot then re-runs it and Postgres says `relation "x" already
 * exists`, which is true, unhelpful, and points at the object rather than at
 * the ledger. That cost one restart to diagnose here; it would cost somebody
 * without the context an hour, because the obvious reading — "the migration is
 * wrong" — sends you to the SQL file, which is fine.
 *
 * So the two states are named and so is the fix for each. Same rule as the
 * database preflight: a failure must say what is wrong and what to run, never
 * leave a stack trace to be interpreted.
 */
export class MigrationFailed extends Error {
  constructor(readonly file: string, readonly cause: unknown) {
    const code = (cause as { code?: string } | null)?.code;
    const detail = cause instanceof Error ? cause.message : String(cause);

    /* 42P07 duplicate_table · 42701 duplicate_column · 42710 duplicate_object */
    const alreadyThere = code === '42P07' || code === '42701' || code === '42710';

    super(
      `\n  MIGRATION FAILED: ${file}\n\n`
      + `  ${detail}\n\n`
      + (alreadyThere
        ? '  THE OBJECT ALREADY EXISTS, which almost always means this migration was\n'
          + '  applied to the database BY HAND and never recorded in the ledger. The\n'
          + '  database is ahead of costume_meta.migrations.\n\n'
          + '  Two ways out, and they are not equivalent:\n\n'
          + `    RECORD IT  — if the file really is applied and you want to keep the data:\n`
          + `        insert into costume_meta.migrations (name) values ('${file}');\n\n`
          + '    UNDO IT    — if it was applied partially or you can lose the data:\n'
          + '        drop the objects it creates, then run again.\n\n'
          + '  Do not edit the migration to add IF NOT EXISTS. That makes every future\n'
          + '  run silently skip work and the ledger stops meaning anything.'
        : '  The migration ran inside a transaction and was ROLLED BACK, so the database\n'
          + '  is unchanged and the ledger does not name this file. Fix the SQL and run\n'
          + '  again.'),
    );
    this.name = 'MigrationFailed';
  }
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
