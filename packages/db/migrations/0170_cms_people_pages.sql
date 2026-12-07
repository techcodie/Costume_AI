-- ════════════════════════════════════════════════════════════════════════════
-- 0170 · SIR'S CMS, THE PEOPLE PAGES: what his Users drawer does that the
-- database did not yet (Add user, a set-password link, Export data), and his
-- Production houses, Freelancers and gigs, and Tailor network.
--
--   A PRODUCTION HOUSE is an organisation whose owner signed up as one (0164's
--   cms_house_orgs). His house has a type, a founding year and a verified
--   mark; organisations had none, so three columns are added — empty until an
--   admin sets them, and an empty one prints as a dash, never a guess.
--   A WORKSHOP is an organisation whose owner signed up as a tailor; its
--   name, area, specialities and monthly capacity are the ones they gave at
--   sign-up, its rating and jobs come from the studios that work with it
--   (their reviews and tailor requests, through the workshop desk).
--   A FREELANCER is a Community portfolio; "verified" in his table is an
--   admin's verification, kept apart from the email check the Community
--   already shows.
-- ════════════════════════════════════════════════════════════════════════════

-- ── houses ──
ALTER TABLE "orgs" ADD COLUMN "house_type" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "founded_year" integer;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_house_type_valid" CHECK ("house_type" IS NULL
  OR "house_type" IN ('Production house', 'Studio', 'Ad agency', 'OTT originals'));--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_founded_year_range" CHECK ("founded_year" IS NULL OR ("founded_year" BETWEEN 1900 AND 2100));--> statement-breakpoint

-- ── freelancers ──
ALTER TABLE "freelancer_portfolios" ADD COLUMN "admin_verified_at" timestamp with time zone;--> statement-breakpoint

