-- 0143 · The teacher's Community (27 November 2026): freelancers' own portfolios, seen by every studio.
--
-- WHO WRITES WHAT. A freelancer's account (users.persona = 'freelancer') keeps ONE portfolio in its own
-- studio: the private row, edited only by that person. Publishing copies it to `public_portfolios`, which
-- every signed-in studio reads and nobody writes except through the functions below (the 0126 mechanism:
-- a SELECT-only policy, no write grant, SECURITY DEFINER functions that check the caller). Studios browse,
-- save, send a hire request or a message, and — once the freelancer has accepted a hire request from them —
-- leave a review. Nothing on a card is a number nobody recorded: the rating is the average of stored
-- reviews, the years and the rate are the freelancer's own statement, a skill's level is the freelancer's
-- own rating of it, and "verified" is a verified email address.
--
-- CONTACT DETAILS are copied to the published row only while the freelancer has chosen to show them.
-- A request reaches the freelancer by email (their account's address, never copied anywhere public) and
-- is kept for both studios.
--
-- PICTURES. A work is a file in the freelancer's studio (org_files). Publishing copies its STORAGE KEY,
-- read server-side from org_files, into `public_portfolio_works`; the API presigns a download from that
-- row. The key is never an input.
--
-- SAMPLE PORTFOLIOS (the demo seed) carry is_sample, and every screen says "Sample" on them.

CREATE TABLE "freelancer_portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"category" text NOT NULL,
	"city" text,
	"caption" text,
	"bio" text,
	"years" integer,
	"rate_text" text,
	"rate_per" text,
	"instagram" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"jobs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"education" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"awards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"testimonials" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"services" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"reply_time" text,
	"next_free" date,
	"languages" text,
	"phone" text,
	"email" text,
	"show_contact" boolean DEFAULT false NOT NULL,
	"showreel_id" text,
	"behind_id" text,
	"portrait_file_id" uuid,
	"is_sample" boolean DEFAULT false NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "freelancer_portfolios_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "freelancer_portfolios_role_usable" CHECK (btrim("role") <> '' AND length("role") <= 80),
	CONSTRAINT "freelancer_portfolios_category_valid" CHECK ("category" IN ('illustration','tailoring','embroidery','textile','styling','accessories')),
	CONSTRAINT "freelancer_portfolios_text_usable" CHECK (
		("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
		AND ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 160))
		AND ("bio" IS NULL OR (btrim("bio") <> '' AND length("bio") <= 1200))
		AND ("rate_text" IS NULL OR (btrim("rate_text") <> '' AND length("rate_text") <= 40))
		AND ("rate_per" IS NULL OR (btrim("rate_per") <> '' AND length("rate_per") <= 40))
		AND ("reply_time" IS NULL OR (btrim("reply_time") <> '' AND length("reply_time") <= 40))
		AND ("languages" IS NULL OR (btrim("languages") <> '' AND length("languages") <= 120))
		AND ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40))),
	CONSTRAINT "freelancer_portfolios_years_range" CHECK ("years" IS NULL OR ("years" >= 0 AND "years" <= 70)),
	CONSTRAINT "freelancer_portfolios_instagram_shape" CHECK ("instagram" IS NULL OR "instagram" ~ '^[A-Za-z0-9._]{1,30}$'),
	CONSTRAINT "freelancer_portfolios_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	CONSTRAINT "freelancer_portfolios_videos_shape" CHECK (
		("showreel_id" IS NULL OR "showreel_id" ~ '^[A-Za-z0-9_-]{11}$') AND ("behind_id" IS NULL OR "behind_id" ~ '^[A-Za-z0-9_-]{11}$')),
	CONSTRAINT "freelancer_portfolios_lists_bounded" CHECK (cardinality("tags") <= 8 AND cardinality("tools") <= 8),
	-- Every jsonb column is NOT NULL, so jsonb_typeof is total here.
	CONSTRAINT "freelancer_portfolios_json_arrays" CHECK (
		jsonb_typeof("skills") = 'array' AND jsonb_array_length("skills") <= 8
		AND jsonb_typeof("jobs") = 'array' AND jsonb_array_length("jobs") <= 8
		AND jsonb_typeof("education") = 'array' AND jsonb_array_length("education") <= 6
		AND jsonb_typeof("awards") = 'array' AND jsonb_array_length("awards") <= 6
		AND jsonb_typeof("testimonials") = 'array' AND jsonb_array_length("testimonials") <= 4
		AND jsonb_typeof("services") = 'array' AND jsonb_array_length("services") <= 8)
);--> statement-breakpoint
ALTER TABLE "freelancer_portfolios" ADD CONSTRAINT "freelancer_portfolios_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "freelancer_portfolios" ADD CONSTRAINT "freelancer_portfolios_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "freelancer_portfolios" ADD CONSTRAINT "freelancer_portfolios_portrait_fk" FOREIGN KEY ("portrait_file_id") REFERENCES "org_files"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "freelancer_portfolios" ADD CONSTRAINT "freelancer_portfolios_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "freelancer_portfolios_one_per_user" ON "freelancer_portfolios" ("user_id");--> statement-breakpoint

