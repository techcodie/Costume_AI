-- 0190 — SIR'S 10 DECEMBER "CONSULT US": a booked call that holds its slot,
-- the movie-project wizard's answers, and a script PDF the admin team can open.
--
-- For Ritik's review: a packages/ change.
--
-- His Ask us more page books a consulting call: a date, a half-hour time in
-- Indian Standard Time, how to call (video, phone or WhatsApp), a length, a
-- topic, who is asking and the query. His design wizard ends the same way. A
-- booked call is a call request (0124) that carries its slot, so the admin
-- queue, the lead trigger and the person's own list keep working for both.
--
--   call_requests        slot_start/slot_end (a booked call holds whole half
--                        hours), mode, phone, house, role, query, the consult
--                        request it was booked from, and a cancellation by the
--                        person who booked it.
--   call_requests_slot_free
--                        one team takes these calls, so a slot is taken across
--                        every org: two live bookings cannot overlap. Enforced
--                        here, not only on the page.
--   consult_requests     script_file_id (an uploaded PDF in org_files), and a
--                        message that may be absent where the service asks
--                        for something else instead (a script, a stage list,
--                        a choice of services).
--   consult.callHours    a platform setting: the days and hours calls run,
--                        editable from the CMS, checked whole.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns.

-- ── 1. Choices and rows, checked whole ──
-- Total: any input, including NULL, gives TRUE or FALSE, never NULL.
CREATE OR REPLACE FUNCTION app.consult_choice(p_value jsonb, p_allowed text[]) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_typeof(p_value) = 'string' AND (p_value #>> '{}') = ANY (p_allowed), false)
$$;--> statement-breakpoint
-- One or more distinct choices from the list (at least p_min).
CREATE OR REPLACE FUNCTION app.consult_choices(p_value jsonb, p_allowed text[], p_min integer) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_value) < p_min OR jsonb_array_length(p_value) > coalesce(array_length(p_allowed, 1), 0) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_value) e WHERE NOT app.consult_choice(e, p_allowed)) THEN RETURN false; END IF;
  RETURN (SELECT count(DISTINCT e) FROM jsonb_array_elements(p_value) e) = jsonb_array_length(p_value);
