-- ════════════════════════════════════════════════════════════════════════════
-- 0248 · WHERE A SHARED ANSWER GOES, THE "BOOK A DEMO" PAGE, AND A LINK PASTED IN THE CHAT (the client's assistant v2,
-- tab 13 "Share and demo", tab 15 "Demo page", and tab 09's "Web-page RAG").
--
--   assistant_share          one row per website, made the first time an admin saves its Share and demo tab: the
--                            team's email and WhatsApp number, which buttons show under an answer, the layout a
--                            shared answer is written in ({title}, {text}, {link}), and the demo page's heading,
--                            introduction and time slots
--   assistant_tutorials      the demo page's video tutorials: a title, a duration, the menu it belongs to, the video's
--                            address (YouTube or Vimeo, never an upload) and one line about it. Its identity is its
--                            id; `position` is only the order it is shown in
--   assistant_demo_requests  a visitor's request from the demo page: who, how to reach them, the slot, what they want
--                            to see, and a note. Each one is ALSO a lead in the CMS's own pipeline (cms_leads, 0168),
--                            which the admin already reads in Leads: kind "Demo request", source "Demo page", and the
--                            website's name where the lead says what it came from. No second inbox
--   assistant_chat_links     a web page a person pasted the link of in a chat: its title and readable text, kept with
--                            the chat (and deleted with it) so later questions in that chat are answered from it too,
--                            with the date it was read
--
-- NO ROW IS NOT A STATE TO GUESS ABOUT: app.assistant_share answers the defaults for a website with no row, and
-- app.assistant_share_row writes the same defaults when it makes one. Nothing invented is prefilled: no team address,
-- no time slot and no tutorial an admin did not add. The demo page with no slots asks "When would suit you" in words.
--
-- Functions only, as every assistant table: the chat and the demo page call app.assistant_share, app.assistant_demo
-- and app.assistant_demo_request with no session; the admin reads and saves through app.cms_assistant_share*, which
-- start with app.require_cms('Content') and leave one admin_audit row each.
-- ════════════════════════════════════════════════════════════════════════════

-- A list of time slots as the demo page offers them: one dimension, twelve at most, each one line of 1 to 80
-- characters with no line break, none twice. Total for any input: a NULL list, or a NULL slot in it, is FALSE.
CREATE OR REPLACE FUNCTION app.assistant_slots_ok(p text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT p IS NOT NULL AND coalesce(array_ndims(p), 1) = 1 AND cardinality(p) <= 12
    AND NOT EXISTS (SELECT 1 FROM unnest(p) s WHERE s IS NULL OR length(btrim(s)) NOT BETWEEN 1 AND 80 OR s <> btrim(s) OR s ~ '[\r\n]')
    AND (SELECT count(DISTINCT lower(s)) FROM unnest(p) s) = cardinality(p)
$$;--> statement-breakpoint

-- The buttons under an answer, as the share settings list them: a subset of the four, in the order shown, none twice.
-- Total: a NULL list, or a NULL in it, is FALSE.
CREATE OR REPLACE FUNCTION app.assistant_share_buttons_ok(p text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT p IS NOT NULL AND coalesce(array_ndims(p), 1) = 1 AND cardinality(p) <= 4
    AND NOT EXISTS (SELECT 1 FROM unnest(p) b WHERE b IS NULL OR b NOT IN ('team', 'whatsapp', 'email', 'copy'))
    AND (SELECT count(DISTINCT b) FROM unnest(p) b) = cardinality(p)
$$;--> statement-breakpoint

CREATE TABLE "assistant_share" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	-- '' is "not set". A set email opens the person's own mail app addressed to it.
	"team_email" text NOT NULL,
	-- '' lets the customer pick whom to send it to on WhatsApp; set, it is + and the country code and number, digits only.
	"team_whatsapp" text NOT NULL,
	"buttons" text[] NOT NULL,
	"layout" text NOT NULL,
	"demo_heading" text NOT NULL,
	"demo_intro" text NOT NULL,
	"demo_slots" text[] NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Every column the CHECKs read is NOT NULL, so each comparison is TRUE or FALSE, never UNKNOWN.
	CONSTRAINT "assistant_share_email_shape" CHECK ("team_email" = '' OR ("team_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("team_email") <= 254)),
	CONSTRAINT "assistant_share_whatsapp_shape" CHECK ("team_whatsapp" = '' OR "team_whatsapp" ~ '^\+[1-9][0-9]{6,14}$'),
	CONSTRAINT "assistant_share_buttons_valid" CHECK (app.assistant_share_buttons_ok("buttons")),
	-- A shared answer always carries the answer.
	CONSTRAINT "assistant_share_layout_usable" CHECK (length("layout") <= 2000 AND position('{text}' in "layout") > 0),
	CONSTRAINT "assistant_share_demo_text_usable" CHECK (length(btrim("demo_heading")) BETWEEN 1 AND 120 AND length("demo_intro") <= 1000),
	CONSTRAINT "assistant_share_demo_slots_valid" CHECK (app.assistant_slots_ok("demo_slots"))
);--> statement-breakpoint
ALTER TABLE "assistant_share" ADD CONSTRAINT "assistant_share_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_share" ADD CONSTRAINT "assistant_share_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_share" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_share" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- `layout` always holds "{text}" (its CHECK), so it is never an organisation's id: the app role reads no row directly.
CREATE POLICY "assistant_share_functions_only" ON "assistant_share" FOR SELECT USING ("layout" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "assistant_tutorials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"title" text NOT NULL,
	-- '' or minutes and seconds ("3:30"), or hours too ("1:05:00").
	"duration" text NOT NULL,
	-- '' is "No menu"; else a menu's path as the admin picked it ("Design Studio › Size chart").
	"menu" text NOT NULL,
	"url" text NOT NULL,
	"description" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_tutorials_title_usable" CHECK (length(btrim("title")) BETWEEN 1 AND 120),
	CONSTRAINT "assistant_tutorials_duration_shape" CHECK ("duration" = '' OR "duration" ~ '^([0-9]{1,2}:)?[0-9]{1,3}:[0-5][0-9]$'),
	CONSTRAINT "assistant_tutorials_menu_short" CHECK (length("menu") <= 160 AND "menu" = btrim("menu")),
	-- A YouTube or Vimeo address over https: nothing else is shown, and nothing is uploaded.
	CONSTRAINT "assistant_tutorials_url_video" CHECK (length("url") <= 500 AND "url" !~ '[[:space:]]'
		AND "url" ~ '^https://((www|m|music)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|player\.vimeo\.com)/'),
	CONSTRAINT "assistant_tutorials_description_short" CHECK (length("description") <= 200 AND "description" !~ '[\r\n]'),
	CONSTRAINT "assistant_tutorials_position_valid" CHECK ("position" BETWEEN 0 AND 100000)
);--> statement-breakpoint
ALTER TABLE "assistant_tutorials" ADD CONSTRAINT "assistant_tutorials_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "assistant_tutorials_order" ON "assistant_tutorials" ("website_id", "position", "created_at", "id");--> statement-breakpoint
ALTER TABLE "assistant_tutorials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_tutorials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- `url` always starts with https:// (its CHECK), so it is never an organisation's id.
CREATE POLICY "assistant_tutorials_functions_only" ON "assistant_tutorials" FOR SELECT USING ("url" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "assistant_demo_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	-- The website it was asked on. Kept by name as well: a website removed later still names its old requests.
	"website_id" uuid,
	"website_name" text NOT NULL,
	"name" text NOT NULL,
	-- How to reach them: an email, or a phone number for WhatsApp. At least one (`assistant_demo_requests_reachable`).
	"email" text,
	"phone" text,
	"slot" text NOT NULL,
	-- NULL is "Everything".
	"interest" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_demo_requests_website_name_usable" CHECK (length(btrim("website_name")) BETWEEN 1 AND 120),
	CONSTRAINT "assistant_demo_requests_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 120),
	-- num_nonnulls is total: it counts, it never answers NULL.
	CONSTRAINT "assistant_demo_requests_reachable" CHECK (num_nonnulls("email", "phone") >= 1),
	-- The NULL case first, as its own arm, on each nullable column.
	CONSTRAINT "assistant_demo_requests_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 254)),
	CONSTRAINT "assistant_demo_requests_phone_shape" CHECK ("phone" IS NULL OR "phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$'),
	CONSTRAINT "assistant_demo_requests_slot_usable" CHECK (length(btrim("slot")) BETWEEN 1 AND 80),
	CONSTRAINT "assistant_demo_requests_interest_usable" CHECK ("interest" IS NULL OR length(btrim("interest")) BETWEEN 1 AND 160),
	CONSTRAINT "assistant_demo_requests_note_usable" CHECK ("note" IS NULL OR length(btrim("note")) BETWEEN 1 AND 1000)
);--> statement-breakpoint
ALTER TABLE "assistant_demo_requests" ADD CONSTRAINT "assistant_demo_requests_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_demo_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_demo_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- `phone` is NULL or at most 30 digits, spaces, brackets and dashes (its CHECK); an org id is 36 characters with
-- letters, so it never matches, and NULL matches nothing: the app role reads no row directly.
CREATE POLICY "assistant_demo_requests_functions_only" ON "assistant_demo_requests" FOR SELECT USING ("phone" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "assistant_chat_links" (
	"chat_id" uuid NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "assistant_chat_links_pkey" PRIMARY KEY ("chat_id", "url"),
	-- Read over https only (an http link is read at its https address), never a private address: the API checks that.
	CONSTRAINT "assistant_chat_links_url_shape" CHECK ("url" ~ '^https://[^[:space:]]+$' AND length("url") <= 2000),
	CONSTRAINT "assistant_chat_links_title_usable" CHECK (length(btrim("title")) BETWEEN 1 AND 200),
	CONSTRAINT "assistant_chat_links_text_bounded" CHECK (length(btrim("text")) BETWEEN 1 AND 60000)
);--> statement-breakpoint
ALTER TABLE "assistant_chat_links" ADD CONSTRAINT "assistant_chat_links_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "assistant_chats"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_chat_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_chat_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- `url` always starts with https:// (its CHECK), so it is never an organisation's id.
CREATE POLICY "assistant_chat_links_functions_only" ON "assistant_chat_links" FOR SELECT USING ("url" = app.current_org()::text);--> statement-breakpoint

-- ── the CMS's leads: a demo request is one ──
-- His ten kinds, and a demo request; his five sources, and the demo page; and what a lead came from, by identity.
ALTER TABLE "cms_leads" DROP CONSTRAINT "cms_leads_kind_valid";--> statement-breakpoint
ALTER TABLE "cms_leads" ADD CONSTRAINT "cms_leads_kind_valid" CHECK ("kind" IN ('costume_supply', 'tailoring_bulk', 'fabric_sourcing', 'full_costume_plan',
	'rental_request', 'embroidery_work', 'script_breakdown', 'merchandise', 'ai_services', 'general_enquiry', 'demo_request'));--> statement-breakpoint
ALTER TABLE "cms_leads" DROP CONSTRAINT "cms_leads_source_valid";--> statement-breakpoint
ALTER TABLE "cms_leads" ADD CONSTRAINT "cms_leads_source_valid" CHECK ("source" IN ('post_lead', 'send_proposal', 'consult', 'shop', 'gigs', 'demo_page'));--> statement-breakpoint
ALTER TABLE "cms_leads" DROP CONSTRAINT "cms_leads_origin_valid";--> statement-breakpoint
ALTER TABLE "cms_leads" ADD CONSTRAINT "cms_leads_origin_valid" CHECK ("origin_kind" IN ('consult_request', 'call_request', 'order', 'demo_request'));--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_lead_kind_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'costume_supply' THEN 'Costume supply' WHEN 'tailoring_bulk' THEN 'Tailoring bulk order' WHEN 'fabric_sourcing' THEN 'Fabric sourcing'
    WHEN 'full_costume_plan' THEN 'Full costume plan' WHEN 'rental_request' THEN 'Rental request' WHEN 'embroidery_work' THEN 'Embroidery work'
    WHEN 'script_breakdown' THEN 'Script breakdown' WHEN 'merchandise' THEN 'Movie merchandise' WHEN 'ai_services' THEN 'AI services'
    WHEN 'general_enquiry' THEN 'General enquiry' WHEN 'demo_request' THEN 'Demo request' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_source_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'post_lead' THEN 'Post a lead' WHEN 'send_proposal' THEN 'Send proposal' WHEN 'consult' THEN 'Consult us'
    WHEN 'shop' THEN 'Shop' WHEN 'gigs' THEN 'Freelance gigs' WHEN 'demo_page' THEN 'Demo page' END
$$;--> statement-breakpoint
-- What a demo request came from, in words for the lead's "Came from": the website, the slot, what they want to see and their note.
CREATE OR REPLACE FUNCTION app.assistant_demo_origin(p_id uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT 'Demo page of ' || d.website_name || ' · ' || d.slot || coalesce(' · wants to see ' || d.interest, '') || coalesce(' · “' || d.note || '”', '')
  FROM assistant_demo_requests d WHERE d.id = p_id
$$;--> statement-breakpoint
-- 0168's Leads, with what a demo request came from.
CREATE OR REPLACE FUNCTION app.cms_leads() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN jsonb_build_object('today', app.cms_today(),
    'admins', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email)) ORDER BY u.created_at, u.id)
      FROM users u WHERE u.is_platform_admin AND u.disabled_at IS NULL), '[]'::jsonb),
    'leads', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'ref', 'LD-' || l.num, 'name', l.name, 'org', coalesce(l.organisation, ''),
        'type', app.cms_lead_kind_name(l.kind), 'src', app.cms_lead_source_name(l.source), 'valueMinor', l.value_minor, 'budget', l.budget_text,
        'stage', initcap(l.stage), 'ownerId', l.owner_id, 'owner', coalesce(nullif(btrim(ow.display_name), ''), ow.email, ''),
        'city', coalesce(l.city, ''), 'phone', coalesce(l.phone, ''), 'email', coalesce(l.email, ''), 'at', l.created_at, 'next', l.next_follow_up,
        'origin', CASE l.origin_kind WHEN 'order' THEN (SELECT 'OR-' || o.num FROM cms_orders o WHERE o.id = l.origin_id)
          WHEN 'consult_request' THEN (SELECT app.cms_ref(CASE r.service WHEN 'design' THEN 'INQ' WHEN 'scripts' THEN 'SCR' WHEN 'ai' THEN 'SVC'
            WHEN 'merchandise' THEN 'MER' ELSE 'ASK' END, r.id) FROM consult_requests r WHERE r.id = l.origin_id)
          WHEN 'demo_request' THEN app.assistant_demo_origin(l.origin_id)
          ELSE app.cms_ref('CALL', l.origin_id) END) ORDER BY l.created_at DESC, l.id)
      FROM cms_leads l LEFT JOIN users ow ON ow.id = l.owner_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── the defaults, once ──
-- The row a website has until an admin saves its tab: no team address, every button, the layout below, sir's demo
-- heading and a plain introduction, and no slots.
CREATE OR REPLACE FUNCTION app.assistant_share_row(p_website uuid) RETURNS assistant_share
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r assistant_share;
BEGIN
  INSERT INTO assistant_share ("website_id", "team_email", "team_whatsapp", "buttons", "layout", "demo_heading", "demo_intro", "demo_slots")
  VALUES (p_website, '', '', ARRAY['team', 'whatsapp', 'email', 'copy'], E'{title}\n\n{text}\n\n{link}', 'Book a demo',
    'See it with our team, or watch the short tutorials below first.', '{}')
  ON CONFLICT ("website_id") DO NOTHING;
  SELECT * INTO r FROM assistant_share WHERE website_id = p_website;
  RETURN r;
END;
$$;--> statement-breakpoint

-- What the chat and the demo page read, for anyone. A website with no row reads the defaults without one being written.
CREATE OR REPLACE FUNCTION app.assistant_share(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); r assistant_share;
BEGIN
  SELECT * INTO r FROM assistant_share WHERE website_id = v_website;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('websiteId', v_website, 'teamEmail', '', 'teamWhatsapp', '', 'buttons', jsonb_build_array('team', 'whatsapp', 'email', 'copy'),
      'layout', E'{title}\n\n{text}\n\n{link}',
      'demo', jsonb_build_object('heading', 'Book a demo', 'intro', 'See it with our team, or watch the short tutorials below first.', 'slots', '[]'::jsonb));
  END IF;
  RETURN jsonb_build_object('websiteId', v_website, 'teamEmail', r.team_email, 'teamWhatsapp', r.team_whatsapp, 'buttons', to_jsonb(r.buttons),
    'layout', r.layout, 'demo', jsonb_build_object('heading', r.demo_heading, 'intro', r.demo_intro, 'slots', to_jsonb(r.demo_slots)));
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.assistant_tutorial_json(t assistant_tutorials) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', t.id, 'title', t.title, 'duration', t.duration, 'menu', t.menu, 'url', t.url, 'description', t.description, 'position', t.position)
$$;--> statement-breakpoint

-- The demo page, for anyone: its text and slots, the tutorials in their order, the website's name, and its menus by
-- path (what the visitor may ask to see). The menus are the website's live rows, as its tutorials are.
CREATE OR REPLACE FUNCTION app.assistant_demo(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); w assistant_websites;
BEGIN
  SELECT * INTO w FROM assistant_websites WHERE id = v_website;
  RETURN (app.assistant_share(v_website) -> 'demo') || jsonb_build_object(
    'site', jsonb_build_object('name', w.name, 'home', w.home),
    'menus', coalesce((SELECT jsonb_agg(m.path ORDER BY m.position, m.id) FROM assistant_menus m WHERE m.website_id = v_website), '[]'::jsonb),
    'tutorials', coalesce((SELECT jsonb_agg(app.assistant_tutorial_json(t) ORDER BY t.position, t.created_at, t.id)
      FROM assistant_tutorials t WHERE t.website_id = v_website), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- A visitor's demo request: checked whole, kept, and made a lead in Leads, in one statement's transaction.
-- `p`: name, email or phone (one at least), slot, interest (NULL: everything), note.
CREATE OR REPLACE FUNCTION app.assistant_demo_request(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); w assistant_websites; v_share jsonb;
  v_name text := btrim(coalesce(p ->> 'name', '')); v_email text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_phone text := nullif(btrim(coalesce(p ->> 'phone', '')), ''); v_slot text := btrim(coalesce(p ->> 'slot', ''));
  v_interest text := nullif(btrim(coalesce(p ->> 'interest', '')), ''); v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_slots jsonb; v_id uuid;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Send the request.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO w FROM assistant_websites WHERE id = v_website;
  IF length(v_name) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Type your name, 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_email IS NULL AND v_phone IS NULL THEN RAISE EXCEPTION 'Type an email or a WhatsApp number, so the team can reach you.' USING ERRCODE = '22023'; END IF;
  IF v_email IS NOT NULL AND (v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR length(v_email) > 254) THEN
    RAISE EXCEPTION 'That email does not look right. Check it and try again.' USING ERRCODE = '22023';
  END IF;
  IF v_phone IS NOT NULL AND v_phone !~ '^\+?[0-9][0-9 ()-]{5,29}$' THEN
    RAISE EXCEPTION 'That number does not look right. Type it with its country code, such as +91 98765 43210.' USING ERRCODE = '22023';
  END IF;
  v_share := app.assistant_share(v_website);
  v_slots := v_share -> 'demo' -> 'slots';
  IF jsonb_array_length(v_slots) > 0 THEN
    IF NOT (v_slots ? v_slot) THEN RAISE EXCEPTION 'Pick one of the times offered.' USING ERRCODE = '22023'; END IF;
  ELSIF length(v_slot) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Say when would suit you, 80 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF v_interest IS NOT NULL AND length(v_interest) > 160 THEN RAISE EXCEPTION 'Pick what you would like to see from the list.' USING ERRCODE = '22023'; END IF;
  IF v_note IS NOT NULL AND length(v_note) > 1000 THEN RAISE EXCEPTION 'A note is 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  INSERT INTO assistant_demo_requests (website_id, website_name, name, email, phone, slot, interest, note)
  VALUES (v_website, w.name, v_name, v_email, v_phone, v_slot, v_interest, v_note) RETURNING id INTO v_id;
  INSERT INTO cms_leads (name, organisation, kind, source, phone, email, origin_kind, origin_id)
  VALUES (v_name, NULL, 'demo_request', 'demo_page', v_phone, v_email, 'demo_request', v_id);
  RETURN jsonb_build_object('id', v_id);
END;
$$;--> statement-breakpoint

-- ── the admin's tab ──
CREATE OR REPLACE FUNCTION app.cms_assistant_share(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid; v_share jsonb; v_demo jsonb;
BEGIN
  PERFORM app.require_cms('Content');
  v_website := app.assistant_website_of(p_website);
  v_share := app.assistant_share(v_website);
  v_demo := app.assistant_demo(v_website);
  RETURN jsonb_build_object('websiteId', v_website,
    'share', jsonb_build_object('teamEmail', v_share -> 'teamEmail', 'teamWhatsapp', v_share -> 'teamWhatsapp', 'buttons', v_share -> 'buttons', 'layout', v_share -> 'layout'),
    'demo', v_share -> 'demo', 'tutorials', v_demo -> 'tutorials', 'menus', v_demo -> 'menus',
    -- Its public id too, for the API to say where its demo page is (the admin's own screens show it already).
    'site', (v_demo -> 'site') || jsonb_build_object('publicId', (SELECT w.public_id FROM assistant_websites w WHERE w.id = v_website)));
END;
$$;--> statement-breakpoint

-- The tab's Save: the share settings and the demo page's text and slots at once, each refused in words before a CHECK
-- has to. A WhatsApp number is kept as + and its digits; one typed with 00 for the + is read so.
CREATE OR REPLACE FUNCTION app.cms_assistant_share_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; r assistant_share;
  v_email text; v_wa text; v_buttons text[]; v_layout text; v_heading text; v_intro text; v_slots text[]; k text;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR jsonb_typeof(p -> 'demo') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Send the share settings and the demo page.' USING ERRCODE = '22023';
  END IF;
  FOREACH k IN ARRAY ARRAY['teamEmail', 'teamWhatsapp', 'layout'] LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Send every share setting, empty or not.' USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF jsonb_typeof(p -> 'demo' -> 'heading') IS DISTINCT FROM 'string' OR jsonb_typeof(p -> 'demo' -> 'intro') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'Send the demo page''s heading and introduction.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'buttons') IS DISTINCT FROM 'array' OR jsonb_typeof(p -> 'demo' -> 'slots') IS DISTINCT FROM 'array'
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p -> 'buttons') e WHERE jsonb_typeof(e) <> 'string')
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(p -> 'demo' -> 'slots') e WHERE jsonb_typeof(e) <> 'string') THEN
    RAISE EXCEPTION 'Send the buttons and the time slots as lists.' USING ERRCODE = '22023';
  END IF;
  v_email := lower(btrim(p ->> 'teamEmail'));
  IF v_email <> '' AND (v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR length(v_email) > 254) THEN
    RAISE EXCEPTION 'The team email does not look right, such as team@example.com, or leave it empty.' USING ERRCODE = '22023';
  END IF;
  v_wa := regexp_replace(btrim(p ->> 'teamWhatsapp'), '[[:space:]()-]', '', 'g');
  IF v_wa LIKE '00%' THEN v_wa := '+' || substr(v_wa, 3); END IF;
  IF v_wa <> '' AND v_wa !~ '^\+[1-9][0-9]{6,14}$' THEN
    RAISE EXCEPTION 'The WhatsApp number starts with + and the country code, such as +91 98765 43210, or leave it empty.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(array_agg(b ORDER BY min_at), '{}') INTO v_buttons FROM (
    SELECT e AS b, min(o) AS min_at FROM jsonb_array_elements_text(p -> 'buttons') WITH ORDINALITY AS x(e, o) GROUP BY e) d;
  IF NOT app.assistant_share_buttons_ok(v_buttons) THEN
    RAISE EXCEPTION 'The buttons are Send to our team, WhatsApp, Email and Copy.' USING ERRCODE = '22023';
  END IF;
  v_layout := replace(p ->> 'layout', E'\r\n', E'\n');
  IF btrim(v_layout) = '' THEN v_layout := E'{title}\n\n{text}\n\n{link}'; END IF;
  IF position('{text}' in v_layout) = 0 THEN RAISE EXCEPTION 'The message layout needs {text}, where the answer goes.' USING ERRCODE = '22023'; END IF;
  IF length(v_layout) > 2000 THEN RAISE EXCEPTION 'The message layout is 2,000 characters at most.' USING ERRCODE = '22023'; END IF;
  v_heading := btrim(p -> 'demo' ->> 'heading');
  v_intro := btrim(p -> 'demo' ->> 'intro');
  IF length(v_heading) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'The demo page needs a heading, 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF length(v_intro) > 1000 THEN RAISE EXCEPTION 'The introduction is 1,000 characters at most.' USING ERRCODE = '22023'; END IF;
  -- The slots as typed, one a line: blank lines dropped, the first of two the same kept.
  SELECT coalesce(array_agg(s ORDER BY first_at), '{}') INTO v_slots FROM (
    SELECT btrim(e) AS s, min(o) AS first_at FROM jsonb_array_elements_text(p -> 'demo' -> 'slots') WITH ORDINALITY AS x(e, o)
    WHERE btrim(e) <> '' GROUP BY lower(btrim(e)), btrim(e)) d;
  IF EXISTS (SELECT 1 FROM unnest(v_slots) s WHERE length(s) > 80) THEN RAISE EXCEPTION 'A time slot is one line of 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF cardinality(v_slots) > 12 THEN RAISE EXCEPTION 'Offer twelve time slots at most.' USING ERRCODE = '22023'; END IF;
  IF NOT app.assistant_slots_ok(v_slots) THEN RAISE EXCEPTION 'Each time slot is one line, and each is different.' USING ERRCODE = '22023'; END IF;
  r := app.assistant_share_row(v_website);
  v_before := to_jsonb(r) - 'updated_at' - 'updated_by';
  UPDATE assistant_share SET team_email = v_email, team_whatsapp = v_wa, buttons = v_buttons, layout = v_layout,
    demo_heading = v_heading, demo_intro = v_intro, demo_slots = v_slots, updated_by = v_admin, updated_at = now()
  WHERE website_id = v_website RETURNING * INTO r;
  PERFORM app.cms_audit(v_admin, 'assistant.share_save', 'assistant_website', v_website::text, NULL, v_before, to_jsonb(r) - 'updated_at' - 'updated_by');
  RETURN app.cms_assistant_share(v_website);
