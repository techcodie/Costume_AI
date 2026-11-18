-- 0118 · Update 5, Prompt 2a — files the team owns, and the audit log.
--
-- ── org_files ──
--
-- One row per file a person uploaded for the team: a picture, a video, an
-- audio clip, a document, or a KYC document (Prompt 3). Every collection that
-- Update 4 kept in the browser's `files` store moves here, and later tables
-- point at a row with ON DELETE RESTRICT, so a file in use cannot vanish.
--
-- The key is content-addressed (`orgs/<org>/projects/<project|org>/<sha256>`,
-- `storageKeyFor`), so the same bytes uploaded twice are one object and two
-- rows. Deleting a row deletes the object only when no other row names the
-- same key — the route checks, under this org's policy.
--
-- `byte_size` and `content_type` are what the server measured on confirm (HEAD
-- and the file's magic bytes), never what the browser claimed. 500 MB is the
-- largest kind's cap (video); each kind's own cap is enforced by the route.
--
-- ── audit_events ──
--
-- Who opened what, kept for good. The first writer is a KYC file's download
-- URL (`file.kyc.url`): only owners and admins may have one, and every one
-- issued is recorded. Append-only: a trigger refuses UPDATE and DELETE, so a
-- record cannot be tidied away by the people it records. Rows go only when
-- their organisation does (ON DELETE CASCADE from orgs).
CREATE TABLE "org_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"byte_size" bigint NOT NULL,
	"content_type" text NOT NULL,
	"original_name" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_files_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('picture','video','audio','document','kyc')),
	CONSTRAINT "org_files_sha_shape" CHECK ("sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "org_files_size_positive" CHECK ("byte_size" IS NOT NULL AND "byte_size" > 0 AND "byte_size" <= 524288000),
	CONSTRAINT "org_files_name_usable" CHECK (btrim("original_name") <> '' AND length("original_name") <= 255),
	CONSTRAINT "org_files_type_usable" CHECK (btrim("content_type") <> '' AND length("content_type") <= 100),
	CONSTRAINT "org_files_key_usable" CHECK (btrim("storage_key") <> '' AND length("storage_key") <= 300)
);--> statement-breakpoint
ALTER TABLE "org_files" ADD CONSTRAINT "org_files_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "org_files" ADD CONSTRAINT "org_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "org_files" ADD CONSTRAINT "org_files_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "org_files_org_kind" ON "org_files" ("org_id", "kind");--> statement-breakpoint
CREATE INDEX "org_files_storage_key" ON "org_files" ("storage_key");--> statement-breakpoint
ALTER TABLE "org_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "org_files_org_isolation" ON "org_files" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_events_action_usable" CHECK (btrim("action") <> '' AND length("action") <= 80),
	CONSTRAINT "audit_events_target_kind_usable" CHECK (btrim("target_kind") <> '' AND length("target_kind") <= 60),
	CONSTRAINT "audit_events_target_id_usable" CHECK (btrim("target_id") <> '' AND length("target_id") <= 200)
);--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "audit_events_org_created" ON "audit_events" ("org_id", "created_at");--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "audit_events_org_isolation" ON "audit_events" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- An org's deletion cascades here as a DELETE; that one path is allowed, by
-- checking that the organisation row itself is gone.
CREATE OR REPLACE FUNCTION app.audit_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_events is append-only: % refused', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_events_append_only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_events_append_only" BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION app.audit_events_append_only();
