-- 0141 — MADE TO MEASURE AND REFERENCE BOARDS AS THE TEACHER DREW THEM (26 November 2026).
--
-- The teacher's "Made to Measure · CostumeAI Studio" design has two tabs. The
-- first is a board of CLIENTS — a studio's personal clients (0104) — each
-- taken through seven steps: the garments and measurements for the top and
-- the bottom, reference images, a timeline, a budget, a design brief and a
-- review. The second is REFERENCE BOARDS: a designer's own boards of uploads
-- and Pinterest pins, tagged to a project, a movie, a scene and a client,
-- each picture with numbered points and an adjusted look.
--
-- ── made_to_measure_profiles: one per client ──
--
-- What the seven steps keep about a client, beside what personal_clients
-- already holds (the name and the note stay there). Every measurement is in
-- centimetres whatever the client is measured in (`unit` is how the screen
-- shows them), and a measurement not taken is NULL — never a default, so "not
-- taken" and "taken" stay different facts. The top's waist and the bottom's
-- are separate measurements, as the design takes them. Amounts are rupees.
--
-- No column has a DEFAULT: the one writer (PUT /v1/made-to-measure/:client)
-- writes every column, so nothing here is a value no screen chose.
--
-- ── made_to_measure_refs: a client's reference images ──
--
-- Each names an org_files picture. A picture chosen from a reference board is
-- the same file, not a copy, so one picture is a client's reference once.
--
-- ── reference_boards, reference_board_items ──
--
-- A board is the designer's, not a production's: its project, movie and scene
-- are words the designer types (the design offers the studio's own as
-- suggestions), and its client is optional. An item is an uploaded picture or
-- a Pinterest pin; a pin keeps its link, the moment somebody said the picture
-- is its creator's and is kept as an internal reference, and its picture once
-- added. Its points are where on the picture a detail is, in percent; its
-- look is brightness, contrast, saturation and black-and-white.
--
-- ── the CHECKs ──
--
-- Every CHECK on a nullable column decides NULL first (`IS NULL OR`, or
-- `IS NOT NULL AND` where NULL is refused); the iffs compare two total
-- predicates. `points` is tested for being an array BEFORE its length is
-- read, inside a CASE, because AND does not promise to stop early and
-- jsonb_array_length raises on anything else.

