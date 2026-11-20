-- 0125 · Update 5, Prompt 8 — the portals, and look reviews on the server.
--
-- Look reviews become team data: one review per costume (a look), its rounds
-- of notes or an approval — each by a person, AS their own role on the
-- production (no longer chosen) and FOR the roles that should act — and the
-- numbered markers on its picture. A marker number is one count per look
-- (D29): `UNIQUE (review_id, n)` and `highest_marker`, so a number is never
-- given twice. A look's status is derived from its newest round, never stored.
--
-- A cast member's own space: measurement sets (a master, one per production,
-- custom ones; a shared set is shown to the costume team, never written over
-- their chart), a gallery, and personal mood boards. These belong to a person
-- within the organisation they work in (a guest's is the production's).
CREATE TABLE "look_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"costume_id" uuid NOT NULL,
	"picture_file_id" uuid,
	"highest_marker" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "look_reviews_highest_marker_non_negative" CHECK ("highest_marker" >= 0)
);--> statement-breakpoint
ALTER TABLE "look_reviews" ADD CONSTRAINT "look_reviews_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_reviews" ADD CONSTRAINT "look_reviews_costume_id_fk" FOREIGN KEY ("costume_id") REFERENCES "costumes"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_reviews" ADD CONSTRAINT "look_reviews_picture_file_id_fk" FOREIGN KEY ("picture_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "look_reviews" ADD CONSTRAINT "look_reviews_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "look_reviews_costume_once" ON "look_reviews" ("costume_id");--> statement-breakpoint
CREATE TABLE "look_review_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"by_user" uuid NOT NULL,
	"as_role" text NOT NULL,
	"to_roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "look_review_rounds_kind_valid" CHECK ("kind" IN ('notes','approved')),
	CONSTRAINT "look_review_rounds_as_role_valid" CHECK ("as_role" IN ('designer','assistant','director','producer','cast','crew','production_house')),
	CONSTRAINT "look_review_rounds_to_roles_known" CHECK ("to_roles" <@ ARRAY['designer','assistant','director','producer','cast','crew','production_house']::text[]),
	CONSTRAINT "look_review_rounds_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000)),
	CONSTRAINT "look_review_rounds_approver" CHECK ("kind" <> 'approved' OR "as_role" IN ('designer','director','producer','production_house'))
);--> statement-breakpoint
ALTER TABLE "look_review_rounds" ADD CONSTRAINT "look_review_rounds_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_review_rounds" ADD CONSTRAINT "look_review_rounds_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "look_reviews"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_review_rounds" ADD CONSTRAINT "look_review_rounds_by_user_fk" FOREIGN KEY ("by_user") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "look_review_rounds_review" ON "look_review_rounds" ("review_id","created_at","id");--> statement-breakpoint
CREATE TABLE "look_review_markers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"x" numeric(5,2) NOT NULL,
	"y" numeric(5,2) NOT NULL,
	"note" text NOT NULL,
	CONSTRAINT "look_review_markers_n_positive" CHECK ("n" > 0),
	CONSTRAINT "look_review_markers_x_range" CHECK ("x" >= 0 AND "x" <= 100),
	CONSTRAINT "look_review_markers_y_range" CHECK ("y" >= 0 AND "y" <= 100),
	CONSTRAINT "look_review_markers_note_usable" CHECK (btrim("note") <> '' AND length("note") <= 1000)
);--> statement-breakpoint
ALTER TABLE "look_review_markers" ADD CONSTRAINT "look_review_markers_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_review_markers" ADD CONSTRAINT "look_review_markers_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "look_review_rounds"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_review_markers" ADD CONSTRAINT "look_review_markers_review_id_fk" FOREIGN KEY ("review_id") REFERENCES "look_reviews"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "look_review_markers_number_once" ON "look_review_markers" ("review_id","n");--> statement-breakpoint
CREATE TABLE "cast_measurement_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"project_id" uuid,
	"name" text NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"shared_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cast_measurement_sets_kind_valid" CHECK ("kind" IN ('master','project','custom')),
	CONSTRAINT "cast_measurement_sets_project_iff" CHECK (("kind" = 'project') = ("project_id" IS NOT NULL)),
	CONSTRAINT "cast_measurement_sets_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "cast_measurement_sets_values_object" CHECK (jsonb_typeof("values") = 'object' AND length("values"::text) <= 4000)
);--> statement-breakpoint
ALTER TABLE "cast_measurement_sets" ADD CONSTRAINT "cast_measurement_sets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cast_measurement_sets" ADD CONSTRAINT "cast_measurement_sets_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cast_measurement_sets" ADD CONSTRAINT "cast_measurement_sets_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "cast_measurement_sets_master_once" ON "cast_measurement_sets" ("org_id","user_id") WHERE "kind" = 'master';--> statement-breakpoint
CREATE UNIQUE INDEX "cast_measurement_sets_project_once" ON "cast_measurement_sets" ("user_id","project_id") WHERE "kind" = 'project';--> statement-breakpoint
CREATE TABLE "cast_gallery_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"movie" text,
	"scene" text,
	"role" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cast_gallery_items_kind_valid" CHECK ("kind" IN ('My role','Favourite look','My work','Inspiration')),
	CONSTRAINT "cast_gallery_items_movie_usable" CHECK ("movie" IS NULL OR (btrim("movie") <> '' AND length("movie") <= 120)),
	CONSTRAINT "cast_gallery_items_scene_usable" CHECK ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 120)),
	CONSTRAINT "cast_gallery_items_role_usable" CHECK ("role" IS NULL OR (btrim("role") <> '' AND length("role") <= 120)),
	CONSTRAINT "cast_gallery_items_tags_bounded" CHECK (cardinality("tags") <= 20),
	CONSTRAINT "cast_gallery_items_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "cast_gallery_items" ADD CONSTRAINT "cast_gallery_items_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cast_gallery_items" ADD CONSTRAINT "cast_gallery_items_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cast_gallery_items" ADD CONSTRAINT "cast_gallery_items_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "personal_boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_boards_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80)
);--> statement-breakpoint
ALTER TABLE "personal_boards" ADD CONSTRAINT "personal_boards_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "personal_boards" ADD CONSTRAINT "personal_boards_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE TABLE "personal_board_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"caption" text,
	"position_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_board_images_caption_usable" CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 200)),
	CONSTRAINT "personal_board_images_position_key_shape" CHECK ("position_key" ~ '^[0-9a-zA-Z]{1,40}$')
);--> statement-breakpoint
ALTER TABLE "personal_board_images" ADD CONSTRAINT "personal_board_images_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "personal_board_images" ADD CONSTRAINT "personal_board_images_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "personal_boards"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "personal_board_images" ADD CONSTRAINT "personal_board_images_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['look_reviews','look_review_rounds','look_review_markers','cast_measurement_sets','cast_gallery_items','personal_boards','personal_board_images'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;
