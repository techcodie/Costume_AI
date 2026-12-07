-- ════════════════════════════════════════════════════════════════════════════
-- 0165 · SIR'S CMS, THE PEOPLE: his Users page, his approval queue's sign-ups
-- and KYC, and the two logs his analytics pages read.
--
--   1. A PERSON'S PLACE AND PHONE. His Users table has Country, State, City
--      and his drawer a Phone; the product kept none of them on the person
--      (a city lived only in some sign-up answers). Backfilled from those
--      answers where one exists; set by the person on Settings, or by an
--      admin from his Edit user.
--   2. APPROVAL. His queue approves sign-ups. Off by default: a platform
--      setting `signups.needApproval` turns it on, and only then does a new
--      account wait (`approval = 'pending'`) and sign in only once approved.
--      Every account that exists today is approved.
--   3. KYC. His KYC check shows an Aadhaar and a PAN card per person. The
--      person uploads them (Settings); `users.kyc_status` says where they
--      are; an admin marks them verified or rejected.
--   4. THE SIGN-IN LOG (`login_events`): every sign-in, failed or not, with
--      the device and the address. The PLACE is the person's own (their
--      profile at that moment): the server has no address-to-place database,
--      and a place guessed from an address would be printed as fact.
--   5. WHAT PEOPLE DO (`user_events`): a page opened, a sign-in, a sign-out,
--      a password changed. His Activity log, Usage analytics, Most used
--      features and each person's Features tab are read from it.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. place and phone ──
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_phone_usable" CHECK ("phone" IS NULL OR ("phone" ~ '^\+?[0-9][0-9 ()-]{5,22}$'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_place_usable" CHECK (
  ("country" IS NULL OR (btrim("country") <> '' AND length("country") <= 80))
  AND ("state" IS NULL OR (btrim("state") <> '' AND length("state") <= 80))
  AND ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80)));--> statement-breakpoint