END;
$$;--> statement-breakpoint
-- His character rows: a name, a role from his list, the look, a reference, and where in the film they appear (a% to b%).
CREATE OR REPLACE FUNCTION app.consult_cast_valid(p_value jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE r jsonb; k text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'array' OR jsonb_array_length(p_value) NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;
  FOR r IN SELECT e FROM jsonb_array_elements(p_value) e LOOP
    IF jsonb_typeof(r) <> 'object' THEN RETURN false; END IF;
    FOR k IN SELECT jsonb_object_keys(r) LOOP
      IF NOT (k = ANY (ARRAY['name', 'role', 'look', 'ref', 'from', 'to'])) THEN RETURN false; END IF;
    END LOOP;
    IF NOT (app.consult_text(r -> 'name', 120)
        AND app.consult_choice(r -> 'role', ARRAY['Lead', 'Co-lead', 'Supporting', 'Antagonist', 'Cameo', 'Ensemble', 'Child', 'Dancer'])
        AND (NOT (r ? 'look') OR app.consult_text(r -> 'look', 600))
        AND (NOT (r ? 'ref') OR app.consult_text(r -> 'ref', 300))
        AND app.consult_whole_number(r -> 'from', 0, 100)
        AND app.consult_whole_number(r -> 'to', 0, 100)) THEN
      RETURN false;
    END IF;
    IF (r ->> 'from')::numeric > (r ->> 'to')::numeric THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint

-- ── 2. What each service asks, now with his 10 December pages ──
-- Every key 0152 accepted is still accepted, so the requests already stored stay valid.
-- (apps/api/src/consult/services.ts is the same list, for the API.)
--   design        characters?, shootDays?, and his wizard: kind?, industry?, genres?, want?, cast?, refs?,
--                 songs?, scenes?, locations?, exactBudget?, timeline?, scope?, remarks?
--   merchandise   items, pieces, deliverBy?
--   scripts       scripts?, pages?, deadline?, and his stages: characterNotes?, world?, beats?, tone?,
--                 ideas?, genreMix?, deliverAs?
--   ai            services (0152's list), or implement (his six services), or both
--   ask           nothing
CREATE OR REPLACE FUNCTION app.consult_details_valid(p_service text, p_details jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text; allowed text[]; services jsonb;
  genres text[] := ARRAY['Period drama', 'Mythology', 'Historical war', 'Fantasy', 'Sci-fi', 'Romance', 'Crime thriller', 'Comedy',
                         'Biopic', 'Horror', 'Family drama', 'Western', 'Animation'];
BEGIN
  IF p_service IS NULL OR p_details IS NULL OR jsonb_typeof(p_details) <> 'object' THEN RETURN false; END IF;
  allowed := CASE p_service
    WHEN 'design' THEN ARRAY['characters', 'shootDays', 'kind', 'industry', 'genres', 'want', 'cast', 'refs', 'songs', 'scenes',
                             'locations', 'exactBudget', 'timeline', 'scope', 'remarks']
    WHEN 'merchandise' THEN ARRAY['items', 'pieces', 'deliverBy']
    WHEN 'scripts' THEN ARRAY['scripts', 'pages', 'deadline', 'characterNotes', 'world', 'beats', 'tone', 'ideas', 'genreMix', 'deliverAs']
    WHEN 'ai' THEN ARRAY['services', 'implement']
    WHEN 'ask' THEN ARRAY[]::text[]
    ELSE NULL END;
  -- A service he does not offer is consult_requests_service_valid's to refuse, by its own name.
  IF allowed IS NULL THEN RETURN true; END IF;
  FOR k IN SELECT jsonb_object_keys(p_details) LOOP
    IF NOT (k = ANY (allowed)) THEN RETURN false; END IF;
  END LOOP;
  IF p_service = 'design' THEN
    RETURN (NOT (p_details ? 'characters') OR app.consult_whole_number(p_details -> 'characters', 1, 5000))
       AND (NOT (p_details ? 'shootDays') OR app.consult_whole_number(p_details -> 'shootDays', 1, 1000))
       AND (NOT (p_details ? 'kind') OR app.consult_choice(p_details -> 'kind', ARRAY['Feature film', 'OTT series', 'Web series',
             'TV serial', 'Short film', 'Documentary', 'Ad film / TVC', 'Music video', 'Theatre / stage', 'Fashion show', 'Photoshoot',
             'Event / wedding']))
       AND (NOT (p_details ? 'industry') OR app.consult_choice(p_details -> 'industry', ARRAY['Bollywood', 'Hollywood', 'Kollywood',
             'Tollywood', 'Nollywood', 'K-cinema', 'European film', 'OTT series', 'Ad film / TVC', 'Theatre', 'Music video']))
       AND (NOT (p_details ? 'genres') OR app.consult_choices(p_details -> 'genres', genres, 1))
       AND (NOT (p_details ? 'want') OR app.consult_choices(p_details -> 'want', ARRAY['Lead characters', 'Supporting cast',
             'Villains / antagonists', 'Ensemble and groups', 'Background crowd', 'Child artists', 'Dance and song costumes',
             'Fantasy / creature looks'], 1))
       AND (NOT (p_details ? 'cast') OR app.consult_cast_valid(p_details -> 'cast'))
       AND (NOT (p_details ? 'refs') OR app.consult_text(p_details -> 'refs', 2000))
       AND (NOT (p_details ? 'songs') OR app.consult_whole_number(p_details -> 'songs', 0, 200))
       AND (NOT (p_details ? 'scenes') OR app.consult_whole_number(p_details -> 'scenes', 0, 5000))
       AND (NOT (p_details ? 'locations') OR app.consult_whole_number(p_details -> 'locations', 0, 2000))
       AND (NOT (p_details ? 'exactBudget') OR app.consult_text(p_details -> 'exactBudget', 120))
       AND (NOT (p_details ? 'timeline') OR app.consult_choice(p_details -> 'timeline', ARRAY['Under 1 month', '1–3 months',
             '3–6 months', '6–12 months', 'Over a year', 'Flexible']))
       AND (NOT (p_details ? 'scope') OR app.consult_choice(p_details -> 'scope', ARRAY['design', 'make']))
       AND (NOT (p_details ? 'remarks') OR app.consult_text(p_details -> 'remarks', 2000));
  ELSIF p_service = 'merchandise' THEN
    RETURN app.consult_text(p_details -> 'items', 300)
       AND app.consult_whole_number(p_details -> 'pieces', 1, 1000000)
       AND (NOT (p_details ? 'deliverBy') OR app.consult_day(p_details -> 'deliverBy'));
  ELSIF p_service = 'scripts' THEN
    RETURN (NOT (p_details ? 'scripts') OR app.consult_whole_number(p_details -> 'scripts', 1, 500))
       AND (NOT (p_details ? 'pages') OR app.consult_whole_number(p_details -> 'pages', 1, 20000))
       AND (NOT (p_details ? 'deadline') OR app.consult_day(p_details -> 'deadline'))
       AND (NOT (p_details ? 'characterNotes') OR app.consult_text(p_details -> 'characterNotes', 4000))
       AND (NOT (p_details ? 'world') OR app.consult_text(p_details -> 'world', 4000))
       AND (NOT (p_details ? 'beats') OR app.consult_text(p_details -> 'beats', 4000))
       AND (NOT (p_details ? 'tone') OR app.consult_text(p_details -> 'tone', 4000))
       AND (NOT (p_details ? 'ideas') OR app.consult_choice(p_details -> 'ideas', ARRAY['10', '20', '30']))
       AND (NOT (p_details ? 'genreMix') OR app.consult_choice(p_details -> 'genreMix', ARRAY['Mixed genres'] || genres))
       AND (NOT (p_details ? 'deliverAs') OR app.consult_choice(p_details -> 'deliverAs', ARRAY['Documents', 'One-page outlines', 'Full treatments']));
  ELSIF p_service = 'ai' THEN
    -- One list or the other, at least one service between them.
    IF NOT (p_details ? 'services' OR p_details ? 'implement') THEN RETURN false; END IF;
    IF p_details ? 'implement' AND NOT app.consult_choices(p_details -> 'implement', ARRAY['design_map', 'scene_research', 'content_studio',
         'costume_intelligence', 'admin_dashboards', 'design_studio'], 1) THEN
      RETURN false;
    END IF;
    IF NOT (p_details ? 'services') THEN RETURN true; END IF;
    services := p_details -> 'services';
    IF services IS NULL OR jsonb_typeof(services) <> 'array' OR jsonb_array_length(services) NOT BETWEEN 1 AND 6 THEN RETURN false; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(services) e
               WHERE jsonb_typeof(e) <> 'string'
                  OR NOT ((e #>> '{}') = ANY (ARRAY['research', 'breakdown', 'transcription', 'images', 'budgeting', 'other']))) THEN
      RETURN false;
    END IF;
    RETURN (SELECT count(DISTINCT e) FROM jsonb_array_elements(services) e) = jsonb_array_length(services);
  END IF;
  RETURN true; -- ask: nothing more, and the loop above refused any key
END;
$$;--> statement-breakpoint

-- ── 3. consult_requests: a script PDF, and a message only where the service needs one ──
ALTER TABLE "consult_requests" ADD COLUMN "script_file_id" uuid;--> statement-breakpoint
-- RESTRICT: the file a request points at cannot be deleted from under the admin team (files.ts answers 409).
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_script_file_id_fk" FOREIGN KEY ("script_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "consult_requests" ALTER COLUMN "message" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "consult_requests" DROP CONSTRAINT "consult_requests_message_usable";--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_message_usable" CHECK ("message" IS NULL OR (btrim("message") <> '' AND length("message") <= 4000));--> statement-breakpoint
-- A request says something: a message, or for the wizard a script PDF instead of a brief, or for scripts and
-- AI services their own answers (their details are required by consult_details_valid and the API).
-- Every arm says IS NOT NULL before it compares, so none can be UNKNOWN.
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_says_something" CHECK (
	"message" IS NOT NULL
	OR ("service" IS NOT NULL AND "service" IN ('scripts', 'ai'))
	OR ("service" IS NOT NULL AND "service" = 'design' AND "script_file_id" IS NOT NULL));--> statement-breakpoint

-- ── 4. call_requests: a booked call ──
ALTER TABLE "call_requests" DROP CONSTRAINT "call_requests_topic_valid";--> statement-breakpoint
-- The Support panel's four, and his Ask us more five, in his words.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_topic_valid" CHECK ("topic" IS NOT NULL AND "topic" IN ('Product demo', 'Pricing & plans', 'Customisation',
	'Support', 'Costume design for a movie', 'Movie merchandise', 'Scripts and scene research', 'AI services', 'Something else'));--> statement-breakpoint
ALTER TABLE "call_requests" DROP CONSTRAINT "call_requests_minutes_valid";--> statement-breakpoint
-- His lengths are 20, 30 and 45 minutes; the Support panel's 15 and 60 stay.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_minutes_valid" CHECK ("minutes" IS NOT NULL AND "minutes" IN (15, 20, 30, 45, 60));--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "slot_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "slot_end" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "mode" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "house" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "query" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "consult_request_id" uuid;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
-- A call booked from a request goes with it.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_consult_request_id_fk" FOREIGN KEY ("consult_request_id") REFERENCES "consult_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_cancelled_by_fk" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- A slot is whole half hours: it starts on one (IST is UTC+5:30, so an IST half hour is a UTC half hour), and lasts the
-- call's length rounded up to half hours (20 and 30 hold one, 45 and 60 hold two). Both ends or neither.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_slot_shape" CHECK (
	("slot_start" IS NULL AND "slot_end" IS NULL)
	OR ("slot_start" IS NOT NULL AND "slot_end" IS NOT NULL AND "minutes" IS NOT NULL
		AND mod(extract(epoch FROM "slot_start")::bigint, 1800) = 0
		AND "slot_end" - "slot_start" = make_interval(mins => (("minutes" + 29) / 30) * 30)));--> statement-breakpoint
-- A booking is whole: a slot, how to call, a phone, and what it is about (a query, or the request it was booked from),
-- in IST, and its slot is the very date and time the row says. A Support-panel request has none of these.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_booking_whole" CHECK (
	("slot_start" IS NULL AND "mode" IS NULL AND "phone" IS NULL AND "house" IS NULL AND "role" IS NULL AND "query" IS NULL
		AND "consult_request_id" IS NULL)
	OR ("slot_start" IS NOT NULL AND "mode" IS NOT NULL AND "phone" IS NOT NULL
		AND ("query" IS NOT NULL OR "consult_request_id" IS NOT NULL)
		AND "time_zone" IS NOT NULL AND "time_zone" = 'Asia/Kolkata' AND "on_date" IS NOT NULL AND "at_time" IS NOT NULL
		-- CASE, so a malformed time is call_requests_at_time_shape's to refuse rather than a cast error here.
		AND coalesce(("slot_start" AT TIME ZONE 'Asia/Kolkata')
			= ("on_date" + CASE WHEN "at_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN "at_time"::time END), false)));--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_mode_valid" CHECK ("mode" IS NULL OR "mode" IN ('Video call', 'Phone call', 'WhatsApp call'));--> statement-breakpoint
-- His form asks for at least eight digits.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_phone_shape" CHECK ("phone" IS NULL
	OR ("phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$' AND length(regexp_replace("phone", '[^0-9]', '', 'g')) >= 8));--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_house_usable" CHECK ("house" IS NULL OR (btrim("house") <> '' AND length("house") <= 200));--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_role_valid" CHECK ("role" IS NULL
	OR "role" IN ('Costume designer', 'Producer', 'Director', 'Production house', 'Brand or label'));--> statement-breakpoint
-- His counter: ten characters at least, 600 at most.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_query_usable" CHECK ("query" IS NULL OR (length(btrim("query")) >= 10 AND length("query") <= 600));--> statement-breakpoint
-- Cancelled says who and when, only a booking is cancelled, and a cancelled call is closed for good.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_cancelled_whole" CHECK (
	("cancelled_at" IS NULL AND "cancelled_by" IS NULL)
	OR ("cancelled_at" IS NOT NULL AND "cancelled_by" IS NOT NULL AND "slot_start" IS NOT NULL
		AND "status" IS NOT NULL AND "status" = 'closed'));--> statement-breakpoint
-- One team takes the calls, so two live bookings never overlap, whichever org booked them. A cancelled, declined
-- or closed call frees its slot (declining closes it: 0168's admin_decide_call).
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_slot_free" EXCLUDE USING gist (tstzrange("slot_start", "slot_end", '[)') WITH &&)
	WHERE ("slot_start" IS NOT NULL AND "cancelled_at" IS NULL AND "status" <> 'closed');--> statement-breakpoint
CREATE INDEX "call_requests_mine_idx" ON "call_requests" ("org_id", "user_id", "created_at" DESC);--> statement-breakpoint

-- ── 5. The hours calls run: his Mon–Sat, an admin can change them ──
-- days: ISO weekdays (1 Monday … 7 Sunday); opens/closes: half hours, opens first; an optional break inside them.
CREATE OR REPLACE FUNCTION app.consult_half_hour(p_value jsonb) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_typeof(p_value) = 'string' AND (p_value #>> '{}') ~ '^([01][0-9]|2[0-3]):(00|30)$', false)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.consult_hours_valid(p_value jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'object' THEN RETURN false; END IF;
  FOR k IN SELECT jsonb_object_keys(p_value) LOOP
    IF NOT (k = ANY (ARRAY['days', 'opens', 'closes', 'breakFrom', 'breakTo'])) THEN RETURN false; END IF;
  END LOOP;
  IF jsonb_typeof(p_value -> 'days') IS DISTINCT FROM 'array' OR jsonb_array_length(p_value -> 'days') NOT BETWEEN 1 AND 7 THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_value -> 'days') e WHERE NOT app.consult_whole_number(e, 1, 7)) THEN RETURN false; END IF;
  IF (SELECT count(DISTINCT (e #>> '{}')::numeric) FROM jsonb_array_elements(p_value -> 'days') e) <> jsonb_array_length(p_value -> 'days') THEN
    RETURN false;
  END IF;
  IF NOT (app.consult_half_hour(p_value -> 'opens') AND app.consult_half_hour(p_value -> 'closes')) THEN RETURN false; END IF;
  -- Fixed-width HH:MM compares as text, byte by byte.
  IF NOT ((p_value ->> 'opens') COLLATE "C" < (p_value ->> 'closes') COLLATE "C") THEN RETURN false; END IF;
  IF (p_value ? 'breakFrom') <> (p_value ? 'breakTo') THEN RETURN false; END IF;
  IF p_value ? 'breakFrom' THEN
    IF NOT (app.consult_half_hour(p_value -> 'breakFrom') AND app.consult_half_hour(p_value -> 'breakTo')) THEN RETURN false; END IF;
    IF NOT ((p_value ->> 'opens') COLLATE "C" < (p_value ->> 'breakFrom') COLLATE "C"
        AND (p_value ->> 'breakFrom') COLLATE "C" < (p_value ->> 'breakTo') COLLATE "C"
        AND (p_value ->> 'breakTo') COLLATE "C" < (p_value ->> 'closes') COLLATE "C") THEN
      RETURN false;
    END IF;
  END IF;
  RETURN true;
END;
$$;--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES ('consult.callHours', '{"days": [1, 2, 3, 4, 5, 6], "opens": "10:00", "closes": "18:00", "breakFrom": "13:00", "breakTo": "14:00"}'::jsonb)
	ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_consult_call_hours" CHECK ("key" <> 'consult.callHours'
	OR ("value" IS NOT NULL AND app.consult_hours_valid("value")));--> statement-breakpoint

-- ── 6. Which half hours are taken: times only, never who booked them ──
CREATE OR REPLACE FUNCTION app.consult_busy(p_from timestamptz, p_to timestamptz) RETURNS TABLE ("from" timestamptz, "to" timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  -- A member asks (current_org raises when no org is set), about at most nine weeks.
  IF app.current_org() IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to <= p_from OR p_to - p_from > interval '63 days' THEN
    RAISE EXCEPTION 'Ask about at most nine weeks.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY SELECT c.slot_start, c.slot_end FROM call_requests c
    WHERE c.slot_start IS NOT NULL AND c.cancelled_at IS NULL AND c.status <> 'closed' AND c.slot_start < p_to AND c.slot_end > p_from
    ORDER BY c.slot_start;
END;
$$;--> statement-breakpoint
-- His CMS sets the hours. The value is checked whole (platform_settings_consult_call_hours), and audited.
CREATE OR REPLACE FUNCTION app.cms_consult_hours_set(p_value jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_was jsonb;
BEGIN
  IF NOT app.consult_hours_valid(p_value) THEN
    RAISE EXCEPTION 'Pick at least one day, and opening and closing times on the half hour, opening first.' USING ERRCODE = '22023';
  END IF;
  SELECT value INTO v_was FROM platform_settings WHERE key = 'consult.callHours';
  INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ('consult.callHours', p_value, v_admin, now())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  PERFORM app.cms_audit(v_admin, 'consult.hours', 'setting', 'consult.callHours', NULL, v_was, p_value);
END;
$$;--> statement-breakpoint
-- Where a request's script PDF is, for a short download link. Admin team only, and every opening is audited.
-- The name is returned for the button; it is never written to the audit row.
CREATE OR REPLACE FUNCTION app.cms_consult_script(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_out jsonb;
BEGIN
  SELECT jsonb_build_object('key', f.storage_key, 'contentType', f.content_type, 'name', f.original_name) INTO v_out
  FROM consult_requests r JOIN org_files f ON f.id = r.script_file_id WHERE r.id = p_id;
  IF v_out IS NULL THEN RAISE EXCEPTION 'This request has no script attached.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'consult.script.open', 'consult_request', p_id::text, NULL, NULL, NULL);
  RETURN v_out;
END;
$$;--> statement-breakpoint

-- ── 7. What his CMS reads, with the bookings in it ──
CREATE OR REPLACE FUNCTION app.cms_consult_subject(p_service text, p_production text, p_details jsonb, p_message text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_service
    WHEN 'design' THEN coalesce(p_production, left(p_message, 80), 'Script attached')
    WHEN 'scripts' THEN coalesce(p_production, (p_details ->> 'scripts') || CASE WHEN p_details ->> 'scripts' = '1' THEN ' script' ELSE ' scripts' END,
      left(p_message, 80), 'Script request')
    WHEN 'ai' THEN coalesce(
      (SELECT string_agg(CASE e #>> '{}' WHEN 'design_map' THEN 'Design mapping' WHEN 'scene_research' THEN 'Scene research'
          WHEN 'content_studio' THEN 'Content studio' WHEN 'costume_intelligence' THEN 'Costume intelligence'
          WHEN 'admin_dashboards' THEN 'Admin dashboards' WHEN 'design_studio' THEN 'Design studio' ELSE 'Something else' END, ', ')
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_details -> 'implement') = 'array' THEN p_details -> 'implement' ELSE '[]'::jsonb END) e),
      (SELECT string_agg(CASE e #>> '{}' WHEN 'research' THEN 'Costume research' WHEN 'breakdown' THEN 'Script breakdowns'
          WHEN 'transcription' THEN 'Transcription' WHEN 'images' THEN 'Reference images' WHEN 'budgeting' THEN 'Budgets' ELSE 'Something else' END, ', ')
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_details -> 'services') = 'array' THEN p_details -> 'services' ELSE '[]'::jsonb END) e),
      'AI services')
    WHEN 'merchandise' THEN coalesce(p_production || ' · ', '') || (p_details ->> 'items')
    ELSE coalesce(left(p_message, 80), '-') END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_consult() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN jsonb_build_object(
    'hours', (SELECT value FROM platform_settings WHERE key = 'consult.callHours'),
    'requests', coalesce((SELECT jsonb_agg(x.v ORDER BY x.at DESC, x.id) FROM (
      SELECT r.id, r.created_at AS at, jsonb_build_object('id', r.id, 'kind', 'consult',
          'ref', app.cms_ref(CASE r.service WHEN 'design' THEN 'INQ' WHEN 'scripts' THEN 'SCR' WHEN 'ai' THEN 'SVC' WHEN 'merchandise' THEN 'MER' ELSE 'ASK' END, r.id),
          'type', app.cms_consult_type(r.service), 'service', r.service, 'who', coalesce(nullif(btrim(u.display_name), ''), u.email, r.contact_name),
          'role', app.cms_role_of(u.persona), 'org', o.name,
          'title', app.cms_consult_subject(r.service, r.production_name, r.details, r.message),
          'scope', CASE r.details ->> 'scope' WHEN 'design' THEN 'Design only' WHEN 'make' THEN 'Design and manufacture' ELSE '-' END,
          'budget', coalesce(r.budget, '-'), 'chan', r.updates_via, 'at', r.created_at, 'status', app.cms_consult_status_name(r.status),
          'message', r.message, 'contact', r.contact_name, 'email', r.contact_email, 'phone', r.contact_phone,
          'startOn', r.start_on, 'details', r.details, 'production', r.production_name, 'hasScript', r.script_file_id IS NOT NULL) AS v
      FROM consult_requests r JOIN orgs o ON o.id = r.org_id LEFT JOIN users u ON u.id = r.user_id
      UNION ALL
      SELECT c.id, c.created_at, jsonb_build_object('id', c.id, 'kind', 'call', 'ref', app.cms_ref('CALL', c.id), 'type', 'Call booking',
          'who', coalesce(nullif(btrim(u.display_name), ''), u.email, c.name), 'role', app.cms_role_of(u.persona), 'org', o.name,
          'title', c.topic || ' · ' || to_char(c.on_date, 'FMDD Mon') || ', ' || c.at_time, 'scope', '-', 'budget', '-', 'chan', c.updates_via,
          'at', c.created_at,
          'status', CASE WHEN c.cancelled_at IS NOT NULL THEN 'Cancelled' ELSE app.cms_consult_status_name(c.status) END,
          'message', coalesce(c.query, c.topic || ', ' || c.minutes || ' minutes, ' || c.time_zone),
          'contact', c.name, 'email', c.email, 'phone', coalesce(c.phone, u.phone), 'startOn', c.on_date, 'details', '{}'::jsonb,
          'topic', c.topic, 'slot', c.slot_start, 'minutes', c.minutes, 'mode', c.mode, 'house', c.house, 'asA', c.role,
          'requestId', c.consult_request_id, 'cancelledAt', c.cancelled_at) AS v
      FROM call_requests c JOIN orgs o ON o.id = c.org_id LEFT JOIN users u ON u.id = c.user_id
    ) x), '[]'::jsonb),
    'care', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'subject', m.subject, 'body', m.body, 'contact', m.contact, 'page', m.page,
        'org', o.name, 'from', coalesce(nullif(btrim(u.display_name), ''), u.email), 'at', m.created_at, 'handledAt', m.handled_at,
        'status', CASE WHEN m.handled_at IS NULL THEN 'New' ELSE 'Done' END) ORDER BY m.created_at DESC, m.id)
      FROM care_messages m JOIN orgs o ON o.id = m.org_id JOIN users u ON u.id = m.user_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- A call booked on his pages is a lead of the kind its topic names. One booked from a request is not a second lead:
-- the request already made one. Support stays out, as before.
CREATE OR REPLACE FUNCTION app.cms_lead_from_call() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.topic = 'Support' OR NEW.consult_request_id IS NOT NULL THEN RETURN NULL; END IF;
  INSERT INTO cms_leads (name, organisation, kind, source, user_id, city, phone, email, origin_kind, origin_id, created_at)
  SELECT left(btrim(NEW.name), 120), nullif(left(btrim(o.name), 200), ''),
    CASE NEW.topic WHEN 'Costume design for a movie' THEN 'full_costume_plan' WHEN 'Movie merchandise' THEN 'merchandise'
      WHEN 'Scripts and scene research' THEN 'script_breakdown' WHEN 'AI services' THEN 'ai_services' ELSE 'general_enquiry' END,
    'consult', NEW.user_id, u.city, app.cms_lead_phone(coalesce(NEW.phone, u.phone)), app.cms_lead_email(NEW.email), 'call_request', NEW.id, NEW.created_at
  FROM orgs o LEFT JOIN users u ON u.id = NEW.user_id WHERE o.id = NEW.org_id
  ON CONFLICT (origin_kind, origin_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- 0168's decision, which now refuses a call the person cancelled: a cancelled call is closed for good.
CREATE OR REPLACE FUNCTION app.admin_decide_call(p_id uuid, p_decision text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before text; v_cancelled timestamptz;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('confirmed', 'declined') THEN
    RAISE EXCEPTION 'Confirm the call or decline it.' USING ERRCODE = '22023';
  END IF;
  SELECT decision, cancelled_at INTO v_before, v_cancelled FROM call_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such call request.' USING ERRCODE = 'P0002'; END IF;
  IF v_cancelled IS NOT NULL THEN RAISE EXCEPTION 'The person cancelled this call.' USING ERRCODE = '22023'; END IF;
  IF v_before IS NOT DISTINCT FROM p_decision THEN
    RAISE EXCEPTION 'The call is already %.', p_decision USING ERRCODE = '22023';
  END IF;
  UPDATE call_requests SET decision = p_decision, decided_at = now(), decided_by = v_admin,
    handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin),
    status = CASE WHEN p_decision = 'confirmed' THEN 'scheduled' ELSE 'closed' END
  WHERE id = p_id;
  PERFORM app.admin_audit_write(v_admin, 'care.call.decide', 'call_request', p_id::text, p_reason,
    jsonb_build_object('decision', v_before), jsonb_build_object('decision', p_decision));
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.consult_busy(timestamptz, timestamptz)', 'app.cms_consult_hours_set(jsonb)', 'app.cms_consult_script(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
