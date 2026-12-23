-- ════════════════════════════════════════════════════════════════════════════
-- 0244 · SAVED CHATS, A VISITOR'S FILES, AND THE LOOK, PER WEBSITE (sir's assistant v2, 22 December 2026).
--
--   assistant_chat_settings   a website's choices: one chat per page or one for the whole website, how many days a
--                             chat is kept, whether a visitor's file works on the page it was added on or on the whole
--                             website, whether answers come from the page first or from the page only, the largest
--                             file a visitor and a signed-in member may add, and the chat's look. No row: the defaults.
--   assistant_chats           one conversation: its website, its owner (a signed-in user OR the sha256 of a visitor's
--                             random id, never both), the page it belongs to ('*' when the website keeps one chat), a
--                             title (the first question), and when it expires
--   assistant_chat_messages   the conversation's lines in order: the visitor's question, and the bot's reply with what
--                             the reply showed (`sources`: its passages, sources and links, as shown)
--   assistant_chat_files      a file a visitor added to a chat: read in the background, page by page, with its progress
--   assistant_chat_chunks     a read file's passages, each with its page, and a full-text vector for the search
--
-- What a page says is NOT kept: the visible text of the page a question was asked on is read for that question only,
-- and only the passages a reply showed are kept, in that reply's `sources`.
--
-- Functions only, as every assistant table: FORCE ROW LEVEL SECURITY and a SELECT policy nothing matches. The public
-- API passes the owner it has established (a session's user, or a visitor id it hashed) to every function, and each
-- function reads and writes that owner's rows alone. The admin's two are app.cms_* functions that start with
-- app.require_cms('Content') and leave one admin_audit row, as 0242's do.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "assistant_chat_settings" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	-- 'page': a chat per page of the website (the page's path); 'site': one chat for the whole website.
	"chats_per" text NOT NULL,
	"keep_days" integer NOT NULL,
	-- 'page': a visitor's file is searched on the page it was added on; 'site': on every page of the website.
	"files_on" text NOT NULL,
	-- 'first': the page's own text first, then the visitor's files and the library; 'only': the page and the visitor's files.
	"answer_from" text NOT NULL,
	"visitor_file_mb" integer NOT NULL,
	"member_file_mb" integer NOT NULL,
	-- The chat's look (app.assistant_look_checked says what it may hold).
	"look" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_chat_settings_chats_per_valid" CHECK ("chats_per" IN ('page', 'site')),
	CONSTRAINT "assistant_chat_settings_keep_days_range" CHECK ("keep_days" BETWEEN 1 AND 365),
	CONSTRAINT "assistant_chat_settings_files_on_valid" CHECK ("files_on" IN ('page', 'site')),
	CONSTRAINT "assistant_chat_settings_answer_from_valid" CHECK ("answer_from" IN ('first', 'only')),
	CONSTRAINT "assistant_chat_settings_file_mb_range" CHECK ("visitor_file_mb" BETWEEN 1 AND 50 AND "member_file_mb" BETWEEN 1 AND 100),
	CONSTRAINT "assistant_chat_settings_look_object" CHECK (jsonb_typeof("look") = 'object')
);--> statement-breakpoint
ALTER TABLE "assistant_chat_settings" ADD CONSTRAINT "assistant_chat_settings_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_chat_settings" ADD CONSTRAINT "assistant_chat_settings_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint

