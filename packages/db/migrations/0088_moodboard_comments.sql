-- TEAM COMMENTS ON MOODBOARD REFERENCES — threads, their comments, and who
-- has read what. packages/db is Ritik's; proposed for his review.
--
-- ── A THREAD IS ANCHORED, AND THE ANCHOR SAYS WHAT KIND IT IS ──
--
-- `anchor_kind` is one of four, and exactly the columns that kind needs are
-- set — the same discriminated shape `moodboards_subject_matches_kind` uses:
--
--   image  nothing else: the thread is about the picture as a whole
--   pin    `pin_label_snapshot` (the pin's label when the thread started);
--          `annotation_id` names the pin, and goes NULL if the pin is deleted
--          (ON DELETE SET NULL), so the thread outlives its pin and can say
--          "Pin removed - Collar"
--   point  `point_x`, `point_y`, 0..1 of the image's own box
--   edit   `edit_id` (an AI version); optionally a point on it
--
-- A thread is on ONE image — the front or the back it was started on.
--
-- ── RESOLVED IS A FACT WITH AN AUTHOR ──
--
-- `resolved_by` and `resolved_at` are set exactly when `status` is
-- 'resolved', so "resolved, by nobody" and "open, resolved yesterday" cannot
-- be written.
--
-- ── A DELETED COMMENT KEEPS ITS PLACE AND LOSES ITS WORDS ──
--
-- Deleting sets `deleted_at` and empties `body` in the same write; the CHECK
-- refuses a deleted row that still holds text, so "deleted" cannot mean
-- "hidden". The row stays so a reply's context ("Comment removed") survives.
--
-- ── MENTIONS ──
--
-- Stored inside the body as `@[user:<uuid>]`, so a renamed teammate still
-- resolves. The API refuses a token for anyone not in the org.
--
-- ── READS ──
--
-- One row per (user, image): the last time that person opened the comments.
-- Unread is computed from it, never stored.
--
-- Every CHECK decides NULL first. numeric(7,6) rounds to six decimals and does
-- not bound the range; the range CHECKs do.

CREATE TABLE "moodboard_comment_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"moodboard_image_id" uuid NOT NULL,
	"anchor_kind" text NOT NULL,
	"annotation_id" uuid,
	"pin_label_snapshot" text,
	"point_x" numeric(7, 6),
	"point_y" numeric(7, 6),
	"edit_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moodboard_comment_threads_anchor_kind_valid" CHECK ("anchor_kind" in ('image', 'pin', 'point', 'edit')),
	-- TOTAL BY CONSTRUCTION: `anchor_kind` is NOT NULL and every other leaf is
	-- an `is null` / `is not null` test, so the expression is TRUE or FALSE.
	CONSTRAINT "moodboard_comment_threads_anchor_matches_kind" CHECK (
	  (
	    "anchor_kind" = 'image' and "annotation_id" is null and "pin_label_snapshot" is null
	    and "point_x" is null and "point_y" is null and "edit_id" is null
	  ) or (
	    "anchor_kind" = 'pin' and "pin_label_snapshot" is not null
	    and "point_x" is null and "point_y" is null and "edit_id" is null
	  ) or (
	    "anchor_kind" = 'point' and "annotation_id" is null and "pin_label_snapshot" is null
	    and "point_x" is not null and "point_y" is not null and "edit_id" is null
	  ) or (
	    "anchor_kind" = 'edit' and "edit_id" is not null
	    and "annotation_id" is null and "pin_label_snapshot" is null
	  )
	),
	CONSTRAINT "moodboard_comment_threads_point_pair" CHECK (("point_x" is null) = ("point_y" is null)),
	CONSTRAINT "moodboard_comment_threads_point_x_range" CHECK ("point_x" is null or ("point_x" >= 0 and "point_x" <= 1)),
	CONSTRAINT "moodboard_comment_threads_point_y_range" CHECK ("point_y" is null or ("point_y" >= 0 and "point_y" <= 1)),
	CONSTRAINT "moodboard_comment_threads_snapshot_shape" CHECK (
	  "pin_label_snapshot" is null or length(btrim("pin_label_snapshot")) between 1 and 120
	),
	CONSTRAINT "moodboard_comment_threads_status_valid" CHECK ("status" in ('open', 'resolved')),
	-- Two rules, so each refuses only its own row: resolved exactly when a
	-- resolver is named (status NOT NULL, so both sides are total), and the
	-- resolver and the time come together.
	CONSTRAINT "moodboard_comment_threads_resolution_matches_status" CHECK (
	  ("status" = 'resolved') = ("resolved_by" is not null)
	),
	CONSTRAINT "moodboard_comment_threads_resolved_pair" CHECK (("resolved_by" is null) = ("resolved_at" is null))
);--> statement-breakpoint

ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_image_id_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "public"."moodboard_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_annotation_id_fk"
  FOREIGN KEY ("annotation_id") REFERENCES "public"."moodboard_image_annotations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_edit_id_fk"
  FOREIGN KEY ("edit_id") REFERENCES "public"."moodboard_image_edits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_resolved_by_users_id_fk"
  FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" ADD CONSTRAINT "moodboard_comment_threads_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_comment_threads_org_idx" ON "moodboard_comment_threads" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "moodboard_comment_threads_image_idx" ON "moodboard_comment_threads" USING btree ("moodboard_image_id");--> statement-breakpoint
