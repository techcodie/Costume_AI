-- ════════════════════════════════════════════════════════════════════════════
-- 0206 · SIR'S 14 DECEMBER REGISTRATIONS (People → Registrations: Overview,
--        Costume designers, Production houses, Freelancers by category, Cast,
--        Crew, Directors, Students, Brands, Instagram brands)
--
--   1. WHO REGISTERED WHOM, FROM TODAY. Sir's rule: a costume designer, or a
--      production house that signs up with us, is the authority who registers
--      their production house, tailors, freelancers, crew, cast and director.
--      Today that is a sign-up from an invitation: the studio invites a person
--      to a production and the person makes their account from the link.
--      Nothing recorded it. `users.registered_via` now says how an account was
--      made — `self` (signed up on their own), `invitation` (from a studio's
--      invitation; `registered_by` is who sent it and `registered_by_org` the
--      studio it came from) or `admin` (made from this panel; `registered_by`
--      is the admin). NULL is "not recorded": every account made before this
--      migration. NOTHING IS BACKFILLED: an accepted invitation does not say
--      whether it made the account or was accepted by an account that already
--      existed, and a guess would put a person under the wrong authority.
--      Both registrar columns are SET NULL when that account or studio goes:
--      the row still says it came from an invitation, and the page says the
--      inviter is gone, rather than losing how the account was made.
--   2. app.auth_record_registration(user, invitation hash): written once, by
--      the sign-up route, for an account made in the last ten minutes.
--      A sign-up whose invitation cannot be found accepted by that account
--      records nothing: "self" would be false.
--   3. Sir's Add user (0170) records itself as `admin`.
--   4. INSTAGRAM BRANDS: brands found on Instagram, before they register —
--      his stages Not contacted, Invited, Interested, Onboarded, Declined.
--      Onboarding makes the Shop's brand (an Instagram seller, 0178) and the
--      row points at it; nothing else may be Onboarded. Followers and products
--      seen are what the admin read on the brand's Instagram page when adding
--      it. Functions only.
--   5. app.cms_registrations(): every person with how they registered and,
--      when an authority registered them, which one; the houses; the figures
--      his Overview draws. Counts and search for the sidebar and the top bar.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. how an account was made ──
ALTER TABLE "users" ADD COLUMN "registered_via" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "registered_by" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "registered_by_org" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_registered_by_fk" FOREIGN KEY ("registered_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_registered_by_org_fk" FOREIGN KEY ("registered_by_org") REFERENCES "orgs"("id") ON DELETE SET NULL;--> statement-breakpoint
-- NULL is its own arm: not recorded.
ALTER TABLE "users" ADD CONSTRAINT "users_registered_via_valid" CHECK ("registered_via" IS NULL
  OR "registered_via" IN ('self', 'invitation', 'admin'));--> statement-breakpoint
-- A registrar only beside a way that has one: an account made on its own, or not recorded, names nobody.
-- Every arm is an IS [NOT] NULL test or a comparison inside one, so the expression is never UNKNOWN.
ALTER TABLE "users" ADD CONSTRAINT "users_registered_by_fits" CHECK (
  ("registered_by" IS NULL AND "registered_by_org" IS NULL)
  OR ("registered_via" IS NOT NULL AND "registered_via" IN ('invitation', 'admin')));--> statement-breakpoint
CREATE INDEX "users_registered_by_idx" ON "users" ("registered_by");--> statement-breakpoint
CREATE INDEX "users_registered_by_org_idx" ON "users" ("registered_by_org");--> statement-breakpoint

