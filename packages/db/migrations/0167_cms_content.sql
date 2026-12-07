-- ════════════════════════════════════════════════════════════════════════════
-- 0167 · SIR'S CMS, OUR CONTENT — what the platform itself owns and shows to
-- every studio (design/uploads/costume-cms-7dec.html: designstudio, merch,
-- components, sizes, measure, and his card editor).
--
--   cms_images          every picture his forms upload: kept under
--                       `cms/<sha256>` in the API's storage. An item names an
--                       image by its sha, and the foreign key means it can only
--                       name one the server stored.
--   cms_designs         his Design Studio library: title, his seven
--                       categories, a price in rupees (0 is free), Published /
--                       Draft / In review, an image. The author is the admin
--                       who uploaded it.
--   cms_merch_products  his Movie Merchandise catalogue. A price starts at
--                       ₹2,000 (his rule, kept here too). `sold` stays 0 until
--                       orders exist: the orders side increments it; nothing
--                       here invents a sale.
--   cms_components      his Components: five groups, seven eras, a region.
--   cms_size_charts     his Size Universe: name, unit, how-to note, the column
--                       titles and the sizes, as validated arrays.
--   cms_measurements    his Measurements library, seeded with the 22
--                       definitions he wrote (MN), word for word.
--   cms_content_events  what users do with them: a free design downloaded, a
--                       component saved. His Downloads and Saves columns are
--                       COUNTS OF THESE ROWS, never a stored number.
--   cms_card_styles     his card editor: how one item's card looks to users,
--                       for any of his seven kinds (market, ds, merch, comp,
--                       shop, fl, ws), so the other groups' pages can use it.
--
-- Every table is read and written only through the functions below (one
-- SELECT policy that can never match). Admin functions check his module,
-- Content; every write leaves one admin_audit row. The `our_*` functions are
-- what users read: published rows only, inside a studio's context.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 0. images ──
CREATE TABLE "cms_images" (
	"sha256" text PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"purpose" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_images_sha_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "cms_images_type_valid" CHECK ("content_type" IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "cms_images_size_valid" CHECK ("byte_size" > 0 AND "byte_size" <= 8388608),
	CONSTRAINT "cms_images_purpose_shape" CHECK ("purpose" ~ '^[a-z][a-z_]{1,30}$')
);--> statement-breakpoint
ALTER TABLE "cms_images" ADD CONSTRAINT "cms_images_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a purpose is lowercase letters and underscores, never an organisation's id.
CREATE POLICY "cms_images_functions_only" ON "cms_images" FOR SELECT USING ("purpose" = app.current_org()::text);--> statement-breakpoint

-- ── 1. his Design Studio library ──
CREATE TABLE "cms_designs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"price_rupees" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"image_sha" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_designs_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 120),
	-- His DSC, word for word.
	CONSTRAINT "cms_designs_category_valid" CHECK ("category" IN ('Design customization', 'Fit sheet', 'Tech pack', 'Mood board template', '3D design', 'Pattern', 'Style board')),
	-- Rupees, whole. 0 is free.
	CONSTRAINT "cms_designs_price_range" CHECK ("price_rupees" >= 0 AND "price_rupees" <= 10000000),
	CONSTRAINT "cms_designs_status_valid" CHECK ("status" IN ('Published', 'Draft', 'In review'))
);--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_image_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_designs_ref" ON "cms_designs" ("ref");--> statement-breakpoint
ALTER TABLE "cms_designs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_designs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a status is one of three words, never an organisation's id.
CREATE POLICY "cms_designs_functions_only" ON "cms_designs" FOR SELECT USING ("status" = app.current_org()::text);--> statement-breakpoint

-- ── 2. his Movie Merchandise catalogue ──
CREATE TABLE "cms_merch_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
	"name" text NOT NULL,
	"product_type" text NOT NULL,
	"price_rupees" integer NOT NULL,
	"moq" integer NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"sold" integer DEFAULT 0 NOT NULL,
	"template" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"image_sha" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_merch_products_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	-- His MT, word for word.
	CONSTRAINT "cms_merch_products_type_valid" CHECK ("product_type" IN ('T-shirt', 'Hoodie', 'Cap', 'Tote bag', 'Poster', 'Mug', 'Jacket', 'Phone case', 'Notebook', 'Scarf')),
	-- His rule: "Merchandise prices start at ₹2,000".
	CONSTRAINT "cms_merch_products_price_floor" CHECK ("price_rupees" >= 2000 AND "price_rupees" <= 10000000),
	CONSTRAINT "cms_merch_products_moq_range" CHECK ("moq" >= 1 AND "moq" <= 1000000),
	CONSTRAINT "cms_merch_products_stock_range" CHECK ("stock" >= 0 AND "stock" <= 10000000),
	-- Raised by orders only; never below nothing.
	CONSTRAINT "cms_merch_products_sold_counted" CHECK ("sold" >= 0),
	CONSTRAINT "cms_merch_products_template_valid" CHECK ("template" IN ('Fabric.js canvas', 'Flat mockup', '3D mockup')),
	CONSTRAINT "cms_merch_products_status_valid" CHECK ("status" IN ('Live', 'Draft', 'Hidden'))
);--> statement-breakpoint
ALTER TABLE "cms_merch_products" ADD CONSTRAINT "cms_merch_products_image_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_merch_products" ADD CONSTRAINT "cms_merch_products_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_merch_products" ADD CONSTRAINT "cms_merch_products_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_merch_products_ref" ON "cms_merch_products" ("ref");--> statement-breakpoint
ALTER TABLE "cms_merch_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_merch_products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_merch_products_functions_only" ON "cms_merch_products" FOR SELECT USING ("status" = app.current_org()::text);--> statement-breakpoint

-- ── 3. his Components ──
CREATE TABLE "cms_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
	"name" text NOT NULL,
	"group_name" text NOT NULL,
	"era" text NOT NULL,
	"region" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"image_sha" text,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_components_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	-- His CC's five groups.
	CONSTRAINT "cms_components_group_valid" CHECK ("group_name" IN ('Garments', 'Embroideries', 'Prints', 'Accessories', 'Fabrics')),
	CONSTRAINT "cms_components_era_valid" CHECK ("era" IN ('Ancient', 'Mughal', 'Colonial', '1920s', '1950s', 'Contemporary', 'Regional')),
	-- No region said is NULL, decided first; a region said is a real one.
	CONSTRAINT "cms_components_region_usable" CHECK ("region" IS NULL OR (btrim("region") <> '' AND length("region") <= 80)),
	CONSTRAINT "cms_components_status_valid" CHECK ("status" IN ('Published', 'Draft'))
);--> statement-breakpoint
ALTER TABLE "cms_components" ADD CONSTRAINT "cms_components_image_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_components" ADD CONSTRAINT "cms_components_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_components" ADD CONSTRAINT "cms_components_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_components_ref" ON "cms_components" ("ref");--> statement-breakpoint
ALTER TABLE "cms_components" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_components" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_components_functions_only" ON "cms_components" FOR SELECT USING ("status" = app.current_org()::text);--> statement-breakpoint

