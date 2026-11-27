-- 0142 — THE MEASUREMENT LIBRARY AS THE TEACHER DREW IT (27 November 2026).
--
-- The teacher's "Measurement Library · Sizes and fit": every character, actor
-- and client as a size card, opening on a full page — the size by the
-- studio's Indian size chart with its EU, UK and US names, guidance by
-- garment, where each measurement sits on the chart, twenty-nine
-- measurements in four groups with notes per group, project measurement sets,
-- and a training video. What the tables did not hold:
--
-- ── EIGHT MORE MEASUREMENTS ──
--
-- Full body length, nape to waist, front waist length, armhole, elbow, lower
-- thigh, crotch depth and full trouser length, on both measurement tables, in
-- centimetres like the rest. The API writes them only when a request names
-- them (body/measurement-columns.ts `mentions`), so a screen that does not
-- know them never clears them. The nonnegative CHECK is replaced by one
-- naming them too, under its old name, so its tests and AUDITED entry hold.
--
-- ── size_profiles: who a person is, for sizing ──
--
-- One per character, actor or client (exactly one of the three — num_nonnulls
-- is total, so the CHECK has no NULL hole): the role ("Lead"), Women or Men
-- for the size chart, the groups the library filters by, a phone for
-- WhatsApp, a city, and a note per measurement group. The general fit note
-- stays where it always was, on the measurement row.
--
-- ── measurement_sets: a project's own measurements ──
--
-- "Each project gets its own tab with its own measurements": a set is named
-- by its project (and optionally a movie and scene) and keeps its own
-- measurements as a JSON object of the library's keys, in centimetres; the
-- API refuses any other key. The person's own measurements are untouched.
--
-- ── size_charts, measurement_library_settings ──
--
-- The studio's own Indian size chart, women's and men's, as the rows the
-- teacher's chart has (size, EU, UK, US, IND, then the measurement ranges);
-- with no row the screen uses the design's generic chart and says so. And the
-- studio's training video, a YouTube id.
--
-- Every CHECK on a nullable column says `IS NULL OR` first; the NOT NULL ones
-- `IS NOT NULL AND`; the JSON shapes are tested inside a CASE before a length
-- is read.

ALTER TABLE "character_measurements"
	ADD COLUMN "body_length_cm" numeric(5,1),
	ADD COLUMN "nape_to_waist_cm" numeric(5,1),
	ADD COLUMN "front_waist_length_cm" numeric(5,1),
	ADD COLUMN "armhole_cm" numeric(5,1),
	ADD COLUMN "elbow_cm" numeric(5,1),
	ADD COLUMN "lower_thigh_cm" numeric(5,1),
	ADD COLUMN "crotch_depth_cm" numeric(5,1),
	ADD COLUMN "trouser_length_cm" numeric(5,1);--> statement-breakpoint
ALTER TABLE "character_measurements" DROP CONSTRAINT "character_measurements_nonnegative";--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_nonnegative" CHECK (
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
	AND ("head_cm" IS NULL OR "head_cm" >= 0)
	AND ("upper_bust_cm" IS NULL OR "upper_bust_cm" >= 0)
	AND ("under_bust_cm" IS NULL OR "under_bust_cm" >= 0)
	AND ("bicep_cm" IS NULL OR "bicep_cm" >= 0)
	AND ("wrist_cm" IS NULL OR "wrist_cm" >= 0)
	AND ("knee_cm" IS NULL OR "knee_cm" >= 0)
	AND ("calf_cm" IS NULL OR "calf_cm" >= 0)
	AND ("ankle_cm" IS NULL OR "ankle_cm" >= 0)
	AND ("back_length_cm" IS NULL OR "back_length_cm" >= 0)
	AND ("outseam_cm" IS NULL OR "outseam_cm" >= 0)
	AND ("body_length_cm" IS NULL OR "body_length_cm" >= 0)
	AND ("nape_to_waist_cm" IS NULL OR "nape_to_waist_cm" >= 0)
	AND ("front_waist_length_cm" IS NULL OR "front_waist_length_cm" >= 0)
	AND ("armhole_cm" IS NULL OR "armhole_cm" >= 0)
	AND ("elbow_cm" IS NULL OR "elbow_cm" >= 0)
	AND ("lower_thigh_cm" IS NULL OR "lower_thigh_cm" >= 0)
	AND ("crotch_depth_cm" IS NULL OR "crotch_depth_cm" >= 0)
	AND ("trouser_length_cm" IS NULL OR "trouser_length_cm" >= 0)
);--> statement-breakpoint

ALTER TABLE "performer_measurements"
	ADD COLUMN "body_length_cm" numeric(5,1),
	ADD COLUMN "nape_to_waist_cm" numeric(5,1),
	ADD COLUMN "front_waist_length_cm" numeric(5,1),
	ADD COLUMN "armhole_cm" numeric(5,1),
	ADD COLUMN "elbow_cm" numeric(5,1),
	ADD COLUMN "lower_thigh_cm" numeric(5,1),
	ADD COLUMN "crotch_depth_cm" numeric(5,1),
	ADD COLUMN "trouser_length_cm" numeric(5,1);--> statement-breakpoint
