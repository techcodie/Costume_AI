-- ════════════════════════════════════════════════════════════════════════════
-- 0232 · SIR'S COSTUME ASSISTANT, VERSION 1 (design/uploads/assistant-v1-19-dec.html, 19 December 2026).
--
-- A chat corner on the site that answers only from material an admin adds: it
-- finds the passages that share the question's words and quotes them with
-- their source (apps/api/src/assistant/engine.ts). No model writes an answer.
-- The platform's, not an organisation's: one library, one set of menus, one
-- bot, which every visitor talks to, signed in or not.
--
--   assistant_settings  one row: his tab 06 Basics, whether the bot is on the
--                       site, and his tab 05 fixed lines (`messages`)
--   assistant_projects  every item belongs to one ("CostumeAI Studio")
--   assistant_menus     his tab 03: a menu path, its keywords, a real address
--   assistant_lanes     a lane reads its menus' items, or everything
--   assistant_pages     his tab 04: the opening line and quick questions for a
--                       pathname (`match`), and the menu that page belongs to
--   assistant_items     the library: a note or a file's text, where it belongs
--                       (`everywhere`, or `menu_ids`), and its PASSAGES, cut
--                       once when it is added and never at search time; a
--                       PDF's passages with the page each is on, and a file's
--                       count of what was left out before it was cut (lines
--                       repeated down its pages, passages repeated)
--
-- Identity is the uuid. Where an item belongs is EXPLICIT: `everywhere` true
-- (the API's ['all']) or menu ids. Deleting a menu takes it off every item and
-- every lane in the same function, and the page's foreign key empties.
--
-- Functions only, as sir's other CMS tables: anyone's chat reads
-- app.assistant_snapshot; every other read and every write is an app.cms_*
-- function that starts with app.require_cms('Content') and leaves one
-- admin_audit row. Seeded with his messages, settings, menus (mapped to this
-- app's real pages), lanes and page openings, and an EMPTY library: his demo's
-- sample passages are invented and are not seeded.
--
-- Seeded ON, and the corner is still not the assistant until the library has
-- something to quote: the snapshot's `stocked` says whether an item in the
-- corner's project (the first) is searched, and the corner's config is on only
-- while the switch is on AND it is (apps/api/src/assistant/config.ts). Until
-- then a member keeps the helper over the app's guides; a library with nothing
-- to search could only say "not found".
-- ════════════════════════════════════════════════════════════════════════════

-- ── the audit log names the assistant ──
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
  'assistant'));--> statement-breakpoint

-- ── the tables ──
CREATE TABLE "assistant_settings" (
	"key" text PRIMARY KEY DEFAULT 'assistant' NOT NULL,
	"bot" text NOT NULL,
	"idle_seconds" integer NOT NULL,
	"contact_href" text NOT NULL,
	"max_file_mb" integer NOT NULL,
	"topic_words" text NOT NULL,
	"on_site" boolean NOT NULL,
	"messages" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- One row. Every column a CHECK here reads is NOT NULL, so each is total.
	CONSTRAINT "assistant_settings_one_row" CHECK ("key" = 'assistant'),
	CONSTRAINT "assistant_settings_bot_usable" CHECK (length(btrim("bot")) BETWEEN 1 AND 60),
	CONSTRAINT "assistant_settings_idle_range" CHECK ("idle_seconds" BETWEEN 3 AND 600),
	-- An address in this app: one leading slash, no spaces.
	CONSTRAINT "assistant_settings_contact_path" CHECK ("contact_href" ~ '^/([^/]|$)' AND "contact_href" !~ '[[:space:]]' AND length("contact_href") <= 300),
	CONSTRAINT "assistant_settings_file_range" CHECK ("max_file_mb" BETWEEN 1 AND 5),
	CONSTRAINT "assistant_settings_topic_short" CHECK (length("topic_words") <= 2000),
	-- Every one of his eleven lines, each words. A missing key reads NULL, so each is coalesced: FALSE, never UNKNOWN.
	CONSTRAINT "assistant_settings_messages_whole" CHECK (jsonb_typeof("messages") = 'object'
		AND coalesce(jsonb_typeof("messages" -> 'greet'), '') = 'string' AND coalesce(jsonb_typeof("messages" -> 'notfound'), '') = 'string'
		AND coalesce(jsonb_typeof("messages" -> 'refuse'), '') = 'string' AND coalesce(jsonb_typeof("messages" -> 'visit'), '') = 'string'
		AND coalesce(jsonb_typeof("messages" -> 'nudge'), '') = 'string' AND coalesce(jsonb_typeof("messages" -> 'confused'), '') = 'string'
		AND coalesce(jsonb_typeof("messages" -> 'team'), '') = 'string' AND coalesce(jsonb_typeof("messages" -> 'demo'), '') = 'string'
		AND coalesce(jsonb_typeof("messages" -> 'fileOk'), '') = 'string' AND coalesce(jsonb_typeof("messages" -> 'fileType'), '') = 'string'
		AND coalesce(jsonb_typeof("messages" -> 'fileSize'), '') = 'string')
);--> statement-breakpoint
ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

CREATE TABLE "assistant_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_projects_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 80),
	CONSTRAINT "assistant_projects_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
-- Sir's "That project exists".
CREATE UNIQUE INDEX "assistant_projects_name_once" ON "assistant_projects" (lower(btrim("name")));--> statement-breakpoint

CREATE TABLE "assistant_menus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"path" text NOT NULL,
	"keywords" text DEFAULT '' NOT NULL,
	"href" text NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_menus_path_usable" CHECK (length(btrim("path")) BETWEEN 1 AND 160),
	CONSTRAINT "assistant_menus_keywords_short" CHECK (length("keywords") <= 1000),
	CONSTRAINT "assistant_menus_href_path" CHECK ("href" ~ '^/([^/]|$)' AND "href" !~ '[[:space:]]' AND length("href") <= 300),
	CONSTRAINT "assistant_menus_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
