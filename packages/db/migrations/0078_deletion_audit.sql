-- PROPOSAL (packages/db is Ritik's). A DELETE IS A DECISION, AND THE RECORD OF
-- IT HAS TO OUTLIVE THE ROWS IT REMOVED.
--
-- Nothing in this codebase deleted a script until the route this migration
-- accompanies (apps/api/src/routes/script-delete.ts). Twelve tables cascade
-- from `scripts`; `scenes` carries `scene_characters` with it; the upload and
-- every generated garment image are objects in storage that no FK reaches. Once
-- the DELETE commits, the only way to answer "what happened to that script" is
-- a row that was written in the same transaction and cannot itself be
-- removed by the role that did the deleting.
--
-- ── WHAT IS RECORDED ──
--
--   kind            what was deleted. 'script' is the only value today; the
--                   vocabulary is a CHECK so a project- or org-level delete has
--                   to come here and say so.
--   target_id       the deleted row's id. NO FOREIGN KEY — the row is gone, and
--                   a key to it would make the audit undeletable or make it
--                   cascade away with the thing it records. Both defeat it.
--   project_id      the project the script was in. No FK for the same reason:
--                   deleting the project later must not erase the record that
--                   its scripts were deleted first.
--   target_label    the filename as the person saw it, so the row reads
--                   "proof.pdf, 14 scenes" and not two uuids.
--   rows_removed    {table: count} for every table the cascade reached, counted
--                   BEFORE the delete in the same transaction. A number, not a
--                   claim: "we removed everything" is what a cascade always
--                   says; this says how much.
--   objects_deleted the storage objects removed. objects_kept the ones left in
--                   place because another row still referenced them — the
--                   upload key is `orgs/<org>/projects/<project>/<sha256>` and
--                   two scripts (or a moodboard image) with the same bytes
--                   share one object. Deleting it would break the survivor.
--   reason          optional, from the caller. NULL is "none given", which is
--                   a different fact from "" and is admitted as its own arm.
--   created_by      NOT NULL. An audit row with no author is not an audit row.
--   request_ip      what Fastify saw, behind the configured trusted-proxy hops.
--                   Provenance, not identity; nullable because a unix-socket or
--                   test request has none.
--
-- ── APPEND-ONLY, BY REVOKE — NOT BY GRANT ──
--
-- 0009 and 0023 declared breakdown_operations and script_parse_events
-- append-only with `GRANT SELECT, INSERT … TO costume_app`. That grant ADDED
-- NOTHING: 0001's `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,
-- INSERT, UPDATE, DELETE ON TABLES TO costume_app` had already given the role
-- all four on every table the moment it was created, and a GRANT never takes a
-- privilege away. Checked on a live 0077 database:
--
--     has_table_privilege('costume_app','breakdown_operations','DELETE') = true
--     as costume_app:  UPDATE script_parse_events … → UPDATE 1
--     as costume_app:  DELETE FROM breakdown_operations … → DELETE 1
--
-- So the two "history" tables have been writable history since the day they
-- were created, and the comment on each says the opposite. The only shape that
-- works is 0004's: REVOKE. This table uses it, and the same statement is
-- applied to the two tables whose comments already promise it. No code path
-- UPDATEs or DELETEs either (grepped: apps/api/src, scripts, packages/db);
-- the api suite is the proof that nothing relied on the hole.
--
-- RI CASCADES ARE UNAFFECTED. A cascade from `scripts` runs in the referential
-- integrity trigger as the table OWNER, not as the role that issued the
-- DELETE, so revoking DELETE from costume_app on a child table does not stop
-- the parent's delete from removing the child's rows. That is asserted, not
-- assumed: the route's test deletes a script that carries rows in both
-- revoked tables.
--
-- ── THE NULL RULE ──
--
-- Every CHECK over a NOT NULL column is total by construction and pinned in
-- constraints.test.ts LOAD_BEARING. The one nullable column with a CHECK,
-- `reason`, decides NULL FIRST with its own arm. Each is proved by an INSERT
-- rejected with 23514 NAMING the constraint.

CREATE TABLE "deletion_audit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "target_id" uuid NOT NULL,
  "project_id" uuid,
  "target_label" text NOT NULL,
  "rows_removed" jsonb NOT NULL,
  "objects_deleted" integer NOT NULL,
  "objects_kept" integer NOT NULL,
  "reason" text,
  "created_by" uuid NOT NULL,
  "request_ip" inet,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "deletion_audit_kind_valid" CHECK ("kind" IN ('script')),
  CONSTRAINT "deletion_audit_label_usable"
    CHECK (length(btrim("target_label")) BETWEEN 1 AND 300),
  CONSTRAINT "deletion_audit_rows_removed_is_object"
    CHECK (jsonb_typeof("rows_removed") = 'object'),
  CONSTRAINT "deletion_audit_objects_non_negative"
    CHECK ("objects_deleted" >= 0 AND "objects_kept" >= 0),
  -- NULL first: "no reason given" is admitted on purpose, and said so.
  CONSTRAINT "deletion_audit_reason_usable"
    CHECK ("reason" IS NULL OR length(btrim("reason")) BETWEEN 1 AND 500)
);--> statement-breakpoint

ALTER TABLE "deletion_audit" ADD CONSTRAINT "deletion_audit_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- restrict, as 0073 does for every created_by: nothing deletes a user, and an
-- audit row must never lose its author silently.
ALTER TABLE "deletion_audit" ADD CONSTRAINT "deletion_audit_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "deletion_audit_org_created_idx" ON "deletion_audit" USING btree ("org_id", "created_at");--> statement-breakpoint
CREATE INDEX "deletion_audit_target_idx" ON "deletion_audit" USING btree ("target_id");--> statement-breakpoint

ALTER TABLE "deletion_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deletion_audit" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "deletion_audit_org_isolation" ON "deletion_audit";--> statement-breakpoint
CREATE POLICY "deletion_audit_org_isolation" ON "deletion_audit" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- Append-only is a property of the REVOKE. The default privileges granted all
-- four on creation; this takes two back.
REVOKE UPDATE, DELETE ON "deletion_audit" FROM costume_app;--> statement-breakpoint

-- The two tables whose headers promise this and whose grants never delivered
-- it (see above). Making the comment true is the whole of the change.
REVOKE UPDATE, DELETE ON "breakdown_operations" FROM costume_app;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "script_parse_events" FROM costume_app;--> statement-breakpoint

COMMENT ON TABLE "deletion_audit" IS
  'One row per deletion the API performed, written in the deleting transaction. Append-only for the app role (UPDATE and DELETE revoked). target_id and project_id carry no FK on purpose: the record must outlive what it records.';
