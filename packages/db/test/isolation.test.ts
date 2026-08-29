import { describe, expect, it } from 'vitest';

import { MigrationFailed } from '../src/migrate.js';

import { APP_URL, DB_TEST_DB, OWNER_URL, SERVER_URL } from './db-url.js';

/**
 * THIS SUITE MUST NEVER TOUCH THE DEVELOPMENT DATABASE.
 *
 * Not a hypothetical. Every other file here calls `resetSchema()`, which drops
 * the schema outright, and the URLs used to default to `costume` — the database
 * `pnpm dev` seeds and serves. Running `pnpm test` with a dev stack up therefore
 * deleted the developer's org, their login and every script they had uploaded,
 * and reported a green run while doing it, because from the suite's point of
 * view nothing had gone wrong.
 *
 * A comment saying "use your own database" would not have prevented it. The
 * failure mode is that DATABASE_URL is exported — by `pnpm dev`, by CI, by a
 * shell someone left open — and quietly points a destructive suite at live
 * data. So this asserts the name rather than trusting the convention, and it
 * asserts it against the ENVIRONMENT's value too, which is the thing that
 * actually varies.
 */
describe('test-database isolation', () => {
  const nameOf = (url: string): string => new URL(url).pathname.replace(/^\//, '');

  it('resets a database whose name is this suite\'s, not the dev one', () => {
    expect(nameOf(OWNER_URL)).toBe(DB_TEST_DB);
    expect(nameOf(APP_URL)).toBe(DB_TEST_DB);
    expect(nameOf(OWNER_URL)).not.toBe('costume');
    expect(nameOf(APP_URL)).not.toBe('costume');
  });

  it('ignores a DATABASE_URL that points at the dev database', () => {
    // The real failure path: `pnpm dev` exports DATABASE_URL, and a suite that
    // honours it verbatim inherits a live database to drop. Host, port and
    // credentials come from the environment; the NAME never does.
    const asIfDev = process.env['DATABASE_URL'];
    expect(asIfDev === undefined || nameOf(OWNER_URL) !== nameOf(asIfDev)
      || nameOf(asIfDev) === DB_TEST_DB).toBe(true);
    expect(nameOf(OWNER_URL)).toBe(DB_TEST_DB);
  });

  it('keeps the server it connects to — only the database name is overridden', () => {
    // Isolation must not become "silently talks to a different Postgres". If
    // the port were dropped too, the suite would pass against an empty local
    // default while the developer believed it had run against their stack.
    const server = new URL(SERVER_URL);
    const owner = new URL(OWNER_URL);
    expect(owner.hostname).toBe(server.hostname);
    expect(owner.port).toBe(server.port);
  });
});

/**
 * THE MIGRATION FAILURE MESSAGE, tested on the state that actually happened.
 *
 * A migration applied by hand leaves the database changed and the ledger
 * unchanged. Postgres then says `relation "x" already exists`, which is true
 * and points at the object rather than at the ledger — so the reader goes to
 * the SQL file, which is fine, and loses an hour.
 */
describe('a failed migration names the CAUSE, not the symptom', () => {
  const duplicate = { code: '42P07', message: 'relation "costume_looks" already exists' };

  it('recognises "already exists" as a ledger problem', () => {
    const error = new MigrationFailed('0013_costume_looks.sql', duplicate);
    expect(error.message).toContain('applied to the database BY HAND');
    expect(error.message).toContain('costume_meta.migrations');
  });

  it('gives the exact statement that records it', () => {
    const error = new MigrationFailed('0013_costume_looks.sql', duplicate);
    expect(error.message).toContain(
      "insert into costume_meta.migrations (name) values ('0013_costume_looks.sql')",
    );
  });

  // Adding IF NOT EXISTS makes every future run silently skip work, and then
  // the ledger stops meaning anything. Said in the message, so nobody has to
  // rediscover why it is the wrong fix.
  it('warns against the tempting wrong fix', () => {
    expect(new MigrationFailed('0013.sql', duplicate).message).toContain('IF NOT EXISTS');
  });

  it('says the opposite for an ordinary SQL error — rolled back, nothing changed', () => {
    const error = new MigrationFailed('0014_bad.sql', { code: '42601', message: 'syntax error' });
    expect(error.message).toContain('ROLLED BACK');
    expect(error.message).not.toContain('BY HAND');
  });

  it('names the file, always', () => {
    expect(new MigrationFailed('0014_bad.sql', duplicate).message).toContain('0014_bad.sql');
  });
});