ALTER TABLE "assistant_menus" ADD CONSTRAINT "assistant_menus_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

CREATE TABLE "assistant_lanes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"everything" boolean NOT NULL,
	"menu_ids" uuid[] DEFAULT '{}' NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_lanes_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 60),
	-- One dimension, decided first (CASE, so array_position never meets two); then no NULL element, which IS NULL decides.
	CONSTRAINT "assistant_lanes_menus_list" CHECK (CASE WHEN coalesce(array_ndims("menu_ids"), 1) <> 1 THEN false
		ELSE array_position("menu_ids", NULL) IS NULL AND cardinality("menu_ids") <= 200 END),
	-- "Ask anything" reads every menu, so it ticks none.
	CONSTRAINT "assistant_lanes_everything_alone" CHECK (NOT "everything" OR cardinality("menu_ids") = 0),
	CONSTRAINT "assistant_lanes_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
ALTER TABLE "assistant_lanes" ADD CONSTRAINT "assistant_lanes_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

CREATE TABLE "assistant_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"match" text NOT NULL,
	"menu_id" uuid,
	"opening" text NOT NULL,
	"quick" text[] DEFAULT '{}' NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_pages_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 80),
	-- A pathname: one leading slash, no query, fragment, space, doubled slash or trailing slash ("/" itself is the home page).
	CONSTRAINT "assistant_pages_match_path" CHECK ("match" ~ '^/[^?#[:space:]]*$' AND "match" !~ '//' AND ("match" = '/' OR "match" !~ '/$')
		AND length("match") <= 300),
	CONSTRAINT "assistant_pages_opening_usable" CHECK (length(btrim("opening")) BETWEEN 1 AND 1000),
	-- One dimension decided first; none is fine; else no NULL, at most ten, each one line of 1 to 200 characters with words.
	CONSTRAINT "assistant_pages_quick_list" CHECK (CASE WHEN coalesce(array_ndims("quick"), 1) <> 1 THEN false
		WHEN cardinality("quick") = 0 THEN true
		ELSE array_position("quick", NULL) IS NULL AND cardinality("quick") <= 10
			AND array_to_string("quick", '') !~ '[[:cntrl:]]'
			AND array_to_string("quick", chr(10)) !~ '(?n)^[[:space:]]*$'
			AND array_to_string("quick", chr(10)) !~ '(?n)^.{201}' END),
	CONSTRAINT "assistant_pages_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
-- Deleting a menu empties the page's menu: the page stays, with no menu, as in his file.
ALTER TABLE "assistant_pages" ADD CONSTRAINT "assistant_pages_menu_id_fk" FOREIGN KEY ("menu_id") REFERENCES "assistant_menus"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_pages" ADD CONSTRAINT "assistant_pages_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One opening per pathname, so "the longest match wins" always names one page.
CREATE UNIQUE INDEX "assistant_pages_match_once" ON "assistant_pages" ("match");--> statement-breakpoint

