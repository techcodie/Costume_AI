-- ════════════════════════════════════════════════════════════════════════════
-- 0169 · SIR'S CMS, THE SITE — his Menus and pages (design/uploads/costume-cms-7dec.html,
-- VIEWS.menus, VIEWS.pageedit) and the site that reads them.
--
--   cms_menu_items  the Studio's top menu, its utility links (top right) and its
--                   side menu (groups and their items), as the admin arranges
--                   them. The menus themselves are the app's code
--                   (apps/web/lib/studio.ts); a row keeps the CODE KEY it stands
--                   for (`des`, `notepad`, `my-space`, `projects`) so the site's
--                   test ids and links stay the code's, and says what the admin
--                   changed: its place, its label (NULL = the code's own), shown
--                   or hidden, deleted. Deleting a code item keeps its row as
--                   `removed`, so the item does not come back as "new in the
--                   code". An item the admin ADDS has no code key: it opens the
--                   CMS page linked to it, and the site shows it only while that
--                   page is published (a link to nothing is not drawn).
--                   The rows are written from the code itself, by the Menus page
--                   (app.cms_menu_sync), never copied here: a snapshot of the
--                   code in SQL would go stale the day the code changes. Until
--                   an admin first opens Menus and pages, nothing is stored and
--                   the site draws the code, as it always has.
--   cms_pages       his pages: title, address, search title, Published or
--                   Draft, his six section types, views, author. His list is
--                   seeded as DRAFTS with his default sections — never
--                   published by a migration. A published page is shown at
--                   /p/<address>, and where the app has a coded page for it
--                   (About us, Innovations, the policies) in place of it.
--   cms_banners     his Consult us banners. His five are seeded SWITCHED OFF:
--                   they are claims about the service, and nothing appears on
--                   the site until an admin switches one on.
--   cms_notices     his announcements, "shown at the top of the Studio to every
--                   signed-in user". The one banner that platform_settings held
--                   (`announcement.banner`, 0133) moves in here with its id and
--                   its dates, so a person who dismissed it stays dismissed.
--                   His four are NOT seeded: a maintenance window on a date and
--                   a festive offer on a plan we do not sell are his examples,
--                   not anything that is happening.
--
-- Every write is the admin's role opening Content (his Roles and permissions:
-- Menus and pages is content work), and leaves one admin_audit row. Reads for
-- the site need no session: every visitor's Studio frame reads the menus.
-- ════════════════════════════════════════════════════════════════════════════

-- ── pages ──
CREATE TABLE "cms_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"seo" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"views" bigint DEFAULT 0 NOT NULL,
	"author_id" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "cms_pages_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 120),
	-- The address without its slash: lowercase words joined by single hyphens (his "/about-us" is stored "about-us").
	CONSTRAINT "cms_pages_slug_shape" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") <= 80),
	CONSTRAINT "cms_pages_seo_usable" CHECK ("seo" IS NULL OR (btrim("seo") <> '' AND length("seo") <= 160)),
	CONSTRAINT "cms_pages_status_valid" CHECK ("status" IN ('published', 'draft')),
	-- A list of sections, sixty at most. CASE, not AND: jsonb_array_length raises on a non-array.
	CONSTRAINT "cms_pages_blocks_list" CHECK (CASE WHEN jsonb_typeof("blocks") = 'array' THEN jsonb_array_length("blocks") <= 60 ELSE false END),
	CONSTRAINT "cms_pages_views_counted" CHECK ("views" >= 0),
	-- A published page says when; IS NOT NULL is total, and status is NOT NULL.
	CONSTRAINT "cms_pages_published_dated" CHECK ("status" = 'draft' OR "published_at" IS NOT NULL)
);--> statement-breakpoint
CREATE UNIQUE INDEX "cms_pages_slug" ON "cms_pages" ("slug");--> statement-breakpoint
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_author_fk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_pages" ADD CONSTRAINT "cms_pages_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_pages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a status is one of two words, never an organisation's id.
CREATE POLICY "cms_pages_functions_only" ON "cms_pages" FOR SELECT USING ("status" = app.current_org()::text);--> statement-breakpoint

-- ── menus ──
CREATE TABLE "cms_menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"menu" text NOT NULL,
	"parent_id" uuid,
	"code_key" text,
	"label" text,
	"shown" boolean DEFAULT true NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"position" integer NOT NULL,
	"page_id" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- His three lists: the top menu, the utility links (top right), the side menu.
	CONSTRAINT "cms_menu_items_menu_valid" CHECK ("menu" IN ('top', 'utility', 'side')),
	-- Only the side menu has groups; a side row with no parent IS a group.
	CONSTRAINT "cms_menu_items_parent_in_side" CHECK ("parent_id" IS NULL OR "menu" = 'side'),
	CONSTRAINT "cms_menu_items_key_shape" CHECK ("code_key" IS NULL OR ("code_key" ~ '^[a-z][a-z0-9-]*$' AND length("code_key") <= 60)),
	-- NULL is "the code's own label"; an override is real words.
	CONSTRAINT "cms_menu_items_label_usable" CHECK ("label" IS NULL OR (btrim("label") <> '' AND length("label") <= 80)),
	-- An item the admin added has no code behind it, so it must have a name.
	CONSTRAINT "cms_menu_items_says_what" CHECK ("code_key" IS NOT NULL OR "label" IS NOT NULL),
	-- Only a code item is kept when deleted (so it does not come back as new); an added one is deleted outright.
	CONSTRAINT "cms_menu_items_removed_is_code" CHECK (NOT "removed" OR "code_key" IS NOT NULL),
	-- A code item goes where the code sends it; only an added item opens a CMS page.
	CONSTRAINT "cms_menu_items_page_is_added" CHECK ("page_id" IS NULL OR "code_key" IS NULL)
);--> statement-breakpoint
ALTER TABLE "cms_menu_items" ADD CONSTRAINT "cms_menu_items_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms_menu_items"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_menu_items" ADD CONSTRAINT "cms_menu_items_page_fk" FOREIGN KEY ("page_id") REFERENCES "cms_pages"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_menu_items" ADD CONSTRAINT "cms_menu_items_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One row per code item: a group's key among the side menu's groups, an item's among its items (`components` is both).
CREATE UNIQUE INDEX "cms_menu_items_code" ON "cms_menu_items" ("menu", ("parent_id" IS NULL), "code_key") WHERE "code_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "cms_menu_items_order" ON "cms_menu_items" ("menu", "parent_id", "position");--> statement-breakpoint
ALTER TABLE "cms_menu_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_menu_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a menu is one of three words, never an organisation's id.
CREATE POLICY "cms_menu_items_functions_only" ON "cms_menu_items" FOR SELECT USING ("menu" = app.current_org()::text);--> statement-breakpoint

