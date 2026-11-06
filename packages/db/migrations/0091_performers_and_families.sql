-- 0091 · Performers and families: sizes that outlive one production.
--
-- A character belongs to one production. The PERSON playing it does not: the
-- same actor comes back for the next film, and their sizes are known already.
-- The prototype's Sizes & Measurements page calls a saved group of such people
-- a "family" — a real family, a regular ensemble, a background-cast pool.
--
-- Five things, all org-scoped and none of them written by a model:
--
--   performers               a person, by name. "Actors" on screen; the table
--                            is named for the person so it cannot be confused
--                            with the actor reference image in measurement specs.
--   performer_measurements   that person's saved sizes, the same eleven columns
--                            and units as character_measurements, so a copy in
--                            either direction is a column-for-column move.
--   performer_groups         a family, by name.
--   performer_group_members  who is in which family.
--   character_performers     who plays a character in this production.
--
-- ── WHY character_performers MAY HOLD characters.id ──
--
-- CLAUDE.md: never store a reference to a row that can be regenerated.
-- `characters` rows are NOT regenerated: persist.ts upserts them ON CONFLICT
-- (project_id, normalized), so a re-parse keeps every id, and nothing in the
-- codebase deletes a character except the project cascade. character_measurements
-- has held characters.id since 0047 on exactly that guarantee; this link lives
-- and dies with it.
--
-- ── AND WHERE A COPIED SIZE CAME FROM ──
--
-- character_measurements gains `copied_from_performer_id` + `copied_at`. A
-- source implies a date; a date without a source is admitted on purpose, because
-- deleting the performer empties the source (SET NULL) and the measurements stay
-- — "copied from somebody since removed" is still a true statement about when.
CREATE TABLE "performers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "performers_name_usable"
	  CHECK (btrim("name") <> '' AND length("name") <= 200),
	CONSTRAINT "performers_notes_usable"
	  CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000))
);--> statement-breakpoint
CREATE TABLE "performer_measurements" (
	"performer_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"height_cm" numeric(5, 1),
	"weight_kg" numeric(5, 1),
	"body_type" text,
	"chest_cm" numeric(5, 1),
	"waist_cm" numeric(5, 1),
	"hips_cm" numeric(5, 1),
	"shoulder_width_cm" numeric(5, 1),
	"sleeve_length_cm" numeric(5, 1),
	"inseam_cm" numeric(5, 1),
	"neck_cm" numeric(5, 1),
	"arm_length_cm" numeric(5, 1),
	"thigh_cm" numeric(5, 1),
	"shoe_size" text,
	"preferred_unit" text DEFAULT 'cm' NOT NULL,
	"notes" text,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "performer_measurements_unit_valid" CHECK ("preferred_unit" IN ('cm','in')),
	CONSTRAINT "performer_measurements_nonnegative" CHECK (
	  ("height_cm" IS NULL OR "height_cm" >= 0)
	  AND ("weight_kg" IS NULL OR "weight_kg" >= 0)
	  AND ("chest_cm" IS NULL OR "chest_cm" >= 0)
	  AND ("waist_cm" IS NULL OR "waist_cm" >= 0)
	  AND ("hips_cm" IS NULL OR "hips_cm" >= 0)
	  AND ("shoulder_width_cm" IS NULL OR "shoulder_width_cm" >= 0)
	  AND ("sleeve_length_cm" IS NULL OR "sleeve_length_cm" >= 0)
	  AND ("inseam_cm" IS NULL OR "inseam_cm" >= 0)
	  AND ("neck_cm" IS NULL OR "neck_cm" >= 0)
	  AND ("arm_length_cm" IS NULL OR "arm_length_cm" >= 0)
	  AND ("thigh_cm" IS NULL OR "thigh_cm" >= 0)
	),
	CONSTRAINT "performer_measurements_notes_short"
	  CHECK ("notes" IS NULL OR length("notes") <= 2000)
);--> statement-breakpoint
CREATE TABLE "performer_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "performer_groups_name_usable"
	  CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "performer_groups_description_usable"
	  CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 500))
);--> statement-breakpoint
CREATE TABLE "performer_group_members" (
	"group_id" uuid NOT NULL,
	"performer_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "performer_group_members_pk" PRIMARY KEY ("group_id", "performer_id")
);--> statement-breakpoint
CREATE TABLE "character_performers" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"performer_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"linked_by" uuid NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "character_measurements" ADD COLUMN "copied_from_performer_id" uuid;--> statement-breakpoint
ALTER TABLE "character_measurements" ADD COLUMN "copied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_copy_is_dated"
  CHECK ("copied_from_performer_id" IS NULL OR "copied_at" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "performers" ADD CONSTRAINT "performers_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performers" ADD CONSTRAINT "performers_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_performer_id_performers_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "public"."performers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_updated_by_users_id_fk"
  FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_groups" ADD CONSTRAINT "performer_groups_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_groups" ADD CONSTRAINT "performer_groups_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_group_members" ADD CONSTRAINT "performer_group_members_group_id_performer_groups_id_fk"
  FOREIGN KEY ("group_id") REFERENCES "public"."performer_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_group_members" ADD CONSTRAINT "performer_group_members_performer_id_performers_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "public"."performers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_group_members" ADD CONSTRAINT "performer_group_members_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performer_group_members" ADD CONSTRAINT "performer_group_members_added_by_users_id_fk"
  FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_performers" ADD CONSTRAINT "character_performers_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_performers" ADD CONSTRAINT "character_performers_performer_id_performers_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "public"."performers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_performers" ADD CONSTRAINT "character_performers_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_performers" ADD CONSTRAINT "character_performers_linked_by_users_id_fk"
  FOREIGN KEY ("linked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_copied_from_performer_id_performers_id_fk"
  FOREIGN KEY ("copied_from_performer_id") REFERENCES "public"."performers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "performers_org_idx" ON "performers" USING btree ("org_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "performer_groups_name_unique"
  ON "performer_groups" ("org_id", lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "performer_group_members_performer_idx"
  ON "performer_group_members" USING btree ("performer_id");--> statement-breakpoint
CREATE INDEX "character_performers_performer_idx"
  ON "character_performers" USING btree ("performer_id");--> statement-breakpoint
ALTER TABLE "performers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "performers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "performers_org_isolation" ON "performers";--> statement-breakpoint
CREATE POLICY "performers_org_isolation" ON "performers" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "performer_measurements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "performer_measurements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "performer_measurements_org_isolation" ON "performer_measurements";--> statement-breakpoint
CREATE POLICY "performer_measurements_org_isolation" ON "performer_measurements" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "performer_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "performer_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "performer_groups_org_isolation" ON "performer_groups";--> statement-breakpoint
CREATE POLICY "performer_groups_org_isolation" ON "performer_groups" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "performer_group_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "performer_group_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "performer_group_members_org_isolation" ON "performer_group_members";--> statement-breakpoint
CREATE POLICY "performer_group_members_org_isolation" ON "performer_group_members" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "character_performers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_performers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "character_performers_org_isolation" ON "character_performers";--> statement-breakpoint
CREATE POLICY "character_performers_org_isolation" ON "character_performers" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
