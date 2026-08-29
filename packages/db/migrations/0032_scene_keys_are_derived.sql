-- NEVER STORE A REFERENCE TO A ROW THAT A RE-PARSE REBUILDS.
--
-- ── THE SAME DEFECT AS 0021's, ONE COLUMN OVER ──
--
-- `costume_looks.scene_keys` stored `scene.id` — a scene ROW UUID. A re-parse
-- deletes every scene row and inserts new ones, so every stored key points at
-- nothing. Measured on the dev database after one re-parse:
--
--     costume_looks.scene_keys      (row uuid)          0 of 304 resolve
--     scene_analyses.breakdown_key  (p:<fingerprint>)   194 of 194 resolve
--
-- Same database, same re-parse, same twelve-minute window. The derived scheme
-- came through it intact and the row uuids did not.
--
-- 0021 moved `scene_analyses` off row uuids for exactly this reason, and a
-- later fix moved `costume_key` off them too — by hashing the DERIVED keys.
-- That fix read the row uuids, converted them, and wrote the unconverted ones
-- straight back into the column beside it. The bug survived its own repair.
--
-- ── WHY IT NEVER FAILED ──
--
-- This is the dangerous half. An unresolvable key does not error. Every
-- consumer does `.map(k => byKey.get(k)).filter(defined)`, so a key that
-- resolves to nothing simply is not there — and a span of four scenes silently
-- becomes a span of one, or of none. Downstream that is a shorter prompt, a
-- lower cost projection, or a model answering about less script than it was
-- meant to see. All of which look exactly like a real short answer.
--
-- The column is currently read by one function and consumed by nothing, so no
-- output has been generated from a broken span: every look and every scene
-- analysis in this database predates the re-parse. The fix is not a rescue. It
-- is closing the hole before the spec that was about to be built lands on it.
--
-- ── THE VOCABULARY IS THE ENFORCEMENT ──
--
-- `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added — the scheme
-- that already exists — plus `u:` for an entry that is NOT a derived key and
-- cannot be resolved to a scene.
--
-- `u:` rather than dropping the entry, because "this span had a scene we can no
-- longer name" and "this span had fewer scenes" are different facts and only
-- one of them is the model being terse. It keeps the old value after the colon,
-- so nothing is destroyed and a reader can see what it used to be.
--
-- The CHECK is the part that lasts. A uuid cannot be written to this column
-- again by anyone, including a future writer who has not read any of this.

-- Existing entries are row uuids. Marked as what they are before the
-- constraint that forbids them is added. `array_agg ... ORDER BY ord` keeps the
-- span in order: the array is positional and reordering it would relabel which
-- scene came first.
UPDATE "costume_looks" SET "scene_keys" = (
  SELECT array_agg(CASE WHEN k ~ '^[pma]:' THEN k ELSE 'u:' || k END ORDER BY ord)
  FROM unnest("scene_keys") WITH ORDINALITY AS t(k, ord)
)
WHERE EXISTS (SELECT 1 FROM unnest("scene_keys") k WHERE k !~ '^[pma]:');--> statement-breakpoint

-- EVERY ENTRY CARRIES ITS KIND.
--
-- ── WHY IT IS A REGEX OVER A JOINED STRING ──
--
-- The obvious form is `bool_and(k ~ '^[pmau]:')` over `unnest`, and Postgres
-- rejects it outright: a CHECK may not contain a subquery. So the array is
-- joined on a newline and the assertion is made NEGATIVELY — there must be no
-- line that fails to start with a valid prefix.
--
-- Negative because `~` means "matches SOMEWHERE". A positive pattern would be
-- satisfied by one good element in an array of bad ones, which is precisely
-- the row this exists to reject.
--
-- `(?n)` is newline-sensitive matching, so `^` anchors at every element.
--
-- An element containing a newline splits into two lines and both are checked,
-- so it fails CLOSED rather than smuggling a bad value past on the tail.
--
-- ── TWO HOLES, BOTH CLOSED EXPLICITLY ──
--
-- An EMPTY array joins to the empty string, where `^(?![pmau]:)` matches at
-- position 0 — so the naked regex would reject `{}`. A costume with no scenes
-- is refused elsewhere and this is not the place to relitigate it, so
-- `cardinality = 0` is allowed on its own.
--
-- A NULL ELEMENT is SKIPPED by `array_to_string`, so `{p:abc, NULL}` joins to
-- `p:abc` and passes a check it should fail. `scene_keys` being NOT NULL says
-- nothing about its elements. The second conjunct is the only thing standing
-- between that row and the table.
ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_scene_keys_are_derived"
  CHECK (
    (
      cardinality("scene_keys") = 0
      OR array_to_string("scene_keys", chr(10)) !~ '(?n)^(?![pmau]:)'
    )
    AND array_position("scene_keys", NULL) IS NULL
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."scene_keys" IS
  'The span''s scenes as DERIVED keys: p:<fingerprint> parsed, m:<hash> merged, a:<seq> added, u:<old value> for an entry that is not a derived key and cannot be resolved. Never row uuids — a re-parse replaces every scene row, and 0 of 304 stored uuids resolved after one. Positional: the order is the order of the span.';
