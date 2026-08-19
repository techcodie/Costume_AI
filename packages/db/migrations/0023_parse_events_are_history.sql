-- A RE-PARSE LEFT NO RECORD, AND IT IS THE MOST DESTRUCTIVE THING WE DO.
--
-- `reparseScript` deletes every scene row, inserts a fresh breakdown, and
-- UPDATES `scripts.parser_version` in place. It computes a detailed outcome —
-- how many scenes matched by fingerprint, by slug, by position, how many were
-- dropped, how many approvals carried — and returns it to the HTTP caller,
-- who renders it once and throws it away.
--
-- So the only trace a re-parse leaves is the absence of what it replaced. The
-- version it came FROM is gone the moment it succeeds: `parser_version` now
-- holds the new one and nothing holds the old. That is precisely the question
-- somebody asks afterwards — "what did this look like before?" — and the
-- answer had been overwritten by the event they are asking about.
--
-- ── WHY NOT breakdown_operations ──
--
-- The obvious home is wrong. That log is a list of EDITS REPLAYED ONTO A
-- PARSE; `apply()` walks it and every entry must mean something to that walk.
-- A re-parse is not an edit to replay — it is the thing the edits are replayed
-- ONTO. Putting it there would force `apply()` to carry a kind it must skip,
-- and a log with entries that are not instructions stops being a log.
--
-- Two histories, presented together and stored apart. The page interleaves
-- them by time; the tables stay honest about what each one is.
--
-- ── NOTHING IS BACKFILLED, DELIBERATELY ──
--
-- It is tempting to synthesise a `parse` row for every existing script from
-- its current `parser_version` and `created_at`. That would be a FABRICATION
-- for exactly the scripts this table exists to describe: a script that has
-- been re-parsed no longer knows what version first parsed it, so the
-- synthesised row would confidently name the wrong one.
--
-- History therefore begins here. An empty list on an older script means NOT
-- RECORDED, and the page must say that rather than showing a blank panel that
-- reads as "nothing has happened".

CREATE TABLE "script_parse_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,

  "kind" text NOT NULL,

  -- NULL on a first parse: there was no previous version, which is different
  -- from a previous version we failed to record. The CHECK below ties the
  -- nullability to the kind so the two cannot disagree.
  "parser_version_before" text,
  "parser_version_after" text NOT NULL,
  "scene_count_before" integer,
  "scene_count_after" integer NOT NULL,

  -- The full ReparseOutcome, verbatim. Kept as jsonb rather than promoted to
  -- columns because it is a REPORT, not a queryable fact: it is rendered and
  -- never filtered on, and every field promoted is a migration owed the next
  -- time the outcome gains one.
  "outcome" jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- Null under the dev login shim, which has no real user behind it. Same
  -- shape as breakdown_operations.created_by, and for the same reason.
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,

  CONSTRAINT "script_parse_events_kind_valid"
    CHECK ("kind" IN ('parse', 'reparse')),

  -- ONE CONSTRAINT, ONE QUESTION. Written as implications rather than as
  -- `kind = 'parse' AND … OR kind = 'reparse' AND …`, which was the first
  -- spelling and rejected an UNKNOWN KIND as well — so a bad kind was refused
  -- by whichever of the two constraints Postgres happened to evaluate first,
  -- and the test asserting `kind_valid` rejected it failed. Constraint
  -- evaluation order is not specified; two constraints that can both refuse
  -- the same row make the reported name a coin toss, and this suite asserts on
  -- the name for good reason.
  --
  -- `kind` is NOT NULL, so `kind <> 'parse'` is a boolean and never UNKNOWN.
  -- `IS NULL` / `IS NOT NULL` likewise. Nothing here can be satisfied by
  -- UNKNOWN — see migration 0009 and docs/parser-design.md section 3.
  CONSTRAINT "script_parse_events_before_matches_kind" CHECK (
    ("kind" <> 'parse'
      OR ("parser_version_before" IS NULL AND "scene_count_before" IS NULL))
    AND
    ("kind" <> 'reparse'
      OR ("parser_version_before" IS NOT NULL AND "scene_count_before" IS NOT NULL))
  ),

  CONSTRAINT "script_parse_events_outcome_is_object"
    CHECK (jsonb_typeof("outcome") = 'object'),

  CONSTRAINT "script_parse_events_counts_non_negative" CHECK (
    "scene_count_after" >= 0
    AND ("scene_count_before" IS NULL OR "scene_count_before" >= 0)
  )
);--> statement-breakpoint

CREATE INDEX "script_parse_events_script_time_idx"
  ON "script_parse_events" ("script_id", "created_at");--> statement-breakpoint

ALTER TABLE "script_parse_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "script_parse_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE POLICY "script_parse_events_org_isolation" ON "script_parse_events" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- SELECT and INSERT only, exactly as breakdown_operations. History that can be
-- updated is not history, and append-only is a property of the grant rather
-- than of everybody remembering.
GRANT SELECT, INSERT ON "script_parse_events" TO costume_app;--> statement-breakpoint

COMMENT ON TABLE "script_parse_events" IS
  'Every parse and re-parse of a script, with the parser version either side. Append-only. Not backfilled: a re-parsed script no longer knows what version first parsed it, so an empty list means NOT RECORDED rather than nothing happened.';--> statement-breakpoint

COMMENT ON COLUMN "script_parse_events"."outcome" IS
  'The ReparseOutcome verbatim — match tallies, dropped scenes, approvals carried. A report to render, never a fact to filter on.';
