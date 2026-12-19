-- 0233 · The script breakdown as a document that goes to the director for approval.
--
-- Sir, on the call of 18 December 2026: the analysis of a script must come out as a document, be saved where it can
-- be found again, and go to the director for approval. So the costume team freezes the breakdown on screen into a
-- numbered VERSION of its production (v1, v2, ...), sends it to the production's director, and the director approves
-- it or asks for changes, with a comment saying what.
--
-- ── FROZEN, BECAUSE A DECISION IS ABOUT WHAT WAS READ ──
--
-- `document` is the whole breakdown as it was sent: the same payload the Master Costume Breakdown prints, built by the
-- same export, with its provenance. A later re-parse, a tag, an edited brief or a deleted script changes nothing in
-- it, so "approved" always means approved AS READ. The application role can insert a version and a decision and can
-- never change or delete either (REVOKE below, the 0078 and 0229 pattern); cascades and SET NULL still run, because a
-- foreign key's action runs as the table's owner.
--
-- ── SCENES BY DERIVED KEY, NEVER BY ROW ──
--
-- A scene row is deleted and re-inserted on every re-parse, so a scene row id stored here would stop resolving after
-- the first one, silently. Every scene in the document is named by its derived key — p:<fingerprint>, m:<hash>,
-- a:<seq> — and the document is REFUSED if any scene lacks one or still carries a row id.
--
-- ── WHO DECIDES ──
--
-- A decision is written AS the person's own role on the production, chosen by nobody. The database admits a director
-- or a producer; the API decides which of them may (today: the director). Asking for changes needs a comment.
--
-- ── A DIRECTOR WITHOUT AN ACCOUNT ──
--
-- The costume team may also send a version as a LINK, to a director who has no account here. A link names ONE version
-- and nothing else: whoever holds it reads that version and may approve it or ask for changes, as the director named on
-- the link, until it expires. Only the secret's SHA-256 is stored (the 0116 workshop-link pattern); the secret is shown
-- once, to the sender, and mailed to the address on the link. Its decision names the link instead of a person, and
-- exactly one of the two is set.
CREATE TABLE "breakdown_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- NULL once the script is deleted: the document is self-contained and the record stays.
	"script_id" uuid,
	"version" integer NOT NULL,
	"document" jsonb NOT NULL,
	"message" text,
	"sent_by" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "breakdown_approvals_version_positive" CHECK ("version" > 0),
	CONSTRAINT "breakdown_approvals_message_usable" CHECK ("message" IS NULL OR (btrim("message") <> '' AND length("message") <= 2000)),
	-- An object with a non-empty scenes array, at most 10 MB. CASE, so a document with no scenes key is FALSE, never
	-- UNKNOWN. Zero scenes is the rule's own impossibility: an approval cannot name zero scenes.
	CONSTRAINT "breakdown_approvals_document_shape" CHECK (CASE
		WHEN jsonb_typeof("document") = 'object' AND jsonb_typeof("document" -> 'scenes') = 'array'
		THEN jsonb_array_length("document" -> 'scenes') > 0 AND octet_length("document"::text) <= 10485760
		ELSE false END),
	-- Every scene names itself by a derived key. Lax mode: a scene with no key, a key that is not a string, or a key
	-- of any other shape is SELECTED by the filter, so the path exists and the row is refused. `document` is NOT NULL,
	-- so jsonb_path_exists never sees a NULL and the expression is total.
	CONSTRAINT "breakdown_approvals_scene_keys_derived" CHECK (NOT jsonb_path_exists("document",
		'$.scenes[*] ? (!exists(@.key) || @.key.type() != "string" || !(@.key like_regex "^(p|m|a):."))')),
	-- No scene row id survives the freeze: a stored one stops resolving at the next re-parse.
	CONSTRAINT "breakdown_approvals_no_row_ids" CHECK (NOT jsonb_path_exists("document", '$.scenes[*].id'))
);--> statement-breakpoint
ALTER TABLE "breakdown_approvals" ADD CONSTRAINT "breakdown_approvals_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approvals" ADD CONSTRAINT "breakdown_approvals_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approvals" ADD CONSTRAINT "breakdown_approvals_script_id_fk" FOREIGN KEY ("script_id") REFERENCES "scripts"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "breakdown_approvals" ADD CONSTRAINT "breakdown_approvals_sent_by_fk" FOREIGN KEY ("sent_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- One number per version per production, counted by the sender's transaction.
CREATE UNIQUE INDEX "breakdown_approvals_version_once" ON "breakdown_approvals" ("project_id", "version");--> statement-breakpoint
-- The target of the decisions' composite key, so a decision cannot name another production than its version's.
CREATE UNIQUE INDEX "breakdown_approvals_id_project" ON "breakdown_approvals" ("id", "project_id");--> statement-breakpoint
CREATE INDEX "breakdown_approvals_script" ON "breakdown_approvals" ("script_id");--> statement-breakpoint
COMMENT ON COLUMN "breakdown_approvals"."document" IS 'The breakdown as it was sent, frozen: scenes by derived key (p:/m:/a:), never by row id. Written once, never updated.';--> statement-breakpoint

CREATE TABLE "breakdown_approval_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	-- When this person first opened the version: the only column that ever changes.
	"first_opened_at" timestamp with time zone
);--> statement-breakpoint
ALTER TABLE "breakdown_approval_recipients" ADD CONSTRAINT "breakdown_approval_recipients_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_recipients" ADD CONSTRAINT "breakdown_approval_recipients_approval_id_fk" FOREIGN KEY ("approval_id") REFERENCES "breakdown_approvals"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_recipients" ADD CONSTRAINT "breakdown_approval_recipients_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "breakdown_approval_recipients_once" ON "breakdown_approval_recipients" ("approval_id", "user_id");--> statement-breakpoint
CREATE INDEX "breakdown_approval_recipients_person" ON "breakdown_approval_recipients" ("user_id");--> statement-breakpoint