-- ── 2. the sign-up route records it, once ──
CREATE OR REPLACE FUNCTION app.auth_record_registration(p_user uuid, p_invitation_hash text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_by uuid; v_org uuid; v_found boolean;
BEGIN
  IF p_invitation_hash IS NULL THEN
    UPDATE public.users SET registered_via = 'self'
     WHERE id = p_user AND registered_via IS NULL AND created_at > now() - interval '10 minutes';
    RETURN CASE WHEN FOUND THEN 'self' ELSE NULL END;
  END IF;
  SELECT invited_by, org_id, true INTO v_by, v_org, v_found FROM public.invitations
   WHERE token_hash = p_invitation_hash AND accepted_by = p_user;
  IF v_found IS NULL THEN RETURN NULL; END IF;
  UPDATE public.users SET registered_via = 'invitation', registered_by = v_by, registered_by_org = v_org
   WHERE id = p_user AND registered_via IS NULL AND created_at > now() - interval '10 minutes';
  RETURN CASE WHEN FOUND THEN 'invitation' ELSE NULL END;
END;
$$;--> statement-breakpoint

-- ── 3. sir's Add user (0170), recording that the admin team made the account ──
CREATE OR REPLACE FUNCTION app.cms_create_user(p_email text, p_name text, p_role text, p_plan text, p_house_type text, p_city text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_email text := lower(btrim(coalesce(p_email, ''))); v_persona text := app.cms_persona_of(p_role);
  v_user uuid; v_org uuid; v_plan text;
BEGIN
  IF nullif(btrim(coalesce(p_name, '')), '') IS NULL OR v_email = '' THEN RAISE EXCEPTION 'Name and email are needed' USING ERRCODE = '22023'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'That is not an email address.' USING ERRCODE = '22023'; END IF;
  IF v_persona IS NULL THEN RAISE EXCEPTION 'Pick one of the roles.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE lower(email) = v_email) THEN RAISE EXCEPTION 'An account already uses that email.' USING ERRCODE = '22023'; END IF;
  v_plan := CASE WHEN p_plan IS NULL THEN NULL WHEN p_plan = 'Plus' THEN 'plus' WHEN p_plan = 'Gold' THEN 'gold' WHEN p_plan = 'Platinum' THEN 'platinum'
    WHEN p_plan = 'Student' THEN 'student' ELSE 'invalid' END;
  IF v_plan = 'invalid' THEN RAISE EXCEPTION 'Pick Plus, Gold, Platinum or Student.' USING ERRCODE = '22023'; END IF;
  INSERT INTO users (email, display_name, persona, city, registered_via, registered_by)
  VALUES (v_email, btrim(p_name), v_persona, nullif(btrim(coalesce(p_city, '')), ''), 'admin', v_admin) RETURNING id INTO v_user;
  v_org := app.auth_create_org(v_user, btrim(p_name));
  UPDATE orgs SET house_type = p_house_type WHERE id = v_org AND p_house_type IS NOT NULL;
  INSERT INTO projects (org_id, title, created_by) VALUES (v_org, 'My first production', v_user);
  IF v_plan IS NOT NULL AND v_plan <> 'plus' THEN PERFORM app.admin_set_plan(v_org, v_plan, NULL); END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_house_type IS NULL THEN 'user.create' ELSE 'house.create' END,
    CASE WHEN p_house_type IS NULL THEN 'user' ELSE 'house' END, CASE WHEN p_house_type IS NULL THEN v_user ELSE v_org END::text, NULL, NULL,
    jsonb_build_object('email', v_email, 'role', p_role, 'plan', p_plan, 'houseType', p_house_type));
  RETURN jsonb_build_object('userId', v_user, 'orgId', v_org, 'email', v_email);
END;
$$;--> statement-breakpoint

-- ── 4. Instagram brands, before they register ──
CREATE TABLE "cms_instagram_brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 101),
	"handle" text NOT NULL,
	"name" text NOT NULL,
	"followers" integer DEFAULT 0 NOT NULL,
	"category" text NOT NULL,
	"city" text,
	"products_seen" integer DEFAULT 0 NOT NULL,
	"stage" text DEFAULT 'not_contacted' NOT NULL,
	"brand_id" uuid,
	"last_contact_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Instagram's own handle rule, as the Shop's sellers have it (0178). Never a uuid: it has no hyphen.
	CONSTRAINT "cms_instagram_brands_handle_shape" CHECK ("handle" ~ '^[A-Za-z0-9._]{1,30}$'),
	CONSTRAINT "cms_instagram_brands_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "cms_instagram_brands_followers_range" CHECK ("followers" >= 0 AND "followers" <= 1000000000),
	CONSTRAINT "cms_instagram_brands_products_range" CHECK ("products_seen" >= 0 AND "products_seen" <= 100000),
	-- His seven shop categories.
	CONSTRAINT "cms_instagram_brands_category_valid" CHECK ("category" IN ('Menswear','Womenswear','Kidswear','Accessories','Footwear','Ethnic','Streetwear')),
	CONSTRAINT "cms_instagram_brands_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80)),
	CONSTRAINT "cms_instagram_brands_stage_valid" CHECK ("stage" IN ('not_contacted','invited','interested','onboarded','declined')),
	-- Onboarded exactly when there is a Shop brand to show for it. `stage` is NOT NULL, so both sides are TRUE or FALSE.
	CONSTRAINT "cms_instagram_brands_onboarded_has_brand" CHECK (("stage" = 'onboarded') = ("brand_id" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "cms_instagram_brands" ADD CONSTRAINT "cms_instagram_brands_brand_fk" FOREIGN KEY ("brand_id") REFERENCES "cms_brands"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "cms_instagram_brands" ADD CONSTRAINT "cms_instagram_brands_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_instagram_brands_handle_once" ON "cms_instagram_brands" (lower("handle"));--> statement-breakpoint
ALTER TABLE "cms_instagram_brands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_instagram_brands" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a handle (its CHECK has no hyphen) never equals an organisation's id.
CREATE POLICY "cms_instagram_brands_functions_only" ON "cms_instagram_brands" FOR SELECT USING ("handle" = app.current_org()::text);--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_insta_stage_name(p_stage text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_stage WHEN 'not_contacted' THEN 'Not contacted' WHEN 'invited' THEN 'Invited' WHEN 'interested' THEN 'Interested'
    WHEN 'onboarded' THEN 'Onboarded' WHEN 'declined' THEN 'Declined' ELSE p_stage END
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_insta_brands() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'ref', 'IG-' || i.num, 'handle', i.handle, 'name', i.name,
      'followers', i.followers, 'cat', i.category, 'city', coalesce(i.city, ''), 'products', i.products_seen,
      'status', app.cms_insta_stage_name(i.stage), 'last', i.last_contact_at, 'brandId', i.brand_id, 'added', i.created_at)
    ORDER BY i.created_at DESC, i.id) FROM cms_instagram_brands i), '[]'::jsonb);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_insta_add(p_handle text, p_followers integer, p_products integer, p_category text, p_city text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_handle text := regexp_replace(btrim(coalesce(p_handle, '')), '^@', ''); v_id uuid;
BEGIN
  IF v_handle = '' THEN RAISE EXCEPTION 'Add the Instagram handle' USING ERRCODE = '22023'; END IF;
  IF v_handle !~ '^[A-Za-z0-9._]{1,30}$' THEN RAISE EXCEPTION 'An Instagram handle is letters, numbers, dots and underscores, 30 at most.' USING ERRCODE = '22023'; END IF;
  IF p_category IS NULL OR p_category NOT IN ('Menswear','Womenswear','Kidswear','Accessories','Footwear','Ethnic','Streetwear') THEN
    RAISE EXCEPTION 'Pick one of the categories.' USING ERRCODE = '22023';
  END IF;
  IF p_followers IS NOT NULL AND (p_followers < 0 OR p_followers > 1000000000) THEN
    RAISE EXCEPTION 'Followers is a number from 0 to a billion.' USING ERRCODE = '22023';
  END IF;
  IF p_products IS NOT NULL AND (p_products < 0 OR p_products > 100000) THEN
    RAISE EXCEPTION 'Products seen is a number from 0 to 100,000.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM cms_instagram_brands WHERE lower(handle) = lower(v_handle)) THEN
    RAISE EXCEPTION '@% is already on the list.', v_handle USING ERRCODE = '22023';
  END IF;
  INSERT INTO cms_instagram_brands (handle, name, followers, products_seen, category, city, created_by)
  VALUES (v_handle, initcap(regexp_replace(v_handle, '[._]+', ' ', 'g')), coalesce(p_followers, 0), coalesce(p_products, 0), p_category,
          nullif(btrim(coalesce(p_city, '')), ''), v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'insta.add', 'brand', v_id::text, NULL, NULL, jsonb_build_object('handle', v_handle, 'category', p_category));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- His Send invite (from Not contacted or Declined), Mark interested (from Invited), Declined (until Onboarded).
-- The invite itself is a direct message somebody sends on Instagram; this records that it was sent.
CREATE OR REPLACE FUNCTION app.cms_insta_stage(p_id uuid, p_stage text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text;
BEGIN
  SELECT stage INTO v_was FROM cms_instagram_brands WHERE id = p_id FOR UPDATE;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such Instagram brand.' USING ERRCODE = 'P0002'; END IF;
  IF p_stage IS NULL OR NOT ((p_stage = 'invited' AND v_was IN ('not_contacted', 'declined'))
       OR (p_stage = 'interested' AND v_was = 'invited')
       OR (p_stage = 'declined' AND v_was IN ('not_contacted', 'invited', 'interested'))) THEN
    RAISE EXCEPTION 'A brand that is % cannot be marked %.', lower(app.cms_insta_stage_name(v_was)), lower(app.cms_insta_stage_name(coalesce(p_stage, '')))
      USING ERRCODE = '22023';
  END IF;
  UPDATE cms_instagram_brands SET stage = p_stage, last_contact_at = CASE WHEN p_stage = 'declined' THEN last_contact_at ELSE now() END WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'insta.' || p_stage, 'brand', p_id::text, NULL, jsonb_build_object('stage', v_was), jsonb_build_object('stage', p_stage));
  RETURN app.cms_insta_stage_name(p_stage);
END;
$$;--> statement-breakpoint

-- Onboard as brand: the Shop's brand, an Instagram seller with this handle, waiting for verification. It needs Commerce
-- as well as Users, because it makes a brand (cms_brand_save checks).
CREATE OR REPLACE FUNCTION app.cms_insta_onboard(p_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); r cms_instagram_brands%ROWTYPE; v_brand uuid;
BEGIN
  SELECT * INTO r FROM cms_instagram_brands WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such Instagram brand.' USING ERRCODE = 'P0002'; END IF;
  IF r.stage NOT IN ('invited', 'interested') THEN RAISE EXCEPTION 'Only a brand that was invited or is interested can be onboarded.' USING ERRCODE = '22023'; END IF;
  v_brand := app.cms_brand_save(NULL, r.name, r.city, 'Brand');
  UPDATE cms_brands SET channel = 'instagram', instagram = r.handle WHERE id = v_brand;
  UPDATE cms_instagram_brands SET stage = 'onboarded', brand_id = v_brand, last_contact_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'insta.onboarded', 'brand', p_id::text, NULL, jsonb_build_object('stage', r.stage), jsonb_build_object('stage', 'onboarded', 'brandId', v_brand));
  RETURN v_brand;