-- ── 4. his Size Universe ──
-- A chart's shape: two to thirteen column titles, each named and none twice (the first titles the
-- label column, "Size" or "Age"); at most sixty sizes, each as long as the titles, its label named and
-- none twice — a size label is what a person reads out, so it identifies one row; and every other
-- cell a number from 0 to 999, or nothing (a cell nobody filled is empty, never a made-up 0).
-- Written with IFs so nothing is read before its type is known.
CREATE OR REPLACE FUNCTION app.cms_size_chart_shape(p_headers jsonb, p_sizes jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE n integer; h jsonb; r jsonb; x jsonb; i integer; t text; seen text[] := '{}'; labels text[] := '{}';
BEGIN
  IF p_headers IS NULL OR p_sizes IS NULL OR jsonb_typeof(p_headers) <> 'array' OR jsonb_typeof(p_sizes) <> 'array' THEN RETURN false; END IF;
  n := jsonb_array_length(p_headers);
  IF n < 2 OR n > 13 OR jsonb_array_length(p_sizes) > 60 THEN RETURN false; END IF;
  FOR h IN SELECT e FROM jsonb_array_elements(p_headers) e LOOP
    IF jsonb_typeof(h) <> 'string' THEN RETURN false; END IF;
    t := lower(btrim(h #>> '{}'));
    IF t = '' OR length(h #>> '{}') > 40 OR t = ANY(seen) THEN RETURN false; END IF;
    seen := seen || t;
  END LOOP;
  FOR r IN SELECT e FROM jsonb_array_elements(p_sizes) e LOOP
    IF jsonb_typeof(r) <> 'array' OR jsonb_array_length(r) <> n OR jsonb_typeof(r -> 0) <> 'string' THEN RETURN false; END IF;
    t := lower(btrim(r ->> 0));
    IF t = '' OR length(r ->> 0) > 24 OR t = ANY(labels) THEN RETURN false; END IF;
    labels := labels || t;
    FOR i IN 1 .. n - 1 LOOP
      x := r -> i;
      CONTINUE WHEN jsonb_typeof(x) = 'null';
      IF jsonb_typeof(x) <> 'number' OR (x #>> '{}')::numeric < 0 OR (x #>> '{}')::numeric > 999 THEN RETURN false; END IF;
    END LOOP;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint
CREATE TABLE "cms_size_charts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"unit" text DEFAULT 'cm' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"headers" jsonb NOT NULL,
	"sizes" jsonb NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_size_charts_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 60),
	CONSTRAINT "cms_size_charts_unit_valid" CHECK ("unit" IN ('cm', 'in')),
	CONSTRAINT "cms_size_charts_note_bounded" CHECK (length("note") <= 1000),
	-- Both NOT NULL, and the function answers false (never NULL) for anything it does not accept.
	CONSTRAINT "cms_size_charts_shape" CHECK (app.cms_size_chart_shape("headers", "sizes"))
);--> statement-breakpoint
ALTER TABLE "cms_size_charts" ADD CONSTRAINT "cms_size_charts_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_size_charts" ADD CONSTRAINT "cms_size_charts_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- A chart's name is its tab: two tabs with one name could not be told apart.
CREATE UNIQUE INDEX "cms_size_charts_name" ON "cms_size_charts" (lower(btrim("name")));--> statement-breakpoint
ALTER TABLE "cms_size_charts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_size_charts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a unit is cm or in, never an organisation's id.
CREATE POLICY "cms_size_charts_functions_only" ON "cms_size_charts" FOR SELECT USING ("unit" = app.current_org()::text);--> statement-breakpoint

-- ── 5. his Measurements library ──
CREATE TABLE "cms_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" integer GENERATED ALWAYS AS IDENTITY NOT NULL,
	"name" text NOT NULL,
	"body_area" text NOT NULL,
	"unit" text DEFAULT 'cm' NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"how" text DEFAULT '' NOT NULL,
	"image_sha" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"position" integer NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_measurements_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 60),
	-- His MG, word for word.
	CONSTRAINT "cms_measurements_area_valid" CHECK ("body_area" IN ('Upper body', 'Lower body', 'Full body', 'Head and neck', 'Hands and feet')),
	CONSTRAINT "cms_measurements_unit_valid" CHECK ("unit" IN ('cm', 'in')),
	CONSTRAINT "cms_measurements_how_bounded" CHECK (length("how") <= 1000),
	CONSTRAINT "cms_measurements_status_valid" CHECK ("status" IN ('Published', 'Draft'))
);--> statement-breakpoint
ALTER TABLE "cms_measurements" ADD CONSTRAINT "cms_measurements_image_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_measurements" ADD CONSTRAINT "cms_measurements_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_measurements" ADD CONSTRAINT "cms_measurements_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_measurements_ref" ON "cms_measurements" ("ref");--> statement-breakpoint
-- One definition per name: a guide with two "Waist"s tells a tailor two things.
CREATE UNIQUE INDEX "cms_measurements_name" ON "cms_measurements" (lower(btrim("name")));--> statement-breakpoint
ALTER TABLE "cms_measurements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_measurements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_measurements_functions_only" ON "cms_measurements" FOR SELECT USING ("status" = app.current_org()::text);--> statement-breakpoint
-- His 22 definitions (MN), word for word, in his order; required as his file marks them (the first nine and Height).
INSERT INTO "cms_measurements" ("name", "body_area", "unit", "required", "how", "status", "position") VALUES
  ('Chest', 'Upper body', 'cm', true, 'Around the fullest part of the chest, under the arms.', 'Published', 1),
  ('Bust', 'Upper body', 'cm', true, 'Around the fullest part of the bust.', 'Published', 2),
  ('Under bust', 'Upper body', 'cm', true, 'Directly under the bust, around the ribcage.', 'Published', 3),
  ('Waist', 'Upper body', 'cm', true, 'Around the natural waist, the narrowest part.', 'Published', 4),
  ('Shoulder', 'Upper body', 'cm', true, 'From one shoulder point to the other across the back.', 'Published', 5),
  ('Across back', 'Upper body', 'cm', true, 'Between the armholes, 15 cm below the neck.', 'Published', 6),
  ('Sleeve length', 'Upper body', 'cm', true, 'From the shoulder point to the wrist, arm slightly bent.', 'Published', 7),
  ('Armhole', 'Upper body', 'cm', true, 'Around the arm at the base of the shoulder.', 'Published', 8),
  ('Bicep', 'Upper body', 'cm', true, 'Around the fullest part of the upper arm.', 'Published', 9),
  ('Hip', 'Lower body', 'cm', false, 'Around the fullest part of the hips.', 'Published', 10),
  ('Thigh', 'Lower body', 'cm', false, 'Around the fullest part of the thigh.', 'Published', 11),
  ('Inseam', 'Lower body', 'cm', false, 'From the crotch to the ankle bone.', 'Published', 12),
  ('Rise', 'Lower body', 'cm', false, 'From the crotch seam to the waistband.', 'Published', 13),
  ('Knee', 'Lower body', 'cm', false, 'Around the knee, standing.', 'Published', 14),
  ('Ankle', 'Lower body', 'cm', false, 'Around the ankle bone.', 'Published', 15),
  ('Height', 'Full body', 'cm', true, 'Standing straight without shoes.', 'Published', 16),
  ('Kurta length', 'Full body', 'cm', false, 'From the shoulder to the desired hem.', 'Published', 17),
  ('Gown length', 'Full body', 'cm', false, 'From the shoulder to the floor.', 'Published', 18),
  ('Neck', 'Head and neck', 'cm', false, 'Around the base of the neck.', 'Published', 19),
  ('Head circumference', 'Head and neck', 'cm', false, 'Around the forehead, above the ears (for pagdi and caps).', 'Published', 20),
  ('Wrist', 'Hands and feet', 'cm', false, 'Around the wrist bone.', 'Published', 21),
  ('Foot length', 'Hands and feet', 'cm', false, 'Heel to the longest toe.', 'Published', 22);--> statement-breakpoint

-- ── 6. what users do with them ──
CREATE TABLE "cms_content_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"design_id" uuid,
	"component_id" uuid,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_content_events_kind_valid" CHECK ("kind" IN ('design_download', 'component_save')),
	-- A download names a design and nothing else; a save names a component and nothing else.
	-- kind is NOT NULL and IS [NOT] NULL is total, so this is never UNKNOWN.
	CONSTRAINT "cms_content_events_names_its_item" CHECK (
		("kind" = 'design_download' AND "design_id" IS NOT NULL AND "component_id" IS NULL)
		OR ("kind" = 'component_save' AND "component_id" IS NOT NULL AND "design_id" IS NULL))
);--> statement-breakpoint
ALTER TABLE "cms_content_events" ADD CONSTRAINT "cms_content_events_design_fk" FOREIGN KEY ("design_id") REFERENCES "cms_designs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_content_events" ADD CONSTRAINT "cms_content_events_component_fk" FOREIGN KEY ("component_id") REFERENCES "cms_components"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_content_events" ADD CONSTRAINT "cms_content_events_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- A person saves a component once; saving again is the same save.
CREATE UNIQUE INDEX "cms_content_events_one_save" ON "cms_content_events" ("component_id", "user_id") WHERE "kind" = 'component_save';--> statement-breakpoint
CREATE INDEX "cms_content_events_downloads" ON "cms_content_events" ("design_id") WHERE "kind" = 'design_download';--> statement-breakpoint
ALTER TABLE "cms_content_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_content_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a kind is one of two words, never an organisation's id.
CREATE POLICY "cms_content_events_functions_only" ON "cms_content_events" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint

