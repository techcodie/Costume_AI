/**
 * This package's OWN test database, never the shared one.
 *
 * `@costume/db` and `@costume/api` both reset a schema before seeding, and
 * turbo runs their test tasks concurrently. Sharing one database means
 * whichever finishes first drops the other's tables mid-run — which surfaces as
 * a beforeAll failure with every test reported "skipped", intermittently, and
 * looks exactly like a flake. Isolating the database removes the shared thing
 * rather than trying to sequence access to it.
 */
import { withDatabaseName } from '@costume/db';

const PORT = process.env['POSTGRES_PORT'] ?? '5432';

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
export const API_TEST_DB = process.env['API_TEST_DB'] ?? 'costume_api_test';

export const OWNER_URL = withDatabaseName(OWNER_BASE, API_TEST_DB);
export const APP_URL = withDatabaseName(APP_BASE, API_TEST_DB);
/** The server this test database lives on, for preflight and CREATE DATABASE. */
export const SERVER_URL = OWNER_BASE;
