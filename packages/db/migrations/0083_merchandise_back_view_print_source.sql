-- Independent front/back print sources on one Merchandise design (Phase 4
-- of the customisation-engine upgrade). packages/db is Ritik's; this is a
-- proposal, same discipline 0080/0081/0082 recorded for themselves.
--
-- ── THE EXISTING `print_source_*` COLUMNS ARE NOW "FRONT'S" — RENAMED IN
--    MEANING ONLY, NEVER IN NAME ──
--
-- Before this migration a design had exactly one print source, full stop.
-- `config.view` already defaulted every design to `'front'` (0080), so the
-- existing `print_source_kind`/`print_source_moodboard_image_id`/
-- `print_source_design_request_concept_id` columns were ALWAYS the front
-- view's source in practice — they just never had to say so, because there
-- was no other view to be confused with. Renaming them to `front_print_
-- source_*` would be a breaking change for zero behavioural gain (every
-- existing row, every existing API consumer, every existing test already
-- reads and writes these exact column names); this migration leaves them
-- untouched and ADDS their back-view counterpart instead. A reader meeting
-- a bare `print_source_kind` after this migration should read it as
-- "the front view's", and `apps/api/routes/merchandise.ts` comments say so.
--
-- ── THE BACK COLUMNS ARE THE IDENTICAL SHAPE, SAME DISCRIMINATED PAIR ──
--
-- Same CHECK shape as 0082's, including the same "IS NOT NULL first" fix
-- that phase found and fixed on the front columns — written correctly here
-- the first time, not rediscovered.
--
-- ── WHY THIS IS A SCHEMA CHANGE AND NOT MORE jsonb ──
--
-- A print source is a real foreign-key relationship with real orphan
-- semantics (ON DELETE SET NULL, reported honestly) — that needs an
-- indexed, constrained column to mean anything. Embroidery's own
-- artwork reference does NOT get this treatment (see
-- `apps/api/routes/costumes.ts`'s own `EmbroideryDesign.sourceKey`): it is
-- a derived storage key living inside opaque jsonb, because nothing ever
-- queries "which designs use this embroidery artwork" the way the print
-- source needs "which designs print this moodboard image" to survive a
-- deletion honestly. This migration keeps that same split: print source
-- front/back are real columns; embroidery front/back stay inside
-- `merchandise_designs.config`, unchanged in column count.

ALTER TABLE "merchandise_designs" ADD COLUMN "back_print_source_kind" text;--> statement-breakpoint
ALTER TABLE "merchandise_designs" ADD COLUMN "back_print_source_moodboard_image_id" uuid;--> statement-breakpoint
ALTER TABLE "merchandise_designs" ADD COLUMN "back_print_source_design_request_concept_id" uuid;--> statement-breakpoint

ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_back_print_source_kind_valid" CHECK (
  "back_print_source_kind" is null or "back_print_source_kind" in ('moodboard_image', 'design_request_concept')
);--> statement-breakpoint

ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_back_print_source_matches_kind" CHECK (
  (
    "back_print_source_kind" is null
    and "back_print_source_moodboard_image_id" is null
    and "back_print_source_design_request_concept_id" is null
  ) or (
    "back_print_source_kind" is not null and "back_print_source_kind" = 'moodboard_image'
    and "back_print_source_design_request_concept_id" is null
  ) or (
    "back_print_source_kind" is not null and "back_print_source_kind" = 'design_request_concept'
    and "back_print_source_moodboard_image_id" is null
  )
);--> statement-breakpoint

ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_back_print_source_image_fk"
  FOREIGN KEY ("back_print_source_moodboard_image_id")
  REFERENCES "public"."moodboard_images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchandise_designs" ADD CONSTRAINT "merchandise_designs_back_print_source_concept_fk"
  FOREIGN KEY ("back_print_source_design_request_concept_id")
  REFERENCES "public"."design_request_concepts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "merchandise_designs_back_print_source_image_idx"
  ON "merchandise_designs" USING btree ("back_print_source_moodboard_image_id");--> statement-breakpoint
CREATE INDEX "merchandise_designs_back_print_source_concept_idx"
  ON "merchandise_designs" USING btree ("back_print_source_design_request_concept_id");