CREATE TABLE "portfolio_works" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"title" text NOT NULL,
	"tag" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_works_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "portfolio_works_tag_usable" CHECK ("tag" IS NULL OR (btrim("tag") <> '' AND length("tag") <= 40)),
	CONSTRAINT "portfolio_works_position_range" CHECK ("position" >= 0 AND "position" < 100)
);--> statement-breakpoint
ALTER TABLE "portfolio_works" ADD CONSTRAINT "portfolio_works_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_works" ADD CONSTRAINT "portfolio_works_portfolio_fk" FOREIGN KEY ("portfolio_id") REFERENCES "freelancer_portfolios"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_works" ADD CONSTRAINT "portfolio_works_file_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "portfolio_works" ADD CONSTRAINT "portfolio_works_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "portfolio_works_by_portfolio" ON "portfolio_works" ("portfolio_id", "position");--> statement-breakpoint

/* ── the published copies ── */
CREATE TABLE "public_portfolios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"category" text NOT NULL,
	"city" text,
	"caption" text,
	"bio" text,
	"years" integer,
	"rate_text" text,
	"rate_per" text,
	"instagram" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"jobs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"education" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"awards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"testimonials" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"services" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"available" boolean NOT NULL,
	"reply_time" text,
	"next_free" date,
	"languages" text,
	"contact_phone" text,
	"contact_email" text,
	"showreel_id" text,
	"behind_id" text,
	"portrait_key" text,
	"email_verified" boolean NOT NULL,
	"is_sample" boolean NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "public_portfolios" ADD CONSTRAINT "public_portfolios_portfolio_fk" FOREIGN KEY ("portfolio_id") REFERENCES "freelancer_portfolios"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_portfolios" ADD CONSTRAINT "public_portfolios_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "public_portfolios_once" ON "public_portfolios" ("portfolio_id");--> statement-breakpoint

CREATE TABLE "public_portfolio_works" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_portfolio_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"title" text NOT NULL,
	"tag" text,
	"position" integer NOT NULL
);--> statement-breakpoint
ALTER TABLE "public_portfolio_works" ADD CONSTRAINT "public_portfolio_works_portfolio_fk" FOREIGN KEY ("public_portfolio_id") REFERENCES "public_portfolios"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "public_portfolio_works" ADD CONSTRAINT "public_portfolio_works_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "public_portfolio_works_by_portfolio" ON "public_portfolio_works" ("public_portfolio_id", "position");--> statement-breakpoint

/* ── a studio's own: who saved whom ── */
CREATE TABLE "portfolio_saves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"public_portfolio_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "portfolio_saves" ADD CONSTRAINT "portfolio_saves_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_saves" ADD CONSTRAINT "portfolio_saves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_saves" ADD CONSTRAINT "portfolio_saves_public_fk" FOREIGN KEY ("public_portfolio_id") REFERENCES "public_portfolios"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_saves_once" ON "portfolio_saves" ("user_id", "public_portfolio_id");--> statement-breakpoint

