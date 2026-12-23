-- ════════════════════════════════════════════════════════════════════════════
-- 0246 · VOICE NOTES IN THE CHAT, AND WHICH VOICE SHE SPEAKS IN, PER WEBSITE (the client's assistant v2, 22 December
-- 2026: tab 08 "Human assistant", tab 09 "Transcript RAG", tab 10 "Audio recording (mp3, wav, m4a, ogg)" with
-- "Largest recording (MB, at most 25)" and "Longest recording (minutes)").
--
--   human_assistant.voice_source   'browser': she reads with the visitor's browser voice, which is free; 'natural': with
--                                  the speech service's voice (0240's switch must be on too), which costs a little per
--                                  answer. Every website starts on 'browser' except this app's own, which keeps what
--                                  it had before this migration: the natural voice whenever the platform's switch is on.
--   assistant_voice_notes          a website's voice-note limits: the largest note (MB, 1–25, his 5), the longest
--                                  (minutes, 1–60, his 10), and who may send one: an anonymous visitor (off to start,
--                                  as each note costs money) and a signed-in member (on). No row: those defaults.
--   assistant_chat_files           a chat file may now be a 'voice' note, with its length in seconds once known. Its
--                                  words, turned into text by the transcription service, are the file's passages
--                                  (page 1), searched as any chat file's are.
--
-- Functions only, as every assistant table. The admin's card is app.cms_assistant_voice_prefs*, under the Content
-- module, with one admin_audit row per save, as 0244's chat settings are.
-- ════════════════════════════════════════════════════════════════════════════

-- ── her voice, per website ──
ALTER TABLE "human_assistant" ADD COLUMN "voice_source" text DEFAULT 'browser' NOT NULL;--> statement-breakpoint
-- `voice_source` is NOT NULL, so the CHECK is total.
ALTER TABLE "human_assistant" ADD CONSTRAINT "human_assistant_voice_source_valid" CHECK ("voice_source" IN ('browser', 'natural'));--> statement-breakpoint
-- This app's own corner read in the natural voice whenever the platform's switch was on; it still does.
UPDATE "human_assistant" SET "voice_source" = 'natural' WHERE "website_id" = (SELECT w."id" FROM "assistant_websites" w WHERE w."home");--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.human_assistant_json(h human_assistant) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', h.name, 'greeting', h.greeting, 'quietLine', h.quiet_line, 'lang', h.lang, 'voice', h.voice,
    'rate', h.rate, 'pitch', h.pitch, 'pauseMs', h.pause_ms, 'patienceSeconds', h.patience_seconds,
    'mayOpen', h.may_open, 'mayReport', h.may_report, 'mayTeam', h.may_team, 'showText', h.show_text, 'voiceSource', h.voice_source)
$$;--> statement-breakpoint

