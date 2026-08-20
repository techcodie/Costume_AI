-- ONE IMAGE PER GARMENT, AND EVERY ONE OF THEM COSTS REAL MONEY.
--
-- Measured: $0.0532 per image on gpt-image-2 medium at 1024x1024. A 35-costume
-- feature holds ~458 garments, so ONE image each is $24.42 — against $0.0298
-- for the entire mood and costume-brief analysis of two whole scripts. Images
-- are three orders of magnitude more expensive than every other model call this
-- product makes, and that shapes the whole table:
--
--   * a generation is recorded even when the write that follows it fails,
--     because the money left when the model answered (usage_events, section 4)
--   * the PROMPT is stored beside the image, because it is the only statement
--     of what was asked for as against what came back
--   * the image is OURS: bytes in our own storage, not a hotlink to a URL that
--     expires. Both viable providers permit it and one of them serves outputs
--     from time-limited URLs.
--
-- ── WHY THE PROMPT IS A COLUMN ──
--
-- Section 9: an image cannot decline to assert. A garment entry naming a
-- colourless t-shirt came back purple; plain underwear came back red satin with
-- lace. Neither attribute exists in the source, and no prompt can prevent that
-- because the medium requires the commitment.
--
-- So the only defence is to keep what was ASKED, verbatim, next to what was
-- RETURNED. Everything in the image beyond the prompt is the renderer's, and
-- that sentence is only checkable if the prompt survives.

CREATE TABLE "costume_images" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,

  -- The costume this garment belongs to, and the garment within it. Both are
  -- DERIVED keys that survive a re-parse — the same discipline as
  -- scene_analyses.breakdown_key, which was a row uuid until it cost 500 rows.
  "costume_key" text NOT NULL,
  "item" text NOT NULL,

  -- Where the bytes are. Ours, in our bucket.
  "storage_key" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,

  "provider" text NOT NULL,
  "model" text NOT NULL,
  -- VERBATIM. See the note above: this is the boundary between what the script
  -- said and what the renderer decided, and it is the only record of it.
  "prompt" text NOT NULL,

  "input_tokens" integer,
  "output_tokens" integer,
  -- NULL is UNKNOWN — a model with no price on file. Never zero.
  "cost_usd" numeric(12, 8),

  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,

  CONSTRAINT "costume_images_dimensions_positive"
    CHECK ("width" > 0 AND "height" > 0),
  CONSTRAINT "costume_images_cost_non_negative"
    CHECK ("cost_usd" IS NULL OR "cost_usd" >= 0),
  CONSTRAINT "costume_images_keys_present"
    CHECK (length(btrim("costume_key")) > 0 AND length(btrim("item")) > 0
           AND length(btrim("storage_key")) > 0 AND length(btrim("prompt")) > 0)
);--> statement-breakpoint

CREATE INDEX "costume_images_script_costume_idx"
  ON "costume_images" ("script_id", "costume_key");--> statement-breakpoint

ALTER TABLE "costume_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "costume_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE POLICY "costume_images_org_isolation" ON "costume_images" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- SELECT and INSERT. No UPDATE: an image is what came back, and editing the
-- record of what came back is editing evidence. Re-generating appends a row.
-- DELETE is granted because an image is bytes somebody may want gone, which is
-- a different question from rewriting history.
GRANT SELECT, INSERT, DELETE ON "costume_images" TO costume_app;--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."prompt" IS
  'The request, verbatim. An image cannot decline to assert: anything in it beyond this text was chosen by the renderer, not by the script, and that claim is only checkable while this column survives.';
