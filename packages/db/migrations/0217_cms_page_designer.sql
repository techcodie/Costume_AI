-- ════════════════════════════════════════════════════════════════════════════
-- 0217 · SIR'S PAGE DESIGNER AND CONTENT PAGES (Costume CMS, 14 December:
-- VIEWS.pdesign "Design the page, then check Desktop, Tablet and Mobile", and
-- VIEWS.cpages "Lookbooks, articles and guides, designed with the page designer").
--
-- His designer works on the pages 0169 already keeps (cms_pages). Three
-- columns are added to them:
--
--   kind         what the page is: a site page ('page', every page there was
--                before this migration), or one of his content pages — an
--                'article', a 'lookbook' or a 'guide'. Content pages are listed
--                in Our content → Content pages; every page, of any kind, is on
--                the site at /p/<address> while it is published.
--   theme        his "Look and feel": an accent colour, a page background and a
--                font. Every key is optional; an empty object is the site's own
--                look, which is what every existing page has.
--   description  his "Search description", the line search engines show.
--
-- His designer's sections are 0169's six plus eight more that the site draws:
-- a button, image and text side by side, features, quotes, a gallery, a spacer,
-- a divider, and a grid of real records (Design Studio designs or Movie
-- Merchandise products, chosen one by one). The API checks every field
-- (apps/api/src/cms/blocks.ts); app.cms_blocks_check is the floor.
--
-- His Pricing, Video, Contact form, Animated globe, Timeline, Numbers strip,
-- Scrolling strip and Custom HTML are not section kinds here: the designer
-- shows them as "Coming soon" and the database refuses them.
--
-- Every write is the Content module, as his Menus and pages are, and leaves one
-- admin_audit row with 0164's 'page' target kind.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE "cms_pages" ADD COLUMN "kind" text DEFAULT 'page' NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_pages" ADD COLUMN "theme" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_pages" ADD COLUMN "description" text;--> statement-breakpoint
-- kind is NOT NULL, so IN is total.
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_kind_valid" CHECK ("kind" IN ('page', 'article', 'lookbook', 'guide'));--> statement-breakpoint
-- theme is NOT NULL, so jsonb_typeof is total. Its keys are checked by app.cms_page_theme_check on every write.
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_theme_object" CHECK (jsonb_typeof("theme") = 'object');--> statement-breakpoint
-- No description is NULL, said as its own arm; one that is there is real words.
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 300));--> statement-breakpoint
CREATE INDEX "cms_pages_kind" ON "cms_pages" ("kind", "updated_at");--> statement-breakpoint

-- The sections the site draws: 0169's six, and his designer's eight.
CREATE OR REPLACE FUNCTION app.cms_blocks_check(p_blocks jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_blocks IS NULL OR jsonb_typeof(p_blocks) <> 'array' THEN RAISE EXCEPTION 'A page is a list of sections.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_blocks) > 60 THEN RAISE EXCEPTION 'A page has 60 sections at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_blocks) b
             WHERE jsonb_typeof(b) <> 'object' OR coalesce(b ->> 't', '') NOT IN (
               'hero', 'text', 'image', 'cards', 'faq', 'cta',
               'button', 'split', 'features', 'quotes', 'gallery', 'spacer', 'divider', 'records')) THEN
    RAISE EXCEPTION 'That section cannot be kept on a page.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint

