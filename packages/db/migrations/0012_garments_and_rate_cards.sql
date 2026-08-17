-- GARMENTS FROM THE MODEL, RATES FROM THE PRODUCTION, ARITHMETIC IN BETWEEN.
--
-- THE RULE THIS SCHEMA ENFORCES BY SHAPE: the model never produces a number
-- with a currency attached. `scene_analyses.garments` holds items, complexity
-- TIERS and sourcing judgements and has no money column anywhere. Money lives
-- only in `rate_cards`, which a human types in. Every figure a panel shows is
-- then a multiplication somebody can point at.
--
-- It is enforced upstream too: `currency_leak` in content-validity.ts rejects
-- an extraction with a price in ANY field, and it was written before this
-- column existed so the first attempt fails loudly rather than being found
-- later on a panel nobody can audit.

ALTER TABLE "scene_analyses"
  ADD COLUMN "garments" jsonb NOT NULL DEFAULT '[]'::jsonb;--> statement-breakpoint

-- An array of objects, never a scalar. Same NULL-safety lesson as
-- breakdown_operations: a CHECK is satisfied by UNKNOWN, so the type test has
-- to come first or a double-encoded payload sails through. See §3.
ALTER TABLE "scene_analyses"
  ADD CONSTRAINT "scene_analyses_garments_is_array"
  CHECK (jsonb_typeof("garments") = 'array');--> statement-breakpoint

COMMENT ON COLUMN "scene_analyses"."garments" IS
  'Per-character garments with a complexity tier and sourcing judgement. NEVER a price: the model identifies, code multiplies by rate_cards.';--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- THE RATE CARD. The production's own numbers, typed in by the production.
--
-- VERSIONED, AND THAT IS THE POINT. A rate that changes must not silently
-- rewrite an estimate somebody already circulated. Rows are append-only: a new
-- version supersedes rather than updates, so an estimate can name the version
-- it was computed against and stay reproducible after the rates move.
--
-- WITH NO ROW HERE, EVERY FIGURE READS "CANNOT ESTIMATE". Not zero, and not
-- somebody else's defaults — the same rule as an unknown model's cost. A
-- default rate card would produce plausible numbers for a production that
-- never gave us any, which is the most expensive kind of wrong.
-- ---------------------------------------------------------------------------
CREATE TABLE "rate_cards" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,

  /* 1-based, dense, per project. Superseding is an INSERT. */
  "version" integer NOT NULL,

  /*
   * ISO 4217, and NOT defaulted. A currency we guessed is a currency somebody
   * will read as authoritative; there is no sensible default across a Mumbai
   * production and a London one.
   */
  "currency" text NOT NULL,

  /* Design fee per garment, by complexity tier. Minor units (paise/cents) as
     integers — a budget in floating point accumulates error nobody can trace. */
  "design_simple" bigint NOT NULL,
  "design_standard" bigint NOT NULL,
  "design_complex" bigint NOT NULL,
  "design_specialist" bigint NOT NULL,

  /* Per garment, applied when sourcing is `make`. */
  "fabric_per_garment" bigint NOT NULL,
  "tailoring_per_garment" bigint NOT NULL,
  /* Per garment, applied when sourcing is `rent`. */
  "rental_per_garment" bigint NOT NULL,

  /* Contingency, in basis points: 1500 = 15%. Integer for the same reason. */
  "buffer_bps" integer NOT NULL,

  /* The whole wardrobe budget for the film, for a remaining/over readout. */
  "total_budget" bigint,

  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "rate_cards_version_positive" CHECK ("version" >= 1),
  CONSTRAINT "rate_cards_version_unique" UNIQUE ("project_id", "version"),
  /* Currency must look like a currency. A CHECK over a NOT NULL column, so it
     cannot go unknown. */
  CONSTRAINT "rate_cards_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
  /* Rates are non-negative. Zero is legitimate — a production that rents
     everything has no fabric cost — but negative is a typo. */
  CONSTRAINT "rate_cards_rates_non_negative" CHECK (
    "design_simple" >= 0 AND "design_standard" >= 0 AND "design_complex" >= 0
    AND "design_specialist" >= 0 AND "fabric_per_garment" >= 0
    AND "tailoring_per_garment" >= 0 AND "rental_per_garment" >= 0
  ),
  CONSTRAINT "rate_cards_buffer_range" CHECK ("buffer_bps" >= 0 AND "buffer_bps" <= 10000),
  CONSTRAINT "rate_cards_total_budget_non_negative" CHECK (
    "total_budget" IS NULL OR "total_budget" >= 0
  )
);--> statement-breakpoint

CREATE INDEX "rate_cards_project_version_idx" ON "rate_cards" ("project_id", "version" DESC);--> statement-breakpoint

ALTER TABLE "rate_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rate_cards" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "rate_cards_org_isolation" ON "rate_cards" FOR ALL
  USING (org_id = app.current_org())
  WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- SELECT and INSERT only. A superseded rate card is history, and an estimate
-- that named it must stay reproducible.
GRANT SELECT, INSERT ON "rate_cards" TO costume_app;--> statement-breakpoint

COMMENT ON TABLE "rate_cards" IS
  'The production own rates, typed in by the production. Append-only and versioned so a rate change cannot rewrite an estimate that was already circulated. No row means CANNOT ESTIMATE — never zero, never a default.';
