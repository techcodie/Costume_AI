-- ════════════════════════════════════════════════════════════════════════════
-- 0210 · NOBODY IN THE ADMIN PANEL SUSPENDS, REMOVES OR CHANGES THE SUPER ADMIN,
--        OR THEIR OWN ADMIN ACCOUNT
--
--   Before this, an admin with the Users module (Support, Moderator, or a team
--   member given Users) could suspend the super admin through
--   POST /v1/admin/cms/users/bulk or /users/:id/suspend, or change the super
--   admin's email through Edit user and then send that address a set-password
--   link. Each is refused here, in the function that writes, with one sentence:
--
--   1. app.cms_refuse_protected(target, actor): the caller's own account, or
--      any super admin's, is refused. Called by:
--        - app.admin_disable_user (0133): suspending, from the CMS and the old
--          console alike;
--        - app.cms_invite_admin (0164): changing an existing admin's role,
--          including one's own (it already refused demoting a super admin);
--        - app.cms_edit_user (0165): another admin editing a super admin's
--          account (name, email, phone…); editing one's own stays allowed.
--      app.cms_remove_admin (0164) and app.cms_team_save (0209) already refuse
--      a super admin and the caller, and are unchanged. Nothing deletes a user
--      from the panel.
--   2. users_super_admin_kept, a trigger on users, so a function written later
--      cannot skip it: inside a request (app.current_user is set), suspending,
--      demoting or deleting a super admin, or suspending or changing one's own
--      admin role, is refused. The owner's own maintenance, which sets no acting
--      user, is untouched, and so is promoting an account.
--   3. app.cms_counts() (0165): a team member gets the figures of their own
--      sections only (a key is `<section>` or `<section>.<category>`). The loop
--      that adds every app.cms_counts_<group>() up is unchanged.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION app.cms_refuse_protected(p_user uuid, p_actor uuid) RETURNS void
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_user = p_actor THEN
    RAISE EXCEPTION 'You cannot suspend, remove or change your own admin account.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user AND admin_role = 'super_admin') THEN
    RAISE EXCEPTION 'The super admin cannot be suspended, removed or changed from the admin panel.' USING ERRCODE = '42501';
  END IF;
END;
$$;--> statement-breakpoint

-- 0133's, with the super admin refused. Its own sentence for the caller's own account stays first.
CREATE OR REPLACE FUNCTION app.admin_disable_user(p_user uuid, p_reason text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_ended integer;
BEGIN
  IF p_user = v_admin THEN RAISE EXCEPTION 'You cannot disable your own account.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_refuse_protected(p_user, v_admin);
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user AND disabled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This person is already disabled.' USING ERRCODE = '22023';
  END IF;
  UPDATE users SET disabled_at = now(), disabled_reason = btrim(p_reason) WHERE id = p_user;
  UPDATE sessions SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS v_ended = ROW_COUNT;
  PERFORM app.admin_audit_write(v_admin, 'user.disable', 'user', p_user::text, p_reason,
    jsonb_build_object('disabled', false), jsonb_build_object('disabled', true, 'sessionsEnded', v_ended));
  RETURN v_ended;
END;
$$;--> statement-breakpoint

-- 0164's, with an existing admin's role refused when it is the caller's own or a super admin's.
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
    IF v_was IS NOT NULL AND v_was IS DISTINCT FROM v_key THEN PERFORM app.cms_refuse_protected(v_user, v_admin); END IF;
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

-- 0165's, with a super admin's account refused to every other admin: a changed email and a set-password link
-- sent to it would hand the account over.
CREATE OR REPLACE FUNCTION app.cms_edit_user(p_user uuid, p_name text, p_email text, p_role text, p_phone text, p_country text, p_state text, p_city text, p_kyc text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_before jsonb; v_persona text := app.cms_persona_of(p_role); v_kyc text;
BEGIN
  SELECT jsonb_build_object('name', display_name, 'email', email, 'persona', persona, 'phone', phone, 'country', country, 'state', state, 'city', city, 'kyc', kyc_status)
  INTO v_before FROM users WHERE id = p_user;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF p_user <> v_admin THEN PERFORM app.cms_refuse_protected(p_user, v_admin); END IF;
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

-- The same refusal at the row, for any writer inside a request. Runs after users_admin_role_follows (name order), so
-- a demotion is seen as the role it leaves behind.
CREATE OR REPLACE FUNCTION app.users_super_admin_kept() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE v_actor text := nullif(current_setting('app.current_user', true), '');
BEGIN
  IF v_actor IS NULL THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.admin_role = 'super_admin' THEN
      RAISE EXCEPTION 'The super admin cannot be suspended, removed or changed from the admin panel.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.admin_role = 'super_admin'
     AND ((NEW.disabled_at IS NOT NULL AND OLD.disabled_at IS NULL) OR NEW.admin_role IS DISTINCT FROM 'super_admin') THEN
    RAISE EXCEPTION 'The super admin cannot be suspended, removed or changed from the admin panel.' USING ERRCODE = '42501';
  END IF;
  IF OLD.id::text = v_actor
     AND ((NEW.disabled_at IS NOT NULL AND OLD.disabled_at IS NULL) OR (OLD.admin_role IS NOT NULL AND NEW.admin_role IS DISTINCT FROM OLD.admin_role)) THEN
    RAISE EXCEPTION 'You cannot suspend, remove or change your own admin account.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_super_admin_kept" BEFORE UPDATE OF disabled_at, admin_role, is_platform_admin OR DELETE ON "users"
  FOR EACH ROW EXECUTE FUNCTION app.users_super_admin_kept();--> statement-breakpoint

-- 0165's, with a team member's figures limited to their own sections.
CREATE OR REPLACE FUNCTION app.cms_counts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb := '{}'::jsonb; part jsonb; f text; k text; n jsonb; v_admin uuid := app.require_cms(NULL); v_sections text[];
BEGIN
  FOR f IN SELECT p.proname FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
           WHERE ns.nspname = 'app' AND p.proname LIKE 'cms\_counts\_%' AND p.pronargs = 0 ORDER BY p.proname LOOP
    EXECUTE format('SELECT app.%I()', f) INTO part;
    FOR k, n IN SELECT * FROM jsonb_each(coalesce(part, '{}'::jsonb)) LOOP
      v := v || jsonb_build_object(k, coalesce((v ->> k)::numeric, 0) + coalesce((n #>> '{}')::numeric, 0));
    END LOOP;
  END LOOP;
  IF (SELECT admin_role FROM users WHERE id = v_admin) = 'team' THEN
    SELECT coalesce(p.sections, '{}') INTO v_sections FROM users u LEFT JOIN cms_team_profiles p ON p.email = lower(u.email) WHERE u.id = v_admin;
    SELECT coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) INTO v
      FROM jsonb_each(v) e WHERE split_part(e.key, '.', 1) = ANY (coalesce(v_sections, '{}'));
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_refuse_protected(uuid, uuid), app.users_super_admin_kept() FROM PUBLIC;