CREATE TABLE "assistant_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"everywhere" boolean NOT NULL,
	"menu_ids" uuid[] DEFAULT '{}' NOT NULL,
	"status" text NOT NULL,
	"bytes" integer NOT NULL,
	"source" text,
	"body" text DEFAULT '' NOT NULL,
	"passages" text[] DEFAULT '{}' NOT NULL,
	-- A PDF's: the page of each passage, one for one with `passages`. NULL for an item that names no pages. No default:
	-- the one writer that has pages (app.cms_assistant_item_add) says so, and a writer that does not leaves it NULL.
	"passage_pages" integer[],
	-- A file's, as read: lines left out for repeating down its pages, and passages left out for repeating an earlier one.
	"cleaned_lines" integer,
	"cleaned_passages" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_items_title_usable" CHECK (length(btrim("title")) BETWEEN 1 AND 200),
	CONSTRAINT "assistant_items_kind_valid" CHECK ("kind" IN ('note', 'pdf', 'word', 'txt')),
	CONSTRAINT "assistant_items_status_valid" CHECK ("status" IN ('indexed', 'no_text', 'unreadable')),
	CONSTRAINT "assistant_items_places_list" CHECK (CASE WHEN coalesce(array_ndims("menu_ids"), 1) <> 1 THEN false
		ELSE array_position("menu_ids", NULL) IS NULL AND cardinality("menu_ids") <= 200 END),
	-- "All places" goes alone: everywhere ticks no menu.
	CONSTRAINT "assistant_items_everywhere_alone" CHECK (NOT "everywhere" OR cardinality("menu_ids") = 0),
	-- A note's size or a file's, 5 MB at most.
	CONSTRAINT "assistant_items_bytes_range" CHECK ("bytes" BETWEEN 0 AND 5242880),
	-- NULL (an admin added it) is its own arm; an app guide is a note, `guide:<page key>`.
	CONSTRAINT "assistant_items_source_shape" CHECK ("source" IS NULL OR ("kind" = 'note' AND "source" ~ '^guide:[a-z0-9][a-z0-9-]{0,79}$')),
	CONSTRAINT "assistant_items_body_bounded" CHECK (length("body") <= 500000),
	-- Searched exactly when it has passages, and then it has words.
	CONSTRAINT "assistant_items_passages_iff_indexed" CHECK (("status" = 'indexed') = (cardinality("passages") > 0)
		AND ("status" <> 'indexed' OR btrim("body") <> '')),
	-- One dimension decided first; no NULL element; each passage one line with words (split collapses whitespace).
	CONSTRAINT "assistant_items_passages_list" CHECK (CASE WHEN coalesce(array_ndims("passages"), 1) <> 1 THEN false
		WHEN cardinality("passages") = 0 THEN true
		ELSE array_position("passages", NULL) IS NULL AND cardinality("passages") <= 50000
			AND strpos(array_to_string("passages", ''), chr(10)) = 0 AND strpos(array_to_string("passages", ''), chr(13)) = 0
			AND array_to_string("passages", chr(10)) !~ '(?n)^[[:space:]]*$' END),
	-- A searched PDF names the page of every passage, and nothing else names any. The NULL case is decided first; then
	-- one dimension; then a page for each passage, none NULL (array_position is never UNKNOWN), each from 1.
	CONSTRAINT "assistant_items_pages_iff_pdf" CHECK (CASE WHEN "passage_pages" IS NULL THEN NOT ("kind" = 'pdf' AND "status" = 'indexed')
		WHEN coalesce(array_ndims("passage_pages"), 1) <> 1 THEN false
		ELSE "kind" = 'pdf' AND "status" = 'indexed' AND cardinality("passage_pages") = cardinality("passages")
			AND array_position("passage_pages", NULL) IS NULL AND 1 <= ALL ("passage_pages") END),
	-- Every searched file says what was left out of it, both counts or neither, never below 0; a note and a file with no
	-- text say nothing. The NULL case is decided first, so neither count is compared while it is NULL.
	CONSTRAINT "assistant_items_cleaned_iff_file" CHECK (CASE WHEN "cleaned_lines" IS NULL OR "cleaned_passages" IS NULL
			THEN "cleaned_lines" IS NULL AND "cleaned_passages" IS NULL AND NOT ("kind" IN ('pdf', 'word', 'txt') AND "status" = 'indexed')
		ELSE "kind" IN ('pdf', 'word', 'txt') AND "status" = 'indexed' AND "cleaned_lines" >= 0 AND "cleaned_passages" >= 0 END)
);--> statement-breakpoint
-- A project with items cannot go (sir's "Move or remove its items first").
ALTER TABLE "assistant_items" ADD CONSTRAINT "assistant_items_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "assistant_projects"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "assistant_items" ADD CONSTRAINT "assistant_items_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- Importing the app's guides again finds each by its source.
CREATE UNIQUE INDEX "assistant_items_source_once" ON "assistant_items" ("source") WHERE "source" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "assistant_items_library" ON "assistant_items" ("project_id", "created_at" DESC);--> statement-breakpoint

-- Functions only: each policy compares a column that never holds an organisation's id, so the application role sees no row.
ALTER TABLE "assistant_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_settings_functions_only" ON "assistant_settings" FOR SELECT USING ("key" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_projects" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_projects" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_projects_functions_only" ON "assistant_projects" FOR SELECT USING ("name" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_menus" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_menus" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_menus_functions_only" ON "assistant_menus" FOR SELECT USING ("href" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_lanes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_lanes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_lanes_functions_only" ON "assistant_lanes" FOR SELECT USING ("name" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_pages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_pages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_pages_functions_only" ON "assistant_pages" FOR SELECT USING ("match" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_items_functions_only" ON "assistant_items" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint

-- ── his seeds ──
-- Tab 06 Basics and tab 05's lines, his words. The contact page is this app's Consult us (/consult).
INSERT INTO "assistant_settings" ("key", "bot", "idle_seconds", "contact_href", "max_file_mb", "topic_words", "on_site", "messages") VALUES (
  'assistant', 'Costume assistant', 8, '/consult', 5,
  'costume dress outfit wear garment design designer cloth clothes colour color film movie theatre stage character period', true,
  jsonb_build_object(
    'greet', 'Hi! I am {bot}. What are you working on today?',
    'notfound', 'I could not find this in our material. Try other words, or ask our team.',
    'refuse', 'I can only help with costumes, scenes and our products.',
    'visit', 'You could also visit',
    'nudge', 'Do you want to talk to our team, or see a product demo?',
    'confused', 'Not sure where to start? Our team can help, or you can book a demo.',
    'team', 'Talk to our team',
    'demo', 'Book a demo',
    'fileType', 'Only PDF or Word files can be attached.',
    'fileSize', 'This file is over the size limit.',
    'fileOk', 'Got your file. I will read it together with your question.'));--> statement-breakpoint

INSERT INTO "assistant_projects" ("name", "position") VALUES ('CostumeAI Studio', 0);--> statement-breakpoint

-- His nine menus, his paths and keywords, each linked to the page of this app that does what his path names. Then his
-- four lanes and six page openings, each naming its menus by the path seeded in this same statement.
WITH m AS (
  INSERT INTO "assistant_menus" ("path", "keywords", "href", "position") VALUES
    ('Design Studio › Size chart', 'size measurement chart bust waist hip fit small medium large', '/size-universe', 0),
    ('Design Studio › Product glossary', 'glossary meaning term kurta angarkha garment', '/designer/articles?tab=glossary', 1),
    ('Design Studio › Fabrics and prints', 'fabric khadi cotton silk wool linen print', '/components/fabrics', 2),
    ('Design Studio › Moodboards', 'moodboard mood board inspiration palette colour reference', '/moodboards', 3),
    ('Content Studio › Scene Studio', 'scene script scenes character', '/scene', 4),
    ('Content Studio › Scene analysis', 'analysis analyse breakdown needs', '/scene', 5),
    ('Content Studio › Video analysis', 'video movie shot clip tour mapping', '/video-analysis', 6),
    ('Marketplace › Rentals', 'rent rental deposit hire borrow', '/marketplace?mode=rent', 7),
    ('Support › Made to measure', 'tailor stitch measure custom order', '/designer/made-to-measure', 8)
  RETURNING "id", "path"
), l AS (
  INSERT INTO "assistant_lanes" ("name", "everything", "menu_ids", "position")
  SELECT v.name, v.everything,
    ARRAY(SELECT m.id FROM m JOIN unnest(v.paths) WITH ORDINALITY p(path, n) ON p.path = m.path ORDER BY p.n), v.position
  FROM (VALUES
    ('Ask anything', true, ARRAY[]::text[], 0),
    ('Costume ideas', false, ARRAY['Design Studio › Size chart', 'Design Studio › Product glossary', 'Design Studio › Fabrics and prints', 'Design Studio › Moodboards'], 1),
    ('Scene analysis', false, ARRAY['Content Studio › Scene Studio', 'Content Studio › Scene analysis'], 2),
    ('Movie analysis', false, ARRAY['Content Studio › Video analysis'], 3)
  ) v(name, everything, paths, position)
  RETURNING "id"
)
INSERT INTO "assistant_pages" ("name", "match", "menu_id", "opening", "quick", "position")
SELECT v.name, v.match, (SELECT m.id FROM m WHERE m.path = v.menu), v.opening, v.quick, v.position
FROM (VALUES
  ('Home page', '/', NULL,
    'Hi, I am {bot}. Ask me about sizes, fabrics, scenes or our tools. You can attach one PDF or Word file.',
    ARRAY['What measurements fit size M?', 'Where can I rent a costume?', 'What is a kurta?'], 0),
  ('Size chart', '/size-universe', 'Design Studio › Size chart',
    'You are on the size chart. Tell me your measurements and I will find your size.',
    ARRAY['What measurements fit size M?', 'What is size L in UK sizes?'], 1),
  ('Moodboards', '/moodboards', 'Design Studio › Moodboards',
    'Building a moodboard? I can explain how it works or suggest what to add.',
    ARRAY['How do I make a moodboard?', 'What should a moodboard include?'], 2),
  ('Scene Studio', '/scene', 'Content Studio › Scene Studio',
    'You are in Scene Studio. Which scene are you working on?',
    ARRAY['How does scene analysis work?', 'What does a scene breakdown include?'], 3),
  ('Video analysis', '/video-analysis', 'Content Studio › Video analysis',
    'You are on Video analysis. Where are you stuck? I can show you the video tour or explain how it works.',
    ARRAY['Show me the video tour', 'How does video analysis work?'], 4),
  ('Marketplace', '/marketplace', 'Marketplace › Rentals',
    'Looking to rent or buy a costume? Ask me how renting works.',
    ARRAY['Where can I rent a costume?', 'How does the deposit work?'], 5)
) v(name, match, menu, opening, quick, position);--> statement-breakpoint

-- ── what one row reads as ──
CREATE OR REPLACE FUNCTION app.assistant_settings_json(s assistant_settings) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('bot', s.bot, 'idleSeconds', s.idle_seconds, 'contactHref', s.contact_href, 'maxFileMB', s.max_file_mb,
    'topicWords', s.topic_words, 'onSite', s.on_site)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.assistant_menu_json(m assistant_menus) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', m.id, 'path', m.path, 'keywords', m.keywords, 'href', m.href, 'position', m.position)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.assistant_lane_json(l assistant_lanes) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', l.id, 'name', l.name, 'everything', l.everything, 'menuIds', to_jsonb(l.menu_ids), 'position', l.position)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.assistant_page_json(p assistant_pages) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', p.id, 'name', p.name, 'match', p.match, 'menuId', p.menu_id, 'opening', p.opening,
    'quick', to_jsonb(p.quick), 'position', p.position)
$$;--> statement-breakpoint
-- Places as the API speaks them: exactly ["all"], or the menu ids. `cleaned` only for a file that was read (the
-- contract's optional field is absent, not null, for the rest); the CASE never gives NULL, which `||` would spread.
CREATE OR REPLACE FUNCTION app.assistant_item_json(i assistant_items) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', i.id, 'projectId', i.project_id, 'title', i.title, 'kind', i.kind,
    'places', CASE WHEN i.everywhere THEN '["all"]'::jsonb ELSE to_jsonb(i.menu_ids) END,
    'status', i.status, 'bytes', i.bytes, 'passages', cardinality(i.passages), 'source', i.source, 'createdAt', i.created_at)
    || CASE WHEN i.cleaned_lines IS NULL OR i.cleaned_passages IS NULL THEN '{}'::jsonb
      ELSE jsonb_build_object('cleaned', jsonb_build_object('repeatedLines', i.cleaned_lines, 'duplicatePassages', i.cleaned_passages)) END
$$;--> statement-breakpoint

-- ── for anyone's chat (the API calls it with no session): everything the engine reads, in ONE snapshot ──
-- The project asked for, or the first by position; `projectId` is NULL for an id that is not a project, with no items.
-- `p_items` false leaves the library out: the chat corner's config is read on every page and needs none of it.
-- `stocked` is read either way: whether the project read has an item searched (indexed, with a passage). The corner
-- asks with no project, so it is the first project's library it would answer from, and an item in another project is
-- never searched for it. The corner is the assistant only while this is true (apps/api/src/assistant/config.ts); a
-- library with nothing to search could only say "not found". No project read (NULL) is decided first: not stocked.
CREATE OR REPLACE FUNCTION app.assistant_snapshot(p_project uuid, p_items boolean) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_project uuid;
BEGIN
  IF p_project IS NULL THEN
    SELECT p.id INTO v_project FROM assistant_projects p ORDER BY p.position, p.id LIMIT 1;
  ELSE
    SELECT p.id INTO v_project FROM assistant_projects p WHERE p.id = p_project;
  END IF;
  RETURN (SELECT jsonb_build_object(
    'settings', app.assistant_settings_json(s),
    'messages', s.messages,
    'menus', coalesce((SELECT jsonb_agg(app.assistant_menu_json(m) ORDER BY m.position, m.id) FROM assistant_menus m), '[]'::jsonb),
    'lanes', coalesce((SELECT jsonb_agg(app.assistant_lane_json(l) ORDER BY l.position, l.id) FROM assistant_lanes l), '[]'::jsonb),
    'pages', coalesce((SELECT jsonb_agg(app.assistant_page_json(p) ORDER BY p.position, p.id) FROM assistant_pages p), '[]'::jsonb),
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'position', p.position) ORDER BY p.position, p.id)
      FROM assistant_projects p), '[]'::jsonb),
    'projectId', v_project,
    'stocked', v_project IS NOT NULL AND EXISTS (SELECT 1 FROM assistant_items i
      WHERE i.project_id = v_project AND i.status = 'indexed' AND cardinality(i.passages) > 0),
    -- Newest first, as his "Add" puts a new item at the top: equal scores keep this order.
    -- `pages` is null for an item that names none, else one page for each passage (assistant_items_pages_iff_pdf).
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'projectId', i.project_id, 'title', i.title,
        'places', CASE WHEN i.everywhere THEN '["all"]'::jsonb ELSE to_jsonb(i.menu_ids) END, 'passages', to_jsonb(i.passages),
        'pages', to_jsonb(i.passage_pages))
        ORDER BY i.created_at DESC, i.id)
      FROM assistant_items i WHERE p_items AND i.project_id = v_project AND i.status = 'indexed'), '[]'::jsonb))
    FROM assistant_settings s WHERE s.key = 'assistant');
