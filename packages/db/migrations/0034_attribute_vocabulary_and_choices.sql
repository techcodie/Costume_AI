-- SPECIFIED IS WHAT THE SCRIPT SAYS. CHOSEN IS A DESIGN DECISION.
--
-- The image path's founding rule is that a prompt may add craft and never
-- attributes, and it is enforced mechanically. That rule is intact and it does
-- not solve the problem it was written for: it stops the PROMPT inventing an
-- attribute, and it cannot stop the IMAGE showing one, because a shirt cannot
-- be rendered without a colour. Say nothing and the renderer picks one —
-- silently, differently in each scope, with no record that a choice was made.
--
-- These two tables make that choice explicit, recorded and editable.
--
-- ══════════════════════════════════════════════════════════════════════
-- attribute_vocabulary — CONTROLLED, AND IT GROWS BY AN AUTHORED ACT
-- ══════════════════════════════════════════════════════════════════════
--
-- `specified` matches against a closed hardcoded list of 232 words, and that
-- list stays closed: it is matched against the WRITER's text to decide what the
-- script said, so widening it changes what every existing garment is read as
-- saying, retroactively and silently.
--
-- `chosen` is ours, so its vocabulary is ours to extend — and a closed list
-- here would mean a costume designer cannot say `oxblood` or `houndstooth`,
-- which is a test constraining the product.
--
-- ── A TERM NEVER ARRIVES AS A SIDE EFFECT ──
--
-- `added_by` is NOT NULL. Every row has an author, the same provenance shape as
-- an edited prompt. The proposer's JSON schema is an enum built from THIS TABLE
-- as it stands, so a word the model invents is a schema violation rather than a
-- new row. A vocabulary that grows when a model uses a word is not a controlled
-- vocabulary; it is a log of whatever the model said.
--
-- ── AND WHY THE ADD PATH HAS A GUARD THE SCHEMA CANNOT EXPRESS ──
--
-- The bare prompt template must contain no attribute word — that assertion is
-- the strong mechanical form the whole guarantee rests on. It passes today
-- because the craft language and the lexicon happen not to overlap: the craft
-- sentences contain `flat`, `natural`, `soft`, `plain`, `even` and `sharp`, and
-- none of those is among the 232 words.
--
-- The moment this is a table, a designer can add `plain` as a colour and that
-- assertion starts failing, in a file about the template, because of an edit
-- made somewhere else. The template is not loosened for it; the ADD path
-- refuses the collision and says which word, so the failure lands where the
-- mistake was made. That check lives in TypeScript because the template does.

CREATE TABLE "attribute_vocabulary" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "word" text NOT NULL,
  "kind" text NOT NULL,
  -- NOT NULL: a term with no author is a term that arrived by accident.
  "added_by" uuid NOT NULL REFERENCES "users"("id"),
  -- `seed` for the rows copied from the hardcoded lexicon, `designer` for an
  -- authored addition. Two facts that would otherwise be inferred from whether
  -- `added_by` happens to be a service account.
  "source" text NOT NULL DEFAULT 'designer',
  "created_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

ALTER TABLE "attribute_vocabulary"
  ADD CONSTRAINT "attribute_vocabulary_kind_valid"
  CHECK ("kind" IN ('colour', 'material', 'pattern', 'era', 'condition', 'fit'));--> statement-breakpoint

ALTER TABLE "attribute_vocabulary"
  ADD CONSTRAINT "attribute_vocabulary_source_valid"
  CHECK ("source" IN ('seed', 'designer'));--> statement-breakpoint