-- 0243's save, with `voiceSource`. Every 0243 field is still sent whole; `voiceSource` may be left out, which keeps it
-- as it is (a caller written before 0246 changes nothing it does not know about).
CREATE OR REPLACE FUNCTION app.cms_human_assistant_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; k text;
  h human_assistant;
  v_keys text[] := ARRAY['name', 'greeting', 'quietLine', 'lang', 'voice', 'rate', 'pitch', 'pauseMs', 'patienceSeconds',
    'mayOpen', 'mayReport', 'mayTeam', 'showText'];
  v_name text; v_greeting text; v_quiet text; v_voice text; v_rate numeric; v_pitch numeric; v_pause numeric; v_patience numeric;
  v_source text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Send every field of the human assistant.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (v_keys) OR k = 'voiceSource') THEN RAISE EXCEPTION 'There is no field called %.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  FOREACH k IN ARRAY v_keys LOOP
    IF p -> k IS NULL OR jsonb_typeof(p -> k) = 'null' THEN RAISE EXCEPTION 'Send every field of the human assistant: % is missing.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF jsonb_typeof(p -> 'name') <> 'string' OR length(btrim(p ->> 'name')) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Give her a name, 40 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'greeting') <> 'string' OR length(btrim(p ->> 'greeting')) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The greeting needs words, 500 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'quietLine') <> 'string' OR length(btrim(p ->> 'quietLine')) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The line for when the customer goes quiet needs words, 500 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'lang') <> 'string' OR NOT ((p ->> 'lang') IN ('en-IN', 'en-GB', 'en-US')) THEN
    RAISE EXCEPTION 'She speaks English (India), English (UK) or English (US).' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'voice') <> 'string' OR length(btrim(p ->> 'voice')) > 200 OR (p ->> 'voice') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Choose Automatic or one voice by its name.' USING ERRCODE = '22023';
  END IF;
  -- Each number's type first, then its value: a cast is never asked of a string.
  FOREACH k IN ARRAY ARRAY['rate', 'pitch', 'pauseMs', 'patienceSeconds'] LOOP
    IF jsonb_typeof(p -> k) <> 'number' THEN RAISE EXCEPTION 'Send % as a number.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  v_rate := (p ->> 'rate')::numeric; v_pitch := (p ->> 'pitch')::numeric;
  v_pause := (p ->> 'pauseMs')::numeric; v_patience := (p ->> 'patienceSeconds')::numeric;
  IF v_rate NOT BETWEEN 0.6 AND 1.2 THEN RAISE EXCEPTION 'Speed is from 0.6 (slow) to 1.2 (quick).' USING ERRCODE = '22023'; END IF;
  IF v_pitch NOT BETWEEN 0.8 AND 1.2 THEN RAISE EXCEPTION 'Pitch is from 0.8 to 1.2.' USING ERRCODE = '22023'; END IF;
  IF v_pause NOT BETWEEN 0 AND 3000 OR v_pause % 1 <> 0 THEN
    RAISE EXCEPTION 'The pause between sentences is a whole number of milliseconds from 0 to 3,000.' USING ERRCODE = '22023';
  END IF;
  IF v_patience NOT BETWEEN 3 AND 120 OR v_patience % 1 <> 0 THEN
    RAISE EXCEPTION 'The seconds she waits in silence are a whole number from 3 to 120.' USING ERRCODE = '22023';
  END IF;
  FOREACH k IN ARRAY ARRAY['mayOpen', 'mayReport', 'mayTeam', 'showText'] LOOP
    IF jsonb_typeof(p -> k) <> 'boolean' THEN RAISE EXCEPTION 'Each of what she may do is on or off: % is neither.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF p ? 'voiceSource' AND (jsonb_typeof(p -> 'voiceSource') IS DISTINCT FROM 'string' OR NOT coalesce((p ->> 'voiceSource') IN ('browser', 'natural'), false)) THEN
    RAISE EXCEPTION 'Her voice is the browser''s own or the natural voice.' USING ERRCODE = '22023';
  END IF;
  v_name := btrim(p ->> 'name'); v_greeting := btrim(p ->> 'greeting'); v_quiet := btrim(p ->> 'quietLine'); v_voice := btrim(p ->> 'voice');
  v_rate := round(v_rate, 2); v_pitch := round(v_pitch, 2);
  SELECT app.human_assistant_json(x) INTO v_before FROM human_assistant x WHERE x.website_id = v_website FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'impossible: website % has no human assistant row (0243 makes one with every website)', v_website; END IF;
  v_source := CASE WHEN p ? 'voiceSource' THEN p ->> 'voiceSource' ELSE v_before ->> 'voiceSource' END;
  UPDATE human_assistant SET name = v_name, greeting = v_greeting, quiet_line = v_quiet, lang = p ->> 'lang', voice = v_voice,
    rate = v_rate, pitch = v_pitch, pause_ms = v_pause::integer, patience_seconds = v_patience::integer,
    may_open = (p ->> 'mayOpen')::boolean, may_report = (p ->> 'mayReport')::boolean, may_team = (p ->> 'mayTeam')::boolean,
    show_text = (p ->> 'showText')::boolean, voice_source = v_source, updated_at = now()
  WHERE website_id = v_website
  RETURNING * INTO h;
  PERFORM app.cms_audit(v_admin, 'assistant.human_save', 'assistant', 'human', NULL, v_before || jsonb_build_object('websiteId', v_website),
    app.human_assistant_json(h) || jsonb_build_object('websiteId', v_website));
  RETURN app.human_assistant_json(h) || jsonb_build_object('updatedAt', h.updated_at);
END;
$$;--> statement-breakpoint