END;
$$;--> statement-breakpoint

-- ── 5. who registered whom ──
-- The authority an account was registered under: the production house it was invited from (PH), else the costume
-- designer who invited it (CD), else whoever did (other). NULL kind when nothing names one.
CREATE OR REPLACE FUNCTION app.cms_registrars() RETURNS TABLE (user_id uuid, via text, kind text, reg_id uuid, reg_name text, reg_role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, u.registered_via,
    CASE WHEN u.registered_via IS DISTINCT FROM 'invitation' AND u.registered_via IS DISTINCT FROM 'admin' THEN NULL
         WHEN u.registered_via = 'admin' THEN 'admin'
         WHEN h.org_id IS NOT NULL THEN 'PH'
         WHEN r.persona = 'designer' THEN 'CD'
         WHEN r.id IS NOT NULL OR o.id IS NOT NULL THEN 'other' END,
    CASE WHEN u.registered_via = 'admin' THEN r.id WHEN h.org_id IS NOT NULL THEN o.id ELSE coalesce(r.id, o.id) END,
    CASE WHEN u.registered_via = 'admin' THEN 'CostumeAI admin team'
         WHEN h.org_id IS NOT NULL THEN o.name
         WHEN r.id IS NOT NULL THEN coalesce(nullif(btrim(r.display_name), ''), r.email) ELSE o.name END,
    CASE WHEN u.registered_via = 'admin' THEN 'Admin' WHEN h.org_id IS NOT NULL THEN 'Production house'
         WHEN r.id IS NOT NULL THEN app.cms_role_of(r.persona) ELSE NULL END
  FROM users u
  LEFT JOIN users r ON r.id = u.registered_by
  LEFT JOIN orgs o ON o.id = u.registered_by_org
  LEFT JOIN LATERAL (SELECT x.org_id FROM app.cms_house_orgs() x WHERE x.org_id = u.registered_by_org LIMIT 1) h ON true
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_registrations() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN (
    WITH home AS (SELECT DISTINCT ON (m.user_id) m.user_id, m.org_id FROM memberships m ORDER BY m.user_id, (m.role = 'owner') DESC, m.created_at, m.org_id),
    reg AS (SELECT * FROM app.cms_registrars())
    SELECT jsonb_build_object(
      'people', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', u.phone,
          'city', coalesce(u.city, ''), 'role', app.cms_role_of(u.persona), 'plan', app.cms_plan_name(s.plan), 'kyc', app.cms_kyc_name(u.kyc_status),
          'status', app.cms_user_status(u.disabled_at, u.approval), 'joined', u.created_at, 'admin', u.is_platform_admin,
          'via', r.via, 'regKind', r.kind, 'regId', r.reg_id, 'regName', r.reg_name, 'regRole', r.reg_role,
          'specialisation', app.cms_answer(u.id, 'specialisation'))
        ORDER BY u.created_at DESC, u.id)
        FROM users u LEFT JOIN home h ON h.user_id = u.id LEFT JOIN subscriptions s ON s.org_id = h.org_id LEFT JOIN reg r ON r.user_id = u.id), '[]'::jsonb),
      'houses', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', o.id, 'name', o.name, 'type', coalesce(o.house_type, 'Production house'), 'city', coalesce(w.city, app.cms_answer(w.id, 'city'), ''),
          'ownerId', w.id, 'contact', coalesce(nullif(btrim(w.display_name), ''), w.email), 'email', w.email, 'phone', w.phone,
          'verified', CASE WHEN o.verified_at IS NULL THEN 'Pending' ELSE 'Verified' END, 'status', app.cms_user_status(w.disabled_at, w.approval),
          'plan', app.cms_plan_name(s.plan), 'projects', (SELECT count(*) FROM projects p WHERE p.org_id = o.id AND p.archived_at IS NULL),
          'joined', o.created_at, 'via', r.via, 'regKind', r.kind, 'regId', r.reg_id, 'regName', r.reg_name, 'regRole', r.reg_role)
        ORDER BY o.name, o.id)
        FROM (SELECT DISTINCT ON (org_id) org_id, owner_id FROM app.cms_house_orgs() ORDER BY org_id, owner_id) ho
        JOIN orgs o ON o.id = ho.org_id JOIN users w ON w.id = ho.owner_id
        LEFT JOIN subscriptions s ON s.org_id = o.id LEFT JOIN reg r ON r.user_id = w.id), '[]'::jsonb),
      'freelancers', jsonb_build_object(
          'total', (SELECT count(*) FROM freelancer_portfolios WHERE NOT is_sample),
          'verified', (SELECT count(*) FROM freelancer_portfolios WHERE NOT is_sample AND admin_verified_at IS NOT NULL),
          'cats', coalesce((SELECT jsonb_agg(jsonb_build_object('c', c.role, 'n', c.n) ORDER BY c.n DESC, c.role)
                   FROM (SELECT role, count(*) AS n FROM freelancer_portfolios WHERE NOT is_sample GROUP BY role) c), '[]'::jsonb)),
      'brands', jsonb_build_object('total', (SELECT count(*) FROM cms_brands), 'verified', (SELECT count(*) FROM cms_brands WHERE status = 'verified'),
          'pending', (SELECT count(*) FROM cms_brands WHERE status = 'pending')),
      'insta', jsonb_build_object('total', (SELECT count(*) FROM cms_instagram_brands),
          'onboarded', (SELECT count(*) FROM cms_instagram_brands WHERE stage = 'onboarded'),
          'invited', (SELECT count(*) FROM cms_instagram_brands WHERE stage = 'invited')),
      'workshops', (SELECT count(*) FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.role = 'owner' AND u.persona = 'tailor'),
      'housesVerified', (SELECT count(DISTINCT o.id) FROM app.cms_house_orgs() ho JOIN orgs o ON o.id = ho.org_id WHERE o.verified_at IS NOT NULL),
      'pending', coalesce((SELECT jsonb_object_agg(app.cms_role_of(x.persona), x.n) FROM (
          SELECT persona, count(*) AS n FROM users WHERE approval = 'pending' AND disabled_at IS NULL GROUP BY persona) x), '{}'::jsonb)));
