-- ════════════════════════════════════════════════════════════════════════════
-- 0177 · SIR'S 7 DECEMBER PEOPLE PAGES: the Discussion room as a chat, the
-- Global forum, Tailor Requests' directory, and Freelance gigs as photo cards.
--
-- ── 1. THE DISCUSSION ROOM ──
--
-- His room is a chat: each room says what it is for, a message can carry one
-- of the studio's mood boards, and a room has a second tab, Queries — a
-- question with a title, a state (open or answered), an "important" mark,
-- likes and replies. A person can mute a room.
--
-- A message's or a query's mood board is kept by id AND by its title at the
-- time it was shared. The id goes to NULL when the board is deleted (a chat
-- line must not stop a board being removed); the title stays, so the screen
-- says "a mood board, since removed" rather than showing nothing — an empty
-- attachment and no attachment are different facts.
--
-- ── 2. PRESENCE ──
--
-- "N active now" is a count of people whose session the API marked seen in
-- the last few minutes (sessions.last_seen_at, written on every signed-in
-- request since 0123). Sessions are readable by the auth functions only, so a
-- SECURITY DEFINER function answers for this studio's members and the
-- workshop accounts that claimed one of its desks (0116) — and nobody else.
--
-- ── 3. THE GLOBAL FORUM ──
--
-- Open to everyone signed in, from every studio, by country (his eleven). The
-- 0126 mechanism: posts and replies are PUBLISHED tables — one SELECT policy,
-- `hidden_at IS NULL`, no write policy — written only through the functions
-- below, which take the author from app.actor(). A like is the liker's
-- studio's own row; the counts come from a function, so nobody reads who in
-- another studio liked what.
--
-- ── 4. FREELANCE GIGS ──
--
-- A requirement is a lead (0126) that names the crew ROLE it hires (his
-- twelve), how it is engaged, how many are needed, for how long, from when,
-- the skills, up to two reference pictures, and a WhatsApp number. The number
-- is a field the poster fills FOR applicants ("WhatsApp / contact number" on
-- his form, which says it is shown), so it is copied to the published row;
-- the lead's private contact columns still never are. A number is stored as
-- written with + or 00 and digits only, so a WhatsApp link is never built from
-- a guess at the country. A saved requirement is the saver's own row.
--
-- Every CHECK decides NULL first: a nullable column opens on `IS NULL OR`, a
-- NOT NULL column's predicate says `IS NOT NULL AND`.
-- ════════════════════════════════════════════════════════════════════════════

/* ── 1. the Discussion room ── */
ALTER TABLE "discussion_groups" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "discussion_groups" ADD CONSTRAINT "discussion_groups_description_usable"
  CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 200));--> statement-breakpoint

ALTER TABLE "discussion_messages" ADD COLUMN "moodboard_id" uuid;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD COLUMN "moodboard_title" text;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_moodboard_id_fk" FOREIGN KEY ("moodboard_id") REFERENCES "moodboards"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_moodboard_named"
  CHECK ("moodboard_id" IS NULL OR "moodboard_title" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_moodboard_title_usable"
  CHECK ("moodboard_title" IS NULL OR (btrim("moodboard_title") <> '' AND length("moodboard_title") <= 200));--> statement-breakpoint
-- A mood board alone is a message. The constraint keeps its name, so its refusal test still names it.
ALTER TABLE "discussion_messages" DROP CONSTRAINT "discussion_messages_has_content";--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_has_content"
  CHECK ("body" IS NOT NULL OR "file_id" IS NOT NULL OR "moodboard_title" IS NOT NULL);--> statement-breakpoint

CREATE TABLE "discussion_queries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"state" text DEFAULT 'open' NOT NULL,
	"important" boolean DEFAULT false NOT NULL,
	"moodboard_id" uuid,
	"moodboard_title" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "discussion_queries_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "discussion_queries_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 4000)),
	CONSTRAINT "discussion_queries_state_valid" CHECK ("state" IS NOT NULL AND "state" IN ('open','answered')),
	-- Answered exactly when it says when: two total booleans compared.
	CONSTRAINT "discussion_queries_answered_dated" CHECK ("state" IS NOT NULL AND ("state" = 'answered') = ("answered_at" IS NOT NULL)),
	CONSTRAINT "discussion_queries_moodboard_named" CHECK ("moodboard_id" IS NULL OR "moodboard_title" IS NOT NULL),
	CONSTRAINT "discussion_queries_moodboard_title_usable" CHECK ("moodboard_title" IS NULL OR (btrim("moodboard_title") <> '' AND length("moodboard_title") <= 200))
);--> statement-breakpoint
ALTER TABLE "discussion_queries" ADD CONSTRAINT "discussion_queries_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_queries" ADD CONSTRAINT "discussion_queries_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "discussion_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_queries" ADD CONSTRAINT "discussion_queries_moodboard_id_fk" FOREIGN KEY ("moodboard_id") REFERENCES "moodboards"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "discussion_queries" ADD CONSTRAINT "discussion_queries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "discussion_queries_group" ON "discussion_queries" ("group_id","created_at","id");--> statement-breakpoint

