-- ════════════════════════════════════════════════════════════════════════════
-- 0209 · SIR'S 14 DECEMBER TEAM MANAGEMENT (Overview → Team management, and a
--        team member's page)
--
--   1. A TEAM MEMBER is an admin whose role is `team`: instead of one of the
--      six roles of Roles and permissions (0164), the super admin picks exactly
--      which sections of the panel they can open — sir's tick boxes, one per
--      sidebar item. `cms_sections` is that list, in his order.
--   2. ENFORCED BY THE SERVER, PER SECTION. Every /v1/admin route a team
--      member calls is checked against the routes their sections use
--      (`cms_section_routes`), by app.cms_route_gate, which the API calls for
--      each admin request before the route runs. A route no section of theirs
--      uses is refused — including one nobody listed: the list fails closed.
--      Only the gate opens app.require_cms for a team member, so a function
--      reached any other way refuses them too.
--   3. THEIR DETAILS (`cms_team_profiles`, by email so an invited member has
--      one before their account exists): what they do, mobile, KYC (PAN, and
--      only the last four digits of Aadhaar: the full number is not kept),
--      address and emergency contact, working days and hours, the approved
--      salary and pay day. Each is checked here, NULL decided first.
--   4. Team management is the super admin's alone, as in his file.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. the team role ──
ALTER TABLE "users" DROP CONSTRAINT "users_admin_role_valid";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_admin_role_valid" CHECK ("admin_role" IS NULL
  OR "admin_role" IN ('super_admin','content_manager','support','finance','moderator','analyst','team'));--> statement-breakpoint
