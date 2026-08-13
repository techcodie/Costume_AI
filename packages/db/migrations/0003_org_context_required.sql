-- A query without an organisation context RAISES. It does not return nothing.
--
-- Until this migration, a connection with no `app.current_org` set saw zero
-- rows: the predicate evaluated to NULL, Postgres treated NULL as false, and
-- every table came back empty. That is fail-closed and it is safe — no data
-- leaked — but it is the WRONG failure.
--
-- Zero rows is indistinguishable from "this organisation genuinely has no
-- projects". A handler that forgets to open the org-scoped transaction returns
-- 200 with an empty list, the UI renders "no projects yet", and the bug is
-- diagnosed as a data problem for as long as it takes somebody to notice that
-- one customer's account looks empty. Silence is the expensive part.
--
-- So the lookup goes through a function that raises instead:
--
--     insufficient_privilege (42501): no organisation context is set
--
-- The property this buys is the one worth having — a query CANNOT run without a
-- context, rather than SHOULD NOT. It is enforced by the database, so it holds
-- for every client, every ORM, every psql session and every future service,
-- including ones written by somebody who has never read this file. An
-- application-layer convention protects only the code that remembers it.
--
-- WHY THIS DOES NOT BREAK MIGRATIONS OR SEEDING. The owner role is a superuser,
-- and a superuser bypasses row-level security entirely — policy expressions are
-- never evaluated for it, so this function is never called on that path. The
-- application connects as costume_app, which is NOSUPERUSER NOBYPASSRLS and is
-- therefore always subject to it. That asymmetry is the same one FORCE ROW
-- LEVEL SECURITY exists to close for non-superuser owners.

CREATE SCHEMA IF NOT EXISTS app;--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO costume_app;--> statement-breakpoint

-- STABLE, not VOLATILE: the value cannot change within a statement, so the
-- planner may evaluate it once per query rather than once per row. On a
-- 200-scene script that is the difference between one call and two hundred.
--
-- Not IMMUTABLE: it reads session state, and marking it immutable would let the
-- planner cache a value across transactions — which on a POOLED connection
-- means one tenant's org id answering another tenant's query. That is the exact
-- leak this whole mechanism exists to prevent, and it would be introduced by a
-- single wrong keyword here.
CREATE OR REPLACE FUNCTION app.current_org() RETURNS uuid
  LANGUAGE plpgsql
  STABLE
AS $$
DECLARE
  raw text := nullif(current_setting('app.current_org', true), '');
BEGIN
  IF raw IS NULL THEN
    -- nullif(..., '') is load bearing. current_setting(x, true) returns NULL
    -- only while x has NEVER been set on the session; after a transaction-local
    -- set_config is rolled back it reverts to the EMPTY STRING, so on a pooled
    -- connection the second request sees '' rather than unset. Without the
    -- nullif this branch would be skipped and ''::uuid would raise a confusing
    -- 22P02 instead of the message below.
    RAISE EXCEPTION 'no organisation context is set'
      USING
        ERRCODE = 'insufficient_privilege',
        DETAIL  = 'Every query must run inside a transaction that has called '
                  || 'set_config(''app.current_org'', $orgId, true).',
        HINT    = 'In the API this is apps/api/src/org-context.ts. A handler '
                  || 'that reaches this message is querying outside the '
                  || 'org-scoped transaction.';
  END IF;
  RETURN raw::uuid;
END
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.current_org() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_org() TO costume_app;--> statement-breakpoint

-- Every policy now goes through it. Textually identical on all twelve tables,
-- which is what makes the set auditable at a glance.
DROP POLICY IF EXISTS "orgs_org_isolation" ON "orgs";--> statement-breakpoint
CREATE POLICY "orgs_org_isolation" ON "orgs" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "memberships_org_isolation" ON "memberships";--> statement-breakpoint
CREATE POLICY "memberships_org_isolation" ON "memberships" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "projects_org_isolation" ON "projects";--> statement-breakpoint
CREATE POLICY "projects_org_isolation" ON "projects" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "scripts_org_isolation" ON "scripts";--> statement-breakpoint
CREATE POLICY "scripts_org_isolation" ON "scripts" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "scenes_org_isolation" ON "scenes";--> statement-breakpoint
CREATE POLICY "scenes_org_isolation" ON "scenes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "scene_analyses_org_isolation" ON "scene_analyses";--> statement-breakpoint
CREATE POLICY "scene_analyses_org_isolation" ON "scene_analyses" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "characters_org_isolation" ON "characters";--> statement-breakpoint
CREATE POLICY "characters_org_isolation" ON "characters" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "character_aliases_org_isolation" ON "character_aliases";--> statement-breakpoint
CREATE POLICY "character_aliases_org_isolation" ON "character_aliases" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "scene_characters_org_isolation" ON "scene_characters";--> statement-breakpoint
CREATE POLICY "scene_characters_org_isolation" ON "scene_characters" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "jobs_audit_org_isolation" ON "jobs_audit";--> statement-breakpoint
CREATE POLICY "jobs_audit_org_isolation" ON "jobs_audit" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

DROP POLICY IF EXISTS "usage_events_org_isolation" ON "usage_events";--> statement-breakpoint
CREATE POLICY "usage_events_org_isolation" ON "usage_events" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- users remains the exception: no org_id, visibility through memberships. The
-- subquery reads memberships, which is itself under a policy that now raises,
-- so a contextless read of users raises too — by composition rather than by a
-- second copy of the rule.
DROP POLICY IF EXISTS "users_via_membership" ON "users";--> statement-breakpoint
CREATE POLICY "users_via_membership" ON "users" FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM memberships m
      WHERE m.user_id = users.id AND m.org_id = app.current_org()
    )
  )
  WITH CHECK (true);