-- ── a generic record of an act the API carried out (a link mailed, data exported) ──
CREATE OR REPLACE FUNCTION app.cms_record(p_module text, p_action text, p_kind text, p_target text, p_after jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms(p_module);
BEGIN
  PERFORM app.cms_audit(v_admin, p_action, p_kind, p_target, NULL, NULL, p_after);
END;
$$;--> statement-breakpoint

-- ── Users: Add user, a set-password link, Export data ──
-- A new account, its studio and its first production; the API mails the set-password link.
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
  INSERT INTO users (email, display_name, persona, city) VALUES (v_email, btrim(p_name), v_persona, nullif(btrim(coalesce(p_city, '')), '')) RETURNING id INTO v_user;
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
-- A set-password link for an account an admin made, or a reset an admin asked for: seven days, used once.
CREATE OR REPLACE FUNCTION app.cms_setup_token(p_user uuid, p_hash text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_email text;
BEGIN
  SELECT email INTO v_email FROM users WHERE id = p_user AND disabled_at IS NULL;
  IF v_email IS NULL THEN RAISE EXCEPTION 'There is no such person, or they are suspended.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES (p_user, 'reset', p_hash, now() + interval '7 days');
  PERFORM app.cms_audit(v_admin, 'user.password.link', 'user', p_user::text, NULL, NULL, NULL);
  RETURN v_email;
END;
$$;--> statement-breakpoint
-- His Export data: what the platform holds about a person, as one document. Titles and counts — never the content of their work.
CREATE OR REPLACE FUNCTION app.cms_user_export(p_user uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v jsonb;
BEGIN
  SELECT jsonb_build_object(
    'exportedAt', now(), 'account', jsonb_build_object('id', u.id, 'email', u.email, 'name', u.display_name, 'role', app.cms_role_of(u.persona),
      'phone', u.phone, 'country', u.country, 'state', u.state, 'city', u.city, 'joined', u.created_at, 'emailVerifiedAt', u.email_verified_at,
      'approval', u.approval, 'kyc', u.kyc_status, 'disabledAt', u.disabled_at),
    'organisations', coalesce((SELECT jsonb_agg(jsonb_build_object('name', o.name, 'role', m.role, 'plan', app.cms_plan_name(s.plan), 'since', m.created_at) ORDER BY m.created_at)
      FROM memberships m JOIN orgs o ON o.id = m.org_id LEFT JOIN subscriptions s ON s.org_id = o.id WHERE m.user_id = u.id), '[]'::jsonb),
    'projectsCreated', coalesce((SELECT jsonb_agg(jsonb_build_object('title', p.title, 'created', p.created_at) ORDER BY p.created_at)
      FROM projects p WHERE p.created_by = u.id), '[]'::jsonb),
    'notes', (SELECT count(*) FROM notepad_notes n WHERE n.user_id = u.id),
    'signIns', (SELECT count(*) FROM login_events l WHERE l.user_id = u.id AND l.ok),
    'kycDocuments', coalesce((SELECT jsonb_agg(d.kind ORDER BY d.kind) FROM user_kyc_documents d WHERE d.user_id = u.id), '[]'::jsonb))
  INTO v FROM users u WHERE u.id = p_user;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'user.export', 'user', p_user::text, NULL, NULL, NULL);
  RETURN v;
END;
$$;--> statement-breakpoint

-- ── Production houses ──
CREATE OR REPLACE FUNCTION app.cms_org_status(p_org uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN s.read_only_imposed_at IS NOT NULL THEN 'Suspended' WHEN s.status = 'trialing' THEN 'Trial'
    WHEN s.status IN ('cancelled', 'read_only') THEN 'Suspended' WHEN s.status = 'past_due' THEN 'Payment failed' ELSE 'Active' END
  FROM public.subscriptions s WHERE s.org_id = p_org
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_houses() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'contact', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', u.phone,
      'type', coalesce(o.house_type, 'Production house'), 'city', coalesce(u.city, ''), 'since', o.founded_year,
      'verified', CASE WHEN o.verified_at IS NULL THEN 'Pending' ELSE 'Verified' END,
      'projects', (SELECT count(*) FROM projects p WHERE p.org_id = o.id AND p.archived_at IS NULL),
      'chars', (SELECT count(*) FROM characters c WHERE c.org_id = o.id),
      'openGigs', (SELECT count(*) FROM leads l WHERE l.org_id = o.id AND l.status = 'open'),
      'team', (SELECT count(*) FROM memberships m WHERE m.org_id = o.id),
      'plan', app.cms_plan_name(s.plan), 'status', app.cms_org_status(o.id),
      'bytes', coalesce((SELECT ou.storage_bytes FROM org_usage ou WHERE ou.org_id = o.id), 0),
      'joined', o.created_at) ORDER BY o.created_at DESC, o.id)
    FROM app.cms_house_orgs() h JOIN orgs o ON o.id = h.org_id JOIN users u ON u.id = h.owner_id
    LEFT JOIN subscriptions s ON s.org_id = o.id), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_house(p_org uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_cms('Users');
  SELECT jsonb_build_object(
    'projects', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'type', coalesce(ct.label, p.format, 'Production'),
        'chars', (SELECT count(*) FROM characters c WHERE c.project_id = p.id), 'stage', p.status) ORDER BY p.created_at DESC)
      FROM projects p LEFT JOIN content_types ct ON ct.key = p.content_type WHERE p.org_id = p_org AND p.archived_at IS NULL), '[]'::jsonb),
    'gigs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'pay', coalesce(l.budget_text, ''), 'status', l.status,
        'apps', (SELECT count(*) FROM lead_applications a JOIN public_leads pl ON pl.id = a.public_lead_id WHERE pl.lead_id = l.id)) ORDER BY l.created_at DESC)
      FROM leads l WHERE l.org_id = p_org), '[]'::jsonb))
  INTO v;
  RETURN v;
END;
$$;--> statement-breakpoint
-- His Verify house / Remove verification, and the type and founding year his table shows.
CREATE OR REPLACE FUNCTION app.cms_house_set(p_org uuid, p_verified boolean, p_type text, p_founded integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('verified', verified_at IS NOT NULL, 'type', house_type, 'founded', founded_year) INTO v_before FROM orgs WHERE id = p_org;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such house.' USING ERRCODE = 'P0002'; END IF;
  UPDATE orgs SET verified_at = CASE WHEN p_verified IS NULL THEN verified_at WHEN p_verified THEN coalesce(verified_at, now()) ELSE NULL END,
    house_type = coalesce(p_type, house_type), founded_year = coalesce(p_founded, founded_year) WHERE id = p_org;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_verified IS TRUE THEN 'house.verify' WHEN p_verified IS FALSE THEN 'house.unverify' ELSE 'house.edit' END,
    'house', p_org::text, NULL, v_before,
    (SELECT jsonb_build_object('verified', verified_at IS NOT NULL, 'type', house_type, 'founded', founded_year) FROM orgs WHERE id = p_org));
END;
$$;--> statement-breakpoint