-- LOWERCASE, NO SPACES. The matcher splits on non-word characters, so a term
-- with a space could never be matched and would sit in the vocabulary looking
-- available. Hyphens are allowed: `off-white` and `knee-length` are single
-- lexicon entries already.
ALTER TABLE "attribute_vocabulary"
  ADD CONSTRAINT "attribute_vocabulary_word_shape"
  CHECK ("word" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');--> statement-breakpoint

-- One meaning per word per org. The same word under two kinds would make the
-- proposer's enums overlap and a chosen value ambiguous about what it decided.
CREATE UNIQUE INDEX "attribute_vocabulary_org_word_key"
  ON "attribute_vocabulary" ("org_id", "word");--> statement-breakpoint

CREATE INDEX "attribute_vocabulary_org_kind_idx"
  ON "attribute_vocabulary" ("org_id", "kind");--> statement-breakpoint

ALTER TABLE "attribute_vocabulary" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "attribute_vocabulary" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "attribute_vocabulary_org" ON "attribute_vocabulary"
  USING ("org_id" = app.current_org())
  WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- ══════════════════════════════════════════════════════════════════════
-- garment_choices — KEYED ON DERIVED IDENTITY, NEVER INSIDE items
-- ══════════════════════════════════════════════════════════════════════
--
-- Garments are not rows. They live in `costume_looks.items`, a jsonb array on a
-- row that is SUPERSEDED AND REPLACED every time the look is re-extracted.
-- Putting a design decision there means a re-run silently discards it, which is
-- the class 0032 and 0033 closed: work destroyed by a regeneration with nothing
-- saying so.
--
-- So the choice sits in its own table, keyed on the DERIVED costume key and on
-- the aggregation key — the identity the support counting already treats as
-- "which garment". Not the item string: the item string is precisely what a
-- re-extraction changes.
--
-- A choice therefore OUTLIVES the extraction it was made against, and a choice
-- whose garment no longer appears is visible as an orphan rather than deleted —
-- the same reasoning as `u:` in 0032.

CREATE TABLE "garment_choices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,
  -- DERIVED, both of them. A row uuid here would be the defect 0032 documented.
  "costume_key" text NOT NULL,
  "aggregation_key" text NOT NULL,
  -- SpecifiedAttribute[]: [{kind, word}]. NULL means NOT YET PROPOSED, which is
  -- deliberately distinct from `[]` — "a designer removed every attribute".
  "chosen" jsonb,
  "chosen_source" text,
  -- `chosen` normally; `not_applicable` for an entry that does not denote one
  -- garment. NOTHING assigns that state yet: the classifier is out of scope, so
  -- it is reachable only by a human. A state that exists before its writer is
  -- how the writer stays honest when it arrives.
  "state" text NOT NULL DEFAULT 'chosen',
  "reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

CREATE UNIQUE INDEX "garment_choices_identity_key"
  ON "garment_choices" ("script_id", "costume_key", "aggregation_key");--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_state_valid"
  CHECK ("state" IN ('chosen', 'not_applicable'));--> statement-breakpoint

-- IFF, in both directions. A source with no value describes nothing; a value
-- with no source is a decision whose author is unknown, which is the whole
-- thing this column exists to record.
--
-- Both sides total: `IS NOT NULL` never yields UNKNOWN.
ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_source_matches_chosen"
  CHECK (("chosen" IS NOT NULL) = ("chosen_source" IS NOT NULL));--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_source_valid"
  CHECK ("chosen_source" IS NULL OR "chosen_source" IN ('proposed', 'user_edited'));--> statement-breakpoint

-- `jsonb_typeof(NULL)` is NULL and `NULL = 'array'` is UNKNOWN, which SATISFIES
-- a CHECK. The NULL is tolerated explicitly rather than by short-circuit.
ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_chosen_is_array"
  CHECK ("chosen" IS NULL OR jsonb_typeof("chosen") = 'array');--> statement-breakpoint

-- A REASON IFF NOT APPLICABLE. "This entry names more than one garment" is a
-- finding a designer can act on; the state without it is a shrug.
ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_reason_matches_state"
  CHECK (("state" = 'not_applicable') = ("reason" IS NOT NULL));--> statement-breakpoint

-- AND A NOT-APPLICABLE GARMENT HAS NOTHING CHOSEN. Both would be a record
-- claiming an attribute for a garment it has just said cannot hold one.
ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_not_applicable_has_no_chosen"
  CHECK ("state" <> 'not_applicable' OR "chosen" IS NULL);--> statement-breakpoint

CREATE INDEX "garment_choices_costume_idx"
  ON "garment_choices" ("script_id", "costume_key");--> statement-breakpoint

ALTER TABLE "garment_choices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "garment_choices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "garment_choices_org" ON "garment_choices"
  USING ("org_id" = app.current_org())
  WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

COMMENT ON TABLE "attribute_vocabulary" IS
  'The words a CHOSEN attribute may use. Grows only by an authored act — a model proposing a word never adds it, because the proposer enum is built from this table. Distinct from the hardcoded lexicon that reads the script, which stays closed.';--> statement-breakpoint

COMMENT ON TABLE "garment_choices" IS
  'A design decision about a garment the script said nothing about. Keyed on derived identity so it survives a re-extraction; chosen NULL means not yet proposed, [] means a designer cleared it.';
