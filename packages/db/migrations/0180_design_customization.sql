-- ════════════════════════════════════════════════════════════════════════════
-- 0180 · SIR'S 7 DECEMBER "DESIGN CUSTOMIZATIONS AND STYLING" (docs/studio-7dec.md):
-- a shop of garments a studio customises, the design studio each one opens,
-- the designs saved from it, and the hearts.
--
--   1. A CUSTOMISABLE PRODUCT IS A DESIGN IN HIS CMS LIBRARY. His library
--      (`cms_designs`, 0167) already has the category "Design customization",
--      a title, a price in rupees and a picture; an admin publishes it there.
--      His shop card prints four more things, added here, each NULL until an
--      admin says it: a short description, the sizes (S M L XL XXL, or 26 – 36
--      for jeans), what it can be customised with (his five: Print,
--      Embroidery, Text, Colours, Fabric) and the fabrics it comes in. His
--      studio's "Minimum N for this product" is `min_pieces`. Nothing here is
--      a price for a customisation: his file's ₹120 a print, ₹250 an
--      embroidery and the fabric surcharges are not anybody's prices yet, so
--      the studio says the workshop quotes them (a question for sir).
--   2. A SAVED CUSTOMISATION (`design_customizations`). Not
--      `merchandise_designs` (0080): that design belongs to a merchandise
--      product inside a production's collection, and his studio saves a
--      "General design" made for no production at all, of a product the
--      platform publishes rather than one a studio catalogued. The product is
--      named by its id and by what it was called when saved, so a product taken
--      down still says what the design was of (the id goes NULL, never
--      dangles). A production and a character are real rows, SET NULL when
--      deleted: the design is the studio's work and outlives them. Placed
--      items (artwork, text, an uploaded picture) are one validated jsonb
--      document per side, as his studio keeps them.
--   3. THE HEART. His "Save to a folder" is My Library's saved products
--      (`library_saves`, 0178), so a saved product is in both places: a new
--      kind, `design_product`.
--
-- Every CHECK decides its NULL first.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 0. a list of words, as a CHECK can test it ──
-- 1 to p_max words, none NULL, none blank or padded, none longer than p_len, no word twice (whatever its case).
CREATE OR REPLACE FUNCTION app.cms_words_valid(p text[], p_max integer, p_len integer) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT p IS NOT NULL
    AND coalesce(cardinality(p), 0) BETWEEN 1 AND p_max
    AND array_position(p, NULL) IS NULL
    AND NOT EXISTS (SELECT 1 FROM unnest(p) w WHERE btrim(w) = '' OR w <> btrim(w) OR length(w) > p_len)
    AND (SELECT count(DISTINCT lower(w)) FROM unnest(p) w) = cardinality(p)
$$;--> statement-breakpoint