END;
$$;--> statement-breakpoint

-- ── his admin tabs ──
-- `corner` is the chat corner's own reading, from the same snapshot the corner's config is made from (asked with no
-- project, as the corner asks): the project it answers from and whether an item there is searched. Read from there
-- rather than written again, so what the admin is told and what the corner does cannot disagree.
CREATE OR REPLACE FUNCTION app.cms_assistant() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_corner jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  v_corner := app.assistant_snapshot(NULL, false);
  RETURN (SELECT jsonb_build_object(
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
        'items', (SELECT count(*) FROM assistant_items i WHERE i.project_id = p.id)) ORDER BY p.position, p.id)
      FROM assistant_projects p), '[]'::jsonb),
    'menus', coalesce((SELECT jsonb_agg(app.assistant_menu_json(m) ORDER BY m.position, m.id) FROM assistant_menus m), '[]'::jsonb),
    'lanes', coalesce((SELECT jsonb_agg(app.assistant_lane_json(l) ORDER BY l.position, l.id) FROM assistant_lanes l), '[]'::jsonb),
    'pages', coalesce((SELECT jsonb_agg(app.assistant_page_json(p) ORDER BY p.position, p.id) FROM assistant_pages p), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(app.assistant_item_json(i) ORDER BY i.created_at DESC, i.id) FROM assistant_items i), '[]'::jsonb),
    'messages', s.messages,
    'settings', app.assistant_settings_json(s),
    'corner', jsonb_build_object('projectId', v_corner -> 'projectId', 'stocked', v_corner -> 'stocked'))
    FROM assistant_settings s WHERE s.key = 'assistant');