-- ── Consult us banners ──
CREATE TABLE "cms_banners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page" text DEFAULT 'consult' NOT NULL,
	"title" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"tint" text NOT NULL,
	"shown" boolean DEFAULT true NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- His banners are the Consult us page's ("page: Consult us").
	CONSTRAINT "cms_banners_page_valid" CHECK ("page" IN ('consult')),
	CONSTRAINT "cms_banners_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "cms_banners_text_bounded" CHECK (length("text") <= 300),
	-- One of his palette's colours, as he assigns them (col[i % 8]).
	CONSTRAINT "cms_banners_tint_hex" CHECK ("tint" ~ '^#[0-9a-f]{6}$')
);--> statement-breakpoint
ALTER TABLE "cms_banners" ADD CONSTRAINT "cms_banners_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_banners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_banners" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a page is one word, never an organisation's id.
CREATE POLICY "cms_banners_functions_only" ON "cms_banners" FOR SELECT USING ("page" = app.current_org()::text);--> statement-breakpoint
-- His five, word for word (DB.banners), with his tints; switched off until an admin switches each on.
INSERT INTO "cms_banners" ("title", "text", "tint", "shown", "position") VALUES
  ('Plan and execute a movie project', 'Costume design with CostumeAI, inside your budget.', '#8b6cf0', false, 0),
  ('Every character, every scene', 'A scene-wise costume plan, fully documented.', '#e0527a', false, 1),
  ('Budgets that stay on track', 'Costs tracked from first sketch to last fitting.', '#1f9a7b', false, 2),
  ('Live updates, every step', 'From cutting to dispatch, you see every step.', '#d98a1d', false, 3),
  ('Confidential by design', 'Your script is seen only by our admin team.', '#3b7bdc', false, 4);--> statement-breakpoint

-- ── announcements ──
CREATE TABLE "cms_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text DEFAULT 'Info' NOT NULL,
	"title" text NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"shown" boolean DEFAULT true NOT NULL,
	-- His form asks for no dates; the console's announcement had them, and keeps them here.
	"shows_from" date,
	"shows_until" date,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_notices_kind_valid" CHECK ("kind" IN ('Info', 'New', 'Promo', 'Beta')),
	CONSTRAINT "cms_notices_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "cms_notices_text_bounded" CHECK (length("text") <= 300),
	-- Either end may be open; when both are given they are in order. NULL is decided first.
	CONSTRAINT "cms_notices_dates_ordered" CHECK ("shows_from" IS NULL OR "shows_until" IS NULL OR "shows_from" <= "shows_until")
);--> statement-breakpoint
ALTER TABLE "cms_notices" ADD CONSTRAINT "cms_notices_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_notices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_notices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a kind is one of four words, never an organisation's id.
CREATE POLICY "cms_notices_functions_only" ON "cms_notices" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint
-- The console's one banner (0133), carried over with its id (dismissals are stored by it) and its dates.
-- 0133's CHECK means a stored value is a valid banner; anything else was never shown and is not carried.
INSERT INTO "cms_notices" ("id", "kind", "title", "text", "shown", "shows_from", "shows_until", "position")
SELECT (s.value ->> 'id')::uuid, 'Info', s.value ->> 'text', '', true, (s.value ->> 'from')::date, (s.value ->> 'until')::date, 0
FROM "platform_settings" s WHERE s.key = 'announcement.banner' AND s.value IS NOT NULL AND app.announcement_valid(s.value);--> statement-breakpoint
UPDATE "platform_settings" SET "value" = NULL WHERE "key" = 'announcement.banner';--> statement-breakpoint