-- ── 7. his card editor ──
-- His `cdef`: the keys a card's style may carry and what each may hold. Anything else is refused.
CREATE OR REPLACE FUNCTION app.cms_card_style_valid(p jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text; v jsonb; s text; n numeric;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN false; END IF;
  FOR k, v IN SELECT e.key, e.value FROM jsonb_each(p) e LOOP
    IF k IN ('auto', 'sB', 'sP', 'sM', 'sT', 'sD', 'sBtn') THEN
      IF jsonb_typeof(v) <> 'boolean' THEN RETURN false; END IF;
      CONTINUE;
    END IF;
    IF k = 'rad' THEN
      IF jsonb_typeof(v) <> 'number' THEN RETURN false; END IF;
      n := (v #>> '{}')::numeric;
      IF n <> trunc(n) OR n < 0 OR n > 28 THEN RETURN false; END IF;
      CONTINUE;
    END IF;
    IF jsonb_typeof(v) <> 'string' THEN RETURN false; END IF;
    s := v #>> '{}';
    IF k IN ('sub', 'tag', 'badge', 'btn') THEN
      IF length(s) > 80 THEN RETURN false; END IF;
    ELSIF k = 'desc' THEN
      IF length(s) > 400 THEN RETURN false; END IF;
    ELSIF k = 'icon' THEN
      -- His ICONS.
      IF s NOT IN ('image', 'box', 'cart', 'pen', 'scissors', 'layers', 'shop', 'users', 'target', 'heart', 'star', 'flag', 'coin', 'film', 'building', 'briefcase') THEN RETURN false; END IF;
    ELSIF k IN ('accent', 'hover', 'bg') THEN
      IF s !~ '^#[0-9a-fA-F]{6}$' THEN RETURN false; END IF;
    ELSIF k = 'img' THEN
      -- An uploaded image's sha, or none.
      IF s <> '' AND s !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
    ELSE
      RETURN false;
    END IF;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint
CREATE TABLE "cms_card_styles" (
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"style" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_card_styles_pkey" PRIMARY KEY ("kind", "item_id"),
	-- His KD's seven kinds.
	CONSTRAINT "cms_card_styles_kind_valid" CHECK ("kind" IN ('market', 'ds', 'merch', 'comp', 'shop', 'fl', 'ws')),
	-- An item's identity (a uuid, or another group's key), never a position.
	CONSTRAINT "cms_card_styles_item_shape" CHECK ("item_id" ~ '^[A-Za-z0-9:_-]{1,80}$'),
	CONSTRAINT "cms_card_styles_style_valid" CHECK (app.cms_card_style_valid("style"))
);--> statement-breakpoint
ALTER TABLE "cms_card_styles" ADD CONSTRAINT "cms_card_styles_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_card_styles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_card_styles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a kind is one of seven short words, never an organisation's id.
CREATE POLICY "cms_card_styles_functions_only" ON "cms_card_styles" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint

-- ════════════════════════════════════════════════════════════════════════════
-- FUNCTIONS
-- ════════════════════════════════════════════════════════════════════════════

-- The admin a row names, as his tables print a person; a removed account says so.
CREATE OR REPLACE FUNCTION app.cms_content_person(p_user uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT coalesce(nullif(btrim(u.display_name), ''), u.email) FROM users u WHERE u.id = p_user), 'A former admin')
$$;--> statement-breakpoint
-- An image an item names must be one the server stored. NULL names none.
CREATE OR REPLACE FUNCTION app.cms_content_image(p_sha text) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_sha IS NULL OR p_sha = '' THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM cms_images WHERE sha256 = p_sha) THEN
    RAISE EXCEPTION 'That image was not uploaded. Choose it again.' USING ERRCODE = '22023';
  END IF;
  RETURN p_sha;
