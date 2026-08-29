-- ONE OUTFIT PER COSTUME, ASKED ONCE.
--
-- The per-scene garment list is kept and unchanged — it is what the costume
-- brief is written from. This table holds a SECOND output with a different
-- unit: the model asked once per continuity span, "these scenes, this person,
-- what is the single outfit".
--
-- WHY THE UNIT HAD TO CHANGE. Union-ing per-scene answers produced 18
-- "garments" for one 29-scene span — `shirt`, `casual shirt`, `collared shirt
-- with blazer` — and not one of those answers was wrong. They were partial
-- views of one outfit, and unioning partial views of one thing produces a
-- wardrobe. The cost estimate that follows is then wrong by the number of
-- views, which on that span was a factor of about eighteen.
--
-- The span itself is DERIVED DETERMINISTICALLY and never asked about: the
-- character comes from the parser's roster and the boundaries from explicit
-- evidence in the text. The model is not asked who the character is either —
-- doing so cost thirteen invented people on the first run.
--
-- STILL NO MONEY. Items, tiers and a sourcing judgement. `currency_leak` and
-- `outfit_too_many_items` both run over this before it is written.
CREATE TABLE "costume_looks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,

  /*
   * The derived span's id: c:<CHARACTER>:<first scene key>. Deterministic and
   * stable across a re-parse for the same reason the merged scene key is.
   */
  "costume_key" text NOT NULL,
  "character" text NOT NULL,
  /** Breakdown scene keys the span covers, in document order. */
  "scene_keys" text[] NOT NULL,

  /** [{item, complexity, sourcing}]. Never a price. */
  "items" jsonb NOT NULL,
  "notes" text,
  "confidence" numeric(4,3),

  "provider" text NOT NULL,
  "model" text NOT NULL,
  "prompt_version" text NOT NULL,
  "input_tokens" integer,
  "output_tokens" integer,
  /** NULL is UNKNOWN cost, never zero. */
  "cost_usd" numeric(12,8),
  /** How many characters of scene text the per-scene cap dropped. Reported,
      never silent — a truncation nobody is told about is a defect. */
  "truncated_chars" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'ok',
  "is_current" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "costume_looks_items_is_array" CHECK (jsonb_typeof("items") = 'array'),
  CONSTRAINT "costume_looks_status_valid" CHECK ("status" IN ('ok','failed','invalid')),
  CONSTRAINT "costume_looks_confidence_range" CHECK (
    "confidence" IS NULL OR ("confidence" >= 0 AND "confidence" <= 1)
  ),
  CONSTRAINT "costume_looks_truncated_non_negative" CHECK ("truncated_chars" >= 0)
);--> statement-breakpoint

CREATE UNIQUE INDEX "costume_looks_one_current"
  ON "costume_looks" ("script_id", "costume_key") WHERE "is_current";--> statement-breakpoint
CREATE INDEX "costume_looks_script_idx" ON "costume_looks" ("script_id");--> statement-breakpoint

ALTER TABLE "costume_looks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "costume_looks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "costume_looks_org_isolation" ON "costume_looks" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON "costume_looks" TO costume_app;--> statement-breakpoint

COMMENT ON TABLE "costume_looks" IS
  'One itemised outfit per derived costume span. A second output with a different unit from scene_analyses.garments, which is kept and unchanged.';
