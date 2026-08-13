-- Row-Level Security. Hand-written, not generated.
--
-- WHY THIS FILE IS NOT PRODUCED BY drizzle-kit: this is the isolation boundary
-- between two production companies' unreleased screenplays. It is the one piece
-- of SQL in the repository that has to be readable by a person who is auditing
-- it, and a generated file is read by nobody.
--
-- THE MODEL
--
--   Every table carries org_id. Every policy is the same one-line predicate
--   against a transaction-local GUC:
--
--       org_id = nullif(current_setting('app.current_org', true), '')::uuid
--
--   `true` as the second argument means "return NULL if unset" rather than
--   raising. NULL then makes the predicate NULL, which Postgres treats as
--   false, so a connection with no org context sees NO rows. Failing CLOSED is
--   the only acceptable default: the alternative is that forgetting to set the
--   context shows you everything.
--
--   THE nullif() IS NOT DECORATION. `current_setting(..., true)` returns NULL
--   only while the setting has NEVER been set on the session. After any
--   transaction that used `set_config(..., true)`, the transaction-local value
--   is rolled back to the previous one — and the previous one is the EMPTY
--   STRING, not unset. `''::uuid` then raises `invalid input syntax for type
--   uuid`, so the second query on a pooled connection blows up instead of
--   quietly returning nothing.
--
--   That is still fail-closed, and it is still wrong: the failure mode should
--   be "no rows", not "the connection throws once it has been used". Found by
--   test/rls.test.ts on its first run, which is the entire argument for testing
--   a policy from a real connection rather than reading it.
--
--   The GUC is set with the third argument of set_config() as TRUE, making it
--   transaction-local. A session-local setting would survive a connection being
--   returned to the pool and handed to another tenant — a cross-tenant leak in
--   which the policy works perfectly and still serves the wrong org's rows.
--
-- THE TWO THINGS THAT MAKE IT REAL
--
--   1. FORCE ROW LEVEL SECURITY, not just ENABLE. A table's OWNER bypasses its
--      own policies under plain ENABLE. Since migrations run as the owner, an
--      application that also connects as the owner has RLS enabled, policies
--      defined, and zero isolation — while every inspection says it is
--      protected. That is a guard that reads as protection and applies to
--      nothing, which is this project's most expensive recurring bug shape.
--
--   2. A SEPARATE, NON-OWNER APPLICATION ROLE. Defence in depth for the same
--      hole: even if FORCE were dropped, costume_app owns nothing and so
--      bypasses nothing.
--
--   Both are asserted in test/rls.test.ts, which connects AS costume_app —
--   testing policies from the owner's connection would pass while proving
--   nothing.

-- ─────────────────────────────────────────────────────────────────────────────
-- The application role.
-- ─────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'costume_app') THEN
    -- NOSUPERUSER, NOCREATEDB, NOCREATEROLE are the defaults and are stated
    -- anyway: a superuser bypasses RLS unconditionally, so this is the single
    -- attribute that would silently void every policy below.
    CREATE ROLE costume_app LOGIN PASSWORD 'costume_app'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO costume_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO costume_app;--> statement-breakpoint
-- Tables created by later migrations inherit the same grants, so a new table is
-- not silently unreachable (or, worse, reachable only after somebody grants it
-- something broader in a hurry).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO costume_app;--> statement-breakpoint

-- ─────────────────────────────────────────────────────────────────────────────
-- Policies. One per table, textually identical wherever the shape allows.
--
-- FOR ALL with both USING and WITH CHECK: USING filters what is readable and
-- what UPDATE/DELETE may touch; WITH CHECK constrains what INSERT and UPDATE
-- may write. Omitting WITH CHECK is the classic half-applied RLS bug — reads
-- are isolated, and one org can still INSERT a row stamped with another org's
-- id, or UPDATE its own row to hand it away.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE "orgs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "orgs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "orgs_org_isolation" ON "orgs" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "memberships_org_isolation" ON "memberships" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "projects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "projects_org_isolation" ON "projects" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "scripts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scripts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scripts_org_isolation" ON "scripts" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scenes_org_isolation" ON "scenes" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "scene_analyses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_analyses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_analyses_org_isolation" ON "scene_analyses" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "characters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "characters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "characters_org_isolation" ON "characters" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "character_aliases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_aliases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_aliases_org_isolation" ON "character_aliases" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "scene_characters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_characters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_characters_org_isolation" ON "scene_characters" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "jobs_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "jobs_audit" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "jobs_audit_org_isolation" ON "jobs_audit" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usage_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "usage_events_org_isolation" ON "usage_events" FOR ALL
  USING (org_id = nullif(current_setting('app.current_org', true), '')::uuid)
  WITH CHECK (org_id = nullif(current_setting('app.current_org', true), '')::uuid);--> statement-breakpoint

-- ─────────────────────────────────────────────────────────────────────────────
-- users is THE EXCEPTION, and it is the only one.
--
-- A person can belong to several production houses, which is normal in this
-- industry, so `users` carries no org_id and the predicate cannot be a column
-- comparison. Visibility is instead "shares a membership with the current org".
--
-- The subquery reads memberships, which is itself under RLS — and that is the
-- desired composition rather than a problem: a user is visible only through a
-- membership row the current org can already see.
--
-- WITH CHECK is deliberately `true`. A user row is not owned by an org, so
-- there is no org stamp to constrain; creating a user is a separate concern
-- from tenanting one, and pretending otherwise would mean an org could never
-- invite anyone who did not already exist inside it.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "users_via_membership" ON "users" FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.user_id = users.id
        AND m.org_id = nullif(current_setting('app.current_org', true), '')::uuid
    )
  )
  WITH CHECK (true);