-- ── his helpers ──
-- An address from what somebody typed: "/About us!" → "about-us".
CREATE OR REPLACE FUNCTION app.cms_slug(p_text text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT btrim(left(btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'), '-'), 80), '-')
$$;--> statement-breakpoint
-- His mkBlocks(title): a page about us gets the About-us copy he wrote; any other page his three starter sections.
-- His links are his prototype's addresses; they point where the app keeps those pages (/consult-us is /consult,
-- /contact is About us, Contact).
CREATE OR REPLACE FUNCTION app.cms_default_blocks(p_title text) RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN lower(coalesce(p_title, '')) LIKE '%about%' THEN jsonb_build_array(
      jsonb_build_object('t', 'hero', 'title', 'Costume design, planned like a production',
        'sub', 'CostumeAI Studio helps costume designers, production houses and tailors plan, source and make every look, from script to screen.',
        'img', '', 'btn', 'Talk to us', 'link', '/consult'),
      jsonb_build_object('t', 'text', 'h', 'Our story',
        'body', E'We started in a fashion retail business and saw how much of a costume plan is lost between the script, the designer and the tailor.\nCostumeAI Studio keeps every character, look, budget and fitting in one place.'),
      jsonb_build_object('t', 'image', 'img', '', 'cap', 'Our design studio'),
      jsonb_build_object('t', 'cards', 'h', 'The team', 'items', jsonb_build_array(
        jsonb_build_object('img', '', 'tag', 'Founder', 'title', 'Mohit', 'text', 'Part of the CostumeAI Studio team.'),
        jsonb_build_object('img', '', 'tag', 'Costume designers', 'title', 'Design team', 'text', 'Part of the CostumeAI Studio team.'),
        jsonb_build_object('img', '', 'tag', 'Sourcing and tailoring', 'title', 'Production desk', 'text', 'Part of the CostumeAI Studio team.'),
        jsonb_build_object('img', '', 'tag', 'Customer success', 'title', 'Support', 'text', 'Part of the CostumeAI Studio team.'))),
      jsonb_build_object('t', 'cards', 'h', 'What we believe', 'items', jsonb_build_array(
        jsonb_build_object('img', '', 'tag', 'Value', 'title', 'Craft first', 'text', 'Every garment starts with a story.'),
        jsonb_build_object('img', '', 'tag', 'Value', 'title', 'Transparent costs', 'text', 'Budgets tracked from sketch to fitting.'),
        jsonb_build_object('img', '', 'tag', 'Value', 'title', 'Confidential', 'text', 'Scripts stay with our admin team only.'))),
      jsonb_build_object('t', 'faq', 'h', 'Common questions', 'items', jsonb_build_array(
        jsonb_build_object('q', 'Who is CostumeAI Studio for?', 'a', 'Costume designers, production houses, tailors, stylists and students.'),
        jsonb_build_object('q', 'Is my script safe?', 'a', 'Yes. Scripts are visible only to the admin team.'))),
      jsonb_build_object('t', 'cta', 'h', 'Plan your next project with us', 'btn', 'Design a movie project', 'link', '/consult'))
  ELSE jsonb_build_array(
      jsonb_build_object('t', 'hero', 'title', p_title, 'sub', 'Write a short, clear line that tells visitors what this page is for.',
        'img', '', 'btn', 'Get started', 'link', '/'),
      jsonb_build_object('t', 'text', 'h', 'About ' || p_title, 'body', 'Write the main content of this page here. Use a new line for a new paragraph.'),
      jsonb_build_object('t', 'cta', 'h', 'Need help?', 'btn', 'Contact us', 'link', '/about/us#contact'))
  END
$$;--> statement-breakpoint
-- His page form's Content is the page's first Text section: it sets that section's words (adding one when there is none).
CREATE OR REPLACE FUNCTION app.cms_blocks_content(p_blocks jsonb, p_content text) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v_at integer;
BEGIN
  IF p_content IS NULL THEN RETURN p_blocks; END IF;
  SELECT e.n - 1 INTO v_at FROM jsonb_array_elements(p_blocks) WITH ORDINALITY e(b, n) WHERE e.b ->> 't' = 'text' ORDER BY e.n LIMIT 1;
  IF v_at IS NULL THEN
    IF btrim(p_content) = '' THEN RETURN p_blocks; END IF;
    RETURN p_blocks || jsonb_build_array(jsonb_build_object('t', 'text', 'h', '', 'body', p_content));
  END IF;
  RETURN jsonb_set(p_blocks, ARRAY[v_at::text, 'body'], to_jsonb(p_content));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_page_status_name(p_status text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_status WHEN 'published' THEN 'Published' ELSE 'Draft' END
$$;--> statement-breakpoint
-- His status words to ours; NULL for anything else.
CREATE OR REPLACE FUNCTION app.cms_page_status_key(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE lower(btrim(coalesce(p_name, ''))) WHEN 'published' THEN 'published' WHEN 'draft' THEN 'draft' ELSE NULL END
$$;--> statement-breakpoint
-- The sections he draws: hero, text, image, cards, questions, call to action. The API checks every field; this is the floor.
CREATE OR REPLACE FUNCTION app.cms_blocks_check(p_blocks jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_blocks IS NULL OR jsonb_typeof(p_blocks) <> 'array' THEN RAISE EXCEPTION 'A page is a list of sections.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_blocks) > 60 THEN RAISE EXCEPTION 'A page has 60 sections at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_blocks) b
             WHERE jsonb_typeof(b) <> 'object' OR coalesce(b ->> 't', '') NOT IN ('hero', 'text', 'image', 'cards', 'faq', 'cta')) THEN
    RAISE EXCEPTION 'A section is a hero, text, image, cards, questions or a call to action.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint
-- A page's address, checked: the shape, and nobody else's.
CREATE OR REPLACE FUNCTION app.cms_page_slug_free(p_slug text, p_page uuid) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v text := app.cms_slug(p_slug);
BEGIN
  IF v = '' THEN RAISE EXCEPTION 'Give the page an address: letters, numbers and hyphens.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM cms_pages WHERE slug = v AND id IS DISTINCT FROM p_page) THEN
    RAISE EXCEPTION 'Another page already uses the address /%.', v USING ERRCODE = '22023';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_page_title(p_title text) RETURNS text
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v text := btrim(coalesce(p_title, ''));
BEGIN
  IF v = '' THEN RAISE EXCEPTION 'Add a title' USING ERRCODE = '22023'; END IF;
  IF length(v) > 120 THEN RAISE EXCEPTION 'A title is 120 characters at most.' USING ERRCODE = '22023'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_page_row(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', p.id, 'title', p.title, 'slug', '/' || p.slug, 'seo', p.seo, 'status', app.cms_page_status_name(p.status),
    'views', p.views, 'author', coalesce(nullif(btrim(u.display_name), ''), u.email, '-'), 'upd', p.updated_at, 'publishedAt', p.published_at,
    'content', (SELECT e.b ->> 'body' FROM jsonb_array_elements(p.blocks) WITH ORDINALITY e(b, n) WHERE e.b ->> 't' = 'text' ORDER BY e.n LIMIT 1))
  FROM cms_pages p LEFT JOIN users u ON u.id = p.author_id WHERE p.id = p_id
$$;--> statement-breakpoint

-- His page list (DB.pages, then the pages his file adds), as drafts with his sections and his search titles.
INSERT INTO "cms_pages" ("title", "slug", "seo", "status", "blocks", "created_at", "updated_at")
SELECT v.t, v.s, v.t || ' | CostumeAI Studio', 'draft', app.cms_default_blocks(v.t), now() + (v.n || ' milliseconds')::interval, now()
FROM (VALUES
  (1, 'About us', 'about-us'), (2, 'Innovations', 'innovations'), (3, 'Design Studio landing', 'design-studio'),
  (4, 'Movie Merchandise landing', 'merchandise'), (5, 'Freelance gigs landing', 'freelance-gigs'), (6, 'FAQ', 'faq'),
  (7, 'Pricing', 'pricing'), (8, 'Privacy policy', 'privacy'), (9, 'Terms of use', 'terms'), (10, 'Consent forms', 'consent'),
  (11, 'Cookie policy', 'cookies'), (12, 'Security', 'security'), (13, 'Help centre', 'help'), (14, 'Contact us', 'contact'),
  (15, 'Home page', 'home'), (16, 'Tailor network', 'tailor-network'), (17, 'Size Universe', 'size-universe'),
  (18, 'Measurements library', 'measurements'), (19, 'Components', 'components'), (20, 'Costume AI Research', 'costume-ai-research'),
  (21, 'Shop', 'shop'), (22, 'Marketplace', 'marketplace'), (23, 'Community', 'community'), (24, 'Consult us', 'consult-us'),
  (25, 'Made to measure', 'made-to-measure')
) AS v(n, t, s);--> statement-breakpoint

-- ── his Menus and pages, read ──
CREATE OR REPLACE FUNCTION app.cms_site() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN jsonb_build_object(
    'now', now(),
    'menus', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'menu', m.menu, 'parentId', m.parent_id, 'key', m.code_key,
        'label', m.label, 'shown', m.shown, 'pageId', m.page_id,
        'page', CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('title', p.title, 'slug', '/' || p.slug, 'status', app.cms_page_status_name(p.status)) END)
        ORDER BY m.menu, m.position, m.created_at, m.id)
      FROM cms_menu_items m LEFT JOIN cms_pages p ON p.id = m.page_id WHERE NOT m.removed), '[]'::jsonb),
    'pages', coalesce((SELECT jsonb_agg(app.cms_page_row(p.id) ORDER BY p.created_at, p.id) FROM cms_pages p), '[]'::jsonb),
    'banners', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'text', b.text, 'tint', b.tint, 'on', b.shown, 'page', 'Consult us')
        ORDER BY b.position, b.created_at, b.id) FROM cms_banners b), '[]'::jsonb),
    'notices', coalesce((SELECT jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'text', n.text, 'kind', n.kind, 'on', n.shown,
        'from', n.shows_from, 'until', n.shows_until) ORDER BY n.position, n.created_at DESC, n.id) FROM cms_notices n), '[]'::jsonb));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_page(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  SELECT app.cms_page_row(p.id) || jsonb_build_object('blocks', p.blocks) INTO v FROM cms_pages p WHERE p.id = p_id;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- ── the menus, written ──
-- The code's menus, as the Menus page reads them from apps/web/lib/studio.ts:
--   {"top": [key…], "utility": [key…], "side": [{"key": group, "items": [key…]}…]}
-- Each key not yet stored gets a row at the end of its list, shown, with the code's own label. Nothing stored is
-- touched: a key the admin moved, renamed, hid or deleted stays as they left it.
CREATE OR REPLACE FUNCTION app.cms_menu_sync(p_catalogue jsonb) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_added integer := 0; v_n integer; v_menu text; k text; g jsonb; v_group uuid;
BEGIN
  IF p_catalogue IS NULL OR jsonb_typeof(p_catalogue) <> 'object' THEN RAISE EXCEPTION 'Send the menus as the code has them.' USING ERRCODE = '22023'; END IF;
  FOREACH v_menu IN ARRAY ARRAY['top', 'utility'] LOOP
    IF jsonb_typeof(coalesce(p_catalogue -> v_menu, '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p_catalogue -> v_menu, '[]'::jsonb)) > 100 THEN
      RAISE EXCEPTION 'Send the menus as the code has them.' USING ERRCODE = '22023';
    END IF;
    FOR k IN SELECT e.x FROM jsonb_array_elements_text(coalesce(p_catalogue -> v_menu, '[]'::jsonb)) WITH ORDINALITY e(x, n) ORDER BY e.n LOOP
      INSERT INTO cms_menu_items (menu, code_key, position, updated_by)
      VALUES (v_menu, k, coalesce((SELECT max(position) + 1 FROM cms_menu_items WHERE menu = v_menu AND parent_id IS NULL), 0), v_admin)
      ON CONFLICT (menu, (parent_id IS NULL), code_key) WHERE code_key IS NOT NULL DO NOTHING;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_added := v_added + v_n;
    END LOOP;
  END LOOP;
  IF jsonb_typeof(coalesce(p_catalogue -> 'side', '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p_catalogue -> 'side', '[]'::jsonb)) > 40 THEN
    RAISE EXCEPTION 'Send the menus as the code has them.' USING ERRCODE = '22023';
  END IF;
  FOR g IN SELECT e.x FROM jsonb_array_elements(coalesce(p_catalogue -> 'side', '[]'::jsonb)) WITH ORDINALITY e(x, n) ORDER BY e.n LOOP
    IF jsonb_typeof(g) <> 'object' OR jsonb_typeof(g -> 'key') <> 'string' OR jsonb_typeof(coalesce(g -> 'items', '[]'::jsonb)) <> 'array'
       OR jsonb_array_length(coalesce(g -> 'items', '[]'::jsonb)) > 100 THEN
      RAISE EXCEPTION 'Send the menus as the code has them.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO cms_menu_items (menu, code_key, position, updated_by)
    VALUES ('side', g ->> 'key', coalesce((SELECT max(position) + 1 FROM cms_menu_items WHERE menu = 'side' AND parent_id IS NULL), 0), v_admin)
    ON CONFLICT (menu, (parent_id IS NULL), code_key) WHERE code_key IS NOT NULL DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_added := v_added + v_n;
    SELECT id INTO v_group FROM cms_menu_items WHERE menu = 'side' AND parent_id IS NULL AND code_key = g ->> 'key';
    FOR k IN SELECT e.x FROM jsonb_array_elements_text(coalesce(g -> 'items', '[]'::jsonb)) WITH ORDINALITY e(x, n) ORDER BY e.n LOOP
      INSERT INTO cms_menu_items (menu, parent_id, code_key, position, updated_by)
      VALUES ('side', v_group, k, coalesce((SELECT max(position) + 1 FROM cms_menu_items WHERE parent_id = v_group), 0), v_admin)
      ON CONFLICT (menu, (parent_id IS NULL), code_key) WHERE code_key IS NOT NULL DO NOTHING;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_added := v_added + v_n;
    END LOOP;
  END LOOP;
  IF v_added > 0 THEN
    PERFORM app.cms_audit(v_admin, 'menu_item.sync', 'menu_item', 'menus', NULL, NULL, jsonb_build_object('added', v_added));
  END IF;
  RETURN v_added;
END;
$$;--> statement-breakpoint
-- His "+ Add menu item", "+ Add link", "+ Add group", "+ Add item": a name, at the end of its list.
CREATE OR REPLACE FUNCTION app.cms_menu_add(p_menu text, p_parent uuid, p_label text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_label text := btrim(coalesce(p_label, '')); v_id uuid;
BEGIN
  IF p_menu IS NULL OR p_menu NOT IN ('top', 'utility', 'side') THEN RAISE EXCEPTION 'There is no such menu.' USING ERRCODE = '22023'; END IF;
  IF v_label = '' THEN RAISE EXCEPTION 'Add a name' USING ERRCODE = '22023'; END IF;
  IF length(v_label) > 80 THEN RAISE EXCEPTION 'A name is 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_parent IS NOT NULL THEN
    IF p_menu <> 'side' THEN RAISE EXCEPTION 'Only the side menu has groups.' USING ERRCODE = '22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM cms_menu_items WHERE id = p_parent AND menu = 'side' AND parent_id IS NULL AND NOT removed) THEN
      RAISE EXCEPTION 'There is no such group.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  INSERT INTO cms_menu_items (menu, parent_id, label, position, updated_by)
  VALUES (p_menu, p_parent, v_label,
    coalesce((SELECT max(position) + 1 FROM cms_menu_items WHERE menu = p_menu AND parent_id IS NOT DISTINCT FROM p_parent), 0), v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'menu_item.add', 'menu_item', v_id::text, NULL, NULL,
    jsonb_build_object('menu', p_menu, 'group', p_parent, 'label', v_label));
  RETURN v_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_menu_rename(p_id uuid, p_label text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_label text := btrim(coalesce(p_label, '')); v_before text; v_key text;
BEGIN
  SELECT label, code_key INTO v_before, v_key FROM cms_menu_items WHERE id = p_id AND NOT removed;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu item.' USING ERRCODE = 'P0002'; END IF;
  IF v_label = '' THEN RAISE EXCEPTION 'Add a name' USING ERRCODE = '22023'; END IF;
  IF length(v_label) > 80 THEN RAISE EXCEPTION 'A name is 80 characters at most.' USING ERRCODE = '22023'; END IF;
  UPDATE cms_menu_items SET label = v_label, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'menu_item.rename', 'menu_item', p_id::text, NULL,
    jsonb_build_object('key', v_key, 'label', v_before), jsonb_build_object('key', v_key, 'label', v_label));
END;
$$;--> statement-breakpoint
-- His switch: shown to users, or hidden from them.
CREATE OR REPLACE FUNCTION app.cms_menu_show(p_id uuid, p_shown boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before boolean; v_key text;
BEGIN
  IF p_shown IS NULL THEN RAISE EXCEPTION 'Say shown or hidden.' USING ERRCODE = '22023'; END IF;
  SELECT shown, code_key INTO v_before, v_key FROM cms_menu_items WHERE id = p_id AND NOT removed;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu item.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_menu_items SET shown = p_shown, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_shown THEN 'menu_item.show' ELSE 'menu_item.hide' END, 'menu_item', p_id::text, NULL,
    jsonb_build_object('key', v_key, 'shown', v_before), jsonb_build_object('key', v_key, 'shown', p_shown));
END;
$$;--> statement-breakpoint
-- His ↑ and ↓: one place, among the same list (a group's items, the groups, the top menu, the links). At an end, nothing moves.
CREATE OR REPLACE FUNCTION app.cms_menu_move(p_id uuid, p_step integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_menu text; v_parent uuid; v_ids uuid[]; v_at integer; v_to integer; v_tmp uuid;
BEGIN
  IF p_step IS NULL OR p_step NOT IN (-1, 1) THEN RAISE EXCEPTION 'Move one place up or down.' USING ERRCODE = '22023'; END IF;
  SELECT menu, parent_id INTO v_menu, v_parent FROM cms_menu_items WHERE id = p_id AND NOT removed;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu item.' USING ERRCODE = 'P0002'; END IF;
  SELECT array_agg(id ORDER BY position, created_at, id) INTO v_ids FROM cms_menu_items
  WHERE menu = v_menu AND parent_id IS NOT DISTINCT FROM v_parent AND NOT removed;
  v_at := array_position(v_ids, p_id);
  v_to := v_at + p_step;
  IF v_to < 1 OR v_to > array_length(v_ids, 1) THEN RETURN; END IF;
  v_tmp := v_ids[v_at]; v_ids[v_at] := v_ids[v_to]; v_ids[v_to] := v_tmp;
  UPDATE cms_menu_items m SET position = x.n - 1, updated_by = v_admin, updated_at = now()
  FROM unnest(v_ids) WITH ORDINALITY x(id, n) WHERE m.id = x.id;
  PERFORM app.cms_audit(v_admin, 'menu_item.move', 'menu_item', p_id::text, NULL,
    jsonb_build_object('position', v_at - 1), jsonb_build_object('position', v_to - 1));
END;
$$;--> statement-breakpoint
-- His Delete: an added item (and an added group's items) goes; a code item is kept as removed, so it stays gone.
CREATE OR REPLACE FUNCTION app.cms_menu_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_key text; v_label text; v_menu text;
BEGIN
  SELECT code_key, label, menu INTO v_key, v_label, v_menu FROM cms_menu_items WHERE id = p_id AND NOT removed;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu item.' USING ERRCODE = 'P0002'; END IF;
  IF v_key IS NULL THEN
    DELETE FROM cms_menu_items WHERE id = p_id;
  ELSE
    UPDATE cms_menu_items SET removed = true, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  END IF;
  PERFORM app.cms_audit(v_admin, 'menu_item.delete', 'menu_item', p_id::text, NULL,
    jsonb_build_object('menu', v_menu, 'key', v_key, 'label', v_label), NULL);
END;
$$;--> statement-breakpoint

-- ── pages, written ──
-- His "New page": title, address, status, content. The sections are his defaults for that title.
CREATE OR REPLACE FUNCTION app.cms_page_create(p_title text, p_slug text, p_status text, p_content text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := app.cms_page_title(p_title); v_status text := app.cms_page_status_key(p_status);
  v_slug text; v_id uuid;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  v_slug := app.cms_page_slug_free(CASE WHEN app.cms_slug(p_slug) = '' THEN v_title ELSE p_slug END, NULL);
  INSERT INTO cms_pages (title, slug, seo, status, blocks, author_id, updated_by, published_at)
  VALUES (v_title, v_slug, left(v_title || ' | CostumeAI Studio', 160), v_status,
    app.cms_blocks_content(app.cms_default_blocks(v_title), nullif(btrim(coalesce(p_content, '')), '')), v_admin, v_admin,
    CASE WHEN v_status = 'published' THEN now() END)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'page.create', 'page', v_id::text, NULL, NULL,
    jsonb_build_object('title', v_title, 'slug', v_slug, 'status', v_status));
  RETURN v_id;
END;
$$;--> statement-breakpoint
-- His "Settings" on a page: title, address, status, content.
CREATE OR REPLACE FUNCTION app.cms_page_settings(p_id uuid, p_title text, p_slug text, p_status text, p_content text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := app.cms_page_title(p_title); v_status text := app.cms_page_status_key(p_status);
  v_slug text; v_before jsonb;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  SELECT jsonb_build_object('title', title, 'slug', slug, 'status', status) INTO v_before FROM cms_pages WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  v_slug := app.cms_page_slug_free(p_slug, p_id);
  UPDATE cms_pages SET title = v_title, slug = v_slug, status = v_status, blocks = app.cms_blocks_content(blocks, p_content),
    published_at = CASE WHEN v_status = 'published' AND status <> 'published' THEN now() WHEN v_status = 'published' THEN published_at END,
    updated_by = v_admin, updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'page.edit', 'page', p_id::text, NULL, v_before,
    jsonb_build_object('title', v_title, 'slug', v_slug, 'status', v_status));
END;
$$;--> statement-breakpoint
-- His page editor's "Save and publish" and "Save as draft": everything on the page, as it stands.
CREATE OR REPLACE FUNCTION app.cms_page_save(p_id uuid, p_title text, p_slug text, p_seo text, p_blocks jsonb, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := app.cms_page_title(p_title); v_status text := app.cms_page_status_key(p_status);
  v_slug text; v_seo text := nullif(btrim(coalesce(p_seo, '')), ''); v_before jsonb;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  IF v_seo IS NOT NULL AND length(v_seo) > 160 THEN RAISE EXCEPTION 'A search title is 160 characters at most.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_blocks_check(p_blocks);
  SELECT jsonb_build_object('title', title, 'slug', slug, 'status', status, 'sections', jsonb_array_length(blocks)) INTO v_before FROM cms_pages WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  v_slug := app.cms_page_slug_free(p_slug, p_id);
  UPDATE cms_pages SET title = v_title, slug = v_slug, seo = v_seo, blocks = p_blocks, status = v_status,
    published_at = CASE WHEN v_status = 'published' THEN now() END, updated_by = v_admin, updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_status = 'published' THEN 'page.publish' ELSE 'page.draft' END, 'page', p_id::text, NULL, v_before,
    jsonb_build_object('title', v_title, 'slug', v_slug, 'status', v_status, 'sections', jsonb_array_length(p_blocks)));
END;
$$;--> statement-breakpoint
-- His table's Publish and Unpublish.
CREATE OR REPLACE FUNCTION app.cms_page_set_status(p_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_status text := app.cms_page_status_key(p_status); v_before text;
BEGIN
  IF v_status IS NULL THEN RAISE EXCEPTION 'Pick Published or Draft.' USING ERRCODE = '22023'; END IF;
  SELECT status INTO v_before FROM cms_pages WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_pages SET status = v_status, published_at = CASE WHEN v_status = 'published' THEN now() END,
    updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_status = 'published' THEN 'page.publish' ELSE 'page.unpublish' END, 'page', p_id::text, NULL,
    jsonb_build_object('status', v_before), jsonb_build_object('status', v_status));
END;
$$;--> statement-breakpoint
-- His ensurePage(title): the page with that title, else the first whose title contains it, else a new DRAFT with his
-- default sections. From a menu item the admin added, the page is linked to it (and that link is what it opens next).
CREATE OR REPLACE FUNCTION app.cms_page_open(p_title text, p_item uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := btrim(coalesce(p_title, '')); v_id uuid; v_key text; v_page uuid;
  v_slug text; v_try text; v_n integer := 1;
BEGIN
  IF p_item IS NOT NULL THEN
    SELECT code_key, page_id INTO v_key, v_page FROM cms_menu_items WHERE id = p_item AND NOT removed;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu item.' USING ERRCODE = 'P0002'; END IF;
    IF v_page IS NOT NULL THEN RETURN v_page; END IF;
  END IF;
  IF v_title = '' OR length(v_title) > 120 THEN RAISE EXCEPTION 'Name the page to open.' USING ERRCODE = '22023'; END IF;
  SELECT id INTO v_id FROM cms_pages WHERE lower(title) = lower(v_title) ORDER BY created_at, id LIMIT 1;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM cms_pages WHERE title ILIKE app.cms_like(v_title) ORDER BY created_at, id LIMIT 1;
  END IF;
  IF v_id IS NULL THEN
    v_slug := app.cms_slug(v_title);
    IF v_slug = '' THEN v_slug := 'page'; END IF;
    v_try := v_slug;
    WHILE EXISTS (SELECT 1 FROM cms_pages WHERE slug = v_try) LOOP
      v_n := v_n + 1;
      v_try := btrim(left(v_slug, 75), '-') || '-' || v_n;
    END LOOP;
    INSERT INTO cms_pages (title, slug, seo, status, blocks, author_id, updated_by)
    VALUES (v_title, v_try, left(v_title || ' | CostumeAI Studio', 160), 'draft', app.cms_default_blocks(v_title), v_admin, v_admin)
    RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'page.create', 'page', v_id::text, NULL, NULL,
      jsonb_build_object('title', v_title, 'slug', v_try, 'status', 'draft'));
  END IF;
  IF p_item IS NOT NULL AND v_key IS NULL THEN
    UPDATE cms_menu_items SET page_id = v_id, updated_by = v_admin, updated_at = now() WHERE id = p_item;
    PERFORM app.cms_audit(v_admin, 'menu_item.link', 'menu_item', p_item::text, NULL, NULL, jsonb_build_object('page', v_id));
  END IF;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- ── banners, written ──
-- His "Add banner" and "Edit": a headline and the line below it. A new one takes his next colour.
CREATE OR REPLACE FUNCTION app.cms_banner_save(p_id uuid, p_title text, p_text text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := btrim(coalesce(p_title, '')); v_text text := btrim(coalesce(p_text, ''));
  v_before jsonb; v_id uuid; v_count integer;
  v_col text[] := ARRAY['#8b6cf0', '#e0527a', '#1f9a7b', '#d98a1d', '#3b7bdc', '#b24fc4', '#d2603a', '#2c9bb5'];
BEGIN
  IF v_title = '' THEN RAISE EXCEPTION 'Add a headline' USING ERRCODE = '22023'; END IF;
  IF length(v_title) > 120 THEN RAISE EXCEPTION 'A headline is 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF length(v_text) > 300 THEN RAISE EXCEPTION 'The line below is 300 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_id IS NULL THEN
    SELECT count(*) INTO v_count FROM cms_banners;
    INSERT INTO cms_banners (title, text, tint, position, updated_by)
    VALUES (v_title, v_text, v_col[(v_count % 8) + 1], coalesce((SELECT max(position) + 1 FROM cms_banners), 0), v_admin)
    RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'banner.create', 'banner', v_id::text, NULL, NULL, jsonb_build_object('title', v_title, 'text', v_text));
    RETURN v_id;
  END IF;
  SELECT jsonb_build_object('title', title, 'text', text) INTO v_before FROM cms_banners WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such banner.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_banners SET title = v_title, text = v_text, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'banner.edit', 'banner', p_id::text, NULL, v_before, jsonb_build_object('title', v_title, 'text', v_text));
  RETURN p_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_banner_show(p_id uuid, p_shown boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before boolean;
BEGIN
  IF p_shown IS NULL THEN RAISE EXCEPTION 'Say shown or hidden.' USING ERRCODE = '22023'; END IF;
  SELECT shown INTO v_before FROM cms_banners WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such banner.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_banners SET shown = p_shown, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_shown THEN 'banner.show' ELSE 'banner.hide' END, 'banner', p_id::text, NULL,
    jsonb_build_object('shown', v_before), jsonb_build_object('shown', p_shown));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_banner_move(p_id uuid, p_step integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_ids uuid[]; v_at integer; v_to integer; v_tmp uuid;
BEGIN
  IF p_step IS NULL OR p_step NOT IN (-1, 1) THEN RAISE EXCEPTION 'Move one place up or down.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM cms_banners WHERE id = p_id) THEN RAISE EXCEPTION 'There is no such banner.' USING ERRCODE = 'P0002'; END IF;
  SELECT array_agg(id ORDER BY position, created_at, id) INTO v_ids FROM cms_banners;
  v_at := array_position(v_ids, p_id);
  v_to := v_at + p_step;
  IF v_to < 1 OR v_to > array_length(v_ids, 1) THEN RETURN; END IF;
  v_tmp := v_ids[v_at]; v_ids[v_at] := v_ids[v_to]; v_ids[v_to] := v_tmp;
  UPDATE cms_banners b SET position = x.n - 1, updated_by = v_admin, updated_at = now() FROM unnest(v_ids) WITH ORDINALITY x(id, n) WHERE b.id = x.id;
  PERFORM app.cms_audit(v_admin, 'banner.move', 'banner', p_id::text, NULL, jsonb_build_object('position', v_at - 1), jsonb_build_object('position', v_to - 1));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_banner_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  DELETE FROM cms_banners WHERE id = p_id RETURNING jsonb_build_object('title', title, 'text', text, 'shown', shown) INTO v_before;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such banner.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'banner.delete', 'banner', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── announcements, written ──
-- His "New announcement": title, text, kind; at the top of his list, switched on. The console's older route gives
-- dates and a reason too.
CREATE OR REPLACE FUNCTION app.cms_notice_create(p_title text, p_text text, p_kind text, p_from date, p_until date, p_reason text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := btrim(coalesce(p_title, '')); v_text text := btrim(coalesce(p_text, '')); v_id uuid;
BEGIN
  IF v_title = '' THEN RAISE EXCEPTION 'Add a title' USING ERRCODE = '22023'; END IF;
  IF length(v_title) > 200 THEN RAISE EXCEPTION 'A title is 200 characters at most.' USING ERRCODE = '22023'; END IF;
  IF length(v_text) > 300 THEN RAISE EXCEPTION 'The text is 300 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('Info', 'New', 'Promo', 'Beta') THEN RAISE EXCEPTION 'Pick Info, New, Promo or Beta.' USING ERRCODE = '22023'; END IF;
  IF p_from IS NOT NULL AND p_until IS NOT NULL AND p_from > p_until THEN RAISE EXCEPTION 'It cannot end before it starts.' USING ERRCODE = '22023'; END IF;
  INSERT INTO cms_notices (kind, title, text, shows_from, shows_until, position, updated_by)
  VALUES (p_kind, v_title, v_text, p_from, p_until, coalesce((SELECT min(position) - 1 FROM cms_notices), 0), v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'notice.create', 'notice', v_id::text, p_reason, NULL,
    jsonb_build_object('title', v_title, 'text', v_text, 'kind', p_kind, 'from', p_from, 'until', p_until));
  RETURN v_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_notice_show(p_id uuid, p_shown boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before boolean;
BEGIN
  IF p_shown IS NULL THEN RAISE EXCEPTION 'Say shown or hidden.' USING ERRCODE = '22023'; END IF;
  SELECT shown INTO v_before FROM cms_notices WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such announcement.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_notices SET shown = p_shown, updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_shown THEN 'notice.show' ELSE 'notice.hide' END, 'notice', p_id::text, NULL,
    jsonb_build_object('shown', v_before), jsonb_build_object('shown', p_shown));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_notice_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  DELETE FROM cms_notices WHERE id = p_id RETURNING jsonb_build_object('title', title, 'text', text, 'kind', kind, 'shown', shown) INTO v_before;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such announcement.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'notice.delete', 'notice', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint
-- The console's older "clear the announcement": every announcement switched off, with its reason, as one act.
CREATE OR REPLACE FUNCTION app.cms_notices_clear(p_reason text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_n integer;
BEGIN
  UPDATE cms_notices SET shown = false, updated_by = v_admin, updated_at = now() WHERE shown;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM app.cms_audit(v_admin, 'notice.clear', 'notice', 'announcements', p_reason, NULL, jsonb_build_object('switchedOff', v_n));
  RETURN v_n;
END;
$$;--> statement-breakpoint
-- The console's older read: the announcement at the top of the list that is switched on, in its old shape.
CREATE OR REPLACE FUNCTION app.cms_notice_first() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN (SELECT jsonb_build_object('id', n.id, 'text', n.title, 'level', 'info', 'from', n.shows_from, 'until', n.shows_until)
    FROM cms_notices n WHERE n.shown ORDER BY n.position, n.created_at DESC, n.id LIMIT 1);
END;
$$;--> statement-breakpoint

-- ── what the site reads ──
-- No session: every visitor's Studio frame reads the menus. A code row says its key, its label only while it is
-- shown and renamed, and whether it is hidden (hidden, or deleted), so the site knows the code item is placed and
-- does not add it as new. An added item appears only while it is shown and its page is published; an added
-- group while it is shown.
CREATE OR REPLACE FUNCTION app.site_menus() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH r AS (
    SELECT m.id, m.menu, m.parent_id, m.code_key, m.position, m.created_at, (m.removed OR NOT m.shown) AS hidden,
      CASE WHEN m.removed OR NOT m.shown THEN NULL ELSE m.label END AS label,
      CASE WHEN p.status = 'published' THEN '/p/' || p.slug END AS href
    FROM cms_menu_items m LEFT JOIN cms_pages p ON p.id = m.page_id
  ), v AS (
    SELECT * FROM r WHERE code_key IS NOT NULL OR (NOT hidden AND (href IS NOT NULL OR (menu = 'side' AND parent_id IS NULL)))
  )
  SELECT jsonb_build_object(
    'top', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'key', code_key, 'label', label, 'hidden', hidden, 'href', href)
      ORDER BY position, created_at, id) FROM v WHERE menu = 'top'), '[]'::jsonb),
    'utility', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'key', code_key, 'label', label, 'hidden', hidden, 'href', href)
      ORDER BY position, created_at, id) FROM v WHERE menu = 'utility'), '[]'::jsonb),
    'side', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'key', g.code_key, 'label', g.label, 'hidden', g.hidden, 'href', NULL,
        'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'key', i.code_key, 'label', i.label, 'hidden', i.hidden, 'href', i.href)
          ORDER BY i.position, i.created_at, i.id) FROM v i WHERE i.parent_id = g.id), '[]'::jsonb))
      ORDER BY g.position, g.created_at, g.id) FROM v g WHERE g.menu = 'side' AND g.parent_id IS NULL), '[]'::jsonb))