END;
$$;--> statement-breakpoint
-- A card's saved style, or NULL when it has none (the page draws his defaults).
CREATE OR REPLACE FUNCTION app.cms_content_card(p_kind text, p_item uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.style FROM cms_card_styles s WHERE s.kind = p_kind AND s.item_id = p_item::text
$$;--> statement-breakpoint

-- ── images ──
-- The API has written the bytes under cms/<sha>; this records them. Uploading the same picture twice is one image.
CREATE OR REPLACE FUNCTION app.cms_image_record(p_sha text, p_type text, p_size integer, p_purpose text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms(NULL); v_new boolean;
BEGIN
  INSERT INTO cms_images (sha256, content_type, byte_size, purpose, created_by) VALUES (p_sha, p_type, p_size, p_purpose, v_admin)
  ON CONFLICT (sha256) DO NOTHING;
  v_new := FOUND;
  IF v_new THEN
    PERFORM app.cms_audit(v_admin, 'image.upload', 'storage', 'cms/' || p_sha, NULL, NULL,
      jsonb_build_object('type', p_type, 'bytes', p_size, 'purpose', p_purpose));
  END IF;
  RETURN v_new;
END;
$$;--> statement-breakpoint

-- ── 1. designs ──
CREATE OR REPLACE FUNCTION app.cms_design_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('title', d.title, 'cat', d.category, 'price', d.price_rupees, 'status', d.status, 'img', d.image_sha)
  FROM cms_designs d WHERE d.id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_design_check(p_title text, p_category text, p_price integer, p_status text) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF btrim(coalesce(p_title, '')) = '' THEN RAISE EXCEPTION 'Add a title' USING ERRCODE = '22023'; END IF;
  IF length(btrim(p_title)) > 120 THEN RAISE EXCEPTION 'A title is 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_category IS NULL OR p_category NOT IN ('Design customization', 'Fit sheet', 'Tech pack', 'Mood board template', '3D design', 'Pattern', 'Style board') THEN
    RAISE EXCEPTION 'Pick one of the categories.' USING ERRCODE = '22023';
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_price > 10000000 THEN
    RAISE EXCEPTION 'The price is in whole rupees: 0 for free, at most 1,00,00,000.' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('Published', 'Draft', 'In review') THEN
    RAISE EXCEPTION 'Pick Published, Draft or In review.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_designs() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', d.id, 'ref', 'DS-' || d.ref, 'title', d.title, 'cat', d.category, 'price', d.price_rupees, 'status', d.status,
      'img', d.image_sha, 'imgs', CASE WHEN d.image_sha IS NULL THEN 0 ELSE 1 END,
      'dl', (SELECT count(*) FROM cms_content_events e WHERE e.kind = 'design_download' AND e.design_id = d.id),
      'author', app.cms_content_person(d.created_by), 'updatedAt', d.updated_at, 'card', app.cms_content_card('ds', d.id))
    ORDER BY d.created_at DESC, d.id) FROM cms_designs d), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- New (p_id NULL) or edited. A NULL image keeps the one it has.
