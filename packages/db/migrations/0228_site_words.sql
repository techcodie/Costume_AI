-- ════════════════════════════════════════════════════════════════════════════
-- 0228 · THE WORDS OF SIR'S DESIGNED PAGES, typed in place in Live editing.
--
-- The Home page (/about), About us and Innovations are pages the app draws in
-- sir's own design. Live editing used to open a separate CMS page of starter
-- sections for each of them, and publishing that page put those sections in
-- place of the whole design. Now Live editing opens the designed page itself,
-- and what an admin types there is kept here: for each designed page, only the
-- texts that differ from the design's own words, each under the key the page
-- gives that text. The design is never stored, so publishing cannot replace it.
--
--   site_words   page (the designed page's key: home, about-us, innovations),
--                the published words, the draft, who saved last and when
--
-- Anyone reads the published words through app.site_words(page). Only an admin
-- whose role has Content reads the draft (app.cms_words) and saves
-- (app.cms_words_save), and every save is one admin_audit row.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "site_words" (
	"page" text PRIMARY KEY NOT NULL,
	"words" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"draft" jsonb,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	-- The designed page's key, shaped like a page address. `page` is the primary key, so NOT NULL: this is total.
	CONSTRAINT "site_words_page_shape" CHECK ("page" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("page") <= 80),
	-- The published words: texts by key. NOT NULL, so total.
	CONSTRAINT "site_words_words_object" CHECK (jsonb_typeof("words") = 'object'),
	-- No draft is NULL, its own arm; a draft is texts by key.
	CONSTRAINT "site_words_draft_object" CHECK ("draft" IS NULL OR jsonb_typeof("draft") = 'object')
);--> statement-breakpoint
ALTER TABLE "site_words" ADD CONSTRAINT "site_words_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "site_words" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "site_words" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a page key is never an organisation's id.
CREATE POLICY "site_words_functions_only" ON "site_words" FOR SELECT USING ("page" = app.current_org()::text);--> statement-breakpoint

-- What a save may hold: texts by key, each key the shape a page gives its texts, each text real words.
CREATE OR REPLACE FUNCTION app.site_words_check(p_words jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text; v jsonb; n integer := 0;
BEGIN
  IF p_words IS NULL OR jsonb_typeof(p_words) <> 'object' THEN
    RAISE EXCEPTION 'Send the page’s words as texts by key.' USING ERRCODE = '22023';
  END IF;
  FOR k, v IN SELECT e.key, e.value FROM jsonb_each(p_words) e LOOP
    n := n + 1;
    IF n > 2000 THEN RAISE EXCEPTION 'A page keeps 2,000 changed texts at most.' USING ERRCODE = '22023'; END IF;
    IF k !~ '^[a-z0-9][a-z0-9._-]{0,119}$' THEN RAISE EXCEPTION 'A text on this page has a key the page does not give its texts.' USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(v) <> 'string' THEN RAISE EXCEPTION 'Each text is words.' USING ERRCODE = '22023'; END IF;
    IF btrim(v #>> '{}') = '' THEN
      RAISE EXCEPTION 'A text cannot be empty. Type its words, or Undo to put the design’s words back.' USING ERRCODE = '22023';
    END IF;
    IF length(v #>> '{}') > 4000 THEN RAISE EXCEPTION 'A text is 4,000 characters at most.' USING ERRCODE = '22023'; END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

-- For anyone: a designed page's published words ('{}' when nobody changed any).
CREATE OR REPLACE FUNCTION app.site_words(p_page text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT w.words FROM site_words w WHERE w.page = p_page), '{}'::jsonb)
$$;--> statement-breakpoint

-- For an admin whose role has Content: the published words, the draft, and who saved last and when.
CREATE OR REPLACE FUNCTION app.cms_words(p_page text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v jsonb;
BEGIN
  SELECT jsonb_build_object('page', w.page, 'words', w.words, 'draft', w.draft, 'updatedAt', w.updated_at, 'publishedAt', w.published_at,
      'by', coalesce(nullif(btrim(u.display_name), ''), u.email))
    INTO v FROM site_words w LEFT JOIN users u ON u.id = w.updated_by WHERE w.page = p_page;
  RETURN coalesce(v, jsonb_build_object('page', p_page, 'words', '{}'::jsonb, 'draft', NULL, 'updatedAt', NULL, 'publishedAt', NULL, 'by', NULL));
END;
$$;--> statement-breakpoint

-- Live editing's Save draft and Publish. Publish puts the words on the site and clears the draft; Save draft keeps them
-- for the admin only, and visitors go on reading the published words.
CREATE OR REPLACE FUNCTION app.cms_words_save(p_page text, p_words jsonb, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_status text := app.cms_page_status_key(p_status); v_before jsonb;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  IF p_page IS NULL OR p_page !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_page) > 80 THEN
    RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM app.site_words_check(p_words);
  SELECT jsonb_build_object('published', (SELECT count(*) FROM jsonb_object_keys(w.words)),
      'draft', CASE WHEN w.draft IS NULL THEN NULL ELSE (SELECT count(*) FROM jsonb_object_keys(w.draft)) END)
    INTO v_before FROM site_words w WHERE w.page = p_page;
  IF v_status = 'published' THEN
    INSERT INTO site_words (page, words, draft, updated_by, updated_at, published_at) VALUES (p_page, p_words, NULL, v_admin, now(), now())
    ON CONFLICT (page) DO UPDATE SET words = EXCLUDED.words, draft = NULL, updated_by = v_admin, updated_at = now(), published_at = now();
  ELSE
    INSERT INTO site_words (page, draft, updated_by, updated_at) VALUES (p_page, p_words, v_admin, now())
    ON CONFLICT (page) DO UPDATE SET draft = EXCLUDED.draft, updated_by = v_admin, updated_at = now();
  END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_status = 'published' THEN 'page.words_publish' ELSE 'page.words_draft' END, 'page', p_page, NULL,
    v_before, jsonb_build_object('status', v_status, 'texts', (SELECT count(*) FROM jsonb_object_keys(p_words))));
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.site_words_check(jsonb)', 'app.site_words(text)', 'app.cms_words(text)', 'app.cms_words_save(text, jsonb, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