-- ── Freelancers and gigs ──
CREATE OR REPLACE FUNCTION app.cms_freelancers() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'profiles', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name, 'role', f.role, 'category', f.category, 'city', coalesce(f.city, ''), 'rate', coalesce(f.rate_text, ''),
        'ratePer', f.rate_per, 'exp', f.years, 'avail', CASE WHEN f.available THEN 'Now' WHEN f.next_free IS NOT NULL THEN 'From ' || f.next_free ELSE 'Booked' END,
        'rating', (SELECT round(avg(r.stars)::numeric, 1) FROM portfolio_reviews r WHERE r.public_portfolio_id = pp.id),
        'reviews', (SELECT count(*) FROM portfolio_reviews r WHERE r.public_portfolio_id = pp.id),
        'done', (SELECT count(*) FROM lead_applications a WHERE a.applicant_user_id = f.user_id AND a.status = 'hired'),
        'verified', CASE WHEN f.admin_verified_at IS NULL THEN 'Pending' ELSE 'Verified' END, 'emailVerified', coalesce(pp.email_verified, false),
        'status', CASE WHEN pp.id IS NULL THEN 'Not published' WHEN pp.hidden_at IS NOT NULL THEN 'Hidden' ELSE 'Live' END,
        'publicId', pp.id, 'sample', f.is_sample, 'joined', f.created_at, 'userId', f.user_id) ORDER BY f.created_at DESC, f.id)
      FROM freelancer_portfolios f LEFT JOIN public_portfolios pp ON pp.portfolio_id = f.id), '[]'::jsonb),
    'gigs', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', pl.id, 'leadId', pl.lead_id, 'title', pl.title, 'org', pl.poster_name, 'role', pl.category, 'city', coalesce(pl.place, ''),
        'pay', coalesce(pl.budget_text, ''), 'apps', (SELECT count(*) FROM lead_applications a WHERE a.public_lead_id = pl.id),
        'posted', pl.published_at,
        'status', CASE WHEN pl.hidden_at IS NOT NULL THEN 'Flagged' WHEN pl.status = 'open' THEN 'Open' WHEN pl.status = 'filled' THEN 'Filled' ELSE 'Closed' END)
        ORDER BY pl.published_at DESC, pl.id)
      FROM public_leads pl), '[]'::jsonb),
    'apps', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', a.id, 'who', a.applicant_name, 'role', coalesce(app.cms_role_of(u.persona), ''), 'gig', a.lead_title, 'org', pl.poster_name,
        'via', 'Studio', 'at', a.created_at,
        'status', CASE a.status WHEN 'new' THEN 'New' WHEN 'shortlisted' THEN 'Shortlisted' WHEN 'hired' THEN 'Hired' ELSE 'Rejected' END)
        ORDER BY a.created_at DESC, a.id)
      FROM lead_applications a JOIN public_leads pl ON pl.id = a.public_lead_id LEFT JOIN users u ON u.id = a.applicant_user_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- His Verify (freelancer), Show/Hide profile, Close/Reopen/Flag a requirement, Shortlist/Hire an applicant.