-- ── 0b. what may be placed on a garment, as his studio places it (`addItem`) ──
-- {"front": [item…], "back": [item…]}, nothing else, at most 40 a side, every item's id once across both sides.
-- An item: {id, k, x, y, s, r, m, c?} and, by its kind k,
--   art   a: one of his ten drawings (`ART`)
--   text  t: 1 to 30 characters; f: one of his four lettering styles (`FONTS`)
--   img   file: an uploaded picture's id (org_files); ar: its height over its width
-- m is print or emb (embroidered); c, when present, a colour #rrggbb. x and y sit on his 200 × 200 stage
-- (a little over each edge is allowed, as dragging allows); s is his size slider (0.3–3), r his rotate (−180–180).
-- Every test is total: a missing key compares as NULL, and IS DISTINCT FROM refuses it rather than letting it through.
CREATE OR REPLACE FUNCTION app.customization_items_valid(p jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE side text; it jsonb; k text; ids numeric[] := '{}';
BEGIN
  IF p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p) x WHERE x NOT IN ('front', 'back')) THEN RETURN false; END IF;
  FOREACH side IN ARRAY ARRAY['front', 'back'] LOOP
    IF jsonb_typeof(p -> side) IS DISTINCT FROM 'array' OR jsonb_array_length(p -> side) > 40 THEN RETURN false; END IF;
    FOR it IN SELECT e FROM jsonb_array_elements(p -> side) e LOOP
      IF jsonb_typeof(it) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_object_keys(it) x WHERE x NOT IN ('id', 'k', 'a', 't', 'f', 'file', 'ar', 'x', 'y', 's', 'r', 'm', 'c')) THEN RETURN false; END IF;
      IF jsonb_typeof(it -> 'id') IS DISTINCT FROM 'number' OR jsonb_typeof(it -> 'x') IS DISTINCT FROM 'number'
         OR jsonb_typeof(it -> 'y') IS DISTINCT FROM 'number' OR jsonb_typeof(it -> 's') IS DISTINCT FROM 'number'
         OR jsonb_typeof(it -> 'r') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
      IF (it ->> 'id') !~ '^[0-9]{1,6}$' OR (it ->> 'id')::numeric < 1 THEN RETURN false; END IF;
      IF (it ->> 'id')::numeric = ANY(ids) THEN RETURN false; END IF;
      ids := ids || (it ->> 'id')::numeric;
      IF NOT ((it ->> 'x')::numeric BETWEEN -60 AND 260 AND (it ->> 'y')::numeric BETWEEN -60 AND 260
              AND (it ->> 's')::numeric BETWEEN 0.3 AND 3 AND (it ->> 'r')::numeric BETWEEN -180 AND 180) THEN RETURN false; END IF;
      IF (it ->> 'm') IS NULL OR (it ->> 'm') NOT IN ('print', 'emb') THEN RETURN false; END IF;
      IF it ? 'c' AND (jsonb_typeof(it -> 'c') IS DISTINCT FROM 'string' OR (it ->> 'c') !~ '^#[0-9a-f]{6}$') THEN RETURN false; END IF;
      k := it ->> 'k';
      IF k IS NULL THEN RETURN false;
      ELSIF k = 'art' THEN
        IF (it ->> 'a') IS NULL OR (it ->> 'a') NOT IN ('sun', 'bolt', 'wave', 'smile', 'star', 'heart', 'snow', 'clap', 'leaf', 'crest')
           OR it ?| ARRAY['t', 'f', 'file', 'ar'] THEN RETURN false; END IF;
      ELSIF k = 'text' THEN
        IF jsonb_typeof(it -> 't') IS DISTINCT FROM 'string' OR btrim(it ->> 't') = '' OR length(it ->> 't') > 30
           OR (it ->> 'f') IS NULL OR (it ->> 'f') NOT IN ('serif', 'bold', 'hand', 'type')
           OR it ?| ARRAY['a', 'file', 'ar'] THEN RETURN false; END IF;
      ELSIF k = 'img' THEN
        IF jsonb_typeof(it -> 'file') IS DISTINCT FROM 'string'
           OR (it ->> 'file') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           OR jsonb_typeof(it -> 'ar') IS DISTINCT FROM 'number' OR NOT ((it ->> 'ar')::numeric > 0 AND (it ->> 'ar')::numeric <= 10)
           OR it ?| ARRAY['a', 't', 'f', 'c'] THEN RETURN false; END IF;
      ELSE RETURN false;
      END IF;
    END LOOP;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint

-- ── 1. what his shop card prints about a product ──
ALTER TABLE "cms_designs" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "cms_designs" ADD COLUMN "sizes" text[];--> statement-breakpoint
ALTER TABLE "cms_designs" ADD COLUMN "customise_with" text[];--> statement-breakpoint
ALTER TABLE "cms_designs" ADD COLUMN "fabrics" text[];--> statement-breakpoint
ALTER TABLE "cms_designs" ADD COLUMN "min_pieces" integer;--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_description_usable" CHECK (
  "description" IS NULL OR (btrim("description") <> '' AND length("description") <= 300));--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_sizes_valid" CHECK ("sizes" IS NULL OR app.cms_words_valid("sizes", 20, 12));--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_fabrics_valid" CHECK ("fabrics" IS NULL OR app.cms_words_valid("fabrics", 12, 40));--> statement-breakpoint
