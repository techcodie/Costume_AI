-- 0191 · A STUDENT'S REGISTRATION WITH THEIR STUDIO, AND ITS APPROVAL (sir's
-- 10 December Studio file, "Register as Student": Work profile, Verification,
-- Review & send, then "Sent for approval").
--
-- ── ONE REGISTRATION PER STUDENT PER STUDIO ──
--
-- What the student said about their studies — institute, course, year of
-- study, the teacher who mentors them (a member of the studio, optional, as
-- sir's form has it), interests and goals from his two chip lists, an optional
-- portfolio link — their student ID or admission letter, and whether they are
-- 18 or older. Under 18, a guardian's name, an email or a phone, and the
-- moment the consent was ticked are REQUIRED, and the table refuses the row
-- without them (`guardian_when_minor`), whatever the API does.
--
-- ── PENDING UNTIL A PERSON DECIDES ──
--
-- A registration is `pending` until the studio's owner or the named teacher
-- approves it, or declines it with a reason the student reads. Nothing approves
-- by itself: a decision names who made it and when (`decision_whole`), and the
-- student can never be the one who decided (`not_self_decided`). A declined
-- registration can be corrected and sent again, which makes it pending anew.
--
-- ── THE ID FILE IS PRIVATE, AND RLS SAYS SO ──
--
-- The file is stored under the student's own key in the studio
-- (`student-ids/<org>/<student>/<sha256>`, never under a production, where the
-- studio's file routes could reach it), and the key is only on this row. The
-- row's ONE policy admits the student, the teacher they named and the
-- studio's owners — nobody else in the studio reads it, its guardian details
-- or its file key. The acting user is `app.actor()` (0126), set by the API
-- once the membership is real.
--
-- Every NOT NULL column a CHECK reads says IS NOT NULL first, and every
-- nullable one opens on its NULL case, so no CHECK is satisfied by UNKNOWN.
CREATE TABLE "student_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"institute" text NOT NULL,
	"course" text NOT NULL,
	"year_of_study" text NOT NULL,
	"mentor_id" uuid,
	"interests" text[] NOT NULL,
	"goals" text[] NOT NULL,
	"portfolio_url" text,
	"id_file_storage_key" text NOT NULL,
	"id_file_sha256" text NOT NULL,
	"id_file_media_type" text NOT NULL,
	"id_file_byte_size" integer NOT NULL,
	"id_file_name" text NOT NULL,
	"adult" boolean NOT NULL,
	"guardian_name" text,
	"guardian_email" text,
	"guardian_phone" text,
	"guardian_consent_at" timestamp with time zone,
	"status" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_registrations_institute_usable" CHECK ("institute" IS NOT NULL AND btrim("institute") <> '' AND length("institute") <= 120),
	CONSTRAINT "student_registrations_course_usable" CHECK ("course" IS NOT NULL AND btrim("course") <> '' AND length("course") <= 120),
	-- Sir's "Year of study" select, word for word.
	CONSTRAINT "student_registrations_year_valid" CHECK ("year_of_study" IS NOT NULL AND "year_of_study" IN ('1st', '2nd', '3rd', '4th', 'Postgraduate')),
	-- Sir's "Interests" chips: at least one, each from his list, none NULL (a NULL element would not be refused by <@ alone).
	CONSTRAINT "student_registrations_interests_valid" CHECK ("interests" IS NOT NULL AND cardinality("interests") >= 1
	  AND array_position("interests", NULL) IS NULL
	  AND "interests" <@ ARRAY['Period costume', 'Fashion', 'Film', 'Theatre', 'Pattern making', 'Illustration', 'Textiles']::text[]),
	-- Sir's "What do you want from the studio?" chips, the same way.
	CONSTRAINT "student_registrations_goals_valid" CHECK ("goals" IS NOT NULL AND cardinality("goals") >= 1
	  AND array_position("goals", NULL) IS NULL
	  AND "goals" <@ ARRAY['Learn', 'Build a portfolio', 'Find an internship', 'Join the community']::text[]),
	CONSTRAINT "student_registrations_portfolio_usable" CHECK ("portfolio_url" IS NULL OR ("portfolio_url" ~ '^https?://[^[:space:]]+$' AND length("portfolio_url") <= 500)),
	-- The key is the student's own, in this studio, named by the file's hash — so a row cannot point at another person's object.
	CONSTRAINT "student_registrations_id_file_key_shape" CHECK ("id_file_storage_key" IS NOT NULL AND "id_file_sha256" IS NOT NULL
	  AND "org_id" IS NOT NULL AND "student_id" IS NOT NULL
	  AND "id_file_sha256" ~ '^[0-9a-f]{64}$'
	  AND "id_file_storage_key" = 'student-ids/' || "org_id"::text || '/' || "student_id"::text || '/' || "id_file_sha256"),
	CONSTRAINT "student_registrations_id_file_type_valid" CHECK ("id_file_media_type" IS NOT NULL
	  AND "id_file_media_type" IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
	CONSTRAINT "student_registrations_id_file_size_valid" CHECK ("id_file_byte_size" IS NOT NULL AND "id_file_byte_size" > 0 AND "id_file_byte_size" <= 5242880),
	CONSTRAINT "student_registrations_id_file_name_usable" CHECK ("id_file_name" IS NOT NULL AND btrim("id_file_name") <> '' AND length("id_file_name") <= 200),
	-- 18 or older: no guardian details at all. Under 18: a guardian's name, an email or a phone, and when consent was given.
	CONSTRAINT "student_registrations_guardian_when_minor" CHECK (
	  ("adult" IS NOT NULL AND "adult" AND "guardian_name" IS NULL AND "guardian_email" IS NULL AND "guardian_phone" IS NULL AND "guardian_consent_at" IS NULL)
	  OR ("adult" IS NOT NULL AND NOT "adult"
	      AND "guardian_name" IS NOT NULL AND btrim("guardian_name") <> '' AND length("guardian_name") <= 120
	      AND ("guardian_email" IS NOT NULL OR "guardian_phone" IS NOT NULL)
	      AND "guardian_consent_at" IS NOT NULL)
	),
	CONSTRAINT "student_registrations_guardian_email_shape" CHECK ("guardian_email" IS NULL
	  OR ("guardian_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("guardian_email") <= 200)),
	-- The same shape as users_phone_usable (0165).
	CONSTRAINT "student_registrations_guardian_phone_shape" CHECK ("guardian_phone" IS NULL OR "guardian_phone" ~ '^\+?[0-9][0-9 ()-]{5,22}$'),
	-- The three states, and nothing else: pending names no decision; a decision names who and when; only a declined
	-- one carries a reason, and must. A status outside the three matches no arm, so it is refused here too.
	CONSTRAINT "student_registrations_decision_whole" CHECK (
	  ("status" IS NOT NULL AND "status" = 'pending' AND "decided_by" IS NULL AND "decided_at" IS NULL AND "decline_reason" IS NULL)
	  OR ("status" IS NOT NULL AND "status" = 'approved' AND "decided_by" IS NOT NULL AND "decided_at" IS NOT NULL AND "decline_reason" IS NULL)
	  OR ("status" IS NOT NULL AND "status" = 'declined' AND "decided_by" IS NOT NULL AND "decided_at" IS NOT NULL
	      AND "decline_reason" IS NOT NULL AND btrim("decline_reason") <> '' AND length("decline_reason") <= 1000)
	),
	CONSTRAINT "student_registrations_not_self_decided" CHECK ("decided_by" IS NULL OR ("student_id" IS NOT NULL AND "decided_by" <> "student_id")),
	CONSTRAINT "student_registrations_not_own_mentor" CHECK ("mentor_id" IS NULL OR ("student_id" IS NOT NULL AND "mentor_id" <> "student_id"))
);--> statement-breakpoint
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_student_fk" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
-- A teacher who leaves the platform leaves the registration to the studio's owner.
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_mentor_fk" FOREIGN KEY ("mentor_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "student_registrations" ADD CONSTRAINT "student_registrations_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "student_registrations_one_each" ON "student_registrations" ("org_id", "student_id");--> statement-breakpoint
CREATE INDEX "student_registrations_queue_idx" ON "student_registrations" ("org_id", "status", "submitted_at");--> statement-breakpoint
ALTER TABLE "student_registrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "student_registrations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- The studio's own rows, and of those only the student's, their named teacher's, and every one for the studio's owners.
-- org_id = app.current_org() comes first, so a contextless read raises "no organisation context is set" like every table.
CREATE POLICY "student_registrations_parties" ON "student_registrations" FOR ALL
  USING (org_id = app.current_org() AND (
    student_id = app.actor() OR mentor_id = app.actor()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = app.current_org() AND m.user_id = app.actor() AND m.role = 'owner')))
  WITH CHECK (org_id = app.current_org() AND (
    student_id = app.actor() OR mentor_id = app.actor()
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = app.current_org() AND m.user_id = app.actor() AND m.role = 'owner')));--> statement-breakpoint

-- ── A CLASS JOIN LINK: HOW A STUDENT COMES INTO THEIR TEACHER'S STUDIO ──
--
-- A student who signs up gets a studio of their own, where nobody but them
-- could approve a registration. So a studio's team (an owner, admin or
-- designer: the people who teach there) makes ONE live link at a time and
-- gives it to the class. The link is 32 random bytes, kept here only as its
-- SHA-256, as an invitation is (0123); it works for 30 days at most
-- (`expiry_valid`), and can be revoked or replaced (`revoked_whole`). At most
-- one unrevoked link per studio (`student_join_links_one_live`), so replacing
-- one is revoke-then-make in a single transaction.
--
-- A signed-in STUDENT account that opens it joins the studio as a `viewer` —
-- the least role that still reaches the Students workspace and its
-- registration (a `guest` is confined to the routes of auth/guests.ts, which
-- name none of them) — through `app.student_join`, which refuses every other
-- account type, an expired link and a revoked one, each with its own answer.
CREATE TABLE "student_join_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	CONSTRAINT "student_join_links_token_hash_shape" CHECK ("token_hash" IS NOT NULL AND "token_hash" ~ '^[0-9a-f]{64}$'),
	-- After it was made, and no more than 30 days after.
	CONSTRAINT "student_join_links_expiry_valid" CHECK ("expires_at" IS NOT NULL AND "created_at" IS NOT NULL
	  AND "expires_at" > "created_at" AND "expires_at" <= "created_at" + interval '30 days'),
	-- Revoked names who and when, together, and not before it was made; live names neither.
	CONSTRAINT "student_join_links_revoked_whole" CHECK (("revoked_at" IS NULL AND "revoked_by" IS NULL)
	  OR ("revoked_at" IS NOT NULL AND "revoked_by" IS NOT NULL AND "created_at" IS NOT NULL AND "revoked_at" >= "created_at"))
);--> statement-breakpoint
ALTER TABLE "student_join_links" ADD CONSTRAINT "student_join_links_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "student_join_links" ADD CONSTRAINT "student_join_links_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "student_join_links" ADD CONSTRAINT "student_join_links_revoked_by_fk" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "student_join_links_token_hash" ON "student_join_links" ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "student_join_links_one_live" ON "student_join_links" ("org_id") WHERE "revoked_at" IS NULL;--> statement-breakpoint
ALTER TABLE "student_join_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "student_join_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- The studio's own links, for the people who teach there: its owners, admins and designers. A student (a viewer)
-- and a guest read none. org_id = app.current_org() first, so a contextless read raises like every table.
CREATE POLICY "student_join_links_teachers" ON "student_join_links" FOR ALL
  USING (org_id = app.current_org() AND EXISTS (SELECT 1 FROM memberships m
    WHERE m.org_id = app.current_org() AND m.user_id = app.actor() AND m.role IN ('owner', 'admin', 'designer')))
  WITH CHECK (org_id = app.current_org() AND EXISTS (SELECT 1 FROM memberships m
    WHERE m.org_id = app.current_org() AND m.user_id = app.actor() AND m.role IN ('owner', 'admin', 'designer')));--> statement-breakpoint
