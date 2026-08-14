-- The scene's text, WITH the parser's own line classification.
--
-- `scenes.body` is the raw text and nothing else: left-trimmed, no blank-line
-- structure, no indentation. That is fine for hashing a fingerprint and useless
-- for reading, because a screenplay's meaning is carried by its typography —
-- a character cue, a parenthetical, a line of dialogue and a line of action are
-- distinguished by position on the page, not by their words.
--
-- The scene detail panel has to render that distinction, and there are only two
-- ways to get it:
--
--   1. GUESS in the UI, from line width and all-caps and proximity to a known
--      cue. Dialogue wraps around 35 characters and action around 57, so it
--      would mostly work — and "mostly works on a screenplay" is the exact
--      instinct this codebase exists to refuse. The parser already knows, with
--      margins and rules and a corpus behind it.
--
--   2. Keep what the parser decided.
--
-- So the classification is persisted here, per scene, in document order.
-- `[{ "type": "character", "text": "VESNA" }, …]` — ElementType from
-- @costume/screenplay-parser, verbatim.
--
-- This also retires half of an exclusion: `Scene.lineStart`/`lineEnd` are still
-- not stored, because they index an array we do not keep — but the CONTENT they
-- pointed at is now materialised, which is what anybody actually wanted from
-- them.

ALTER TABLE "scenes"
  ADD COLUMN "body_elements" jsonb NOT NULL DEFAULT '[]'::jsonb;
