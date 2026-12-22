-- ════════════════════════════════════════════════════════════════════════════
-- 0242 · ONE ASSISTANT, MANY WEBSITES (sir's RAG blueprint 1a, §11 "Implementation: websites and publishing"; his
-- call of 22 December 2026: "it should not be restricted to one website … only the link and the content change").
--
-- 0232 made one bot: one settings row, one set of menus, lanes and page openings, and a library in projects. This
-- makes every one of those a website's, so a second website (a shop, a blog) runs on the same engine with its own
-- address, menus, lines and library:
--
--   assistant_websites          a website: its name, its address (an origin), the origins allowed to show it or call
--                               it from a browser, a public site id for the embed line, a secret key for its own
--                               server (kept only as a sha256; the key itself is shown once, by the API, and never
--                               stored), whether it is paused, and its questions per day
--   assistant_website_versions  "Publish": that website's settings, lines, menus, lanes and page openings frozen as
--                               version N, one JSON per version, never changed after. The library is not in it: it
--                               stays live, as sir's blueprint has it ("publish" is the chatbot's setup)
--
-- and gives assistant_settings, _menus, _lanes, _pages and _projects a `website_id`. Every row that exists is the
-- first website's, "Costume AI", the app itself (`home`): its address is NULL, meaning this app's own address, which
-- the API knows (PUBLIC_WEB_URL) and a migration does not. The in-app chat corner reads the home website's LIVE rows
-- exactly as before; the public API (/v1/sites/…) reads a website's latest PUBLISHED version and refuses one with
-- none.
--
-- What keeps the websites apart, in the database rather than in care:
--   - a page's menu is a menu of its own website: a composite foreign key, (website_id, menu_id);
--   - a lane's menus, and a library item's places, are menus of its own website (the item's through its project):
--     one trigger, raising check_violation as `assistant_menus_on_one_website`;
--   - the snapshot functions read one website's rows only; a project of another website is "no such project".
--
-- Identity stays the uuid. The public site id is a second, opaque name for the embed line (not derived from the
-- name, so it says nothing a stranger could guess), and the website's uuid never leaves the admin's screens.
--
-- What comes later attaches the same way. Sir's v2 file (22 December) adds more groups a website will have: the
-- letterhead and PDF report, the human voice assistant, the RAG switches, customer rules, menu links, site updates,
-- share and demo, project outputs. Each is a table keyed on `website_id` (as `assistant_settings` is here), and the
-- part of it a visitor sees becomes one more key of a version's `config`: the CHECK on `config` names only what the
-- public API reads today, so a new key needs no change to it.
--
-- Functions only, as every assistant table: the API calls app.assistant_snapshot (the app's own corner),
-- app.assistant_site and app.assistant_site_count (the public API) with no session; every admin read and write is an
-- app.cms_* function that starts with app.require_cms('Content') and leaves one admin_audit row. A website's own rows
-- are audited as 'assistant_website'.
-- ════════════════════════════════════════════════════════════════════════════

-- ── the audit log names a website ──
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN (
  'org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure',
  'care_message','call_request','consult_request',
  -- 0164 onwards: what sir's panel changes.
  'admin','role','kyc','house','portfolio','gig','application','workshop','tailor_request','project','note_limit',
  'design','merch','component','size_chart','measurement','shop_product','brand','listing','order','lead','proposal',
  'menu_item','page','banner','notice','template','message','storage','integration','backup','plan',
  -- 0205 onwards: sir's 14 December pages.
  'script','team_member','invoice','catalog_item','catalog_category',
  -- 0212: his Influencers group.
  'influencer','influencer_script','coupon','commission_payout',
  -- 0229: Consult us ▸ Design reviews.
  'law_review',
  -- 0232: the assistant.
  'assistant',
  -- 0242: a website the assistant serves.
  'assistant_website'));--> statement-breakpoint

-- ── what an address is ──
-- An origin and nothing after it: https://, a lowercase host of letters, digits, dots and hyphens, an optional port.
-- Plain http only on this machine (localhost, 127.0.0.1), for development and the test suite. No path, query or
-- fragment: a website's menus and page openings are paths on it. STRICT: NULL in, NULL out; every caller decides the
-- NULL case first.
CREATE OR REPLACE FUNCTION app.assistant_is_origin(p text) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT length(p) <= 300 AND (
    p ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$'
    OR p ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?$')
$$;--> statement-breakpoint
-- A list of them: one dimension, no NULL element, each an origin. Never NULL for a non-NULL list (STRICT otherwise).
CREATE OR REPLACE FUNCTION app.assistant_are_origins(p text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN coalesce(array_ndims(p), 1) <> 1 THEN false
    ELSE array_position(p, NULL) IS NULL AND NOT EXISTS (SELECT 1 FROM unnest(p) x WHERE NOT app.assistant_is_origin(x)) END
$$;--> statement-breakpoint

-- ── the websites ──
CREATE TABLE "assistant_websites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	-- The embed line's `data-site`: 'site_' and 32 hex digits of a random uuid, so it names nothing.
	"public_id" text NOT NULL,
	"name" text NOT NULL,
	-- An origin. NULL only for the home website: this app's own address, which the API knows and this does not.
	"address" text,
	-- Who may frame /embed/<site> and call the public API from a browser. Empty only for the home website (the app's own).
	"origins" text[] NOT NULL,
	-- The app itself, "Costume AI": its chat corner reads this website's live rows. Exactly one (the index below).
	"home" boolean NOT NULL,
	-- 'paused': the public API refuses it at once, without a new version. The app's own corner does not read it.
	"status" text NOT NULL,
	-- The secret key's sha256, its last four characters for the admin to recognise it, and when it was made. All three
	-- or none: a website made by this migration has no key until an admin makes one.
	"key_hash" text,
	"key_hint" text,
	"key_made_at" timestamp with time zone,
	-- Questions the public API answers for this website in one day (UTC); `usage_*` counts them.
	"daily_limit" integer NOT NULL,
	"usage_day" date,
	"usage_count" integer NOT NULL,
	"position" integer NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_websites_public_id_shape" CHECK ("public_id" ~ '^site_[0-9a-f]{32}$'),
	CONSTRAINT "assistant_websites_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 80),
	-- The NULL case first, as its own arm: only the home website has no address. Past it, an origin.
	CONSTRAINT "assistant_websites_address_shape" CHECK (CASE WHEN "address" IS NULL THEN "home" ELSE app.assistant_is_origin("address") END),
	-- `origins` and `home` are NOT NULL, so every arm is total; an empty list is the home website's alone.
	CONSTRAINT "assistant_websites_origins_list" CHECK (CASE WHEN coalesce(array_ndims("origins"), 1) <> 1 THEN false
		WHEN cardinality("origins") = 0 THEN "home"
		ELSE cardinality("origins") <= 20 AND app.assistant_are_origins("origins") END),
	CONSTRAINT "assistant_websites_status_valid" CHECK ("status" IN ('active', 'paused')),
	-- The NULL case first: any one missing means all three are. Past it, a sha256 and four characters of the key.
	CONSTRAINT "assistant_websites_key_whole" CHECK (CASE WHEN "key_hash" IS NULL OR "key_hint" IS NULL OR "key_made_at" IS NULL
			THEN "key_hash" IS NULL AND "key_hint" IS NULL AND "key_made_at" IS NULL
		ELSE "key_hash" ~ '^[0-9a-f]{64}$' AND "key_hint" ~ '^[A-Za-z0-9_-]{4}$' END),
	CONSTRAINT "assistant_websites_daily_limit_range" CHECK ("daily_limit" BETWEEN 1 AND 1000000),
	-- No day counted yet, no count; a day counted, a count from 0. The NULL case first.
	CONSTRAINT "assistant_websites_usage_counted" CHECK (CASE WHEN "usage_day" IS NULL THEN "usage_count" = 0 ELSE "usage_count" >= 0 END),
	CONSTRAINT "assistant_websites_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
ALTER TABLE "assistant_websites" ADD CONSTRAINT "assistant_websites_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_websites" ADD CONSTRAINT "assistant_websites_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_websites_public_id_once" ON "assistant_websites" ("public_id");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_websites_name_once" ON "assistant_websites" (lower(btrim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_websites_one_home" ON "assistant_websites" ("home") WHERE "home";--> statement-breakpoint

-- The app itself. Its address is this app's (NULL), its origins none but the app's own, and it has no key yet.
INSERT INTO "assistant_websites" ("public_id", "name", "address", "origins", "home", "status", "daily_limit", "usage_count", "position")
VALUES ('site_' || replace(gen_random_uuid()::text, '-', ''), 'Costume AI', NULL, '{}', true, 'active', 1000, 0, 0);--> statement-breakpoint

-- ── every website's own rows ──
-- Each table gains its website, every existing row the home website's; then NOT NULL, with no default: every writer
-- says which website it writes for.
ALTER TABLE "assistant_projects" ADD COLUMN "website_id" uuid;--> statement-breakpoint
UPDATE "assistant_projects" SET "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint
ALTER TABLE "assistant_projects" ALTER COLUMN "website_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_projects" ADD CONSTRAINT "assistant_projects_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
-- Sir's "That project exists", now on one website.
DROP INDEX "assistant_projects_name_once";--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_projects_name_once" ON "assistant_projects" ("website_id", lower(btrim("name")));--> statement-breakpoint

ALTER TABLE "assistant_menus" ADD COLUMN "website_id" uuid;--> statement-breakpoint
UPDATE "assistant_menus" SET "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint
ALTER TABLE "assistant_menus" ALTER COLUMN "website_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_menus" ADD CONSTRAINT "assistant_menus_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
-- What a page's composite foreign key points at.
CREATE UNIQUE INDEX "assistant_menus_on_website" ON "assistant_menus" ("website_id", "id");--> statement-breakpoint

ALTER TABLE "assistant_lanes" ADD COLUMN "website_id" uuid;--> statement-breakpoint
UPDATE "assistant_lanes" SET "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint
ALTER TABLE "assistant_lanes" ALTER COLUMN "website_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_lanes" ADD CONSTRAINT "assistant_lanes_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint

ALTER TABLE "assistant_pages" ADD COLUMN "website_id" uuid;--> statement-breakpoint
UPDATE "assistant_pages" SET "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint
ALTER TABLE "assistant_pages" ALTER COLUMN "website_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_pages" ADD CONSTRAINT "assistant_pages_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
-- One opening per pathname OF A WEBSITE: two websites may both open on "/".
DROP INDEX "assistant_pages_match_once";--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_pages_match_once" ON "assistant_pages" ("website_id", "match");--> statement-breakpoint
-- A page's menu is a menu of its own website. Deleting the menu still empties only the page's menu, as in 0232.
ALTER TABLE "assistant_pages" DROP CONSTRAINT "assistant_pages_menu_id_fk";--> statement-breakpoint
ALTER TABLE "assistant_pages" ADD CONSTRAINT "assistant_pages_menu_on_website_fk" FOREIGN KEY ("website_id", "menu_id")
  REFERENCES "assistant_menus"("website_id", "id") ON DELETE set null ("menu_id");--> statement-breakpoint

-- The settings row becomes one per website: the website is its key. 0232's `key` column held one constant and its
-- one-row CHECK; both go. Its policy named `key`, so it is put back on `contact_href`, a path ('/…', its CHECK), which
-- can never be an organisation's id.
DROP POLICY "assistant_settings_functions_only" ON "assistant_settings";--> statement-breakpoint
ALTER TABLE "assistant_settings" ADD COLUMN "website_id" uuid;--> statement-breakpoint
UPDATE "assistant_settings" SET "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint
ALTER TABLE "assistant_settings" ALTER COLUMN "website_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "assistant_settings" DROP COLUMN "key";--> statement-breakpoint
ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_pkey" PRIMARY KEY ("website_id");--> statement-breakpoint
ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
CREATE POLICY "assistant_settings_functions_only" ON "assistant_settings" FOR SELECT USING ("contact_href" = app.current_org()::text);--> statement-breakpoint

-- ── a lane's menus and an item's places are menus of its own website ──
-- A list the table's own CHECK refuses (two dimensions, a NULL) is left to that CHECK, so each refusal keeps its
-- name. Past that, every id must be a menu of the lane's website, or of the website of the item's project. Raised
-- as a CHECK is, by name; the API answers it 400 with these words.
CREATE OR REPLACE FUNCTION app.assistant_menus_on_one_website() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid; v_ids uuid[] := NEW.menu_ids;
BEGIN
  IF v_ids IS NULL OR coalesce(array_ndims(v_ids), 1) <> 1 OR array_position(v_ids, NULL) IS NOT NULL OR cardinality(v_ids) = 0 THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'assistant_lanes' THEN
    v_website := NEW.website_id;
  ELSE
    SELECT p.website_id INTO v_website FROM assistant_projects p WHERE p.id = NEW.project_id;
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_ids) x WHERE NOT EXISTS (SELECT 1 FROM assistant_menus m WHERE m.id = x AND m.website_id IS NOT DISTINCT FROM v_website)) THEN
    RAISE EXCEPTION 'A menu ticked here is not a menu of this website. Reload the page and tick again.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'assistant_menus_on_one_website';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "assistant_lanes_menus_on_one_website" BEFORE INSERT OR UPDATE OF "menu_ids", "website_id" ON "assistant_lanes"
  FOR EACH ROW EXECUTE FUNCTION app.assistant_menus_on_one_website();--> statement-breakpoint
CREATE TRIGGER "assistant_items_menus_on_one_website" BEFORE INSERT OR UPDATE OF "menu_ids", "project_id" ON "assistant_items"
  FOR EACH ROW EXECUTE FUNCTION app.assistant_menus_on_one_website();--> statement-breakpoint

-- ── a website's published versions ──
CREATE TABLE "assistant_website_versions" (
	"website_id" uuid NOT NULL,
	"version" integer NOT NULL,
	-- app.assistant_live as it stood: settings, messages, menus, lanes and page openings.
	"config" jsonb NOT NULL,
	-- sha256 of the config's text, for the admin and for a caller to tell two versions apart at a glance.
	"digest" text NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_website_versions_pkey" PRIMARY KEY ("website_id", "version"),
	CONSTRAINT "assistant_website_versions_version_positive" CHECK ("version" >= 1),
	CONSTRAINT "assistant_website_versions_digest_shape" CHECK ("digest" ~ '^[0-9a-f]{64}$'),
	-- Every part the public API reads, each of its kind, and a lane to answer in (0232 keeps one). A missing key reads
	-- NULL, so each is coalesced: FALSE, never UNKNOWN; the CASE reads the lanes' length only once they are a list.
	CONSTRAINT "assistant_website_versions_config_whole" CHECK (CASE WHEN jsonb_typeof("config") <> 'object'
			OR coalesce(jsonb_typeof("config" -> 'settings'), '') <> 'object' OR coalesce(jsonb_typeof("config" -> 'messages'), '') <> 'object'
			OR coalesce(jsonb_typeof("config" -> 'menus'), '') <> 'array' OR coalesce(jsonb_typeof("config" -> 'lanes'), '') <> 'array'
			OR coalesce(jsonb_typeof("config" -> 'pages'), '') <> 'array' THEN false
		ELSE jsonb_array_length("config" -> 'lanes') >= 1 END)
);--> statement-breakpoint
ALTER TABLE "assistant_website_versions" ADD CONSTRAINT "assistant_website_versions_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_website_versions" ADD CONSTRAINT "assistant_website_versions_published_by_fk" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

-- Functions only: `public_id` is 'site_…' and `digest` 64 hex digits, never an organisation's id.
ALTER TABLE "assistant_websites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_websites" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_websites_functions_only" ON "assistant_websites" FOR SELECT USING ("public_id" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_website_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_website_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_website_versions_functions_only" ON "assistant_website_versions" FOR SELECT USING ("digest" = app.current_org()::text);--> statement-breakpoint

-- ── the functions 0232 wrote for one website, dropped: each comes back below with its website ──
DROP FUNCTION app.assistant_snapshot(uuid, boolean);--> statement-breakpoint
DROP FUNCTION app.cms_assistant();--> statement-breakpoint
DROP FUNCTION app.cms_assistant_settings_save(text, integer, text, integer, text, boolean, jsonb);--> statement-breakpoint
DROP FUNCTION app.assistant_places(text[]);--> statement-breakpoint
DROP FUNCTION app.assistant_menu_ids(text[]);--> statement-breakpoint
DROP FUNCTION app.cms_assistant_menu_save(uuid, text, text, text);--> statement-breakpoint
DROP FUNCTION app.cms_assistant_lane_save(uuid, text, boolean, text[]);--> statement-breakpoint
DROP FUNCTION app.cms_assistant_page_save(uuid, text, text, uuid, text, text[]);--> statement-breakpoint
DROP FUNCTION app.cms_assistant_project_add(text);--> statement-breakpoint

-- ── which website ──
-- The home website: 0242 makes it and nothing removes it (cms_assistant_website_delete refuses it).
CREATE OR REPLACE FUNCTION app.assistant_home() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid;
BEGIN
  SELECT w.id INTO v FROM assistant_websites w WHERE w.home;
  IF v IS NULL THEN RAISE EXCEPTION 'impossible: the assistant has no home website (0242 makes it and nothing removes it)'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
-- The website asked for, or the home website when none is named (every call that predates websites names none).
CREATE OR REPLACE FUNCTION app.assistant_website_of(p_website uuid) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid;
BEGIN
  IF p_website IS NULL THEN RETURN app.assistant_home(); END IF;
  SELECT w.id INTO v FROM assistant_websites w WHERE w.id = p_website;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- What the admin reads of a website. Never the key's hash: its last four characters, and when it was made.
CREATE OR REPLACE FUNCTION app.assistant_website_json(w assistant_websites) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', w.id, 'publicId', w.public_id, 'name', w.name, 'address', w.address, 'origins', to_jsonb(w.origins),
    'home', w.home, 'status', w.status, 'keyHint', w.key_hint, 'keyMadeAt', w.key_made_at, 'dailyLimit', w.daily_limit,
    -- A count kept for another day is not today's.
    'usedToday', CASE WHEN w.usage_day = (now() AT TIME ZONE 'UTC')::date THEN w.usage_count ELSE 0 END,
    'position', w.position,
    'version', (SELECT max(v.version) FROM assistant_website_versions v WHERE v.website_id = w.id))
$$;--> statement-breakpoint

-- A website's chatbot as its rows stand: what "Publish" freezes, and what the app's own corner reads live.
CREATE OR REPLACE FUNCTION app.assistant_live(p_website uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'settings', app.assistant_settings_json(s),
    'messages', s.messages,
    'menus', coalesce((SELECT jsonb_agg(app.assistant_menu_json(m) ORDER BY m.position, m.id) FROM assistant_menus m WHERE m.website_id = s.website_id), '[]'::jsonb),
    'lanes', coalesce((SELECT jsonb_agg(app.assistant_lane_json(l) ORDER BY l.position, l.id) FROM assistant_lanes l WHERE l.website_id = s.website_id), '[]'::jsonb),
    'pages', coalesce((SELECT jsonb_agg(app.assistant_page_json(p) ORDER BY p.position, p.id) FROM assistant_pages p WHERE p.website_id = s.website_id), '[]'::jsonb))
  FROM assistant_settings s WHERE s.website_id = p_website
$$;--> statement-breakpoint

-- ── the app's own chat corner, and the admin's Try it: one website's LIVE rows, in one snapshot ──
-- 0232's, with its website: NULL is the home website (the corner names none). The project asked for must be that
-- website's; another website's project is NULL here, as an id that is no project was, with no items. `stocked` as 0232.
CREATE OR REPLACE FUNCTION app.assistant_snapshot(p_website uuid, p_project uuid, p_items boolean) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); v_project uuid;
BEGIN
  IF p_project IS NULL THEN
    SELECT p.id INTO v_project FROM assistant_projects p WHERE p.website_id = v_website ORDER BY p.position, p.id LIMIT 1;
  ELSE
    SELECT p.id INTO v_project FROM assistant_projects p WHERE p.id = p_project AND p.website_id = v_website;
  END IF;
  RETURN app.assistant_live(v_website) || jsonb_build_object(
    'websiteId', v_website,
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'position', p.position) ORDER BY p.position, p.id)
      FROM assistant_projects p WHERE p.website_id = v_website), '[]'::jsonb),
    'projectId', v_project,
    'stocked', v_project IS NOT NULL AND EXISTS (SELECT 1 FROM assistant_items i
      WHERE i.project_id = v_project AND i.status = 'indexed' AND cardinality(i.passages) > 0),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'projectId', i.project_id, 'title', i.title,
        'places', CASE WHEN i.everywhere THEN '["all"]'::jsonb ELSE to_jsonb(i.menu_ids) END, 'passages', to_jsonb(i.passages),
        'pages', to_jsonb(i.passage_pages))
        ORDER BY i.created_at DESC, i.id)
      FROM assistant_items i WHERE p_items AND i.project_id = v_project AND i.status = 'indexed'), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── the public API (/v1/sites/<public id>/…), for anyone: a website's LATEST PUBLISHED version and its live library ──
