/**
 * DOES THE DATABASE HAVE THE SCHEMA THIS CODE WAS WRITTEN AGAINST?
 *
 * Two independent facts that are assumed to agree and are never checked:
 * the migrations shipped alongside the code, and the ledger rows in
 * `costume_meta.migrations`. Nothing keeps them together at runtime.
 *
 * ── THE FAILURE THIS EXISTS FOR ──
 *
 * A dev server hot-reloads CODE. It does not run migrations — nothing does,
 * after the first boot. So writing a migration and a query that needs it
 * gives you a process where the query is live and the column is not, and the
 * next request fails inside a route with whatever Postgres says about a
 * missing relation. That surfaced here as a 500 on /summary, which the page
 * rendered as "NO SCRIPT LOADED" — a failure wearing an empty state's face,
 * and two analysed scripts sitting in the database the whole time.
 *
 * The boot that would have applied them was refused because the ports were
 * still held by the servers that were hot-reloading the new code. Nothing in
 * that chain is exotic and every step of it will happen again.
 *
 * ── BOTH DIRECTIONS ARE DRIFT ──
 *
 * `missing` — the code ships a migration the database has not applied. The
 * code is ahead. This is the common one and the one above.
 *
 * `unknown` — the ledger names a migration this code does not ship. The
 * DATABASE is ahead: an older branch checked out against a database another
 * branch has already migrated. Less common, more confusing, and strictly
 * worse — the schema may have changed under a query that still parses.
 *
 * Reporting only `missing` would call that second state healthy.
 *
 * ── WHY IT NAMES BOTH VERSIONS ──
 *
 * "schema drift" tells you to go looking. `code expects 0026_x, database has
 * 0022_y` tells you the four files to apply and that you have not, say,
 * pointed at the wrong database entirely. Same rule as MigrationFailed: a
 * failure says what is wrong and what to run.
 */
import { readdir } from 'node:fs/promises';
import type { Sql } from 'postgres';

import { MIGRATIONS_DIR } from './migrate.js';

export interface MigrationDrift {
  /** Migration files shipped beside this code, in filename order. */
  expected: string[];
  /** Migration names the ledger records as applied, in filename order. */
  applied: string[];
  /** Shipped but not applied. The code is ahead of the database. */
  missing: string[];
  /** Applied but not shipped. The database is ahead of the code. */
  unknown: string[];
  inSync: boolean;
}

/** The last file in filename order, or null when there are none. */
function latest(names: readonly string[]): string | null {
  return names.length === 0 ? null : (names[names.length - 1] ?? null);
}

/**
 * Compare what the code ships against what the ledger records.
 *
 * Reads the ledger with the CALLER'S connection, which in the API is the
 * non-owner app role — so `0027` grants it SELECT there. Read-only, one
 * statement, and it opens no transaction: this runs on /health, and a health
 * check that can hold a lock is a health check that can take the service down.
 */
