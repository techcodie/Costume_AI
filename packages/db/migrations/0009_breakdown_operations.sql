-- THE PARSE IS THE SOURCE OF TRUTH. USER EDITS ARE A LOG ON TOP OF IT.
--
--     breakdown = parse output + ordered list of operations
--
-- Nothing here modifies a `scenes` row. A merge is an entry saying "these
-- scenes are one scene", applied when the breakdown is read.
--
-- WHY, rather than UPDATE-ing the rows:
--
--   1. A RE-PARSE CANNOT DESTROY A DIRECTOR'S WORK. Revisions are the norm in
--      pre-production. With edits as mutations, re-parsing either overwrites
--      them or needs bespoke carry-forward per field. With a log, the new parse
--      is a new base and the same entries replay onto it.
--   2. "WHO DECIDED THIS" STAYS ANSWERABLE, permanently. Every scene on screen
--      is the parser's or is attributable to an entry with an author and a
--      timestamp. A mutated row cannot say which it was.
--   3. UNDO IS FREE. It is another entry, not an inverse migration of data.
--
-- APPEND-ONLY. Nothing here is ever UPDATE-d or DELETE-d; that is enforced by
-- the grant below, which withholds both. "They merged 9 and 10 and then changed
-- their mind" is a fact worth keeping.
CREATE TABLE "breakdown_operations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,

  -- Dense, 1-based, per script. The order entries are APPLIED in, which is not
  -- necessarily created_at order: two clocks and one race is all it takes for
  -- a timestamp sort to invert two operations, and inverting a merge and its
  -- undo produces the opposite breakdown.
  "seq" integer NOT NULL,

  -- Denormalised out of the body so it can be constrained and indexed.
  --
  -- The CHECK already names the three kinds that are NOT built — `add`,
  -- `approve`, `override`. That is deliberate: the payload is jsonb and the
  -- constraint is the only thing that would otherwise force a migration to
  -- ship one of them. Reaching an unimplemented kind in the apply path is a
  -- reported conflict, never a silent skip.
  "kind" text NOT NULL,
  "body" jsonb NOT NULL,

  -- Nullable because the development login shim has no real user behind it.
  -- ON DELETE SET NULL, not CASCADE: a person leaving the production must not
  -- silently un-merge scenes that are on a call sheet.
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "breakdown_operations_kind_valid"
    CHECK ("kind" IN ('merge','undo','add','approve','override')),
  -- The body must be an OBJECT and its kind must agree with the column.
  --
  -- The object test is not decoration. A CHECK is satisfied by NULL — it only
  -- fails on FALSE — and `body->>'kind'` is NULL for any body that is not an
  -- object. Written as `body->>'kind' = kind` alone, a driver that json-encodes
  -- the payload one time too many stores the scalar string "{\"kind\":...}",
  -- the comparison yields NULL, and the constraint passes. That happened on the
  -- first real insert: the row was accepted and the apply path then reported
  -- kind "undefined". Two sources for one fact drift; a guard that passes on
  -- NULL does not stop them.
  CONSTRAINT "breakdown_operations_body_is_object"
    CHECK (jsonb_typeof("body") = 'object'),
  CONSTRAINT "breakdown_operations_body_kind_agrees"
    CHECK ("body"->>'kind' IS NOT NULL AND "body"->>'kind' = "kind"),
  CONSTRAINT "breakdown_operations_seq_positive" CHECK ("seq" >= 1),
  CONSTRAINT "breakdown_operations_seq_unique" UNIQUE ("script_id", "seq")
);--> statement-breakpoint

-- The read path is always "every entry for this script, in order".
CREATE INDEX "breakdown_operations_script_seq_idx"
  ON "breakdown_operations" ("script_id", "seq");--> statement-breakpoint

ALTER TABLE "breakdown_operations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "breakdown_operations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "breakdown_operations_org_isolation" ON "breakdown_operations" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- SELECT and INSERT only. No UPDATE, no DELETE — append-only is a property of
-- the grant, not of everybody remembering. An undo is an INSERT.
GRANT SELECT, INSERT ON "breakdown_operations" TO costume_app;--> statement-breakpoint

COMMENT ON TABLE "breakdown_operations" IS
  'Append-only log of user edits applied over the parse. The parse is never modified; breakdown = parse + operations. See apps/api/src/breakdown/.';--> statement-breakpoint
COMMENT ON COLUMN "breakdown_operations"."seq" IS
  'Dense 1-based order of application within a script. Not created_at: a timestamp sort can invert a merge and its undo.';--> statement-breakpoint
COMMENT ON COLUMN "breakdown_operations"."body" IS
  'Kind-specific payload. A merge holds re-parse-stable scene refs (fingerprint, slugFingerprint+slugOccurrence), never scene ids, which are per-parse.';