-- NULL for a public id that is no website. `keyOk` is NULL when no key was sent, else whether its sha256 is this
-- website's (the hash is compared here and never leaves the database). `version` and `config` are NULL while nothing
-- is published; the library is then not read. The project the website answers from is its first; `stocked` as 0232.
CREATE OR REPLACE FUNCTION app.assistant_site(p_public_id text, p_key_hash text, p_items boolean) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE w assistant_websites; v_version integer; v_config jsonb; v_project uuid;
BEGIN
  SELECT * INTO w FROM assistant_websites x WHERE x.public_id = p_public_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT x.version, x.config INTO v_version, v_config FROM assistant_website_versions x WHERE x.website_id = w.id ORDER BY x.version DESC LIMIT 1;
  SELECT p.id INTO v_project FROM assistant_projects p WHERE p.website_id = w.id ORDER BY p.position, p.id LIMIT 1;
  RETURN jsonb_build_object(
    'website', jsonb_build_object('id', w.id, 'publicId', w.public_id, 'name', w.name, 'address', w.address, 'origins', to_jsonb(w.origins),
      'home', w.home, 'status', w.status),
    'keyOk', CASE WHEN p_key_hash IS NULL THEN NULL ELSE w.key_hash IS NOT NULL AND w.key_hash = p_key_hash END,
    'version', v_version,
    'config', v_config,
    'projectId', v_project,
    'stocked', v_project IS NOT NULL AND EXISTS (SELECT 1 FROM assistant_items i
      WHERE i.project_id = v_project AND i.status = 'indexed' AND cardinality(i.passages) > 0),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'projectId', i.project_id, 'title', i.title,
        'places', CASE WHEN i.everywhere THEN '["all"]'::jsonb ELSE to_jsonb(i.menu_ids) END, 'passages', to_jsonb(i.passages),
        'pages', to_jsonb(i.passage_pages))
        ORDER BY i.created_at DESC, i.id)
      FROM assistant_items i WHERE p_items AND v_version IS NOT NULL AND i.project_id = v_project AND i.status = 'indexed'), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- One more question today (UTC) for a website, unless its daily limit is reached: one UPDATE, so two at once cannot