CREATE TABLE "discussion_query_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"query_id" uuid NOT NULL,
	"body" text NOT NULL,
	"by_user" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_query_replies_body_usable" CHECK ("body" IS NOT NULL AND btrim("body") <> '' AND length("body") <= 2000)
);--> statement-breakpoint
ALTER TABLE "discussion_query_replies" ADD CONSTRAINT "discussion_query_replies_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_query_replies" ADD CONSTRAINT "discussion_query_replies_query_id_fk" FOREIGN KEY ("query_id") REFERENCES "discussion_queries"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_query_replies" ADD CONSTRAINT "discussion_query_replies_by_user_fk" FOREIGN KEY ("by_user") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "discussion_query_replies_query" ON "discussion_query_replies" ("query_id","created_at","id");--> statement-breakpoint

CREATE TABLE "discussion_query_likes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"query_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "discussion_query_likes" ADD CONSTRAINT "discussion_query_likes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_query_likes" ADD CONSTRAINT "discussion_query_likes_query_id_fk" FOREIGN KEY ("query_id") REFERENCES "discussion_queries"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_query_likes" ADD CONSTRAINT "discussion_query_likes_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_query_likes_once" ON "discussion_query_likes" ("query_id","user_id");--> statement-breakpoint

CREATE TABLE "discussion_mutes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "discussion_mutes" ADD CONSTRAINT "discussion_mutes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_mutes" ADD CONSTRAINT "discussion_mutes_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "discussion_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_mutes" ADD CONSTRAINT "discussion_mutes_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_mutes_once" ON "discussion_mutes" ("group_id","user_id");--> statement-breakpoint

/* ── 3. the Global forum ── */
CREATE TABLE "forum_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"country" text NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"author_role" text,
	"title" text NOT NULL,
	"body" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "forum_posts_country_valid" CHECK ("country" IS NOT NULL AND "country" IN ('IN','US','GB','FR','IT','JP','AE','DE','ES','NG','KR')),
	CONSTRAINT "forum_posts_author_name_usable" CHECK ("author_name" IS NOT NULL AND btrim("author_name") <> '' AND length("author_name") <= 200),
	CONSTRAINT "forum_posts_author_role_usable" CHECK ("author_role" IS NULL OR (btrim("author_role") <> '' AND length("author_role") <= 80)),
	CONSTRAINT "forum_posts_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "forum_posts_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 4000))
);--> statement-breakpoint
ALTER TABLE "forum_posts" ADD CONSTRAINT "forum_posts_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "forum_posts" ADD CONSTRAINT "forum_posts_author_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "forum_posts_country" ON "forum_posts" ("country","created_at","id");--> statement-breakpoint

CREATE TABLE "forum_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hidden_at" timestamp with time zone,
	CONSTRAINT "forum_replies_author_name_usable" CHECK ("author_name" IS NOT NULL AND btrim("author_name") <> '' AND length("author_name") <= 200),
	CONSTRAINT "forum_replies_body_usable" CHECK ("body" IS NOT NULL AND btrim("body") <> '' AND length("body") <= 2000)
);--> statement-breakpoint
ALTER TABLE "forum_replies" ADD CONSTRAINT "forum_replies_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "forum_posts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "forum_replies" ADD CONSTRAINT "forum_replies_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "forum_replies" ADD CONSTRAINT "forum_replies_author_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "forum_replies_post" ON "forum_replies" ("post_id","created_at","id");--> statement-breakpoint

