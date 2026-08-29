-- A PALETTE, AND THE REASON EACH COLOUR IS IN IT.
--
-- ── WHAT `chosen` DOES NOT SOLVE ──
--
-- `chosen` makes one garment agree with itself: the coat alone and the coat on
-- the plate carry the same words, and the measurement says the renderer honours
-- them. Nothing makes the FILM cohere. Each garment is decided alone, against
-- 236 words, in a call that knows about one costume — so a coat can be
-- `burgundy` and the scarf that should match it `crimson`, and both are
-- individually defensible.
--
-- Measured: sixteen garments in one plate came back with eight blacks. Not
-- because anyone chose a monochrome look, but because `black` is the safe
-- answer to every question asked in isolation.
--
-- Consistency and coherence are different properties, and the second cannot be
-- reached by improving the first.
--
-- ── PROJECT LEVEL, NOT SCRIPT LEVEL ──
--
-- Draft 4 of the same film is the same production. A palette that reset on
-- re-upload is a palette nobody maintains.
--
-- ── `reason` IS NOT NULL, AND THAT IS THE LOAD-BEARING DECISION ──
--
-- The craft writing on costume palettes is emphatic that WHY a colour was
-- chosen carries more than which — a palette without reasons is a swatch book,
-- and a swatch book does not survive a director asking "why is she in green
-- here".
--
-- A nullable reason becomes an empty reason on every row within a month, and
-- the field that was supposed to carry the craft becomes decoration. If
-- somebody genuinely cannot say why, that is a finding about the palette, not
-- a case to accommodate.

CREATE TABLE "palettes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

-- ONE ACTIVE PALETTE PER PROJECT, FOR NOW.
--
-- Per-character palettes are the obvious next step — the craft assigns colour
-- per character — and they are NOT built here. The unique index is what makes
-- adding them an additive migration rather than a rewrite: a
-- `palette_assignments` table arrives beside this, the index is relaxed, and
-- every read already goes through one function that today ignores its
-- character argument.
CREATE UNIQUE INDEX "palettes_project_key" ON "palettes" ("project_id");--> statement-breakpoint

ALTER TABLE "palettes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "palettes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "palettes_org" ON "palettes"
  USING ("org_id" = app.current_org())
  WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "palette_colours" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "palette_id" uuid NOT NULL REFERENCES "palettes"("id") ON DELETE CASCADE,
  -- MUST exist in attribute_vocabulary. Enforced by `writePalette` rather than
  -- by a foreign key, because the vocabulary is keyed on (org, word) and this
  -- table carries no org-scoped composite to point at.
  --
  -- `writePalette` is the ONLY insert in the tree and it is tested. That
  -- sentence was written here before it was true — a review found no write path
  -- existed and no test asserted the rule, so this comment was claiming an
  -- enforcement that was not there. A comment asserting a guard nobody built is
  -- worse than no comment: it is the reason nobody goes looking.
  "word" text NOT NULL,
  -- DISPLAY ONLY. Never sent to a renderer: a prompt takes words, not hex.
  -- Nullable, because a palette proposed from the script's own colours has
  -- words with no swatch behind them.
  "hex" text,
  "role" text NOT NULL DEFAULT 'key',
  -- NOT NULL. See the header — this is the field the whole object exists for.
  "reason" text NOT NULL,
  "sort" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

ALTER TABLE "palette_colours"
  ADD CONSTRAINT "palette_colours_role_valid"
  CHECK ("role" IN ('key', 'neutral'));--> statement-breakpoint

-- A REASON THAT IS BLANK IS A REASON THAT IS ABSENT.
--
-- NOT NULL alone would be satisfied by `''`, which is how a required field
-- becomes optional in practice — the same shape as a CHECK satisfied by
-- UNKNOWN, arriving through a different door.
ALTER TABLE "palette_colours"
  ADD CONSTRAINT "palette_colours_reason_not_blank"
  CHECK (length(btrim("reason")) > 0);--> statement-breakpoint

-- Same shape rule as the vocabulary: one lowercase word, hyphens allowed. A
-- palette colour IS a vocabulary word, so it must be matchable as one.
ALTER TABLE "palette_colours"
  ADD CONSTRAINT "palette_colours_word_shape"
  CHECK ("word" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');--> statement-breakpoint

-- `#rrggbb`, lowercase, or nothing. The NULL is tolerated explicitly: a regex
-- against NULL yields UNKNOWN, and UNKNOWN SATISFIES a CHECK.
ALTER TABLE "palette_colours"
  ADD CONSTRAINT "palette_colours_hex_shape"
  CHECK ("hex" IS NULL OR "hex" ~ '^#[0-9a-f]{6}$');--> statement-breakpoint

CREATE UNIQUE INDEX "palette_colours_palette_word_key"
  ON "palette_colours" ("palette_id", "word");--> statement-breakpoint

ALTER TABLE "palette_colours" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "palette_colours" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "palette_colours_org" ON "palette_colours"
  USING ("org_id" = app.current_org())
  WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

COMMENT ON TABLE "palettes" IS
  'A production''s colours. Project level, because draft 4 is the same film as draft 3. One per project today; per-character assignments are designed for and deliberately not built.';--> statement-breakpoint

COMMENT ON COLUMN "palette_colours"."reason" IS
  'WHY this colour is in this palette. NOT NULL and not blank on purpose: the craft holds that why matters more than which, and a nullable reason is an empty reason within a month.';--> statement-breakpoint

COMMENT ON COLUMN "palette_colours"."hex" IS
  'Display only. Never sent to a renderer — a prompt takes words. If the word and the hex ever disagree, the WORD wins and the hex is a stale swatch.';