-- A city some people already gave when they signed up (production: city; tailor: area).
UPDATE "users" u SET "city" = left(btrim(a.answer #>> '{}'), 80)
FROM "user_profile_answers" a
WHERE a.user_id = u.id AND a.question_key IN ('city', 'area') AND jsonb_typeof(a.answer) = 'string'
  AND btrim(a.answer #>> '{}') <> '' AND u.city IS NULL;--> statement-breakpoint

-- ── 2. approval ──
ALTER TABLE "users" ADD COLUMN "approval" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_approval_valid" CHECK ("approval" IN ('approved', 'pending', 'rejected'));--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "approval_decided_at" timestamp with time zone;--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES ('signups.needApproval', 'false'::jsonb) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_signups_approval" CHECK ("key" <> 'signups.needApproval'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'boolean'));--> statement-breakpoint
-- A new account waits when the platform says so; an account an admin makes, or an invited one, never waits.
CREATE OR REPLACE FUNCTION app.signups_need_approval() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT value = 'true'::jsonb FROM public.platform_settings WHERE key = 'signups.needApproval'), false)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_approval(p_user uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT approval FROM public.users WHERE id = p_user
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_hold_for_approval(p_user uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app.signups_need_approval() THEN RETURN false; END IF;
  UPDATE public.users SET approval = 'pending' WHERE id = p_user;
  RETURN true;
END;
$$;--> statement-breakpoint

-- ── 3. KYC ──
ALTER TABLE "users" ADD COLUMN "kyc_status" text DEFAULT 'not_submitted' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_kyc_status_valid" CHECK ("kyc_status" IN ('not_submitted', 'pending', 'verified', 'rejected'));--> statement-breakpoint
CREATE TABLE "user_kyc_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"content_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_kyc_documents_kind_valid" CHECK ("kind" IN ('aadhaar', 'pan')),
	CONSTRAINT "user_kyc_documents_key_shape" CHECK ("storage_key" ~ '^kyc/[0-9a-f-]{36}/[0-9a-f]{64}$'),
	CONSTRAINT "user_kyc_documents_sha_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "user_kyc_documents_size_valid" CHECK ("byte_size" > 0 AND "byte_size" <= 10485760),
	CONSTRAINT "user_kyc_documents_type_valid" CHECK ("content_type" IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'))
);--> statement-breakpoint
ALTER TABLE "user_kyc_documents" ADD CONSTRAINT "user_kyc_documents_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
-- One document of each kind per person: a new upload replaces the old.
CREATE UNIQUE INDEX "user_kyc_documents_one_each" ON "user_kyc_documents" ("user_id", "kind");--> statement-breakpoint
ALTER TABLE "user_kyc_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_kyc_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a kind is 'aadhaar' or 'pan', never an organisation's id (0164's note on the shape).
CREATE POLICY "user_kyc_documents_functions_only" ON "user_kyc_documents" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint
-- The person's own upload; the key it replaces is returned so the API removes that object.
CREATE OR REPLACE FUNCTION app.kyc_submit(p_kind text, p_key text, p_sha text, p_size bigint, p_type text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_old text;
BEGIN
  SELECT storage_key INTO v_old FROM public.user_kyc_documents WHERE user_id = v_user AND kind = p_kind;
  INSERT INTO public.user_kyc_documents (user_id, kind, storage_key, sha256, byte_size, content_type)
  VALUES (v_user, p_kind, p_key, p_sha, p_size, p_type)
  ON CONFLICT (user_id, kind) DO UPDATE SET storage_key = EXCLUDED.storage_key, sha256 = EXCLUDED.sha256,
    byte_size = EXCLUDED.byte_size, content_type = EXCLUDED.content_type, created_at = now();
  UPDATE public.users SET kyc_status = 'pending' WHERE id = v_user;
  RETURN CASE WHEN v_old IS DISTINCT FROM p_key THEN v_old END;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.kyc_mine() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('status', u.kyc_status,
    'documents', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', d.kind, 'uploadedAt', d.created_at) ORDER BY d.kind)
                           FROM public.user_kyc_documents d WHERE d.user_id = u.id), '[]'::jsonb))
  FROM public.users u WHERE u.id = app.actor()
$$;--> statement-breakpoint

-- ── 4. the sign-in log ──
CREATE TABLE "login_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"ok" boolean NOT NULL,
	"ip" inet,
	"device" text NOT NULL,
	"country" text,
	"state" text,
	"city" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- "Chrome · Windows": a browser and a system from the server's own short lists, never free text.
	CONSTRAINT "login_events_device_shape" CHECK ("device" ~ '^[A-Za-z]+ · [A-Za-z]+$' AND length("device") <= 40),
	-- A failed sign-in for an address nobody owns names nobody, and no place.
	CONSTRAINT "login_events_place_needs_person" CHECK ("user_id" IS NOT NULL OR ("country" IS NULL AND "state" IS NULL AND "city" IS NULL))
);--> statement-breakpoint
ALTER TABLE "login_events" ADD CONSTRAINT "login_events_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "login_events_created" ON "login_events" ("created_at");--> statement-breakpoint
CREATE INDEX "login_events_user" ON "login_events" ("user_id", "created_at");--> statement-breakpoint
ALTER TABLE "login_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "login_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a device is "Word · Word", never an organisation's id.
CREATE POLICY "login_events_functions_only" ON "login_events" FOR SELECT USING ("device" = app.current_org()::text);--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.record_login(p_user uuid, p_ok boolean, p_ip text, p_device text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ip inet;
BEGIN
  BEGIN v_ip := nullif(p_ip, '')::inet; EXCEPTION WHEN invalid_text_representation THEN v_ip := NULL; END;
  INSERT INTO public.login_events (user_id, ok, ip, device, country, state, city)
  SELECT p_user, p_ok, v_ip, p_device, u.country, u.state, u.city FROM (SELECT 1) one
  LEFT JOIN public.users u ON u.id = p_user;
  IF p_user IS NOT NULL THEN
    INSERT INTO public.user_events (user_id, module, action, level, ip, device)
    VALUES (p_user, 'Account', CASE WHEN p_ok THEN 'Logged in' ELSE 'Failed login' END, CASE WHEN p_ok THEN 'info' ELSE 'warning' END, v_ip, p_device);
  END IF;
END;
$$;--> statement-breakpoint

-- ── 5. what people do ──
CREATE TABLE "user_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	-- The studio the person was working in, for the record; NOT an org scope (the table is functions only).
	"in_org" uuid,
	"module" text NOT NULL,
	"action" text NOT NULL,
	"item" text,
	"path" text,
	"level" text DEFAULT 'info' NOT NULL,
	"ip" inet,
	"device" text NOT NULL,
	"ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_events_module_usable" CHECK (btrim("module") <> '' AND length("module") <= 60),
	CONSTRAINT "user_events_action_usable" CHECK (btrim("action") <> '' AND length("action") <= 80),
	CONSTRAINT "user_events_item_usable" CHECK ("item" IS NULL OR (btrim("item") <> '' AND length("item") <= 120)),
	CONSTRAINT "user_events_path_shape" CHECK ("path" IS NULL OR ("path" ~ '^/' AND length("path") <= 200)),
	CONSTRAINT "user_events_level_valid" CHECK ("level" IN ('info', 'warning', 'error')),
	CONSTRAINT "user_events_device_shape" CHECK ("device" ~ '^[A-Za-z]+ · [A-Za-z]+$' AND length("device") <= 40),
	CONSTRAINT "user_events_ms_range" CHECK ("ms" IS NULL OR ("ms" >= 0 AND "ms" <= 600000))
);--> statement-breakpoint
ALTER TABLE "user_events" ADD CONSTRAINT "user_events_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "user_events_created" ON "user_events" ("created_at");--> statement-breakpoint
CREATE INDEX "user_events_user" ON "user_events" ("user_id", "created_at");--> statement-breakpoint
CREATE INDEX "user_events_module" ON "user_events" ("module", "created_at");--> statement-breakpoint
ALTER TABLE "user_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a level is one of three words, never an organisation's id.
CREATE POLICY "user_events_functions_only" ON "user_events" FOR SELECT USING ("level" = app.current_org()::text);--> statement-breakpoint
-- The signed-in person's own event. A page opened twice in ten minutes is one visit.
CREATE OR REPLACE FUNCTION app.record_user_event(p_module text, p_action text, p_item text, p_path text, p_level text, p_ip text, p_device text, p_ms integer) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); v_ip inet;
BEGIN
  IF p_path IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_events
      WHERE user_id = v_user AND path = p_path AND created_at > now() - interval '10 minutes') THEN
    RETURN false;
  END IF;
  BEGIN v_ip := nullif(p_ip, '')::inet; EXCEPTION WHEN invalid_text_representation THEN v_ip := NULL; END;
  INSERT INTO public.user_events (user_id, in_org, module, action, item, path, level, ip, device, ms)
  VALUES (v_user, v_org, p_module, p_action, p_item, p_path, coalesce(p_level, 'info'), v_ip, p_device, p_ms);
  RETURN true;