CREATE TABLE "forum_likes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "forum_posts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "forum_likes" ADD CONSTRAINT "forum_likes_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_likes_once" ON "forum_likes" ("post_id","user_id");--> statement-breakpoint

/* ── 4. Freelance gigs ── */
ALTER TABLE "leads" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "engagement" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "crew" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "duration_text" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "start_text" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "skills" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "whatsapp" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "engagement" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "crew" integer;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "duration_text" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "start_text" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "skills" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "whatsapp" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "poster_kind" text;--> statement-breakpoint
ALTER TABLE "public_leads" ADD COLUMN "picture_keys" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leads','public_leads'] LOOP
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("role" IS NULL OR "role" IN ('Costume designer','Assistant designer','Wardrobe supervisor','Tailor','Cutter and pattern maker','Embroidery artist','Stylist','Dresser','Costume illustrator','Dyer and fabric artist','Milliner and accessories','Background wardrobe'))$f$, t, t || '_role_valid');
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("engagement" IS NULL OR "engagement" IN ('Per day','Per project','Contract'))$f$, t, t || '_engagement_valid');
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("crew" IS NULL OR ("crew" >= 1 AND "crew" <= 500))$f$, t, t || '_crew_range');
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("duration_text" IS NULL OR (btrim("duration_text") <> '' AND length("duration_text") <= 60))$f$, t, t || '_duration_usable');
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("start_text" IS NULL OR (btrim("start_text") <> '' AND length("start_text") <= 60))$f$, t, t || '_start_usable');
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("skills" IS NOT NULL AND cardinality("skills") <= 12)$f$, t, t || '_skills_bounded');
    -- Written with + or 00, then digits only: a WhatsApp link is built from what the poster wrote, never a guessed country.
    EXECUTE format($f$ALTER TABLE %I ADD CONSTRAINT %I CHECK ("whatsapp" IS NULL OR "whatsapp" ~ '^(\+|00)[1-9][0-9]{6,14}$')$f$, t, t || '_whatsapp_shape');
  END LOOP;
END;
$$;--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_poster_kind_valid"
  CHECK ("poster_kind" IS NULL OR "poster_kind" IN ('Production house','Studio','Ad agency','OTT originals'));--> statement-breakpoint
ALTER TABLE "public_leads" ADD CONSTRAINT "public_leads_pictures_bounded"
  CHECK ("picture_keys" IS NOT NULL AND cardinality("picture_keys") <= 2);--> statement-breakpoint

CREATE TABLE "gig_saves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"public_lead_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "gig_saves" ADD CONSTRAINT "gig_saves_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "gig_saves" ADD CONSTRAINT "gig_saves_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "gig_saves" ADD CONSTRAINT "gig_saves_public_lead_id_fk" FOREIGN KEY ("public_lead_id") REFERENCES "public_leads"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "gig_saves_once" ON "gig_saves" ("user_id","public_lead_id");--> statement-breakpoint

