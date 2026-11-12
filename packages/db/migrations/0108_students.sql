-- 0108 · The Students workspace: assignments and submissions, community,
-- fashion laws, chat threads with read marks, student libraries, and two
-- optional profile fields.
--
-- ── assignments and assignment_submissions ──
--
-- Any member may set an assignment. A draft (`published_at` NULL) is visible
-- only to its author — enforced by the API on every read, since RLS scopes the
-- org and not the author. One submission per student per assignment. A
-- submitted or graded submission says when; a graded one says what and by whom.
--
-- ── community ──
--
-- Groups with members, posts (in a group or not; showcase / question /
-- discussion; an optional whole-or-none image), comments, and one reaction per
-- person per post. Counts are computed on read, never stored.
--
-- ── law_articles ──
--
-- A title, a jurisdiction, topics from a closed set, a year, and an OFFICIAL
-- https source that is required. The summary is optional and written by a
-- person; the seed writes none, and the screen says "No summary yet".
--
-- ── message_threads: `assignment` and `direct` kinds; message_reads ──
--
-- An assignment thread is about one submission (feedback). A direct thread is
-- between two members, stored low-id first so a pair has one thread. Every
-- kind's subject columns are exactly its own. `message_reads` keeps each
-- person's last read time per thread, from which unread counts are computed.
--
-- ── library_items: `print` and `style`, owned by the student ──
--
-- Technique, era and region as written. `shared` marks a row the student
-- shared to the class; unshared rows are read only by their author.
--
-- ── member_profiles: school and programme, optional ──
--
-- Per member of an org. Not on `users`: the app role may not update `users`
-- (0041 revoked it), and a person's school is about their membership here.
CREATE TABLE "member_profiles" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"school" text,
	"programme" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_profiles_pk" PRIMARY KEY ("org_id", "user_id"),
	CONSTRAINT "member_profiles_school_usable" CHECK ("school" IS NULL OR (btrim("school") <> '' AND length("school") <= 120)),
	CONSTRAINT "member_profiles_programme_usable" CHECK ("programme" IS NULL OR (btrim("programme") <> '' AND length("programme") <= 120))
);--> statement-breakpoint
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "member_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "member_profiles_org_isolation" ON "member_profiles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text,
	"subject" text,
	"marks" integer,
	"due_on" date,
	"published_at" timestamp with time zone,
	"project_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignments_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "assignments_instructions_usable" CHECK ("instructions" IS NULL OR (btrim("instructions") <> '' AND length("instructions") <= 8000)),
	CONSTRAINT "assignments_subject_usable" CHECK ("subject" IS NULL OR (btrim("subject") <> '' AND length("subject") <= 80)),
	CONSTRAINT "assignments_marks_positive" CHECK ("marks" IS NULL OR ("marks" > 0 AND "marks" <= 1000))
);--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "assignment_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"project_id" uuid,
	"file_storage_key" text,
	"file_sha256" text,
	"file_media_type" text,
	"file_byte_size" integer,
	"file_name" text,
	"submitted_at" timestamp with time zone,
	"grade" text,
	"feedback" text,
	"graded_by" uuid,
	"graded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_submissions_status_valid" CHECK ("status" IN ('in_progress','submitted','graded')),
	CONSTRAINT "assignment_submissions_submitted_is_dated" CHECK ("status" = 'in_progress' OR "submitted_at" IS NOT NULL),
	CONSTRAINT "assignment_submissions_graded_is_whole" CHECK (
	  ("status" <> 'graded' AND "grade" IS NULL AND "graded_by" IS NULL AND "graded_at" IS NULL)
	  OR ("status" = 'graded' AND "grade" IS NOT NULL AND "graded_by" IS NOT NULL AND "graded_at" IS NOT NULL)
	),
	CONSTRAINT "assignment_submissions_grade_usable" CHECK ("grade" IS NULL OR (btrim("grade") <> '' AND length("grade") <= 20)),
	CONSTRAINT "assignment_submissions_feedback_usable" CHECK ("feedback" IS NULL OR (btrim("feedback") <> '' AND length("feedback") <= 4000)),
	CONSTRAINT "assignment_submissions_file_is_whole" CHECK (
	  ("file_storage_key" IS NULL AND "file_sha256" IS NULL AND "file_media_type" IS NULL AND "file_byte_size" IS NULL AND "file_name" IS NULL)
	  OR ("file_storage_key" IS NOT NULL AND "file_sha256" IS NOT NULL AND "file_media_type" IS NOT NULL AND "file_byte_size" IS NOT NULL AND "file_name" IS NOT NULL
	      AND "file_sha256" ~ '^[0-9a-f]{64}$' AND "file_byte_size" > 0
	      AND "file_media_type" IN ('application/pdf','image/png','image/jpeg','image/webp'))
	)
);--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_assignment_fk" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_student_fk" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_project_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "assignment_submissions_graded_by_fk" FOREIGN KEY ("graded_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_submissions_one_each" ON "assignment_submissions" ("assignment_id", "student_id");--> statement-breakpoint
CREATE TABLE "community_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_groups_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "community_groups_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 500))
);--> statement-breakpoint
ALTER TABLE "community_groups" ADD CONSTRAINT "community_groups_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "community_groups" ADD CONSTRAINT "community_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "community_groups_name_once" ON "community_groups" ("org_id", lower(btrim("name")));--> statement-breakpoint
CREATE TABLE "group_members" (
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_members_pk" PRIMARY KEY ("group_id", "user_id")
);--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_fk" FOREIGN KEY ("group_id") REFERENCES "community_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE TABLE "community_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid,
	"kind" text DEFAULT 'discussion' NOT NULL,
	"body" text NOT NULL,
	"image_storage_key" text,
	"image_sha256" text,
	"image_media_type" text,
	"image_byte_size" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "community_posts_kind_valid" CHECK ("kind" IN ('showcase','question','discussion')),
	CONSTRAINT "community_posts_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 4000),
	CONSTRAINT "community_posts_image_is_whole" CHECK (
	  ("image_storage_key" IS NULL AND "image_sha256" IS NULL AND "image_media_type" IS NULL AND "image_byte_size" IS NULL)
	  OR ("image_storage_key" IS NOT NULL AND "image_sha256" IS NOT NULL AND "image_media_type" IS NOT NULL AND "image_byte_size" IS NOT NULL
	      AND "image_sha256" ~ '^[0-9a-f]{64}$' AND "image_byte_size" > 0)
	)
);--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_group_fk" FOREIGN KEY ("group_id") REFERENCES "community_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "community_posts" ADD CONSTRAINT "community_posts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "community_posts_feed_idx" ON "community_posts" ("org_id", "created_at");--> statement-breakpoint
CREATE TABLE "post_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_comments_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 2000)
);--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_post_fk" FOREIGN KEY ("post_id") REFERENCES "community_posts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "post_reactions" (
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "post_reactions_pk" PRIMARY KEY ("post_id", "user_id")
);--> statement-breakpoint
ALTER TABLE "post_reactions" ADD CONSTRAINT "post_reactions_post_fk" FOREIGN KEY ("post_id") REFERENCES "community_posts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "post_reactions" ADD CONSTRAINT "post_reactions_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "post_reactions" ADD CONSTRAINT "post_reactions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE TABLE "law_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"jurisdiction" text NOT NULL,
	"topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"year" integer,
	"summary" text,
	"source_url" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "law_articles_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "law_articles_jurisdiction_valid" CHECK ("jurisdiction" IN ('india','international','eu','usa','uk','france','other')),
	CONSTRAINT "law_articles_topics_valid" CHECK ("topics" <@ ARRAY['ip','labor','trade','sustainability','labelling','heritage']::text[]),
	CONSTRAINT "law_articles_year_in_range" CHECK ("year" IS NULL OR ("year" BETWEEN 1700 AND 2100)),
	CONSTRAINT "law_articles_summary_usable" CHECK ("summary" IS NULL OR (btrim("summary") <> '' AND length("summary") <= 4000)),
	CONSTRAINT "law_articles_source_is_https" CHECK ("source_url" ~ '^https://[^[:space:]]+$' AND length("source_url") <= 500)
);--> statement-breakpoint
ALTER TABLE "law_articles" ADD CONSTRAINT "law_articles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "law_articles" ADD CONSTRAINT "law_articles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "message_threads" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "message_threads" ADD COLUMN "direct_a" uuid;--> statement-breakpoint
ALTER TABLE "message_threads" ADD COLUMN "direct_b" uuid;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_submission_fk" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_direct_a_fk" FOREIGN KEY ("direct_a") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_direct_b_fk" FOREIGN KEY ("direct_b") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_threads" DROP CONSTRAINT "message_threads_kind_valid";--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_kind_valid" CHECK ("kind" IN ('vendor','group','assignment','direct'));--> statement-breakpoint
ALTER TABLE "message_threads" DROP CONSTRAINT "message_threads_subject_matches_kind";--> statement-breakpoint
-- Every arm reads the NOT NULL kind and total IS [NOT] NULL leaves; direct_a < direct_b only once both are known.
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_subject_matches_kind" CHECK (
  ("kind" = 'vendor' AND "vendor_id" IS NOT NULL AND "submission_id" IS NULL AND "direct_a" IS NULL AND "direct_b" IS NULL)
  OR ("kind" = 'group' AND "vendor_id" IS NULL AND "submission_id" IS NULL AND "direct_a" IS NULL AND "direct_b" IS NULL)
  OR ("kind" = 'assignment' AND "vendor_id" IS NULL AND "submission_id" IS NOT NULL AND "direct_a" IS NULL AND "direct_b" IS NULL)
  OR ("kind" = 'direct' AND "vendor_id" IS NULL AND "submission_id" IS NULL AND "direct_a" IS NOT NULL AND "direct_b" IS NOT NULL AND "direct_a" < "direct_b")
);--> statement-breakpoint
CREATE UNIQUE INDEX "message_threads_direct_once" ON "message_threads" ("org_id", "direct_a", "direct_b") WHERE "kind" = 'direct';--> statement-breakpoint
CREATE UNIQUE INDEX "message_threads_submission_once" ON "message_threads" ("submission_id") WHERE "kind" = 'assignment';--> statement-breakpoint
CREATE TABLE "message_reads" (
	"thread_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_reads_pk" PRIMARY KEY ("thread_id", "user_id")
);--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_thread_fk" FOREIGN KEY ("thread_id") REFERENCES "message_threads"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "technique" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "era" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "shared" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref','closet','m2m','styling','hair_makeup','print','style'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_study_fields_usable" CHECK (
  ("technique" IS NULL OR (btrim("technique") <> '' AND length("technique") <= 80))
  AND ("era" IS NULL OR (btrim("era") <> '' AND length("era") <= 80))
  AND ("region" IS NULL OR (btrim("region") <> '' AND length("region") <= 80))
);--> statement-breakpoint
ALTER TABLE "assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assignments_org_isolation" ON "assignments" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "assignment_submissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignment_submissions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assignment_submissions_org_isolation" ON "assignment_submissions" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "community_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "community_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "community_groups_org_isolation" ON "community_groups" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "group_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "group_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "group_members_org_isolation" ON "group_members" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "community_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "community_posts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "community_posts_org_isolation" ON "community_posts" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "post_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "post_comments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "post_comments_org_isolation" ON "post_comments" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "post_reactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "post_reactions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "post_reactions_org_isolation" ON "post_reactions" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "law_articles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "law_articles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "law_articles_org_isolation" ON "law_articles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "message_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "message_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "message_reads_org_isolation" ON "message_reads" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
