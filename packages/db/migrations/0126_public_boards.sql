-- 0126 · Update 5, Prompt 9 — sharing across studios (D15), safely.
--
-- THE MECHANISM. Each shareable kind has its org's PRIVATE table and a
-- PUBLISHED COPY every signed-in user can read. A published table has ONE
-- policy, SELECT-only, `hidden_at IS NULL` — and no write policy, so the app
-- role cannot write it. Every write goes through a SECURITY DEFINER function
-- below, owned by the migration owner, which checks `app.current_org()`
-- against the private row's org before copying, changing or withdrawing.
-- Cross-org conversations (applications, hire requests, enquiries) are the
-- same: a SELECT policy for EITHER party's org, and a function for every write.
--
-- Contact details are never copied into a published table: people reach the
-- poster through an application, a hire request or an enquiry.
--
-- Every policy compares a column with app.current_org(), which RAISES with no
-- context — so a contextless read of a public table fails loudly, like every
-- other table, even when the table is empty.
--
-- The actor is `app.current_user`, set transaction-locally by the API AFTER it
-- has resolved the caller's membership (org-context.ts). app.actor() raises
-- when it is unset, so no function acts for nobody.

CREATE OR REPLACE FUNCTION app.actor() RETURNS uuid
  LANGUAGE plpgsql STABLE SET search_path = pg_catalog, public AS $$
DECLARE v text := current_setting('app.current_user', true);
BEGIN
  IF v IS NULL OR v = '' THEN
    RAISE EXCEPTION 'no acting user is set' USING ERRCODE = '42501';
  END IF;
  RETURN v::uuid;
END;
$$;--> statement-breakpoint