/* ── the conversation: a hire request or a message, kept for both studios ── */
CREATE TABLE "portfolio_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_portfolio_id" uuid,
	"poster_org_id" uuid NOT NULL,
	"requester_org_id" uuid NOT NULL,
	"requester_user_id" uuid NOT NULL,
	"requester_name" text NOT NULL,
	"freelancer_name" text NOT NULL,
	"kind" text NOT NULL,
	"production" text,
	"scene" text,
	"needed_from" date,
	"deadline" date,
	"budget" text,
	"scope" text,
	"message" text,
	"status" text DEFAULT 'new' NOT NULL,
	"mail_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_requests_kind_valid" CHECK ("kind" IN ('hire','message')),
	CONSTRAINT "portfolio_requests_status_valid" CHECK ("status" IN ('new','accepted','declined')),
	CONSTRAINT "portfolio_requests_not_own" CHECK ("requester_org_id" <> "poster_org_id"),
	-- A hire request names its production; a message says something. NULL is decided first in each arm.
	CONSTRAINT "portfolio_requests_hire_has_production" CHECK ("kind" <> 'hire' OR ("production" IS NOT NULL AND btrim("production") <> '')),
	CONSTRAINT "portfolio_requests_message_has_words" CHECK ("kind" <> 'message' OR ("message" IS NOT NULL AND btrim("message") <> '')),
	CONSTRAINT "portfolio_requests_text_usable" CHECK (
		("production" IS NULL OR length("production") <= 120) AND ("scene" IS NULL OR length("scene") <= 120)
		AND ("message" IS NULL OR length("message") <= 2000) AND length("requester_name") <= 200),
	CONSTRAINT "portfolio_requests_budget_valid" CHECK ("budget" IS NULL OR "budget" IN ('Under ₹10,000','₹10,000 to 50,000','₹50,000 to 2 lakh','Above 2 lakh','Open to quote')),
	CONSTRAINT "portfolio_requests_scope_valid" CHECK ("scope" IS NULL OR "scope" IN ('Single piece','One character','Full cast','Consultation only')),
	CONSTRAINT "portfolio_requests_dates_ordered" CHECK ("needed_from" IS NULL OR "deadline" IS NULL OR "deadline" >= "needed_from")
);--> statement-breakpoint
ALTER TABLE "portfolio_requests" ADD CONSTRAINT "portfolio_requests_public_fk" FOREIGN KEY ("public_portfolio_id") REFERENCES "public_portfolios"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "portfolio_requests" ADD CONSTRAINT "portfolio_requests_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_requests" ADD CONSTRAINT "portfolio_requests_requester_org_id_fk" FOREIGN KEY ("requester_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_requests" ADD CONSTRAINT "portfolio_requests_requester_user_id_fk" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint

/* ── reviews: only from a studio whose hire request the freelancer accepted ── */
CREATE TABLE "portfolio_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_portfolio_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"reviewer_org_id" uuid NOT NULL,
	"reviewer_user_id" uuid NOT NULL,
	"reviewer_name" text NOT NULL,
	"stars" integer NOT NULL,
	"body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portfolio_reviews_stars_range" CHECK ("stars" >= 1 AND "stars" <= 5),
	CONSTRAINT "portfolio_reviews_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 1000))
);--> statement-breakpoint
ALTER TABLE "portfolio_reviews" ADD CONSTRAINT "portfolio_reviews_public_fk" FOREIGN KEY ("public_portfolio_id") REFERENCES "public_portfolios"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_reviews" ADD CONSTRAINT "portfolio_reviews_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "portfolio_reviews" ADD CONSTRAINT "portfolio_reviews_reviewer_user_id_fk" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "portfolio_reviews_once" ON "portfolio_reviews" ("reviewer_user_id", "public_portfolio_id");--> statement-breakpoint