END;
$$;--> statement-breakpoint

-- An account event outside any studio (a sign-out, a password changed), for the person the server has authenticated.
CREATE OR REPLACE FUNCTION app.record_account_event(p_user uuid, p_action text, p_level text, p_ip text, p_device text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ip inet;
BEGIN
  BEGIN v_ip := nullif(p_ip, '')::inet; EXCEPTION WHEN invalid_text_representation THEN v_ip := NULL; END;
  INSERT INTO public.user_events (user_id, module, action, level, ip, device) VALUES (p_user, 'Account', p_action, coalesce(p_level, 'info'), v_ip, p_device);
END;
$$;--> statement-breakpoint

-- The person's own place and phone (Settings), the only writer besides an admin's Edit user.
CREATE OR REPLACE FUNCTION app.me_profile() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('phone', phone, 'country', country, 'state', state, 'city', city) FROM public.users WHERE id = app.actor()
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.me_set_profile(p_phone text, p_country text, p_state text, p_city text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.users SET phone = nullif(btrim(coalesce(p_phone, '')), ''), country = nullif(btrim(coalesce(p_country, '')), ''),
    state = nullif(btrim(coalesce(p_state, '')), ''), city = nullif(btrim(coalesce(p_city, '')), '')
  WHERE id = app.actor()
$$;--> statement-breakpoint

-- ── 6. his Users page ──
CREATE OR REPLACE FUNCTION app.cms_role_of(p_persona text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_persona WHEN 'production' THEN 'Production house' WHEN 'designer' THEN 'Costume designer' WHEN 'tailor' THEN 'Tailor'
    WHEN 'freelancer' THEN 'Freelancer' WHEN 'cast' THEN 'Cast' WHEN 'crew' THEN 'Crew' WHEN 'director' THEN 'Director'
    WHEN 'student' THEN 'Student' ELSE 'No role yet' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_persona_of(p_role text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'Production house' THEN 'production' WHEN 'Costume designer' THEN 'designer' WHEN 'Tailor' THEN 'tailor'
    WHEN 'Freelancer' THEN 'freelancer' WHEN 'Cast' THEN 'cast' WHEN 'Crew' THEN 'crew' WHEN 'Director' THEN 'director'
    WHEN 'Student' THEN 'student' ELSE NULL END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_plan_name(p_plan text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_plan WHEN 'plus' THEN 'Plus' WHEN 'gold' THEN 'Gold' WHEN 'platinum' THEN 'Platinum' WHEN 'enterprise' THEN 'Enterprise'
    WHEN 'student' THEN 'Student' ELSE coalesce(p_plan, 'None') END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_kyc_name(p_kyc text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_kyc WHEN 'verified' THEN 'Verified' WHEN 'pending' THEN 'Pending' WHEN 'rejected' THEN 'Rejected' ELSE 'Not submitted' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_user_status(p_disabled timestamptz, p_approval text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_disabled IS NOT NULL THEN 'Suspended' WHEN p_approval = 'pending' THEN 'Pending'
    WHEN p_approval = 'rejected' THEN 'Rejected' ELSE 'Active' END
$$;--> statement-breakpoint

-- A person's stored files: what they uploaded, across the tables that name an uploader and a size.
CREATE OR REPLACE FUNCTION app.cms_user_files() RETURNS TABLE (user_id uuid, module text, images bigint, bytes bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT created_by, 'Files', count(*) FILTER (WHERE kind = 'picture'), coalesce(sum(byte_size), 0)::bigint FROM public.org_files WHERE created_by IS NOT NULL GROUP BY created_by
  UNION ALL
  SELECT created_by, 'Pinterest mood board', count(*), coalesce(sum(byte_size), 0)::bigint FROM public.moodboard_images WHERE created_by IS NOT NULL GROUP BY created_by
  UNION ALL
  SELECT created_by, 'My Library', count(*) FILTER (WHERE storage_key IS NOT NULL), coalesce(sum(byte_size), 0)::bigint FROM public.library_items WHERE created_by IS NOT NULL GROUP BY created_by
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_users() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN coalesce((
    WITH files AS (SELECT user_id, sum(images) AS images, sum(bytes) AS bytes FROM app.cms_user_files() GROUP BY user_id),
    feats AS (SELECT user_id, count(DISTINCT module) AS n FROM user_events WHERE path IS NOT NULL GROUP BY user_id),
    notes AS (SELECT user_id, count(*) AS n FROM notepad_notes GROUP BY user_id),
    ai AS (SELECT created_by AS user_id, count(*) AS n FROM image_generations WHERE created_by IS NOT NULL GROUP BY created_by
           UNION ALL SELECT created_by, count(*) FROM transcription_jobs WHERE created_by IS NOT NULL GROUP BY created_by),
    seen AS (SELECT user_id, max(last_seen_at) AS at FROM sessions GROUP BY user_id),
    home AS (SELECT DISTINCT ON (m.user_id) m.user_id, m.org_id FROM memberships m ORDER BY m.user_id, (m.role = 'owner') DESC, m.created_at, m.org_id)
    SELECT jsonb_agg(jsonb_build_object(
      'id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', u.phone,
      'role', app.cms_role_of(u.persona), 'country', coalesce(u.country, ''), 'state', coalesce(u.state, ''), 'city', coalesce(u.city, ''),
      'plan', app.cms_plan_name(s.plan), 'planKey', s.plan, 'status', app.cms_user_status(u.disabled_at, u.approval), 'kyc', app.cms_kyc_name(u.kyc_status),
      'ft', coalesce(f.n, 0), 'images', coalesce(fi.images, 0), 'bytes', coalesce(fi.bytes, 0), 'notes', coalesce(n.n, 0),
      'ai', coalesce((SELECT sum(a.n) FROM ai a WHERE a.user_id = u.id), 0),
      'joined', u.created_at, 'seen', se.at, 'admin', u.is_platform_admin, 'orgId', h.org_id)
      ORDER BY u.created_at DESC, u.id)
    FROM users u
    LEFT JOIN home h ON h.user_id = u.id
    LEFT JOIN subscriptions s ON s.org_id = h.org_id
    LEFT JOIN files fi ON fi.user_id = u.id
    LEFT JOIN feats f ON f.user_id = u.id
    LEFT JOIN notes n ON n.user_id = u.id
    LEFT JOIN seen se ON se.user_id = u.id), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- One person, for his drawer: the figures, the features they opened and how often, their latest activity, their storage by module.
CREATE OR REPLACE FUNCTION app.cms_user(p_user uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb; v_org uuid;
BEGIN
  PERFORM app.require_cms('Users');
  SELECT org_id INTO v_org FROM app.auth_home_org(p_user);
  SELECT jsonb_build_object(
    'id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', u.phone,
    'role', app.cms_role_of(u.persona), 'country', u.country, 'state', u.state, 'city', u.city,
    'plan', app.cms_plan_name(s.plan), 'planKey', s.plan, 'storageGb', NULL,
    'status', app.cms_user_status(u.disabled_at, u.approval), 'disabledReason', u.disabled_reason, 'kyc', app.cms_kyc_name(u.kyc_status),
    'joined', u.created_at, 'seen', (SELECT max(se.last_seen_at) FROM sessions se WHERE se.user_id = u.id),
    'projects', (SELECT count(*) FROM projects p WHERE p.created_by = u.id AND p.archived_at IS NULL),
    'notes', (SELECT count(*) FROM notepad_notes nn WHERE nn.user_id = u.id),
    'logins', (SELECT count(*) FROM login_events le WHERE le.user_id = u.id AND le.ok),
    'ai', (SELECT count(*) FROM image_generations g WHERE g.created_by = u.id) + (SELECT count(*) FROM transcription_jobs t WHERE t.created_by = u.id),
    'images', coalesce((SELECT sum(images) FROM app.cms_user_files() f WHERE f.user_id = u.id), 0),
    'bytes', coalesce((SELECT sum(bytes) FROM app.cms_user_files() f WHERE f.user_id = u.id), 0),
    'storage', coalesce((SELECT jsonb_agg(jsonb_build_object('l', f.module, 'bytes', f.bytes, 'images', f.images) ORDER BY f.bytes DESC)
                         FROM app.cms_user_files() f WHERE f.user_id = u.id AND f.bytes > 0), '[]'::jsonb),
    'features', coalesce((SELECT jsonb_agg(jsonb_build_object('f', x.module, 'n', x.n) ORDER BY x.n DESC, x.module)
                          FROM (SELECT module, count(*) AS n FROM user_events e WHERE e.user_id = u.id AND e.path IS NOT NULL GROUP BY module) x), '[]'::jsonb),
    'activity', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'act', e.action, 'mod', e.module, 'dev', e.device, 'ip', host(e.ip), 'at', e.created_at)
                                           ORDER BY e.created_at DESC, e.id)
                          FROM (SELECT * FROM user_events e2 WHERE e2.user_id = u.id ORDER BY e2.created_at DESC, e2.id LIMIT 14) e), '[]'::jsonb),
    'orgs', coalesce((SELECT jsonb_agg(jsonb_build_object('orgId', o.id, 'name', o.name, 'role', m.role) ORDER BY o.name, o.id)
                      FROM memberships m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = u.id), '[]'::jsonb),
    'documents', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', d.kind, 'uploadedAt', d.created_at, 'contentType', d.content_type) ORDER BY d.kind)
                           FROM user_kyc_documents d WHERE d.user_id = u.id), '[]'::jsonb),
    'admin', u.is_platform_admin, 'orgId', v_org)
  INTO v FROM users u LEFT JOIN subscriptions s ON s.org_id = v_org WHERE u.id = p_user;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- His Edit user. A field left NULL is left as it is; the plan is the home organisation's.
CREATE OR REPLACE FUNCTION app.cms_edit_user(p_user uuid, p_name text, p_email text, p_role text, p_phone text, p_country text, p_state text, p_city text, p_kyc text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_before jsonb; v_persona text := app.cms_persona_of(p_role); v_kyc text;
BEGIN
  SELECT jsonb_build_object('name', display_name, 'email', email, 'persona', persona, 'phone', phone, 'country', country, 'state', state, 'city', city, 'kyc', kyc_status)
  INTO v_before FROM users WHERE id = p_user;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF p_role IS NOT NULL AND v_persona IS NULL THEN RAISE EXCEPTION 'Pick one of the roles.' USING ERRCODE = '22023'; END IF;
  v_kyc := CASE p_kyc WHEN 'Verified' THEN 'verified' WHEN 'Pending' THEN 'pending' WHEN 'Rejected' THEN 'rejected' WHEN 'Not submitted' THEN 'not_submitted' END;
  IF p_kyc IS NOT NULL AND v_kyc IS NULL THEN RAISE EXCEPTION 'Pick one of the KYC states.' USING ERRCODE = '22023'; END IF;
  IF p_email IS NOT NULL AND lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'That is not an email address.' USING ERRCODE = '22023'; END IF;
  IF p_email IS NOT NULL AND EXISTS (SELECT 1 FROM users WHERE lower(email) = lower(btrim(p_email)) AND id <> p_user) THEN
    RAISE EXCEPTION 'Another account already uses that email.' USING ERRCODE = '22023';
  END IF;
  UPDATE users SET
    display_name = coalesce(nullif(btrim(p_name), ''), display_name),
    email = coalesce(lower(btrim(p_email)), email),
    persona = coalesce(v_persona, persona),
    phone = CASE WHEN p_phone IS NULL THEN phone ELSE nullif(btrim(p_phone), '') END,
    country = CASE WHEN p_country IS NULL THEN country ELSE nullif(btrim(p_country), '') END,
    state = CASE WHEN p_state IS NULL THEN state ELSE nullif(btrim(p_state), '') END,
    city = CASE WHEN p_city IS NULL THEN city ELSE nullif(btrim(p_city), '') END,
    kyc_status = coalesce(v_kyc, kyc_status)
  WHERE id = p_user;
  PERFORM app.cms_audit(v_admin, 'user.edit', 'user', p_user::text, NULL, v_before,
    (SELECT jsonb_build_object('name', display_name, 'email', email, 'persona', persona, 'phone', phone, 'country', country, 'state', state, 'city', city, 'kyc', kyc_status)
     FROM users WHERE id = p_user));
END;
$$;--> statement-breakpoint

-- A plan by its name, on the person's home organisation (0128's admin_set_plan does the work and writes the audit row).
CREATE OR REPLACE FUNCTION app.cms_set_user_plan(p_user uuid, p_plan text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_org uuid; v_key text;
BEGIN
  v_key := CASE p_plan WHEN 'Plus' THEN 'plus' WHEN 'Gold' THEN 'gold' WHEN 'Platinum' THEN 'platinum' WHEN 'Student' THEN 'student' END;
  IF v_key IS NULL THEN RAISE EXCEPTION 'Pick Plus, Gold, Platinum or Student. Enterprise is agreed per organisation, on Production houses.' USING ERRCODE = '22023'; END IF;
  SELECT org_id INTO v_org FROM app.auth_home_org(p_user);
  IF v_org IS NULL THEN RAISE EXCEPTION 'This person has no organisation to put on a plan.' USING ERRCODE = '22023'; END IF;
  PERFORM app.admin_set_plan(v_org, v_key, NULL, NULL);
END;
$$;--> statement-breakpoint

-- His approval queue: a waiting sign-up approved (they can sign in) or rejected (they cannot).
CREATE OR REPLACE FUNCTION app.cms_decide_signup(p_user uuid, p_approve boolean) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text; v_email text;
BEGIN
  SELECT approval, email INTO v_was, v_email FROM users WHERE id = p_user;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF v_was <> 'pending' THEN RAISE EXCEPTION 'This sign-up was already decided.' USING ERRCODE = '22023'; END IF;
  UPDATE users SET approval = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END, approval_decided_at = now() WHERE id = p_user;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_approve THEN 'user.signup.approve' ELSE 'user.signup.reject' END, 'user', p_user::text, NULL,
    jsonb_build_object('approval', v_was), jsonb_build_object('approval', CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END));
  RETURN v_email;
END;
$$;--> statement-breakpoint

-- His KYC check: the documents verified, or rejected so the person uploads again.
CREATE OR REPLACE FUNCTION app.cms_decide_kyc(p_user uuid, p_verified boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text;
BEGIN
  SELECT kyc_status INTO v_was FROM users WHERE id = p_user;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_kyc_documents WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'This person has not uploaded any document.' USING ERRCODE = '22023';
  END IF;
  UPDATE users SET kyc_status = CASE WHEN p_verified THEN 'verified' ELSE 'rejected' END WHERE id = p_user;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_verified THEN 'kyc.verify' ELSE 'kyc.reject' END, 'kyc', p_user::text, NULL,
    jsonb_build_object('kyc', v_was), jsonb_build_object('kyc', CASE WHEN p_verified THEN 'verified' ELSE 'rejected' END));
END;
$$;--> statement-breakpoint

-- One document's key, for a link that lasts minutes; every look is in the audit log.
CREATE OR REPLACE FUNCTION app.cms_kyc_document(p_user uuid, p_kind text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v jsonb;
BEGIN
  SELECT jsonb_build_object('key', storage_key, 'contentType', content_type) INTO v FROM user_kyc_documents WHERE user_id = p_user AND kind = p_kind;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such document.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'kyc.view', 'kyc', p_user::text || ' / ' || p_kind, NULL, NULL, NULL);
  RETURN v;
END;
$$;--> statement-breakpoint

-- His approval queue: waiting sign-ups and KYC, with what each person did first.
CREATE OR REPLACE FUNCTION app.cms_queue_people() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'signups', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email,
        'role', app.cms_role_of(u.persona), 'city', coalesce(u.city, ''), 'joined', u.created_at,
        'answers', coalesce((SELECT jsonb_agg(a.question_key ORDER BY a.question_key) FROM user_profile_answers a WHERE a.user_id = u.id), '[]'::jsonb))
        ORDER BY u.created_at, u.id) FROM users u WHERE u.approval = 'pending' AND u.disabled_at IS NULL), '[]'::jsonb),
    'kyc', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'role', app.cms_role_of(u.persona),
        'documents', (SELECT jsonb_agg(jsonb_build_object('kind', d.kind, 'contentType', d.content_type, 'uploadedAt', d.created_at) ORDER BY d.kind)
                      FROM user_kyc_documents d WHERE d.user_id = u.id))
        ORDER BY u.created_at, u.id) FROM users u WHERE u.kyc_status = 'pending'), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── 7. the sidebar's counts and the top bar's search, open to every page group ──
