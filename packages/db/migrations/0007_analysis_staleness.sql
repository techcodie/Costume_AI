-- Metadata must be able to say it is OLDER THAN THE THING IT DESCRIBES.
--
-- `scene_analyses` already records provider, model and prompt_version, which
-- covers "a different model or prompt produced this". It does not record the
-- PARSER version, and that is the gap that matters most:
--
--   A re-parse can move scene boundaries. Metadata written against the old
--   boundaries stays attached to a scene row that may no longer mean the same
--   thing — same id, different content. Nothing in the row says so, and a
--   costume brief describing a scene that has since been split is wrong in the
--   most expensive way available: quietly, and about a specific scene.
--
-- THE LESSON THIS IS BUILT ON. PARSER_VERSION sat at 0.1.0 through a fix that
-- took a document from 1 scene to 112. The field that existed to detect
-- staleness reported "same version, nothing to do", because a version that
-- never moves actively asserts freshness. The fix there was to move the
-- constant; the fix here is to record it at the point of use, so staleness is
-- a comparison rather than an assumption.
--
-- NO CONFLICT RESOLUTION IS BUILT, deliberately. This does not decide what to
-- do when boundaries move — it makes the situation VISIBLE, so the API can
-- report it and a human can decide. Silent wrongness is the failure being
-- designed out; an unresolved-but-labelled conflict is not.
ALTER TABLE "scene_analyses"
  ADD COLUMN "parser_version" text;

-- Nullable rather than defaulted, and that is deliberate. A row written before
-- this column existed has an UNKNOWN parser version, not the current one, and
-- back-filling it with today's value would manufacture a false claim of
-- freshness — the exact defect above, reintroduced by a DEFAULT clause.
COMMENT ON COLUMN "scene_analyses"."parser_version" IS
  'PARSER_VERSION of the scene this analysis was generated from. NULL means unknown (written before this column existed), which is NOT the same as current.';

-- `generated_at` is what a reader means; `created_at` is what the row means.
-- They are the same instant here, and the alias exists so the API can expose
-- the reader''s word without a second column that can drift from the first.
COMMENT ON COLUMN "scene_analyses"."created_at" IS
  'When this analysis was generated. Exposed as generated_at.';