ALTER TABLE "cms_admin_invites" DROP CONSTRAINT "cms_admin_invites_role_valid";--> statement-breakpoint
ALTER TABLE "cms_admin_invites" ADD CONSTRAINT "cms_admin_invites_role_valid" CHECK ("role" IS NOT NULL
  AND "role" IN ('content_manager','support','finance','moderator','analyst','super_admin','team'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_role_name(p_role text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'super_admin' THEN 'Super admin' WHEN 'content_manager' THEN 'Content manager' WHEN 'support' THEN 'Support'
    WHEN 'finance' THEN 'Finance' WHEN 'moderator' THEN 'Moderator' WHEN 'analyst' THEN 'Analyst' WHEN 'team' THEN 'Team member' ELSE p_role END
$$;--> statement-breakpoint

-- ── 2. the sections, and the routes each one's page uses ──
CREATE TABLE "cms_sections" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"grp" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "cms_sections_key_shape" CHECK ("key" IS NOT NULL AND "key" ~ '^[a-z][a-z0-9]{1,19}$'),
	CONSTRAINT "cms_sections_words_usable" CHECK ("label" IS NOT NULL AND "grp" IS NOT NULL AND btrim("label") <> '' AND btrim("grp") <> ''
	  AND length("label") <= 60 AND length("grp") <= 40),
	CONSTRAINT "cms_sections_position_valid" CHECK ("position" IS NOT NULL AND "position" BETWEEN 0 AND 999)
);--> statement-breakpoint
CREATE TABLE "cms_section_routes" (
	"section" text NOT NULL,
	"route" text NOT NULL,
	CONSTRAINT "cms_section_routes_pkey" PRIMARY KEY ("section", "route"),
	-- A route root under /v1/admin/, without the prefix: `cms/orders` covers /v1/admin/cms/orders and everything below it.
	CONSTRAINT "cms_section_routes_route_shape" CHECK ("route" IS NOT NULL AND "route" ~ '^[a-z][a-z0-9-]*(/[a-z][a-z0-9-]*)?$')
);--> statement-breakpoint
ALTER TABLE "cms_section_routes" ADD CONSTRAINT "cms_section_routes_section_fk" FOREIGN KEY ("section") REFERENCES "cms_sections"("key") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_sections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_sections" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_sections_functions_only" ON "cms_sections" FOR SELECT USING ("key" = app.current_org()::text);--> statement-breakpoint
ALTER TABLE "cms_section_routes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_section_routes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_section_routes_functions_only" ON "cms_section_routes" FOR SELECT USING ("route" = app.current_org()::text);--> statement-breakpoint

-- Sir's sidebar of 14 December, in his order, less Team management (the super admin's alone), with Payouts and prices.
INSERT INTO "cms_sections" ("key", "label", "grp", "position") VALUES
  ('dash', 'Dashboard', 'Overview', 0), ('orders', 'Orders and payments', 'Overview', 1), ('analytics', 'Usage analytics', 'Overview', 2),
  ('geo', 'Login geography', 'Overview', 3),
  ('users', 'Users', 'People', 10), ('approvals', 'Approval queue', 'People', 11),
  ('regs', 'Overview', 'Registrations', 20), ('rcd', 'Costume designers', 'Registrations', 21), ('rph', 'Production houses', 'Registrations', 22),
  ('regfree', 'Freelancers by category', 'Registrations', 23), ('freelancers', 'Freelancers', 'Registrations', 24),
  ('tailors', 'Tailor network', 'Registrations', 25), ('rcast', 'Cast', 'Registrations', 26), ('rcrew', 'Crew', 'Registrations', 27),
  ('rdir', 'Directors', 'Registrations', 28), ('rstu', 'Students', 'Registrations', 29), ('regbrand', 'Brands', 'Registrations', 30),
  ('reginsta', 'Instagram brands', 'Registrations', 31),
  ('projects', 'Projects', 'Projects', 40), ('scripts', 'Scripts', 'Projects', 41), ('notepad', 'Notepad', 'Projects', 42),
  ('designstudio', 'Design studio', 'Our content', 50), ('merch', 'Merchandise', 'Our content', 51), ('cpages', 'Content pages', 'Our content', 52),
  ('components', 'Components', 'Our content', 53), ('sizes', 'Size charts', 'Our content', 55),
  ('measure', 'Measurements library', 'Our content', 56),
  ('subs', 'Subscriptions', 'Commerce', 60), ('shop', 'Shop', 'Commerce', 61), ('market', 'Marketplace', 'Commerce', 62),
  ('payments', 'Payouts and prices', 'Commerce', 63),
  ('leads', 'Leads', 'Growth', 70), ('consult', 'Consult us requests', 'Growth', 71), ('proposals', 'Proposals', 'Growth', 72),
  ('mkov', 'Overview', 'Marketing', 80), ('mkemail', 'Email campaigns', 'Marketing', 81), ('mkwa', 'WhatsApp campaigns', 'Marketing', 82),
  ('mkaud', 'Audiences', 'Marketing', 83), ('mkdesign', 'Design studio', 'Marketing', 84), ('mktpl', 'Templates', 'Marketing', 85),
  ('infl', 'Registered influencers', 'Influencers', 90), ('inscr', 'Influencer scripts', 'Influencers', 91),
  ('incp', 'Influencer coupons', 'Influencers', 92), ('incv', 'Influencer conversions', 'Influencers', 93),
  ('menus', 'Menus and pages', 'Site', 100), ('pcards', 'Profile cards', 'Site', 101), ('live', 'Live editing', 'Site', 102),
  ('messaging', 'Messaging', 'Site', 103),
  ('storage', 'Storage', 'System', 110), ('ai', 'AI usage', 'System', 111), ('logs', 'Logs', 'System', 112), ('audit', 'Audit trail', 'System', 113),
  ('settings', 'Settings', 'System', 114);--> statement-breakpoint

-- What each section's page calls (apps/web/components/cms/pages). A section with no row here opens nothing yet.
INSERT INTO "cms_section_routes" ("section", "route") VALUES
  ('dash', 'cms/dashboard'), ('dash', 'cms/leads'),
  ('orders', 'cms/orders'),
  ('analytics', 'cms/analytics'), ('analytics', 'cms/logins'), ('geo', 'cms/analytics'), ('geo', 'cms/logins'),
  ('users', 'cms/users'), ('users', 'cms/messages'), ('users', 'cms/search'),
  ('approvals', 'cms/kyc'), ('approvals', 'cms/market'), ('approvals', 'cms/queue'), ('approvals', 'cms/signups'), ('approvals', 'forum'),
  ('approvals', 'moderation'),
  ('regs', 'cms/registrations'), ('regs', 'cms/users'), ('regs', 'cms/houses'), ('regs', 'cms/tailors'), ('regs', 'cms/workshops'),
  ('regs', 'cms/tailor-requests'), ('regs', 'cms/shop'), ('regs', 'cms/instagram-brands'), ('regs', 'cms/freelancers'), ('regs', 'cms/messages'),
  ('rcd', 'cms/registrations'), ('rcd', 'cms/users'), ('rcd', 'cms/messages'),
  ('rph', 'cms/registrations'), ('rph', 'cms/users'), ('rph', 'cms/messages'), ('rph', 'cms/houses'),
  ('regfree', 'cms/registrations'), ('regfree', 'cms/freelancers'),
  ('freelancers', 'cms/freelancers'), ('freelancers', 'cms/applications'), ('freelancers', 'cms/gigs'),
  ('tailors', 'cms/tailors'), ('tailors', 'cms/workshops'), ('tailors', 'cms/tailor-requests'), ('tailors', 'cms/users'),
  ('rcast', 'cms/registrations'), ('rcast', 'cms/users'), ('rcast', 'cms/messages'),
  ('rcrew', 'cms/registrations'), ('rcrew', 'cms/users'), ('rcrew', 'cms/messages'),
  ('rdir', 'cms/registrations'), ('rdir', 'cms/users'), ('rdir', 'cms/messages'),
  ('rstu', 'cms/registrations'), ('rstu', 'cms/users'), ('rstu', 'cms/messages'),
  ('regbrand', 'cms/registrations'), ('regbrand', 'cms/shop'),
  ('reginsta', 'cms/registrations'), ('reginsta', 'cms/instagram-brands'),
  ('projects', 'cms/projects'), ('projects', 'cms/scripts'), ('scripts', 'cms/scripts'), ('scripts', 'cms/projects'),
  ('notepad', 'cms/notepad'), ('notepad', 'cms/projects'),
  ('designstudio', 'cms/designs'), ('designstudio', 'cms/cards'), ('designstudio', 'cms/images'),
  ('merch', 'cms/merch'), ('merch', 'cms/cards'), ('merch', 'cms/images'),
  ('components', 'cms/components'), ('components', 'cms/cards'), ('components', 'cms/images'),
  ('sizes', 'cms/size-charts'), ('sizes', 'cms/images'), ('measure', 'cms/measurements'), ('measure', 'cms/images'),
  ('subs', 'cms/subscriptions'),
  ('shop', 'cms/shop'), ('shop', 'cms/brands'), ('shop', 'cms/images'), ('market', 'cms/market'), ('market', 'cms/images'),
  ('payments', 'cms/payments'),
  ('leads', 'cms/leads'), ('consult', 'cms/consult'), ('consult', 'cms/care'), ('proposals', 'cms/proposals'),
  ('mkov', 'cms/marketing'), ('mkemail', 'cms/marketing'), ('mkwa', 'cms/marketing'), ('mkaud', 'cms/marketing'),
  ('mkdesign', 'cms/marketing'), ('mktpl', 'cms/marketing'),
  ('menus', 'cms/menus'), ('menus', 'cms/pages'), ('menus', 'cms/site'), ('menus', 'cms/banners'), ('menus', 'cms/notices'), ('menus', 'cms/images'),
  ('pcards', 'cms/page-cards'),
  ('messaging', 'cms/messages'), ('messaging', 'cms/templates'),
  ('storage', 'cms/storage'), ('ai', 'cms/ai'), ('ai', 'ai-budgets'), ('logs', 'cms/activity'), ('audit', 'cms/audit'),
  ('settings', 'cms/settings'), ('settings', 'cms/admins'), ('settings', 'cms/roles'), ('settings', 'cms/backups'), ('settings', 'cms/switches'),
  ('settings', 'cms/payments'), ('settings', 'orgs'), ('settings', 'health');--> statement-breakpoint

-- ── 3. a team member's details ──
CREATE TABLE "cms_team_profiles" (
	"email" text PRIMARY KEY NOT NULL,
	"role_title" text NOT NULL,
	"mobile" text,
	"sections" text[] NOT NULL,
	"kyc_status" text NOT NULL,
	"pan" text,
	"aadhaar_last4" text,
	"address_line1" text,
	"address_line2" text,
	"city" text,
	"state" text,
	"pin" text,
	"stay" text,
	"alt_phone" text,
	"emergency_name" text,
	"emergency_phone" text,
	"work_days" text[] NOT NULL,
	"work_from" time NOT NULL,
	"work_to" time NOT NULL,
	"work_break" text,
	"work_mode" text NOT NULL,
	"work_place" text,
	"salary_minor" bigint NOT NULL,
	"payday" text NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_team_profiles_email_shape" CHECK ("email" IS NOT NULL AND "email" = lower(btrim("email")) AND "email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 254),
	CONSTRAINT "cms_team_profiles_role_usable" CHECK ("role_title" IS NOT NULL AND btrim("role_title") <> '' AND length("role_title") <= 80),
	-- An Indian mobile number: ten digits from 6 to 9.
	CONSTRAINT "cms_team_profiles_phones_shape" CHECK (("mobile" IS NULL OR "mobile" ~ '^[6-9][0-9]{9}$')
	  AND ("alt_phone" IS NULL OR "alt_phone" ~ '^[6-9][0-9]{9}$') AND ("emergency_phone" IS NULL OR "emergency_phone" ~ '^[6-9][0-9]{9}$')),
	-- At least one section, each a key (the function saving them checks each against cms_sections).
	CONSTRAINT "cms_team_profiles_sections_list" CHECK ("sections" IS NOT NULL AND cardinality("sections") BETWEEN 1 AND 200
	  AND array_position("sections", NULL) IS NULL),
	CONSTRAINT "cms_team_profiles_kyc_valid" CHECK ("kyc_status" IS NOT NULL AND "kyc_status" IN ('pending', 'verified', 'rejected')),
	CONSTRAINT "cms_team_profiles_pan_shape" CHECK ("pan" IS NULL OR "pan" ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
	CONSTRAINT "cms_team_profiles_aadhaar_last4" CHECK ("aadhaar_last4" IS NULL OR "aadhaar_last4" ~ '^[0-9]{4}$'),
	-- Verified means there is something verified: the PAN and the Aadhaar's last four.
	CONSTRAINT "cms_team_profiles_verified_has_ids" CHECK ("kyc_status" IS NOT NULL AND ("kyc_status" <> 'verified' OR ("pan" IS NOT NULL AND "aadhaar_last4" IS NOT NULL))),
	CONSTRAINT "cms_team_profiles_address_usable" CHECK (
	  ("address_line1" IS NULL OR (btrim("address_line1") <> '' AND length("address_line1") <= 200))
	  AND ("address_line2" IS NULL OR (btrim("address_line2") <> '' AND length("address_line2") <= 200))
	  AND ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
	  AND ("state" IS NULL OR (btrim("state") <> '' AND length("state") <= 80))
	  AND ("emergency_name" IS NULL OR (btrim("emergency_name") <> '' AND length("emergency_name") <= 120))
	  AND ("work_break" IS NULL OR (btrim("work_break") <> '' AND length("work_break") <= 40))
	  AND ("work_place" IS NULL OR (btrim("work_place") <> '' AND length("work_place") <= 80))),
	CONSTRAINT "cms_team_profiles_pin_shape" CHECK ("pin" IS NULL OR "pin" ~ '^[1-9][0-9]{5}$'),
	CONSTRAINT "cms_team_profiles_stay_valid" CHECK ("stay" IS NULL OR "stay" IN ('Own home', 'Rented home', 'With family', 'PG or hostel', 'Company accommodation')),
	CONSTRAINT "cms_team_profiles_days_valid" CHECK ("work_days" IS NOT NULL AND cardinality("work_days") BETWEEN 1 AND 7
	  AND array_position("work_days", NULL) IS NULL AND "work_days" <@ ARRAY['Mon','Tue','Wed','Thu','Fri','Sat','Sun']::text[]),
	CONSTRAINT "cms_team_profiles_hours_ordered" CHECK ("work_from" IS NOT NULL AND "work_to" IS NOT NULL AND "work_to" > "work_from"),
	CONSTRAINT "cms_team_profiles_mode_valid" CHECK ("work_mode" IS NOT NULL AND "work_mode" IN ('Office', 'Hybrid', 'Remote')),
	-- Rupees a month, in paise: up to ₹10,00,000.
	CONSTRAINT "cms_team_profiles_salary_range" CHECK ("salary_minor" IS NOT NULL AND "salary_minor" BETWEEN 0 AND 100000000),
	CONSTRAINT "cms_team_profiles_payday_valid" CHECK ("payday" IS NOT NULL AND "payday" IN ('1st', '5th', '7th', 'Last working day'))
);--> statement-breakpoint
ALTER TABLE "cms_team_profiles" ADD CONSTRAINT "cms_team_profiles_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_team_profiles" ADD CONSTRAINT "cms_team_profiles_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_team_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_team_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_team_profiles_functions_only" ON "cms_team_profiles" FOR SELECT USING ("email" = app.current_org()::text);--> statement-breakpoint

-- ── 4. the gate ──
-- Called by the API for every /v1/admin route before it runs, with the route's own pattern (Fastify's, never the
-- request's text). NULL lets it run; a sentence refuses it. Only a team member is ever refused here: everybody else
-- goes on to the route's own checks, as before.
CREATE OR REPLACE FUNCTION app.cms_route_gate(p_route text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor(); v_role text; v_email text; v_root text;
BEGIN
  SELECT admin_role, lower(email) INTO v_role, v_email FROM users WHERE id = v AND is_platform_admin AND disabled_at IS NULL;
  IF v_role IS DISTINCT FROM 'team' THEN RETURN NULL; END IF;
  IF p_route IS NULL OR p_route !~ '^/v1/admin/' THEN RETURN 'This section is not part of your access.'; END IF;
  v_root := substr(p_route, length('/v1/admin/') + 1);
  -- Who they are and the sidebar's figures: every page shows both.
  IF v_root IN ('cms/me', 'cms/counts') OR EXISTS (
    SELECT 1 FROM cms_team_profiles p JOIN cms_section_routes r ON r.section = ANY (p.sections)
    WHERE p.email = v_email AND (v_root = r.route OR v_root LIKE r.route || '/%')
  ) THEN
    PERFORM set_config('app.cms_gate', 'open', true);
    RETURN NULL;
  END IF;
  RETURN 'This section is not part of your access.';
END;
$$;--> statement-breakpoint

-- 0164's check, with the team role: a team member passes only once the gate has opened for this request's route.
CREATE OR REPLACE FUNCTION app.require_cms(p_module text) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.require_console_admin(); v_role text;
BEGIN
  SELECT admin_role INTO v_role FROM users WHERE id = v;
  IF v_role = 'team' THEN
    IF current_setting('app.cms_gate', true) IS DISTINCT FROM 'open' THEN
      RAISE EXCEPTION 'This section is not part of your access.' USING ERRCODE = '42501';
    END IF;
    RETURN v;
  END IF;
  IF p_module IS NULL THEN RETURN v; END IF;
  IF v_role = 'super_admin' THEN RETURN v; END IF;
  IF NOT coalesce((SELECT allowed FROM cms_role_permissions WHERE role = v_role AND module = p_module), false) THEN
    RAISE EXCEPTION 'Your admin role does not include %.', p_module USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- 0164's "who is signed in", with a team member's sections: the sidebar shows those and nothing else.
CREATE OR REPLACE FUNCTION app.cms_me() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.require_cms(NULL); v_role text; v_name text; v_email text;
BEGIN
  SELECT admin_role, coalesce(nullif(btrim(display_name), ''), email), email INTO v_role, v_name, v_email FROM users WHERE id = v;
  RETURN jsonb_build_object('userId', v, 'name', v_name, 'email', v_email, 'roleKey', v_role, 'role', app.cms_role_name(v_role),
    'modules', CASE WHEN v_role IN ('super_admin', 'team')
      THEN '["Users","Content","Commerce","Leads","Logs","Settings","Storage","Messaging"]'::jsonb
      ELSE coalesce((SELECT jsonb_agg(module ORDER BY module) FROM cms_role_permissions WHERE role = v_role AND allowed), '[]'::jsonb) END,
    'sections', CASE WHEN v_role = 'team'
      THEN coalesce((SELECT to_jsonb(p.sections) FROM cms_team_profiles p WHERE p.email = lower(v_email)), '[]'::jsonb) ELSE NULL END);
END;
$$;--> statement-breakpoint

-- ── 5. Team management: the super admin's alone ──
CREATE OR REPLACE FUNCTION app.require_super_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.require_console_admin();
BEGIN
  IF (SELECT admin_role FROM users WHERE id = v) IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Team management is for the super admin.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_team_json(p cms_team_profiles) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN p.email IS NULL THEN NULL ELSE jsonb_build_object(
    'roleTitle', p.role_title, 'mobile', p.mobile, 'sections', to_jsonb(p.sections),
    'kyc', jsonb_build_object('status', p.kyc_status, 'pan', p.pan, 'aadhaarLast4', p.aadhaar_last4),
    'address', jsonb_build_object('line1', p.address_line1, 'line2', p.address_line2, 'city', p.city, 'state', p.state, 'pin', p.pin, 'stay', p.stay),
    'altPhone', p.alt_phone, 'emergencyName', p.emergency_name, 'emergencyPhone', p.emergency_phone,
    'work', jsonb_build_object('days', to_jsonb(p.work_days), 'from', to_char(p.work_from, 'HH24:MI'), 'to', to_char(p.work_to, 'HH24:MI'),
      'brk', p.work_break, 'mode', p.work_mode, 'place', p.work_place),
    'salaryMinor', p.salary_minor, 'payday', p.payday, 'updatedAt', p.updated_at) END
$$;--> statement-breakpoint

-- The admin team (every admin and every waiting invitation, as Settings lists them), with each one's details.
CREATE OR REPLACE FUNCTION app.cms_team() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_super_admin();
  RETURN jsonb_build_object(
    'members', coalesce((SELECT jsonb_agg(m ORDER BY m->>'status' = 'Invited', m->>'name', m->>'email') FROM (
        SELECT jsonb_build_object('id', u.id, 'email', lower(u.email), 'name', coalesce(nullif(btrim(u.display_name), ''), u.email),
          'roleKey', u.admin_role, 'role', app.cms_role_name(u.admin_role),
          'status', CASE WHEN u.disabled_at IS NULL THEN 'Active' ELSE 'Suspended' END,
          'joinedAt', u.created_at, 'lastSeenAt', (SELECT max(se.last_seen_at) FROM sessions se WHERE se.user_id = u.id),
          'profile', app.cms_team_json(p)) AS m
        FROM users u LEFT JOIN cms_team_profiles p ON p.email = lower(u.email) WHERE u.is_platform_admin
        UNION ALL
        SELECT jsonb_build_object('id', 'invite:' || i.email, 'email', i.email, 'name', coalesce(i.name, i.email),
          'roleKey', i.role, 'role', app.cms_role_name(i.role), 'status', 'Invited', 'joinedAt', i.created_at, 'lastSeenAt', NULL,
          'profile', app.cms_team_json(p))
        FROM cms_admin_invites i LEFT JOIN cms_team_profiles p ON p.email = i.email) x(m)), '[]'::jsonb),
    'sections', coalesce((SELECT jsonb_agg(jsonb_build_object('key', s.key, 'label', s.label, 'group', s.grp,
        'opens', EXISTS (SELECT 1 FROM cms_section_routes r WHERE r.section = s.key)) ORDER BY s.position, s.key) FROM cms_sections s), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- Add a team member or save one's details. A new email is invited (or, if it has an account, made an admin) as a
-- team member; an existing admin keeps their role unless the super admin moves them to the team. The super admin's
-- own role never changes here.
CREATE OR REPLACE FUNCTION app.cms_team_save(p_email text, p_name text, p_team boolean, p jsonb) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_super_admin(); v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid; v_role text; v_sections text[]; v_bad text; v_before jsonb; v_result text := 'saved';
  v_days text[]; v_aadhaar text;
BEGIN
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Enter a valid work email.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p -> 'sections') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Pick at least one section they can open.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO v_sections FROM jsonb_array_elements_text(p -> 'sections') x;
  IF cardinality(v_sections) = 0 THEN RAISE EXCEPTION 'Pick at least one section they can open.' USING ERRCODE = '22023'; END IF;
  SELECT x INTO v_bad FROM unnest(v_sections) x WHERE NOT EXISTS (SELECT 1 FROM cms_sections s WHERE s.key = x) LIMIT 1;
  IF v_bad IS NOT NULL THEN RAISE EXCEPTION 'There is no section called %.', v_bad USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p -> 'days') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Pick their working days.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(x ORDER BY array_position(ARRAY['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], x)), '{}') INTO v_days
    FROM (SELECT DISTINCT x FROM jsonb_array_elements_text(p -> 'days') x) d;
  IF cardinality(v_days) = 0 THEN RAISE EXCEPTION 'Pick their working days.' USING ERRCODE = '22023'; END IF;
  -- Only the last four digits of an Aadhaar number are kept.
  v_aadhaar := regexp_replace(coalesce(p ->> 'aadhaar', ''), '\s', '', 'g');
  IF v_aadhaar <> '' AND v_aadhaar !~ '^[0-9]{12}$' AND v_aadhaar !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Aadhaar number must be 12 digits.' USING ERRCODE = '22023';
  END IF;

  SELECT id, admin_role INTO v_user, v_role FROM users WHERE lower(email) = v_email;
  IF v_role = 'super_admin' THEN RAISE EXCEPTION 'The super admin opens every section; there is nothing to pick.' USING ERRCODE = '22023'; END IF;
  SELECT app.cms_team_json(t) INTO v_before FROM cms_team_profiles t WHERE t.email = v_email;

  INSERT INTO cms_team_profiles (email, role_title, mobile, sections, kyc_status, pan, aadhaar_last4, address_line1, address_line2, city, state,
    pin, stay, alt_phone, emergency_name, emergency_phone, work_days, work_from, work_to, work_break, work_mode, work_place, salary_minor, payday,
    created_by, updated_by)
  VALUES (v_email, btrim(coalesce(p ->> 'roleTitle', '')), nullif(p ->> 'mobile', ''), v_sections, coalesce(p ->> 'kyc', 'pending'),
    nullif(upper(btrim(coalesce(p ->> 'pan', ''))), ''), nullif(right(v_aadhaar, 4), ''),
    nullif(btrim(coalesce(p ->> 'line1', '')), ''), nullif(btrim(coalesce(p ->> 'line2', '')), ''), nullif(btrim(coalesce(p ->> 'city', '')), ''),
    nullif(btrim(coalesce(p ->> 'state', '')), ''), nullif(p ->> 'pin', ''), nullif(p ->> 'stay', ''), nullif(p ->> 'altPhone', ''),
    nullif(btrim(coalesce(p ->> 'emergencyName', '')), ''), nullif(p ->> 'emergencyPhone', ''), v_days,
    (p ->> 'from')::time, (p ->> 'to')::time, nullif(btrim(coalesce(p ->> 'brk', '')), ''), p ->> 'mode',
    nullif(btrim(coalesce(p ->> 'place', '')), ''), round(coalesce((p ->> 'salary')::numeric, 0) * 100)::bigint, coalesce(p ->> 'payday', '1st'),
    v_admin, v_admin)
  ON CONFLICT (email) DO UPDATE SET role_title = EXCLUDED.role_title, mobile = EXCLUDED.mobile, sections = EXCLUDED.sections,
    kyc_status = EXCLUDED.kyc_status, pan = EXCLUDED.pan,
    -- A blank Aadhaar keeps the last four already held: the page never has the full number to send back.
    aadhaar_last4 = coalesce(EXCLUDED.aadhaar_last4, cms_team_profiles.aadhaar_last4),
    address_line1 = EXCLUDED.address_line1, address_line2 = EXCLUDED.address_line2, city = EXCLUDED.city, state = EXCLUDED.state,
    pin = EXCLUDED.pin, stay = EXCLUDED.stay, alt_phone = EXCLUDED.alt_phone, emergency_name = EXCLUDED.emergency_name,
    emergency_phone = EXCLUDED.emergency_phone, work_days = EXCLUDED.work_days, work_from = EXCLUDED.work_from, work_to = EXCLUDED.work_to,
    work_break = EXCLUDED.work_break, work_mode = EXCLUDED.work_mode, work_place = EXCLUDED.work_place, salary_minor = EXCLUDED.salary_minor,
    payday = EXCLUDED.payday, updated_by = v_admin, updated_at = now();

  IF v_user IS NOT NULL AND v_role IS NULL THEN
    UPDATE users SET is_platform_admin = true, admin_role = 'team' WHERE id = v_user;
    v_result := 'granted';
  ELSIF v_user IS NOT NULL AND p_team AND v_role <> 'team' THEN
    UPDATE users SET admin_role = 'team' WHERE id = v_user;
  ELSIF v_user IS NULL AND NOT EXISTS (SELECT 1 FROM cms_admin_invites WHERE email = v_email) THEN
    INSERT INTO cms_admin_invites (email, name, role, invited_by) VALUES (v_email, nullif(btrim(coalesce(p_name, '')), ''), 'team', v_admin);
    v_result := 'invited';
  ELSIF v_user IS NULL AND p_team THEN
    UPDATE cms_admin_invites SET role = 'team' WHERE email = v_email;
  END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_before IS NULL THEN 'team.add' ELSE 'team.edit' END, 'team_member', v_email, NULL, v_before,
    (SELECT app.cms_team_json(t) FROM cms_team_profiles t WHERE t.email = v_email));
  RETURN v_result;
END;
$$;--> statement-breakpoint

-- The sidebar's figure beside Team management: the admin team and its waiting invitations, as the page lists them.
CREATE OR REPLACE FUNCTION app.cms_counts_team() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('team', (SELECT count(*) FROM users WHERE is_platform_admin) + (SELECT count(*) FROM cms_admin_invites))
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_counts_team() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_route_gate(text), app.require_super_admin(), app.cms_team_json(cms_team_profiles), app.cms_team(),
  app.cms_team_save(text, text, boolean, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_route_gate(text), app.cms_team(), app.cms_team_save(text, text, boolean, jsonb) TO costume_app;