/* ── policies ── */
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['freelancer_portfolios','portfolio_works','public_portfolios','public_portfolio_works','portfolio_saves','portfolio_requests','portfolio_reviews'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['freelancer_portfolios','portfolio_works','portfolio_saves'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;--> statement-breakpoint
-- Every signed-in studio reads what is published and not hidden. The comparison with app.current_org() matches every
-- row and is there so a contextless read RAISES, as 0126 explains.
CREATE POLICY "public_portfolios_published" ON "public_portfolios" FOR SELECT
  USING (hidden_at IS NULL AND (poster_org_id = app.current_org() OR poster_org_id <> app.current_org()));--> statement-breakpoint
CREATE POLICY "public_portfolio_works_published" ON "public_portfolio_works" FOR SELECT
  USING ((poster_org_id = app.current_org() OR poster_org_id <> app.current_org())
         AND EXISTS (SELECT 1 FROM public_portfolios p WHERE p.id = public_portfolio_id));--> statement-breakpoint
CREATE POLICY "portfolio_reviews_published" ON "portfolio_reviews" FOR SELECT
  USING ((poster_org_id = app.current_org() OR poster_org_id <> app.current_org())
         AND EXISTS (SELECT 1 FROM public_portfolios p WHERE p.id = public_portfolio_id));--> statement-breakpoint
CREATE POLICY "portfolio_requests_either_party" ON "portfolio_requests" FOR SELECT
  USING (poster_org_id = app.current_org() OR requester_org_id = app.current_org());--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "public_portfolios", "public_portfolio_works", "portfolio_requests", "portfolio_reviews" FROM costume_app;--> statement-breakpoint

/* ── the functions: every write to a shared table ── */

-- Publish (or refresh) the caller's own portfolio. Only the freelancer it belongs to, from their own studio.
CREATE OR REPLACE FUNCTION app.publish_portfolio(p_portfolio uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f freelancer_portfolios; v_id uuid; v_verified boolean; v_persona text; v_portrait text;
BEGIN
  SELECT * INTO f FROM freelancer_portfolios WHERE id = p_portfolio AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That portfolio is not yours to publish.' USING ERRCODE = '42501'; END IF;
  IF f.user_id <> app.actor() THEN RAISE EXCEPTION 'Only the freelancer it belongs to publishes a portfolio.' USING ERRCODE = '42501'; END IF;
  SELECT persona, email_verified_at IS NOT NULL INTO v_persona, v_verified FROM users WHERE id = f.user_id;
  IF v_persona IS DISTINCT FROM 'freelancer' AND NOT f.is_sample THEN
    RAISE EXCEPTION 'Portfolios are for freelancers'' own accounts.' USING ERRCODE = '42501';
  END IF;
  SELECT storage_key INTO v_portrait FROM org_files WHERE id = f.portrait_file_id AND org_id = f.org_id;
  INSERT INTO public_portfolios (portfolio_id, poster_org_id, user_id, name, role, category, city, caption, bio, years, rate_text, rate_per,
      instagram, tags, tools, skills, jobs, education, awards, testimonials, services, available, reply_time, next_free, languages,
      contact_phone, contact_email, showreel_id, behind_id, portrait_key, email_verified, is_sample)
  VALUES (f.id, f.org_id, f.user_id, f.name, f.role, f.category, f.city, f.caption, f.bio, f.years, f.rate_text, f.rate_per,
      f.instagram, f.tags, f.tools, f.skills, f.jobs, f.education, f.awards, f.testimonials, f.services, f.available, f.reply_time, f.next_free, f.languages,
      CASE WHEN f.show_contact THEN f.phone END, CASE WHEN f.show_contact THEN f.email END, f.showreel_id, f.behind_id, v_portrait, coalesce(v_verified, false), f.is_sample)
  ON CONFLICT (portfolio_id) DO UPDATE SET name = excluded.name, role = excluded.role, category = excluded.category, city = excluded.city,
      caption = excluded.caption, bio = excluded.bio, years = excluded.years, rate_text = excluded.rate_text, rate_per = excluded.rate_per,
      instagram = excluded.instagram, tags = excluded.tags, tools = excluded.tools, skills = excluded.skills, jobs = excluded.jobs,
      education = excluded.education, awards = excluded.awards, testimonials = excluded.testimonials, services = excluded.services,
      available = excluded.available, reply_time = excluded.reply_time, next_free = excluded.next_free, languages = excluded.languages,
      contact_phone = excluded.contact_phone, contact_email = excluded.contact_email, showreel_id = excluded.showreel_id,
      behind_id = excluded.behind_id, portrait_key = excluded.portrait_key, email_verified = excluded.email_verified,
      is_sample = excluded.is_sample, updated_at = now()
  RETURNING id INTO v_id;
  DELETE FROM public_portfolio_works WHERE public_portfolio_id = v_id;
  INSERT INTO public_portfolio_works (public_portfolio_id, poster_org_id, storage_key, title, tag, position)
    SELECT v_id, f.org_id, o.storage_key, w.title, w.tag, w.position
    FROM portfolio_works w JOIN org_files o ON o.id = w.file_id AND o.org_id = w.org_id
    WHERE w.portfolio_id = f.id
    ORDER BY w.position, w.created_at, w.id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.unpublish_portfolio(p_portfolio uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f freelancer_portfolios;
BEGIN
  SELECT * INTO f FROM freelancer_portfolios WHERE id = p_portfolio AND org_id = app.current_org();
  IF NOT FOUND OR f.user_id <> app.actor() THEN RAISE EXCEPTION 'That portfolio is not yours.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public_portfolios WHERE portfolio_id = p_portfolio;
END;
$$;--> statement-breakpoint

-- A hire request or a message: mailed to the freelancer's own address and kept for both studios.
CREATE OR REPLACE FUNCTION app.request_portfolio(p_public uuid, p_kind text, p_name text, p_reply_to text, p_production text, p_scene text,
    p_from date, p_deadline date, p_budget text, p_scope text, p_message text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public_portfolios; v_email text; v_mail uuid; v_id uuid; v_body text;
BEGIN
  SELECT * INTO p FROM public_portfolios WHERE id = p_public AND hidden_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That portfolio is not published.' USING ERRCODE = 'P0002'; END IF;
  IF p.poster_org_id = app.current_org() THEN RAISE EXCEPTION 'This is your own portfolio.' USING ERRCODE = '22023'; END IF;
  SELECT email INTO v_email FROM users WHERE id = p.user_id;
  v_body := p_name || ' (' || app.org_display_name(app.current_org()) || ') '
    || CASE WHEN p_kind = 'hire' THEN 'would like to hire you for ' || coalesce(p_production, 'a production') || '.' ELSE 'sent you a message on Costume AI.' END
    || coalesce(E'\n\n' || p_message, '') || E'\n\nReply to this email to answer them.';
  IF v_email IS NOT NULL AND NOT p.is_sample THEN
    INSERT INTO mail_outbox (org_id, to_email, reply_to, subject, text_body, kind, created_by)
    VALUES (p.poster_org_id, v_email, p_reply_to,
            left(p_name || CASE WHEN p_kind = 'hire' THEN ' would like to hire you' ELSE ' sent you a message' END, 200), v_body, 'notify', app.actor())
    RETURNING id INTO v_mail;
  END IF;
  INSERT INTO portfolio_requests (public_portfolio_id, poster_org_id, requester_org_id, requester_user_id, requester_name, freelancer_name,
      kind, production, scene, needed_from, deadline, budget, scope, message, mail_id)
  VALUES (p.id, p.poster_org_id, app.current_org(), app.actor(), p_name, p.name, p_kind, p_production, p_scene, p_from, p_deadline,
      p_budget, p_scope, p_message, v_mail)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- The freelancer answers a request made to them.
CREATE OR REPLACE FUNCTION app.set_portfolio_request_status(p_request uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE portfolio_requests SET status = p_status WHERE id = p_request AND poster_org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That request was not made to you.' USING ERRCODE = '42501'; END IF;
END;
$$;--> statement-breakpoint

-- A review, from a studio whose hire request this freelancer accepted. One per person, which they can rewrite.
CREATE OR REPLACE FUNCTION app.review_portfolio(p_public uuid, p_stars integer, p_body text, p_name text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p public_portfolios; v_id uuid;
BEGIN
  SELECT * INTO p FROM public_portfolios WHERE id = p_public AND hidden_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That portfolio is not published.' USING ERRCODE = 'P0002'; END IF;
  PERFORM 1 FROM portfolio_requests
    WHERE public_portfolio_id = p.id AND requester_org_id = app.current_org() AND kind = 'hire' AND status = 'accepted';
  IF NOT FOUND THEN RAISE EXCEPTION 'Only a studio this freelancer has worked for reviews them.' USING ERRCODE = '42501'; END IF;
  INSERT INTO portfolio_reviews (public_portfolio_id, poster_org_id, reviewer_org_id, reviewer_user_id, reviewer_name, stars, body)
  VALUES (p.id, p.poster_org_id, app.current_org(), app.actor(), p_name, p_stars, p_body)
  ON CONFLICT (reviewer_user_id, public_portfolio_id) DO UPDATE SET stars = excluded.stars, body = excluded.body, reviewer_name = excluded.reviewer_name, created_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.publish_portfolio(uuid), app.unpublish_portfolio(uuid),
  app.request_portfolio(uuid, text, text, text, text, text, date, date, text, text, text),
  app.set_portfolio_request_status(uuid, text), app.review_portfolio(uuid, integer, text, text)
  FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.publish_portfolio(uuid), app.unpublish_portfolio(uuid),
  app.request_portfolio(uuid, text, text, text, text, text, date, date, text, text, text),
  app.set_portfolio_request_status(uuid, text), app.review_portfolio(uuid, integer, text, text)
  TO costume_app;