ALTER TABLE "performer_measurements" DROP CONSTRAINT "performer_measurements_nonnegative";--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_nonnegative" CHECK (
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
	AND ("head_cm" IS NULL OR "head_cm" >= 0)
	AND ("upper_bust_cm" IS NULL OR "upper_bust_cm" >= 0)
	AND ("under_bust_cm" IS NULL OR "under_bust_cm" >= 0)
	AND ("bicep_cm" IS NULL OR "bicep_cm" >= 0)
	AND ("wrist_cm" IS NULL OR "wrist_cm" >= 0)
	AND ("knee_cm" IS NULL OR "knee_cm" >= 0)
	AND ("calf_cm" IS NULL OR "calf_cm" >= 0)
	AND ("ankle_cm" IS NULL OR "ankle_cm" >= 0)
	AND ("back_length_cm" IS NULL OR "back_length_cm" >= 0)
	AND ("outseam_cm" IS NULL OR "outseam_cm" >= 0)
	AND ("body_length_cm" IS NULL OR "body_length_cm" >= 0)
	AND ("nape_to_waist_cm" IS NULL OR "nape_to_waist_cm" >= 0)
	AND ("front_waist_length_cm" IS NULL OR "front_waist_length_cm" >= 0)
	AND ("armhole_cm" IS NULL OR "armhole_cm" >= 0)
	AND ("elbow_cm" IS NULL OR "elbow_cm" >= 0)
	AND ("lower_thigh_cm" IS NULL OR "lower_thigh_cm" >= 0)
	AND ("crotch_depth_cm" IS NULL OR "crotch_depth_cm" >= 0)
	AND ("trouser_length_cm" IS NULL OR "trouser_length_cm" >= 0)
);--> statement-breakpoint

CREATE TABLE "size_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid,
	"performer_id" uuid,
	"personal_client_id" uuid,
	"role" text,
	"gender" text,
	"groups" text[] NOT NULL,
	"phone" text,
	"city" text,
	"group_notes" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "size_profiles_one_subject" CHECK (num_nonnulls("character_id", "performer_id", "personal_client_id") = 1),
	CONSTRAINT "size_profiles_gender_valid" CHECK ("gender" IS NULL OR "gender" IN ('female','male')),
	CONSTRAINT "size_profiles_text_usable" CHECK (
	  ("role" IS NULL OR (btrim("role") <> '' AND length("role") <= 60))
	  AND ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40))
	  AND ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
	),
	CONSTRAINT "size_profiles_groups_bounded" CHECK ("groups" IS NOT NULL AND cardinality("groups") <= 12 AND array_position("groups", NULL) IS NULL),
	CONSTRAINT "size_profiles_group_notes_object" CHECK ("group_notes" IS NOT NULL AND jsonb_typeof("group_notes") = 'object')
);--> statement-breakpoint
ALTER TABLE "size_profiles" ADD CONSTRAINT "size_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "size_profiles" ADD CONSTRAINT "size_profiles_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "size_profiles" ADD CONSTRAINT "size_profiles_performer_id_fk" FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "size_profiles" ADD CONSTRAINT "size_profiles_personal_client_id_fk" FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "size_profiles" ADD CONSTRAINT "size_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "size_profiles_one_per_character" ON "size_profiles" ("character_id") WHERE "character_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "size_profiles_one_per_performer" ON "size_profiles" ("performer_id") WHERE "performer_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "size_profiles_one_per_client" ON "size_profiles" ("personal_client_id") WHERE "personal_client_id" IS NOT NULL;--> statement-breakpoint

CREATE TABLE "measurement_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid,
	"performer_id" uuid,
	"personal_client_id" uuid,
	"project_label" text NOT NULL,
	"movie" text,
	"scene" text,
	"measurements" jsonb NOT NULL,
	"group_notes" jsonb NOT NULL,
	"note" text,
	"measured_on" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_sets_one_subject" CHECK (num_nonnulls("character_id", "performer_id", "personal_client_id") = 1),
	CONSTRAINT "measurement_sets_labels_usable" CHECK (
	  "project_label" IS NOT NULL AND btrim("project_label") <> '' AND length("project_label") <= 120
	  AND ("movie" IS NULL OR (btrim("movie") <> '' AND length("movie") <= 120))
	  AND ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 120))
	  AND ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 4000))
	),
	CONSTRAINT "measurement_sets_json_objects" CHECK (
	  "measurements" IS NOT NULL AND jsonb_typeof("measurements") = 'object'
	  AND "group_notes" IS NOT NULL AND jsonb_typeof("group_notes") = 'object'
	)
);--> statement-breakpoint
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_performer_id_fk" FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_personal_client_id_fk" FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "measurement_sets_subject" ON "measurement_sets" ("character_id", "performer_id", "personal_client_id", "created_at");--> statement-breakpoint

CREATE TABLE "size_charts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"gender" text NOT NULL,
	"rows" jsonb NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "size_charts_gender_valid" CHECK ("gender" IS NOT NULL AND "gender" IN ('female','male')),
	CONSTRAINT "size_charts_rows_shape" CHECK (
	  "rows" IS NOT NULL AND CASE WHEN jsonb_typeof("rows") = 'array' THEN jsonb_array_length("rows") BETWEEN 1 AND 12 ELSE false END
	)
);--> statement-breakpoint
ALTER TABLE "size_charts" ADD CONSTRAINT "size_charts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "size_charts" ADD CONSTRAINT "size_charts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "size_charts_one_per_gender" ON "size_charts" ("org_id", "gender");--> statement-breakpoint

CREATE TABLE "measurement_library_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"training_video_id" text,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_library_settings_video_shape" CHECK ("training_video_id" IS NULL OR "training_video_id" ~ '^[A-Za-z0-9_-]{11}$')
);--> statement-breakpoint
ALTER TABLE "measurement_library_settings" ADD CONSTRAINT "measurement_library_settings_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_library_settings" ADD CONSTRAINT "measurement_library_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "measurement_library_settings_one_per_org" ON "measurement_library_settings" ("org_id");--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['size_profiles','measurement_sets','size_charts','measurement_library_settings'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;