-- His five, word for word (`OPTS`); NULL is "not said yet", never "nothing".
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_customise_with_valid" CHECK (
  "customise_with" IS NULL OR (app.cms_words_valid("customise_with", 5, 12)
    AND "customise_with" <@ ARRAY['Print', 'Embroidery', 'Text', 'Colours', 'Fabric']::text[]));--> statement-breakpoint
ALTER TABLE "cms_designs" ADD CONSTRAINT "cms_designs_min_pieces_range" CHECK (
  "min_pieces" IS NULL OR ("min_pieces" >= 1 AND "min_pieces" <= 100000));--> statement-breakpoint

-- ── 2. a saved customisation ──
CREATE TABLE "design_customizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	-- The product customised; NULL once the platform deletes it.
	"product_id" uuid,
	-- What the product was called when this was saved.
	"product_title" text NOT NULL,
	"name" text NOT NULL,
	-- The garment's colour; NULL is the product's own (his white, no tint).
	"garment_hex" text,
	-- One of the product's fabrics when saved; NULL is the product as it comes.
	"fabric" text,
	-- His all-over prints (`PAT`) and their colour, both or neither.
	"pattern" text,
	"pattern_hex" text,
	-- {"front": [...], "back": [...]}: what is placed on each side (app.customization_items_valid).
	"items" jsonb NOT NULL,
	-- His save dialog: "Made for a character" or "General design".
	"made_for" text NOT NULL,
	"project_id" uuid,
	"character_id" uuid,
	-- His "Scene" field: words, e.g. "Sc 12, frozen lake".
	"scene" text,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_customizations_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "design_customizations_product_title_usable" CHECK (btrim("product_title") <> '' AND length("product_title") <= 120),
	CONSTRAINT "design_customizations_garment_hex_shape" CHECK ("garment_hex" IS NULL OR "garment_hex" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "design_customizations_fabric_usable" CHECK ("fabric" IS NULL OR (btrim("fabric") <> '' AND length("fabric") <= 40)),
	-- Total predicates only: neither said, or both said and well formed.
	CONSTRAINT "design_customizations_pattern_whole" CHECK (
	  ("pattern" IS NULL AND "pattern_hex" IS NULL)
	  OR ("pattern" IS NOT NULL AND "pattern_hex" IS NOT NULL
	      AND "pattern" IN ('dots', 'stripes', 'plaid', 'check', 'wave', 'bloom') AND "pattern_hex" ~ '^#[0-9a-f]{6}$')),
	CONSTRAINT "design_customizations_items_valid" CHECK ("items" IS NOT NULL AND app.customization_items_valid("items")),
	CONSTRAINT "design_customizations_made_for_valid" CHECK ("made_for" IN ('general', 'character')),
	-- A character is named only on a design made for one. (A design made for a character whose row was later
	-- deleted keeps "character" with no id: that is what happened, and the page says so.)
	CONSTRAINT "design_customizations_character_made_for" CHECK ("character_id" IS NULL OR "made_for" = 'character'),
	CONSTRAINT "design_customizations_scene_usable" CHECK ("scene" IS NULL OR (btrim("scene") <> '' AND length("scene") <= 120))
);--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "cms_designs"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "design_customizations" ADD CONSTRAINT "design_customizations_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "design_customizations_org_idx" ON "design_customizations" ("org_id", "updated_at" DESC);--> statement-breakpoint
ALTER TABLE "design_customizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_customizations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "design_customizations_org_isolation" ON "design_customizations" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint
-- A design made for an archived production is read-only with it (0133), as every table naming a production is.
CREATE TRIGGER "design_customizations_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "design_customizations"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- ── 3. the heart: a product kept in My Library's saved products ──
ALTER TABLE "library_saves" DROP CONSTRAINT "library_saves_kind_valid";--> statement-breakpoint
ALTER TABLE "library_saves" ADD CONSTRAINT "library_saves_kind_valid" CHECK (
  "kind" IN ('listing', 'public_listing', 'shop_product', 'collection_look', 'collection_version', 'board', 'design_product'));--> statement-breakpoint

