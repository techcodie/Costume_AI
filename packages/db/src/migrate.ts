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

export async function migrate(url: string): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const applied: string[] = [];
  try {
    for (const file of files) {
      const body = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      for (const statement of body.split('--> statement-breakpoint')) {
        const trimmed = statement.trim();
        if (trimmed === '') continue;
        await client.unsafe(trimmed);
      }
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
    await client.unsafe('drop schema if exists public cascade; create schema public;');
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
