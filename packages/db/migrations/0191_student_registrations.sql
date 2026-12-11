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
    OR EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = app.current_org() AND m.user_id = app.actor() AND m.role = 'owner')));
