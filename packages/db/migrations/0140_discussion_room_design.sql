-- 0140 — THE DISCUSSION ROOM AS THE TEACHER DREW IT (26 November 2026).
--
-- The room opens on "Create New Group", and its list of groups shows, for
-- each, its type, how long since anybody wrote there and how many messages
-- the reader has not read. Two things the tables did not hold.
--
-- ── A GROUP'S TYPE ──
--
-- The design's five types are Project / Scene, Department, Star Cast, Costume
-- Team and Other. Star Cast, Costume Team and Other are 0124's `cast`,
-- `costume` and `custom`; `scene` and `department` are new. 0124's
-- `director`, `producer` and `tailors` stay valid, so no row already written
-- becomes one the constraint refuses. The constraint keeps its name, so its
-- test in constraints.test.ts and its AUDITED entry still name it.
--
-- `kind` is NOT NULL, so `IN (...)` is never UNKNOWN; `IS NOT NULL` is said
-- first anyway, as the rule for every CHECK asks.
--
-- ── WHAT A PERSON HAS READ ──
--
-- `discussion_reads` holds, per group and account, the time of the newest
-- message that person has seen there. A message by somebody else after it is
-- unread. A separate table, not a column on `discussion_members`: changing a
-- group's members rewrites all of its member rows, and would forget what
-- everybody had read.
--
-- `read_at` has no default. The one writer (POST
-- /v1/discussion/groups/:id/read) sets it to the newest message the reader's
-- screen showed, never to "now": a message that arrived between the screen
-- reading the thread and saying so has not been seen. No row means nothing
-- read yet, so every message somebody else wrote there is unread.
--
-- No CHECK on the new table: every column is NOT NULL and keyed.

ALTER TABLE "discussion_groups" DROP CONSTRAINT "discussion_groups_kind_valid";--> statement-breakpoint
ALTER TABLE "discussion_groups" ADD CONSTRAINT "discussion_groups_kind_valid"
  CHECK ("kind" IS NOT NULL AND "kind" IN ('scene','department','cast','costume','director','producer','tailors','custom'));--> statement-breakpoint

CREATE TABLE "discussion_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone NOT NULL
);--> statement-breakpoint
ALTER TABLE "discussion_reads" ADD CONSTRAINT "discussion_reads_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_reads" ADD CONSTRAINT "discussion_reads_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "discussion_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_reads" ADD CONSTRAINT "discussion_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_reads_once" ON "discussion_reads" ("group_id","user_id");--> statement-breakpoint
ALTER TABLE "discussion_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "discussion_reads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "discussion_reads_org_isolation" ON "discussion_reads" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
COMMENT ON TABLE "discussion_reads" IS
  'The newest message each account has seen in a Discussion room group (0140). A later message by somebody else is unread; no row means nothing read yet.';