CREATE OR REPLACE FUNCTION app.cms_design_save(p_id uuid, p_title text, p_category text, p_price integer, p_status text, p_image text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_id uuid; v_before jsonb; v_img text;
BEGIN
  PERFORM app.cms_design_check(p_title, p_category, p_price, p_status);
  v_img := app.cms_content_image(p_image);
  IF p_id IS NULL THEN
    INSERT INTO cms_designs (title, category, price_rupees, status, image_sha, created_by, updated_by)
    VALUES (btrim(p_title), p_category, p_price, p_status, v_img, v_admin, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'design.upload', 'design', v_id::text, NULL, NULL, app.cms_design_snap(v_id));
    RETURN v_id;
  END IF;
  v_before := app.cms_design_snap(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such design.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_designs SET title = btrim(p_title), category = p_category, price_rupees = p_price, status = p_status,
    image_sha = coalesce(v_img, image_sha), updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'design.edit', 'design', p_id::text, NULL, v_before, app.cms_design_snap(p_id));
  RETURN p_id;
END;
$$;--> statement-breakpoint
-- His Publish, Unpublish and the bulk Publish / Move to draft: one audit row for the act, naming every design it moved.
CREATE OR REPLACE FUNCTION app.cms_designs_set_status(p_ids uuid[], p_status text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_moved uuid[];
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('Published', 'Draft', 'In review') THEN RAISE EXCEPTION 'Pick Published, Draft or In review.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_ids), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one design.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM cms_designs WHERE id = ANY(p_ids)) <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'There is no such design.' USING ERRCODE = 'P0002';
  END IF;
  WITH moved AS (UPDATE cms_designs SET status = p_status, updated_by = v_admin, updated_at = now()
                 WHERE id = ANY(p_ids) AND status <> p_status RETURNING id)
  SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  IF v_moved IS NULL THEN RETURN 0; END IF;
  PERFORM app.cms_audit(v_admin, CASE p_status WHEN 'Published' THEN 'design.publish' WHEN 'Draft' THEN 'design.unpublish' ELSE 'design.review' END,
    'design', CASE WHEN cardinality(v_moved) = 1 THEN v_moved[1]::text ELSE cardinality(v_moved) || ' designs' END, NULL,
    NULL, jsonb_build_object('status', p_status, 'ids', to_jsonb(v_moved)));
  RETURN cardinality(v_moved);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_design_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb := app.cms_design_snap(p_id);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such design.' USING ERRCODE = 'P0002'; END IF;
  v_before := v_before || jsonb_build_object('downloads', (SELECT count(*) FROM cms_content_events WHERE kind = 'design_download' AND design_id = p_id),
    'card', app.cms_content_card('ds', p_id));
  DELETE FROM cms_card_styles WHERE kind = 'ds' AND item_id = p_id::text;
  DELETE FROM cms_designs WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'design.delete', 'design', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 2. merchandise ──
CREATE OR REPLACE FUNCTION app.cms_merch_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', m.name, 'type', m.product_type, 'price', m.price_rupees, 'moq', m.moq, 'stock', m.stock,
    'tpl', m.template, 'status', m.status, 'img', m.image_sha)
  FROM cms_merch_products m WHERE m.id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_merch_check(p_name text, p_type text, p_price integer, p_moq integer, p_stock integer, p_template text, p_status text) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'Add a name' USING ERRCODE = '22023'; END IF;
  IF length(btrim(p_name)) > 120 THEN RAISE EXCEPTION 'A name is 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_type IS NULL OR p_type NOT IN ('T-shirt', 'Hoodie', 'Cap', 'Tote bag', 'Poster', 'Mug', 'Jacket', 'Phone case', 'Notebook', 'Scarf') THEN
    RAISE EXCEPTION 'Pick one of the product types.' USING ERRCODE = '22023';
  END IF;
  -- His sentence, word for word.
  IF p_price IS NULL OR p_price < 2000 THEN RAISE EXCEPTION 'Merchandise prices start at ₹2,000' USING ERRCODE = '22023'; END IF;
  IF p_price > 10000000 THEN RAISE EXCEPTION 'A price is at most 1,00,00,000 rupees.' USING ERRCODE = '22023'; END IF;
  IF p_moq IS NULL OR p_moq < 1 OR p_moq > 1000000 THEN RAISE EXCEPTION 'The minimum order is one piece or more.' USING ERRCODE = '22023'; END IF;
  IF p_stock IS NULL OR p_stock < 0 OR p_stock > 10000000 THEN RAISE EXCEPTION 'Stock is a count of pieces: 0 or more.' USING ERRCODE = '22023'; END IF;
  IF p_template IS NULL OR p_template NOT IN ('Fabric.js canvas', 'Flat mockup', '3D mockup') THEN RAISE EXCEPTION 'Pick one of the canvas templates.' USING ERRCODE = '22023'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Live', 'Draft', 'Hidden') THEN RAISE EXCEPTION 'Pick Live, Draft or Hidden.' USING ERRCODE = '22023'; END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_merch() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', m.id, 'ref', 'MM-' || m.ref, 'name', m.name, 'type', m.product_type, 'price', m.price_rupees, 'moq', m.moq,
      'stock', m.stock, 'sold', m.sold, 'tpl', m.template, 'status', m.status, 'img', m.image_sha,
      'updatedAt', m.updated_at, 'card', app.cms_content_card('merch', m.id))
    ORDER BY m.created_at DESC, m.id) FROM cms_merch_products m), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_merch_save(p_id uuid, p_name text, p_type text, p_price integer, p_moq integer, p_stock integer,
  p_template text, p_status text, p_image text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_id uuid; v_before jsonb; v_img text;
BEGIN
  PERFORM app.cms_merch_check(p_name, p_type, p_price, p_moq, p_stock, p_template, p_status);
  v_img := app.cms_content_image(p_image);
  IF p_id IS NULL THEN
    INSERT INTO cms_merch_products (name, product_type, price_rupees, moq, stock, template, status, image_sha, created_by, updated_by)
    VALUES (btrim(p_name), p_type, p_price, p_moq, p_stock, p_template, p_status, v_img, v_admin, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'merch.add', 'merch', v_id::text, NULL, NULL, app.cms_merch_snap(v_id));
    RETURN v_id;
  END IF;
  v_before := app.cms_merch_snap(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_merch_products SET name = btrim(p_name), product_type = p_type, price_rupees = p_price, moq = p_moq, stock = p_stock,
    template = p_template, status = p_status, image_sha = coalesce(v_img, image_sha), updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'merch.edit', 'merch', p_id::text, NULL, v_before, app.cms_merch_snap(p_id));
  RETURN p_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_merch_set_status(p_ids uuid[], p_status text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_moved uuid[];
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('Live', 'Draft', 'Hidden') THEN RAISE EXCEPTION 'Pick Live, Draft or Hidden.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_ids), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one product.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM cms_merch_products WHERE id = ANY(p_ids)) <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002';
  END IF;
  WITH moved AS (UPDATE cms_merch_products SET status = p_status, updated_by = v_admin, updated_at = now()
                 WHERE id = ANY(p_ids) AND status <> p_status RETURNING id)
  SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  IF v_moved IS NULL THEN RETURN 0; END IF;
  PERFORM app.cms_audit(v_admin, CASE p_status WHEN 'Live' THEN 'merch.publish' WHEN 'Draft' THEN 'merch.unpublish' ELSE 'merch.hide' END,
    'merch', CASE WHEN cardinality(v_moved) = 1 THEN v_moved[1]::text ELSE cardinality(v_moved) || ' products' END, NULL,
    NULL, jsonb_build_object('status', p_status, 'ids', to_jsonb(v_moved)));
  RETURN cardinality(v_moved);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_merch_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb := app.cms_merch_snap(p_id);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  v_before := v_before || jsonb_build_object('sold', (SELECT sold FROM cms_merch_products WHERE id = p_id), 'card', app.cms_content_card('merch', p_id));
  DELETE FROM cms_card_styles WHERE kind = 'merch' AND item_id = p_id::text;
  DELETE FROM cms_merch_products WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'merch.delete', 'merch', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 3. components ──
CREATE OR REPLACE FUNCTION app.cms_component_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', c.name, 'cat', c.group_name, 'era', c.era, 'region', c.region, 'status', c.status, 'img', c.image_sha)
  FROM cms_components c WHERE c.id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_component_check(p_name text, p_group text, p_era text, p_region text, p_status text) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'Add a name' USING ERRCODE = '22023'; END IF;
  IF length(btrim(p_name)) > 120 THEN RAISE EXCEPTION 'A name is 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_group IS NULL OR p_group NOT IN ('Garments', 'Embroideries', 'Prints', 'Accessories', 'Fabrics') THEN RAISE EXCEPTION 'Pick one of the groups.' USING ERRCODE = '22023'; END IF;
  IF p_era IS NULL OR p_era NOT IN ('Ancient', 'Mughal', 'Colonial', '1920s', '1950s', 'Contemporary', 'Regional') THEN RAISE EXCEPTION 'Pick one of the eras.' USING ERRCODE = '22023'; END IF;
  IF length(btrim(coalesce(p_region, ''))) > 80 THEN RAISE EXCEPTION 'A region is 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Published', 'Draft') THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_components() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', c.id, 'ref', 'CP-' || c.ref, 'name', c.name, 'cat', c.group_name, 'era', c.era, 'region', c.region, 'status', c.status,
      'img', c.image_sha, 'imgs', CASE WHEN c.image_sha IS NULL THEN 0 ELSE 1 END,
      'saves', (SELECT count(*) FROM cms_content_events e WHERE e.kind = 'component_save' AND e.component_id = c.id),
      'updatedAt', c.updated_at, 'card', app.cms_content_card('comp', c.id))
    ORDER BY c.created_at DESC, c.id) FROM cms_components c), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_component_save(p_id uuid, p_name text, p_group text, p_era text, p_region text, p_status text, p_image text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_id uuid; v_before jsonb; v_img text; v_region text := nullif(btrim(coalesce(p_region, '')), '');
BEGIN
  PERFORM app.cms_component_check(p_name, p_group, p_era, p_region, p_status);
  v_img := app.cms_content_image(p_image);
  IF p_id IS NULL THEN
    INSERT INTO cms_components (name, group_name, era, region, status, image_sha, created_by, updated_by)
    VALUES (btrim(p_name), p_group, p_era, v_region, p_status, v_img, v_admin, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'component.add', 'component', v_id::text, NULL, NULL, app.cms_component_snap(v_id));
    RETURN v_id;
  END IF;
  v_before := app.cms_component_snap(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such component.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_components SET name = btrim(p_name), group_name = p_group, era = p_era, region = v_region, status = p_status,
    image_sha = coalesce(v_img, image_sha), updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'component.edit', 'component', p_id::text, NULL, v_before, app.cms_component_snap(p_id));
  RETURN p_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_components_set_status(p_ids uuid[], p_status text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_moved uuid[];
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('Published', 'Draft') THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_ids), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one component.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM cms_components WHERE id = ANY(p_ids)) <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN
    RAISE EXCEPTION 'There is no such component.' USING ERRCODE = 'P0002';
  END IF;
  WITH moved AS (UPDATE cms_components SET status = p_status, updated_by = v_admin, updated_at = now()
                 WHERE id = ANY(p_ids) AND status <> p_status RETURNING id)
  SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  IF v_moved IS NULL THEN RETURN 0; END IF;
  PERFORM app.cms_audit(v_admin, CASE p_status WHEN 'Published' THEN 'component.publish' ELSE 'component.unpublish' END,
    'component', CASE WHEN cardinality(v_moved) = 1 THEN v_moved[1]::text ELSE cardinality(v_moved) || ' components' END, NULL,
    NULL, jsonb_build_object('status', p_status, 'ids', to_jsonb(v_moved)));
  RETURN cardinality(v_moved);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_component_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb := app.cms_component_snap(p_id);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such component.' USING ERRCODE = 'P0002'; END IF;
  v_before := v_before || jsonb_build_object('saves', (SELECT count(*) FROM cms_content_events WHERE kind = 'component_save' AND component_id = p_id),
    'card', app.cms_content_card('comp', p_id));
  DELETE FROM cms_card_styles WHERE kind = 'comp' AND item_id = p_id::text;
  DELETE FROM cms_components WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'component.delete', 'component', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 4. size charts ──