-- His "Look and feel": accent and background are #rrggbb, the font one of his three. Anything else is refused.
CREATE OR REPLACE FUNCTION app.cms_page_theme_check(p_theme jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE k text; v jsonb;
BEGIN
  IF p_theme IS NULL OR jsonb_typeof(p_theme) <> 'object' THEN RAISE EXCEPTION 'A page''s look is a set of fields.' USING ERRCODE = '22023'; END IF;
  FOR k, v IN SELECT e.key, e.value FROM jsonb_each(p_theme) e LOOP
    IF k IN ('accent', 'bg') THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is written #rrggbb.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'font' THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('Inter', 'Antonio', 'Serif') THEN RAISE EXCEPTION 'Pick one of the page fonts.' USING ERRCODE = '22023'; END IF;
    ELSE
      RAISE EXCEPTION 'A page''s look is an accent colour, a background and a font.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

-- A page in a list: 0169's fields, and its kind.
CREATE OR REPLACE FUNCTION app.cms_page_row(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', p.id, 'title', p.title, 'slug', '/' || p.slug, 'seo', p.seo, 'status', app.cms_page_status_name(p.status),
    'views', p.views, 'author', coalesce(nullif(btrim(u.display_name), ''), u.email, '-'), 'upd', p.updated_at, 'publishedAt', p.published_at,
    'content', (SELECT e.b ->> 'body' FROM jsonb_array_elements(p.blocks) WITH ORDINALITY e(b, n) WHERE e.b ->> 't' = 'text' ORDER BY e.n LIMIT 1),
    'kind', p.kind)
  FROM cms_pages p LEFT JOIN users u ON u.id = p.author_id WHERE p.id = p_id
$$;--> statement-breakpoint
-- One page for an editor: its row, its sections, its look and its search description.
CREATE OR REPLACE FUNCTION app.cms_page(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  SELECT app.cms_page_row(p.id) || jsonb_build_object('blocks', p.blocks, 'theme', p.theme, 'description', p.description) INTO v
  FROM cms_pages p WHERE p.id = p_id;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- His designer's Save draft and Publish: everything on the page, as it stands.
CREATE OR REPLACE FUNCTION app.cms_page_design_save(p_id uuid, p_title text, p_slug text, p_seo text, p_description text, p_theme jsonb,
    p_blocks jsonb, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := app.cms_page_title(p_title); v_status text := app.cms_page_status_key(p_status);
  v_slug text; v_seo text := nullif(btrim(coalesce(p_seo, '')), ''); v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_before jsonb; v_was text;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  IF v_seo IS NOT NULL AND length(v_seo) > 160 THEN RAISE EXCEPTION 'A search title is 160 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_desc IS NOT NULL AND length(v_desc) > 300 THEN RAISE EXCEPTION 'A search description is 300 characters at most.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_page_theme_check(p_theme);
  PERFORM app.cms_blocks_check(p_blocks);
  SELECT jsonb_build_object('title', title, 'slug', slug, 'status', status, 'sections', jsonb_array_length(blocks), 'theme', theme), status
    INTO v_before, v_was FROM cms_pages WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  v_slug := app.cms_page_slug_free(p_slug, p_id);
  UPDATE cms_pages SET title = v_title, slug = v_slug, seo = v_seo, description = v_desc, theme = p_theme, blocks = p_blocks, status = v_status,
    published_at = CASE WHEN v_status = 'published' AND v_was = 'published' THEN published_at WHEN v_status = 'published' THEN now() END,
    updated_by = v_admin, updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_status = 'published' THEN 'page.publish' ELSE 'page.draft' END, 'page', p_id::text, NULL, v_before,
    jsonb_build_object('title', v_title, 'slug', v_slug, 'status', v_status, 'sections', jsonb_array_length(p_blocks), 'theme', p_theme));
END;
$$;--> statement-breakpoint

-- His "Add a content page" (and "Add a page"): a title, an address, a kind and the starting layout's sections. Always a
-- draft: nothing reaches the site until it is published.
CREATE OR REPLACE FUNCTION app.cms_page_design_create(p_title text, p_slug text, p_kind text, p_blocks jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := app.cms_page_title(p_title); v_slug text; v_id uuid;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('page', 'article', 'lookbook', 'guide') THEN RAISE EXCEPTION 'Pick an article, a lookbook or a guide.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_blocks_check(p_blocks);
  v_slug := app.cms_page_slug_free(CASE WHEN app.cms_slug(p_slug) = '' THEN v_title ELSE p_slug END, NULL);
  INSERT INTO cms_pages (title, slug, seo, status, kind, blocks, author_id, updated_by)
  VALUES (v_title, v_slug, left(v_title || ' | CostumeAI Studio', 160), 'draft', p_kind, p_blocks, v_admin, v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'page.create', 'page', v_id::text, NULL, NULL,
    jsonb_build_object('title', v_title, 'slug', v_slug, 'status', 'draft', 'kind', p_kind));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- His Duplicate: the same page as a new draft, "(copy)" on its title and a free address beside the original's.
CREATE OR REPLACE FUNCTION app.cms_page_duplicate(p_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); r cms_pages%ROWTYPE; v_base text; v_try text; v_n integer := 1; v_title text; v_id uuid;
BEGIN
  SELECT * INTO r FROM cms_pages WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  -- A title is 120 characters at most, and " (copy)" is seven.
  v_title := btrim(left(r.title, 113)) || ' (copy)';
  -- An address is 80 at most; trimmed of a hyphen a cut may leave, so the shape still holds.
  v_base := btrim(left(r.slug, 70), '-') || '-copy';
  v_try := v_base;
  WHILE EXISTS (SELECT 1 FROM cms_pages WHERE slug = v_try) LOOP
    v_n := v_n + 1;
    v_try := v_base || '-' || v_n;
  END LOOP;
  INSERT INTO cms_pages (title, slug, seo, description, status, kind, theme, blocks, author_id, updated_by)
  VALUES (v_title, v_try, r.seo, r.description, 'draft', r.kind, r.theme, r.blocks, v_admin, v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'page.create', 'page', v_id::text, NULL, NULL,
    jsonb_build_object('title', v_title, 'slug', v_try, 'status', 'draft', 'kind', r.kind, 'from', p_id));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- His Delete on a content page. A site page is not deleted here: it is what a menu item or a coded page stands on,
-- and it leaves the site by being unpublished.
CREATE OR REPLACE FUNCTION app.cms_page_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_kind text;
BEGIN
  SELECT jsonb_build_object('title', title, 'slug', slug, 'status', status, 'kind', kind), kind INTO v_before, v_kind FROM cms_pages WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  IF v_kind = 'page' THEN RAISE EXCEPTION 'A site page is taken off the site by unpublishing it, not deleted.' USING ERRCODE = '22023'; END IF;
  DELETE FROM cms_pages WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'page.delete', 'page', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- His Content pages table: every article, lookbook and guide, the most recently changed first.
CREATE OR REPLACE FUNCTION app.cms_content_pages() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN coalesce((SELECT jsonb_agg(app.cms_page_row(p.id) ORDER BY p.updated_at DESC, p.id) FROM cms_pages p WHERE p.kind <> 'page'), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- The sidebar's count beside Content pages (0165's per-group counts).
CREATE OR REPLACE FUNCTION app.cms_counts_pages() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN jsonb_build_object('cpages', (SELECT count(*) FROM cms_pages WHERE kind <> 'page'));
END;
$$;--> statement-breakpoint

-- A published page, by its address, for anyone; each read is one view counted. Now with its kind, look and description.
CREATE OR REPLACE FUNCTION app.site_page_view(p_slug text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  UPDATE cms_pages SET views = views + 1 WHERE slug = p_slug AND status = 'published'
  RETURNING jsonb_build_object('id', id, 'title', title, 'slug', slug, 'seo', seo, 'blocks', blocks, 'updatedAt', updated_at,
    'kind', kind, 'theme', theme, 'description', description) INTO v;
  RETURN v;
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_page_theme_check(jsonb)', 'app.cms_page_design_save(uuid, text, text, text, text, jsonb, jsonb, text)',
    'app.cms_page_design_create(text, text, text, jsonb)', 'app.cms_page_duplicate(uuid)', 'app.cms_page_delete(uuid)',
    'app.cms_content_pages()', 'app.cms_counts_pages()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