-- ── a website's voice-note limits ──
CREATE TABLE "assistant_voice_notes" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	"max_mb" integer NOT NULL,
	"max_minutes" integer NOT NULL,
	"for_visitors" boolean NOT NULL,
	"for_members" boolean NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Both NOT NULL, so each CHECK is total. 25 MB is the most the transcription service takes in one request.
	CONSTRAINT "assistant_voice_notes_mb_range" CHECK ("max_mb" BETWEEN 1 AND 25),
	CONSTRAINT "assistant_voice_notes_minutes_range" CHECK ("max_minutes" BETWEEN 1 AND 60)
);--> statement-breakpoint
ALTER TABLE "assistant_voice_notes" ADD CONSTRAINT "assistant_voice_notes_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_voice_notes" ADD CONSTRAINT "assistant_voice_notes_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- Functions only: the policy compares a whole number of megabytes with an organisation's id, which never matches.
ALTER TABLE "assistant_voice_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_voice_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_voice_notes_functions_only" ON "assistant_voice_notes" FOR SELECT USING ("max_mb"::text = app.current_org()::text);--> statement-breakpoint

-- His defaults for a website with no row: 5 MB and 10 minutes (tab 10), visitors off, members on.
CREATE OR REPLACE FUNCTION app.assistant_voice_prefs(p_website uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('maxMB', coalesce(v.max_mb, 5), 'maxMinutes', coalesce(v.max_minutes, 10),
    'forVisitors', coalesce(v.for_visitors, false), 'forMembers', coalesce(v.for_members, true))
  FROM (SELECT 1) one LEFT JOIN assistant_voice_notes v ON v.website_id = p_website
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_assistant_voice_prefs(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  RETURN app.assistant_voice_prefs(app.assistant_website_of(p_website));
END;
$$;--> statement-breakpoint

-- Saved whole, every field checked here with a sentence for the admin, before the CHECKs.
CREATE OR REPLACE FUNCTION app.cms_assistant_voice_prefs_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; k text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Send every voice-note setting.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (ARRAY['maxMB', 'maxMinutes', 'forVisitors', 'forMembers'])) THEN
      RAISE EXCEPTION 'There is no voice-note setting called %.', k USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF jsonb_typeof(p -> 'maxMB') IS DISTINCT FROM 'number' OR (p ->> 'maxMB')::numeric NOT BETWEEN 1 AND 25 OR (p ->> 'maxMB')::numeric % 1 <> 0 THEN
    RAISE EXCEPTION 'The largest voice note is a whole number of MB from 1 to 25.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'maxMinutes') IS DISTINCT FROM 'number' OR (p ->> 'maxMinutes')::numeric NOT BETWEEN 1 AND 60 OR (p ->> 'maxMinutes')::numeric % 1 <> 0 THEN
    RAISE EXCEPTION 'The longest voice note is a whole number of minutes from 1 to 60.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'forVisitors') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p -> 'forMembers') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'Say whether visitors and signed-in members may send voice notes.' USING ERRCODE = '22023';
  END IF;
  v_before := app.assistant_voice_prefs(v_website);
  INSERT INTO assistant_voice_notes (website_id, max_mb, max_minutes, for_visitors, for_members, updated_by, updated_at)
  VALUES (v_website, (p ->> 'maxMB')::integer, (p ->> 'maxMinutes')::integer, (p ->> 'forVisitors')::boolean, (p ->> 'forMembers')::boolean, v_admin, now())
  ON CONFLICT (website_id) DO UPDATE SET max_mb = EXCLUDED.max_mb, max_minutes = EXCLUDED.max_minutes, for_visitors = EXCLUDED.for_visitors,
    for_members = EXCLUDED.for_members, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  PERFORM app.cms_audit(v_admin, 'assistant.voice_notes_save', 'assistant_website', v_website::text, NULL, v_before, app.assistant_voice_prefs(v_website));
  RETURN app.assistant_voice_prefs(v_website);
END;
$$;--> statement-breakpoint

-- ── a chat file may be a voice note ──
ALTER TABLE "assistant_chat_files" DROP CONSTRAINT "assistant_chat_files_kind_valid";--> statement-breakpoint
ALTER TABLE "assistant_chat_files" ADD CONSTRAINT "assistant_chat_files_kind_valid" CHECK ("kind" IN ('pdf', 'word', 'txt', 'voice'));--> statement-breakpoint
-- A voice note's length, once known (the browser's reading, then the transcription service's). NULL is allowed, as its
-- own arm first: a length not known yet, or never known; a length is only ever a voice note's.
ALTER TABLE "assistant_chat_files" ADD COLUMN "seconds" integer;--> statement-breakpoint
ALTER TABLE "assistant_chat_files" ADD CONSTRAINT "assistant_chat_files_seconds_iff_voice" CHECK ("seconds" IS NULL
	OR ("seconds" IS NOT NULL AND "kind" = 'voice' AND "seconds" BETWEEN 0 AND 7200));--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_chat_file_json(f assistant_chat_files) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', f.id, 'chatId', f.chat_id, 'pageKey', f.page_key, 'name', f.name, 'kind', f.kind, 'bytes', f.bytes, 'status', f.status,
    'reason', f.reason, 'pagesDone', f.pages_done, 'pagesTotal', f.pages_total, 'passages', f.passages, 'createdAt', f.created_at, 'seconds', f.seconds)