END;
$$;--> statement-breakpoint

-- The sidebar's figures: his Registrations items, and each authority's drop-down by the role of who it registered.
CREATE OR REPLACE FUNCTION app.cms_counts_registrations() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH reg AS (SELECT r.kind, u.persona FROM app.cms_registrars() r JOIN users u ON u.id = r.user_id WHERE r.kind IN ('PH', 'CD'))
  SELECT jsonb_build_object(
    'regs', (SELECT count(*) FROM users) + (SELECT count(*) FROM cms_brands) + (SELECT count(*) FROM cms_instagram_brands),
    'rcd', (SELECT count(*) FROM users WHERE persona = 'designer'),
    'rph', (SELECT count(DISTINCT org_id) FROM app.cms_house_orgs()),
    'regfree', (SELECT count(*) FROM freelancer_portfolios WHERE NOT is_sample),
    'rcast', (SELECT count(*) FROM users WHERE persona = 'cast'),
    'rcrew', (SELECT count(*) FROM users WHERE persona = 'crew'),
    'rdir', (SELECT count(*) FROM users WHERE persona = 'director'),
    'rstu', (SELECT count(*) FROM users WHERE persona = 'student'),
    'regbrand', (SELECT count(*) FROM cms_brands),
    'reginsta', (SELECT count(*) FROM cms_instagram_brands))
  || coalesce((SELECT jsonb_object_agg(k, n) FROM (
       SELECT CASE kind WHEN 'PH' THEN 'rph' ELSE 'rcd' END || '.' || app.cms_role_of(persona) AS k, count(*) AS n FROM reg GROUP BY 1
       UNION ALL SELECT CASE kind WHEN 'PH' THEN 'rph' ELSE 'rcd' END || '.All', count(*) FROM reg GROUP BY 1) x), '{}'::jsonb)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search_registrations(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('kind', 'Instagram brands', 'page', 'reginsta', 'table', 'ri', 'id', i.id, 'title', i.name, 'sub', '@' || i.handle) h
    FROM cms_instagram_brands i WHERE i.handle ILIKE app.cms_like(p_query) OR i.name ILIKE app.cms_like(p_query)
    ORDER BY i.created_at DESC LIMIT 3) x
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_registrars(), app.cms_counts_registrations(), app.cms_search_registrations(text) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.auth_record_registration(uuid, text)', 'app.cms_registrations()', 'app.cms_insta_brands()',
    'app.cms_insta_add(text, integer, integer, text, text)', 'app.cms_insta_stage(uuid, text)', 'app.cms_insta_onboard(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
