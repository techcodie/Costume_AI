-- THE CONSTRAINT ENCODED THE BUG IT WAS GUARDING.
--
-- 0021 re-keyed a parsed scene's analysis onto `p:<fingerprint>` so it survives
-- a re-parse. The first write after that failed:
--
--   new row for relation "scene_analyses" violates check constraint
--   "scene_analyses_key_shape"
--
-- because the constraint was:
--
--   (scene_id IS NOT NULL AND breakdown_key = scene_id::text)
--   OR (scene_id IS NULL AND (breakdown_key LIKE 'm:%' OR breakdown_key LIKE 'a:%'))
--
-- It REQUIRED the parsed form to be the row uuid — the exact property that made
-- analyses die on re-parse. The rule and the defect were the same sentence, so
-- changing the code without changing the rule could only fail.
--
-- 0021's backfill did not hit it only because every surviving row was already
-- `m:`-keyed; there were no parsed rows left to rewrite. A migration that
-- appears to succeed because there was nothing to migrate is not a migration
-- that was verified.
--
-- ── THE NEW SHAPE STANDS ALONE ──
--
-- It says nothing about `scene_id`, deliberately. `scene_id` is now a
-- convenience join that may be NULL — and a CHECK referencing a nullable
-- column is satisfied by UNKNOWN, which is how this schema has been bitten
-- before. The key's shape is a fact about the key.
ALTER TABLE "scene_analyses"
  DROP CONSTRAINT "scene_analyses_key_shape";--> statement-breakpoint

ALTER TABLE "scene_analyses"
  ADD CONSTRAINT "scene_analyses_key_shape" CHECK (
    "breakdown_key" ~ '^p:[0-9a-f]{16,64}$'
    OR "breakdown_key" ~ '^m:[0-9a-f]{8,64}$'
    OR "breakdown_key" ~ '^a:[0-9]+$'
  );--> statement-breakpoint

COMMENT ON CONSTRAINT "scene_analyses_key_shape" ON "scene_analyses" IS
  'The key is one of three DERIVED forms, all of which survive a re-parse: p:<fingerprint>, m:<hash>, a:<seq>. It deliberately says nothing about scene_id, which is nullable — a CHECK over a nullable column is satisfied by UNKNOWN.';
