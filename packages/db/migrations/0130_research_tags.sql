-- 0130 · Update 5, Prompt 13a — where a piece of research is tagged.
--
-- The research panel under the Menu bar (preview36 `crSave`) saves an answer
-- into the knowledge base and tags it to the places it is about: a page of
-- the app (a sidebar item or a Menu bar entry) or a production. A production's
-- profile then reads "Research · N", and a page's guide band shows the
-- research tagged to it.
--
-- ── one row per tag, keyed by identity ──
--
-- A tag names its place by its IDENTITY, never by its label: a page by its
-- navigation key (`projects`, `dh-closet`, the key every page already passes
-- to PageShell and every test addresses), a production by its id. A label can
-- be reworded; a key cannot, which is the rule lib/nav.ts already states
-- ("keys are identities, not labels"). The article's own `tags` text list
-- carries the readable names beside these rows, as the design writes them
-- (`research, <tags>`).
--
-- ── a production tag carries a foreign key ──
--
-- `tag_ref` is text, so it cannot reference `projects`. A production tag
-- therefore also fills `project_id`, which does, and the CHECK below requires
-- the two to agree. Without it a tag would outlive its production and count
-- research against a production that no longer exists. A page tag has no row
-- to point at (pages are code, not data), so its `project_id` is NULL and its
-- key is shape-checked here and checked against the app's pages by the route.
--
-- ── an article's tags go with it ──
--
-- CASCADE from `kb_articles`: a tag describes one saved article and means
-- nothing without it. Deleting the article in the knowledge base removes the
-- count it made on a production's profile in the same statement.
CREATE TABLE "research_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"article_id" uuid NOT NULL,
	"tag_kind" text NOT NULL,
	"tag_ref" text NOT NULL,
	"project_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_tags_kind_valid" CHECK ("tag_kind" IN ('menu','project')),
	-- NULL first: `project_id IS NOT NULL` and `IS NULL` are total, so a project
	-- tag with no project id is FALSE AND UNKNOWN = FALSE, refused, never admitted.
	CONSTRAINT "research_tags_ref_matches_kind" CHECK (
		("tag_kind" = 'project' AND "project_id" IS NOT NULL AND "tag_ref" = "project_id"::text)
		OR ("tag_kind" = 'menu' AND "project_id" IS NULL AND "tag_ref" ~ '^[a-z][a-z0-9-]{0,63}$')
	)
);--> statement-breakpoint
ALTER TABLE "research_tags" ADD CONSTRAINT "research_tags_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "research_tags" ADD CONSTRAINT "research_tags_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "research_tags" ADD CONSTRAINT "research_tags_article_id_fk" FOREIGN KEY ("article_id") REFERENCES "kb_articles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "research_tags" ADD CONSTRAINT "research_tags_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "research_tags_once_per_article" ON "research_tags" ("article_id","tag_kind","tag_ref");--> statement-breakpoint
CREATE INDEX "research_tags_place" ON "research_tags" ("org_id","tag_kind","tag_ref");--> statement-breakpoint
ALTER TABLE "research_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "research_tags" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "research_tags_org_isolation" ON "research_tags" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
