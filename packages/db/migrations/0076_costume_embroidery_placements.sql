-- A DESIGN IS WORKED IN MORE THAN ONE PLACE, AND THE RECORD HELD ONLY ONE.
--
-- `config.embroidery.placement` is a single object: one preset, one x/y, one
-- scale, one rotation. A chest motif and a back panel are TWO pieces of work on
-- one costume — a workshop prices them separately and stitches them in separate
-- hoopings — and the record could express only whichever was saved last.
--
-- So this converts the stored single placement into a one-element `placements`
-- array, and `normalizeEmbroidery` writes only that shape from here on.
--
-- ── CLEANING THE DATA AND FIXING THE WRITE PATH ARE TWO JOBS ──
--
-- This migration is the first job only. CLAUDE.md records why that distinction
-- needs saying out loud: 0038 cleaned the vocabulary rows that existed while
-- `seedVocabulary` carried on re-creating them, so a fresh org offered `muted`
-- and `dark` as colours and every development database looked correct. The
-- second job is in apps/api/src/routes/costumes.ts, where `normalizePlacements`
-- accepts the legacy `placement` on input — a page held open across a rebuild
-- still writes it — and emits `placements` regardless.
--
-- ── THE ID IS MINTED, NOT DERIVED FROM A POSITION ──
--
-- Each converted placement gets a `gen_random_uuid()`. CLAUDE.md's rule, in its
-- third and fourth shapes: an identity taken from a position stops being that
-- row's identity the moment somebody reorders the list, and does it silently,
-- and a key built from mutable content unmounted a palette row on every
-- keystroke. A placement is reordered, inserted and removed while somebody
-- works, so it needs a handle that none of those change.
--
-- ── WHAT THIS DOES NOT TOUCH ──
--
-- Rows whose `embroidery` is JSON null — every costume that has never been
-- through the studio, which is most of them. `config -> 'embroidery' ->
-- 'placement'` is SQL NULL for those, so the WHERE excludes them without a
-- special case.
--
-- Rows that somehow already carry `placements` are excluded too, so this is
-- re-runnable and cannot wrap an already-converted list inside another array.
--
-- No column is added, dropped or retyped: `config` is jsonb and stays jsonb.
-- There is nothing here for a CHECK to guard, because the shape this writes is
-- not expressible as a column constraint — the API's normaliser is the guard,
-- and apps/api/test/costume-premises.test.ts is what holds it.

UPDATE "costumes"
SET "config" = jsonb_set(
      "config" #- '{embroidery,placement}',
      '{embroidery,placements}',
      jsonb_build_array(
        ("config" -> 'embroidery' -> 'placement')
          || jsonb_build_object('id', gen_random_uuid()::text)
      )
    )
WHERE jsonb_typeof("config" -> 'embroidery' -> 'placement') = 'object'
  AND "config" -> 'embroidery' -> 'placements' IS NULL;--> statement-breakpoint

COMMENT ON COLUMN "costumes"."config" IS
  'The costume specification as one jsonb document: colours, fabric, components, accessories, and the embroidery design. As of 0076 the design holds `placements` — a non-empty array, each entry with a minted `id` — rather than a single `placement`, because a chest motif and a back panel are two pieces of work that a workshop prices separately. Replaced WHOLESALE on PATCH so that clearing a key is expressible; the lost update that makes possible is refused by the `version` token rather than merged, see apps/api/src/routes/costumes.ts.';