export async function migrationDrift(sql: Sql): Promise<MigrationDrift> {
  const expected = (await readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  let rows: { name: string }[];
  try {
    rows = await sql<{ name: string }[]>`
      select name from costume_meta.migrations order by name`;
  } catch (error) {
    /*
     * THE CHECK IS GATED BEHIND THE MIGRATION THAT GRANTS IT, and the first
     * database it ran against proved it. `0027` grants the app role SELECT on
     * the ledger; a database that has not applied `0027` denies the read, and
     * the drift check — the thing whose entire job is to say "apply your
     * migrations" — instead raised `permission denied for schema
     * costume_meta`, which names a schema nobody has heard of and no remedy.
     *
     * 42501 is therefore not an error to propagate. On this connection it is
     * EVIDENCE, and it is conclusive: the app role cannot read the ledger, so
     * either 0027 has not run or its grant was revoked, and both are states
     * where the answer to "is this database current" is no.
     *
     * Every other failure is left alone. A connection error is not drift, and
     * dressing one up as drift sends the reader to the wrong file.
     */
    const code = (error as { code?: string } | null)?.code;
    if (code !== '42501') throw error;
    throw new LedgerUnreadableError(expected, error);
  }
  const applied = rows.map((r) => r.name);

  const appliedSet = new Set(applied);
  const expectedSet = new Set(expected);
  const missing = expected.filter((f) => !appliedSet.has(f));
  const unknown = applied.filter((f) => !expectedSet.has(f));

  return {
    expected,
    applied,
    missing,
    unknown,
    inSync: missing.length === 0 && unknown.length === 0,
  };
}

/**
 * Drift, phrased for somebody who has not read this file.
 *
 * A boot failure and a /health body say the same words, deliberately. The
 * person reading the second one is often not the person who can read the
 * first, and two descriptions of one condition is how it takes twice as long.
 */
export function describeDrift(drift: MigrationDrift): string {
  const lines: string[] = [
    'MIGRATION DRIFT: the database does not have the schema this code expects.',
    '',
    `  code expects   ${latest(drift.expected) ?? '(no migrations shipped)'}`
      + `  (${drift.expected.length} file${drift.expected.length === 1 ? '' : 's'})`,
    `  database has   ${latest(drift.applied) ?? '(nothing applied)'}`
      + `  (${drift.applied.length} applied)`,
    '',
  ];

  if (drift.missing.length > 0) {
    lines.push(
      `  NOT APPLIED (${drift.missing.length}) — the code is ahead of the database:`,
      ...drift.missing.map((f) => `    ${f}`),
      '',
      '  Apply them:  pnpm --filter @costume/db migrate',
      '',
      '  If that refuses because a port is held, the dev servers are still up on',
      '  the OLD schema serving the NEW code. Stop them first; that is the state',
      '  this check exists to catch.',
      '',
    );
  }

  if (drift.unknown.length > 0) {
    lines.push(
      `  APPLIED BUT NOT SHIPPED (${drift.unknown.length}) — the DATABASE is ahead:`,
      ...drift.unknown.map((f) => `    ${f}`),
      '',
      '  Another branch migrated this database. Do not "fix" it by deleting ledger',
      '  rows — the schema changes are still there. Check out the branch that owns',
      '  those files, or point at a different database.',
      '',
    );
  }

  return lines.join('\n');
}

/**
 * The ledger cannot be read on this connection, so drift cannot be measured.
 *
 * NOT a subclass of MigrationDriftError, and that is deliberate. A caller
 * handling drift wants the file list; there is no file list here, because
 * nothing was compared. Making it look like a drift result would hand a caller
 * an empty `missing` array, which reads as "nothing to apply".
 */
export class LedgerUnreadableError extends Error {
  constructor(readonly expected: readonly string[], readonly cause: unknown) {
    super(
      '\n\n  CANNOT READ costume_meta.migrations ON THIS CONNECTION.\n\n'
      + '  Permission was denied, so whether this database is current is UNKNOWN —\n'
      + '  which is not the same as fine, and is being treated as not fine.\n\n'
      + `  The code ships ${expected.length} migration`
      + `${expected.length === 1 ? '' : 's'}, through `
      + `${latest(expected) ?? '(none)'}.\n\n`
      + '  Almost always: this database predates 0027_ledger_is_readable.sql, which\n'
      + '  is the migration that grants the app role SELECT on the ledger. Apply it\n'
      + '  as the OWNER role, which does not need the grant:\n\n'
      + '      pnpm --filter @costume/db migrate\n\n'
      + '  If the migrations are all applied and this still fails, the grant was\n'
      + '  revoked, or DATABASE_URL_APP points at a role that is not costume_app.\n',
    );
    this.name = 'LedgerUnreadableError';
  }
}

/** Thrown at boot. Carries the comparison so a caller can report it as data. */
export class MigrationDriftError extends Error {
  constructor(readonly drift: MigrationDrift) {
    super(`\n\n${describeDrift(drift)}`);
    this.name = 'MigrationDriftError';
  }
}

/**
 * Throw unless the ledger and the shipped files agree.
 *
 * Called at boot, BEFORE the server listens. A process that starts and then
 * serves 500s is worse than one that refuses to start: the first looks like a
 * bug in whatever route you happened to hit, and it is not.
 */
export async function assertNoMigrationDrift(sql: Sql): Promise<void> {
  const drift = await migrationDrift(sql);
  if (!drift.inSync) throw new MigrationDriftError(drift);
}
