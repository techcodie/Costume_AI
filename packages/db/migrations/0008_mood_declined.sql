-- "THE MODEL DECLINED" AND "NOTHING CAME BACK" MUST NOT BE THE SAME NULL.
--
-- The wire schema carries a `"none"` sentinel for exactly this reason: it makes
-- DECLINING an answer the model states rather than an emptiness we infer, and
-- the mood-hallucination check depends on telling the two apart. Then
-- `normaliseExtraction` maps that sentinel to NULL, the column is also NULL
-- when nothing came back, and the distinction the sentinel exists to preserve
-- is destroyed one layer below the place it was created.
--
-- It was found by a content validator reporting 17 false violations: it could
-- not substantiate "missing mood" on a stored row, because a stored row cannot
-- say which kind of null it holds. Skipping the check was the right call at the
-- time and left the gap this closes.
--
-- THREE STATES, and the UI renders all three differently:
--   mood_tag = 'intense'          the model assigned a mood
--   mood_declined = true          the model returned "none" — an ANSWER
--   both null/false               nothing came back — a FAILURE
ALTER TABLE "scene_analyses"
  ADD COLUMN "mood_declined" boolean NOT NULL DEFAULT false;

-- A row cannot both carry a mood and have declined one. The constraint is
-- cheap and it stops the two states drifting into an incoherent third.
ALTER TABLE "scene_analyses"
  ADD CONSTRAINT "scene_analyses_mood_declined_exclusive"
  CHECK (NOT ("mood_declined" AND "mood_tag" IS NOT NULL));

COMMENT ON COLUMN "scene_analyses"."mood_declined" IS
  'TRUE when the model returned the "none" sentinel — a real answer meaning the scene has no content to carry a mood. Distinct from mood_tag IS NULL with mood_declined FALSE, which means nothing came back.';