/* ── policies ── */
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['discussion_queries','discussion_query_replies','discussion_query_likes','discussion_mutes','forum_posts','forum_replies','forum_likes','gig_saves'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['discussion_queries','discussion_query_replies','discussion_query_likes','discussion_mutes','forum_likes','gig_saves'] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;--> statement-breakpoint
-- Every signed-in studio reads every post and reply not hidden; a reply only while its post is readable. The
-- comparison with app.current_org() matches every row and makes a contextless read RAISE (0126 explains).
CREATE POLICY "forum_posts_published" ON "forum_posts" FOR SELECT
  USING (hidden_at IS NULL AND (poster_org_id = app.current_org() OR poster_org_id <> app.current_org()));--> statement-breakpoint
CREATE POLICY "forum_replies_published" ON "forum_replies" FOR SELECT
  USING (hidden_at IS NULL AND (poster_org_id = app.current_org() OR poster_org_id <> app.current_org())
         AND EXISTS (SELECT 1 FROM forum_posts p WHERE p.id = post_id));--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "forum_posts", "forum_replies" FROM costume_app;--> statement-breakpoint

/* ── the functions ── */

-- 2. Who of this studio (and its workshop desks) used the studio in the last p_minutes (1 to 60).
CREATE OR REPLACE FUNCTION app.active_people(p_minutes integer) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT s.user_id FROM public.sessions s
  WHERE s.revoked_at IS NULL AND s.expires_at > now()
    AND s.last_seen_at >= now() - make_interval(mins => least(greatest(coalesce(p_minutes, 5), 1), 60))
    AND (EXISTS (SELECT 1 FROM public.memberships m WHERE m.user_id = s.user_id AND m.org_id = app.current_org())
         OR EXISTS (SELECT 1 FROM public.workshop_desk_claims c WHERE c.user_id = s.user_id AND c.org_id = app.current_org()))
$$;--> statement-breakpoint

-- A person's role as the forum prints it, from the role their account was made for.
CREATE OR REPLACE FUNCTION app.forum_role_of(p_persona text) RETURNS text
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE p_persona
    WHEN 'designer' THEN 'Costume designer' WHEN 'production' THEN 'Production house' WHEN 'tailor' THEN 'Tailor'
    WHEN 'freelancer' THEN 'Freelancer' WHEN 'cast' THEN 'Cast' WHEN 'crew' THEN 'Crew' WHEN 'director' THEN 'Director'
    WHEN 'student' THEN 'Student' ELSE NULL END
$$;--> statement-breakpoint

-- 3. Start a discussion in a country. 20 a day per person, counted from the rows.
CREATE OR REPLACE FUNCTION app.forum_post(p_country text, p_title text, p_body text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); v_name text; v_persona text; v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = v_user AND org_id = v_org AND role NOT IN ('guest','viewer')) THEN
    RAISE EXCEPTION 'Guests and viewers read the forum; members of a studio post.' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM forum_posts WHERE author_user_id = v_user AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'That is the limit of 20 discussions a day for one person. Try again tomorrow.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(display_name, email), persona INTO v_name, v_persona FROM users WHERE id = v_user;
  INSERT INTO forum_posts (country, poster_org_id, author_user_id, author_name, author_role, title, body)
  VALUES (p_country, v_org, v_user, left(v_name, 200), app.forum_role_of(v_persona), btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- Reply to a discussion that is on the forum. 100 a day per person.
CREATE OR REPLACE FUNCTION app.forum_reply(p_post uuid, p_body text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); v_name text; v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = v_user AND org_id = v_org AND role NOT IN ('guest','viewer')) THEN
    RAISE EXCEPTION 'Guests and viewers read the forum; members of a studio reply.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM forum_posts WHERE id = p_post AND hidden_at IS NULL) THEN
    RAISE EXCEPTION 'That discussion is not on the forum.' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT count(*) FROM forum_replies WHERE author_user_id = v_user AND created_at > now() - interval '1 day') >= 100 THEN
    RAISE EXCEPTION 'That is the limit of 100 replies a day for one person. Try again tomorrow.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(display_name, email) INTO v_name FROM users WHERE id = v_user;
  INSERT INTO forum_replies (post_id, poster_org_id, author_user_id, author_name, body)
  VALUES (p_post, v_org, v_user, left(v_name, 200), btrim(p_body))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- How many people liked each readable discussion: counts only, never who.