CREATE TABLE "assistant_chats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	-- Exactly one owner: a signed-in user of this app, or a visitor known only by the sha256 of a random id their browser keeps.
	"user_id" uuid,
	"visitor_hash" text,
	-- The page's path, as the API normalises it, or '*' for a website that keeps one chat for every page.
	"page_key" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	-- IS NULL and IS NOT NULL are total, so each arm is TRUE or FALSE, never UNKNOWN.
	CONSTRAINT "assistant_chats_one_owner" CHECK (("user_id" IS NOT NULL AND "visitor_hash" IS NULL) OR ("user_id" IS NULL AND "visitor_hash" IS NOT NULL)),
	-- The NULL case first, as its own arm: a user's chat has no hash.
	CONSTRAINT "assistant_chats_visitor_hash_shape" CHECK ("visitor_hash" IS NULL OR "visitor_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "assistant_chats_page_key_shape" CHECK ("page_key" = '*' OR ("page_key" ~ '^/' AND length("page_key") <= 300)),
	CONSTRAINT "assistant_chats_title_usable" CHECK (length(btrim("title")) BETWEEN 1 AND 120),
	CONSTRAINT "assistant_chats_expires_later" CHECK ("expires_at" > "created_at")
);--> statement-breakpoint
ALTER TABLE "assistant_chats" ADD CONSTRAINT "assistant_chats_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_chats" ADD CONSTRAINT "assistant_chats_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "assistant_chats_of_user" ON "assistant_chats" ("website_id", "user_id", "updated_at" DESC) WHERE "user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "assistant_chats_of_visitor" ON "assistant_chats" ("website_id", "visitor_hash", "updated_at" DESC) WHERE "visitor_hash" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "assistant_chats_expiry" ON "assistant_chats" ("expires_at");--> statement-breakpoint

CREATE TABLE "assistant_chat_messages" (
	"chat_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"role" text NOT NULL,
	"text" text NOT NULL,
	-- A bot's reply: what it showed (its passages, sources and links). NULL for the visitor's own line.
	"sources" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_chat_messages_pkey" PRIMARY KEY ("chat_id", "position"),
	CONSTRAINT "assistant_chat_messages_position_valid" CHECK ("position" BETWEEN 0 AND 100000),
	CONSTRAINT "assistant_chat_messages_role_valid" CHECK ("role" IN ('visitor', 'bot')),
	CONSTRAINT "assistant_chat_messages_text_bounded" CHECK (length("text") <= 60000),
	-- `role` is NOT NULL; `sources IS NULL` / `IS NOT NULL` are total, and jsonb_typeof is read only past IS NOT NULL.
	CONSTRAINT "assistant_chat_messages_sources_iff_bot" CHECK (("role" = 'visitor' AND "sources" IS NULL)
		OR ("role" = 'bot' AND "sources" IS NOT NULL AND jsonb_typeof("sources") = 'object'))
);--> statement-breakpoint
ALTER TABLE "assistant_chat_messages" ADD CONSTRAINT "assistant_chat_messages_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "assistant_chats"("id") ON DELETE cascade;--> statement-breakpoint

CREATE TABLE "assistant_chat_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"chat_id" uuid NOT NULL,
	-- The page it was added on (its normalised path): with `files_on` 'page', only that page's questions search it.
	"page_key" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	-- The size the browser declared; the API checks the stored object against the limit before it reads a page.
	"bytes" bigint NOT NULL,
	"storage_key" text NOT NULL,
	-- waiting: not uploaded yet; reading: in the background; ready: searchable; failed: with `reason`.
	"status" text NOT NULL,
	"reason" text,
	"pages_done" integer NOT NULL,
	"pages_total" integer,
	"passages" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_chat_files_page_key_shape" CHECK ("page_key" ~ '^/' AND length("page_key") <= 300),
	CONSTRAINT "assistant_chat_files_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 255),
	CONSTRAINT "assistant_chat_files_kind_valid" CHECK ("kind" IN ('pdf', 'word', 'txt')),
	CONSTRAINT "assistant_chat_files_bytes_range" CHECK ("bytes" BETWEEN 1 AND 104857600),
	CONSTRAINT "assistant_chat_files_storage_key_shape" CHECK ("storage_key" ~ '^assistant-chats/[0-9a-f-]{36}/[0-9a-f-]{36}$'),
	CONSTRAINT "assistant_chat_files_status_valid" CHECK ("status" IN ('waiting', 'reading', 'ready', 'failed')),
	-- `status` is NOT NULL; the reason's NULL case is decided by IS NULL / IS NOT NULL before its length is read.
	CONSTRAINT "assistant_chat_files_reason_iff_failed" CHECK (("status" = 'failed' AND "reason" IS NOT NULL AND length(btrim("reason")) BETWEEN 1 AND 500)
		OR ("status" <> 'failed' AND "reason" IS NULL)),
	-- The NULL case first: no total known yet, any count from 0.
	CONSTRAINT "assistant_chat_files_pages_counted" CHECK ("pages_done" >= 0 AND ("pages_total" IS NULL OR "pages_done" <= "pages_total")),
	CONSTRAINT "assistant_chat_files_passages_counted" CHECK ("passages" >= 0)
);--> statement-breakpoint
ALTER TABLE "assistant_chat_files" ADD CONSTRAINT "assistant_chat_files_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "assistant_chats"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "assistant_chat_files_of_chat" ON "assistant_chat_files" ("chat_id", "created_at");--> statement-breakpoint
CREATE INDEX "assistant_chat_files_reading" ON "assistant_chat_files" ("status") WHERE "status" = 'reading';--> statement-breakpoint