-- A director's link: one version, one named person, at most thirty days.
CREATE TABLE "breakdown_approval_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"token_sha256" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	-- When the link was first opened in a browser (the page reports it, or a decision through it; a preview
	-- fetching the page does not count), and when the costume team withdrew it: the only columns that ever change.
	"first_opened_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "breakdown_approval_links_token_shape" CHECK ("token_sha256" IS NOT NULL AND "token_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "breakdown_approval_links_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "breakdown_approval_links_email_shape" CHECK ("email" IS NOT NULL AND length("email") <= 320
		AND "email" ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
	-- A link is a way into one document, not a standing seat: it ends, within thirty days of being made. In hours, so
	-- the bound is the same instant whatever the session's time zone (a '30 days' interval moves by an hour over DST).
	CONSTRAINT "breakdown_approval_links_expiry_sane" CHECK ("expires_at" IS NOT NULL AND "created_at" IS NOT NULL
		AND "expires_at" > "created_at" AND "expires_at" <= "created_at" + interval '720 hours'),
	-- A live link has no withdrawal; a withdrawn one was withdrawn after it was made. The NULL arm is said, not fallen into.
	CONSTRAINT "breakdown_approval_links_revoked_after" CHECK ("revoked_at" IS NULL OR ("created_at" IS NOT NULL AND "revoked_at" >= "created_at"))
);--> statement-breakpoint
ALTER TABLE "breakdown_approval_links" ADD CONSTRAINT "breakdown_approval_links_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_links" ADD CONSTRAINT "breakdown_approval_links_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_links" ADD CONSTRAINT "breakdown_approval_links_approval_fk" FOREIGN KEY ("approval_id", "project_id") REFERENCES "breakdown_approvals"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_links" ADD CONSTRAINT "breakdown_approval_links_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "breakdown_approval_links_token" ON "breakdown_approval_links" ("token_sha256");--> statement-breakpoint
CREATE INDEX "breakdown_approval_links_approval" ON "breakdown_approval_links" ("approval_id");--> statement-breakpoint