-- both take the last one. A new day starts the count again.
CREATE OR REPLACE FUNCTION app.assistant_site_count(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_today date := (now() AT TIME ZONE 'UTC')::date; v_used integer; v_limit integer;
BEGIN
  UPDATE assistant_websites SET usage_count = CASE WHEN usage_day = v_today THEN usage_count + 1 ELSE 1 END, usage_day = v_today
  WHERE id = p_website AND (usage_day IS DISTINCT FROM v_today OR usage_count < daily_limit)
  RETURNING usage_count, daily_limit INTO v_used, v_limit;
  IF FOUND THEN RETURN jsonb_build_object('ok', true, 'used', v_used, 'limit', v_limit); END IF;
  SELECT w.usage_count, w.daily_limit INTO v_used, v_limit FROM assistant_websites w WHERE w.id = p_website;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('ok', false, 'used', v_used, 'limit', v_limit);
END;
$$;--> statement-breakpoint

-- ── his admin tabs, for one website ──
-- 0232's state, for the website asked for (NULL: the home website), with that website and every website's line for
-- the picker. `changed`: its live rows differ from its latest version, or nothing is published yet. `corner` is the
-- website's own reading from the same snapshot its chat answers from.
CREATE OR REPLACE FUNCTION app.cms_assistant(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid; v_corner jsonb; v_live jsonb; v_latest jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  v_website := app.assistant_website_of(p_website);
  v_corner := app.assistant_snapshot(v_website, NULL, false);
  v_live := app.assistant_live(v_website);
  SELECT x.config INTO v_latest FROM assistant_website_versions x WHERE x.website_id = v_website ORDER BY x.version DESC LIMIT 1;
  RETURN (SELECT jsonb_build_object(
    'website', app.assistant_website_json(w) || jsonb_build_object(
      'versions', coalesce((SELECT jsonb_agg(jsonb_build_object('version', v.version, 'publishedAt', v.published_at, 'digest', v.digest,
          'publishedBy', u.display_name) ORDER BY v.version DESC)
        FROM assistant_website_versions v LEFT JOIN users u ON u.id = v.published_by WHERE v.website_id = w.id), '[]'::jsonb),
      'changed', v_latest IS NULL OR v_latest IS DISTINCT FROM v_live),
    'websites', coalesce((SELECT jsonb_agg(app.assistant_website_json(x) ORDER BY x.position, x.id) FROM assistant_websites x), '[]'::jsonb),
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
        'items', (SELECT count(*) FROM assistant_items i WHERE i.project_id = p.id)) ORDER BY p.position, p.id)
      FROM assistant_projects p WHERE p.website_id = v_website), '[]'::jsonb),
    'menus', v_live -> 'menus',
    'lanes', v_live -> 'lanes',
    'pages', v_live -> 'pages',
    'items', coalesce((SELECT jsonb_agg(app.assistant_item_json(i) ORDER BY i.created_at DESC, i.id)
      FROM assistant_items i JOIN assistant_projects p ON p.id = i.project_id WHERE p.website_id = v_website), '[]'::jsonb),
    'messages', v_live -> 'messages',
    'settings', v_live -> 'settings',
    'corner', jsonb_build_object('projectId', v_corner -> 'projectId', 'stocked', v_corner -> 'stocked'))
    FROM assistant_websites w WHERE w.id = v_website);