END;
$$;--> statement-breakpoint

-- Tab 06 Basics and tab 05's lines, saved together. Every one of his eleven lines, each with words.
CREATE OR REPLACE FUNCTION app.cms_assistant_settings_save(p_bot text, p_idle integer, p_contact text, p_max_mb integer, p_topic text,
  p_on_site boolean, p_messages jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_bot text := btrim(coalesce(p_bot, '')); v_contact text := btrim(coalesce(p_contact, ''));
  v_topic text := btrim(regexp_replace(coalesce(p_topic, ''), '[[:space:]]+', ' ', 'g')); v_before jsonb; v_changed text[]; k text; v jsonb;
  v_keys text[] := ARRAY['greet', 'notfound', 'refuse', 'visit', 'nudge', 'confused', 'team', 'demo', 'fileOk', 'fileType', 'fileSize'];
  v_names text[] := ARRAY['Reply to "hi"', 'Nothing found', 'Off topic', 'Label above the menu links', 'After silence',
    'When the customer is confused, or two searches find nothing', 'Button: team', 'Button: demo', 'File accepted', 'Wrong file type', 'File too big'];
BEGIN
  IF v_bot = '' OR length(v_bot) > 60 THEN RAISE EXCEPTION 'Give the bot a name, 60 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_idle IS NULL OR p_idle NOT BETWEEN 3 AND 600 THEN
    RAISE EXCEPTION 'Seconds of silence is a whole number from 3 to 600.' USING ERRCODE = '22023';
  END IF;
  IF v_contact !~ '^/([^/]|$)' OR v_contact ~ '[[:space:]]' OR length(v_contact) > 300 THEN
    RAISE EXCEPTION 'The contact page is an address in this app that starts with /, such as /consult.' USING ERRCODE = '22023';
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
    INTO v_before, v_changed FROM assistant_settings s WHERE s.key = 'assistant' FOR UPDATE;
  UPDATE assistant_settings SET bot = v_bot, idle_seconds = p_idle, contact_href = v_contact, max_file_mb = p_max_mb, topic_words = v_topic,
    on_site = p_on_site, messages = (SELECT jsonb_object_agg(x, btrim(p_messages ->> x)) FROM unnest(v_keys) x),
    updated_by = v_admin, updated_at = now()
  WHERE key = 'assistant';
  PERFORM app.cms_audit(v_admin, 'assistant.settings_save', 'assistant', 'settings', NULL, v_before,
    (SELECT app.assistant_settings_json(s) || jsonb_build_object('messagesChanged', to_jsonb(v_changed)) FROM assistant_settings s WHERE s.key = 'assistant'));
END;
$$;--> statement-breakpoint

-- Menu ids as the API sends them: each a menu now, each once, in the order given. The menus are locked FOR SHARE, so
-- none can be deleted between this check and the write that names it (the delete waits, then takes it off that row).
CREATE OR REPLACE FUNCTION app.assistant_menu_ids(p_ids text[]) RETURNS uuid[]
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ids uuid[]; v_found integer;
BEGIN
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN RETURN '{}'::uuid[]; END IF;
  IF coalesce(array_ndims(p_ids), 1) <> 1 OR EXISTS (SELECT 1 FROM unnest(p_ids) x WHERE x IS NULL
      OR x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'A place is a menu, or All places.' USING ERRCODE = '22023';
  END IF;
  v_ids := ARRAY(SELECT x::uuid FROM unnest(p_ids) WITH ORDINALITY u(x, n) GROUP BY x::uuid ORDER BY min(n));
  SELECT count(*) INTO v_found FROM (SELECT m.id FROM assistant_menus m WHERE m.id = ANY (v_ids) FOR SHARE) s;
  IF v_found <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'A menu you ticked is no longer there. Reload the page and tick again.' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_ids;
END;
$$;--> statement-breakpoint

-- Where an item belongs: exactly ['all'] (everywhere), or at least one menu.
CREATE OR REPLACE FUNCTION app.assistant_places(p_places text[], OUT everywhere boolean, OUT menu_ids uuid[])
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
  menu_ids := app.assistant_menu_ids(p_places);
END;
$$;--> statement-breakpoint

-- Tab 03: add a menu (p_id NULL) or change one.
CREATE OR REPLACE FUNCTION app.cms_assistant_menu_save(p_id uuid, p_path text, p_keywords text, p_href text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_path text := btrim(coalesce(p_path, ''));
  v_kw text := btrim(regexp_replace(coalesce(p_keywords, ''), '[[:space:]]+', ' ', 'g')); v_href text := btrim(coalesce(p_href, ''));
  v_before jsonb; m assistant_menus;
BEGIN
  IF v_path = '' OR length(v_path) > 160 THEN
    RAISE EXCEPTION 'Type the menu path, such as Design Studio › Components (160 characters at most).' USING ERRCODE = '22023';
  END IF;
  IF length(v_kw) > 1000 THEN RAISE EXCEPTION 'Keywords are 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_href !~ '^/([^/]|$)' OR v_href ~ '[[:space:]]' OR length(v_href) > 300 THEN
    RAISE EXCEPTION 'The link is an address in this app that starts with /, such as /scene.' USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_menus (path, keywords, href, position, updated_by)
    VALUES (v_path, v_kw, v_href, coalesce((SELECT max(x.position) + 1 FROM assistant_menus x), 0), v_admin)
    RETURNING * INTO m;
    PERFORM app.cms_audit(v_admin, 'assistant.menu_add', 'assistant', m.id::text, NULL, NULL, app.assistant_menu_json(m));
  ELSE
    SELECT app.assistant_menu_json(x) INTO v_before FROM assistant_menus x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu.' USING ERRCODE = 'P0002'; END IF;
    UPDATE assistant_menus SET path = v_path, keywords = v_kw, href = v_href, updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO m;
    PERFORM app.cms_audit(v_admin, 'assistant.menu_edit', 'assistant', m.id::text, NULL, v_before, app.assistant_menu_json(m));
  END IF;
  RETURN app.assistant_menu_json(m);
END;
$$;--> statement-breakpoint

-- His menu ×: gone, and off every item's places and every lane; a page that belonged to it keeps its opening, with no menu.
CREATE OR REPLACE FUNCTION app.cms_assistant_menu_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_items integer; v_lanes integer; v_pages integer;
BEGIN
  SELECT app.assistant_menu_json(m) INTO v_before FROM assistant_menus m WHERE m.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such menu.' USING ERRCODE = 'P0002'; END IF;
  UPDATE assistant_items SET menu_ids = array_remove(menu_ids, p_id), updated_at = now() WHERE p_id = ANY (menu_ids);
  GET DIAGNOSTICS v_items = ROW_COUNT;
  UPDATE assistant_lanes SET menu_ids = array_remove(menu_ids, p_id), updated_by = v_admin, updated_at = now() WHERE p_id = ANY (menu_ids);
  GET DIAGNOSTICS v_lanes = ROW_COUNT;
  SELECT count(*) INTO v_pages FROM assistant_pages WHERE menu_id = p_id;
  DELETE FROM assistant_menus WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.menu_remove', 'assistant', p_id::text, NULL, v_before,
    jsonb_build_object('items', v_items, 'lanes', v_lanes, 'pages', v_pages));
END;
$$;--> statement-breakpoint

-- Tab 06 Lanes: add (p_id NULL) or change. A lane that reads everything keeps no menus; any other names at least one.
CREATE OR REPLACE FUNCTION app.cms_assistant_lane_save(p_id uuid, p_name text, p_everything boolean, p_menus text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); v_ids uuid[] := '{}'::uuid[];
  v_before jsonb; l assistant_lanes;
BEGIN
  IF v_name = '' OR length(v_name) > 60 THEN RAISE EXCEPTION 'Name the lane, 60 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_everything IS NULL THEN RAISE EXCEPTION 'Say whether the lane reads everything.' USING ERRCODE = '22023'; END IF;
  IF NOT p_everything THEN
    v_ids := app.assistant_menu_ids(p_menus);
    IF cardinality(v_ids) = 0 THEN
      RAISE EXCEPTION 'Tick at least one menu for this lane, or let it read everything.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_lanes (name, everything, menu_ids, position, updated_by)
    VALUES (v_name, p_everything, v_ids, coalesce((SELECT max(x.position) + 1 FROM assistant_lanes x), 0), v_admin)
    RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.lane_add', 'assistant', l.id::text, NULL, NULL, app.assistant_lane_json(l));
  ELSE
    SELECT app.assistant_lane_json(x) INTO v_before FROM assistant_lanes x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lane.' USING ERRCODE = 'P0002'; END IF;
    UPDATE assistant_lanes SET name = v_name, everything = p_everything, menu_ids = v_ids, updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.lane_edit', 'assistant', l.id::text, NULL, v_before, app.assistant_lane_json(l));
  END IF;
  RETURN app.assistant_lane_json(l);
END;
$$;--> statement-breakpoint

-- His "Keep at least one lane": 55000, which the API answers 409. Every lane is locked first, so two removals cannot both pass.
CREATE OR REPLACE FUNCTION app.cms_assistant_lane_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  PERFORM 1 FROM assistant_lanes FOR UPDATE;
  SELECT app.assistant_lane_json(l) INTO v_before FROM assistant_lanes l WHERE l.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lane.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_lanes) <= 1 THEN RAISE EXCEPTION 'Keep at least one lane.' USING ERRCODE = '55000'; END IF;
  DELETE FROM assistant_lanes WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.lane_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- Tab 04: add (p_id NULL) or change a page opening. `match` is a pathname; a trailing slash is dropped.
CREATE OR REPLACE FUNCTION app.cms_assistant_page_save(p_id uuid, p_name text, p_match text, p_menu uuid, p_opening text, p_quick text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, ''));
  v_match text := regexp_replace(btrim(coalesce(p_match, '')), '/+$', ''); v_opening text := btrim(coalesce(p_opening, ''));
  v_quick text[]; v_before jsonb; p assistant_pages;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Name the page, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_match = '' AND btrim(coalesce(p_match, '')) LIKE '/%' THEN v_match := '/'; END IF;
  IF v_match !~ '^/[^?#[:space:]]*$' OR v_match ~ '//' OR length(v_match) > 300 THEN
    RAISE EXCEPTION 'The page is a path in this app that starts with /, such as /scene, with no ? or #.' USING ERRCODE = '22023';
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
    PERFORM 1 FROM assistant_menus WHERE id = p_menu FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That menu is no longer there. Reload the page and pick again.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM assistant_pages x WHERE x.match = v_match AND x.id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Another page already opens on %.', v_match USING ERRCODE = '55000';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_pages (name, match, menu_id, opening, quick, position, updated_by)
    VALUES (v_name, v_match, p_menu, v_opening, v_quick, coalesce((SELECT max(x.position) + 1 FROM assistant_pages x), 0), v_admin)
    RETURNING * INTO p;
    PERFORM app.cms_audit(v_admin, 'assistant.page_add', 'assistant', p.id::text, NULL, NULL, app.assistant_page_json(p));
  ELSE
    SELECT app.assistant_page_json(x) INTO v_before FROM assistant_pages x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
    UPDATE assistant_pages SET name = v_name, match = v_match, menu_id = p_menu, opening = v_opening, quick = v_quick,
      updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO p;
    PERFORM app.cms_audit(v_admin, 'assistant.page_edit', 'assistant', p.id::text, NULL, v_before, app.assistant_page_json(p));
  END IF;
  RETURN app.assistant_page_json(p);