END;
$$;--> statement-breakpoint

-- A tutorial added (p_id NULL, at the end) or changed (by its id; the website is its own). Returns the tab as read.
CREATE OR REPLACE FUNCTION app.cms_assistant_tutorial_save(p_website uuid, p_id uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid; v_before jsonb; t assistant_tutorials; k text;
  v_title text; v_duration text; v_menu text; v_url text; v_desc text;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Send the tutorial.' USING ERRCODE = '22023'; END IF;
  FOREACH k IN ARRAY ARRAY['title', 'duration', 'menu', 'url', 'description'] LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Send every field of the tutorial, empty or not.' USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF p_id IS NULL THEN
    v_website := app.assistant_website_of(p_website);
  ELSE
    SELECT * INTO t FROM assistant_tutorials WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such tutorial.' USING ERRCODE = 'P0002'; END IF;
    v_website := t.website_id;
    v_before := app.assistant_tutorial_json(t);
  END IF;
  v_title := btrim(p ->> 'title');
  v_duration := btrim(p ->> 'duration');
  v_menu := btrim(p ->> 'menu');
  v_url := btrim(p ->> 'url');
  v_desc := regexp_replace(btrim(p ->> 'description'), '[\r\n]+', ' ', 'g');
  IF length(v_title) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'A tutorial needs a title, 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_duration <> '' AND v_duration !~ '^([0-9]{1,2}:)?[0-9]{1,3}:[0-5][0-9]$' THEN
    RAISE EXCEPTION 'The duration is minutes and seconds, such as 3:30, or leave it empty.' USING ERRCODE = '22023';
  END IF;
  IF length(v_menu) > 160 THEN RAISE EXCEPTION 'Pick the menu from the list.' USING ERRCODE = '22023'; END IF;
  IF v_url = '' THEN RAISE EXCEPTION 'Paste the video''s address.' USING ERRCODE = '22023'; END IF;
  IF length(v_url) > 500 OR v_url ~ '[[:space:]]'
    OR v_url !~ '^https://((www|m|music)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|player\.vimeo\.com)/' THEN
    RAISE EXCEPTION 'Paste a YouTube or Vimeo address, starting with https://.' USING ERRCODE = '22023';
  END IF;
  IF length(v_desc) > 200 THEN RAISE EXCEPTION 'The description is one line of 200 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO assistant_tutorials (website_id, title, duration, menu, url, description, position)
    VALUES (v_website, v_title, v_duration, v_menu, v_url, v_desc,
      coalesce((SELECT max(position) + 1 FROM assistant_tutorials WHERE website_id = v_website), 0))
    RETURNING * INTO t;
    PERFORM app.cms_audit(v_admin, 'assistant.tutorial_add', 'assistant_tutorial', t.id::text, NULL, NULL, app.assistant_tutorial_json(t));
  ELSE
    UPDATE assistant_tutorials SET title = v_title, duration = v_duration, menu = v_menu, url = v_url, description = v_desc, updated_at = now()
    WHERE id = p_id RETURNING * INTO t;
    PERFORM app.cms_audit(v_admin, 'assistant.tutorial_save', 'assistant_tutorial', t.id::text, NULL, v_before, app.assistant_tutorial_json(t));
  END IF;
  RETURN app.cms_assistant_share(v_website);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_assistant_tutorial_remove(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); t assistant_tutorials;
BEGIN
  DELETE FROM assistant_tutorials WHERE id = p_id RETURNING * INTO t;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such tutorial.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'assistant.tutorial_remove', 'assistant_tutorial', t.id::text, NULL, app.assistant_tutorial_json(t), NULL);
  RETURN app.cms_assistant_share(t.website_id);
