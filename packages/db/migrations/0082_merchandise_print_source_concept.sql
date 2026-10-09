-- A generated Design Request concept becomes a selectable Merchandise print
-- source, alongside the existing moodboard-image one. packages/db is Ritik's;
-- this is a proposal, same discipline 0080/0081 recorded for themselves.
--
-- ── A DISCRIMINATED PAIR, THE SAME SHAPE `moodboards.subject_kind` AND
--    `design_requests.target_kind` ALREADY USE ──
--
-- `merchandise_designs` gains `print_source_kind` (`moodboard_image` |
-- `design_request_concept`, nullable — nullable because "no print chosen" is
-- a real, common state, same as today) and a second nullable FK,
-- `print_source_design_request_concept_id`, beside the existing
-- `print_source_moodboard_image_id`. Exactly one of the two id columns is
-- populated when a kind is set; neither is when it is not.
--
-- ── WHY NEITHER ID COLUMN IS REQUIRED NOT NULL GIVEN ITS OWN KIND ──
--
-- Both FKs are `ON DELETE SET NULL` — a design must survive its print source
-- being deleted, the same reasoning 0080's header already gives for the
-- moodboard-image column. Requiring `print_source_design_request_concept_id
-- IS NOT NULL` whenever `print_source_kind = 'design_request_concept'` would
-- reproduce the exact bug 0081 found and fixed on
-- `design_requests_target_matches_kind`: deleting the concept would set the
-- column NULL and the row would then violate its own CHECK, failing the
-- DELETE itself. So the kind survives a deletion as an honest orphan
-- (`print_source_kind` stays set, both id columns null) rather than being
-- silently reset to "no print" — "collect, do not apply", same as
-- `design_requests.targetOrphaned` already reports. The API layer is what
-- requires the matching id to be present at CREATE time (nothing in this
-- schema can express the cross-table check "a kind was actually chosen with
-- a real id" without also forbidding the orphan state the FK produces
-- later) — the same split 0081 already uses between its CHECK and its route.
--
-- ── THE OTHER ID COLUMN IS FORBIDDEN, NOT MERELY UNREQUIRED ──
--
-- A row naming `design_request_concept` must not also carry a (possibly
-- stale) `print_source_moodboard_image_id`, and vice versa — the CHECK's
-- middle two arms say so explicitly, so the two sources can never both be
-- "set" on one row even transiently.
--
-- ── NOTHING ELSE CHANGES ABOUT HOW A PRINT RENDERS ──
--
-- `MerchandiseCustomizer.tsx` already renders a print as a plain
-- `<img src>` positioned over the garment canvas by `config.printPlacement`
-- — never composited into the canvas itself, unlike embroidery. A concept's
-- presigned URL slots into that exact same `<img>`; no second renderer, no
-- change to `composeOnGarment` or the embroidery pipeline.

ALTER TABLE "merchandise_designs" ADD COLUMN "print_source_kind" text;--> statement-breakpoint
ALTER TABLE "merchandise_designs" ADD COLUMN "print_source_design_request_concept_id" uuid;--> statement-breakpoint

-- Backfill: every existing row with a moodboard print source already chosen
-- is labelled with the kind it has always implicitly had. Nothing else to
-- backfill — a row with no print source gets no kind, which is correct.
UPDATE "merchandise_designs" SET "print_source_kind" = 'moodboard_image'
  WHERE "print_source_moodboard_image_id" is not null;--> statement-breakpoint

ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_print_source_kind_valid" CHECK (
  "print_source_kind" is null or "print_source_kind" in ('moodboard_image', 'design_request_concept')
);--> statement-breakpoint

-- `print_source_kind IS NOT NULL` IS REPEATED IN EACH OF THE LAST TWO ARMS,
-- DELIBERATELY. `design_requests_target_matches_kind` (0081) gets away with
-- a bare `target_kind = 'merchandise'` because `target_kind` there is NOT
-- NULL — the comparison can never go UNKNOWN. `print_source_kind` here IS
-- nullable (see above), so `print_source_kind = 'moodboard_image'` against a
-- NULL kind is UNKNOWN, not FALSE, and `UNKNOWN or UNKNOWN or UNKNOWN` is
-- UNKNOWN — a CHECK admits a row unless it is FALSE. Caught live: a first
-- version of this CHECK, written without the explicit `is not null`, let a
-- NULL-kind row with a dangling id straight through; the "IS NOT NULL first"
-- rule this file's own CLAUDE.md states exists exactly for this shape, and
-- it applies to an equality comparison just as much as to a regex.
ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_print_source_matches_kind" CHECK (
  (
    "print_source_kind" is null
    and "print_source_moodboard_image_id" is null
    and "print_source_design_request_concept_id" is null
  ) or (
    "print_source_kind" is not null and "print_source_kind" = 'moodboard_image'
    and "print_source_design_request_concept_id" is null
    -- print_source_moodboard_image_id itself is NOT required here — see the
    -- file header on why the ON DELETE SET NULL FK would otherwise fail the
    -- very DELETE it exists to survive.
  ) or (
    "print_source_kind" is not null and "print_source_kind" = 'design_request_concept'
    and "print_source_moodboard_image_id" is null
    -- print_source_design_request_concept_id likewise not required — same
    -- reason, same precedent.
  )
);--> statement-breakpoint

ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_print_source_concept_fk"
  FOREIGN KEY ("print_source_design_request_concept_id")
  REFERENCES "public"."design_request_concepts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "merchandise_designs_print_source_concept_idx"
  ON "merchandise_designs" USING btree ("print_source_design_request_concept_id");