-- 0164 wrote both as one function each. Page groups are built side by side, so instead each group adds
-- `app.cms_counts_<group>() RETURNS jsonb` and `app.cms_search_<group>(text) RETURNS jsonb`; these two
-- call every such function there is. A count two groups both give (the approval queue's) is ADDED, never
-- overwritten: the queue holds sign-ups, KYC, reports and listings, and each group knows only its own.
CREATE OR REPLACE FUNCTION app.cms_counts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb := '{}'::jsonb; part jsonb; f text; k text; n jsonb;
BEGIN
  PERFORM app.require_cms(NULL);
  FOR f IN SELECT p.proname FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
           WHERE ns.nspname = 'app' AND p.proname LIKE 'cms\_counts\_%' AND p.pronargs = 0 ORDER BY p.proname LOOP
    EXECUTE format('SELECT app.%I()', f) INTO part;
    FOR k, n IN SELECT * FROM jsonb_each(coalesce(part, '{}'::jsonb)) LOOP
      v := v || jsonb_build_object(k, coalesce((v ->> k)::numeric, 0) + coalesce((n #>> '{}')::numeric, 0));
    END LOOP;
  END LOOP;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search(p_query text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb := '[]'::jsonb; part jsonb; f text;
BEGIN
  PERFORM app.require_cms(NULL);
  IF length(btrim(coalesce(p_query, ''))) < 2 THEN RETURN '[]'::jsonb; END IF;
  FOR f IN SELECT p.proname FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
           WHERE ns.nspname = 'app' AND p.proname LIKE 'cms\_search\_%' AND p.pronargs = 1 ORDER BY p.proname LOOP
    EXECUTE format('SELECT app.%I($1)', f) INTO part USING p_query;
    v := v || coalesce(part, '[]'::jsonb);
  END LOOP;
  RETURN v;
END;
$$;--> statement-breakpoint
-- An ILIKE pattern for what somebody typed: their %, _ and \ are letters, not wildcards.
CREATE OR REPLACE FUNCTION app.cms_like(p_query text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT '%' || replace(replace(replace(coalesce(btrim(p_query), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;--> statement-breakpoint
-- The people group's share: everyone, the houses, freelancers, projects; and the queue's sign-ups, KYC and reports.
CREATE OR REPLACE FUNCTION app.cms_counts_people() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM users),
    'approvals', (SELECT count(*) FROM moderation_reports WHERE status = 'open')
               + (SELECT count(*) FROM users WHERE approval = 'pending' AND disabled_at IS NULL)
               + (SELECT count(*) FROM users WHERE kyc_status = 'pending'),
    'houses', (SELECT count(DISTINCT org_id) FROM app.cms_house_orgs()),
    'freelancers', (SELECT count(*) FROM freelancer_portfolios),
    'projects', (SELECT count(*) FROM projects WHERE archived_at IS NULL))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search_people(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    (SELECT jsonb_build_object('kind', 'Users', 'page', 'users', 'table', 'users', 'id', u.id, 'title', coalesce(nullif(btrim(u.display_name), ''), u.email),
        'sub', app.cms_role_of(u.persona)) h
     FROM users u WHERE u.email ILIKE app.cms_like(p_query) OR coalesce(u.display_name, '') ILIKE app.cms_like(p_query) ORDER BY u.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Production houses', 'page', 'houses', 'table', 'houses', 'id', o.id, 'title', o.name, 'sub', coalesce(u.email, ''))
     FROM app.cms_house_orgs() h JOIN orgs o ON o.id = h.org_id JOIN users u ON u.id = h.owner_id
     WHERE o.name ILIKE app.cms_like(p_query) ORDER BY o.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Projects', 'page', 'projects', 'table', 'pr', 'id', p.id, 'title', p.title, 'sub', o.name)
     FROM projects p JOIN orgs o ON o.id = p.org_id WHERE p.title ILIKE app.cms_like(p_query) AND p.archived_at IS NULL ORDER BY p.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Freelancers', 'page', 'freelancers', 'table', 'fl', 'id', f.id, 'title', f.name, 'sub', f.role)
     FROM freelancer_portfolios f WHERE f.name ILIKE app.cms_like(p_query) ORDER BY f.created_at DESC LIMIT 3)
  ) x
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_counts_people(), app.cms_search_people(text) FROM PUBLIC;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.cms_user_files() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.signups_need_approval()', 'app.auth_approval(uuid)', 'app.auth_hold_for_approval(uuid)',
    'app.kyc_submit(text, text, text, bigint, text)', 'app.kyc_mine()',
    'app.record_login(uuid, boolean, text, text)', 'app.record_user_event(text, text, text, text, text, text, text, integer)',
    'app.record_account_event(uuid, text, text, text, text)', 'app.me_profile()', 'app.me_set_profile(text, text, text, text)',
    'app.cms_users()', 'app.cms_user(uuid)', 'app.cms_edit_user(uuid, text, text, text, text, text, text, text, text)',
    'app.cms_set_user_plan(uuid, text)', 'app.cms_decide_signup(uuid, boolean)', 'app.cms_decide_kyc(uuid, boolean)',
    'app.cms_kyc_document(uuid, text)', 'app.cms_queue_people()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