CREATE OR REPLACE FUNCTION app.cms_freelancer_set(p_portfolio uuid, p_verified boolean, p_hidden boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_before jsonb; v_public uuid;
BEGIN
  SELECT jsonb_build_object('verified', f.admin_verified_at IS NOT NULL, 'hidden', pp.hidden_at IS NOT NULL), pp.id INTO v_before, v_public
  FROM freelancer_portfolios f LEFT JOIN public_portfolios pp ON pp.portfolio_id = f.id WHERE f.id = p_portfolio;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such profile.' USING ERRCODE = 'P0002'; END IF;
  IF p_verified IS NOT NULL THEN
    UPDATE freelancer_portfolios SET admin_verified_at = CASE WHEN p_verified THEN coalesce(admin_verified_at, now()) END WHERE id = p_portfolio;
  END IF;
  IF p_hidden IS NOT NULL THEN
    IF v_public IS NULL THEN RAISE EXCEPTION 'This profile is not published, so there is nothing to show or hide.' USING ERRCODE = '22023'; END IF;
    UPDATE public_portfolios SET hidden_at = CASE WHEN p_hidden THEN coalesce(hidden_at, now()) END WHERE id = v_public;
  END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_hidden IS NOT NULL THEN 'portfolio.visibility' ELSE 'portfolio.verify' END, 'portfolio', p_portfolio::text, NULL, v_before,
    (SELECT jsonb_build_object('verified', f.admin_verified_at IS NOT NULL, 'hidden', pp.hidden_at IS NOT NULL)
     FROM freelancer_portfolios f LEFT JOIN public_portfolios pp ON pp.portfolio_id = f.id WHERE f.id = p_portfolio));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_gig_set(p_public_lead uuid, p_state text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_lead uuid; v_before jsonb;
BEGIN
  SELECT lead_id, jsonb_build_object('status', status, 'hidden', hidden_at IS NOT NULL) INTO v_lead, v_before FROM public_leads WHERE id = p_public_lead;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such requirement.' USING ERRCODE = 'P0002'; END IF;
  IF p_state = 'Flagged' THEN UPDATE public_leads SET hidden_at = coalesce(hidden_at, now()) WHERE id = p_public_lead;
  ELSIF p_state = 'Closed' THEN
    UPDATE public_leads SET status = 'withdrawn', updated_at = now() WHERE id = p_public_lead;
    UPDATE leads SET status = 'withdrawn', updated_at = now() WHERE id = v_lead;
  ELSIF p_state = 'Open' THEN
    UPDATE public_leads SET status = 'open', hidden_at = NULL, updated_at = now() WHERE id = p_public_lead;
    UPDATE leads SET status = 'open', updated_at = now() WHERE id = v_lead;
  ELSE RAISE EXCEPTION 'Flag, close or reopen.' USING ERRCODE = '22023';
  END IF;
  PERFORM app.cms_audit(v_admin, 'gig.' || lower(p_state), 'gig', p_public_lead::text, NULL, v_before,
    (SELECT jsonb_build_object('status', status, 'hidden', hidden_at IS NOT NULL) FROM public_leads WHERE id = p_public_lead));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_application_set(p_application uuid, p_state text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text; v_to text;
BEGIN
  v_to := CASE p_state WHEN 'Shortlisted' THEN 'shortlisted' WHEN 'Hired' THEN 'hired' END;
  IF v_to IS NULL THEN RAISE EXCEPTION 'Shortlist or hire.' USING ERRCODE = '22023'; END IF;
  SELECT status INTO v_was FROM lead_applications WHERE id = p_application;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such application.' USING ERRCODE = 'P0002'; END IF;
  UPDATE lead_applications SET status = v_to, updated_at = now() WHERE id = p_application;
  PERFORM app.cms_audit(v_admin, 'application.' || v_to, 'application', p_application::text, NULL, jsonb_build_object('status', v_was), jsonb_build_object('status', v_to));
END;
$$;--> statement-breakpoint

-- ── Tailor network ──
CREATE OR REPLACE FUNCTION app.cms_answer(p_user uuid, p_key text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE jsonb_typeof(answer) WHEN 'string' THEN nullif(btrim(answer #>> '{}'), '')
    WHEN 'array' THEN nullif((SELECT string_agg(x, ', ') FROM jsonb_array_elements_text(answer) x), '') END
  FROM public.user_profile_answers WHERE user_id = p_user AND question_key = p_key LIMIT 1
$$;--> statement-breakpoint
-- The vendor rows (in studios' own lists) a tailor's workshop desk is linked to.
CREATE OR REPLACE FUNCTION app.cms_workshop_vendors(p_user uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT l.vendor_id FROM public.workshop_desk_claims c JOIN public.vendor_access_links l ON l.id = c.link_id WHERE c.user_id = p_user
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_tailors() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'workshops', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', coalesce(app.cms_answer(u.id, 'workshop'), o.name), 'owner', coalesce(nullif(btrim(u.display_name), ''), u.email),
        'city', coalesce(u.city, app.cms_answer(u.id, 'area'), ''), 'skill', coalesce(app.cms_answer(u.id, 'specialities'), ''),
        'capacity', app.cms_answer(u.id, 'capacity'),
        'rating', (SELECT round(avg(r.rating)::numeric, 1) FROM reviews r WHERE r.vendor_id IN (SELECT app.cms_workshop_vendors(u.id))),
        'jobs', (SELECT count(*) FROM tailor_requests t WHERE t.vendor_id IN (SELECT app.cms_workshop_vendors(u.id))),
        'status', CASE WHEN app.cms_org_status(o.id) = 'Suspended' THEN 'Suspended' WHEN o.verified_at IS NULL THEN 'Pending' ELSE 'Verified' END,
        'joined', o.created_at) ORDER BY o.created_at DESC, o.id)
      FROM memberships m JOIN users u ON u.id = m.user_id JOIN orgs o ON o.id = m.org_id
      WHERE m.role = 'owner' AND u.persona = 'tailor'), '[]'::jsonb),
    'requests', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'client', o.name, 'workshop', v.name, 'garment', coalesce(nullif(btrim(t.subject), ''), initcap(replace(t.kind, '_', ' '))),
        'qty', t.quantity, 'amount', t.budget_minor, 'currency', t.currency, 'at', t.created_at,
        'status', CASE t.status WHEN 'new' THEN 'Requested' WHEN 'quoted' THEN 'Quoted' WHEN 'in_progress' THEN 'In progress' WHEN 'done' THEN 'Done' ELSE t.status END)
        ORDER BY t.created_at DESC, t.id)
      FROM tailor_requests t JOIN orgs o ON o.id = t.org_id JOIN vendors v ON v.id = t.vendor_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- His Verify / Suspend for a workshop: verified is the organisation's mark; suspending is 0133's read-only, with its reason.
CREATE OR REPLACE FUNCTION app.cms_workshop_verify(p_org uuid, p_verified boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was boolean;
BEGIN
  SELECT verified_at IS NOT NULL INTO v_was FROM orgs WHERE id = p_org;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such workshop.' USING ERRCODE = 'P0002'; END IF;
  UPDATE orgs SET verified_at = CASE WHEN p_verified THEN coalesce(verified_at, now()) END WHERE id = p_org;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_verified THEN 'workshop.verify' ELSE 'workshop.unverify' END, 'workshop', p_org::text, NULL,
    jsonb_build_object('verified', v_was), jsonb_build_object('verified', p_verified));
END;
$$;--> statement-breakpoint
-- His Next step on a tailor request: requested, quoted, in progress, done — the studio's own request, moved by an admin, audited.
CREATE OR REPLACE FUNCTION app.cms_tailor_request_next(p_request uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text; v_to text;
BEGIN
  SELECT status INTO v_was FROM tailor_requests WHERE id = p_request;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such request.' USING ERRCODE = 'P0002'; END IF;
  v_to := CASE v_was WHEN 'new' THEN 'quoted' WHEN 'quoted' THEN 'in_progress' WHEN 'in_progress' THEN 'done' END;
  IF v_to IS NULL THEN RAISE EXCEPTION 'This request is done.' USING ERRCODE = '22023'; END IF;
  UPDATE tailor_requests SET status = v_to, updated_at = now() WHERE id = p_request;
  PERFORM app.cms_audit(v_admin, 'tailor_request.advance', 'tailor_request', p_request::text, NULL, jsonb_build_object('status', v_was), jsonb_build_object('status', v_to));
  RETURN v_to;
END;
$$;--> statement-breakpoint

-- The people group's counts, now with his tailor network (workshops) as well.
CREATE OR REPLACE FUNCTION app.cms_counts_people() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM users),
    'approvals', (SELECT count(*) FROM moderation_reports WHERE status = 'open')
               + (SELECT count(*) FROM users WHERE approval = 'pending' AND disabled_at IS NULL)
               + (SELECT count(*) FROM users WHERE kyc_status = 'pending'),
    'houses', (SELECT count(DISTINCT org_id) FROM app.cms_house_orgs()),
    'freelancers', (SELECT count(*) FROM freelancer_portfolios),
    'tailors', (SELECT count(*) FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.role = 'owner' AND u.persona = 'tailor'),
    'projects', (SELECT count(*) FROM projects WHERE archived_at IS NULL))
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_answer(uuid, text), app.cms_workshop_vendors(uuid), app.cms_org_status(uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_record(text, text, text, text, jsonb)', 'app.cms_create_user(text, text, text, text, text, text)', 'app.cms_setup_token(uuid, text)',
    'app.cms_user_export(uuid)', 'app.cms_houses()', 'app.cms_house(uuid)', 'app.cms_house_set(uuid, boolean, text, integer)',
    'app.cms_freelancers()', 'app.cms_freelancer_set(uuid, boolean, boolean)', 'app.cms_gig_set(uuid, text)', 'app.cms_application_set(uuid, text)',
    'app.cms_tailors()', 'app.cms_workshop_verify(uuid, boolean)', 'app.cms_tailor_request_next(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