CREATE INDEX "moodboard_comment_threads_annotation_idx" ON "moodboard_comment_threads" USING btree ("annotation_id");--> statement-breakpoint

ALTER TABLE "moodboard_comment_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_comment_threads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_comment_threads_org_isolation" ON "moodboard_comment_threads";--> statement-breakpoint
CREATE POLICY "moodboard_comment_threads_org_isolation" ON "moodboard_comment_threads" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "moodboard_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	-- `deleted_at` decides which arm applies; both arms are total.
	CONSTRAINT "moodboard_comments_body_matches_deleted" CHECK (
	  ("deleted_at" is null and length(btrim("body")) between 1 and 4000)
	  or ("deleted_at" is not null and "body" = '')
	)
);--> statement-breakpoint

ALTER TABLE "moodboard_comments" ADD CONSTRAINT "moodboard_comments_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comments" ADD CONSTRAINT "moodboard_comments_thread_id_fk"
  FOREIGN KEY ("thread_id") REFERENCES "public"."moodboard_comment_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comments" ADD CONSTRAINT "moodboard_comments_author_id_users_id_fk"
  FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_comments_org_idx" ON "moodboard_comments" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "moodboard_comments_thread_idx" ON "moodboard_comments" USING btree ("thread_id", "created_at");--> statement-breakpoint

ALTER TABLE "moodboard_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_comments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_comments_org_isolation" ON "moodboard_comments";--> statement-breakpoint
CREATE POLICY "moodboard_comments_org_isolation" ON "moodboard_comments" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "moodboard_comment_reads" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"moodboard_image_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moodboard_comment_reads_pk" PRIMARY KEY ("user_id", "moodboard_image_id")
);--> statement-breakpoint

ALTER TABLE "moodboard_comment_reads" ADD CONSTRAINT "moodboard_comment_reads_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_reads" ADD CONSTRAINT "moodboard_comment_reads_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_comment_reads" ADD CONSTRAINT "moodboard_comment_reads_image_id_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "public"."moodboard_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_comment_reads_org_idx" ON "moodboard_comment_reads" USING btree ("org_id");--> statement-breakpoint

ALTER TABLE "moodboard_comment_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_comment_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_comment_reads_org_isolation" ON "moodboard_comment_reads";--> statement-breakpoint
CREATE POLICY "moodboard_comment_reads_org_isolation" ON "moodboard_comment_reads" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