CREATE TABLE "made_to_measure_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"gender" text,
	"role" text,
	"photo_file_id" uuid,
	"unit" text NOT NULL,
	"garments_top" text[] NOT NULL,
	"garments_bottom" text[] NOT NULL,
	"custom_top" text[] NOT NULL,
	"custom_bottom" text[] NOT NULL,
	"top_shoulder_cm" numeric(5,1),
	"top_chest_cm" numeric(5,1),
	"top_waist_cm" numeric(5,1),
	"top_sleeve_cm" numeric(5,1),
	"top_neck_cm" numeric(5,1),
	"top_length_cm" numeric(5,1),
	"bottom_waist_cm" numeric(5,1),
	"bottom_hip_cm" numeric(5,1),
	"bottom_inseam_cm" numeric(5,1),
	"bottom_outseam_cm" numeric(5,1),
	"bottom_thigh_cm" numeric(5,1),
	"bottom_rise_cm" numeric(5,1),
	"measure_on" date,
	"approve_on" date,
	"fabric_on" date,
	"fit1_on" date,
	"fit2_on" date,
	"deliver_on" date,
	"budget_cap_inr" numeric(12,2),
	"advance_pct" smallint NOT NULL,
	"fabric_inr" numeric(12,2),
	"labour_inr" numeric(12,2),
	"trims_inr" numeric(12,2),
	"fittings_inr" numeric(12,2),
	"other_inr" numeric(12,2),
	"fit" text,
	"fabric" text,
	"colour" text,
	"scene" text,
	"notes" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "made_to_measure_profiles_gender_valid" CHECK ("gender" IS NULL OR "gender" IN ('female','male')),
	CONSTRAINT "made_to_measure_profiles_role_usable" CHECK ("role" IS NULL OR (btrim("role") <> '' AND length("role") <= 60)),
	CONSTRAINT "made_to_measure_profiles_unit_valid" CHECK ("unit" IS NOT NULL AND "unit" IN ('cm','in')),
	CONSTRAINT "made_to_measure_profiles_garments_bounded" CHECK (
	  "garments_top" IS NOT NULL AND cardinality("garments_top") <= 40 AND array_position("garments_top", NULL) IS NULL
	  AND "garments_bottom" IS NOT NULL AND cardinality("garments_bottom") <= 40 AND array_position("garments_bottom", NULL) IS NULL
	  AND "custom_top" IS NOT NULL AND cardinality("custom_top") <= 40 AND array_position("custom_top", NULL) IS NULL
	  AND "custom_bottom" IS NOT NULL AND cardinality("custom_bottom") <= 40 AND array_position("custom_bottom", NULL) IS NULL
	),
	CONSTRAINT "made_to_measure_profiles_measurements_range" CHECK (
	  ("top_shoulder_cm" IS NULL OR ("top_shoulder_cm" > 0 AND "top_shoulder_cm" < 300))
	  AND ("top_chest_cm" IS NULL OR ("top_chest_cm" > 0 AND "top_chest_cm" < 300))
	  AND ("top_waist_cm" IS NULL OR ("top_waist_cm" > 0 AND "top_waist_cm" < 300))
	  AND ("top_sleeve_cm" IS NULL OR ("top_sleeve_cm" > 0 AND "top_sleeve_cm" < 300))
	  AND ("top_neck_cm" IS NULL OR ("top_neck_cm" > 0 AND "top_neck_cm" < 300))
	  AND ("top_length_cm" IS NULL OR ("top_length_cm" > 0 AND "top_length_cm" < 300))
	  AND ("bottom_waist_cm" IS NULL OR ("bottom_waist_cm" > 0 AND "bottom_waist_cm" < 300))
	  AND ("bottom_hip_cm" IS NULL OR ("bottom_hip_cm" > 0 AND "bottom_hip_cm" < 300))
	  AND ("bottom_inseam_cm" IS NULL OR ("bottom_inseam_cm" > 0 AND "bottom_inseam_cm" < 300))
	  AND ("bottom_outseam_cm" IS NULL OR ("bottom_outseam_cm" > 0 AND "bottom_outseam_cm" < 300))
	  AND ("bottom_thigh_cm" IS NULL OR ("bottom_thigh_cm" > 0 AND "bottom_thigh_cm" < 300))
	  AND ("bottom_rise_cm" IS NULL OR ("bottom_rise_cm" > 0 AND "bottom_rise_cm" < 300))
	),
	CONSTRAINT "made_to_measure_profiles_advance_range" CHECK ("advance_pct" IS NOT NULL AND "advance_pct" BETWEEN 0 AND 100),
	CONSTRAINT "made_to_measure_profiles_money_range" CHECK (
	  ("budget_cap_inr" IS NULL OR "budget_cap_inr" >= 0)
	  AND ("fabric_inr" IS NULL OR "fabric_inr" >= 0)
	  AND ("labour_inr" IS NULL OR "labour_inr" >= 0)
	  AND ("trims_inr" IS NULL OR "trims_inr" >= 0)
	  AND ("fittings_inr" IS NULL OR "fittings_inr" >= 0)
	  AND ("other_inr" IS NULL OR "other_inr" >= 0)
	),
	CONSTRAINT "made_to_measure_profiles_fit_valid" CHECK ("fit" IS NULL OR "fit" IN ('slim','regular','relaxed','period')),
	CONSTRAINT "made_to_measure_profiles_brief_usable" CHECK (
	  ("fabric" IS NULL OR (btrim("fabric") <> '' AND length("fabric") <= 120))
	  AND ("colour" IS NULL OR (btrim("colour") <> '' AND length("colour") <= 120))
	  AND ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 200))
	  AND ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000))
	)
);--> statement-breakpoint
ALTER TABLE "made_to_measure_profiles" ADD CONSTRAINT "made_to_measure_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "made_to_measure_profiles" ADD CONSTRAINT "made_to_measure_profiles_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "made_to_measure_profiles" ADD CONSTRAINT "made_to_measure_profiles_photo_file_id_fk" FOREIGN KEY ("photo_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "made_to_measure_profiles" ADD CONSTRAINT "made_to_measure_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "made_to_measure_profiles_one_per_client" ON "made_to_measure_profiles" ("client_id");--> statement-breakpoint

CREATE TABLE "made_to_measure_refs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"caption" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "made_to_measure_refs_caption_usable" CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 120))
);--> statement-breakpoint
ALTER TABLE "made_to_measure_refs" ADD CONSTRAINT "made_to_measure_refs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "made_to_measure_refs" ADD CONSTRAINT "made_to_measure_refs_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "made_to_measure_refs" ADD CONSTRAINT "made_to_measure_refs_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "made_to_measure_refs" ADD CONSTRAINT "made_to_measure_refs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "made_to_measure_refs_once" ON "made_to_measure_refs" ("client_id","file_id");--> statement-breakpoint