CREATE OR REPLACE FUNCTION app.cms_size_chart_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', s.name, 'unit', s.unit, 'note', s.note, 'cols', s.headers, 'rows', s.sizes)
  FROM cms_size_charts s WHERE s.id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_size_charts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'unit', s.unit, 'note', s.note, 'cols', s.headers, 'rows', s.sizes,
      'updatedAt', s.updated_at, 'updatedBy', app.cms_content_person(s.updated_by)) ORDER BY s.created_at, s.id) FROM cms_size_charts s), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- His "New size chart": a name, a unit, and the measurements as columns. It starts with one size, "S",
-- whose cells are EMPTY (his file fills them with 0, a number nobody measured).
CREATE OR REPLACE FUNCTION app.cms_size_chart_create(p_name text, p_unit text, p_columns text[]) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_cols text[]; v_id uuid;
  v_headers jsonb; v_sizes jsonb;
BEGIN
  IF v_name = '' OR length(v_name) > 60 OR EXISTS (SELECT 1 FROM cms_size_charts WHERE lower(btrim(name)) = lower(v_name)) THEN
    RAISE EXCEPTION 'Give it a new name' USING ERRCODE = '22023';
  END IF;
  IF p_unit IS NULL OR p_unit NOT IN ('cm', 'in') THEN RAISE EXCEPTION 'Pick cm or in.' USING ERRCODE = '22023'; END IF;
  SELECT array_agg(btrim(c) ORDER BY o) INTO v_cols FROM unnest(p_columns) WITH ORDINALITY AS t(c, o) WHERE btrim(coalesce(c, '')) <> '';
  IF v_cols IS NULL THEN RAISE EXCEPTION 'Name at least one measurement.' USING ERRCODE = '22023'; END IF;
  v_headers := to_jsonb(ARRAY['Size'] || v_cols);
  v_sizes := jsonb_build_array(to_jsonb(ARRAY['S']) || (SELECT jsonb_agg('null'::jsonb) FROM unnest(v_cols)));
  IF NOT app.cms_size_chart_shape(v_headers, v_sizes) THEN
    RAISE EXCEPTION 'Each column needs its own name, 40 characters at most, and twelve columns at most.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO cms_size_charts (name, unit, note, headers, sizes, created_by, updated_by)
  VALUES (v_name, p_unit, '', v_headers, v_sizes, v_admin, v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'size_chart.create', 'size_chart', v_id::text, NULL, NULL, app.cms_size_chart_snap(v_id));
  RETURN v_id;
END;
$$;--> statement-breakpoint
-- The whole chart as the page holds it: name (his Rename), unit, note, column titles and sizes.
CREATE OR REPLACE FUNCTION app.cms_size_chart_save(p_id uuid, p_name text, p_unit text, p_note text, p_headers jsonb, p_sizes jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_before jsonb := app.cms_size_chart_snap(p_id);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such chart.' USING ERRCODE = 'P0002'; END IF;
  IF v_name = '' OR length(v_name) > 60 OR EXISTS (SELECT 1 FROM cms_size_charts WHERE lower(btrim(name)) = lower(v_name) AND id <> p_id) THEN
    RAISE EXCEPTION 'Give it a new name' USING ERRCODE = '22023';
  END IF;
  IF p_unit IS NULL OR p_unit NOT IN ('cm', 'in') THEN RAISE EXCEPTION 'Pick cm or in.' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(p_note, '')) > 1000 THEN RAISE EXCEPTION 'The note is 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF NOT app.cms_size_chart_shape(p_headers, p_sizes) THEN
    RAISE EXCEPTION 'Every column and size needs its own name, and every cell a number from 0 to 999 or nothing.' USING ERRCODE = '22023';
  END IF;
  UPDATE cms_size_charts SET name = v_name, unit = p_unit, note = coalesce(p_note, ''), headers = p_headers, sizes = p_sizes,
    updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_before ->> 'name' <> v_name THEN 'size_chart.rename' ELSE 'size_chart.edit' END,
    'size_chart', p_id::text, NULL, v_before, app.cms_size_chart_snap(p_id));
END;
$$;--> statement-breakpoint
-- His rule: keep at least one chart.
CREATE OR REPLACE FUNCTION app.cms_size_chart_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  -- Taken in one order, so two deletes at once cannot each see the other's chart and leave none.
  PERFORM 1 FROM cms_size_charts ORDER BY id FOR UPDATE;
  v_before := app.cms_size_chart_snap(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such chart.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM cms_size_charts) < 2 THEN RAISE EXCEPTION 'Keep at least one chart' USING ERRCODE = '22023'; END IF;
  DELETE FROM cms_size_charts WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'size_chart.delete', 'size_chart', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 5. measurements ──
