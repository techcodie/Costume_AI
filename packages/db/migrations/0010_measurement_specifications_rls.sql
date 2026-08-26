-- RLS for the five garment-specification tables added in 0009.
--
-- Same predicate as everywhere else since 0003: `org_id = app.current_org()`,
-- FORCE (not just ENABLE) so the owning role cannot bypass its own policy, and
-- both USING and WITH CHECK so reads and writes are constrained together.
--
-- rls.test.ts enumerates pg_class directly, so any of these five landing here
-- without a policy fails that test on its own — no per-table assertion to
-- remember to add.

ALTER TABLE "measurement_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_categories" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "measurement_categories_org_isolation" ON "measurement_categories";--> statement-breakpoint
CREATE POLICY "measurement_categories_org_isolation" ON "measurement_categories" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "pom_definitions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pom_definitions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "pom_definitions_org_isolation" ON "pom_definitions";--> statement-breakpoint
CREATE POLICY "pom_definitions_org_isolation" ON "pom_definitions" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "measurement_specifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_specifications" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "measurement_specifications_org_isolation" ON "measurement_specifications";--> statement-breakpoint
CREATE POLICY "measurement_specifications_org_isolation" ON "measurement_specifications" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "specification_poms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_poms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_poms_org_isolation" ON "specification_poms";--> statement-breakpoint
CREATE POLICY "specification_poms_org_isolation" ON "specification_poms" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "specification_pom_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_pom_values" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_pom_values_org_isolation" ON "specification_pom_values";--> statement-breakpoint
CREATE POLICY "specification_pom_values_org_isolation" ON "specification_pom_values" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
