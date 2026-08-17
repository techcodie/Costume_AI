-- AN ANALYSIS BELONGS TO A SCENE IN THE BREAKDOWN, NOT TO A ROW IN `scenes`.
--
-- `scene_analyses.scene_id` was NOT NULL and pointed at a parsed row. That was
-- right while every scene was a parsed row. It stopped being right the moment
-- the breakdown could contain scenes that are not rows:
--
--   a merged scene   exists only as the result of applying the log
--   an added scene   is not in the script at all
--
-- Neither has a `scenes` row, so neither could carry a costume brief — the
-- feature would have been "you can merge scenes, and then never analyse them",
-- which is worse than not merging.
--
-- SO ANALYSES ARE KEYED ON THE BREAKDOWN SCENE'S IDENTITY:
--
--   parsed scene   the row's uuid, as text        (unchanged in meaning)
--   merged scene   m:<hash of constituent fingerprints>
--   added scene    a:<log seq>
--
-- All three are DERIVED and stable across a re-parse, which is the same
-- property the operation log relies on. `scene_id` stays as a foreign key for
-- parsed scenes — it is what joins an analysis to its text — and is NULL for
-- the two synthetic kinds.
--
-- SCRIPT_ID IS NOT OPTIONAL, and not denormalisation for speed. `a:5` is the
-- fifth log entry OF ONE SCRIPT; without the script the key is ambiguous
-- across the org and two scripts would silently share a brief. The merged key
-- is a content hash and would not collide in practice, but "in practice" is
-- not what a unique index enforces.

ALTER TABLE "scene_analyses" ADD COLUMN "script_id" uuid REFERENCES "scripts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "scene_analyses" ADD COLUMN "breakdown_key" text;--> statement-breakpoint

-- Backfill: every existing analysis belongs to a parsed scene, so its key is
-- that scene's id and its script is that scene's script.
UPDATE "scene_analyses" a
   SET "script_id" = s."script_id",
       "breakdown_key" = a."scene_id"::text
  FROM "scenes" s
 WHERE s."id" = a."scene_id";--> statement-breakpoint

-- Nothing may be left unkeyed. If a row survives the backfill it has no scene,
-- which cannot happen through the FK — and if it somehow did, failing here is
-- the correct outcome rather than a NULL key that joins to nothing.
ALTER TABLE "scene_analyses" ALTER COLUMN "script_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "scene_analyses" ALTER COLUMN "breakdown_key" SET NOT NULL;--> statement-breakpoint

-- Null for a merged or added scene, which has no row to point at.
ALTER TABLE "scene_analyses" ALTER COLUMN "scene_id" DROP NOT NULL;--> statement-breakpoint

-- A parsed analysis must still name its row; a synthetic one must not.
-- Written NULL-safe on purpose: `scene_id IS NULL` is a boolean, never
-- unknown, so this constraint cannot be satisfied by UNKNOWN the way
-- `body->>'kind' = kind` was. See docs/parser-design.md §3.
ALTER TABLE "scene_analyses"
  ADD CONSTRAINT "scene_analyses_key_shape"
  CHECK (
    ("scene_id" IS NOT NULL AND "breakdown_key" = "scene_id"::text)
    OR ("scene_id" IS NULL AND ("breakdown_key" LIKE 'm:%' OR "breakdown_key" LIKE 'a:%'))
  );--> statement-breakpoint

-- ONE CURRENT ANALYSIS PER BREAKDOWN SCENE.
--
-- The old index was on scene_id, which is now NULL for every synthetic scene —
-- and a partial unique index does not constrain NULLs, so merged scenes would
-- have accumulated silent duplicates and the UI would have rendered whichever
-- one the planner returned first.
DROP INDEX IF EXISTS "scene_analyses_one_current";--> statement-breakpoint
CREATE UNIQUE INDEX "scene_analyses_one_current"
  ON "scene_analyses" ("script_id", "breakdown_key") WHERE "is_current";--> statement-breakpoint
CREATE INDEX "scene_analyses_script_key_idx"
  ON "scene_analyses" ("script_id", "breakdown_key");--> statement-breakpoint

COMMENT ON COLUMN "scene_analyses"."breakdown_key" IS
  'Identity of the scene in the applied breakdown: a scenes.id for a parsed scene, m:<hash> for a merged one, a:<seq> for an added one. Stable across a re-parse.';--> statement-breakpoint
COMMENT ON COLUMN "scene_analyses"."scene_id" IS
  'The parsed row this analysis describes, or NULL when the breakdown scene is merged or added and therefore has no row.';
