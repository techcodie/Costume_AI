-- ════════════════════════════════════════════════════════════════════════════
-- 0211 · SIR'S 14 DECEMBER CATALOG MANAGEMENT (Our content → Catalog management,
--        his `VIEWS.catalog`: "Add stock once, and its category decides where
--        it goes")
--
-- His catalog is one inventory whose category decides the place an item goes
-- to. Here each place keeps its own table, because each needs things the
-- others do not (a Shop product a brand and a fulfilment, Merchandise a
-- minimum order and a template, a Component a group and an era). So the
-- catalog is one page over the tables those places already read, and what it
-- places live is what their public pages show. This migration adds only what
-- those tables do not have:
--
--   1. cms_catalog_costs: his "Cost price", for a Shop product, Merchandise
--      or a Design Studio item (Components carry no price). It is the team's
--      own figure: read and written only by the functions below, which check
--      the admin's role, and never by a public read.
--   2. app.cms_catalog_place: his Place, Take down and Hold, for one item or
--      his "Place selected" / "Hold selected", in any of the four places the
--      team owns. One audit row (catalog_item.*) names every item it moved.
--   3. app.cms_catalog_shop_delete: a Shop product had no delete. One that has
--      orders is kept, and the sentence says to take it down instead.
--   4. The section a team member can be given, and the routes its page calls.
--   5. The sidebar's figure: every item in the four places.
--
-- Marketplace listings belong to the studios that list them. The page shows
-- them read only, through app.cms_market() (0178); Approve and Remove stay on
-- the Marketplace page, where his file has them.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. cost price ──
CREATE TABLE "cms_catalog_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	-- shop | merch | ds: which of the three it is, and which column names it.
	"place" text NOT NULL,
	"shop_product_id" uuid,
	"merch_id" uuid,
	"design_id" uuid,
	-- Rupees, in paise, as a Shop product's price.
	"cost_paise" bigint NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_catalog_costs_place_valid" CHECK ("place" IS NOT NULL AND "place" IN ('shop', 'merch', 'ds')),
	-- Exactly one item, and the one its place says. num_nonnulls is never NULL; each arm tests its column IS NOT NULL.
	CONSTRAINT "cms_catalog_costs_names_its_item" CHECK (
		"place" IS NOT NULL AND num_nonnulls("shop_product_id", "merch_id", "design_id") = 1
		AND ("place" <> 'shop' OR "shop_product_id" IS NOT NULL)
		AND ("place" <> 'merch' OR "merch_id" IS NOT NULL)
		AND ("place" <> 'ds' OR "design_id" IS NOT NULL)),
	CONSTRAINT "cms_catalog_costs_cost_range" CHECK ("cost_paise" IS NOT NULL AND "cost_paise" >= 0 AND "cost_paise" <= 1000000000)
);--> statement-breakpoint
-- An item's cost goes with it.
ALTER TABLE "cms_catalog_costs" ADD CONSTRAINT "cms_catalog_costs_shop_product_fk" FOREIGN KEY ("shop_product_id") REFERENCES "cms_shop_products"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_catalog_costs" ADD CONSTRAINT "cms_catalog_costs_merch_fk" FOREIGN KEY ("merch_id") REFERENCES "cms_merch_products"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_catalog_costs" ADD CONSTRAINT "cms_catalog_costs_design_fk" FOREIGN KEY ("design_id") REFERENCES "cms_designs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_catalog_costs" ADD CONSTRAINT "cms_catalog_costs_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One cost per item.
CREATE UNIQUE INDEX "cms_catalog_costs_shop_product" ON "cms_catalog_costs" ("shop_product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_catalog_costs_merch" ON "cms_catalog_costs" ("merch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_catalog_costs_design" ON "cms_catalog_costs" ("design_id");--> statement-breakpoint
ALTER TABLE "cms_catalog_costs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_catalog_costs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a place is one of three short words, never an organisation's id.
CREATE POLICY "cms_catalog_costs_functions_only" ON "cms_catalog_costs" FOR SELECT USING ("place" = app.current_org()::text);--> statement-breakpoint

-- The module of his Roles and permissions each place belongs to: the Shop is Commerce, the rest Content. NULL for no place.
CREATE OR REPLACE FUNCTION app.cms_catalog_module(p_kind text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind WHEN 'shop' THEN 'Commerce' WHEN 'merch' THEN 'Content' WHEN 'ds' THEN 'Content' WHEN 'comp' THEN 'Content' END
$$;--> statement-breakpoint
-- His names for the places, as the audit row and the page print them.
CREATE OR REPLACE FUNCTION app.cms_catalog_place_name(p_kind text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind WHEN 'shop' THEN 'Shop' WHEN 'merch' THEN 'Movie Merchandise' WHEN 'ds' THEN 'Design Studio' WHEN 'comp' THEN 'Components' END
$$;--> statement-breakpoint

-- Every kept cost of one place, by item: {"<id>": paise}. An item with none is absent, never 0.
CREATE OR REPLACE FUNCTION app.cms_catalog_costs(p_kind text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms(app.cms_catalog_module(p_kind));
  IF p_kind IS NULL OR p_kind NOT IN ('shop', 'merch', 'ds') THEN
    RAISE EXCEPTION 'Only Shop products, Merchandise and Design Studio items have a cost price.' USING ERRCODE = '22023';
  END IF;
  RETURN coalesce((SELECT jsonb_object_agg(coalesce(c.shop_product_id, c.merch_id, c.design_id)::text, c.cost_paise)
    FROM cms_catalog_costs c WHERE c.place = p_kind), '{}'::jsonb);
END;
$$;--> statement-breakpoint

-- His "Cost price" for one item; NULL keeps none. Unchanged writes nothing; a change leaves one audit row.
CREATE OR REPLACE FUNCTION app.cms_catalog_cost_set(p_kind text, p_id uuid, p_cost bigint) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms(app.cms_catalog_module(p_kind)); v_was bigint; v_row uuid; v_exists boolean;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('shop', 'merch', 'ds') THEN
    RAISE EXCEPTION 'Only Shop products, Merchandise and Design Studio items have a cost price.' USING ERRCODE = '22023';
  END IF;
  IF p_cost IS NOT NULL AND (p_cost < 0 OR p_cost > 1000000000) THEN
    RAISE EXCEPTION 'A cost price is 0 or more rupees, at most 1,00,00,000.' USING ERRCODE = '22023';
  END IF;
  v_exists := CASE p_kind
    WHEN 'shop' THEN EXISTS (SELECT 1 FROM cms_shop_products WHERE id = p_id)
    WHEN 'merch' THEN EXISTS (SELECT 1 FROM cms_merch_products WHERE id = p_id)
    ELSE EXISTS (SELECT 1 FROM cms_designs WHERE id = p_id) END;
  IF NOT v_exists THEN
    RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002';
  END IF;
  SELECT c.id, c.cost_paise INTO v_row, v_was FROM cms_catalog_costs c
    WHERE c.place = p_kind AND p_id = CASE p_kind WHEN 'shop' THEN c.shop_product_id WHEN 'merch' THEN c.merch_id ELSE c.design_id END
    FOR UPDATE;
  IF v_was IS NOT DISTINCT FROM p_cost THEN RETURN; END IF;
  IF p_cost IS NULL THEN
    DELETE FROM cms_catalog_costs WHERE id = v_row;
  ELSIF v_row IS NULL THEN
    INSERT INTO cms_catalog_costs (place, shop_product_id, merch_id, design_id, cost_paise, updated_by)
    VALUES (p_kind, CASE WHEN p_kind = 'shop' THEN p_id END, CASE WHEN p_kind = 'merch' THEN p_id END, CASE WHEN p_kind = 'ds' THEN p_id END,
      p_cost, v_admin);
  ELSE
    UPDATE cms_catalog_costs SET cost_paise = p_cost, updated_by = v_admin, updated_at = now() WHERE id = v_row;
  END IF;
  PERFORM app.cms_audit(v_admin, 'catalog_item.cost', 'catalog_item', p_id::text, NULL,
    jsonb_build_object('place', app.cms_catalog_place_name(p_kind), 'costMinor', v_was),
    jsonb_build_object('place', app.cms_catalog_place_name(p_kind), 'costMinor', p_cost));
END;
$$;--> statement-breakpoint

-- ── 2. Place, Take down, Hold ──
-- What each of his three acts sets, in each place's own words. A place with no "on hold" of its own (Design Studio,
-- Components) holds an item as a draft, which is also what Take down does there.
CREATE OR REPLACE FUNCTION app.cms_catalog_status(p_kind text, p_to text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kind
    WHEN 'shop' THEN CASE p_to WHEN 'place' THEN 'live' WHEN 'take_down' THEN 'hidden' WHEN 'hold' THEN 'hidden' END
    WHEN 'merch' THEN CASE p_to WHEN 'place' THEN 'Live' WHEN 'take_down' THEN 'Draft' WHEN 'hold' THEN 'Hidden' END
    WHEN 'ds' THEN CASE p_to WHEN 'place' THEN 'Published' WHEN 'take_down' THEN 'Draft' WHEN 'hold' THEN 'Draft' END
    WHEN 'comp' THEN CASE p_to WHEN 'place' THEN 'Published' WHEN 'take_down' THEN 'Draft' WHEN 'hold' THEN 'Draft' END END
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_catalog_place(p_kind text, p_ids uuid[], p_to text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms(app.cms_catalog_module(p_kind)); v_status text := app.cms_catalog_status(p_kind, p_to);
  v_found bigint; v_moved uuid[];
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('shop', 'merch', 'ds', 'comp') THEN RAISE EXCEPTION 'There is no such place in the catalog.' USING ERRCODE = 'P0002'; END IF;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Place, take down or hold.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_ids), 0) = 0 OR array_position(p_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Pick at least one item.' USING ERRCODE = '22023';
  END IF;
  v_found := CASE p_kind
    WHEN 'shop' THEN (SELECT count(*) FROM cms_shop_products WHERE id = ANY (p_ids))
    WHEN 'merch' THEN (SELECT count(*) FROM cms_merch_products WHERE id = ANY (p_ids))
    WHEN 'ds' THEN (SELECT count(*) FROM cms_designs WHERE id = ANY (p_ids))
    ELSE (SELECT count(*) FROM cms_components WHERE id = ANY (p_ids)) END;
  IF v_found <> (SELECT count(DISTINCT x) FROM unnest(p_ids) x) THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  IF p_kind = 'shop' THEN
    WITH moved AS (UPDATE cms_shop_products SET status = v_status, updated_at = now() WHERE id = ANY (p_ids) AND status <> v_status RETURNING id)
    SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  ELSIF p_kind = 'merch' THEN
    WITH moved AS (UPDATE cms_merch_products SET status = v_status, updated_by = v_admin, updated_at = now()
                   WHERE id = ANY (p_ids) AND status <> v_status RETURNING id)
    SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  ELSIF p_kind = 'ds' THEN
    WITH moved AS (UPDATE cms_designs SET status = v_status, updated_by = v_admin, updated_at = now()
                   WHERE id = ANY (p_ids) AND status <> v_status RETURNING id)
    SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  ELSE
    WITH moved AS (UPDATE cms_components SET status = v_status, updated_by = v_admin, updated_at = now()
                   WHERE id = ANY (p_ids) AND status <> v_status RETURNING id)
    SELECT array_agg(id ORDER BY id) INTO v_moved FROM moved;
  END IF;
  IF v_moved IS NULL THEN RETURN 0; END IF;
  PERFORM app.cms_audit(v_admin, 'catalog_item.' || p_to, 'catalog_item',
    CASE WHEN cardinality(v_moved) = 1 THEN v_moved[1]::text ELSE cardinality(v_moved) || ' items' END, NULL,
    NULL, jsonb_build_object('place', app.cms_catalog_place_name(p_kind), 'status', v_status, 'ids', to_jsonb(v_moved)));
  RETURN cardinality(v_moved);
END;
$$;--> statement-breakpoint

-- ── 3. deleting a Shop product ──
-- An order names its products in its items, and a product that has sold is one people bought: either way it is kept.
CREATE OR REPLACE FUNCTION app.cms_catalog_shop_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_before jsonb; v_sold integer;
BEGIN
  SELECT jsonb_build_object('name', p.name, 'brandId', p.brand_id, 'cat', p.category, 'priceMinor', p.price_minor, 'stock', p.stock,
      'sold', p.sold, 'status', initcap(p.status), 'card', app.cms_content_card('shop', p.id)), p.sold
    INTO v_before, v_sold FROM cms_shop_products p WHERE p.id = p_id FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  IF v_sold > 0 OR EXISTS (SELECT 1 FROM cms_orders o, jsonb_array_elements(o.items) e WHERE e ->> 'productId' = p_id::text) THEN
    RAISE EXCEPTION 'This product has orders, so it is kept. Take it down instead.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM cms_card_styles WHERE kind = 'shop' AND item_id = p_id::text;
  -- Its pictures (0202) and its cost go with it (ON DELETE CASCADE).
  DELETE FROM cms_shop_products WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'shop_product.delete', 'shop_product', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 4. the section and its routes ──
INSERT INTO "cms_sections" ("key", "label", "grp", "position") VALUES ('catalog', 'Catalog management', 'Our content', 54);--> statement-breakpoint
INSERT INTO "cms_section_routes" ("section", "route") VALUES
  ('catalog', 'cms/catalog'), ('catalog', 'cms/shop'), ('catalog', 'cms/merch'), ('catalog', 'cms/designs'),
  ('catalog', 'cms/components'), ('catalog', 'cms/images');--> statement-breakpoint

-- ── 5. the sidebar's figure ──
CREATE OR REPLACE FUNCTION app.cms_counts_catalog() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('catalog', (SELECT count(*) FROM cms_shop_products) + (SELECT count(*) FROM cms_merch_products)
    + (SELECT count(*) FROM cms_designs) + (SELECT count(*) FROM cms_components))
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_catalog_costs(text), app.cms_catalog_cost_set(text, uuid, bigint), app.cms_catalog_place(text, uuid[], text),
  app.cms_catalog_shop_delete(uuid), app.cms_counts_catalog() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_catalog_costs(text), app.cms_catalog_cost_set(text, uuid, bigint), app.cms_catalog_place(text, uuid[], text),
  app.cms_catalog_shop_delete(uuid) TO costume_app;