-- ════════════════════════════════════════════════════════════════════════════
-- FUNCTIONS
-- ════════════════════════════════════════════════════════════════════════════

-- The audit's picture of a design, now with what the shop prints.
CREATE OR REPLACE FUNCTION app.cms_design_snap(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('title', d.title, 'cat', d.category, 'price', d.price_rupees, 'status', d.status, 'img', d.image_sha,
    'description', d.description, 'sizes', to_jsonb(d.sizes), 'customiseWith', to_jsonb(d.customise_with),
    'fabrics', to_jsonb(d.fabrics), 'minPieces', d.min_pieces)
  FROM cms_designs d WHERE d.id = p_id
$$;--> statement-breakpoint

-- A JSON value as a list of words, or NULL when absent, null or empty. Anything that is not a list of strings raises.
CREATE OR REPLACE FUNCTION app.cms_json_words(p jsonb, p_what text) RETURNS text[]
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v text[];
BEGIN
  IF p IS NULL OR jsonb_typeof(p) = 'null' THEN RETURN NULL; END IF;
  IF jsonb_typeof(p) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(p) e WHERE jsonb_typeof(e) <> 'string') THEN
    RAISE EXCEPTION '% is a list of words.', p_what USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(btrim(e) ORDER BY o) INTO v FROM jsonb_array_elements_text(p) WITH ORDINALITY AS t(e, o) WHERE btrim(e) <> '';
  RETURN v;
END;
$$;--> statement-breakpoint

-- What the shop prints, checked with a sentence per mistake. p: {description, sizes, customiseWith, fabrics, minPieces}.
CREATE OR REPLACE FUNCTION app.cms_design_custom_check(p jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v_sizes text[]; v_with text[]; v_fabrics text[];
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'The shop details are a set of fields.' USING ERRCODE = '22023'; END IF;
  IF p ? 'description' AND jsonb_typeof(p -> 'description') NOT IN ('string', 'null') THEN
    RAISE EXCEPTION 'The description is words.' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p ->> 'description', ''))) > 300 THEN RAISE EXCEPTION 'A description is 300 characters at most.' USING ERRCODE = '22023'; END IF;
  v_sizes := app.cms_json_words(p -> 'sizes', 'The sizes');
  IF v_sizes IS NOT NULL AND NOT app.cms_words_valid(v_sizes, 20, 12) THEN
    RAISE EXCEPTION 'List up to 20 sizes, each once and 12 characters at most.' USING ERRCODE = '22023';
  END IF;
  v_with := app.cms_json_words(p -> 'customiseWith', 'Customise with');
  IF v_with IS NOT NULL AND NOT (app.cms_words_valid(v_with, 5, 12) AND v_with <@ ARRAY['Print', 'Embroidery', 'Text', 'Colours', 'Fabric']::text[]) THEN
    RAISE EXCEPTION 'Customise with is Print, Embroidery, Text, Colours or Fabric.' USING ERRCODE = '22023';
  END IF;
  v_fabrics := app.cms_json_words(p -> 'fabrics', 'The fabrics');
  IF v_fabrics IS NOT NULL AND NOT app.cms_words_valid(v_fabrics, 12, 40) THEN
    RAISE EXCEPTION 'List up to 12 fabrics, each once and 40 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF p ? 'minPieces' AND jsonb_typeof(p -> 'minPieces') <> 'null'
     AND (jsonb_typeof(p -> 'minPieces') <> 'number' OR (p ->> 'minPieces') !~ '^[0-9]{1,6}$'
          OR (p ->> 'minPieces')::integer < 1 OR (p ->> 'minPieces')::integer > 100000) THEN
    RAISE EXCEPTION 'The minimum order is a whole number of pieces, 1 or more.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint

-- New (p_id NULL) or edited. A NULL image keeps the one it has; a NULL p_custom keeps the shop details it has,
-- and an object sets all five (a field left out is not said).
-- (The six-argument one goes: a call with six arguments now reaches this one, its p_custom NULL.)
DROP FUNCTION IF EXISTS app.cms_design_save(uuid, text, text, integer, text, text);--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_design_save(p_id uuid, p_title text, p_category text, p_price integer, p_status text, p_image text,
    p_custom jsonb DEFAULT NULL) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_id uuid; v_before jsonb; v_img text;