END;
$$;--> statement-breakpoint

-- One place up or down, by the tutorial's id: its website's tutorials are numbered again in the order shown, then it
-- trades places with the one before or after it. At the top (or the bottom) nothing moves.
CREATE OR REPLACE FUNCTION app.cms_assistant_tutorial_move(p_id uuid, p_dir text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid; v_at integer; v_other uuid;
BEGIN
  IF p_dir IS NULL OR p_dir NOT IN ('up', 'down') THEN RAISE EXCEPTION 'Move a tutorial up or down.' USING ERRCODE = '22023'; END IF;
  SELECT website_id INTO v_website FROM assistant_tutorials WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such tutorial.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM assistant_tutorials WHERE website_id = v_website FOR UPDATE;
  UPDATE assistant_tutorials t SET position = o.n FROM (
    SELECT id, (row_number() OVER (ORDER BY position, created_at, id) - 1)::integer AS n FROM assistant_tutorials WHERE website_id = v_website) o
  WHERE t.id = o.id AND t.position IS DISTINCT FROM o.n;
  SELECT position INTO v_at FROM assistant_tutorials WHERE id = p_id;
  SELECT id INTO v_other FROM assistant_tutorials WHERE website_id = v_website AND position = CASE WHEN p_dir = 'up' THEN v_at - 1 ELSE v_at + 1 END;
  IF v_other IS NOT NULL THEN
    UPDATE assistant_tutorials SET position = CASE WHEN id = p_id THEN CASE WHEN p_dir = 'up' THEN v_at - 1 ELSE v_at + 1 END ELSE v_at END,
      updated_at = now()
    WHERE id IN (p_id, v_other);
    PERFORM app.cms_audit(v_admin, 'assistant.tutorial_move', 'assistant_tutorial', p_id::text, NULL, jsonb_build_object('position', v_at),
      jsonb_build_object('position', CASE WHEN p_dir = 'up' THEN v_at - 1 ELSE v_at + 1 END));
  END IF;
  RETURN app.cms_assistant_share(v_website);
END;
$$;--> statement-breakpoint

-- ── a pasted page, kept with its chat ──
-- The owner's chat's pages, newest first: what later questions in that chat are answered from. None for a chat that
-- is not the owner's, or has expired.
CREATE OR REPLACE FUNCTION app.assistant_chat_links(p_chat uuid, p_website uuid, p_user uuid, p_visitor text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor);
BEGIN
  IF c.id IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('url', l.url, 'title', l.title, 'text', l.text, 'readAt', l.read_at) ORDER BY l.read_at DESC, l.url)
    FROM assistant_chat_links l WHERE l.chat_id = c.id), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- A page read for the owner's chat: kept (read again, it is replaced, with the new date), and only the newest five a chat.
