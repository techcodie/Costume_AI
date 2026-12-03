-- 0152 — THE TEACHER'S "CONSULT US" (his 30 November top menu), and the
-- decision on a call request.
--
-- For Ritik's review: a packages/ change.
--
-- His menu names five services under Consult us — Design a movie project,
-- Manufacture movie merchandise, Prepare multiple scripts, Implement AI
-- services, Ask us more — and his file draws nothing behind them. What is
-- kept here is what a studio sends:
--
--   consult_requests   one request for one service: the answers every service
--                      shares as columns (the production's name, its kind of
--                      work, when it starts, a rough budget as typed, the
--                      message), the answers only one service asks in a
--                      `details` object that its own function validates, who
--                      to reply to, and where the team has got to with it
--                      (new → in progress → answered → closed).
--
-- The team reads them in the platform console, beside the care messages and
-- call requests (0133), through SECURITY DEFINER functions that require a
-- platform administrator and write one admin_audit row per change.
--
-- Call requests (0124) gain what the team decided — confirmed or declined —
-- so the person who asked can see it, and a 15-minute length: the teacher's
-- Support panel offers "Pick a 15-minute slot".
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns (pinned in
-- the constraint tests' LOAD_BEARING list).

-- ── 1. A service's own answers, checked whole ──
-- Total: any input, including NULL, gives TRUE or FALSE, never NULL — the
-- CHECK below must not be satisfied by UNKNOWN.
CREATE OR REPLACE FUNCTION app.consult_whole_number(p_value jsonb, p_low numeric, p_high numeric) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  -- CASE, not AND: SQL does not promise to test the type before it casts, and a string cast to numeric raises.
  SELECT CASE WHEN p_value IS NOT NULL AND jsonb_typeof(p_value) = 'number'
    THEN coalesce((p_value::text)::numeric = trunc((p_value::text)::numeric)
              AND (p_value::text)::numeric BETWEEN p_low AND p_high, false)
    ELSE false END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.consult_day(p_value jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v text;
BEGIN
  IF p_value IS NULL OR jsonb_typeof(p_value) <> 'string' THEN RETURN false; END IF;
  v := p_value #>> '{}';
  IF v !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
  -- A day that exists: 2027-02-30 is refused rather than rolled into March.
  RETURN to_char(make_date(substr(v, 1, 4)::int, substr(v, 6, 2)::int, substr(v, 9, 2)::int), 'YYYY-MM-DD') = v;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.consult_text(p_value jsonb, p_max integer) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_typeof(p_value) = 'string' AND btrim(p_value #>> '{}') <> '' AND length(p_value #>> '{}') <= p_max, false)
$$;--> statement-breakpoint
-- What each service asks beyond the shared questions (apps/api/src/consult/services.ts is the same list, for the form):
--   design        characters?, shootDays?
--   merchandise   items, pieces, deliverBy?
--   scripts       scripts, pages?, deadline?
--   ai            services (one or more of research, breakdown, transcription, images, budgeting, other)
--   ask           nothing
CREATE OR REPLACE FUNCTION app.consult_details_valid(p_service text, p_details jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text; allowed text[]; services jsonb;
BEGIN
  IF p_service IS NULL OR p_details IS NULL OR jsonb_typeof(p_details) <> 'object' THEN RETURN false; END IF;
  allowed := CASE p_service
    WHEN 'design' THEN ARRAY['characters', 'shootDays']
    WHEN 'merchandise' THEN ARRAY['items', 'pieces', 'deliverBy']
    WHEN 'scripts' THEN ARRAY['scripts', 'pages', 'deadline']
    WHEN 'ai' THEN ARRAY['services']
    WHEN 'ask' THEN ARRAY[]::text[]
    ELSE NULL END;
  -- A service he does not offer is consult_requests_service_valid's to refuse, by its own name; this check judges only a known service's answers.
  IF allowed IS NULL THEN RETURN true; END IF;
  FOR k IN SELECT jsonb_object_keys(p_details) LOOP
    IF NOT (k = ANY (allowed)) THEN RETURN false; END IF;
  END LOOP;
  IF p_service = 'design' THEN
    RETURN (NOT (p_details ? 'characters') OR app.consult_whole_number(p_details -> 'characters', 1, 5000))
       AND (NOT (p_details ? 'shootDays') OR app.consult_whole_number(p_details -> 'shootDays', 1, 1000));
  ELSIF p_service = 'merchandise' THEN
    RETURN app.consult_text(p_details -> 'items', 300)
       AND app.consult_whole_number(p_details -> 'pieces', 1, 1000000)
       AND (NOT (p_details ? 'deliverBy') OR app.consult_day(p_details -> 'deliverBy'));
  ELSIF p_service = 'scripts' THEN
    RETURN app.consult_whole_number(p_details -> 'scripts', 1, 500)
       AND (NOT (p_details ? 'pages') OR app.consult_whole_number(p_details -> 'pages', 1, 20000))
       AND (NOT (p_details ? 'deadline') OR app.consult_day(p_details -> 'deadline'));
  ELSIF p_service = 'ai' THEN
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

-- ── 2. The requests ──
CREATE TABLE "consult_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"service" text NOT NULL,
	"production_name" text,
	"content_type" text,
	"start_on" date,
	-- As the person typed it ("₹25–30 lakh", "under 5L"): a band said in words, never parsed into a figure.
	"budget" text,
	"message" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"contact_name" text NOT NULL,
	"contact_email" text NOT NULL,
	"contact_phone" text,
	"page" text,
	"status" text DEFAULT 'new' NOT NULL,
	"status_changed_at" timestamp with time zone,
	"status_changed_by" uuid,
	"mail_id" uuid,
	"confirmation_mail_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consult_requests_service_valid" CHECK ("service" IN ('design', 'merchandise', 'scripts', 'ai', 'ask')),
	CONSTRAINT "consult_requests_details_valid" CHECK (app.consult_details_valid("service", "details")),
	CONSTRAINT "consult_requests_production_usable" CHECK ("production_name" IS NULL OR (btrim("production_name") <> '' AND length("production_name") <= 200)),
	CONSTRAINT "consult_requests_budget_usable" CHECK ("budget" IS NULL OR (btrim("budget") <> '' AND length("budget") <= 120)),
	CONSTRAINT "consult_requests_message_usable" CHECK (btrim("message") <> '' AND length("message") <= 4000),
	CONSTRAINT "consult_requests_contact_usable" CHECK (btrim("contact_name") <> '' AND length("contact_name") <= 120
		AND "contact_email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("contact_email") <= 200),
	CONSTRAINT "consult_requests_phone_shape" CHECK ("contact_phone" IS NULL OR "contact_phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$'),
	CONSTRAINT "consult_requests_page_usable" CHECK ("page" IS NULL OR (btrim("page") <> '' AND length("page") <= 300)),
	CONSTRAINT "consult_requests_status_valid" CHECK ("status" IN ('new', 'in_progress', 'answered', 'closed')),
	-- Who moved it and when, both or neither: a status the team set always says who set it.
	CONSTRAINT "consult_requests_status_change_whole" CHECK (("status_changed_at" IS NULL) = ("status_changed_by" IS NULL))
);--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_content_type_fk" FOREIGN KEY ("content_type") REFERENCES "content_types"("key") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_status_changed_by_fk" FOREIGN KEY ("status_changed_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_confirmation_mail_id_fk" FOREIGN KEY ("confirmation_mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "consult_requests_mine_idx" ON "consult_requests" ("org_id", "user_id", "created_at" DESC);--> statement-breakpoint
CREATE INDEX "consult_requests_queue_idx" ON "consult_requests" ("created_at" DESC);--> statement-breakpoint
ALTER TABLE "consult_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consult_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "consult_requests_org_isolation" ON "consult_requests" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── 3. Call requests: a 15-minute slot, and the team's decision ──
ALTER TABLE "call_requests" DROP CONSTRAINT "call_requests_minutes_valid";--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_minutes_valid" CHECK ("minutes" IN (15, 30, 45, 60));--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "decision" text;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_decision_valid" CHECK ("decision" IS NULL OR "decision" IN ('confirmed', 'declined'));--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_decision_whole" CHECK (
	("decision" IS NULL) = ("decided_at" IS NULL) AND ("decided_at" IS NULL) = ("decided_by" IS NULL));--> statement-breakpoint
-- A decided call is a handled one: the queue never shows a confirmed call as still open.
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_decision_handled" CHECK ("decision" IS NULL OR "handled_at" IS NOT NULL);--> statement-breakpoint

-- ── 4. The console: the care queue with decisions, the consult queue, and the two changes ──
-- The audit log names what each action was done to; a consult request is a new kind of target.
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN ('org','user','session','setting','feature',
	'announcement','report','published','training_video','ai_budget','closure','care_message','call_request','consult_request'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_care_queue() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN jsonb_build_object(
    'messages', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'subject', m.subject, 'body', m.body, 'contact', m.contact, 'page', m.page,
                                                              'org', o.name, 'from', coalesce(u.display_name, u.email), 'createdAt', m.created_at,
                                                              'handledAt', m.handled_at) ORDER BY (m.handled_at IS NULL) DESC, m.created_at DESC, m.id)
                          FROM (SELECT * FROM care_messages ORDER BY created_at DESC LIMIT 200) m
                          JOIN orgs o ON o.id = m.org_id JOIN users u ON u.id = m.user_id), '[]'::jsonb),
    'calls', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'topic', c.topic, 'name', c.name, 'email', c.email, 'onDate', c.on_date,
                                                           'atTime', c.at_time, 'timeZone', c.time_zone, 'minutes', c.minutes, 'org', o.name,
                                                           'createdAt', c.created_at, 'handledAt', c.handled_at,
                                                           'decision', c.decision, 'decidedAt', c.decided_at)
                                        ORDER BY (c.handled_at IS NULL) DESC, c.created_at DESC, c.id)
                       FROM (SELECT * FROM call_requests ORDER BY created_at DESC LIMIT 200) c
                       JOIN orgs o ON o.id = c.org_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_decide_call(p_id uuid, p_decision text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before text;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('confirmed', 'declined') THEN
    RAISE EXCEPTION 'Confirm the call or decline it.' USING ERRCODE = '22023';
  END IF;
  SELECT decision INTO v_before FROM call_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such call request.' USING ERRCODE = 'P0002'; END IF;
  UPDATE call_requests SET decision = p_decision, decided_at = now(), decided_by = v_admin,
    handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin)
  WHERE id = p_id;
  PERFORM app.admin_audit_write(v_admin, 'care.call.decide', 'call_request', p_id::text, p_reason,
    jsonb_build_object('decision', v_before), jsonb_build_object('decision', p_decision));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_consult_queue() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', r.id, 'service', r.service, 'productionName', r.production_name, 'contentType', r.content_type, 'startOn', r.start_on,
      'budget', r.budget, 'message', r.message, 'details', r.details, 'contactName', r.contact_name, 'contactEmail', r.contact_email,
      'contactPhone', r.contact_phone, 'status', r.status, 'statusChangedAt', r.status_changed_at, 'org', o.name,
      'from', coalesce(u.display_name, u.email), 'createdAt', r.created_at)
      ORDER BY (r.status IN ('new', 'in_progress')) DESC, r.created_at DESC, r.id)
    FROM (SELECT * FROM consult_requests ORDER BY created_at DESC LIMIT 200) r
    JOIN orgs o ON o.id = r.org_id JOIN users u ON u.id = r.user_id), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_set_consult_status(p_id uuid, p_status text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before text;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('new', 'in_progress', 'answered', 'closed') THEN
    RAISE EXCEPTION 'A request is new, in progress, answered or closed.' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_before FROM consult_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such consult request.' USING ERRCODE = 'P0002'; END IF;
  IF v_before = p_status THEN RAISE EXCEPTION 'The request is already %.', replace(p_status, '_', ' ') USING ERRCODE = '22023'; END IF;
  UPDATE consult_requests SET status = p_status, status_changed_at = now(), status_changed_by = v_admin WHERE id = p_id;
  PERFORM app.admin_audit_write(v_admin, 'consult.status', 'consult_request', p_id::text, p_reason,
    jsonb_build_object('status', v_before), jsonb_build_object('status', p_status));
END;
$$;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.admin_decide_call(uuid, text, text)', 'app.admin_consult_queue()', 'app.admin_set_consult_status(uuid, text, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
