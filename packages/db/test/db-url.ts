/**
 * This package's OWN test database, never the shared one.
 *
 * IT USED TO BE `costume` — THE DEVELOPMENT DATABASE. Every file in this suite
 * calls `resetSchema()`, so running `pnpm test` on a machine with a dev stack
 * up dropped the developer's tables: their seeded org, their login, and every
 * script they had uploaded. That happened. An 85-page breakdown and its 112
 * scenes were destroyed by a green test run, and the run reported success
 * because from the suite's point of view nothing was wrong.
 *
 * @costume/api and @costume/web were each given their own database when three
 * packages were found resetting one schema concurrently. This package was left
 * pointing at the shared default — the isolation was applied to the consumers
 * and not to the thing they consume, which is the wrong half.
 *
 * The rule is now uniform: a suite that resets a schema owns the database it
 * resets. Nothing here touches `costume`.
 */
import { withDatabaseName } from '../src/preflight.js';

const PORT = process.env['POSTGRES_PORT'] ?? '5432';

/**
 * The DEFAULTS are deliberately the dev connection, and then renamed below.
 *
 * Taking DATABASE_URL verbatim would put us straight back in `costume` the
 * moment anyone exports it — which `pnpm dev` and CI both do. The host, port
 * and credentials are what we want from the environment; the database name is
 * this suite's to decide, never the environment's.
 */
const OWNER_BASE =
  process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;
const APP_BASE =
  process.env['DATABASE_URL_APP'] ?? `postgres://costume_app:costume_app@localhost:${PORT}/costume`;

/** Suffixed, so it is obvious in `\l` which suite owns it. */
/*
 * Overridable, so two checkouts can test at once against one Postgres without
 * dropping each other's tables (two people building parts of the CMS side by
 * side). The default is unchanged.
 */
export const DB_TEST_DB = process.env['DB_TEST_DB'] ?? 'costume_db_test';

export const OWNER_URL = withDatabaseName(OWNER_BASE, DB_TEST_DB);
export const APP_URL = withDatabaseName(APP_BASE, DB_TEST_DB);
/** The server this test database lives on, for preflight and CREATE DATABASE. */
export const SERVER_URL = OWNER_BASE;