/* ── leads ── */
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"budget_text" text,
	"needed_by" date,
	"place" text,
	"brief" text,
	"needs" text[] DEFAULT '{}'::text[] NOT NULL,
	"deliverables" text[] DEFAULT '{}'::text[] NOT NULL,
	"contact_name" text,
	"contact_role" text,
	"contact_email" text,
	"contact_phone" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "leads_category_valid" CHECK ("category" IN ('Graphic designers','Surface designers','Stylists','Pattern makers','Video editors','Social media management','Illustrators','Tailors','Other')),
	CONSTRAINT "leads_budget_usable" CHECK ("budget_text" IS NULL OR (btrim("budget_text") <> '' AND length("budget_text") <= 80)),
	CONSTRAINT "leads_place_usable" CHECK ("place" IS NULL OR (btrim("place") <> '' AND length("place") <= 120)),
	CONSTRAINT "leads_brief_usable" CHECK ("brief" IS NULL OR (btrim("brief") <> '' AND length("brief") <= 4000)),
	CONSTRAINT "leads_lists_bounded" CHECK (cardinality("needs") <= 30 AND cardinality("deliverables") <= 30),
	CONSTRAINT "leads_contact_name_usable" CHECK ("contact_name" IS NULL OR (btrim("contact_name") <> '' AND length("contact_name") <= 120)),
	CONSTRAINT "leads_contact_role_usable" CHECK ("contact_role" IS NULL OR (btrim("contact_role") <> '' AND length("contact_role") <= 120)),
	CONSTRAINT "leads_contact_email_shape" CHECK ("contact_email" IS NULL OR ("contact_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("contact_email") <= 200)),
	CONSTRAINT "leads_contact_phone_usable" CHECK ("contact_phone" IS NULL OR (btrim("contact_phone") <> '' AND length("contact_phone") <= 60)),
	CONSTRAINT "leads_status_valid" CHECK ("status" IN ('open','filled','withdrawn'))
);--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "leads_client_id_unique" ON "leads" ("org_id","client_id") WHERE "client_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "leads_org_created" ON "leads" ("org_id","created_at");--> statement-breakpoint
CREATE TABLE "lead_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "lead_pictures_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "lead_pictures" ADD CONSTRAINT "lead_pictures_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "lead_pictures" ADD CONSTRAINT "lead_pictures_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "lead_pictures" ADD CONSTRAINT "lead_pictures_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "public_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"poster_name" text NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"budget_text" text,
	"needed_by" date,
	"place" text,
	"brief" text,
	"needs" text[] DEFAULT '{}'::text[] NOT NULL,
	"deliverables" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "public_leads_status_valid" CHECK ("status" IN ('open','filled','withdrawn'))
);--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "public_leads_lead_once" ON "public_leads" ("lead_id");--> statement-breakpoint
CREATE TABLE "lead_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_lead_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"applicant_org_id" uuid NOT NULL,
	"applicant_user_id" uuid NOT NULL,
	"applicant_name" text NOT NULL,
	"lead_title" text NOT NULL,
	"message" text NOT NULL,
	"portfolio_url" text,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_applications_message_usable" CHECK (btrim("message") <> '' AND length("message") <= 2000),
	CONSTRAINT "lead_applications_portfolio_https" CHECK ("portfolio_url" IS NULL OR ("portfolio_url" ~ '^https://[^[:space:]]+$' AND length("portfolio_url") <= 500)),
	CONSTRAINT "lead_applications_status_valid" CHECK ("status" IN ('new','shortlisted','declined','hired')),
	CONSTRAINT "lead_applications_not_own" CHECK ("applicant_org_id" <> "poster_org_id")
);--> statement-breakpoint
ALTER TABLE "lead_applications" ADD CONSTRAINT "lead_applications_public_lead_id_fk" FOREIGN KEY ("public_lead_id") REFERENCES "public_leads"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "lead_applications" ADD CONSTRAINT "lead_applications_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "lead_applications" ADD CONSTRAINT "lead_applications_applicant_org_id_fk" FOREIGN KEY ("applicant_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "lead_applications" ADD CONSTRAINT "lead_applications_applicant_user_id_fk" FOREIGN KEY ("applicant_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_applications_once" ON "lead_applications" ("public_lead_id","applicant_user_id");--> statement-breakpoint
CREATE INDEX "lead_applications_user_created" ON "lead_applications" ("applicant_user_id","created_at");--> statement-breakpoint

/* ── community profiles and hire requests ── */
CREATE TABLE "public_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"talent_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"poster_name" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"headline" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"rate_note" text,
	"city" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "public_profiles" ADD CONSTRAINT "public_profiles_talent_id_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_profiles" ADD CONSTRAINT "public_profiles_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "public_profiles_talent_once" ON "public_profiles" ("talent_id");--> statement-breakpoint
CREATE TABLE "hire_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_profile_id" uuid,
	"poster_org_id" uuid NOT NULL,
	"requester_org_id" uuid NOT NULL,
	"requester_user_id" uuid NOT NULL,
	"requester_name" text NOT NULL,
	"profile_name" text NOT NULL,
	"message" text NOT NULL,
	"mail_id" uuid,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hire_requests_message_usable" CHECK (btrim("message") <> '' AND length("message") <= 2000),
	CONSTRAINT "hire_requests_status_valid" CHECK ("status" IN ('new','accepted','declined')),
	CONSTRAINT "hire_requests_not_own" CHECK ("requester_org_id" <> "poster_org_id")
);--> statement-breakpoint
ALTER TABLE "hire_requests" ADD CONSTRAINT "hire_requests_public_profile_id_fk" FOREIGN KEY ("public_profile_id") REFERENCES "public_profiles"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "hire_requests" ADD CONSTRAINT "hire_requests_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "hire_requests" ADD CONSTRAINT "hire_requests_requester_org_id_fk" FOREIGN KEY ("requester_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "hire_requests" ADD CONSTRAINT "hire_requests_requester_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint

/* ── marketplace listings and enquiries ── */
CREATE TABLE "public_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"listing_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"poster_name" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"maker" text,
	"material" text,
	"price_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"sizes" text[] DEFAULT '{}'::text[] NOT NULL,
	"category" text NOT NULL,
	"badge" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "public_listings_listing_once" ON "public_listings" ("listing_id");--> statement-breakpoint
