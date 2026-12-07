-- ════════════════════════════════════════════════════════════════════════════
-- 0164 · THE CMS'S FOUNDATION — sir's admin panel (design/uploads/costume-cms-7dec.html)
--
--   1. ADMIN ROLES. His Settings has an Admin team (Super admin, Content
--      manager, Support, Finance, Moderator, Analyst) and a Roles and
--      permissions table: which of eight modules each role may open.
--      `users.is_platform_admin` stays the gate everything already checks;
--      `users.admin_role` says WHICH admin, and a trigger keeps the two in
--      step, so every older path that sets the flag (tests, the bootstrap)
--      makes a Super admin and nothing can hold a role without the flag.
--   2. THE PERMISSION TABLE, seeded with his defaults. Super admin is every
--      module and is not editable — his switch row is disabled.
--   3. THE AUDIT LOG FOR HIS PANEL. His log is Time · Admin · Action · Item ·
--      IP and asks no reason. So `reason` becomes optional (a NULL says "none
--      was asked", it is never filled with a sentence we made up), `ip` is
--      added, and the target vocabulary widens to what his pages change.
--      The console's older acts keep asking for a reason in the API.
--   4. app.require_cms(module): the admin, not disabled, whose role opens the
--      module. Every CMS function starts with it.
--   5. The admin team: invite (an existing account at once; a new address
--      when it signs up), change a role, remove. Two people at most can do
--      it wrong: nobody removes a Super admin from the panel, and nobody
--      removes themselves.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. which admin ──
ALTER TABLE "users" ADD COLUMN "admin_role" text;--> statement-breakpoint
UPDATE "users" SET "admin_role" = 'super_admin' WHERE "is_platform_admin";--> statement-breakpoint
-- A role is one of his six, or none.
ALTER TABLE "users" ADD CONSTRAINT "users_admin_role_valid" CHECK ("admin_role" IS NULL
  OR "admin_role" IN ('super_admin','content_manager','support','finance','moderator','analyst'));--> statement-breakpoint
-- An admin has a role and only an admin has one. is_platform_admin is NOT NULL, so this is total.
ALTER TABLE "users" ADD CONSTRAINT "users_admin_role_iff_admin" CHECK (
  ("is_platform_admin" AND "admin_role" IS NOT NULL) OR (NOT "is_platform_admin" AND "admin_role" IS NULL));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.users_admin_role_follows() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_platform_admin AND NEW.admin_role IS NULL THEN NEW.admin_role := 'super_admin'; END IF;
  IF NOT NEW.is_platform_admin THEN NEW.admin_role := NULL; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_admin_role_follows" BEFORE INSERT OR UPDATE OF is_platform_admin, admin_role ON "users"
  FOR EACH ROW EXECUTE FUNCTION app.users_admin_role_follows();--> statement-breakpoint

-- An address invited to the admin team before it had an account.
CREATE TABLE "cms_admin_invites" (
	"email" text PRIMARY KEY NOT NULL,
	"name" text,
	"role" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_admin_invites_email_shape" CHECK ("email" = lower(btrim("email")) AND "email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 254),
	CONSTRAINT "cms_admin_invites_role_valid" CHECK ("role" IN ('content_manager','support','finance','moderator','analyst','super_admin')),
	CONSTRAINT "cms_admin_invites_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 120))
);--> statement-breakpoint
ALTER TABLE "cms_admin_invites" ADD CONSTRAINT "cms_admin_invites_invited_by_fk" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_admin_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_admin_invites" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Never visible to the application role: an email (its CHECK wants an @) never equals an
-- organisation's id, so this is FALSE whenever a context exists. It is a comparison WITH A COLUMN
-- on purpose — the planner evaluates app.current_org() to estimate it, so a contextless read
-- raises even while the table is empty (0129's training_videos note). Functions only.
CREATE POLICY "cms_admin_invites_functions_only" ON "cms_admin_invites" FOR SELECT USING ("email" = app.current_org()::text);--> statement-breakpoint

-- An invited address that signs up joins the team with the role it was invited to.
CREATE OR REPLACE FUNCTION app.users_claim_admin_invite() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_role text;
BEGIN
  DELETE FROM public.cms_admin_invites WHERE email = lower(btrim(NEW.email)) RETURNING role INTO v_role;
  IF v_role IS NOT NULL THEN
    NEW.is_platform_admin := true;
    NEW.admin_role := v_role;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_claim_admin_invite" BEFORE INSERT ON "users"
  FOR EACH ROW EXECUTE FUNCTION app.users_claim_admin_invite();--> statement-breakpoint

-- ── 2. his Roles and permissions ──
CREATE TABLE "cms_role_permissions" (
	"role" text NOT NULL,
	"module" text NOT NULL,
	"allowed" boolean NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_role_permissions_pkey" PRIMARY KEY ("role", "module"),
	-- Super admin is every module and is not in this table: it cannot be switched off.
	CONSTRAINT "cms_role_permissions_role_valid" CHECK ("role" IN ('content_manager','support','finance','moderator','analyst')),
	CONSTRAINT "cms_role_permissions_module_valid" CHECK ("module" IN ('Users','Content','Commerce','Leads','Logs','Settings','Storage','Messaging'))
);--> statement-breakpoint
ALTER TABLE "cms_role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_role_permissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Invisible to the application role the same way: a role is one of five words, never an organisation's id.
CREATE POLICY "cms_role_permissions_functions_only" ON "cms_role_permissions" FOR SELECT USING ("role" = app.current_org()::text);--> statement-breakpoint
-- His defaults, as his file computes them (DB.perm).
INSERT INTO "cms_role_permissions" ("role", "module", "allowed")
SELECT r, m, CASE
  WHEN r = 'content_manager' THEN m IN ('Content','Messaging')
  WHEN r = 'support' THEN m IN ('Users','Leads','Messaging','Logs')
  WHEN r = 'finance' THEN m IN ('Commerce','Logs')
  WHEN r = 'moderator' THEN m IN ('Users','Content','Logs')
  WHEN r = 'analyst' THEN m IN ('Logs','Storage')
  ELSE false END
FROM unnest(ARRAY['content_manager','support','finance','moderator','analyst']) r,
     unnest(ARRAY['Users','Content','Commerce','Leads','Logs','Settings','Storage','Messaging']) m;--> statement-breakpoint

-- ── 3. the audit log for his panel ──
ALTER TABLE "admin_audit" ALTER COLUMN "reason" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_reason_given";--> statement-breakpoint
-- None asked (NULL), or a real one: three characters at least. NULL is decided first, on purpose.
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_reason_given" CHECK ("reason" IS NULL
  OR (length(btrim("reason")) >= 3 AND length("reason") <= 1000));--> statement-breakpoint