CREATE TABLE "breakdown_approval_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"kind" text NOT NULL,
	-- Who decided: a person signed in, or a director's link. Exactly one (`one_decider`).
	"by_user" uuid,
	"by_link" uuid,
	"as_role" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "breakdown_approval_decisions_kind_valid" CHECK ("kind" IN ('approved', 'changes')),
	CONSTRAINT "breakdown_approval_decisions_as_role_valid" CHECK ("as_role" IN ('director', 'producer')),
	CONSTRAINT "breakdown_approval_decisions_comment_usable" CHECK ("comment" IS NULL OR (btrim("comment") <> '' AND length("comment") <= 2000)),
	-- Asking for changes says what: IS NOT NULL is total, so a NULL comment on 'changes' is FALSE and refused.
	CONSTRAINT "breakdown_approval_decisions_changes_say_what" CHECK ("kind" <> 'changes' OR "comment" IS NOT NULL),
	-- num_nonnulls is total (it counts, it never answers NULL): neither, or both, is FALSE.
	CONSTRAINT "breakdown_approval_decisions_one_decider" CHECK (num_nonnulls("by_user", "by_link") = 1),
	-- A link is made for the production's director, so what it decides is decided as the director.
	CONSTRAINT "breakdown_approval_decisions_link_is_director" CHECK ("by_link" IS NULL OR "as_role" = 'director')
);--> statement-breakpoint
ALTER TABLE "breakdown_approval_decisions" ADD CONSTRAINT "breakdown_approval_decisions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_decisions" ADD CONSTRAINT "breakdown_approval_decisions_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_decisions" ADD CONSTRAINT "breakdown_approval_decisions_approval_fk" FOREIGN KEY ("approval_id", "project_id") REFERENCES "breakdown_approvals"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "breakdown_approval_decisions" ADD CONSTRAINT "breakdown_approval_decisions_by_user_fk" FOREIGN KEY ("by_user") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- CASCADE, never RESTRICT: a link goes only with its version (the application can delete neither), and both go at once.
ALTER TABLE "breakdown_approval_decisions" ADD CONSTRAINT "breakdown_approval_decisions_by_link_fk" FOREIGN KEY ("by_link") REFERENCES "breakdown_approval_links"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "breakdown_approval_decisions_approval" ON "breakdown_approval_decisions" ("approval_id", "created_at", "id");--> statement-breakpoint

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['breakdown_approvals', 'breakdown_approval_recipients', 'breakdown_approval_links', 'breakdown_approval_decisions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "breakdown_approvals_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "breakdown_approvals"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
CREATE TRIGGER "breakdown_approval_decisions_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "breakdown_approval_decisions"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
-- A link is not made on an archived production. Opening one there is still recorded: a reading changes nothing.
CREATE TRIGGER "breakdown_approval_links_archived_refuses" BEFORE INSERT ON "breakdown_approval_links"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
-- What was sent and what was decided are never edited or deleted by the application: a new version is sent instead.
REVOKE UPDATE, DELETE ON "breakdown_approvals", "breakdown_approval_decisions" FROM costume_app;--> statement-breakpoint
-- A recipient row only ever gains the time it was first opened.
REVOKE UPDATE, DELETE ON "breakdown_approval_recipients" FROM costume_app;--> statement-breakpoint
GRANT UPDATE ("first_opened_at") ON "breakdown_approval_recipients" TO costume_app;--> statement-breakpoint
-- A link, likewise: never rewritten to name another version or person, never lengthened, never deleted; it only gains
-- its first opening and, when the costume team withdraws it, the time it stopped working.
REVOKE UPDATE, DELETE ON "breakdown_approval_links" FROM costume_app;--> statement-breakpoint
GRANT UPDATE ("first_opened_at", "revoked_at") ON "breakdown_approval_links" TO costume_app;--> statement-breakpoint
-- And each of those two times is set ONCE. An opening is not re-dated, and a withdrawn link never works again: the
-- costume team makes a new one. The GRANT says which columns the application may set; this says it sets each once,
-- so "withdrawn" stays true whoever writes next. Raised as a check violation naming the rule, as a CHECK would be.
CREATE OR REPLACE FUNCTION app.breakdown_approval_link_set_once() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.first_opened_at IS NOT NULL AND NEW.first_opened_at IS DISTINCT FROM OLD.first_opened_at THEN
    RAISE EXCEPTION 'A link''s first opening is recorded once.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'breakdown_approval_links_opened_once';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
    RAISE EXCEPTION 'A withdrawn link stays withdrawn: make a new one.'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'breakdown_approval_links_withdrawn_once';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "breakdown_approval_links_set_once" BEFORE UPDATE ON "breakdown_approval_links"
  FOR EACH ROW EXECUTE FUNCTION app.breakdown_approval_link_set_once();
