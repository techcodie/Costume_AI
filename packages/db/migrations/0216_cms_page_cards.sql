-- ════════════════════════════════════════════════════════════════════════════
-- 0216 · SIR'S PROFILE CARDS (Costume CMS, 14 December: Site → Profile cards,
-- "the real card for each page, with live design tools").
--
--   cms_page_card_designs  one row per site page whose cards an admin has
--                          restyled: Shop, Movie merchandise, Design Studio,
--                          Marketplace and Freelance gigs. No row is the page's
--                          own look, exactly as it was before this migration.
--
-- A design is a small JSON object of his "Colours and shape", "Layout and
-- image" and "Show or hide parts" tools. Every key is optional: a key that is
-- not there leaves that part of the card as the page draws it. The save
-- function checks every key and value, so the site never reads a value it
-- cannot draw (a colour that is not one, a size outside his sliders).
--
-- Read by everybody (the site's pages read it for every visitor) through
-- app.site_page_card_designs(); changed only through app.cms_page_card_* with
-- the Content module, as his Menus and pages are. Audit rows use 0164's 'page'
-- target kind.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "cms_page_card_designs" (
	"page" text PRIMARY KEY NOT NULL,
	"design" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_page_card_designs_page_valid" CHECK ("page" IN ('shop', 'merch', 'ds', 'market', 'fl')),
	CONSTRAINT "cms_page_card_designs_design_object" CHECK (jsonb_typeof("design") = 'object')
);--> statement-breakpoint
ALTER TABLE "cms_page_card_designs" ADD CONSTRAINT "cms_page_card_designs_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_page_card_designs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_page_card_designs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: no org id is ever a page name, so the app role reads no row directly.
CREATE POLICY "cms_page_card_designs_functions_only" ON "cms_page_card_designs" FOR SELECT USING ("page" = app.current_org()::text);--> statement-breakpoint

-- His tools' ranges: colours are #rrggbb, roundness 0-40, title size 12-34, the
-- three card sizes, the two photo fits, the site's house faces (lib/site-fonts.ts)
-- with Georgia and the system face, and each page's own parts.
CREATE OR REPLACE FUNCTION app.page_card_design_check(p_page text, p_design jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE k text; v jsonb;
  v_parts text[] := CASE p_page
    WHEN 'shop' THEN ARRAY['tags', 'save', 'mtm', 'maker', 'share', 'buy']
    WHEN 'market' THEN ARRAY['badge', 'save', 'seller', 'meta', 'share', 'buy']
    WHEN 'fl' THEN ARRAY['role', 'stats', 'desc', 'tags', 'poster', 'buttons']
    ELSE ARRAY['badge', 'tag', 'sub', 'price', 'button'] END;
BEGIN
  IF p_page IS NULL OR p_page NOT IN ('shop', 'merch', 'ds', 'market', 'fl') THEN
    RAISE EXCEPTION 'There is no such page of cards.' USING ERRCODE = 'P0002';
  END IF;
  IF p_design IS NULL OR jsonb_typeof(p_design) <> 'object' THEN RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023'; END IF;
  FOR k, v IN SELECT * FROM jsonb_each(p_design) LOOP
    IF k IN ('accent', 'bg', 'btn', 'btx', 'tc') THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'rad' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT BETWEEN 0 AND 40 THEN RAISE EXCEPTION 'Corner roundness is 0 to 40.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'ts' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT BETWEEN 12 AND 34 THEN RAISE EXCEPTION 'Title size is 12 to 34.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'w' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT IN (250, 290, 340) THEN RAISE EXCEPTION 'Card size is Compact, Comfortable or Large.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'fit' THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('contain', 'cover') THEN RAISE EXCEPTION 'Photo fit shows the whole photo or fills the area.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'tf' THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('Inter', 'Instrument Serif', 'Antonio', 'JetBrains Mono', 'Georgia', 'System') THEN
        RAISE EXCEPTION 'Pick one of the title fonts.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'hide' THEN
      IF jsonb_typeof(v) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(v) e WHERE jsonb_typeof(e) <> 'string' OR NOT ((e #>> '{}') = ANY(v_parts))) THEN
        RAISE EXCEPTION 'That part is not on this page''s card.' USING ERRCODE = '22023';
      END IF;
    ELSE
      RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_page_card_designs() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_object_agg(d.page, jsonb_build_object('design', d.design, 'at', d.updated_at)) FROM cms_page_card_designs d), '{}'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_page_card_save(p_page text, p_design jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  PERFORM app.page_card_design_check(p_page, p_design);
  SELECT design INTO v_before FROM cms_page_card_designs WHERE page = p_page;
  INSERT INTO cms_page_card_designs (page, design, updated_by) VALUES (p_page, p_design, v_admin)
  ON CONFLICT (page) DO UPDATE SET design = excluded.design, updated_by = excluded.updated_by, updated_at = now();
  PERFORM app.cms_audit(v_admin, 'page_card.save', 'page', p_page, NULL, v_before, p_design);
END;
$$;--> statement-breakpoint
-- His "Reset design": the page's own look again.
CREATE OR REPLACE FUNCTION app.cms_page_card_reset(p_page text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  IF p_page IS NULL OR p_page NOT IN ('shop', 'merch', 'ds', 'market', 'fl') THEN RAISE EXCEPTION 'There is no such page of cards.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM cms_page_card_designs WHERE page = p_page RETURNING design INTO v_before;
  IF v_before IS NOT NULL THEN PERFORM app.cms_audit(v_admin, 'page_card.reset', 'page', p_page, NULL, v_before, NULL); END IF;
END;
$$;--> statement-breakpoint
-- What the site's pages read, signed in or not: the designs and nothing else.
CREATE OR REPLACE FUNCTION app.site_page_card_designs() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_object_agg(page, design), '{}'::jsonb) FROM public.cms_page_card_designs
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.page_card_design_check(text, jsonb) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_page_card_designs() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_page_card_save(text, jsonb) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_page_card_reset(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.site_page_card_designs() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.page_card_design_check(text, jsonb) TO costume_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_page_card_designs() TO costume_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_page_card_save(text, jsonb) TO costume_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_page_card_reset(text) TO costume_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.site_page_card_designs() TO costume_app;