$$;--> statement-breakpoint

-- A voice note's length in whole seconds: the API's, for the owner it has established (a NULL leaves it unknown).
CREATE OR REPLACE FUNCTION app.assistant_chat_voice_seconds(p_file uuid, p_seconds integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE assistant_chat_files SET seconds = p_seconds, updated_at = now() WHERE id = p_file AND kind = 'voice';
END;
$$;--> statement-breakpoint

-- 0244's, with the file's name and website: a voice note left half heard is heard again, against its website's limits.
CREATE OR REPLACE FUNCTION app.assistant_chat_files_reading() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'storageKey', f.storage_key, 'name', f.name, 'websiteId', c.website_id)
    ORDER BY f.updated_at, f.id), '[]'::jsonb)
  FROM assistant_chat_files f JOIN assistant_chats c ON c.id = f.chat_id WHERE f.status = 'reading' AND c.expires_at > now()
$$;--> statement-breakpoint

-- 0244's search, each hit with its file's kind and length, so a voice note is cited as one ("Voice note, 0:42").
CREATE OR REPLACE FUNCTION app.assistant_chat_search(p_website uuid, p_user uuid, p_visitor text, p_page_key text, p_scope text, p_query text, p_limit integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE q tsquery;
BEGIN
  PERFORM app.assistant_chat_owner_checked(p_user, p_visitor);
  IF NOT coalesce(p_scope IN ('page', 'site'), false) THEN RAISE EXCEPTION 'impossible: a file search scoped to %', p_scope; END IF;
  IF p_query IS NULL OR btrim(p_query) = '' THEN RETURN '[]'::jsonb; END IF;
  q := to_tsquery('simple', p_query);
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('fileId', r.file_id, 'name', r.name, 'kind', r.kind, 'seconds', r.seconds, 'page', r.page_no,
      'position', r.position, 'text', r.text) ORDER BY r.rank DESC, r.file_id, r.position)
    FROM (SELECT k.file_id, f.name, f.kind, f.seconds, k.page_no, k.position, k.text, ts_rank(k.tsv, q) AS rank
      FROM assistant_chat_chunks k
      JOIN assistant_chat_files f ON f.id = k.file_id AND f.status = 'ready'
      JOIN assistant_chats c ON c.id = f.chat_id AND c.website_id = p_website AND c.expires_at > now()
        AND ((p_user IS NOT NULL AND c.user_id = p_user) OR (p_user IS NULL AND c.visitor_hash = p_visitor))
      WHERE k.tsv @@ q AND (p_scope = 'site' OR f.page_key = p_page_key)
      ORDER BY rank DESC, k.file_id, k.position LIMIT greatest(1, least(p_limit, 50))) r), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- 0244's "Get the text", where a voice note's words have no pages: its passages in order, with no page heading.
CREATE OR REPLACE FUNCTION app.assistant_chat_file_text(p_file uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f jsonb := app.assistant_chat_file_get(p_file, p_website, p_user, p_visitor);
BEGIN
  IF f IS NULL OR f ->> 'status' <> 'ready' THEN RETURN NULL; END IF;
  IF f ->> 'kind' = 'voice' THEN
    RETURN jsonb_build_object('name', f ->> 'name', 'text', coalesce((SELECT string_agg(x.text, E'\n' ORDER BY x.position)
      FROM assistant_chat_chunks x WHERE x.file_id = p_file), ''));
  END IF;
  RETURN jsonb_build_object('name', f ->> 'name', 'text', coalesce((
    SELECT string_agg(CASE WHEN k.page_no IS DISTINCT FROM k.prev THEN format(E'[Page %s]\n', k.page_no) ELSE '' END || k.text, E'\n' ORDER BY k.position)
    FROM (SELECT x.position, x.page_no, x.text, lag(x.page_no) OVER (ORDER BY x.position) AS prev FROM assistant_chat_chunks x WHERE x.file_id = p_file) k), ''));
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.assistant_voice_prefs(uuid)', 'app.cms_assistant_voice_prefs(uuid)', 'app.cms_assistant_voice_prefs_save(uuid, jsonb)',
    'app.assistant_chat_voice_seconds(uuid, integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
