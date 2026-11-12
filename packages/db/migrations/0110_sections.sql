-- 0110 · The remaining sections: a production's status and cover, a house's
-- city and founding year, and a script's logline.
--
-- All additive and nullable (status has a default, 'development', which is
-- what a production that has never been given one honestly is).
--
-- The logline lives in its own table rather than on `scripts`: `scripts` is
-- the parser's record of a file, and a sentence the team writes about the
-- story is not a fact about the file. One logline per script.
ALTER TABLE "projects" ADD COLUMN "status" text DEFAULT 'development' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_status_valid"
  CHECK ("status" IN ('development','pre_production','shooting','post','wrapped'));--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cover_storage_key" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cover_sha256" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cover_media_type" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "cover_byte_size" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_cover_is_whole" CHECK (
  ("cover_storage_key" IS NULL AND "cover_sha256" IS NULL AND "cover_media_type" IS NULL AND "cover_byte_size" IS NULL)
  OR ("cover_storage_key" IS NOT NULL AND "cover_sha256" IS NOT NULL AND "cover_media_type" IS NOT NULL AND "cover_byte_size" IS NOT NULL
      AND "cover_sha256" ~ '^[0-9a-f]{64}$' AND "cover_byte_size" > 0)
);--> statement-breakpoint
ALTER TABLE "production_houses" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "production_houses" ADD COLUMN "founded_year" integer;--> statement-breakpoint
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_city_usable"
  CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120));--> statement-breakpoint
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_founded_in_range"
  CHECK ("founded_year" IS NULL OR ("founded_year" BETWEEN 1880 AND 2100));--> statement-breakpoint
CREATE TABLE "script_loglines" (
	"script_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"logline" text NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "script_loglines_logline_usable" CHECK (btrim("logline") <> '' AND length("logline") <= 300)
);--> statement-breakpoint
ALTER TABLE "script_loglines" ADD CONSTRAINT "script_loglines_script_fk" FOREIGN KEY ("script_id") REFERENCES "scripts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "script_loglines" ADD CONSTRAINT "script_loglines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "script_loglines" ADD CONSTRAINT "script_loglines_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "script_loglines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "script_loglines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "script_loglines_org_isolation" ON "script_loglines" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