CREATE TABLE "reference_boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"project_label" text,
	"movie" text,
	"scene" text,
	"client_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_boards_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 60),
	CONSTRAINT "reference_boards_tags_usable" CHECK (
	  ("project_label" IS NULL OR (btrim("project_label") <> '' AND length("project_label") <= 120))
	  AND ("movie" IS NULL OR (btrim("movie") <> '' AND length("movie") <= 120))
	  AND ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 120))
	)
);--> statement-breakpoint
ALTER TABLE "reference_boards" ADD CONSTRAINT "reference_boards_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_boards" ADD CONSTRAINT "reference_boards_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "personal_clients"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "reference_boards" ADD CONSTRAINT "reference_boards_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

CREATE TABLE "reference_board_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file_id" uuid,
	"pin_url" text,
	"pin_consented_at" timestamp with time zone,
	"caption" text,
	"category" text NOT NULL,
	"project_label" text,
	"movie" text,
	"scene" text,
	"client_id" uuid,
	"points" jsonb NOT NULL,
	"brightness" smallint NOT NULL,
	"contrast" smallint NOT NULL,
	"saturation" smallint NOT NULL,
	"grayscale" boolean NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_board_items_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('image','pin')),
	CONSTRAINT "reference_board_items_image_has_file" CHECK ("kind" = 'pin' OR "file_id" IS NOT NULL),
	CONSTRAINT "reference_board_items_pin_link_iff" CHECK (("kind" = 'pin') = ("pin_url" IS NOT NULL)),
	CONSTRAINT "reference_board_items_pin_consent_iff" CHECK (("kind" = 'pin') = ("pin_consented_at" IS NOT NULL)),
	CONSTRAINT "reference_board_items_pin_url_shape" CHECK (
	  "pin_url" IS NULL OR (length("pin_url") <= 500 AND "pin_url" ~* '^https?://([a-z0-9-]+\.)*(pinterest\.[a-z.]+|pin\.it)(/|$)')
	),
	CONSTRAINT "reference_board_items_category_valid" CHECK (
	  "category" IS NOT NULL AND "category" IN ('costume','fabric','color','print','embroidery','silhouette','merchandise','other')
	),
	CONSTRAINT "reference_board_items_text_usable" CHECK (
	  ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 200))
	  AND ("project_label" IS NULL OR (btrim("project_label") <> '' AND length("project_label") <= 120))
	  AND ("movie" IS NULL OR (btrim("movie") <> '' AND length("movie") <= 120))
	  AND ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 120))
	),
	CONSTRAINT "reference_board_items_points_shape" CHECK (
	  "points" IS NOT NULL AND CASE WHEN jsonb_typeof("points") = 'array' THEN jsonb_array_length("points") <= 30 ELSE false END
	),
	CONSTRAINT "reference_board_items_look_range" CHECK (
	  "brightness" IS NOT NULL AND "brightness" BETWEEN 50 AND 150
	  AND "contrast" IS NOT NULL AND "contrast" BETWEEN 50 AND 150
	  AND "saturation" IS NOT NULL AND "saturation" BETWEEN 0 AND 200
	)
);--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "reference_boards"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "personal_clients"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "reference_board_items_board" ON "reference_board_items" ("board_id","created_at","id");--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['made_to_measure_profiles','made_to_measure_refs','reference_boards','reference_board_items'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;