ALTER TABLE "admin_audit" ADD COLUMN "ip" inet;--> statement-breakpoint
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN (
  'org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure',
  'care_message','call_request','consult_request',
  -- 0164 onwards: what sir's panel changes.
  'admin','role','kyc','house','portfolio','gig','application','workshop','tailor_request','project','note_limit',
  'design','merch','component','size_chart','measurement','shop_product','brand','listing','order','lead','proposal',
  'menu_item','page','banner','notice','template','message','storage','integration','backup','plan'));--> statement-breakpoint

-- Written by the CMS functions and by nothing else (no grant). The IP is the request's, set by the API.
CREATE OR REPLACE FUNCTION app.cms_audit(p_admin uuid, p_action text, p_kind text, p_target text, p_reason text, p_before jsonb, p_after jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_ip inet; v_id uuid;
BEGIN
  BEGIN
    v_ip := nullif(current_setting('app.request_ip', true), '')::inet;
  EXCEPTION WHEN invalid_text_representation THEN v_ip := NULL;
  END;
  INSERT INTO public.admin_audit (actor_user_id, action, target_kind, target_id, reason, before, after, ip)
  VALUES (p_admin, p_action, p_kind, left(p_target, 200), nullif(btrim(coalesce(p_reason, '')), ''), p_before, p_after, v_ip)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- ── 4. the gate ──
CREATE OR REPLACE FUNCTION app.require_cms(p_module text) RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.require_console_admin(); v_role text;
BEGIN
  IF p_module IS NULL THEN RETURN v; END IF;
  SELECT admin_role INTO v_role FROM users WHERE id = v;
  IF v_role = 'super_admin' THEN RETURN v; END IF;
  IF NOT coalesce((SELECT allowed FROM cms_role_permissions WHERE role = v_role AND module = p_module), false) THEN
    RAISE EXCEPTION 'Your admin role does not include %.', p_module USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_role_name(p_role text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'super_admin' THEN 'Super admin' WHEN 'content_manager' THEN 'Content manager' WHEN 'support' THEN 'Support'
    WHEN 'finance' THEN 'Finance' WHEN 'moderator' THEN 'Moderator' WHEN 'analyst' THEN 'Analyst' ELSE p_role END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_role_key(p_name text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_name WHEN 'Super admin' THEN 'super_admin' WHEN 'Content manager' THEN 'content_manager' WHEN 'Support' THEN 'support'
    WHEN 'Finance' THEN 'finance' WHEN 'Moderator' THEN 'moderator' WHEN 'Analyst' THEN 'analyst' ELSE NULL END
$$;--> statement-breakpoint

-- Who is signed in to the panel, and which modules their role opens.
CREATE OR REPLACE FUNCTION app.cms_me() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.require_cms(NULL); v_role text; v_name text; v_email text;
BEGIN
  SELECT admin_role, coalesce(nullif(btrim(display_name), ''), email), email INTO v_role, v_name, v_email FROM users WHERE id = v;
  RETURN jsonb_build_object('userId', v, 'name', v_name, 'email', v_email, 'roleKey', v_role, 'role', app.cms_role_name(v_role),
    'modules', CASE WHEN v_role = 'super_admin'
      THEN '["Users","Content","Commerce","Leads","Logs","Settings","Storage","Messaging"]'::jsonb
      ELSE coalesce((SELECT jsonb_agg(module ORDER BY module) FROM cms_role_permissions WHERE role = v_role AND allowed), '[]'::jsonb) END);
END;
$$;--> statement-breakpoint

-- ── 5. the admin team ──
CREATE OR REPLACE FUNCTION app.cms_role_matrix() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Settings');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('role', app.cms_role_name(role), 'module', module, 'allowed', allowed) ORDER BY role, module)
                   FROM cms_role_permissions), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_set_permission(p_role text, p_module text, p_allowed boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_key text := app.cms_role_key(p_role); v_before boolean;
BEGIN
  IF v_key = 'super_admin' THEN RAISE EXCEPTION 'Super admin has every module and cannot be changed.' USING ERRCODE = '22023'; END IF;
  SELECT allowed INTO v_before FROM cms_role_permissions WHERE role = v_key AND module = p_module;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such role or module.' USING ERRCODE = '22023'; END IF;
  IF p_allowed IS NULL THEN RAISE EXCEPTION 'Say on or off.' USING ERRCODE = '22023'; END IF;
  UPDATE cms_role_permissions SET allowed = p_allowed, updated_by = v_admin, updated_at = now() WHERE role = v_key AND module = p_module;
  PERFORM app.cms_audit(v_admin, 'role.permission.set', 'role', p_role || ' / ' || p_module, NULL,
    jsonb_build_object('allowed', v_before), jsonb_build_object('allowed', p_allowed));
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_admins() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Settings');
  RETURN jsonb_build_object(
    'admins', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email,
        'role', app.cms_role_name(u.admin_role), 'status', CASE WHEN u.disabled_at IS NULL THEN 'Active' ELSE 'Suspended' END,
        'lastSeenAt', (SELECT max(se.last_seen_at) FROM sessions se WHERE se.user_id = u.id)) ORDER BY u.created_at, u.id)
      FROM users u WHERE u.is_platform_admin), '[]'::jsonb),
    'invites', coalesce((SELECT jsonb_agg(jsonb_build_object('id', 'invite:' || i.email, 'name', coalesce(i.name, i.email), 'email', i.email,
        'role', app.cms_role_name(i.role), 'status', 'Invited', 'lastSeenAt', NULL) ORDER BY i.created_at, i.email)
      FROM cms_admin_invites i), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- Answers 'granted' (an account existed and is now on the team) or 'invited' (it will join on sign-up).
CREATE OR REPLACE FUNCTION app.cms_invite_admin(p_email text, p_name text, p_role text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_email text := lower(btrim(coalesce(p_email, ''))); v_key text := app.cms_role_key(p_role);
  v_user uuid; v_was text;
BEGIN
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Email is needed.' USING ERRCODE = '22023'; END IF;
  IF v_key IS NULL THEN RAISE EXCEPTION 'Pick one of the roles.' USING ERRCODE = '22023'; END IF;
  IF v_key = 'super_admin' AND (SELECT admin_role FROM users WHERE id = v_admin) <> 'super_admin' THEN
    RAISE EXCEPTION 'Only a Super admin can invite a Super admin.' USING ERRCODE = '42501';
  END IF;
  SELECT id, admin_role INTO v_user, v_was FROM users WHERE lower(email) = v_email;
  IF v_user IS NOT NULL THEN
    IF v_was = 'super_admin' AND v_key <> 'super_admin' THEN
      RAISE EXCEPTION 'Super admins cannot be changed here.' USING ERRCODE = '22023';
    END IF;
    UPDATE users SET is_platform_admin = true, admin_role = v_key WHERE id = v_user;
    PERFORM app.cms_audit(v_admin, 'admin.grant', 'admin', v_email, NULL, jsonb_build_object('role', v_was), jsonb_build_object('role', v_key));
    RETURN 'granted';
  END IF;
  INSERT INTO cms_admin_invites (email, name, role, invited_by) VALUES (v_email, nullif(btrim(coalesce(p_name, '')), ''), v_key, v_admin)
  ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, invited_by = EXCLUDED.invited_by, created_at = now();
  PERFORM app.cms_audit(v_admin, 'admin.invite', 'admin', v_email, NULL, NULL, jsonb_build_object('role', v_key));
  RETURN 'invited';
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_remove_admin(p_email text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_email text := lower(btrim(coalesce(p_email, ''))); v_user uuid; v_role text;
BEGIN
  DELETE FROM cms_admin_invites WHERE email = v_email RETURNING role INTO v_role;
  IF FOUND THEN
    PERFORM app.cms_audit(v_admin, 'admin.invite.cancel', 'admin', v_email, NULL, jsonb_build_object('role', v_role), NULL);
    RETURN;
  END IF;
  SELECT id, admin_role INTO v_user, v_role FROM users WHERE lower(email) = v_email AND is_platform_admin;
  IF v_user IS NULL THEN RAISE EXCEPTION 'There is no such admin.' USING ERRCODE = 'P0002'; END IF;
  IF v_role = 'super_admin' THEN RAISE EXCEPTION 'Super admins cannot be removed here.' USING ERRCODE = '22023'; END IF;
  IF v_user = v_admin THEN RAISE EXCEPTION 'You cannot remove yourself.' USING ERRCODE = '22023'; END IF;
  UPDATE users SET is_platform_admin = false WHERE id = v_user;
  PERFORM app.cms_audit(v_admin, 'admin.remove', 'admin', v_email, NULL, jsonb_build_object('role', v_role), NULL);
END;
$$;--> statement-breakpoint


-- ── 6. the sidebar's counts and the top bar's search (each later CMS migration replaces these as pages arrive) ──
-- An org is a production house when its owner signed up as one.
CREATE OR REPLACE FUNCTION app.cms_house_orgs() RETURNS TABLE (org_id uuid, owner_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.org_id, m.user_id FROM memberships m JOIN users u ON u.id = m.user_id
  WHERE m.role = 'owner' AND u.persona = 'production'
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_counts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM users),
    'approvals', (SELECT count(*) FROM moderation_reports WHERE status = 'open'),
    'houses', (SELECT count(DISTINCT org_id) FROM app.cms_house_orgs()),
    'freelancers', (SELECT count(*) FROM freelancer_portfolios),
    'projects', (SELECT count(*) FROM projects WHERE archived_at IS NULL),
    'consult', (SELECT count(*) FROM consult_requests),
    'proposals', (SELECT count(*) FROM proposals WHERE status <> 'draft'));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search(p_query text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_q text := '%' || replace(replace(replace(coalesce(btrim(p_query), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
BEGIN
  PERFORM app.require_cms(NULL);
  IF length(btrim(coalesce(p_query, ''))) < 2 THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(h) FROM (
    (SELECT jsonb_build_object('kind', 'Users', 'page', 'users', 'table', 'users', 'id', u.id, 'title', coalesce(nullif(btrim(u.display_name), ''), u.email),
        'sub', coalesce(u.persona, 'No role yet')) h
     FROM users u WHERE u.email ILIKE v_q OR coalesce(u.display_name, '') ILIKE v_q ORDER BY u.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Production houses', 'page', 'houses', 'table', 'houses', 'id', o.id, 'title', o.name, 'sub', coalesce(u.email, ''))
     FROM app.cms_house_orgs() h JOIN orgs o ON o.id = h.org_id JOIN users u ON u.id = h.owner_id
     WHERE o.name ILIKE v_q ORDER BY o.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Projects', 'page', 'projects', 'table', 'pr', 'id', p.id, 'title', p.title, 'sub', o.name)
     FROM projects p JOIN orgs o ON o.id = p.org_id WHERE p.title ILIKE v_q AND p.archived_at IS NULL ORDER BY p.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Freelancers', 'page', 'freelancers', 'table', 'fl', 'id', f.id, 'title', f.name, 'sub', f.role)
     FROM freelancer_portfolios f WHERE f.name ILIKE v_q ORDER BY f.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Consult us', 'page', 'consult', 'table', 'cs', 'id', c.id,
        'title', coalesce(nullif(btrim(c.production_name), ''), c.contact_name, c.service), 'sub', c.service)
     FROM consult_requests c WHERE coalesce(c.production_name, '') ILIKE v_q OR coalesce(c.contact_name, '') ILIKE v_q ORDER BY c.created_at DESC LIMIT 3)
  ) x), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.cms_audit(uuid, text, text, text, text, jsonb, jsonb), app.users_claim_admin_invite(), app.cms_house_orgs() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.require_cms(text)', 'app.cms_me()', 'app.cms_role_matrix()', 'app.cms_set_permission(text, text, boolean)',
    'app.cms_admins()', 'app.cms_invite_admin(text, text, text)', 'app.cms_remove_admin(text)',
    'app.cms_counts()', 'app.cms_search(text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