END;
$$;--> statement-breakpoint

-- His "Keep at least one page".
CREATE OR REPLACE FUNCTION app.cms_assistant_page_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  PERFORM 1 FROM assistant_pages FOR UPDATE;
  SELECT app.assistant_page_json(p) INTO v_before FROM assistant_pages p WHERE p.id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such page.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_pages) <= 1 THEN RAISE EXCEPTION 'Keep at least one page.' USING ERRCODE = '55000'; END IF;
  DELETE FROM assistant_pages WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.page_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- Tab 06 Projects.
CREATE OR REPLACE FUNCTION app.cms_assistant_project_add(p_name text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text := btrim(coalesce(p_name, '')); p assistant_projects;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Type a project name, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_projects x WHERE lower(btrim(x.name)) = lower(v_name)) THEN
    RAISE EXCEPTION 'That project exists.' USING ERRCODE = '55000';
  END IF;
  INSERT INTO assistant_projects (name, position) VALUES (v_name, coalesce((SELECT max(x.position) + 1 FROM assistant_projects x), 0))
  RETURNING * INTO p;
  PERFORM app.cms_audit(v_admin, 'assistant.project_add', 'assistant', p.id::text, NULL, NULL, jsonb_build_object('name', p.name));
  RETURN jsonb_build_object('id', p.id, 'name', p.name, 'items', 0);
