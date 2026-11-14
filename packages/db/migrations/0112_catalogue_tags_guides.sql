-- 0112 · A WORKSHOP'S CATALOGUE, ITS TAG KINDS, AND THE MEASUREMENT GUIDE.
--
-- preview25 (layers 24–25): the designer's tailor profile opens on the
-- workshop's catalogue — each piece with what it was made for, its consumption,
-- its cost price and what it was charged — and its Measurement Guide is filled
-- per character, per garment type, then sent as a request (0111).

-- ── The catalogue ────────────────────────────────────────────────────────────
-- Five facts about a catalogue piece. Only a `vendor_work` row may carry them:
-- the same table holds closets, references and prints, which have none.
ALTER TABLE "library_items" ADD COLUMN "made_for" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "made_for_name" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "consumption" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "cost_minor" bigint;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "price_minor" bigint;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "currency" text;--> statement-breakpoint
-- `library` is NOT NULL and IS NULL is total, so this is TRUE or FALSE.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_catalogue_only_on_work" CHECK (
  "library" = 'vendor_work'
  OR ("made_for" IS NULL AND "made_for_name" IS NULL AND "consumption" IS NULL
      AND "cost_minor" IS NULL AND "price_minor" IS NULL AND "currency" IS NULL)
);--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_made_for_usable"
  CHECK ("made_for" IS NULL OR (btrim("made_for") <> '' AND length("made_for") <= 40));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_made_for_name_usable"
  CHECK ("made_for_name" IS NULL OR (btrim("made_for_name") <> '' AND length("made_for_name") <= 120));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_consumption_usable"
  CHECK ("consumption" IS NULL OR (btrim("consumption") <> '' AND length("consumption") <= 120));--> statement-breakpoint
-- Money: amounts are minor units, never negative, and a currency goes with an
-- amount — required when either is set, refused when neither is.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_catalogue_money" CHECK (
  ("cost_minor" IS NULL AND "price_minor" IS NULL AND "currency" IS NULL)
  OR ("currency" IS NOT NULL AND "currency" ~ '^[A-Z]{3}$'
      AND ("cost_minor" IS NOT NULL OR "price_minor" IS NOT NULL)
      AND ("cost_minor" IS NULL OR "cost_minor" >= 0)
      AND ("price_minor" IS NULL OR "price_minor" >= 0))
);--> statement-breakpoint

-- ── A tag is a category or a service ─────────────────────────────────────────
-- NOT NULL with NO DEFAULT: every writer names the kind. Existing tags were
-- the profile's free tags, which the catalogue reads as categories.
ALTER TABLE "vendor_tags" ADD COLUMN "kind" text;--> statement-breakpoint
UPDATE "vendor_tags" SET "kind" = 'category' WHERE "kind" IS NULL;--> statement-breakpoint
ALTER TABLE "vendor_tags" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD CONSTRAINT "vendor_tags_kind_valid"
  CHECK ("kind" IN ('category','service'));--> statement-breakpoint
-- "Embroidery" is both a category and a service in the design, so a word is
-- unique per workshop PER KIND.
DROP INDEX "vendor_tags_one_per_vendor";--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_tags_one_per_vendor_kind" ON "vendor_tags" ("vendor_id", "kind", lower("tag"));--> statement-breakpoint

-- ── An org's own garment types ───────────────────────────────────────────────
-- The nine built-in types (Trouser, Jeans, Jacket, Shirt, T-shirt, Hoodie,
-- Blazer, Casual blazer, Tuxedo — preview25's GARMENT_MEAS) are a constant in
-- code, read by the API and the page. They are NOT copied into this table per
-- org: a seeded copy per org is exactly the fresh-org trap CLAUDE.md records
-- (seedVocabulary). This table holds what a person added with "Add your
-- product", and nothing else.

-- A list of labels, each present and short. NULL items are refused: `x IS NOT
-- NULL` is total, so the aggregate is never UNKNOWN; an empty list is TRUE
-- here and refused by the cardinality CHECK beside it.
CREATE OR REPLACE FUNCTION app.labels_usable(items text[], max_len integer)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(bool_and(x IS NOT NULL AND btrim(x) <> '' AND length(x) <= max_len), true)
  FROM unnest(items) AS x
$$;--> statement-breakpoint

CREATE TABLE "garment_measure_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"points" text[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garment_measure_types_name_usable"
	  CHECK (btrim("name") <> '' AND length("name") <= 40),
	CONSTRAINT "garment_measure_types_points_counted"
	  CHECK (cardinality("points") BETWEEN 1 AND 24),
	CONSTRAINT "garment_measure_types_points_usable"
	  CHECK (app.labels_usable("points", 40))
);--> statement-breakpoint
ALTER TABLE "garment_measure_types" ADD CONSTRAINT "garment_measure_types_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "garment_measure_types" ADD CONSTRAINT "garment_measure_types_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "garment_measure_types_one_name" ON "garment_measure_types" ("org_id", lower("name"));--> statement-breakpoint