-- False when the chat is not the owner's.
CREATE OR REPLACE FUNCTION app.assistant_chat_link_keep(p_chat uuid, p_website uuid, p_user uuid, p_visitor text, p_url text, p_title text, p_text text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c assistant_chats := app.assistant_chat_find(p_chat, p_website, p_user, p_visitor);
BEGIN
  IF c.id IS NULL THEN RETURN false; END IF;
  INSERT INTO assistant_chat_links (chat_id, url, title, text, read_at) VALUES (c.id, p_url, p_title, p_text, now())
  ON CONFLICT (chat_id, url) DO UPDATE SET title = excluded.title, text = excluded.text, read_at = excluded.read_at;
  DELETE FROM assistant_chat_links WHERE chat_id = c.id AND url NOT IN (
    SELECT url FROM assistant_chat_links WHERE chat_id = c.id ORDER BY read_at DESC, url LIMIT 5);
  RETURN true;
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.assistant_share_row(uuid)', 'app.assistant_tutorial_json(assistant_tutorials)', 'app.assistant_demo_origin(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app.assistant_share(uuid)', 'app.assistant_demo(uuid)', 'app.assistant_demo_request(uuid, jsonb)',
    'app.cms_assistant_share(uuid)', 'app.cms_assistant_share_save(uuid, jsonb)', 'app.cms_assistant_tutorial_save(uuid, uuid, jsonb)',
    'app.cms_assistant_tutorial_remove(uuid)', 'app.cms_assistant_tutorial_move(uuid, text)',
    'app.assistant_chat_links(uuid, uuid, uuid, text)', 'app.assistant_chat_link_keep(uuid, uuid, uuid, text, text, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