$$;--> statement-breakpoint
-- A published page, by its address, for anyone; each read is one view counted. A draft is nobody's to read here.
CREATE OR REPLACE FUNCTION app.site_page_view(p_slug text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  UPDATE cms_pages SET views = views + 1 WHERE slug = p_slug AND status = 'published'
  RETURNING jsonb_build_object('id', id, 'title', title, 'slug', slug, 'seo', seo, 'blocks', blocks, 'updatedAt', updated_at) INTO v;
  RETURN v;
END;
$$;--> statement-breakpoint
-- The Consult us banners that are switched on, in his order, for anyone (the page is open signed out).
CREATE OR REPLACE FUNCTION app.site_banners() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'text', b.text, 'tint', b.tint) ORDER BY b.position, b.created_at, b.id), '[]'::jsonb)
  FROM cms_banners b WHERE b.shown AND b.page = 'consult'
$$;--> statement-breakpoint
-- The announcements switched on and inside their dates today (India's calendar, given by the caller), top first.
CREATE OR REPLACE FUNCTION app.site_notices(p_today date) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'text', n.text, 'kind', n.kind, 'from', n.shows_from, 'until', n.shows_until)
    ORDER BY n.position, n.created_at DESC, n.id), '[]'::jsonb)
  FROM cms_notices n
  WHERE n.shown AND (n.shows_from IS NULL OR n.shows_from <= p_today) AND (n.shows_until IS NULL OR n.shows_until >= p_today)
