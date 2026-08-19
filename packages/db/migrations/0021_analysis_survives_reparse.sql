-- AN ANALYSIS MUST SURVIVE A RE-PARSE. IT DID NOT, AND NOTHING SAID SO.
--
-- Measured 2026-08-20: a re-parse of two scripts reported `conflicts: 0` and
-- deleted ~500 scene_analyses rows — 196 scenes of paid model output. The
-- conflict count was correct and was read as covering more than it did: it
-- reports operations that failed to reapply, and none did.
--
-- ── THE TWO REASONS IT WAS LOST ──
--
-- 1. THE FOREIGN KEY CASCADED. `scene_id REFERENCES scenes(id) ON DELETE
--    CASCADE`. A re-parse replaces the scene rows, so the cascade took the
--    analyses with them. Deleting the TEXT a scene was analysed from is not a
--    reason to delete the ANALYSIS.
--
-- 2. THE KEY WAS A ROW ID WEARING A DERIVED KEY'S NAME. 0011 introduced
--    `breakdown_key` and its comment says all three forms are "DERIVED and
--    stable across a re-parse". Two of them are:
--
--      merged   m:<hash of constituent fingerprints>   derived, stable
--      added    a:<log seq>                            derived, stable
--      parsed   the scenes row uuid, as text           NOT STABLE
--
--    The commonest case was the unstable one, and the comment asserted
--    otherwise, so nothing looked again.
--
-- ── THE CORRECTION, AND IT IS NOT A NEW DESIGN ──
--
-- Two tables in this schema already get this right and both survived the same
-- re-parse untouched:
--
--   costume_looks           keys on script_id + a derived costume key
--   breakdown_operations    anchors on FINGERPRINTS, never on row ids
--
-- A parsed scene's analysis now keys on `p:<fingerprint>` — the content hash
-- the operation log already trusts. Same identity, same survival property, and
-- the claim in 0011's comment becomes true of all three forms rather than two.
--
-- `scene_id` stays as the convenience join to a scene's text and becomes
-- ON DELETE SET NULL: when the row it pointed at is replaced, the analysis
-- keeps its content, its cost and its provenance, and simply stops pointing at
-- a row until the next read re-attaches it by key.

ALTER TABLE "scene_analyses"
  DROP CONSTRAINT "scene_analyses_scene_id_scenes_id_fk";--> statement-breakpoint

ALTER TABLE "scene_analyses"
  ADD CONSTRAINT "scene_analyses_scene_id_scenes_id_fk"
  FOREIGN KEY ("scene_id") REFERENCES "scenes"("id") ON DELETE SET NULL;--> statement-breakpoint

/*
 * BACKFILL: rewrite a parsed row's key from its uuid to its fingerprint.
 *
 * Only rows whose scene still exists can be rewritten — for anything already
 * orphaned the fingerprint is unrecoverable, and inventing one would attach an
 * analysis to whatever scene happened to hash the same. Those rows keep their
 * old key and are simply never matched again, which is what they already were.
 */
UPDATE "scene_analyses" a
   SET "breakdown_key" = 'p:' || s."fingerprint"
  FROM "scenes" s
 WHERE s."id"::text = a."breakdown_key";--> statement-breakpoint

COMMENT ON COLUMN "scene_analyses"."breakdown_key" IS
  'The breakdown scene''s DERIVED identity: p:<fingerprint> parsed, m:<hash> merged, a:<seq> added. All three survive a re-parse — the parsed form used to be a row uuid and did not, which cost ~500 rows of model output in one re-parse.';