END;
$$;--> statement-breakpoint

-- Tab 06 Basics and tab 05's lines, for one website: 0232's checks, and for a website that is not this app, the
-- contact page is a page of THAT website (its address is put in front of it when the public API answers).
CREATE OR REPLACE FUNCTION app.cms_assistant_settings_save(p_website uuid, p_bot text, p_idle integer, p_contact text, p_max_mb integer,
  p_topic text, p_on_site boolean, p_messages jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_home boolean;
  v_bot text := btrim(coalesce(p_bot, '')); v_contact text := btrim(coalesce(p_contact, ''));
  v_topic text := btrim(regexp_replace(coalesce(p_topic, ''), '[[:space:]]+', ' ', 'g')); v_before jsonb; v_changed text[]; k text; v jsonb;
  v_keys text[] := ARRAY['greet', 'notfound', 'refuse', 'visit', 'nudge', 'confused', 'team', 'demo', 'fileOk', 'fileType', 'fileSize'];
  v_names text[] := ARRAY['Reply to "hi"', 'Nothing found', 'Off topic', 'Label above the menu links', 'After silence',
    'When the customer is confused, or two searches find nothing', 'Button: team', 'Button: demo', 'File accepted', 'Wrong file type', 'File too big'];
BEGIN
  SELECT w.home INTO v_home FROM assistant_websites w WHERE w.id = v_website;
  IF v_bot = '' OR length(v_bot) > 60 THEN RAISE EXCEPTION 'Give the bot a name, 60 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_idle IS NULL OR p_idle NOT BETWEEN 3 AND 600 THEN
    RAISE EXCEPTION 'Seconds of silence is a whole number from 3 to 600.' USING ERRCODE = '22023';
  END IF;
  IF v_contact !~ '^/([^/]|$)' OR v_contact ~ '[[:space:]]' OR length(v_contact) > 300 THEN
    IF v_home THEN RAISE EXCEPTION 'The contact page is an address in this app that starts with /, such as /consult.' USING ERRCODE = '22023'; END IF;
    RAISE EXCEPTION 'The contact page is a page of the website that starts with /, such as /contact.' USING ERRCODE = '22023';
  END IF;
  IF p_max_mb IS NULL OR p_max_mb NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'The largest customer file is a whole number of MB from 1 to 5.' USING ERRCODE = '22023';
  END IF;
  IF length(v_topic) > 2000 THEN RAISE EXCEPTION 'Topic words are 2,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_on_site IS NULL THEN RAISE EXCEPTION 'Say whether the assistant is on the site.' USING ERRCODE = '22023'; END IF;
  IF p_messages IS NULL OR jsonb_typeof(p_messages) <> 'object' THEN RAISE EXCEPTION 'Send every message.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p_messages) LOOP
    IF NOT (k = ANY (v_keys)) THEN RAISE EXCEPTION 'There is no message called %.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  FOR i IN 1 .. cardinality(v_keys) LOOP
    v := p_messages -> v_keys[i];
    IF v IS NULL OR jsonb_typeof(v) <> 'string' OR btrim(v #>> '{}') = '' THEN
      RAISE EXCEPTION 'The message "%" needs words.', v_names[i] USING ERRCODE = '22023';
    END IF;
    IF length(v #>> '{}') > 500 THEN RAISE EXCEPTION 'The message "%" is 500 characters at most.', v_names[i] USING ERRCODE = '22023'; END IF;
  END LOOP;
  SELECT app.assistant_settings_json(s), ARRAY(SELECT x FROM unnest(v_keys) x WHERE s.messages -> x IS DISTINCT FROM p_messages -> x)
    INTO v_before, v_changed FROM assistant_settings s WHERE s.website_id = v_website FOR UPDATE;
  UPDATE assistant_settings SET bot = v_bot, idle_seconds = p_idle, contact_href = v_contact, max_file_mb = p_max_mb, topic_words = v_topic,
    on_site = p_on_site, messages = (SELECT jsonb_object_agg(x, btrim(p_messages ->> x)) FROM unnest(v_keys) x),
    updated_by = v_admin, updated_at = now()
  WHERE website_id = v_website;
  PERFORM app.cms_audit(v_admin, 'assistant.settings_save', 'assistant', 'settings', NULL, v_before || jsonb_build_object('websiteId', v_website),
    (SELECT app.assistant_settings_json(s) || jsonb_build_object('messagesChanged', to_jsonb(v_changed), 'websiteId', v_website)
      FROM assistant_settings s WHERE s.website_id = v_website));
END;
$$;--> statement-breakpoint

-- Menu ids as the API sends them: each a menu OF THIS WEBSITE now, each once, in the order given; locked FOR SHARE (0232).
CREATE OR REPLACE FUNCTION app.assistant_menu_ids(p_website uuid, p_ids text[]) RETURNS uuid[]
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ids uuid[]; v_found integer;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN RETURN '{}'::uuid[]; END IF;
  IF coalesce(array_ndims(p_ids), 1) <> 1 OR EXISTS (SELECT 1 FROM unnest(p_ids) x WHERE x IS NULL
      OR x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'A place is a menu, or All places.' USING ERRCODE = '22023';
  END IF;
  v_ids := ARRAY(SELECT x::uuid FROM unnest(p_ids) WITH ORDINALITY u(x, n) GROUP BY x::uuid ORDER BY min(n));
  SELECT count(*) INTO v_found FROM (SELECT m.id FROM assistant_menus m WHERE m.id = ANY (v_ids) AND m.website_id = p_website FOR SHARE) s;
  IF v_found <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'A menu you ticked is no longer there. Reload the page and tick again.' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_ids;
END;
$$;--> statement-breakpoint

-- Where an item belongs: exactly ['all'] (everywhere), or at least one menu of its website.
CREATE OR REPLACE FUNCTION app.assistant_places(p_website uuid, p_places text[], OUT everywhere boolean, OUT menu_ids uuid[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_places IS NULL OR cardinality(p_places) = 0 THEN RAISE EXCEPTION 'Tick at least one place first.' USING ERRCODE = '22023'; END IF;
  IF coalesce('all' = ANY (p_places), false) THEN
    IF cardinality(p_places) <> 1 THEN
      RAISE EXCEPTION 'All places goes on its own: untick the menus, or untick All places.' USING ERRCODE = '22023';
    END IF;
    everywhere := true;
    menu_ids := '{}'::uuid[];
    RETURN;
  END IF;
  everywhere := false;
  menu_ids := app.assistant_menu_ids(p_website, p_places);
END;
$$;--> statement-breakpoint

-- A menu's checks, said once for the add, the change and the import. The link is a path: on this app for the home
-- website, on the website's own address for any other.
CREATE OR REPLACE FUNCTION app.assistant_menu_checked(p_website uuid, p_path text, p_keywords text, p_href text,
  OUT path text, OUT keywords text, OUT href text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_home boolean;
BEGIN
  SELECT w.home INTO v_home FROM assistant_websites w WHERE w.id = p_website;
  path := btrim(coalesce(p_path, ''));
  keywords := btrim(regexp_replace(coalesce(p_keywords, ''), '[[:space:]]+', ' ', 'g'));
  href := btrim(coalesce(p_href, ''));
  IF path = '' OR length(path) > 160 THEN
    RAISE EXCEPTION 'Type the menu path, such as Design Studio › Components (160 characters at most).' USING ERRCODE = '22023';
  END IF;
  IF length(keywords) > 1000 THEN RAISE EXCEPTION 'Keywords are 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF href !~ '^/([^/]|$)' OR href ~ '[[:space:]]' OR length(href) > 300 THEN
    IF v_home THEN RAISE EXCEPTION 'The link is an address in this app that starts with /, such as /scene.' USING ERRCODE = '22023'; END IF;
    RAISE EXCEPTION 'The link is a page of the website that starts with /, such as /shop/shoes.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint

-- Tab 03: add a menu to a website (p_id NULL), or change one (its own website; p_website is not read then).
CREATE OR REPLACE FUNCTION app.cms_assistant_menu_save(p_website uuid, p_id uuid, p_path text, p_keywords text, p_href text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid; c record; v_before jsonb; m assistant_menus;
BEGIN
  IF p_id IS NULL THEN
    v_website := app.assistant_website_of(p_website);
    SELECT * INTO c FROM app.assistant_menu_checked(v_website, p_path, p_keywords, p_href);
    INSERT INTO assistant_menus (website_id, path, keywords, href, position, updated_by)
    VALUES (v_website, c.path, c.keywords, c.href, coalesce((SELECT max(x.position) + 1 FROM assistant_menus x WHERE x.website_id = v_website), 0), v_admin)
    RETURNING * INTO m;
    PERFORM app.cms_audit(v_admin, 'assistant.menu_add', 'assistant', m.id::text, NULL, NULL, app.assistant_menu_json(m) || jsonb_build_object('websiteId', v_website));
  ELSE
    SELECT x.website_id, app.assistant_menu_json(x) INTO v_website, v_before FROM assistant_menus x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu.' USING ERRCODE = 'P0002'; END IF;
    SELECT * INTO c FROM app.assistant_menu_checked(v_website, p_path, p_keywords, p_href);
    UPDATE assistant_menus SET path = c.path, keywords = c.keywords, href = c.href, updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO m;
    PERFORM app.cms_audit(v_admin, 'assistant.menu_edit', 'assistant', m.id::text, NULL, v_before, app.assistant_menu_json(m));
  END IF;
  RETURN app.assistant_menu_json(m);
END;
$$;--> statement-breakpoint

-- Tab 06 Lanes: add to a website (p_id NULL) or change one (its own website). Its menus are menus of that website.
CREATE OR REPLACE FUNCTION app.cms_assistant_lane_save(p_website uuid, p_id uuid, p_name text, p_everything boolean, p_menus text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_ids uuid[] := '{}'::uuid[];
  v_website uuid; v_before jsonb; l assistant_lanes;
BEGIN
  IF p_id IS NULL THEN
    v_website := app.assistant_website_of(p_website);
  ELSE
    SELECT x.website_id, app.assistant_lane_json(x) INTO v_website, v_before FROM assistant_lanes x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lane.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF v_name = '' OR length(v_name) > 60 THEN RAISE EXCEPTION 'Name the lane, 60 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_everything IS NULL THEN RAISE EXCEPTION 'Say whether the lane reads everything.' USING ERRCODE = '22023'; END IF;
  IF NOT p_everything THEN
    v_ids := app.assistant_menu_ids(v_website, p_menus);
    IF cardinality(v_ids) = 0 THEN
      RAISE EXCEPTION 'Tick at least one menu for this lane, or let it read everything.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_lanes (website_id, name, everything, menu_ids, position, updated_by)
    VALUES (v_website, v_name, p_everything, v_ids, coalesce((SELECT max(x.position) + 1 FROM assistant_lanes x WHERE x.website_id = v_website), 0), v_admin)
    RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.lane_add', 'assistant', l.id::text, NULL, NULL, app.assistant_lane_json(l) || jsonb_build_object('websiteId', v_website));
  ELSE
    UPDATE assistant_lanes SET name = v_name, everything = p_everything, menu_ids = v_ids, updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.lane_edit', 'assistant', l.id::text, NULL, v_before, app.assistant_lane_json(l));
  END IF;
  RETURN app.assistant_lane_json(l);
END;
$$;--> statement-breakpoint

-- His "Keep at least one lane", on the lane's own website. Its lanes are locked first, so two removals cannot both pass.
CREATE OR REPLACE FUNCTION app.cms_assistant_lane_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_website uuid;
BEGIN
  SELECT l.website_id INTO v_website FROM assistant_lanes l WHERE l.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lane.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM assistant_lanes WHERE website_id = v_website FOR UPDATE;
  SELECT app.assistant_lane_json(l) INTO v_before FROM assistant_lanes l WHERE l.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lane.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_lanes WHERE website_id = v_website) <= 1 THEN RAISE EXCEPTION 'Keep at least one lane.' USING ERRCODE = '55000'; END IF;
  DELETE FROM assistant_lanes WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.lane_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- Tab 04: add to a website (p_id NULL) or change a page opening (its own website). `match` is a pathname of that
-- website; a trailing slash is dropped; its menu is a menu of that website.
CREATE OR REPLACE FUNCTION app.cms_assistant_page_save(p_website uuid, p_id uuid, p_name text, p_match text, p_menu uuid, p_opening text, p_quick text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, ''));
  v_match text := regexp_replace(btrim(coalesce(p_match, '')), '/+$', ''); v_opening text := btrim(coalesce(p_opening, ''));
  v_quick text[]; v_before jsonb; v_website uuid; v_home boolean; p assistant_pages;
BEGIN
  IF p_id IS NULL THEN
    v_website := app.assistant_website_of(p_website);
  ELSE
    SELECT x.website_id, app.assistant_page_json(x) INTO v_website, v_before FROM assistant_pages x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  SELECT w.home INTO v_home FROM assistant_websites w WHERE w.id = v_website;
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Name the page, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_match = '' AND btrim(coalesce(p_match, '')) LIKE '/%' THEN v_match := '/'; END IF;
  IF v_match !~ '^/[^?#[:space:]]*$' OR v_match ~ '//' OR length(v_match) > 300 THEN
    IF v_home THEN RAISE EXCEPTION 'The page is a path in this app that starts with /, such as /scene, with no ? or #.' USING ERRCODE = '22023'; END IF;
    RAISE EXCEPTION 'The page is a path of the website that starts with /, such as /shop, with no ? or #.' USING ERRCODE = '22023';
  END IF;
  IF v_opening = '' OR length(v_opening) > 1000 THEN RAISE EXCEPTION 'Write the opening line, 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF coalesce(array_ndims(p_quick), 1) <> 1 THEN RAISE EXCEPTION 'Quick questions are a list.' USING ERRCODE = '22023'; END IF;
  -- His "one per line": each trimmed, the blank ones dropped.
  v_quick := ARRAY(SELECT btrim(q) FROM unnest(coalesce(p_quick, '{}'::text[])) WITH ORDINALITY u(q, n) WHERE btrim(coalesce(q, '')) <> '' ORDER BY n);
  IF cardinality(v_quick) > 10 THEN RAISE EXCEPTION 'Ten quick questions at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_quick) q WHERE length(q) > 200 OR q ~ '[[:cntrl:]]') THEN
    RAISE EXCEPTION 'A quick question is one line of 200 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF p_menu IS NOT NULL THEN
    PERFORM 1 FROM assistant_menus WHERE id = p_menu AND website_id = v_website FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That menu is no longer there. Reload the page and pick again.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM assistant_pages x WHERE x.website_id = v_website AND x.match = v_match AND x.id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Another page already opens on %.', v_match USING ERRCODE = '55000';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_pages (website_id, name, match, menu_id, opening, quick, position, updated_by)
    VALUES (v_website, v_name, v_match, p_menu, v_opening, v_quick, coalesce((SELECT max(x.position) + 1 FROM assistant_pages x WHERE x.website_id = v_website), 0), v_admin)
    RETURNING * INTO p;
    PERFORM app.cms_audit(v_admin, 'assistant.page_add', 'assistant', p.id::text, NULL, NULL, app.assistant_page_json(p) || jsonb_build_object('websiteId', v_website));
  ELSE
    UPDATE assistant_pages SET name = v_name, match = v_match, menu_id = p_menu, opening = v_opening, quick = v_quick,
      updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO p;
    PERFORM app.cms_audit(v_admin, 'assistant.page_edit', 'assistant', p.id::text, NULL, v_before, app.assistant_page_json(p));
  END IF;
  RETURN app.assistant_page_json(p);
END;
$$;--> statement-breakpoint

-- His "Keep at least one page", on the page's own website.
CREATE OR REPLACE FUNCTION app.cms_assistant_page_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_website uuid;
BEGIN
  SELECT p.website_id INTO v_website FROM assistant_pages p WHERE p.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM assistant_pages WHERE website_id = v_website FOR UPDATE;
  SELECT app.assistant_page_json(p) INTO v_before FROM assistant_pages p WHERE p.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_pages WHERE website_id = v_website) <= 1 THEN RAISE EXCEPTION 'Keep at least one page.' USING ERRCODE = '55000'; END IF;
  DELETE FROM assistant_pages WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.page_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- Tab 06 Projects, on a website.
CREATE OR REPLACE FUNCTION app.cms_assistant_project_add(p_website uuid, p_name text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_name text := btrim(coalesce(p_name, ''));
  p assistant_projects;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Type a project name, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_projects x WHERE x.website_id = v_website AND lower(btrim(x.name)) = lower(v_name)) THEN
    RAISE EXCEPTION 'That project exists.' USING ERRCODE = '55000';
  END IF;
  INSERT INTO assistant_projects (website_id, name, position)
  VALUES (v_website, v_name, coalesce((SELECT max(x.position) + 1 FROM assistant_projects x WHERE x.website_id = v_website), 0))
  RETURNING * INTO p;
  PERFORM app.cms_audit(v_admin, 'assistant.project_add', 'assistant', p.id::text, NULL, NULL, jsonb_build_object('name', p.name, 'websiteId', v_website));
  RETURN jsonb_build_object('id', p.id, 'name', p.name, 'items', 0);
END;
$$;--> statement-breakpoint

-- His "Move or remove its items first", and every website keeps a project (every item needs one).
CREATE OR REPLACE FUNCTION app.cms_assistant_project_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text; v_website uuid;
BEGIN
  SELECT p.website_id INTO v_website FROM assistant_projects p WHERE p.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM assistant_projects WHERE website_id = v_website FOR UPDATE;
  SELECT name INTO v_name FROM assistant_projects WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_projects WHERE website_id = v_website) <= 1 THEN RAISE EXCEPTION 'Keep at least one project.' USING ERRCODE = '55000'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_items WHERE project_id = p_id) THEN
    RAISE EXCEPTION 'Move or remove its items first.' USING ERRCODE = '55000';
  END IF;
  DELETE FROM assistant_projects WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.project_remove', 'assistant', p_id::text, NULL, jsonb_build_object('name', v_name), NULL);
END;
$$;--> statement-breakpoint

-- Tab 02: 0232's add, with places that are menus of the project's own website.
CREATE OR REPLACE FUNCTION app.cms_assistant_item_add(p_project uuid, p_title text, p_kind text, p_places text[], p_status text,
  p_bytes integer, p_body text, p_passages text[], p_pages integer[], p_cleaned_lines integer, p_cleaned_passages integer) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := btrim(coalesce(p_title, '')); v_all boolean; v_ids uuid[];
  v_website uuid; i assistant_items;
BEGIN
  SELECT p.website_id INTO v_website FROM assistant_projects p WHERE p.id = p_project FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  IF v_title = '' OR length(v_title) > 200 THEN RAISE EXCEPTION 'Give it a title, 200 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('note', 'pdf', 'word', 'txt') THEN RAISE EXCEPTION 'A note, a PDF, a Word file or a .txt file.' USING ERRCODE = '22023'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('indexed', 'no_text', 'unreadable') THEN RAISE EXCEPTION 'That is not a status.' USING ERRCODE = '22023'; END IF;
  IF p_bytes IS NULL OR p_bytes NOT BETWEEN 0 AND 5242880 THEN RAISE EXCEPTION 'A file is 5 MB at most.' USING ERRCODE = '22023'; END IF;
  SELECT x.everywhere, x.menu_ids INTO v_all, v_ids FROM app.assistant_places(v_website, p_places) x;
  INSERT INTO assistant_items (project_id, title, kind, everywhere, menu_ids, status, bytes, body, passages, passage_pages,
    cleaned_lines, cleaned_passages, created_by)
  VALUES (p_project, v_title, p_kind, v_all, v_ids, p_status, p_bytes, coalesce(p_body, ''), coalesce(p_passages, '{}'::text[]), p_pages,
    p_cleaned_lines, p_cleaned_passages, v_admin)
  RETURNING * INTO i;
  PERFORM app.cms_audit(v_admin, 'assistant.item_add', 'assistant', i.id::text, NULL, NULL,
    jsonb_build_object('title', i.title, 'kind', i.kind, 'status', i.status, 'bytes', i.bytes, 'passages', cardinality(i.passages),
      'projectId', i.project_id, 'places', app.assistant_item_json(i) -> 'places', 'websiteId', v_website));
  RETURN app.assistant_item_json(i);
END;
$$;--> statement-breakpoint

-- His "Move here": new places, a new project, or both. A project of ANOTHER website takes the item there; its menus
-- were the old website's, so it is refused unless new places come with it (or it was in all places, which it stays).
CREATE OR REPLACE FUNCTION app.cms_assistant_item_move(p_id uuid, p_project uuid, p_places text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_all boolean; v_ids uuid[]; v_from uuid; v_to uuid; i assistant_items;
BEGIN
  SELECT * INTO i FROM assistant_items WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  IF p_project IS NULL AND p_places IS NULL THEN RAISE EXCEPTION 'Say the project, the places, or both.' USING ERRCODE = '22023'; END IF;
  v_before := jsonb_build_object('projectId', i.project_id, 'places', app.assistant_item_json(i) -> 'places');
  SELECT p.website_id INTO v_from FROM assistant_projects p WHERE p.id = i.project_id;
  v_to := v_from;
  IF p_project IS NOT NULL THEN
    SELECT p.website_id INTO v_to FROM assistant_projects p WHERE p.id = p_project FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF p_places IS NOT NULL THEN
    SELECT x.everywhere, x.menu_ids INTO v_all, v_ids FROM app.assistant_places(v_to, p_places) x;
  ELSIF v_to IS DISTINCT FROM v_from AND NOT i.everywhere THEN
    RAISE EXCEPTION 'That project is on another website, whose menus are its own. Pick its places there too.' USING ERRCODE = '22023';
  END IF;
  UPDATE assistant_items SET project_id = coalesce(p_project, project_id),
    everywhere = CASE WHEN p_places IS NULL THEN everywhere ELSE v_all END,
    menu_ids = CASE WHEN p_places IS NULL THEN menu_ids ELSE v_ids END,
    updated_at = now()
  WHERE id = p_id RETURNING * INTO i;
  PERFORM app.cms_audit(v_admin, 'assistant.item_move', 'assistant', p_id::text, NULL, v_before,
    jsonb_build_object('projectId', i.project_id, 'places', app.assistant_item_json(i) -> 'places'));
  RETURN app.assistant_item_json(i);
END;
$$;--> statement-breakpoint

-- The app's own help as notes: 0232's import, into the HOME website's first project, under the home website's menus.
CREATE OR REPLACE FUNCTION app.cms_assistant_guides_import(p_notes jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_home uuid := app.assistant_home(); v_project uuid; n jsonb; v_old assistant_items;
  v_ids uuid[]; v_id uuid; v_passages text[]; v_source text; v_title text; v_body text; v_added integer := 0; v_updated integer := 0;
BEGIN
  IF p_notes IS NULL OR jsonb_typeof(p_notes) <> 'array' THEN RAISE EXCEPTION 'Send the guides as a list.' USING ERRCODE = '22023'; END IF;
  SELECT p.id INTO v_project FROM assistant_projects p WHERE p.website_id = v_home ORDER BY p.position, p.id LIMIT 1 FOR SHARE;
  IF v_project IS NULL THEN RAISE EXCEPTION 'Add a project first.' USING ERRCODE = '55000'; END IF;
  FOR n IN SELECT e.value FROM jsonb_array_elements(p_notes) e LOOP
    IF jsonb_typeof(n) <> 'object' OR coalesce(jsonb_typeof(n -> 'source'), '') <> 'string' OR coalesce(jsonb_typeof(n -> 'title'), '') <> 'string'
        OR coalesce(jsonb_typeof(n -> 'text'), '') <> 'string' OR coalesce(jsonb_typeof(n -> 'href'), '') <> 'string'
        OR coalesce(jsonb_typeof(n -> 'passages'), '') <> 'array'
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(n -> 'passages') x WHERE jsonb_typeof(x) <> 'string') THEN
      RAISE EXCEPTION 'A guide is its source, title, address, text and passages.' USING ERRCODE = '22023';
    END IF;
    v_source := n ->> 'source';
    v_title := btrim(n ->> 'title');
    v_body := n ->> 'text';
    v_passages := ARRAY(SELECT x FROM jsonb_array_elements_text(n -> 'passages') WITH ORDINALITY e(x, k) ORDER BY k);
    SELECT * INTO v_old FROM assistant_items WHERE source = v_source FOR UPDATE;
    IF NOT FOUND THEN
      v_ids := '{}'::uuid[];
      FOR v_id IN SELECT m.id FROM assistant_menus m WHERE m.website_id = v_home AND m.href = n ->> 'href' ORDER BY m.position, m.id FOR SHARE LOOP
        v_ids := v_ids || v_id;
      END LOOP;
      INSERT INTO assistant_items (project_id, title, kind, everywhere, menu_ids, status, bytes, source, body, passages, created_by)
      VALUES (v_project, v_title, 'note', cardinality(v_ids) = 0, v_ids, CASE WHEN cardinality(v_passages) > 0 THEN 'indexed' ELSE 'no_text' END,
        octet_length(v_body), v_source, v_body, v_passages, v_admin);
      v_added := v_added + 1;
    ELSIF v_old.title IS DISTINCT FROM v_title OR v_old.body IS DISTINCT FROM v_body OR v_old.passages IS DISTINCT FROM v_passages THEN
      UPDATE assistant_items SET title = v_title, body = v_body, passages = v_passages, bytes = octet_length(v_body),
        status = CASE WHEN cardinality(v_passages) > 0 THEN 'indexed' ELSE 'no_text' END, updated_at = now()
      WHERE id = v_old.id;
      v_updated := v_updated + 1;
    END IF;
  END LOOP;
  IF v_added + v_updated > 0 THEN
    PERFORM app.cms_audit(v_admin, 'assistant.guides_import', 'assistant', 'guides', NULL, NULL,
      jsonb_build_object('added', v_added, 'updated', v_updated));
  END IF;
  RETURN jsonb_build_object('added', v_added, 'updated', v_updated);
END;
$$;--> statement-breakpoint

-- ── the websites tab ──
-- Origins as an admin types them: lowercased, blanks dropped, each once in the order given; the address alone when
-- none is given. Each an origin, twenty at most.
CREATE OR REPLACE FUNCTION app.assistant_origins_checked(p_address text, p_origins text[]) RETURNS text[]
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE v text[];
BEGIN
  IF coalesce(array_ndims(p_origins), 1) <> 1 THEN RAISE EXCEPTION 'The origins are a list.' USING ERRCODE = '22023'; END IF;
  v := ARRAY(SELECT lower(btrim(x)) FROM unnest(coalesce(p_origins, '{}'::text[])) WITH ORDINALITY u(x, n)
    WHERE btrim(coalesce(x, '')) <> '' GROUP BY lower(btrim(x)) ORDER BY min(n));
  IF cardinality(v) = 0 AND p_address IS NOT NULL THEN v := ARRAY[p_address]; END IF;
  IF cardinality(v) > 20 THEN RAISE EXCEPTION 'Twenty origins at most.' USING ERRCODE = '22023'; END IF;
  IF NOT app.assistant_are_origins(v) THEN
    RAISE EXCEPTION 'Each allowed origin is a website''s address with nothing after it, such as https://shop.example.com.' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- Add a website: the website, and what its chatbot needs to answer at all (0232 keeps one of each): its settings
-- with lines that name no product, one lane that reads everything, an opening for its home page, and a project for
-- its library, named after it. The key's sha256 and last four characters come from the API, which made the key and
-- shows it once; the key itself never reaches the database.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_add(p_name text, p_address text, p_origins text[], p_contact text,
  p_key_hash text, p_key_hint text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_address text := lower(btrim(coalesce(p_address, '')));
  v_contact text := btrim(coalesce(p_contact, '')); v_origins text[]; v_bot text; w assistant_websites;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Name the website, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_websites x WHERE lower(btrim(x.name)) = lower(v_name)) THEN
    RAISE EXCEPTION 'A website with that name is already here.' USING ERRCODE = '55000';
  END IF;
  IF NOT coalesce(app.assistant_is_origin(v_address), false) THEN
    RAISE EXCEPTION 'The address is the website''s own address with nothing after it, such as https://shop.example.com.' USING ERRCODE = '22023';
  END IF;
  v_origins := app.assistant_origins_checked(v_address, p_origins);
  IF v_contact = '' THEN v_contact := '/'; END IF;
  IF v_contact !~ '^/([^/]|$)' OR v_contact ~ '[[:space:]]' OR length(v_contact) > 300 THEN
    RAISE EXCEPTION 'The contact page is a page of the website that starts with /, such as /contact.' USING ERRCODE = '22023';
  END IF;
  IF p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$' OR p_key_hint IS NULL OR p_key_hint !~ '^[A-Za-z0-9_-]{4}$' THEN
    RAISE EXCEPTION 'impossible: the API sends a key''s sha256 and its last four characters';
  END IF;
  INSERT INTO assistant_websites (public_id, name, address, origins, home, status, key_hash, key_hint, key_made_at, daily_limit, usage_count,
    position, created_by, updated_by)
  VALUES ('site_' || replace(gen_random_uuid()::text, '-', ''), v_name, v_address, v_origins, false, 'active', p_key_hash, p_key_hint, now(), 1000, 0,
    coalesce((SELECT max(x.position) + 1 FROM assistant_websites x), 0), v_admin, v_admin)
  RETURNING * INTO w;
  v_bot := btrim(left(v_name, 50)) || ' assistant';
  INSERT INTO assistant_settings (website_id, bot, idle_seconds, contact_href, max_file_mb, topic_words, on_site, messages, updated_by)
  VALUES (w.id, v_bot, 8, v_contact, 5, '', true, jsonb_build_object(
    'greet', 'Hi! I am {bot}. What can I help you find?',
    'notfound', 'I could not find this in our material. Try other words, or ask our team.',
    'refuse', 'I can only help with questions about this site and what it offers.',
    'visit', 'You could also visit',
    'nudge', 'Do you want to talk to our team, or see a product demo?',
    'confused', 'Not sure where to start? Our team can help, or you can book a demo.',
    'team', 'Talk to our team',
    'demo', 'Book a demo',
    'fileType', 'Only PDF or Word files can be attached.',
    'fileSize', 'This file is over the size limit.',
    'fileOk', 'Got your file. I will read it together with your question.'), v_admin);
  INSERT INTO assistant_lanes (website_id, name, everything, menu_ids, position, updated_by) VALUES (w.id, 'Ask anything', true, '{}', 0, v_admin);
  INSERT INTO assistant_pages (website_id, name, match, menu_id, opening, quick, position, updated_by)
  VALUES (w.id, 'Home page', '/', NULL, 'Hi, I am {bot}. Ask me about anything on this site.', '{}', 0, v_admin);
  INSERT INTO assistant_projects (website_id, name, position) VALUES (w.id, v_name, 0);
  PERFORM app.cms_audit(v_admin, 'assistant.website_add', 'assistant_website', w.id::text, NULL, NULL, app.assistant_website_json(w));
  RETURN app.assistant_website_json(w);
END;
$$;--> statement-breakpoint

-- Change a website: its name, address, origins, whether it is paused, and its questions per day. The home website's
-- address may stay NULL (this app's own); any other's is an origin.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_edit(p_id uuid, p_name text, p_address text, p_origins text[], p_status text,
  p_daily_limit integer) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_address text := nullif(lower(btrim(coalesce(p_address, ''))), '');
  v_origins text[]; v_before jsonb; w assistant_websites;
BEGIN
  SELECT * INTO w FROM assistant_websites WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  v_before := app.assistant_website_json(w);
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Name the website, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_websites x WHERE lower(btrim(x.name)) = lower(v_name) AND x.id <> p_id) THEN
    RAISE EXCEPTION 'A website with that name is already here.' USING ERRCODE = '55000';
  END IF;
  IF v_address IS NULL AND NOT w.home THEN
    RAISE EXCEPTION 'The address is the website''s own address with nothing after it, such as https://shop.example.com.' USING ERRCODE = '22023';
  END IF;
  IF v_address IS NOT NULL AND NOT app.assistant_is_origin(v_address) THEN
    RAISE EXCEPTION 'The address is the website''s own address with nothing after it, such as https://shop.example.com.' USING ERRCODE = '22023';
  END IF;
  v_origins := app.assistant_origins_checked(v_address, p_origins);
  IF cardinality(v_origins) = 0 AND NOT w.home THEN
    RAISE EXCEPTION 'Allow at least one origin, such as the website''s own address.' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('active', 'paused') THEN RAISE EXCEPTION 'A website is active or paused.' USING ERRCODE = '22023'; END IF;
  IF p_daily_limit IS NULL OR p_daily_limit NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'Questions a day is a whole number from 1 to 1,000,000.' USING ERRCODE = '22023';
  END IF;
  UPDATE assistant_websites SET name = v_name, address = v_address, origins = v_origins, status = p_status, daily_limit = p_daily_limit,
    updated_by = v_admin, updated_at = now()
  WHERE id = p_id RETURNING * INTO w;
  PERFORM app.cms_audit(v_admin, 'assistant.website_edit', 'assistant_website', w.id::text, NULL, v_before, app.assistant_website_json(w));
  RETURN app.assistant_website_json(w);
END;
$$;--> statement-breakpoint

-- A new secret key for a website (the first, or in place of one that may have leaked): the old one stops at once.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_key(p_id uuid, p_key_hash text, p_key_hint text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before text; w assistant_websites;
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$' OR p_key_hint IS NULL OR p_key_hint !~ '^[A-Za-z0-9_-]{4}$' THEN
    RAISE EXCEPTION 'impossible: the API sends a key''s sha256 and its last four characters';
  END IF;
  SELECT x.key_hint INTO v_before FROM assistant_websites x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  UPDATE assistant_websites SET key_hash = p_key_hash, key_hint = p_key_hint, key_made_at = now(), updated_by = v_admin, updated_at = now()
  WHERE id = p_id RETURNING * INTO w;
  PERFORM app.cms_audit(v_admin, 'assistant.website_key', 'assistant_website', w.id::text, NULL,
    jsonb_build_object('keyHint', v_before), jsonb_build_object('keyHint', w.key_hint));
  RETURN app.assistant_website_json(w);
END;
$$;--> statement-breakpoint

-- Sir's "Save and publish": the website's setup as it stands becomes version N + 1. The same setup twice is refused,
-- so a version always says something changed. The website is locked first, so two publishes number in turn.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_publish(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_config jsonb; v_last integer; v_last_config jsonb; v_digest text; v assistant_website_versions;
BEGIN
  PERFORM 1 FROM assistant_websites WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  v_config := app.assistant_live(p_id);
  SELECT x.version, x.config INTO v_last, v_last_config FROM assistant_website_versions x WHERE x.website_id = p_id ORDER BY x.version DESC LIMIT 1;
  IF v_last IS NOT NULL AND v_last_config = v_config THEN
    RAISE EXCEPTION 'Nothing has changed since version %.', v_last USING ERRCODE = '55000';
  END IF;
  v_digest := encode(sha256(convert_to(v_config::text, 'UTF8')), 'hex');
  INSERT INTO assistant_website_versions (website_id, version, config, digest, published_by)
  VALUES (p_id, coalesce(v_last, 0) + 1, v_config, v_digest, v_admin)
  RETURNING * INTO v;
  PERFORM app.cms_audit(v_admin, 'assistant.website_publish', 'assistant_website', p_id::text, NULL,
    CASE WHEN v_last IS NULL THEN NULL ELSE jsonb_build_object('version', v_last) END, jsonb_build_object('version', v.version, 'digest', v.digest));
  RETURN jsonb_build_object('version', v.version, 'publishedAt', v.published_at, 'digest', v.digest);
END;
$$;--> statement-breakpoint

-- One version as it was published: the JSON sir's blueprint keeps per version.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_version(p_id uuid, p_version integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  SELECT jsonb_build_object('version', x.version, 'publishedAt', x.published_at, 'digest', x.digest, 'config', x.config) INTO v
  FROM assistant_website_versions x WHERE x.website_id = p_id AND x.version = p_version;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such version.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- Remove a website: never the app's own, and never one whose library still holds items (sir's "Move or remove its
-- items first"). Its projects go first; its settings, menus, lanes, pages and versions go with it.
CREATE OR REPLACE FUNCTION app.cms_assistant_website_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); w assistant_websites;
BEGIN
  SELECT * INTO w FROM assistant_websites WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such website.' USING ERRCODE = 'P0002'; END IF;
  IF w.home THEN RAISE EXCEPTION 'This app''s own website stays.' USING ERRCODE = '55000'; END IF;
  PERFORM 1 FROM assistant_projects WHERE website_id = p_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM assistant_items i JOIN assistant_projects p ON p.id = i.project_id WHERE p.website_id = p_id) THEN
    RAISE EXCEPTION 'Move or remove its library items first.' USING ERRCODE = '55000';
  END IF;
  DELETE FROM assistant_projects WHERE website_id = p_id;
  DELETE FROM assistant_websites WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.website_remove', 'assistant_website', p_id::text, NULL, app.assistant_website_json(w), NULL);
END;
$$;--> statement-breakpoint

-- Sir's steps 3 and 4: the ticked rows of a site map, blended into the website's menus. Each row is a menu path, its
-- keywords, its link and, if one was picked, a lane that reads it. A row is matched to the website's menus by its
-- LINK OR ITS PATH, never by its place in a list (the v2 file's "site updates" compares the same two): a row that
-- matches is not added again (counted `existing`) and an existing menu is never changed here, so a rename is left to
-- that page to decide. A lane that reads everything already reads every menu. Every row is checked as a menu typed
-- by hand is.
CREATE OR REPLACE FUNCTION app.cms_assistant_menus_import(p_website uuid, p_rows jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); r jsonb; c record; v_lane uuid;
  v_id uuid; v_added integer := 0; v_existing integer := 0; v_laned integer := 0; m assistant_menus;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'Send the rows as a list.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_rows) = 0 THEN RAISE EXCEPTION 'Tick at least one row first.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_rows) > 500 THEN RAISE EXCEPTION 'Five hundred rows at most in one go.' USING ERRCODE = '22023'; END IF;
  FOR r IN SELECT e.value FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(value, n) ORDER BY e.n LOOP
    IF jsonb_typeof(r) <> 'object' OR coalesce(jsonb_typeof(r -> 'path'), '') <> 'string' OR coalesce(jsonb_typeof(r -> 'keywords'), '') <> 'string'
        OR coalesce(jsonb_typeof(r -> 'href'), '') <> 'string' OR coalesce(jsonb_typeof(r -> 'laneId'), 'null') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'A row is its menu path, its keywords, its link and its lane.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO c FROM app.assistant_menu_checked(v_website, r ->> 'path', r ->> 'keywords', r ->> 'href');
    v_lane := NULL;
    IF jsonb_typeof(r -> 'laneId') = 'string' THEN
      IF (r ->> 'laneId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'A lane picked for a row is no longer there. Reload the page and pick again.' USING ERRCODE = 'P0002';
      END IF;
      SELECT l.id INTO v_lane FROM assistant_lanes l WHERE l.id = (r ->> 'laneId')::uuid AND l.website_id = v_website FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'A lane picked for a row is no longer there. Reload the page and pick again.' USING ERRCODE = 'P0002'; END IF;
    END IF;
    SELECT x.id INTO v_id FROM assistant_menus x WHERE x.website_id = v_website AND (x.href = c.href OR lower(x.path) = lower(c.path))
      ORDER BY x.href = c.href DESC, x.position, x.id LIMIT 1;
    IF FOUND THEN
      v_existing := v_existing + 1;
    ELSE
      INSERT INTO assistant_menus (website_id, path, keywords, href, position, updated_by)
      VALUES (v_website, c.path, c.keywords, c.href, coalesce((SELECT max(x.position) + 1 FROM assistant_menus x WHERE x.website_id = v_website), 0), v_admin)
      RETURNING * INTO m;
      v_id := m.id;
      v_added := v_added + 1;
    END IF;
    IF v_lane IS NOT NULL THEN
      UPDATE assistant_lanes SET menu_ids = menu_ids || v_id, updated_by = v_admin, updated_at = now()
      WHERE id = v_lane AND NOT everything AND NOT (v_id = ANY (menu_ids));
      IF FOUND THEN v_laned := v_laned + 1; END IF;
    END IF;
  END LOOP;
  PERFORM app.cms_audit(v_admin, 'assistant.menus_import', 'assistant_website', v_website::text, NULL, NULL,
    jsonb_build_object('added', v_added, 'existing', v_existing, 'laned', v_laned));
  RETURN jsonb_build_object('added', v_added, 'existing', v_existing, 'laned', v_laned);
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_is_origin(text)', 'app.assistant_are_origins(text[])', 'app.assistant_menus_on_one_website()', 'app.assistant_home()',
    'app.assistant_website_of(uuid)', 'app.assistant_website_json(assistant_websites)', 'app.assistant_live(uuid)',
    'app.assistant_menu_ids(uuid, text[])', 'app.assistant_places(uuid, text[])', 'app.assistant_menu_checked(uuid, text, text, text)',
    'app.assistant_origins_checked(text, text[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_snapshot(uuid, uuid, boolean)', 'app.assistant_site(text, text, boolean)', 'app.assistant_site_count(uuid)',
    'app.cms_assistant(uuid)', 'app.cms_assistant_settings_save(uuid, text, integer, text, integer, text, boolean, jsonb)',
    'app.cms_assistant_menu_save(uuid, uuid, text, text, text)', 'app.cms_assistant_lane_save(uuid, uuid, text, boolean, text[])',
    'app.cms_assistant_lane_delete(uuid)', 'app.cms_assistant_page_save(uuid, uuid, text, text, uuid, text, text[])',
    'app.cms_assistant_page_delete(uuid)', 'app.cms_assistant_project_add(uuid, text)', 'app.cms_assistant_project_delete(uuid)',
    'app.cms_assistant_item_add(uuid, text, text, text[], text, integer, text, text[], integer[], integer, integer)',
    'app.cms_assistant_item_move(uuid, uuid, text[])', 'app.cms_assistant_guides_import(jsonb)',
    'app.cms_assistant_website_add(text, text, text[], text, text, text)',
    'app.cms_assistant_website_edit(uuid, text, text, text[], text, integer)', 'app.cms_assistant_website_key(uuid, text, text)',
    'app.cms_assistant_website_publish(uuid)', 'app.cms_assistant_website_version(uuid, integer)', 'app.cms_assistant_website_delete(uuid)',
    'app.cms_assistant_menus_import(uuid, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
