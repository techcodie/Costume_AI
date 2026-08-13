/**
 * A missing database is a LOUD FAILURE. It is never a skip.
 *
 * This suite is the only thing that proves row-level security actually
 * isolates one production house's unreleased screenplay from another's. A test
 * that quietly stands down when Postgres is unreachable is worse than no test:
 * it reports success while verifying nothing, and the reporting is what people
 * act on. `22 skipped` reads as benign in a log; a green tick beside an
 * unverified security control is exactly the shape this project keeps finding —
 * a guard still in the code that no longer applies to anything.
 *
 * So there is no skip path here, and there is deliberately no environment
 * variable that creates one. If the database is not reachable, the run fails,
 * and it fails with a message that names what is missing and how to start it.
 *
 * The message matters as much as the failure. What CI produced before this
 * existed was:
 *
 *     AggregateError:
 *         (empty stack)
 *
 * — which is what postgres.js raises when a host resolves to several addresses
 * and every attempt is refused. It names no host, no port, no variable and no
 * remedy, and it is indistinguishable from an application bug.
 */
import postgres from 'postgres';

export const DEFAULT_PORT = process.env['POSTGRES_PORT'] ?? '5432';
export const DEFAULT_OWNER_URL = `postgres://costume:costume@localhost:${DEFAULT_PORT}/costume`;
export const DEFAULT_APP_URL = `postgres://costume_app:costume_app@localhost:${DEFAULT_PORT}/costume`;

/** Everything that went wrong, flattened. AggregateError hides its causes otherwise. */
export function flattenError(error: unknown): string[] {
  const out: string[] = [];
  const visit = (e: unknown): void => {
    if (e instanceof AggregateError) {
      // The empty-stack case. The real information is in `errors`, and nothing
      // prints it by default.
      for (const inner of e.errors) visit(inner);
      if (e.errors.length === 0) out.push(`AggregateError with no sub-errors: ${e.message}`);
      return;
    }
    if (e instanceof Error) {
      const code = (e as { code?: string }).code;
      out.push(code === undefined ? e.message : `${e.message} (${code})`);
      if ((e as { cause?: unknown }).cause !== undefined) visit((e as { cause?: unknown }).cause);
      return;
    }
    out.push(String(e));
  };
  visit(error);
  return out;
}

/** Host and port, for the message. Never the password. */
export function describeTarget(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port === '' ? '5432' : parsed.port}${parsed.pathname}` +
      ` as ${parsed.username === '' ? '(no user)' : parsed.username}`;
  } catch {
    return '(unparseable DATABASE_URL)';
  }
}

export class DatabaseUnreachableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseUnreachableError';
    // The stack points at this file, which is never where the problem is —
    // and vitest prints it under the message, pushing the instructions off a
    // short terminal. The message IS the diagnosis here.
    this.stack = `${this.name}: ${message}`;
  }
}

/**
 * Build the failure text. Separated from the connection attempt so the message
 * can be asserted without needing a database to be down.
 */
export function unreachableMessage(url: string, causes: string[]): string {
  return [
    '',
    '  ┌─────────────────────────────────────────────────────────────────────┐',
    '  │  POSTGRES IS NOT REACHABLE — these tests cannot run and will NOT    │',
    '  │  be skipped. They verify row-level security, which is the control   │',
    '  │  that stops one organisation reading another one\'s screenplay.      │',
    '  └─────────────────────────────────────────────────────────────────────┘',
    '',
    `  tried:  ${describeTarget(url)}`,
    `  because: ${causes.join('; ')}`,
    '',
    '  To start it:',
    '',
    '      docker compose up -d          # from the repository root',
    '',
    '  If port 5432 is already taken on this machine — another project\'s',
    '  container, or a Homebrew Postgres — move it and tell the tests:',
    '',
    '      POSTGRES_PORT=5433 docker compose up -d',
    '      POSTGRES_PORT=5433 pnpm --filter @costume/db test',
    '',
    '  Or point at an existing server with DATABASE_URL (owner role, runs',
    '  migrations) and DATABASE_URL_APP (non-owner role, what the tests read',
    '  through). Both default to localhost.',
    '',
    '  In CI: the `full install` job declares a postgres service container.',
    '  If this fires there, that service is missing or unhealthy — it is not',
    '  a reason to skip the suite.',
    '',
  ].join('\n');
}

/**
 * Connect, or throw with instructions.
 *
 * `SELECT 1` rather than merely opening a socket: a server still running its
 * first-boot initialisation accepts connections and rejects queries, and a
 * preflight that passes in that window just moves the confusing failure into
 * the tests.
 */
export async function assertDatabaseReachable(url: string): Promise<void> {
  const client = postgres(url, {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
    // No retries: this is a preflight. A slow failure here delays the message
    // that tells somebody what to do.
    max_lifetime: 30,
  });
  try {
    await client`select 1`;
  } catch (error) {
    throw new DatabaseUnreachableError(unreachableMessage(url, flattenError(error)));
  } finally {
    await client.end({ timeout: 5 }).catch(() => {});
  }
}

/**
 * Point a connection string at a different database on the same server.
 *
 * Test suites in different packages run CONCURRENTLY under turbo, and each one
 * resets the schema it works in. Sharing a database means one suite drops the
 * schema out from under another — which presents as a beforeAll failure with
 * every test "skipped", and only when the two happen to overlap. Intermittent,
 * environment-dependent, and it looks like a flake rather than a design
 * mistake. A database each removes the shared thing entirely.
 */
export function withDatabaseName(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

/** The database a URL points at. */
export function databaseNameOf(url: string): string {
  return new URL(url).pathname.replace(/^\//, '');
}

/**
 * Create the database if it is not there, using the server's maintenance
 * database. Idempotent; safe to call from every test run.
 *
 * CREATE DATABASE cannot run inside a transaction, so this is deliberately a
 * bare statement rather than part of the migration sequence.
 */
export async function ensureDatabase(url: string): Promise<void> {
  const name = databaseNameOf(url);
  const admin = postgres(withDatabaseName(url, 'postgres'), {
    max: 1,
    connect_timeout: 10,
    onnotice: () => {},
  });
  try {
    const rows = await admin`select 1 from pg_database where datname = ${name}`;
    if (rows.length === 0) {
      // Not parameterisable — an identifier, not a value. The name comes from
      // our own code, never from a request.
      await admin.unsafe(`create database "${name.replace(/"/g, '""')}"`);
    }
  } finally {
    await admin.end({ timeout: 5 }).catch(() => {});
  }
}