CREATE OR REPLACE FUNCTION app.forum_like_counts() RETURNS TABLE (post_id uuid, likes integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.post_id, count(*)::int FROM public.forum_likes l
  JOIN public.forum_posts p ON p.id = l.post_id AND p.hidden_at IS NULL
  WHERE app.current_org() IS NOT NULL
  GROUP BY l.post_id
$$;--> statement-breakpoint

-- Per forum country, how many people whose place names that country used the studio in the last p_minutes.
CREATE OR REPLACE FUNCTION app.forum_online(p_minutes integer) RETURNS TABLE (country text, online integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH seen AS (
    SELECT DISTINCT s.user_id FROM public.sessions s
    WHERE s.revoked_at IS NULL AND s.expires_at > now()
      AND s.last_seen_at >= now() - make_interval(mins => least(greatest(coalesce(p_minutes, 5), 1), 60))
  ), placed AS (
    SELECT CASE lower(btrim(u.country))
      WHEN 'india' THEN 'IN' WHEN 'in' THEN 'IN'
      WHEN 'united states' THEN 'US' WHEN 'united states of america' THEN 'US' WHEN 'usa' THEN 'US' WHEN 'us' THEN 'US'
      WHEN 'united kingdom' THEN 'GB' WHEN 'uk' THEN 'GB' WHEN 'great britain' THEN 'GB' WHEN 'england' THEN 'GB' WHEN 'gb' THEN 'GB'
      WHEN 'france' THEN 'FR' WHEN 'fr' THEN 'FR' WHEN 'italy' THEN 'IT' WHEN 'it' THEN 'IT' WHEN 'japan' THEN 'JP' WHEN 'jp' THEN 'JP'
      WHEN 'united arab emirates' THEN 'AE' WHEN 'uae' THEN 'AE' WHEN 'ae' THEN 'AE' WHEN 'germany' THEN 'DE' WHEN 'de' THEN 'DE'
      WHEN 'spain' THEN 'ES' WHEN 'es' THEN 'ES' WHEN 'nigeria' THEN 'NG' WHEN 'ng' THEN 'NG'
      WHEN 'south korea' THEN 'KR' WHEN 'korea' THEN 'KR' WHEN 'republic of korea' THEN 'KR' WHEN 'kr' THEN 'KR'
      ELSE NULL END AS country
    FROM public.users u JOIN seen ON seen.user_id = u.id
    WHERE u.country IS NOT NULL AND app.current_org() IS NOT NULL
  )
  SELECT country, count(*)::int FROM placed WHERE country IS NOT NULL GROUP BY country
$$;--> statement-breakpoint

-- 4. Publish a lead: 0126's copy, with what a crew requirement adds — its poster's kind and up to two pictures.
CREATE OR REPLACE FUNCTION app.publish_lead(p_lead uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l leads; v_id uuid; v_kind text; v_keys text[];
BEGIN
  SELECT * INTO l FROM leads WHERE id = p_lead AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That lead is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  SELECT house_type INTO v_kind FROM orgs WHERE id = l.org_id;
  SELECT coalesce(array_agg(k ORDER BY pos, pid), '{}'::text[]) INTO v_keys FROM (
    SELECT o.storage_key AS k, p.position AS pos, p.id AS pid FROM lead_pictures p
    JOIN org_files o ON o.id = p.file_id AND o.org_id = p.org_id
    WHERE p.lead_id = l.id ORDER BY p.position, p.id LIMIT 2) x;
  INSERT INTO public_leads (lead_id, poster_org_id, poster_name, title, category, budget_text, needed_by, place, brief, needs, deliverables, status,
      role, engagement, crew, duration_text, start_text, skills, whatsapp, poster_kind, picture_keys)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.category, l.budget_text, l.needed_by, l.place, l.brief, l.needs, l.deliverables, l.status,
      l.role, l.engagement, l.crew, l.duration_text, l.start_text, l.skills, l.whatsapp, v_kind, v_keys)
  ON CONFLICT (lead_id) DO UPDATE SET title = excluded.title, category = excluded.category, budget_text = excluded.budget_text,
    needed_by = excluded.needed_by, place = excluded.place, brief = excluded.brief, needs = excluded.needs,
    deliverables = excluded.deliverables, status = excluded.status, poster_name = excluded.poster_name,
    role = excluded.role, engagement = excluded.engagement, crew = excluded.crew, duration_text = excluded.duration_text,
    start_text = excluded.start_text, skills = excluded.skills, whatsapp = excluded.whatsapp, poster_kind = excluded.poster_kind,
    picture_keys = excluded.picture_keys, updated_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- Whether a published portfolio's freelancer passed the platform's identity check (0165's KYC). A yes or no; never a document.
CREATE OR REPLACE FUNCTION app.portfolio_kyc(p_ids uuid[]) RETURNS TABLE (public_portfolio_id uuid, verified boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.id, u.kyc_status = 'verified' FROM public.public_portfolios p JOIN public.users u ON u.id = p.user_id
  WHERE p.id = ANY(p_ids) AND p.hidden_at IS NULL AND app.current_org() IS NOT NULL
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.active_people(integer), app.forum_post(text, text, text), app.forum_reply(uuid, text),
  app.forum_like_counts(), app.forum_online(integer), app.portfolio_kyc(uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.active_people(integer), app.forum_post(text, text, text), app.forum_reply(uuid, text),
  app.forum_like_counts(), app.forum_online(integer), app.portfolio_kyc(uuid[]) TO costume_app;