CREATE OR REPLACE FUNCTION app.cms_measurement_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', m.name, 'group', m.body_area, 'unit', m.unit, 'req', m.required, 'how', m.how, 'status', m.status, 'img', m.image_sha)
  FROM cms_measurements m WHERE m.id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_measurements() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', m.id, 'ref', 'MS-' || m.ref, 'name', m.name, 'group', m.body_area, 'unit', m.unit, 'req', m.required, 'how', m.how,
      'img', m.image_sha, 'status', m.status, 'updatedAt', m.updated_at)
    ORDER BY m.position, m.id) FROM cms_measurements m), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_measurement_save(p_id uuid, p_name text, p_area text, p_unit text, p_status text, p_required boolean, p_how text, p_image text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_id uuid; v_before jsonb; v_img text;
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'Add a name' USING ERRCODE = '22023'; END IF;
  IF length(v_name) > 60 THEN RAISE EXCEPTION 'A name is 60 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM cms_measurements WHERE lower(btrim(name)) = lower(v_name) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'There is already a measurement called %.', v_name USING ERRCODE = '22023';
  END IF;
  IF p_area IS NULL OR p_area NOT IN ('Upper body', 'Lower body', 'Full body', 'Head and neck', 'Hands and feet') THEN RAISE EXCEPTION 'Pick one of the body areas.' USING ERRCODE = '22023'; END IF;
  IF p_unit IS NULL OR p_unit NOT IN ('cm', 'in') THEN RAISE EXCEPTION 'Pick cm or in.' USING ERRCODE = '22023'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('Published', 'Draft') THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  IF p_required IS NULL THEN RAISE EXCEPTION 'Say whether it is required.' USING ERRCODE = '22023'; END IF;
  IF length(coalesce(p_how, '')) > 1000 THEN RAISE EXCEPTION 'How to measure is 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  v_img := app.cms_content_image(p_image);
  IF p_id IS NULL THEN
    INSERT INTO cms_measurements (name, body_area, unit, required, how, image_sha, status, position, created_by, updated_by)
    VALUES (v_name, p_area, p_unit, p_required, btrim(coalesce(p_how, '')), v_img, p_status,
            coalesce((SELECT max(position) FROM cms_measurements), 0) + 1, v_admin, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'measurement.add', 'measurement', v_id::text, NULL, NULL, app.cms_measurement_snap(v_id));
    RETURN v_id;
  END IF;
  v_before := app.cms_measurement_snap(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such measurement.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_measurements SET name = v_name, body_area = p_area, unit = p_unit, required = p_required, how = btrim(coalesce(p_how, '')),
    image_sha = coalesce(v_img, image_sha), status = p_status, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'measurement.edit', 'measurement', p_id::text, NULL, v_before, app.cms_measurement_snap(p_id));
  RETURN p_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_measurement_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb := app.cms_measurement_snap(p_id);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such measurement.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM cms_measurements WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'measurement.delete', 'measurement', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 7. cards ──
-- The module a kind's page belongs to (his Roles and permissions), and the audit vocabulary's word for it.
CREATE OR REPLACE FUNCTION app.cms_card_module(p_kind text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind WHEN 'ds' THEN 'Content' WHEN 'merch' THEN 'Content' WHEN 'comp' THEN 'Content'
    WHEN 'market' THEN 'Commerce' WHEN 'shop' THEN 'Commerce' WHEN 'fl' THEN 'Users' WHEN 'ws' THEN 'Users' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_card_target(p_kind text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind WHEN 'ds' THEN 'design' WHEN 'merch' THEN 'merch' WHEN 'comp' THEN 'component'
    WHEN 'market' THEN 'listing' WHEN 'shop' THEN 'shop_product' WHEN 'fl' THEN 'portfolio' WHEN 'ws' THEN 'workshop' END
$$;--> statement-breakpoint
-- Every saved style of one kind, for the page that lists that kind's items.
CREATE OR REPLACE FUNCTION app.cms_card_styles(p_kind text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF app.cms_card_module(p_kind) IS NULL THEN RAISE EXCEPTION 'There is no such kind of card.' USING ERRCODE = '22023'; END IF;
  PERFORM app.require_cms(app.cms_card_module(p_kind));
  RETURN coalesce((SELECT jsonb_object_agg(s.item_id, s.style) FROM cms_card_styles s WHERE s.kind = p_kind), '{}'::jsonb);
END;
$$;--> statement-breakpoint
-- His "Save card": the style, and — for this group's three kinds — the record's own fields from his Details tab,
-- in one act and one audit row. Another group's kind saves its style here and its record through its own page.
CREATE OR REPLACE FUNCTION app.cms_card_save(p_kind text, p_item text, p_style jsonb, p_details jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_module text := app.cms_card_module(p_kind); v_admin uuid; v_id uuid; v_before jsonb; v_after jsonb; v_old jsonb; d jsonb := p_details;
BEGIN
  IF v_module IS NULL THEN RAISE EXCEPTION 'There is no such kind of card.' USING ERRCODE = '22023'; END IF;
  v_admin := app.require_cms(v_module);
  IF p_item IS NULL OR p_item !~ '^[A-Za-z0-9:_-]{1,80}$' THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  IF NOT app.cms_card_style_valid(p_style) THEN RAISE EXCEPTION 'That card style cannot be kept.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_content_image(p_style ->> 'img');
  IF d IS NOT NULL AND jsonb_typeof(d) <> 'object' THEN RAISE EXCEPTION 'The details are a set of fields.' USING ERRCODE = '22023'; END IF;
  IF d IS NOT NULL AND p_kind NOT IN ('ds', 'merch', 'comp') THEN
    RAISE EXCEPTION 'This card''s details are saved on its own page.' USING ERRCODE = '22023';
  END IF;
  IF p_kind IN ('ds', 'merch', 'comp') THEN
    IF p_item !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
    v_id := p_item::uuid;
    v_before := CASE p_kind WHEN 'ds' THEN app.cms_design_snap(v_id) WHEN 'merch' THEN app.cms_merch_snap(v_id) ELSE app.cms_component_snap(v_id) END;
    IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF d IS NOT NULL AND p_kind = 'ds' THEN
    PERFORM app.cms_design_check(d ->> 'title', d ->> 'cat', (d ->> 'price')::integer, d ->> 'status');
    UPDATE cms_designs SET title = btrim(d ->> 'title'), category = d ->> 'cat', price_rupees = (d ->> 'price')::integer, status = d ->> 'status',
      updated_by = v_admin, updated_at = now() WHERE id = v_id;
    v_after := app.cms_design_snap(v_id);
  ELSIF d IS NOT NULL AND p_kind = 'merch' THEN
    PERFORM app.cms_merch_check(d ->> 'name', d ->> 'type', (d ->> 'price')::integer, (d ->> 'moq')::integer, (d ->> 'stock')::integer, d ->> 'tpl', d ->> 'status');
    UPDATE cms_merch_products SET name = btrim(d ->> 'name'), product_type = d ->> 'type', price_rupees = (d ->> 'price')::integer,
      moq = (d ->> 'moq')::integer, stock = (d ->> 'stock')::integer, template = d ->> 'tpl', status = d ->> 'status',
      updated_by = v_admin, updated_at = now() WHERE id = v_id;
    v_after := app.cms_merch_snap(v_id);
  ELSIF d IS NOT NULL AND p_kind = 'comp' THEN
    PERFORM app.cms_component_check(d ->> 'name', d ->> 'cat', d ->> 'era', d ->> 'region', d ->> 'status');
    UPDATE cms_components SET name = btrim(d ->> 'name'), group_name = d ->> 'cat', era = d ->> 'era', region = nullif(btrim(coalesce(d ->> 'region', '')), ''),
      status = d ->> 'status', updated_by = v_admin, updated_at = now() WHERE id = v_id;
    v_after := app.cms_component_snap(v_id);
  END IF;
  SELECT style INTO v_old FROM cms_card_styles WHERE kind = p_kind AND item_id = p_item;
  INSERT INTO cms_card_styles (kind, item_id, style, updated_by) VALUES (p_kind, p_item, p_style, v_admin)
  ON CONFLICT (kind, item_id) DO UPDATE SET style = EXCLUDED.style, updated_by = EXCLUDED.updated_by, updated_at = now();
  PERFORM app.cms_audit(v_admin, app.cms_card_target(p_kind) || '.card.edit', app.cms_card_target(p_kind), p_item, NULL,
    jsonb_build_object('card', v_old) || CASE WHEN v_after IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('details', v_before) END,
    jsonb_build_object('card', p_style) || CASE WHEN v_after IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('details', v_after) END);
END;
$$;--> statement-breakpoint

-- ── the sidebar's counts and the top bar's search (0165's composition) ──
CREATE OR REPLACE FUNCTION app.cms_counts_content() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'designstudio', (SELECT count(*) FROM cms_designs),
    'merch', (SELECT count(*) FROM cms_merch_products),
    'components', (SELECT count(*) FROM cms_components),
    'measure', (SELECT count(*) FROM cms_measurements))
$$;--> statement-breakpoint
-- His GS: Design Studio by title, Components by name; each also by its reference (DS-12, CP-3).
CREATE OR REPLACE FUNCTION app.cms_search_content(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    (SELECT jsonb_build_object('kind', 'Design Studio', 'page', 'designstudio', 'table', 'ds', 'id', d.id, 'title', d.title, 'sub', d.category) h
     FROM cms_designs d WHERE d.title ILIKE app.cms_like(p_query) OR ('DS-' || d.ref) ILIKE app.cms_like(p_query)
     ORDER BY d.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Components', 'page', 'components', 'table', 'cp', 'id', c.id, 'title', c.name, 'sub', c.group_name) h
     FROM cms_components c WHERE c.name ILIKE app.cms_like(p_query) OR ('CP-' || c.ref) ILIKE app.cms_like(p_query)
     ORDER BY c.created_at DESC LIMIT 3)
  ) x
$$;--> statement-breakpoint

-- ════════════════════════════════════════════════════════════════════════════
-- WHAT USERS READ: published rows only, inside a studio's context (app.current_org() raises without one).
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION app.our_designs() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', d.id, 'ref', 'DS-' || d.ref, 'title', d.title, 'cat', d.category, 'price', d.price_rupees, 'img', d.image_sha,
      'dl', (SELECT count(*) FROM cms_content_events e WHERE e.kind = 'design_download' AND e.design_id = d.id),
      'card', app.cms_content_card('ds', d.id))
    ORDER BY d.created_at DESC, d.id) FROM cms_designs d WHERE d.status = 'Published'), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- A free, published design's file, and the download counted. A paid one is refused: nothing takes payment yet.
CREATE OR REPLACE FUNCTION app.our_design_download(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); d record;
BEGIN
  PERFORM app.current_org();
  SELECT x.id, x.title, x.price_rupees, x.image_sha, i.content_type INTO d
  FROM cms_designs x LEFT JOIN cms_images i ON i.sha256 = x.image_sha WHERE x.id = p_id AND x.status = 'Published';
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such design.' USING ERRCODE = 'P0002'; END IF;
  IF d.price_rupees > 0 THEN RAISE EXCEPTION 'This design is paid. Buying online is not open yet.' USING ERRCODE = '22023'; END IF;
  IF d.image_sha IS NULL THEN RAISE EXCEPTION 'This design has no file to download yet.' USING ERRCODE = '22023'; END IF;
  INSERT INTO cms_content_events (kind, design_id, user_id) VALUES ('design_download', p_id, v_user);
  RETURN jsonb_build_object('sha', d.image_sha, 'type', d.content_type, 'title', d.title);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.our_merch() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', m.id, 'ref', 'MM-' || m.ref, 'name', m.name, 'type', m.product_type, 'price', m.price_rupees, 'moq', m.moq,
      'stock', m.stock, 'tpl', m.template, 'img', m.image_sha, 'card', app.cms_content_card('merch', m.id))
    ORDER BY m.created_at DESC, m.id) FROM cms_merch_products m WHERE m.status = 'Live'), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- Published components of one group (all groups when NULL), with their saves and whether I saved each.
