-- ════════════════════════════════════════════════════════════════════════════
-- 0239 · WHICH POINTS OF A PICTURE'S PROMPT A PERSON CHANGED (sir, on the call of 20 December 2026).
--
-- Sir: "When the AI gives its suggestion for an image — say it has 3 points — and the user wants to change one of
-- them, the user changes that point and then the image is generated."
--
-- Both picture flows now show their prompt as a short list of points, built by code from the board's notes or from
-- the costume record, and a person may change any point before the picture is drawn. The server builds the final
-- prompt from the points through the same template as before, so the fixed words (a photograph, no person, no text…)
-- cannot be removed. The exact words sent are already kept on each picture's receipt; what was not kept is WHICH of
-- them a person wrote instead of the suggestion. These two columns keep it.
--
--   1. moodboard_generations.points_changed — the board's notes a person changed for this picture, by identity, in
--      the shape `notes_used` uses: [{"pictureId", "source": "note"|"change"|"pin", "sourceId"}]. Every one of them
--      is a note the picture was built from, so the list is contained in `notes_used`.
--   2. costume_images.points_changed — the garment prompt's points a person changed: 'garment', 'script', 'chosen',
--      'state'. A point is only changed on a garment picture whose prompt a person edited, and the condition point
--      only on a picture of a condition state.
--
-- THE DEFAULT, AND WHY IT STAYS. An empty list is the truth for every writer that cannot take a changed point: every
-- row already here (nothing could change a point before this), the costume page's older whole-prompt edit (it
-- replaces the prompt; it changes no point), test fixtures, and the app still running the previous release during a
-- deploy — dropping the default would make that app's every picture fail between the migration and the switch. The
-- one route that takes changed points sets the column on every insert (apps/api/src/routes/moodboard-generations.ts,
-- apps/api/src/routes/scripts.ts), and its API tests read the column back.
--
-- Every CHECK below decides the NULL case first, as the repo's CHECK rule requires, though both columns are NOT NULL.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. A BOARD'S PICTURE ────────────────────────────────────────────────────
ALTER TABLE "moodboard_generations"
  ADD COLUMN "points_changed" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint

-- A list (CASE first: a non-array is FALSE, never UNKNOWN), every element an object naming all three keys of a note
-- (`@>` alone matches a partial object, so `{}` would be contained in anything), and every element one of the notes
-- the picture was built from. `notes_used` is NOT NULL and an array by its own CHECK.
ALTER TABLE "moodboard_generations"
  ADD CONSTRAINT "moodboard_generations_points_changed_used"
  CHECK (
    CASE WHEN "points_changed" IS NOT NULL AND jsonb_typeof("points_changed") = 'array'
      THEN NOT jsonb_path_exists("points_changed",
                 '$[*] ? (@.type() != "object" || !(exists(@.pictureId)) || !(exists(@.source)) || !(exists(@.sourceId)))')
           AND "notes_used" @> "points_changed"
      ELSE false END
  );--> statement-breakpoint

COMMENT ON COLUMN "moodboard_generations"."points_changed" IS
  'The notes a person changed before this picture was drawn, by identity ({pictureId, source, sourceId}, as notes_used). Empty: the prompt was built from the notes as written. The changed words are in the receipt''s prompt.';--> statement-breakpoint

-- ── 2. A GARMENT PICTURE ────────────────────────────────────────────────────
ALTER TABLE "costume_images"
  ADD COLUMN "points_changed" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint

-- Only the four points the garment prompt has, and no NULL element (array_position finds a NULL, so the test is
-- total; `<@` over an array with no NULL in it is total too).
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_points_changed_known"
  CHECK (
    "points_changed" IS NOT NULL
    AND array_position("points_changed", NULL) IS NULL
    AND "points_changed" <@ ARRAY['garment', 'script', 'chosen', 'state']::text[]
  );--> statement-breakpoint

-- A changed point is an edited prompt, and only a garment picture has points: a plate of the whole costume does not.
-- `prompt_source` and `scope` are NOT NULL (0028), so each comparison is total.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_points_changed_by_hand"
  CHECK (
    "points_changed" IS NOT NULL
    AND (cardinality("points_changed") = 0 OR ("prompt_source" = 'user_edited' AND "scope" = 'garment'))
  );--> statement-breakpoint

-- The condition point exists only on a picture of a condition state. array_position is NULL when 'state' is absent,
-- and `IS NULL` / `IS NOT NULL` are total.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_points_changed_state_needs_a_state"
  CHECK (
    "points_changed" IS NOT NULL
    AND (array_position("points_changed", 'state') IS NULL OR "state_name" IS NOT NULL)
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."points_changed" IS
  'The garment prompt''s points a person changed before drawing: garment, script, chosen, state. Empty: drawn from the costume record as it stands, or (prompt_source user_edited) from a whole prompt typed on the costume page.';