CREATE TABLE "listing_enquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_listing_id" uuid,
	"poster_org_id" uuid NOT NULL,
	"enquirer_org_id" uuid NOT NULL,
	"enquirer_user_id" uuid NOT NULL,
	"listing_title" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"contact_name" text NOT NULL,
	"contact_email" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_enquiries_kind_valid" CHECK ("kind" IN ('buy','custom')),
	CONSTRAINT "listing_enquiries_message_usable" CHECK (btrim("message") <> '' AND length("message") <= 2000),
	CONSTRAINT "listing_enquiries_contact_usable" CHECK (btrim("contact_name") <> '' AND length("contact_name") <= 120),
	CONSTRAINT "listing_enquiries_email_shape" CHECK ("contact_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("contact_email") <= 200),
	CONSTRAINT "listing_enquiries_status_valid" CHECK ("status" IN ('new','replied','closed')),
	CONSTRAINT "listing_enquiries_not_own" CHECK ("enquirer_org_id" <> "poster_org_id")
);--> statement-breakpoint
ALTER TABLE "listing_enquiries" ADD CONSTRAINT "listing_enquiries_public_listing_id_fk" FOREIGN KEY ("public_listing_id") REFERENCES "public_listings"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "listing_enquiries" ADD CONSTRAINT "listing_enquiries_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_enquiries" ADD CONSTRAINT "listing_enquiries_enquirer_org_id_fk" FOREIGN KEY ("enquirer_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_enquiries" ADD CONSTRAINT "listing_enquiries_enquirer_user_id_fk" FOREIGN KEY ("enquirer_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "listing_enquiries_org_created" ON "listing_enquiries" ("enquirer_org_id","created_at");--> statement-breakpoint

/* ── workshop catalogues (D34) ── */
CREATE TABLE "public_catalogue_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"poster_name" text NOT NULL,
	"workshop_name" text NOT NULL,
	"workshop_city" text,
	"name" text NOT NULL,
	"description" text,
	"price_minor" bigint,
	"currency" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "public_catalogue_items" ADD CONSTRAINT "public_catalogue_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_catalogue_items" ADD CONSTRAINT "public_catalogue_items_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "public_catalogue_items_item_once" ON "public_catalogue_items" ("item_id");--> statement-breakpoint

/* ── moderation ── */
CREATE TABLE "moderation_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_org_id" uuid NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_reports_kind_valid" CHECK ("target_kind" IN ('lead','profile','listing','catalogue')),
	CONSTRAINT "moderation_reports_reason_valid" CHECK ("reason" IN ('spam','misleading','offensive','other')),
	CONSTRAINT "moderation_reports_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000)),
	CONSTRAINT "moderation_reports_status_valid" CHECK ("status" IN ('open','hidden','dismissed')),
	CONSTRAINT "moderation_reports_resolved_iff" CHECK (("status" = 'open') = ("resolved_by" IS NULL) AND ("resolved_by" IS NULL) = ("resolved_at" IS NULL))
);--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reporter_org_id_fk" FOREIGN KEY ("reporter_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_reporter_user_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "moderation_reports" ADD CONSTRAINT "moderation_reports_resolved_by_fk" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "moderation_reports_once" ON "moderation_reports" ("reporter_user_id","target_kind","target_id") WHERE "status" = 'open';--> statement-breakpoint

/* ── policies: the private tables are their org's; the rest are SELECT-only ── */
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leads','lead_pictures','public_leads','lead_applications','public_profiles','hire_requests','public_listings','listing_enquiries','public_catalogue_items','moderation_reports'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['leads','lead_pictures'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['public_leads','public_profiles','public_listings','public_catalogue_items'] LOOP
    -- Every signed-in studio reads every row not hidden. The comparison with
    -- app.current_org() matches every row (poster_org_id is NOT NULL) and is
    -- there so the planner evaluates it — a bare `app.current_org() IS NOT NULL`
    -- became a per-row filter that an EMPTY table never ran, and a contextless
    -- read of it returned nothing instead of raising (found by rls.test.ts).
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (hidden_at IS NULL AND (poster_org_id = app.current_org() OR poster_org_id <> app.current_org()))', t || '_published', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM costume_app', t);
  END LOOP;
