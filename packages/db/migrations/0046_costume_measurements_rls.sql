-- RLS for character_measurements and costumes.
--
-- Hand-written, and the predicate is `org_id = app.current_org()` — the form
-- 0003_org_context_required.sql moved every table to, NOT the earlier
-- `nullif(current_setting('app.current_org', true), '')::uuid` that
-- 0001_rls.sql originally used.
--
-- The difference is the whole point of 0003 and it is not cosmetic: the old
-- form makes a contextless query return ZERO ROWS, which is indistinguishable
-- from "this org genuinely has no costumes" and gets diagnosed as a data
-- problem. app.current_org() RAISES instead, so a handler querying outside the
-- org-scoped transaction fails loudly at the database.
--
-- This file was written with the old predicate first, and rls.test.ts caught
-- it on the next run — `character_measurements allowed a contextless read`.
-- That test enumerates pg_class rather than a hardcoded list, which is why a
-- new table cannot quietly be added with a weaker policy than its neighbours.
--
-- FORCE (not just ENABLE) so the owning role cannot bypass its own policy, and
-- both USING and WITH CHECK so reads and writes are constrained together —
-- USING alone would let one org INSERT a row stamped with another's id.

ALTER TABLE "character_measurements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_measurements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "character_measurements_org_isolation" ON "character_measurements";--> statement-breakpoint
CREATE POLICY "character_measurements_org_isolation" ON "character_measurements" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "costumes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "costumes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "costumes_org_isolation" ON "costumes";--> statement-breakpoint
CREATE POLICY "costumes_org_isolation" ON "costumes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