BEGIN
  PERFORM app.cms_design_check(p_title, p_category, p_price, p_status);
  IF p_custom IS NOT NULL THEN PERFORM app.cms_design_custom_check(p_custom); END IF;
  v_img := app.cms_content_image(p_image);
  IF p_id IS NULL THEN
    INSERT INTO cms_designs (title, category, price_rupees, status, image_sha, created_by, updated_by)
    VALUES (btrim(p_title), p_category, p_price, p_status, v_img, v_admin, v_admin) RETURNING id INTO v_id;
  ELSE
    v_before := app.cms_design_snap(p_id);
    IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such design.' USING ERRCODE = 'P0002'; END IF;
    UPDATE cms_designs SET title = btrim(p_title), category = p_category, price_rupees = p_price, status = p_status,
      image_sha = coalesce(v_img, image_sha), updated_by = v_admin, updated_at = now() WHERE id = p_id;
    v_id := p_id;
  END IF;
  IF p_custom IS NOT NULL THEN
    UPDATE cms_designs SET
      description = nullif(btrim(coalesce(p_custom ->> 'description', '')), ''),
      sizes = app.cms_json_words(p_custom -> 'sizes', 'The sizes'),
      customise_with = app.cms_json_words(p_custom -> 'customiseWith', 'Customise with'),
      fabrics = app.cms_json_words(p_custom -> 'fabrics', 'The fabrics'),
      min_pieces = CASE WHEN jsonb_typeof(p_custom -> 'minPieces') = 'number' THEN (p_custom ->> 'minPieces')::integer END
    WHERE id = v_id;
  END IF;
  IF p_id IS NULL THEN
    PERFORM app.cms_audit(v_admin, 'design.upload', 'design', v_id::text, NULL, NULL, app.cms_design_snap(v_id));
  ELSE
    PERFORM app.cms_audit(v_admin, 'design.edit', 'design', p_id::text, NULL, v_before, app.cms_design_snap(p_id));
  END IF;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- His library, as the CMS lists it, now with what the shop prints.
CREATE OR REPLACE FUNCTION app.cms_designs() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', d.id, 'ref', 'DS-' || d.ref, 'title', d.title, 'cat', d.category, 'price', d.price_rupees, 'status', d.status,
      'img', d.image_sha, 'imgs', CASE WHEN d.image_sha IS NULL THEN 0 ELSE 1 END,
      'dl', (SELECT count(*) FROM cms_content_events e WHERE e.kind = 'design_download' AND e.design_id = d.id),
      'author', app.cms_content_person(d.created_by), 'updatedAt', d.updated_at, 'card', app.cms_content_card('ds', d.id),
      'description', d.description, 'sizes', to_jsonb(d.sizes), 'customiseWith', to_jsonb(d.customise_with),
      'fabrics', to_jsonb(d.fabrics), 'minPieces', d.min_pieces)
    ORDER BY d.created_at DESC, d.id) FROM cms_designs d), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- WHAT A STUDIO SHOPS: the published "Design customization" designs, newest first, inside a studio's context.
CREATE OR REPLACE FUNCTION app.our_customizables() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', d.id, 'ref', 'DS-' || d.ref, 'title', d.title, 'price', d.price_rupees, 'img', d.image_sha,
      'description', d.description, 'sizes', to_jsonb(d.sizes), 'customiseWith', to_jsonb(d.customise_with),
      'fabrics', to_jsonb(d.fabrics), 'minPieces', d.min_pieces, 'card', app.cms_content_card('ds', d.id))
    ORDER BY d.created_at DESC, d.id) FROM cms_designs d WHERE d.status = 'Published' AND d.category = 'Design customization'), '[]'::jsonb);
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_json_words(jsonb, text), app.cms_design_custom_check(jsonb) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_design_save(uuid, text, text, integer, text, text, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_design_save(uuid, text, text, integer, text, text, jsonb) TO costume_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.our_customizables() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.our_customizables() TO costume_app;