$$;--> statement-breakpoint

-- ── the top bar's search: his pages, by title or address (none of his Site items shows a count, so no cms_counts_site) ──
CREATE OR REPLACE FUNCTION app.cms_search_site(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('kind', 'Pages', 'page', 'menus', 'table', 'pg', 'id', p.id, 'title', p.title, 'sub', '/' || p.slug) h
    FROM cms_pages p WHERE p.title ILIKE app.cms_like(p_query) OR p.slug ILIKE app.cms_like(p_query)
    ORDER BY p.updated_at DESC, p.id LIMIT 3
  ) x
$$;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.cms_search_site(text), app.cms_page_row(uuid), app.cms_page_slug_free(text, uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_site()', 'app.cms_page(uuid)', 'app.cms_menu_sync(jsonb)', 'app.cms_menu_add(text, uuid, text)',
    'app.cms_menu_rename(uuid, text)', 'app.cms_menu_show(uuid, boolean)', 'app.cms_menu_move(uuid, integer)', 'app.cms_menu_delete(uuid)',
    'app.cms_page_create(text, text, text, text)', 'app.cms_page_settings(uuid, text, text, text, text)',
    'app.cms_page_save(uuid, text, text, text, jsonb, text)', 'app.cms_page_set_status(uuid, text)', 'app.cms_page_open(text, uuid)',
    'app.cms_banner_save(uuid, text, text)', 'app.cms_banner_show(uuid, boolean)', 'app.cms_banner_move(uuid, integer)', 'app.cms_banner_delete(uuid)',
    'app.cms_notice_create(text, text, text, date, date, text)', 'app.cms_notice_show(uuid, boolean)', 'app.cms_notice_delete(uuid)',
    'app.cms_notices_clear(text)', 'app.cms_notice_first()',
    'app.site_menus()', 'app.site_page_view(text)', 'app.site_banners()', 'app.site_notices(date)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