CREATE OR REPLACE FUNCTION app.our_components(p_group text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor();
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', c.id, 'ref', 'CP-' || c.ref, 'name', c.name, 'cat', c.group_name, 'era', c.era, 'region', c.region, 'img', c.image_sha,
      'saves', (SELECT count(*) FROM cms_content_events e WHERE e.kind = 'component_save' AND e.component_id = c.id),
      'saved', EXISTS (SELECT 1 FROM cms_content_events e WHERE e.kind = 'component_save' AND e.component_id = c.id AND e.user_id = v_user),
      'card', app.cms_content_card('comp', c.id))
    ORDER BY c.created_at DESC, c.id) FROM cms_components c WHERE c.status = 'Published' AND (p_group IS NULL OR c.group_name = p_group)), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.our_component_save(p_id uuid, p_on boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor();
BEGIN
  PERFORM app.current_org();
  IF NOT EXISTS (SELECT 1 FROM cms_components WHERE id = p_id AND status = 'Published') THEN
    RAISE EXCEPTION 'There is no such component.' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(p_on, false) THEN
    INSERT INTO cms_content_events (kind, component_id, user_id) VALUES ('component_save', p_id, v_user)
    ON CONFLICT (component_id, user_id) WHERE kind = 'component_save' DO NOTHING;
  ELSE
    DELETE FROM cms_content_events WHERE kind = 'component_save' AND component_id = p_id AND user_id = v_user;
  END IF;
  RETURN jsonb_build_object('saved', coalesce(p_on, false),
    'saves', (SELECT count(*) FROM cms_content_events WHERE kind = 'component_save' AND component_id = p_id));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.our_size_charts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'unit', s.unit, 'note', s.note, 'cols', s.headers, 'rows', s.sizes,
      'updatedAt', s.updated_at) ORDER BY s.created_at, s.id) FROM cms_size_charts s), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- The how-to-measure guide: published definitions, body area by body area in his order (MG), then his order within it.
CREATE OR REPLACE FUNCTION app.our_measure_guide() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', m.body_area, 'unit', m.unit, 'req', m.required,
      'how', m.how, 'img', m.image_sha)
    ORDER BY array_position(ARRAY['Upper body', 'Lower body', 'Full body', 'Head and neck', 'Hands and feet'], m.body_area), m.position, m.id)
    FROM cms_measurements m WHERE m.status = 'Published'), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.cms_content_person(uuid), app.cms_content_image(text), app.cms_content_card(text, uuid),
  app.cms_design_snap(uuid), app.cms_merch_snap(uuid), app.cms_component_snap(uuid), app.cms_size_chart_snap(uuid), app.cms_measurement_snap(uuid),
  app.cms_counts_content(), app.cms_search_content(text) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_image_record(text, text, integer, text)',
    'app.cms_designs()', 'app.cms_design_save(uuid, text, text, integer, text, text)', 'app.cms_designs_set_status(uuid[], text)', 'app.cms_design_delete(uuid)',
    'app.cms_merch()', 'app.cms_merch_save(uuid, text, text, integer, integer, integer, text, text, text)', 'app.cms_merch_set_status(uuid[], text)', 'app.cms_merch_delete(uuid)',
    'app.cms_components()', 'app.cms_component_save(uuid, text, text, text, text, text, text)', 'app.cms_components_set_status(uuid[], text)', 'app.cms_component_delete(uuid)',
    'app.cms_size_charts()', 'app.cms_size_chart_create(text, text, text[])', 'app.cms_size_chart_save(uuid, text, text, text, jsonb, jsonb)', 'app.cms_size_chart_delete(uuid)',
    'app.cms_measurements()', 'app.cms_measurement_save(uuid, text, text, text, text, boolean, text, text)', 'app.cms_measurement_delete(uuid)',
    'app.cms_card_styles(text)', 'app.cms_card_save(text, text, jsonb, jsonb)',
    'app.our_designs()', 'app.our_design_download(uuid)', 'app.our_merch()', 'app.our_components(text)', 'app.our_component_save(uuid, boolean)',
    'app.our_size_charts()', 'app.our_measure_guide()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