END;
$$;--> statement-breakpoint

-- His "Move or remove its items first", and the first project stays (every item needs one).
CREATE OR REPLACE FUNCTION app.cms_assistant_project_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_name text;
BEGIN
  PERFORM 1 FROM assistant_projects FOR UPDATE;
  SELECT name INTO v_name FROM assistant_projects WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM assistant_projects) <= 1 THEN RAISE EXCEPTION 'Keep at least one project.' USING ERRCODE = '55000'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_items WHERE project_id = p_id) THEN
    RAISE EXCEPTION 'Move or remove its items first.' USING ERRCODE = '55000';
  END IF;
  DELETE FROM assistant_projects WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.project_remove', 'assistant', p_id::text, NULL, jsonb_build_object('name', v_name), NULL);
END;
$$;--> statement-breakpoint

-- Tab 02: a note or a file's text, read by the API and cut into passages there (engine.ts `split`), kept here once.
-- `p_pages` a PDF's page for each passage, NULL for anything else; `p_cleaned_*` a read file's counts of what was left
-- out (files.ts readFile), NULL for a note. assistant_items_pages_iff_pdf and _cleaned_iff_file refuse any other mix.
CREATE OR REPLACE FUNCTION app.cms_assistant_item_add(p_project uuid, p_title text, p_kind text, p_places text[], p_status text,
  p_bytes integer, p_body text, p_passages text[], p_pages integer[], p_cleaned_lines integer, p_cleaned_passages integer) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_title text := btrim(coalesce(p_title, '')); v_all boolean; v_ids uuid[];
  i assistant_items;
