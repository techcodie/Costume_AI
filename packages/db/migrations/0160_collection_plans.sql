-- 0160 — PLAN A COLLECTION FOR A MOVIE (the teacher's 4 December 2026 file,
-- My Space ▸ "Plan a collection for movie": looks, characters, cost and
-- progress for one film, in one place).
--
-- His page kept everything in the browser. Here it is rows:
--
--   collection_plans  one per production: the collection's budget, when the
--                     shoot starts, and the team's notes. Nothing is filled in
--                     until somebody types it, so every column but the keys
--                     may be NULL, and NULL is "not set", never zero.
--   collection_looks  the looks the film needs: a character of THAT production
--                     (or the ensemble, when no character is named), the scene
--                     as the team writes it, what the look is, how many
--                     garments, what it costs (paise), and how far along it is.
--
-- A look's scene is the team's own words ("Sc 12", "the wedding"), never a
-- number this app made: a spec script has no scene numbers, and a label the
-- app invented would be read as the production's own.
--
-- A look's character must be one of its own production's: the pair
-- (character_id, project_id) references characters' (id, project_id), so a
-- look cannot point at another film's character. Characters keep their ids
-- across a re-parse (ON CONFLICT (project_id, normalized)); a character
-- removed takes its looks with it, as it takes its costumes.
--
-- Every CHECK decides a NULL first (docs: "A CHECK IS SATISFIED BY TRUE AND BY
-- UNKNOWN"). Both tables carry a project_id, so both are read-only while their
-- production is archived (0133's trigger).

CREATE TABLE "collection_plans" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"budget_minor" bigint,
	"shoot_starts" date,
	"notes" text,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_plans_budget_valid" CHECK ("budget_minor" IS NULL OR ("budget_minor" >= 0 AND "budget_minor" <= 1000000000000000)),
	CONSTRAINT "collection_plans_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 4000))
);--> statement-breakpoint
ALTER TABLE "collection_plans" ADD CONSTRAINT "collection_plans_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_plans" ADD CONSTRAINT "collection_plans_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_plans" ADD CONSTRAINT "collection_plans_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "collection_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "collection_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "collection_plans_org_isolation" ON "collection_plans" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "collection_plans_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "collection_plans"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "collection_looks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"character_id" uuid,
	"scene" text,
	"description" text,
	"garments" integer DEFAULT 1 NOT NULL,
	"cost_minor" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'idea' NOT NULL,
	"position" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_looks_scene_usable" CHECK ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 60)),
	CONSTRAINT "collection_looks_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 300)),
	CONSTRAINT "collection_looks_garments_valid" CHECK ("garments" IS NOT NULL AND "garments" >= 0 AND "garments" <= 500),
	CONSTRAINT "collection_looks_cost_valid" CHECK ("cost_minor" IS NOT NULL AND "cost_minor" >= 0 AND "cost_minor" <= 1000000000000000),
	CONSTRAINT "collection_looks_status_valid" CHECK ("status" IS NOT NULL AND "status" IN ('idea', 'sketched', 'sourcing', 'in_stitching', 'fitted', 'ready')),
	CONSTRAINT "collection_looks_position_valid" CHECK ("position" IS NOT NULL AND "position" >= 0)
);--> statement-breakpoint
ALTER TABLE "collection_looks" ADD CONSTRAINT "collection_looks_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_looks" ADD CONSTRAINT "collection_looks_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
-- The look's character is one of its own production's.
ALTER TABLE "collection_looks" ADD CONSTRAINT "collection_looks_character_fk" FOREIGN KEY ("character_id", "project_id") REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_looks" ADD CONSTRAINT "collection_looks_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id");--> statement-breakpoint
CREATE INDEX "collection_looks_project_idx" ON "collection_looks" ("project_id", "position");--> statement-breakpoint
ALTER TABLE "collection_looks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "collection_looks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "collection_looks_org_isolation" ON "collection_looks" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "collection_looks_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "collection_looks"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
