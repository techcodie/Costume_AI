-- The app role can read the migration ledger, and nothing else in costume_meta.
--
-- The API connects as costume_app. The drift check compares the ledger against
-- the migration files shipped with the code, and it runs at boot and on
-- /health — both on that connection. Without this grant the check cannot ask
-- the question it exists to ask.
--
-- SELECT ONLY, and only on this one table. The schema comment in migrate.ts
-- says the app role is granted nothing here so that bookkeeping stays out of
-- reach of tenant queries; a read on a list of filenames does not weaken that.
-- Write access would: a role that can insert a ledger row can tell the next
-- boot a migration ran when it did not.
--
-- Not `alter default privileges` for the schema either. Whatever lands in
-- costume_meta next is bookkeeping the app has no business reading by default.

GRANT USAGE ON SCHEMA costume_meta TO costume_app;--> statement-breakpoint
GRANT SELECT ON costume_meta.migrations TO costume_app;
