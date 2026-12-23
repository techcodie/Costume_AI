-- ════════════════════════════════════════════════════════════════════════════
-- 0247 · WHO SEES WHAT, MENU LINKS, ANSWER OPTIONS AND THE RULES A VISITOR READS (the client's assistant v2, 22
-- December 2026: tab 01 "Customer is", tab 09 "RAG options", tab 10 "Customer rules", tab 11 "Menu links").
--
--   assistant_items.visibility  who may be answered from a library item: 'everyone' (the default, and every item that
--                               existed), 'members' (signed in to this app) or 'staff' (whoever the admin console
--                               lets in). The API removes the items a person may not see BEFORE the search, so they
--                               never shape an answer, a source or a suggestion (apps/api/src/assistant/rules.ts).
--   assistant_menu_links        two menus of one website joined, with a name and the reason they belong together: a
--                               lane that reads one reads the other, and a menu offered under "You could also visit"
--                               brings the menu linked to it. Never a menu with itself, and one link per pair, in
--                               either order. Deleting either menu deletes the link (its foreign keys), and both are
--                               menus of the link's own website (the same composite key a page's menu has, 0242).
--   assistant_rules             one row per website, made on its first save: the answer options its admin switched
--                               on or off, and "The rules, as visitors read them". No row is the defaults, all on,
--                               with the client's own wording; app.assistant_rules_default is the one place both are
--                               written, read by the no-row read and by the function that makes the row.
--
-- LIVE, AS 0243 AND 0245 ARE: saved here, the website's visitors get it at once. A link names menus by id, so a
-- website answering from a published version uses only the links whose two menus are in that version.
--
-- The default wording is the client's own steps (his file's tab 10), with the sentences about what this assistant
-- does not do yet left out: photos, screenshots, audio, scanned PDFs, pasted links, credits and pictures made on
-- request. The admin can change every word; what the chat really does is listed under it by code
-- (apps/api/src/assistant/rules.ts rulesPage), so that list is never out of date.
--
-- Functions only, as every assistant table: the chat routes call app.assistant_rules and app.assistant_audience with
-- no session; the admin reads and saves through app.cms_assistant_* functions that start with
-- app.require_cms('Content') and leave one admin_audit row.
-- ════════════════════════════════════════════════════════════════════════════

-- ── who may be answered from an item ──
-- Every row that exists is for everyone, as it was; the one writer that adds items (app.cms_assistant_item_add)
-- names no visibility, and the API sets one in the same transaction when the admin picked another.
ALTER TABLE "assistant_items" ADD COLUMN "visibility" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
-- NOT NULL, so this CHECK is total.
ALTER TABLE "assistant_items" ADD CONSTRAINT "assistant_items_visibility_valid" CHECK ("visibility" IN ('everyone', 'members', 'staff'));--> statement-breakpoint

-- ── menu links ──
CREATE TABLE "assistant_menu_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"menu_a" uuid NOT NULL,
	"menu_b" uuid NOT NULL,
	"name" text NOT NULL,
	-- "Why they belong together": shown to the admin, '' when none was written.
	"reason" text NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Every column these read is NOT NULL, so each is total.
	CONSTRAINT "assistant_menu_links_not_itself" CHECK ("menu_a" <> "menu_b"),
	CONSTRAINT "assistant_menu_links_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 80),
	CONSTRAINT "assistant_menu_links_reason_short" CHECK (length("reason") <= 1000),
	CONSTRAINT "assistant_menu_links_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