CREATE TABLE "assistant_chat_chunks" (
	"file_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"page_no" integer NOT NULL,
	"text" text NOT NULL,
	-- The 'simple' configuration: no stemming and no stop words, so a word is found as it is written, in any language
	-- Postgres splits into words. The API asks with prefixes of the question's own words.
	"tsv" tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, "text")) STORED,
	CONSTRAINT "assistant_chat_chunks_pkey" PRIMARY KEY ("file_id", "position"),
	CONSTRAINT "assistant_chat_chunks_position_valid" CHECK ("position" >= 0),
	CONSTRAINT "assistant_chat_chunks_page_valid" CHECK ("page_no" >= 1),
	CONSTRAINT "assistant_chat_chunks_text_usable" CHECK (length(btrim("text")) BETWEEN 1 AND 4000)
);--> statement-breakpoint
ALTER TABLE "assistant_chat_chunks" ADD CONSTRAINT "assistant_chat_chunks_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "assistant_chat_files"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "assistant_chat_chunks_tsv" ON "assistant_chat_chunks" USING gin ("tsv");--> statement-breakpoint

-- ── functions only ──
ALTER TABLE "assistant_chat_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chat_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_chat_settings_functions_only" ON "assistant_chat_settings" FOR SELECT USING ("chats_per" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_chats" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chats" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_chats_functions_only" ON "assistant_chats" FOR SELECT USING ("page_key" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_chat_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chat_messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_chat_messages_functions_only" ON "assistant_chat_messages" FOR SELECT USING ("role" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_chat_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chat_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_chat_files_functions_only" ON "assistant_chat_files" FOR SELECT USING ("storage_key" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "assistant_chat_chunks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chat_chunks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_chat_chunks_functions_only" ON "assistant_chat_chunks" FOR SELECT USING ("text" = app.current_org()::text);--> statement-breakpoint

-- ── a website's choices ──
-- The defaults, for a website with no row; the same values the admin's card starts from.
CREATE OR REPLACE FUNCTION app.assistant_chat_prefs(p_website uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'chatsPer', coalesce(s.chats_per, 'page'), 'keepDays', coalesce(s.keep_days, 30), 'filesOn', coalesce(s.files_on, 'page'),
    'answerFrom', coalesce(s.answer_from, 'first'), 'visitorFileMB', coalesce(s.visitor_file_mb, 5), 'memberFileMB', coalesce(s.member_file_mb, 50),
    'look', coalesce(s.look, '{}'::jsonb))
  FROM (SELECT 1) one LEFT JOIN assistant_chat_settings s ON s.website_id = p_website
$$;--> statement-breakpoint

-- A look as the admin sends it, checked key by key; raises in words for anything else. Every key may be left out.
CREATE OR REPLACE FUNCTION app.assistant_look_checked(p jsonb) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE k text; v_out jsonb := '{}'::jsonb;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Send the look as its settings.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (ARRAY['accent', 'font', 'corners', 'side', 'theme', 'useSite'])) THEN
      RAISE EXCEPTION 'The look has no setting called %.', k USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF p ? 'accent' AND jsonb_typeof(p -> 'accent') <> 'null' THEN
    IF jsonb_typeof(p -> 'accent') <> 'string' OR (p ->> 'accent') !~ '^#[0-9a-fA-F]{6}$' THEN
      RAISE EXCEPTION 'The accent colour is a colour such as #9a2a12.' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object('accent', lower(p ->> 'accent'));
  END IF;
  IF p ? 'font' AND jsonb_typeof(p -> 'font') <> 'null' THEN
    IF jsonb_typeof(p -> 'font') <> 'string' OR length(btrim(p ->> 'font')) NOT BETWEEN 1 AND 100 OR (p ->> 'font') !~ '^[A-Za-z0-9 ,''"-]+$' THEN
      RAISE EXCEPTION 'The font is a font name such as Georgia, 100 characters at most.' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object('font', btrim(p ->> 'font'));
  END IF;
  IF p ? 'corners' AND jsonb_typeof(p -> 'corners') <> 'null' THEN
    IF NOT coalesce(p ->> 'corners' IN ('none', 'small', 'round'), false) THEN RAISE EXCEPTION 'Corners are none, small or round.' USING ERRCODE = '22023'; END IF;
    v_out := v_out || jsonb_build_object('corners', p ->> 'corners');
  END IF;
  IF p ? 'side' THEN
    IF NOT coalesce(p ->> 'side' IN ('right', 'left'), false) THEN RAISE EXCEPTION 'The side is right or left.' USING ERRCODE = '22023'; END IF;
    v_out := v_out || jsonb_build_object('side', p ->> 'side');
  END IF;
  IF p ? 'theme' THEN
    IF NOT coalesce(p ->> 'theme' IN ('light', 'dark'), false) THEN RAISE EXCEPTION 'The theme is light or dark.' USING ERRCODE = '22023'; END IF;
    v_out := v_out || jsonb_build_object('theme', p ->> 'theme');
  END IF;
  IF p ? 'useSite' THEN
    IF jsonb_typeof(p -> 'useSite') <> 'boolean' THEN RAISE EXCEPTION 'Say whether to use the website''s own look.' USING ERRCODE = '22023'; END IF;
    v_out := v_out || jsonb_build_object('useSite', (p -> 'useSite')::boolean);
  END IF;
  RETURN v_out;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_assistant_chat_prefs(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN app.assistant_chat_prefs(app.assistant_website_of(p_website));
END;
$$;--> statement-breakpoint

-- Saved whole. A new number of days moves every chat's expiry with it, from its last line.
CREATE OR REPLACE FUNCTION app.cms_assistant_chat_prefs_save(p_website uuid, p_chats_per text, p_keep_days integer, p_files_on text,
  p_answer_from text, p_visitor_mb integer, p_member_mb integer, p_look jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; v_look jsonb;
BEGIN
  IF NOT coalesce(p_chats_per IN ('page', 'site'), false) THEN RAISE EXCEPTION 'Chats are one per page or one for the whole website.' USING ERRCODE = '22023'; END IF;
  IF p_keep_days IS NULL OR p_keep_days NOT BETWEEN 1 AND 365 THEN RAISE EXCEPTION 'Keep chats for 1 to 365 days.' USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(p_files_on IN ('page', 'site'), false) THEN RAISE EXCEPTION 'A visitor''s files work on the page they were added on, or on the whole website.' USING ERRCODE = '22023'; END IF;
  IF NOT coalesce(p_answer_from IN ('first', 'only'), false) THEN RAISE EXCEPTION 'Answers come from this page first, or from this page only.' USING ERRCODE = '22023'; END IF;
  IF p_visitor_mb IS NULL OR p_visitor_mb NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'A visitor''s largest file is 1 to 50 MB.' USING ERRCODE = '22023'; END IF;
  IF p_member_mb IS NULL OR p_member_mb NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'A signed-in member''s largest file is 1 to 100 MB.' USING ERRCODE = '22023'; END IF;
  v_look := app.assistant_look_checked(p_look);
  v_before := app.assistant_chat_prefs(v_website);
  INSERT INTO assistant_chat_settings (website_id, chats_per, keep_days, files_on, answer_from, visitor_file_mb, member_file_mb, look, updated_by, updated_at)
  VALUES (v_website, p_chats_per, p_keep_days, p_files_on, p_answer_from, p_visitor_mb, p_member_mb, v_look, v_admin, now())
  ON CONFLICT (website_id) DO UPDATE SET chats_per = EXCLUDED.chats_per, keep_days = EXCLUDED.keep_days, files_on = EXCLUDED.files_on,
    answer_from = EXCLUDED.answer_from, visitor_file_mb = EXCLUDED.visitor_file_mb, member_file_mb = EXCLUDED.member_file_mb,
    look = EXCLUDED.look, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  IF (v_before ->> 'keepDays')::integer <> p_keep_days THEN
    UPDATE assistant_chats SET expires_at = greatest(updated_at, created_at) + make_interval(days => p_keep_days) WHERE website_id = v_website;
  END IF;
  PERFORM app.cms_audit(v_admin, 'assistant.chats_save', 'assistant_website', v_website::text, NULL, v_before, app.assistant_chat_prefs(v_website));
  RETURN app.assistant_chat_prefs(v_website);
END;
$$;--> statement-breakpoint

-- ── one owner's chats ──
-- Exactly one owner, or a raise: a function never reads "everybody's" because both were left out.
CREATE OR REPLACE FUNCTION app.assistant_chat_owner_checked(p_user uuid, p_visitor text) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF (p_user IS NULL) = (p_visitor IS NULL) THEN RAISE EXCEPTION 'impossible: a chat is asked for with % owners', CASE WHEN p_user IS NULL THEN 'no' ELSE 'two' END; END IF;
  IF p_visitor IS NOT NULL AND p_visitor !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'impossible: a visitor is named by something that is not a sha256'; END IF;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_chat_json(c assistant_chats) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', c.id, 'pageKey', c.page_key, 'title', c.title, 'createdAt', c.created_at, 'updatedAt', c.updated_at, 'expiresAt', c.expires_at)
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_chat_file_json(f assistant_chat_files) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', f.id, 'chatId', f.chat_id, 'pageKey', f.page_key, 'name', f.name, 'kind', f.kind, 'bytes', f.bytes, 'status', f.status,
    'reason', f.reason, 'pagesDone', f.pages_done, 'pagesTotal', f.pages_total, 'passages', f.passages, 'createdAt', f.created_at)
$$;--> statement-breakpoint

-- The owner's chats on a website, newest first; an expired chat is gone even before the cleanup deletes it.
CREATE OR REPLACE FUNCTION app.assistant_chats_of(p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.assistant_chat_owner_checked(p_user, p_visitor);
  RETURN coalesce((SELECT jsonb_agg(app.assistant_chat_json(c) ORDER BY c.updated_at DESC, c.id)
    FROM (SELECT * FROM assistant_chats c WHERE c.website_id = p_website AND c.expires_at > now()
      AND ((p_user IS NOT NULL AND c.user_id = p_user) OR (p_user IS NULL AND c.visitor_hash = p_visitor))
      ORDER BY c.updated_at DESC, c.id LIMIT 200) c), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- The owner's chat, or NULL for a chat that is not theirs, not on this website, expired or gone: all alike.
CREATE OR REPLACE FUNCTION app.assistant_chat_find(p_chat uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS assistant_chats
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats;
BEGIN
  PERFORM app.assistant_chat_owner_checked(p_user, p_visitor);
  SELECT * INTO c FROM assistant_chats x WHERE x.id = p_chat AND x.website_id = p_website AND x.expires_at > now()
    AND ((p_user IS NOT NULL AND x.user_id = p_user) OR (p_user IS NULL AND x.visitor_hash = p_visitor));
  RETURN c;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_chat_start(p_website uuid, p_user uuid, p_visitor text, p_page_key text, p_title text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats; v_days integer := (app.assistant_chat_prefs(p_website) ->> 'keepDays')::integer;
BEGIN
  PERFORM app.assistant_chat_owner_checked(p_user, p_visitor);
  INSERT INTO assistant_chats (website_id, user_id, visitor_hash, page_key, title, expires_at)
  VALUES (p_website, p_user, p_visitor, p_page_key, left(btrim(regexp_replace(p_title, '[[:space:]]+', ' ', 'g')), 120), now() + make_interval(days => v_days))
  RETURNING * INTO c;
  RETURN app.assistant_chat_json(c);
END;
$$;--> statement-breakpoint

-- A chat with its lines in order and its files, newest last; NULL when it is not the owner's.
CREATE OR REPLACE FUNCTION app.assistant_chat_get(p_chat uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor);
BEGIN
  IF c.id IS NULL THEN RETURN NULL; END IF;
  RETURN app.assistant_chat_json(c) || jsonb_build_object(
    'messages', coalesce((SELECT jsonb_agg(jsonb_build_object('position', m.position, 'role', m.role, 'text', m.text, 'sources', m.sources, 'createdAt', m.created_at)
      ORDER BY m.position) FROM assistant_chat_messages m WHERE m.chat_id = c.id), '[]'::jsonb),
    'files', coalesce((SELECT jsonb_agg(app.assistant_chat_file_json(f) ORDER BY f.created_at, f.id) FROM assistant_chat_files f WHERE f.chat_id = c.id), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- One question and its reply, at the end of the chat; the chat's last line moves its expiry. NULL when it is not the owner's.
CREATE OR REPLACE FUNCTION app.assistant_chat_say(p_chat uuid, p_website uuid, p_user uuid, p_visitor text, p_question text, p_reply text, p_shown jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor); v_next integer;
  v_days integer := (app.assistant_chat_prefs(p_website) ->> 'keepDays')::integer;
BEGIN
  IF c.id IS NULL THEN RETURN NULL; END IF;
  PERFORM 1 FROM assistant_chats x WHERE x.id = c.id FOR UPDATE;
  SELECT coalesce(max(m.position) + 1, 0) INTO v_next FROM assistant_chat_messages m WHERE m.chat_id = c.id;
  INSERT INTO assistant_chat_messages (chat_id, position, role, text, sources)
  VALUES (c.id, v_next, 'visitor', p_question, NULL), (c.id, v_next + 1, 'bot', p_reply, p_shown);
  UPDATE assistant_chats SET updated_at = now(), expires_at = now() + make_interval(days => v_days) WHERE id = c.id RETURNING * INTO c;
  RETURN app.assistant_chat_json(c);
END;
$$;--> statement-breakpoint

-- The chat and its files' rows go; the storage keys come back, for the API to delete the files themselves.
CREATE OR REPLACE FUNCTION app.assistant_chat_remove(p_chat uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor); v_keys jsonb;
BEGIN
  IF c.id IS NULL THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(f.storage_key ORDER BY f.id), '[]'::jsonb) INTO v_keys FROM assistant_chat_files f WHERE f.chat_id = c.id;
  DELETE FROM assistant_chats WHERE id = c.id;
  RETURN jsonb_build_object('storageKeys', v_keys);
END;
$$;--> statement-breakpoint

-- ── a visitor's files ──
CREATE OR REPLACE FUNCTION app.assistant_chat_file_add(p_id uuid, p_chat uuid, p_website uuid, p_user uuid, p_visitor text, p_page_key text,
  p_name text, p_kind text, p_bytes bigint, p_storage_key text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor); f assistant_chat_files;
BEGIN
  IF c.id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO assistant_chat_files (id, chat_id, page_key, name, kind, bytes, storage_key, status, reason, pages_done, pages_total, passages)
  VALUES (p_id, c.id, p_page_key, btrim(p_name), p_kind, p_bytes, p_storage_key, 'waiting', NULL, 0, NULL, 0)
  RETURNING * INTO f;
  UPDATE assistant_chats SET updated_at = now() WHERE id = c.id;
  RETURN app.assistant_chat_file_json(f);
END;
$$;--> statement-breakpoint

-- The owner's file, with its storage key for the API; NULL when it is not theirs.
CREATE OR REPLACE FUNCTION app.assistant_chat_file_get(p_file uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f assistant_chat_files; c assistant_chats;
BEGIN
  SELECT * INTO f FROM assistant_chat_files x WHERE x.id = p_file;
  IF NOT FOUND THEN RETURN NULL; END IF;
  c := app.assistant_chat_find(f.chat_id, p_website, p_user, p_visitor);
  IF c.id IS NULL THEN RETURN NULL; END IF;
  RETURN app.assistant_chat_file_json(f) || jsonb_build_object('storageKey', f.storage_key);
END;
$$;--> statement-breakpoint

-- The background reader's progress and verdict. A failed file has its reason; any other state none.
CREATE OR REPLACE FUNCTION app.assistant_chat_file_mark(p_file uuid, p_status text, p_pages_done integer, p_pages_total integer, p_passages integer, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE assistant_chat_files SET status = p_status, pages_done = p_pages_done, pages_total = p_pages_total, passages = p_passages,
    reason = CASE WHEN p_status = 'failed' THEN left(p_reason, 500) ELSE NULL END, updated_at = now()
  WHERE id = p_file;
END;
$$;--> statement-breakpoint

-- Passages from `p_from` on, in order; a reading started again clears what an earlier start wrote first.
CREATE OR REPLACE FUNCTION app.assistant_chat_chunks_put(p_file uuid, p_from integer, p_pages integer[], p_texts text[]) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF cardinality(p_pages) IS DISTINCT FROM cardinality(p_texts) THEN
    RAISE EXCEPTION 'impossible: % pages for % passages', cardinality(p_pages), cardinality(p_texts);
  END IF;
  INSERT INTO assistant_chat_chunks (file_id, position, page_no, text)
  SELECT p_file, p_from + t.n - 1, p.page, t.text
  FROM unnest(p_texts) WITH ORDINALITY t(text, n) JOIN unnest(p_pages) WITH ORDINALITY p(page, n) ON p.n = t.n;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_chat_chunks_clear(p_file uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  DELETE FROM assistant_chat_chunks WHERE file_id = p_file
$$;--> statement-breakpoint

-- Files left 'reading' by a server that stopped: read again from the start when the API boots.
CREATE OR REPLACE FUNCTION app.assistant_chat_files_reading() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'storageKey', f.storage_key) ORDER BY f.updated_at, f.id), '[]'::jsonb)
  FROM assistant_chat_files f JOIN assistant_chats c ON c.id = f.chat_id WHERE f.status = 'reading' AND c.expires_at > now()
$$;--> statement-breakpoint

/*
 * The owner's passages that match a full-text query, best first: the files of their chats on this website that are
 * read, and — with `p_scope` 'page' — only those added on `p_page_key`. `p_query` is a to_tsquery the API builds from
 * the question's own words (each a prefix, joined by |), never the visitor's text as written.
 */
CREATE OR REPLACE FUNCTION app.assistant_chat_search(p_website uuid, p_user uuid, p_visitor text, p_page_key text, p_scope text, p_query text, p_limit integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q tsquery;
BEGIN
  PERFORM app.assistant_chat_owner_checked(p_user, p_visitor);
  IF NOT coalesce(p_scope IN ('page', 'site'), false) THEN RAISE EXCEPTION 'impossible: a file search scoped to %', p_scope; END IF;
  IF p_query IS NULL OR btrim(p_query) = '' THEN RETURN '[]'::jsonb; END IF;
  q := to_tsquery('simple', p_query);
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('fileId', r.file_id, 'name', r.name, 'page', r.page_no, 'position', r.position, 'text', r.text) ORDER BY r.rank DESC, r.file_id, r.position)
    FROM (SELECT k.file_id, f.name, k.page_no, k.position, k.text, ts_rank(k.tsv, q) AS rank
      FROM assistant_chat_chunks k
      JOIN assistant_chat_files f ON f.id = k.file_id AND f.status = 'ready'
      JOIN assistant_chats c ON c.id = f.chat_id AND c.website_id = p_website AND c.expires_at > now()
        AND ((p_user IS NOT NULL AND c.user_id = p_user) OR (p_user IS NULL AND c.visitor_hash = p_visitor))
      WHERE k.tsv @@ q AND (p_scope = 'site' OR f.page_key = p_page_key)
      ORDER BY rank DESC, k.file_id, k.position LIMIT greatest(1, least(p_limit, 50))) r), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- "Get the text": a read file's passages in order, a page heading before each new page. NULL when it is not the owner's or not read.
CREATE OR REPLACE FUNCTION app.assistant_chat_file_text(p_file uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f jsonb := app.assistant_chat_file_get(p_file, p_website, p_user, p_visitor);
BEGIN
  IF f IS NULL OR f ->> 'status' <> 'ready' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('name', f ->> 'name', 'text', coalesce((
    SELECT string_agg(CASE WHEN k.page_no IS DISTINCT FROM k.prev THEN format(E'[Page %s]\n', k.page_no) ELSE '' END || k.text, E'\n' ORDER BY k.position)
    FROM (SELECT x.position, x.page_no, x.text, lag(x.page_no) OVER (ORDER BY x.position) AS prev FROM assistant_chat_chunks x WHERE x.file_id = p_file) k), ''));
END;
$$;--> statement-breakpoint

-- ── the cleanup ──
-- Expired chats go, oldest first, `p_limit` at a time; their files' storage keys come back for the API to delete.
CREATE OR REPLACE FUNCTION app.assistant_chats_expire(p_limit integer) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ids uuid[]; v_keys jsonb;
BEGIN
  SELECT coalesce(array_agg(c.id), '{}'::uuid[]) INTO v_ids
  FROM (SELECT x.id FROM assistant_chats x WHERE x.expires_at <= now() ORDER BY x.expires_at, x.id LIMIT greatest(1, p_limit) FOR UPDATE SKIP LOCKED) c;
  SELECT coalesce(jsonb_agg(f.storage_key ORDER BY f.id), '[]'::jsonb) INTO v_keys FROM assistant_chat_files f WHERE f.chat_id = ANY (v_ids);
  DELETE FROM assistant_chats WHERE id = ANY (v_ids);
  RETURN jsonb_build_object('chats', cardinality(v_ids), 'storageKeys', v_keys);
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_look_checked(jsonb)', 'app.assistant_chat_owner_checked(uuid, text)', 'app.assistant_chat_json(assistant_chats)',
    'app.assistant_chat_file_json(assistant_chat_files)', 'app.assistant_chat_find(uuid, uuid, uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_chat_prefs(uuid)', 'app.cms_assistant_chat_prefs(uuid)',
    'app.cms_assistant_chat_prefs_save(uuid, text, integer, text, text, integer, integer, jsonb)',
    'app.assistant_chats_of(uuid, uuid, text)', 'app.assistant_chat_start(uuid, uuid, text, text, text)',
    'app.assistant_chat_get(uuid, uuid, uuid, text)', 'app.assistant_chat_say(uuid, uuid, uuid, text, text, text, jsonb)',
    'app.assistant_chat_remove(uuid, uuid, uuid, text)',
    'app.assistant_chat_file_add(uuid, uuid, uuid, uuid, text, text, text, text, bigint, text)',
    'app.assistant_chat_file_get(uuid, uuid, uuid, text)', 'app.assistant_chat_file_mark(uuid, text, integer, integer, integer, text)',
    'app.assistant_chat_chunks_put(uuid, integer, integer[], text[])', 'app.assistant_chat_chunks_clear(uuid)', 'app.assistant_chat_files_reading()',
    'app.assistant_chat_search(uuid, uuid, text, text, text, text, integer)', 'app.assistant_chat_file_text(uuid, uuid, uuid, text)',
    'app.assistant_chats_expire(integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;--> statement-breakpoint

-- This app's own website (0242): the corner's chats are on it, and the API names it to the functions above. Its id
-- is no secret (it names nothing a visitor can reach without the corner), so the app role may read it.
GRANT EXECUTE ON FUNCTION app.assistant_home() TO costume_app;