-- ── The measurement guide ────────────────────────────────────────────────────
-- One guide per send: a production, a workshop, optionally a scene (by derived
-- key) and a shot, and per character per garment type the values typed — as
-- typed, with the unit the person used, never converted on the way in.
CREATE TABLE "measurement_guides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"scene_key" text,
	"shot" text,
	"request_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_guides_scene_key_is_derived"
	  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "measurement_guides_shot_usable"
	  CHECK ("shot" IS NULL OR (btrim("shot") <> '' AND length("shot") <= 80))
);--> statement-breakpoint
ALTER TABLE "measurement_guides" ADD CONSTRAINT "measurement_guides_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guides" ADD CONSTRAINT "measurement_guides_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guides" ADD CONSTRAINT "measurement_guides_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "measurement_guides" ADD CONSTRAINT "measurement_guides_request_id_tailor_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "measurement_guides" ADD CONSTRAINT "measurement_guides_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "measurement_guides_vendor_idx" ON "measurement_guides" ("vendor_id", "project_id");--> statement-breakpoint

CREATE TABLE "measurement_guide_values" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"guide_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"garment_type" text NOT NULL,
	"point" text NOT NULL,
	"value_text" text NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "measurement_guide_values_garment_usable"
	  CHECK (btrim("garment_type") <> '' AND length("garment_type") <= 40),
	CONSTRAINT "measurement_guide_values_point_usable"
	  CHECK (btrim("point") <> '' AND length("point") <= 40),
	CONSTRAINT "measurement_guide_values_value_usable"
	  CHECK (btrim("value_text") <> '' AND length("value_text") <= 20),
	-- Where the value came from: typed by a person, or filled from the cast's
	-- size chart. A prefilled value says so all the way to the workshop.
	CONSTRAINT "measurement_guide_values_source_valid"
	  CHECK ("source" IN ('typed','size_chart'))
);--> statement-breakpoint
ALTER TABLE "measurement_guide_values" ADD CONSTRAINT "measurement_guide_values_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guide_values" ADD CONSTRAINT "measurement_guide_values_guide_id_measurement_guides_id_fk"
  FOREIGN KEY ("guide_id") REFERENCES "measurement_guides"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guide_values" ADD CONSTRAINT "measurement_guide_values_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "measurement_guide_values_one_value" ON "measurement_guide_values"
  ("guide_id", "character_id", "garment_type", "point");--> statement-breakpoint

-- One image per character per guide: a chart, a reference fit or a fitting photo.
CREATE TABLE "measurement_guide_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"guide_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_guide_images_is_whole" CHECK (
	  btrim("storage_key") <> '' AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0
	  AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif')
	)
);--> statement-breakpoint
ALTER TABLE "measurement_guide_images" ADD CONSTRAINT "measurement_guide_images_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guide_images" ADD CONSTRAINT "measurement_guide_images_guide_id_measurement_guides_id_fk"
  FOREIGN KEY ("guide_id") REFERENCES "measurement_guides"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_guide_images" ADD CONSTRAINT "measurement_guide_images_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "measurement_guide_images_one_per_character" ON "measurement_guide_images" ("guide_id", "character_id");--> statement-breakpoint

-- ── The measurement chart ────────────────────────────────────────────────────
-- An uploaded "how we measure" figure for the org's glossary. The newest
-- upload is the chart in use; older ones stay, attributed, as the record of
-- what was sent when.
CREATE TABLE "measurement_charts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"removed_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "measurement_charts_is_whole" CHECK (
	  btrim("storage_key") <> '' AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0
	  AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif')
	)
);--> statement-breakpoint
ALTER TABLE "measurement_charts" ADD CONSTRAINT "measurement_charts_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "measurement_charts" ADD CONSTRAINT "measurement_charts_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "measurement_charts_org_idx" ON "measurement_charts" ("org_id", "created_at");--> statement-breakpoint

ALTER TABLE "garment_measure_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "garment_measure_types" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "garment_measure_types_org_isolation" ON "garment_measure_types" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "measurement_guides" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_guides" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "measurement_guides_org_isolation" ON "measurement_guides" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "measurement_guide_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_guide_values" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "measurement_guide_values_org_isolation" ON "measurement_guide_values" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "measurement_guide_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_guide_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "measurement_guide_images_org_isolation" ON "measurement_guide_images" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "measurement_charts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "measurement_charts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "measurement_charts_org_isolation" ON "measurement_charts" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
