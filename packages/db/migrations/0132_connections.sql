-- 0132 · Update 5, Prompt 15 — one connected studio: search everything, and
-- what changed and who changed it.
--
-- ── pg_trgm and one trigram index per searched column (15c) ──
--
-- ⌘K searches the server, one query per kind of record: `similarity()` of at
-- least 0.2, or a case-insensitive prefix match (Appendix H, "Searched on").
-- pg_trgm is a TRUSTED extension (PostgreSQL 16 documentation, F.35), so the
-- database owner that runs migrations may create it without a superuser. A
-- GIN index with `gin_trgm_ops` serves both the `%` similarity operator and
-- ILIKE, unanchored or anchored — one index per column covers both arms of the
-- search. Similarity comparisons are case-insensitive in a default build.
--
-- ── activity_events (15e) ──
--
-- What changed, who changed it, and when, written in the SAME transaction as
-- the change it describes (`recordActivity(tx, …)`), so a change and its record
-- land together or not at all. A log that can disagree with the data is worse
-- than none (D55).
--
--   * entity_identity is the record's identity as the registry knows it: a
--     uuid, or a scene key (`p:` / `m:` / `a:`). Never a label, never a row id
--     of something a re-parse regenerates (CLAUDE.md).
--   * NO foreign key on the record, nor on the production. A row whose record
--     was deleted keeps its summary — the feed shows "<Noun> removed" in place
--     of the link — and deleting a production must not rewrite its history.
--   * summary is written at the time ("Measured VESNA: chest 102 cm") and is
--     deliberately a copy: it says what was true then, and is labelled so.
--   * APPEND-ONLY. A trigger refuses UPDATE and DELETE by name. The one DELETE
--     it lets through is a cascade from the organisation itself (an RI trigger
--     deleting, at trigger depth above one) — closing a studio removes its log
--     with it; nothing else can.
--   * cursor-paged by (created_at, id); both indexes lead with the scope.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projects_title_trgm" ON "projects" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "characters_canonical_name_trgm" ON "characters" USING gin ("canonical_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "performers_name_trgm" ON "performers" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "costumes_name_trgm" ON "costumes" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendors_name_trgm" ON "vendors" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tailor_requests_subject_trgm" ON "tailor_requests" USING gin ("subject" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moodboards_name_trgm" ON "moodboards" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "measurement_specifications_name_trgm" ON "measurement_specifications" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "scripts_filename_trgm" ON "scripts" USING gin ("filename" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "kb_articles_title_trgm" ON "kb_articles" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "glossary_terms_term_trgm" ON "glossary_terms" USING gin ("term" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "discussion_groups_name_trgm" ON "discussion_groups" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "public_leads_title_trgm" ON "public_leads" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "leads_title_trgm" ON "leads" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "talent_profiles_name_trgm" ON "talent_profiles" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "production_houses_name_trgm" ON "production_houses" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "market_listings_title_trgm" ON "market_listings" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "public_listings_title_trgm" ON "public_listings" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transcripts_title_trgm" ON "transcripts" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merchandise_products_name_trgm" ON "merchandise_products" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merchandise_designs_name_trgm" ON "merchandise_designs" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "patterns_name_trgm" ON "patterns" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "purchase_orders_title_trgm" ON "purchase_orders" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shipments_title_trgm" ON "shipments" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tech_packs_title_trgm" ON "tech_packs" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "assignments_title_trgm" ON "assignments" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_locations_name_trgm" ON "project_locations" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_songs_title_trgm" ON "project_songs" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "brand_deals_brand_trgm" ON "brand_deals" USING gin ("brand" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_team_members_name_trgm" ON "project_team_members" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"actor_user_id" uuid NOT NULL,
	"verb" text NOT NULL,
	"entity_kind" text NOT NULL,
	"entity_identity" text NOT NULL,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Every column below is NOT NULL, so each CHECK is total: no UNKNOWN can admit a row.
	CONSTRAINT "activity_events_verb_valid" CHECK ("verb" IN ('created','updated','deleted','approved','sent','measured','uploaded','commented')),
	CONSTRAINT "activity_events_kind_shape" CHECK ("entity_kind" ~ '^[a-z][a-z-]{1,39}$'),
	CONSTRAINT "activity_events_identity_shape" CHECK (
		"entity_identity" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
		OR "entity_identity" ~ '^(p|m|a):[0-9a-z]+$'
	),
	CONSTRAINT "activity_events_summary_usable" CHECK (btrim("summary") <> '' AND length("summary") <= 200)
);--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "activity_events_org_page" ON "activity_events" ("org_id", "created_at" DESC, "id" DESC);--> statement-breakpoint
CREATE INDEX "activity_events_project_page" ON "activity_events" ("project_id", "created_at" DESC, "id" DESC);--> statement-breakpoint
CREATE INDEX "activity_events_entity" ON "activity_events" ("entity_kind", "entity_identity");--> statement-breakpoint
ALTER TABLE "activity_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activity_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "activity_events_org_isolation" ON "activity_events" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- A cascade from the organisation is an RI trigger deleting: trigger depth above one.
-- A DELETE or an UPDATE anyone writes runs at depth one, and is refused by name.
CREATE OR REPLACE FUNCTION app.activity_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'activity_events is append-only: % refused — what happened stays written', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'activity_events_append_only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "activity_events_append_only" BEFORE UPDATE OR DELETE ON "activity_events"
  FOR EACH ROW EXECUTE FUNCTION app.activity_events_append_only();
