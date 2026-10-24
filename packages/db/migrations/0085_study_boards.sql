-- STUDY BOARDS — the Students workspace's own moodboard, beside the production
-- boards 0073 created. packages/db is Ritik's; this is a proposal, the same
-- discipline 0073 and 0079-0084 already recorded for themselves.
--
-- ══ WHY A THIRD SUBJECT, NOT A SECOND TABLE ══
--
-- A designer's board belongs to something the script defines: a character, or
-- one costume (0073). A student's board belongs to a QUESTION — "1920s Bengal
-- silhouettes", "a surreal editorial concept" — which no script row names. So
-- the SUBJECT is new and the IMAGES are not: a study board's pins are ordinary
-- `moodboard_images` rows carrying ordinary annotations. Upload, categories,
-- notes and annotations keep one implementation and one set of constraints. A
-- parallel `study_board_images` table would be the same image stored twice
-- under two sets of rules, and the two would drift.
--
-- `subject_kind = 'study'` has NO production subject: `character_id`,
-- `script_id` and `costume_key` are all NULL. It is a third arm of the
-- existing discriminated CHECK, not a new idiom, and the CHECK stays total by
-- construction for the reason 0073 gives: every leaf is `subject_kind = ...`
-- (NOT NULL) or `is null`/`is not null`.
--
-- ══ THE FOUR STUDY FIELDS, AND WHY ONLY A STUDY BOARD CARRIES THEM ══
--
-- brief    — what the board is for, in the student's own words. Nullable: a
--            board can exist before anybody has written down why.
-- keywords — mood words ("faded", "opulent"), at most 12, each 1-32
--            characters with no leading or trailing blank. NOT NULL with
--            '{}': "no keywords yet" is a real, common state and one spelling
--            of it is enough.
-- palette  — the board's colour story as lowercase #rrggbb, at most 12. NOT
--            NULL with '{}', same reasoning. Hex rather than colour words: the
--            colours are picked from the pins' own pixels (median cut, in the
--            browser, no model call) or chosen with a colour picker, and a hex
--            is what both of those produce. Naming a colour is a decision the
--            student makes in the brief, not a lookup this column performs.
-- sources  — the student's credits for the images on the board, free text.
--            Nullable. A study board is coursework, and coursework cites.
--
-- A production board carries none of them. One CHECK per column refuses a
-- brief, sources, keywords or a palette on a character or costume board, so
-- the two kinds of board cannot quietly become one kind.
--
-- ══ NO ASSIGNMENT, COURSE, DEADLINE OR GRADE COLUMN ══
--
-- None of those exist anywhere in this schema yet, and a free-text "due date"
-- here would be the first fact of an assignment system smuggled in through a
-- moodboard. docs/students-workspace-backend-handoff.md is the proposal for
-- that system; when it exists, a study board gains a foreign key to an
-- assignment, not a string that resembles one.
--
-- ══ THE ARRAY CHECKS, AND THE NULL HOLE ══
--
-- `array_to_string` SKIPS a NULL element, so a per-line regex over the joined
-- array cannot see one. Each array CHECK therefore refuses a NULL element with
-- `array_position(..., NULL) is null` — the 0032/0055 shape — and refuses
-- control characters outright, so one element containing a newline cannot
-- pose as two well-formed lines of the per-line regex. Every leaf is then
-- TRUE or FALSE: both columns are NOT NULL, `cardinality` of a non-NULL array
-- is never NULL, and `array_to_string` of one never is either.
--
-- Uniqueness inside an array is the API's job. A CHECK cannot compare one
-- element with another without a helper function, and adding one to the
-- schema for this guarantee is more machinery than the guarantee is worth.

ALTER TABLE "moodboards" DROP CONSTRAINT "moodboards_subject_kind_valid";--> statement-breakpoint
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_subject_kind_valid"
  CHECK ("subject_kind" in ('character','costume','study'));--> statement-breakpoint

ALTER TABLE "moodboards" DROP CONSTRAINT "moodboards_subject_matches_kind";--> statement-breakpoint
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_subject_matches_kind" CHECK (
  (
    "subject_kind" = 'character'
    and "character_id" is not null
    and "script_id" is null
    and "costume_key" is null
  ) or (
    "subject_kind" = 'costume'
    and "character_id" is null
    and "script_id" is not null
    and "costume_key" is not null
  ) or (
    "subject_kind" = 'study'
    and "character_id" is null
    and "script_id" is null
    and "costume_key" is null
  )
);--> statement-breakpoint

ALTER TABLE "moodboards" ADD COLUMN "brief" text;--> statement-breakpoint
ALTER TABLE "moodboards" ADD COLUMN "keywords" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "moodboards" ADD COLUMN "palette" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "moodboards" ADD COLUMN "sources" text;--> statement-breakpoint

-- NULL first: most boards carry no brief, and that is not the row this refuses.
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_brief_shape" CHECK (
  "brief" is null
  or ("subject_kind" = 'study' and length(btrim("brief")) > 0 and length("brief") <= 1000)
);--> statement-breakpoint

ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_sources_shape" CHECK (
  "sources" is null
  or ("subject_kind" = 'study' and length(btrim("sources")) > 0 and length("sources") <= 2000)
);--> statement-breakpoint

ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_keywords_shape" CHECK (
  cardinality("keywords") = 0
  or (
    "subject_kind" = 'study'
    and cardinality("keywords") <= 12
    and array_position("keywords", NULL) is null
    and array_to_string("keywords", '') !~ '[[:cntrl:]]'
    and array_to_string("keywords", chr(10)) !~ '(?n)^$'
    and array_to_string("keywords", chr(10)) !~ '(?n)^[[:blank:]]'
    and array_to_string("keywords", chr(10)) !~ '(?n)[[:blank:]]$'
    and array_to_string("keywords", chr(10)) !~ '(?n)^.{33}'
  )
);--> statement-breakpoint

ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_palette_shape" CHECK (
  cardinality("palette") = 0
  or (
    "subject_kind" = 'study'
    and cardinality("palette") <= 12
    and array_position("palette", NULL) is null
    and array_to_string("palette", '') !~ '[[:cntrl:]]'
    and array_to_string("palette", chr(10)) !~ '(?n)^(?!#[0-9a-f]{6}$)'
  )
);