BEGIN
  PERFORM 1 FROM assistant_projects WHERE id = p_project FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  IF v_title = '' OR length(v_title) > 200 THEN RAISE EXCEPTION 'Give it a title, 200 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('note', 'pdf', 'word', 'txt') THEN RAISE EXCEPTION 'A note, a PDF, a Word file or a .txt file.' USING ERRCODE = '22023'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('indexed', 'no_text', 'unreadable') THEN RAISE EXCEPTION 'That is not a status.' USING ERRCODE = '22023'; END IF;
  IF p_bytes IS NULL OR p_bytes NOT BETWEEN 0 AND 5242880 THEN RAISE EXCEPTION 'A file is 5 MB at most.' USING ERRCODE = '22023'; END IF;
  SELECT x.everywhere, x.menu_ids INTO v_all, v_ids FROM app.assistant_places(p_places) x;
  INSERT INTO assistant_items (project_id, title, kind, everywhere, menu_ids, status, bytes, body, passages, passage_pages,
    cleaned_lines, cleaned_passages, created_by)
  VALUES (p_project, v_title, p_kind, v_all, v_ids, p_status, p_bytes, coalesce(p_body, ''), coalesce(p_passages, '{}'::text[]), p_pages,
    p_cleaned_lines, p_cleaned_passages, v_admin)
  RETURNING * INTO i;
  PERFORM app.cms_audit(v_admin, 'assistant.item_add', 'assistant', i.id::text, NULL, NULL,
    jsonb_build_object('title', i.title, 'kind', i.kind, 'status', i.status, 'bytes', i.bytes, 'passages', cardinality(i.passages),
      'projectId', i.project_id, 'places', app.assistant_item_json(i) -> 'places'));
  RETURN app.assistant_item_json(i);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_assistant_item(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  SELECT app.assistant_item_json(i) || jsonb_build_object('text', i.body) INTO v FROM assistant_items i WHERE i.id = p_id;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- His "Move here": new places, a new project, or both, with no new upload. NULL leaves that one as it is.
CREATE OR REPLACE FUNCTION app.cms_assistant_item_move(p_id uuid, p_project uuid, p_places text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb; v_all boolean; v_ids uuid[]; i assistant_items;
BEGIN
  SELECT * INTO i FROM assistant_items WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  IF p_project IS NULL AND p_places IS NULL THEN RAISE EXCEPTION 'Say the project, the places, or both.' USING ERRCODE = '22023'; END IF;
  v_before := jsonb_build_object('projectId', i.project_id, 'places', app.assistant_item_json(i) -> 'places');
  IF p_project IS NOT NULL THEN
    PERFORM 1 FROM assistant_projects WHERE id = p_project FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such project.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF p_places IS NOT NULL THEN
    SELECT x.everywhere, x.menu_ids INTO v_all, v_ids FROM app.assistant_places(p_places) x;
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

CREATE OR REPLACE FUNCTION app.cms_assistant_item_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('title', i.title, 'kind', i.kind, 'source', i.source, 'projectId', i.project_id) INTO v_before
  FROM assistant_items i WHERE i.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM assistant_items WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.item_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- The app's own help as notes (the API builds them from its guides), found again by `source`: a new one is added to the
-- first project, under every menu whose link is that page's address (else All places); one already there has its title
-- and text brought up to date and keeps the places and project an admin gave it. Nothing changed, nothing audited.
CREATE OR REPLACE FUNCTION app.cms_assistant_guides_import(p_notes jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_project uuid; n jsonb; v_old assistant_items; v_ids uuid[]; v_id uuid;
  v_passages text[]; v_source text; v_title text; v_body text; v_added integer := 0; v_updated integer := 0;
BEGIN
  IF p_notes IS NULL OR jsonb_typeof(p_notes) <> 'array' THEN RAISE EXCEPTION 'Send the guides as a list.' USING ERRCODE = '22023'; END IF;
  SELECT p.id INTO v_project FROM assistant_projects p ORDER BY p.position, p.id LIMIT 1 FOR SHARE;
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
      FOR v_id IN SELECT m.id FROM assistant_menus m WHERE m.href = n ->> 'href' ORDER BY m.position, m.id FOR SHARE LOOP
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

-- ── a team member reaches it through a section of its own (0209), in the Site group after his four ──
INSERT INTO "cms_sections" ("key", "label", "grp", "position") VALUES ('assistant', 'Assistant', 'Site', 104);--> statement-breakpoint
INSERT INTO "cms_section_routes" ("section", "route") VALUES ('assistant', 'cms/assistant');--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_settings_json(assistant_settings)', 'app.assistant_menu_json(assistant_menus)', 'app.assistant_lane_json(assistant_lanes)',
    'app.assistant_page_json(assistant_pages)', 'app.assistant_item_json(assistant_items)', 'app.assistant_menu_ids(text[])',
    'app.assistant_places(text[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_snapshot(uuid, boolean)', 'app.cms_assistant()',
    'app.cms_assistant_settings_save(text, integer, text, integer, text, boolean, jsonb)',
    'app.cms_assistant_menu_save(uuid, text, text, text)', 'app.cms_assistant_menu_delete(uuid)',
    'app.cms_assistant_lane_save(uuid, text, boolean, text[])', 'app.cms_assistant_lane_delete(uuid)',
    'app.cms_assistant_page_save(uuid, text, text, uuid, text, text[])', 'app.cms_assistant_page_delete(uuid)',
    'app.cms_assistant_project_add(text)', 'app.cms_assistant_project_delete(uuid)',
    'app.cms_assistant_item_add(uuid, text, text, text[], text, integer, text, text[], integer[], integer, integer)', 'app.cms_assistant_item(uuid)',
    'app.cms_assistant_item_move(uuid, uuid, text[])', 'app.cms_assistant_item_delete(uuid)',
    'app.cms_assistant_guides_import(jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