ALTER TABLE "assistant_menu_links" ADD CONSTRAINT "assistant_menu_links_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
-- Both menus are menus of the link's own website, and a link goes with either of its menus.
ALTER TABLE "assistant_menu_links" ADD CONSTRAINT "assistant_menu_links_a_on_website_fk" FOREIGN KEY ("website_id", "menu_a")
  REFERENCES "assistant_menus"("website_id", "id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_menu_links" ADD CONSTRAINT "assistant_menu_links_b_on_website_fk" FOREIGN KEY ("website_id", "menu_b")
  REFERENCES "assistant_menus"("website_id", "id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_menu_links" ADD CONSTRAINT "assistant_menu_links_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One link per pair of menus, whichever is named first.
CREATE UNIQUE INDEX "assistant_menu_links_pair_once" ON "assistant_menu_links" ("website_id", least("menu_a", "menu_b"), greatest("menu_a", "menu_b"));--> statement-breakpoint
ALTER TABLE "assistant_menu_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_menu_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- As 0232's lanes and projects: the application role reads no row directly.
CREATE POLICY "assistant_menu_links_functions_only" ON "assistant_menu_links" FOR SELECT USING ("name" = app.current_org()::text);--> statement-breakpoint

-- ── a website's answer options and its rules ──
CREATE TABLE "assistant_rules" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	-- "This page's text first": the visible text of the page the question is asked on is read before the library (0244).
	"page_first" boolean NOT NULL,
	-- "You could also visit": the menus that fit the question are offered.
	"menu_suggestions" boolean NOT NULL,
	-- Menu links (above) are followed.
	"menu_links" boolean NOT NULL,
	-- A follow-up ("and in red?") is read with the last questions of the chat (0245).
	"follow_ups" boolean NOT NULL,
	-- A visitor may attach a file, read for their chat only.
	"visitor_files" boolean NOT NULL,
	-- Kept for the voice notes and pasted links built beside this one; on until an admin turns them off.
	"voice_notes" boolean NOT NULL,
	"pasted_links" boolean NOT NULL,
	-- "The rules, as visitors read them": one step a line.
	"rules_text" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_rules_text_short" CHECK (length("rules_text") <= 4000)
);--> statement-breakpoint
ALTER TABLE "assistant_rules" ADD CONSTRAINT "assistant_rules_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_rules" ADD CONSTRAINT "assistant_rules_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assistant_rules_functions_only" ON "assistant_rules" FOR SELECT USING ("rules_text" = app.current_org()::text);--> statement-breakpoint

-- ── the defaults, once ──
-- Every option on, and the client's steps as the rules: what a website has until its admin saves.
CREATE OR REPLACE FUNCTION app.assistant_rules_default(p_website uuid) RETURNS assistant_rules
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT ROW(p_website, true, true, true, true, true, true, true,
    'Opens the chat. Chooses voice or text, and can switch at any time. A human assistant is one tap away.' || chr(10)
    || 'Picks a lane.' || chr(10)
    || 'Asks, with a file if needed. No ZIP, no video.' || chr(10)
    || 'Gets an answer. Spoken or written, with sources and a menu to visit. A long answer can be a PDF on letterhead.' || chr(10)
    || 'Hesitates. Team or demo, after silence or "I am confused".' || chr(10)
    || 'Comes back. Past chats are kept, with every question.',
    NULL, now())::assistant_rules
$$;--> statement-breakpoint

-- The website's row, made from the defaults the first time it is saved.
CREATE OR REPLACE FUNCTION app.assistant_rules_row(p_website uuid) RETURNS assistant_rules
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r assistant_rules;
BEGIN
  INSERT INTO assistant_rules SELECT (app.assistant_rules_default(p_website)).* ON CONFLICT ("website_id") DO NOTHING;
  SELECT * INTO r FROM assistant_rules WHERE website_id = p_website;
  RETURN r;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_options_json(r assistant_rules) RETURNS jsonb
  LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('pageFirst', r.page_first, 'menuSuggestions', r.menu_suggestions, 'menuLinks', r.menu_links,
    'followUps', r.follow_ups, 'visitorFiles', r.visitor_files, 'voiceNotes', r.voice_notes, 'pastedLinks', r.pasted_links)
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_menu_link_json(l assistant_menu_links) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', l.id, 'a', l.menu_a, 'b', l.menu_b, 'name', l.name, 'reason', l.reason, 'position', l.position)
$$;--> statement-breakpoint

-- ── for anyone's chat (the API calls it with no session) ──
-- What a question on a website reads besides its snapshot: the options, the rules' words, the links, and every item of
-- the website that is NOT for everyone, with who it is for. A website with no row reads the defaults, and nothing is
-- written by a read.
CREATE OR REPLACE FUNCTION app.assistant_rules(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); r assistant_rules;
BEGIN
  SELECT * INTO r FROM assistant_rules WHERE website_id = v_website;
  IF NOT FOUND THEN r := app.assistant_rules_default(v_website); END IF;
  RETURN jsonb_build_object('websiteId', v_website, 'options', app.assistant_options_json(r), 'text', r.rules_text,
    'links', coalesce((SELECT jsonb_agg(app.assistant_menu_link_json(l) ORDER BY l.position, l.id)
      FROM assistant_menu_links l WHERE l.website_id = v_website), '[]'::jsonb),
    'restricted', coalesce((SELECT jsonb_object_agg(i.id, i.visibility)
      FROM assistant_items i JOIN assistant_projects p ON p.id = i.project_id
      WHERE p.website_id = v_website AND i.visibility <> 'everyone'), '{}'::jsonb));
END;
$$;--> statement-breakpoint

-- Who a signed-in person is to the assistant: 'staff' is whoever the admin console lets in — a platform administrator
-- who is not disabled, app.require_console_admin's own test — and anybody else signed in is a 'member'. No person,
-- or a person who is not there or is disabled, is a 'visitor'. The API passes only a user its session check verified.
CREATE OR REPLACE FUNCTION app.assistant_audience(p_user uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN p_user IS NULL THEN 'visitor'
    WHEN EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.is_platform_admin AND u.disabled_at IS NULL) THEN 'staff'
    WHEN EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.disabled_at IS NULL) THEN 'member'
    ELSE 'visitor' END