END;
$$;--> statement-breakpoint
CREATE POLICY "lead_applications_either_party" ON "lead_applications" FOR SELECT USING (poster_org_id = app.current_org() OR applicant_org_id = app.current_org());--> statement-breakpoint
CREATE POLICY "hire_requests_either_party" ON "hire_requests" FOR SELECT USING (poster_org_id = app.current_org() OR requester_org_id = app.current_org());--> statement-breakpoint
CREATE POLICY "listing_enquiries_either_party" ON "listing_enquiries" FOR SELECT USING (poster_org_id = app.current_org() OR enquirer_org_id = app.current_org());--> statement-breakpoint
CREATE POLICY "moderation_reports_reporter" ON "moderation_reports" FOR SELECT USING (reporter_org_id = app.current_org());--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "lead_applications", "hire_requests", "listing_enquiries", "moderation_reports" FROM costume_app;--> statement-breakpoint

/* ── the functions: every write to a shared table ── */
CREATE OR REPLACE FUNCTION app.org_display_name(p_org uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT name FROM orgs WHERE id = p_org
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.publish_lead(p_lead uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l leads; v_id uuid;
BEGIN
  SELECT * INTO l FROM leads WHERE id = p_lead AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That lead is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public_leads (lead_id, poster_org_id, poster_name, title, category, budget_text, needed_by, place, brief, needs, deliverables, status)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.category, l.budget_text, l.needed_by, l.place, l.brief, l.needs, l.deliverables, l.status)
  ON CONFLICT (lead_id) DO UPDATE SET title = excluded.title, category = excluded.category, budget_text = excluded.budget_text,
    needed_by = excluded.needed_by, place = excluded.place, brief = excluded.brief, needs = excluded.needs,
    deliverables = excluded.deliverables, status = excluded.status, poster_name = excluded.poster_name, updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.set_lead_status(p_lead uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_status NOT IN ('open','filled','withdrawn') THEN RAISE EXCEPTION 'A lead is open, filled or withdrawn.' USING ERRCODE = '22023'; END IF;
  UPDATE leads SET status = p_status, updated_at = now() WHERE id = p_lead AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That lead is not your studio''s to change.' USING ERRCODE = '42501'; END IF;
  UPDATE public_leads SET status = p_status, updated_at = now() WHERE lead_id = p_lead;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.withdraw_lead(p_lead uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT app.set_lead_status(p_lead, 'withdrawn')
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.apply_to_lead(p_public uuid, p_name text, p_message text, p_portfolio text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE pl public_leads; v_id uuid;
BEGIN
  SELECT * INTO pl FROM public_leads WHERE id = p_public AND hidden_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That lead is not on the board.' USING ERRCODE = 'P0002'; END IF;
  IF pl.status <> 'open' THEN RAISE EXCEPTION 'That lead is no longer open.' USING ERRCODE = '22023'; END IF;
  IF pl.poster_org_id = app.current_org() THEN RAISE EXCEPTION 'This is your own studio''s lead.' USING ERRCODE = '22023'; END IF;
  INSERT INTO lead_applications (public_lead_id, poster_org_id, applicant_org_id, applicant_user_id, applicant_name, lead_title, message, portfolio_url)
  VALUES (pl.id, pl.poster_org_id, app.current_org(), app.actor(), p_name, pl.title, p_message, p_portfolio)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.set_application_status(p_application uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_status NOT IN ('new','shortlisted','declined','hired') THEN RAISE EXCEPTION 'An application is new, shortlisted, declined or hired.' USING ERRCODE = '22023'; END IF;
  UPDATE lead_applications SET status = p_status, updated_at = now() WHERE id = p_application AND poster_org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the studio that posted the lead decides an application.' USING ERRCODE = '42501'; END IF;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.publish_profile(p_talent uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE t talent_profiles; v_id uuid;
BEGIN
  SELECT * INTO t FROM talent_profiles WHERE id = p_talent AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That profile is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public_profiles (talent_id, poster_org_id, poster_name, name, role, headline, skills, rate_note, city)
  VALUES (t.id, t.org_id, app.org_display_name(t.org_id), t.name, t.role, t.headline, t.skills, t.rate_note, t.city)
  ON CONFLICT (talent_id) DO UPDATE SET name = excluded.name, role = excluded.role, headline = excluded.headline, skills = excluded.skills,
    rate_note = excluded.rate_note, city = excluded.city, poster_name = excluded.poster_name
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.unpublish_profile(p_talent uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM 1 FROM talent_profiles WHERE id = p_talent AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That profile is not your studio''s.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public_profiles WHERE talent_id = p_talent;
END;
$$;--> statement-breakpoint

-- A hire request reaches the freelancer by email (their address stays with their studio) and is kept for both studios.
CREATE OR REPLACE FUNCTION app.request_hire(p_profile uuid, p_name text, p_reply_to text, p_message text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public_profiles; v_email text; v_mail uuid; v_id uuid;
BEGIN
  SELECT * INTO p FROM public_profiles WHERE id = p_profile AND hidden_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That profile is not published.' USING ERRCODE = 'P0002'; END IF;
  IF p.poster_org_id = app.current_org() THEN RAISE EXCEPTION 'This is your own studio''s freelancer: hire them from your own list.' USING ERRCODE = '22023'; END IF;
  SELECT email INTO v_email FROM talent_profiles WHERE id = p.talent_id;
  IF v_email IS NOT NULL THEN
    INSERT INTO mail_outbox (org_id, to_email, reply_to, subject, text_body, kind, created_by)
    VALUES (p.poster_org_id, v_email, p_reply_to, left(p_name || ' would like to hire you', 200),
            p_name || ' (' || app.org_display_name(app.current_org()) || ') saw your profile on Costume AI and would like to hire you.' || E'\n\n' || p_message || E'\n\nReply to this email to answer them.',
            'notify', app.actor())
    RETURNING id INTO v_mail;
  END IF;
  INSERT INTO hire_requests (public_profile_id, poster_org_id, requester_org_id, requester_user_id, requester_name, profile_name, message, mail_id)
  VALUES (p.id, p.poster_org_id, app.current_org(), app.actor(), p_name, p.name, p_message, v_mail)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.publish_listing(p_listing uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l market_listings; v_id uuid;
BEGIN
  SELECT * INTO l FROM market_listings WHERE id = p_listing AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  IF l.status <> 'listed' THEN RAISE EXCEPTION 'List it first: only a listed piece is published.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public_listings (listing_id, poster_org_id, poster_name, title, description, maker, material, price_minor, currency, sizes, category, badge)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.description, l.maker, l.material, l.price_minor, l.currency, l.sizes, l.category, l.badge)
  ON CONFLICT (listing_id) DO UPDATE SET title = excluded.title, description = excluded.description, maker = excluded.maker,
    material = excluded.material, price_minor = excluded.price_minor, currency = excluded.currency, sizes = excluded.sizes,
    category = excluded.category, badge = excluded.badge, poster_name = excluded.poster_name
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.unpublish_listing(p_listing uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM 1 FROM market_listings WHERE id = p_listing AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not your studio''s.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public_listings WHERE listing_id = p_listing;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.enquire(p_public uuid, p_kind text, p_message text, p_name text, p_email text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE pl public_listings; v_id uuid;
BEGIN
  SELECT * INTO pl FROM public_listings WHERE id = p_public AND hidden_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not published.' USING ERRCODE = 'P0002'; END IF;
  IF pl.poster_org_id = app.current_org() THEN RAISE EXCEPTION 'This is your own studio''s listing.' USING ERRCODE = '22023'; END IF;
  INSERT INTO listing_enquiries (public_listing_id, poster_org_id, enquirer_org_id, enquirer_user_id, listing_title, kind, message, contact_name, contact_email)
  VALUES (pl.id, pl.poster_org_id, app.current_org(), app.actor(), pl.title, p_kind, p_message, p_name, p_email)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.set_enquiry_status(p_enquiry uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_status NOT IN ('new','replied','closed') THEN RAISE EXCEPTION 'An enquiry is new, replied or closed.' USING ERRCODE = '22023'; END IF;
  UPDATE listing_enquiries SET status = p_status WHERE id = p_enquiry AND poster_org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the studio that listed the piece answers its enquiries.' USING ERRCODE = '42501'; END IF;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.publish_catalogue_item(p_item uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE i library_items; v vendors; v_id uuid;
BEGIN
  SELECT * INTO i FROM library_items WHERE id = p_item AND org_id = app.current_org() AND library = 'vendor_work';
  IF NOT FOUND THEN RAISE EXCEPTION 'That piece is not your workshop''s to publish.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM vendors WHERE id = i.vendor_id;
  INSERT INTO public_catalogue_items (item_id, poster_org_id, poster_name, workshop_name, workshop_city, name, description, price_minor, currency)
  VALUES (i.id, i.org_id, app.org_display_name(i.org_id), coalesce(v.name, app.org_display_name(i.org_id)), v.city, i.title, i.note,
          coalesce(i.price_minor, i.cost_minor), i.currency)
  ON CONFLICT (item_id) DO UPDATE SET name = excluded.name, description = excluded.description, price_minor = excluded.price_minor,
    currency = excluded.currency, workshop_name = excluded.workshop_name, workshop_city = excluded.workshop_city, poster_name = excluded.poster_name
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.unpublish_catalogue_item(p_item uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM 1 FROM library_items WHERE id = p_item AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That piece is not your workshop''s.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public_catalogue_items WHERE item_id = p_item;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.report_public_item(p_kind text, p_id uuid, p_reason text, p_note text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_id uuid; v_found boolean;
BEGIN
  v_found := CASE p_kind
    WHEN 'lead' THEN EXISTS (SELECT 1 FROM public_leads WHERE id = p_id)
    WHEN 'profile' THEN EXISTS (SELECT 1 FROM public_profiles WHERE id = p_id)
    WHEN 'listing' THEN EXISTS (SELECT 1 FROM public_listings WHERE id = p_id)
    WHEN 'catalogue' THEN EXISTS (SELECT 1 FROM public_catalogue_items WHERE id = p_id)
    ELSE false END;
  IF NOT v_found THEN RAISE EXCEPTION 'There is nothing published there to report.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO moderation_reports (reporter_org_id, reporter_user_id, target_kind, target_id, reason, note)
  VALUES (app.current_org(), app.actor(), p_kind, p_id, p_reason, p_note)
  ON CONFLICT (reporter_user_id, target_kind, target_id) WHERE status = 'open' DO UPDATE SET reason = excluded.reason, note = excluded.note
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.require_platform_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v AND is_platform_admin) THEN
    RAISE EXCEPTION 'Moderation is for the platform''s administrators.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

-- Hides a published item everywhere, and settles every open report on it.
CREATE OR REPLACE FUNCTION app.hide_public_item(p_kind text, p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_platform_admin();
BEGIN
  CASE p_kind
    WHEN 'lead' THEN UPDATE public_leads SET hidden_at = now() WHERE id = p_id;
    WHEN 'profile' THEN UPDATE public_profiles SET hidden_at = now() WHERE id = p_id;
    WHEN 'listing' THEN UPDATE public_listings SET hidden_at = now() WHERE id = p_id;
    WHEN 'catalogue' THEN UPDATE public_catalogue_items SET hidden_at = now() WHERE id = p_id;
    ELSE RAISE EXCEPTION 'Nothing of that kind is published.' USING ERRCODE = '22023';
  END CASE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is nothing published there to hide.' USING ERRCODE = 'P0002'; END IF;
  UPDATE moderation_reports SET status = 'hidden', resolved_by = v_admin, resolved_at = now()
  WHERE target_kind = p_kind AND target_id = p_id AND status = 'open';
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.dismiss_report(p_report uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_platform_admin();
BEGIN
  UPDATE moderation_reports SET status = 'dismissed', resolved_by = v_admin, resolved_at = now() WHERE id = p_report AND status = 'open';
  IF NOT FOUND THEN RAISE EXCEPTION 'That report is not open.' USING ERRCODE = 'P0002'; END IF;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.moderation_queue()
  RETURNS TABLE (id uuid, target_kind text, target_id uuid, reason text, note text, created_at timestamptz, reporter_org text, title text, poster text, reports bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_platform_admin();
  RETURN QUERY
  SELECT r.id, r.target_kind, r.target_id, r.reason, r.note, r.created_at, o.name,
    coalesce(pl.title, pp.name, li.title, ci.name), coalesce(pl.poster_name, pp.poster_name, li.poster_name, ci.poster_name),
    count(*) OVER (PARTITION BY r.target_kind, r.target_id)
  FROM moderation_reports r JOIN orgs o ON o.id = r.reporter_org_id
  LEFT JOIN public_leads pl ON r.target_kind = 'lead' AND pl.id = r.target_id
  LEFT JOIN public_profiles pp ON r.target_kind = 'profile' AND pp.id = r.target_id
  LEFT JOIN public_listings li ON r.target_kind = 'listing' AND li.id = r.target_id
  LEFT JOIN public_catalogue_items ci ON r.target_kind = 'catalogue' AND ci.id = r.target_id
  WHERE r.status = 'open'
  ORDER BY r.created_at, r.id;
END;
$$;--> statement-breakpoint

-- What your studio has published, including what an admin hid: the published
-- tables' policy hides a hidden row from its poster too, and a poster must be
-- able to see that their item was taken down.
CREATE OR REPLACE FUNCTION app.my_published(p_kind text) RETURNS TABLE (private_id uuid, public_id uuid, hidden boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  CASE p_kind
    WHEN 'lead' THEN RETURN QUERY SELECT lead_id, id, hidden_at IS NOT NULL FROM public_leads WHERE poster_org_id = app.current_org();
    WHEN 'profile' THEN RETURN QUERY SELECT talent_id, id, hidden_at IS NOT NULL FROM public_profiles WHERE poster_org_id = app.current_org();
    WHEN 'listing' THEN RETURN QUERY SELECT listing_id, id, hidden_at IS NOT NULL FROM public_listings WHERE poster_org_id = app.current_org();
    WHEN 'catalogue' THEN RETURN QUERY SELECT item_id, id, hidden_at IS NOT NULL FROM public_catalogue_items WHERE poster_org_id = app.current_org();
    ELSE RAISE EXCEPTION 'Nothing of that kind is published.' USING ERRCODE = '22023';
  END CASE;
END;
$$;--> statement-breakpoint

-- Rate limits read the rows themselves: a day's count, and when the oldest leaves the window.
CREATE OR REPLACE FUNCTION app.rate_window(p_kind text) RETURNS TABLE (n bigint, oldest timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  CASE p_kind
    WHEN 'lead' THEN RETURN QUERY SELECT count(*), min(created_at) FROM leads WHERE org_id = app.current_org() AND created_at > now() - interval '1 day';
    WHEN 'application' THEN RETURN QUERY SELECT count(*), min(created_at) FROM lead_applications WHERE applicant_user_id = app.actor() AND created_at > now() - interval '1 day';
    WHEN 'enquiry' THEN RETURN QUERY SELECT count(*), min(created_at) FROM listing_enquiries WHERE enquirer_org_id = app.current_org() AND created_at > now() - interval '1 day';
    ELSE RAISE EXCEPTION 'no such limit' USING ERRCODE = '22023';
  END CASE;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.publish_lead(uuid), app.set_lead_status(uuid, text), app.withdraw_lead(uuid), app.apply_to_lead(uuid, text, text, text),
  app.set_application_status(uuid, text), app.publish_profile(uuid), app.unpublish_profile(uuid), app.request_hire(uuid, text, text, text),
  app.publish_listing(uuid), app.unpublish_listing(uuid), app.enquire(uuid, text, text, text, text), app.set_enquiry_status(uuid, text),
  app.publish_catalogue_item(uuid), app.unpublish_catalogue_item(uuid), app.report_public_item(text, uuid, text, text),
  app.require_platform_admin(), app.hide_public_item(text, uuid), app.dismiss_report(uuid), app.moderation_queue(), app.rate_window(text), app.my_published(text),
  app.org_display_name(uuid)
  FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.publish_lead(uuid), app.set_lead_status(uuid, text), app.withdraw_lead(uuid), app.apply_to_lead(uuid, text, text, text),
  app.set_application_status(uuid, text), app.publish_profile(uuid), app.unpublish_profile(uuid), app.request_hire(uuid, text, text, text),
  app.publish_listing(uuid), app.unpublish_listing(uuid), app.enquire(uuid, text, text, text, text), app.set_enquiry_status(uuid, text),
  app.publish_catalogue_item(uuid), app.unpublish_catalogue_item(uuid), app.report_public_item(text, uuid, text, text),
  app.require_platform_admin(), app.hide_public_item(text, uuid), app.dismiss_report(uuid), app.moderation_queue(), app.rate_window(text), app.my_published(text),
  app.org_display_name(uuid)
  TO costume_app;
