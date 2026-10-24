-- PROPOSAL (packages/db is Ritik's). "THIS ENTIRE PRODUCTION IS SAMPLE DATA" HAS
-- TO BE A QUERYABLE FACT, OR THE SCREEN CANNOT HONESTLY SAY IT.
--
-- The demo seed (scripts/seed-demo.mts, same branch) fills forty-odd tables of
-- the development org with rows a person could plausibly have entered: a
-- parsed script, measurements, costumes, vendors, invoices, moodboards, a
-- specification. This repo's cardinal rule is "never render an invented number,
-- and never a placeholder that looks like data", and a demo seed is the single
-- largest opportunity to break it — a wardrobe estimate that does not say it
-- is seeded is the prototype's "Projects 12" with more steps.
--
-- ── THE PRECEDENT, AND WHY IT IS EXTENDED RATHER THAN COPIED ──
--
-- rate_cards.source (0015) is the model: `source = 'seed'` is why /costume
-- renders "EXAMPLE RATES — not this production's". That works for ONE table.
-- Repeating it on forty-three would be forty-three places the convention can be
-- forgotten, and the first one forgotten renders unlabelled — which is worse
-- than no marker, because a reader who has learned that marked rows are demo
-- reads an unmarked one as real.
--
-- A name prefix was considered and refused: a convention is not queryable, and
-- a screen cannot honestly label what it cannot detect.
--
-- So the marker is PER-ORG. Every product table carries org_id, so "is this
-- row demo data" is one join away from every row with no column added anywhere
-- else. And it is the TRUE sentence: the seed does not sprinkle example rows
-- into a real production, it fills an entire org with sample data.
--
-- ── THE VOCABULARY ──
--
--   user   the default. Every existing org, every org a test creates, every
--          org a real customer will ever have. Nothing changes for any of them.
--   seed   reserved for the development seed's own org, so the two seeds can be
--          told apart later. scripts/seed.mts is NOT changed in this branch and
--          does not write it yet; the word is in the vocabulary so adding it is
--          a one-line change rather than a migration.
--   demo   written by the demo seed on the org it fills. A screen reading it
--          renders a persistent banner on every route — the DevBanner shape,
--          because "nobody demos a screen with an orange bar across the top and
--          calls the product finished".
--
-- Same spelling as rate_cards.source where the meanings coincide ('user',
-- 'seed'), so one vocabulary is learned, not two.
--
-- ── THE NULL RULE ──
--
-- `source` is NOT NULL with a default, so the CHECK's single predicate is
-- total: `IN (...)` over a value that cannot be NULL is never UNKNOWN. There is
-- deliberately no `IS NULL OR` arm, because that would ADMIT a NULL the column
-- cannot hold and read as if one were intended. The test that proves this
-- constraint fires inserts 'imported' and watches SQLSTATE 23514 come back
-- naming orgs_source_valid — a pg_constraint lookup would pass against a
-- constraint that exists and never fires, which is the shape this repo has
-- caught three times.
--
-- No GRANT: the app role holds table-level SELECT/INSERT/UPDATE/DELETE via the
-- default privileges in 0001, and a new column inherits that. No policy change:
-- RLS on orgs is on org_id, which is untouched.

ALTER TABLE "orgs"
  ADD COLUMN "source" text NOT NULL DEFAULT 'user';--> statement-breakpoint

ALTER TABLE "orgs"
  ADD CONSTRAINT "orgs_source_valid"
  CHECK ("source" IN ('user', 'seed', 'demo'));--> statement-breakpoint

COMMENT ON COLUMN "orgs"."source" IS
  'Who filled this org. user = a real production (the default, and every test org). seed = the development seed''s own org. demo = filled by scripts/seed-demo.mts with sample data; every screen reads this once and labels the whole production as sample data. Per-org rather than per-table so the marker cannot drift between forty-eight tables.';