$$;--> statement-breakpoint

-- ── his admin tabs ──
-- Tabs 09, 10 and 11, as the admin reads them: the chat's own read, with the client's wording to put back, and whether
-- the website's answers are written with AI (0245's, read from its one place; changed in its own tab).
CREATE OR REPLACE FUNCTION app.cms_assistant_rules(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid;
BEGIN
  PERFORM app.require_cms('Content');
  v_website := app.assistant_website_of(p_website);
  RETURN app.assistant_rules(v_website) || jsonb_build_object('defaultText', (app.assistant_rules_default(v_website)).rules_text,
    'aiAnswers', (app.assistant_outputs(v_website) -> 'aiAnswers'));
END;
$$;--> statement-breakpoint

-- Tab 09's Save: every option at once, each a true or a false, and no other key.
CREATE OR REPLACE FUNCTION app.cms_assistant_options_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); r assistant_rules; v_before jsonb; k text;
  v_keys text[] := ARRAY['pageFirst', 'menuSuggestions', 'menuLinks', 'followUps', 'visitorFiles', 'voiceNotes', 'pastedLinks'];
BEGIN
  IF p IS NULL OR jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Send every option, on or off.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (v_keys)) THEN RAISE EXCEPTION 'There is no option called %.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  FOREACH k IN ARRAY v_keys LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Send every option, on or off.' USING ERRCODE = '22023'; END IF;
  END LOOP;
  r := app.assistant_rules_row(v_website);
  v_before := app.assistant_options_json(r);
  UPDATE assistant_rules SET page_first = (p ->> 'pageFirst')::boolean, menu_suggestions = (p ->> 'menuSuggestions')::boolean,
    menu_links = (p ->> 'menuLinks')::boolean, follow_ups = (p ->> 'followUps')::boolean, visitor_files = (p ->> 'visitorFiles')::boolean,
    voice_notes = (p ->> 'voiceNotes')::boolean, pasted_links = (p ->> 'pastedLinks')::boolean, updated_by = v_admin, updated_at = now()
  WHERE website_id = v_website RETURNING * INTO r;
  PERFORM app.cms_audit(v_admin, 'assistant.options_save', 'assistant_website', v_website::text, NULL, v_before, app.assistant_options_json(r));
  RETURN app.cms_assistant_rules(v_website);
END;
$$;--> statement-breakpoint

-- Tab 10's Save: the words, trimmed; empty leaves the visitor the list the code builds and nothing above it.
CREATE OR REPLACE FUNCTION app.cms_assistant_rules_text_save(p_website uuid, p_text text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); r assistant_rules; v_before text;
  v_text text := btrim(coalesce(p_text, ''));
BEGIN
  IF length(v_text) > 4000 THEN RAISE EXCEPTION 'The rules are 4,000 characters at most.' USING ERRCODE = '22023'; END IF;
  r := app.assistant_rules_row(v_website);
  v_before := r.rules_text;
  UPDATE assistant_rules SET rules_text = v_text, updated_by = v_admin, updated_at = now() WHERE website_id = v_website;
  PERFORM app.cms_audit(v_admin, 'assistant.rules_save', 'assistant_website', v_website::text, NULL,
    jsonb_build_object('text', v_before), jsonb_build_object('text', v_text));
  RETURN app.cms_assistant_rules(v_website);
END;
$$;--> statement-breakpoint