-- A link by its token, for the signed-in person holding it: the studio's name, who made the link, until when, its
-- state, and the holder's own account type and role there (so the page can say what opening it would do).
CREATE OR REPLACE FUNCTION app.student_join_link_by_token(p_token_hash text, p_user uuid) RETURNS TABLE (
  org_id uuid, org_name text, made_by text, expires_at timestamptz, state text, persona text, member_role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT l.org_id, o.name, coalesce(nullif(btrim(u.display_name), ''), u.email), l.expires_at,
    CASE WHEN l.revoked_at IS NOT NULL THEN 'revoked' WHEN l.expires_at <= now() THEN 'expired' ELSE 'open' END,
    (SELECT p.persona FROM public.users p WHERE p.id = p_user),
    (SELECT m.role FROM public.memberships m WHERE m.org_id = l.org_id AND m.user_id = p_user)
  FROM public.student_join_links l JOIN public.orgs o ON o.id = l.org_id JOIN public.users u ON u.id = l.created_by
  WHERE l.token_hash = p_token_hash
$$;--> statement-breakpoint
-- Join through a link. One outcome, always: unknown | revoked | expired | not_student | joined | already_member.
-- A guest of the studio (invited to one production) becomes a viewer: the link is the team's word that a student
-- belongs in the whole studio. Any other membership is left exactly as it is.
CREATE OR REPLACE FUNCTION app.student_join(p_token_hash text, p_user uuid) RETURNS TABLE (org_id uuid, outcome text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE l public.student_join_links%ROWTYPE; v_persona text; v_role text;
BEGIN
  SELECT * INTO l FROM public.student_join_links j WHERE j.token_hash = p_token_hash FOR SHARE;
  IF NOT FOUND THEN org_id := NULL; outcome := 'unknown'; RETURN NEXT; RETURN; END IF;
  org_id := l.org_id;
  IF l.revoked_at IS NOT NULL THEN outcome := 'revoked'; RETURN NEXT; RETURN; END IF;
  IF l.expires_at <= now() THEN outcome := 'expired'; RETURN NEXT; RETURN; END IF;
  SELECT u.persona INTO v_persona FROM public.users u WHERE u.id = p_user AND u.disabled_at IS NULL;
  IF v_persona IS DISTINCT FROM 'student' THEN outcome := 'not_student'; RETURN NEXT; RETURN; END IF;
  SELECT m.role INTO v_role FROM public.memberships m WHERE m.org_id = l.org_id AND m.user_id = p_user FOR UPDATE;
  IF v_role IS NULL THEN
    INSERT INTO public.memberships AS m (org_id, user_id, role) VALUES (l.org_id, p_user, 'viewer')
      ON CONFLICT (org_id, user_id) DO NOTHING;
    outcome := 'joined';
  ELSIF v_role = 'guest' THEN
    UPDATE public.memberships m SET role = 'viewer' WHERE m.org_id = l.org_id AND m.user_id = p_user;
    outcome := 'joined';
  ELSE
    outcome := 'already_member';
  END IF;
  RETURN NEXT;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.student_join_link_by_token(text, uuid), app.student_join(text, uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.student_join_link_by_token(text, uuid), app.student_join(text, uuid) TO costume_app;
--> statement-breakpoint
-- ── the studio switcher ──
--
-- A sign-in opens on the person's home studio (app.auth_home_org: owner first), so a student who joined a class
-- through a link is back in their own studio after the next sign-in. The switcher lists every studio they belong
-- to, and switching mints a session in the chosen one. Memberships are read one studio at a time under RLS, so
-- the list across studios is this function's: the acting user's own memberships, each studio's id, its name and
-- their role there — nothing else about any of them. It takes no user argument: it answers only for the acting
-- user (app.actor() raises when none is set), so no caller can ask about somebody else's studios.
CREATE OR REPLACE FUNCTION app.my_studios() RETURNS TABLE (org_id uuid, org_name text, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.id, o.name, m.role FROM public.memberships m JOIN public.orgs o ON o.id = m.org_id
  WHERE m.user_id = app.actor()
  ORDER BY o.name, o.id
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.my_studios() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.my_studios() TO costume_app;