-- Tab 11: add a link to a website (p_id NULL) or change one (on its own website). Refused in words before a key or a
-- CHECK has to: a menu with itself, a menu not of this website, a pair already linked in either order.
CREATE OR REPLACE FUNCTION app.cms_assistant_link_save(p_website uuid, p_id uuid, p_a uuid, p_b uuid, p_name text, p_reason text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid; v_before jsonb; l assistant_menu_links;
  v_name text := btrim(coalesce(p_name, '')); v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF p_id IS NULL THEN
    v_website := app.assistant_website_of(p_website);
  ELSE
    SELECT x.website_id, app.assistant_menu_link_json(x) INTO v_website, v_before FROM assistant_menu_links x WHERE x.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such link.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF p_a IS NULL OR p_b IS NULL THEN RAISE EXCEPTION 'Pick two menus.' USING ERRCODE = '22023'; END IF;
  IF p_a = p_b THEN RAISE EXCEPTION 'Pick two different menus: a menu is not linked to itself.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM assistant_menus m WHERE m.website_id = v_website AND m.id IN (p_a, p_b)) <> 2 THEN
    RAISE EXCEPTION 'A menu picked here is no longer there. Reload the page and pick again.' USING ERRCODE = 'P0002';
  END IF;
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'Give the link a name, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF length(v_reason) > 1000 THEN RAISE EXCEPTION 'Why they belong together is 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM assistant_menu_links x WHERE x.website_id = v_website AND x.id IS DISTINCT FROM p_id
    AND least(x.menu_a, x.menu_b) = least(p_a, p_b) AND greatest(x.menu_a, x.menu_b) = greatest(p_a, p_b)) THEN
    RAISE EXCEPTION 'These two menus are already linked.' USING ERRCODE = '55000';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_menu_links (website_id, menu_a, menu_b, name, reason, position, updated_by)
    VALUES (v_website, p_a, p_b, v_name, v_reason,
      coalesce((SELECT max(x.position) + 1 FROM assistant_menu_links x WHERE x.website_id = v_website), 0), v_admin)
    RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.link_add', 'assistant', l.id::text, NULL, NULL,
      app.assistant_menu_link_json(l) || jsonb_build_object('websiteId', v_website));
  ELSE
    UPDATE assistant_menu_links SET menu_a = p_a, menu_b = p_b, name = v_name, reason = v_reason, updated_by = v_admin, updated_at = now()
    WHERE id = p_id RETURNING * INTO l;
    PERFORM app.cms_audit(v_admin, 'assistant.link_edit', 'assistant', l.id::text, NULL, v_before, app.assistant_menu_link_json(l));
  END IF;
  RETURN app.assistant_menu_link_json(l);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_assistant_link_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before jsonb;
BEGIN
  SELECT app.assistant_menu_link_json(x) INTO v_before FROM assistant_menu_links x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such link.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM assistant_menu_links WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'assistant.link_remove', 'assistant', p_id::text, NULL, v_before, NULL);
END;
$$;--> statement-breakpoint

-- Tab 02: who may be answered from an item. Returns the item as the library lists it, with its visibility.
CREATE OR REPLACE FUNCTION app.cms_assistant_item_visibility(p_id uuid, p_visibility text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_before text; i assistant_items;
BEGIN
  IF p_visibility IS NULL OR p_visibility NOT IN ('everyone', 'members', 'staff') THEN
    RAISE EXCEPTION 'Who can see it is everyone, signed-in members, or staff only.' USING ERRCODE = '22023';
  END IF;
  SELECT x.visibility INTO v_before FROM assistant_items x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  UPDATE assistant_items SET visibility = p_visibility, updated_at = now() WHERE id = p_id RETURNING * INTO i;
  IF v_before IS DISTINCT FROM p_visibility THEN
    PERFORM app.cms_audit(v_admin, 'assistant.item_visibility', 'assistant', p_id::text, NULL,
      jsonb_build_object('visibility', v_before), jsonb_build_object('visibility', p_visibility));
  END IF;
  RETURN app.assistant_item_json(i) || jsonb_build_object('visibility', i.visibility);
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.assistant_rules_default(uuid)', 'app.assistant_rules_row(uuid)', 'app.assistant_options_json(assistant_rules)',
    'app.assistant_menu_link_json(assistant_menu_links)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app.assistant_rules(uuid)', 'app.assistant_audience(uuid)', 'app.cms_assistant_rules(uuid)',
    'app.cms_assistant_options_save(uuid, jsonb)', 'app.cms_assistant_rules_text_save(uuid, text)',
    'app.cms_assistant_link_save(uuid, uuid, uuid, uuid, text, text)', 'app.cms_assistant_link_delete(uuid)',
    'app.cms_assistant_item_visibility(uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
