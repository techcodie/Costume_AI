-- WHAT A PRODUCTION ACTUALLY PAID, SO VARIANCE STOPS BEING A GUESS.
--
-- PROPOSAL. This table is specified in `docs/wardrobe-spend.md` and implemented
-- on `feat/wardrobe-spend`, which is not for merging as it stands: it changes
-- `packages/**` and `apps/api/**`, which are Ritik's.
--
-- ── THE PREMISE, FROM THE SCREEN THAT REFUSES TO PRINT IT ──
--
-- `apps/web/components/BudgetPanel.tsx` opens:
--
--     Nothing in this system knows what anyone paid — no invoice, no purchase
--     order has ever entered it. "Spent so far" is a label we cannot honestly
--     print, so there is no code here that could produce one.
--
-- That refusal is correct and it is what this table changes. Until now every
-- money figure in the product has been a PROJECTION — the parser's cast
-- structure times the production's own rates — and there was no second number
-- to compare it against, so `/budget` had nothing to say that `/costume` did
-- not already say.
--
-- ── V1 RECORDS INVOICES ONLY, AND THE CHECK IS THE REASON ──
--
-- A production's money moves through three events: a commitment (we have agreed
-- to spend this), an invoice (a supplier has billed this), a payment (money has
-- left). They are the same shape, so one table with a `kind` discriminator is
-- the right long-term structure.
--
-- Shipping all three at once ships a double count with them. Nothing here
-- relates a payment to the invoice it settles, so one ₹50,000 coat recorded as
-- a purchase order, then an invoice, then a payment is three rows and
-- `SUM(amount_minor)` reports ₹1,50,000. The specification's first draft had an
-- emphatic rule against combining rupees with dollars and NO rule at all
-- against combining rupees with the same rupees counted three times.
--
-- So `kind` exists as a column — widening is then additive — and the CHECK
-- admits only 'invoice'. WITH ONE PERMITTED VALUE THERE IS NOTHING TO SUM
-- ACROSS. The hazard is absent rather than mitigated, which is the difference
-- between a constraint and a comment. A settlement model is genuine accounting
-- design (partial settlement, over-payment, credit notes) and is out of scope;
-- see `docs/wardrobe-spend.md` §10.
--
-- ── APPEND-ONLY, AND THE COUNTER-EXAMPLE THAT DECIDED IT ──
--
-- `garment_choices` is updated in place. 6 of 140 rows have
-- `updated_at > created_at` and NOTHING RECORDS WHAT THEY USED TO SAY, so "what
-- was chosen as of last Tuesday" is permanently unanswerable for those six. For
-- a design decision that is a real but tolerable loss.
--
-- For money it is not. A corrected invoice does not overwrite; it INSERTS a new
-- row pointing at the old one, and the old row is marked. There is no UPDATE
-- path and no DELETE path for this table — the API exposes neither. A row is
-- CURRENT when `superseded_by IS NULL AND voided_reason IS NULL`.
--
-- Superseded and voided are kept apart deliberately. A corrected invoice and a
-- withdrawn one are different facts to anybody reconciling against a supplier's
-- own ledger, which is the only external check this table will ever get.
--
-- ── IDENTITY: THE ANCHOR, NOT THE EXTENT, AND NEVER A ROW UUID ──
--
-- `change_key` is `c:CHARACTER:<the derived key of the scene the change begins
-- at>` — `changeKey()` in `apps/api/src/budget/costumes.ts`, the same identity
-- `garment_choices` moved onto in 0064.
--
-- A LOOK is extent-sensitive and should be: it is an answer computed across a
-- set of scenes, so when the set changes the answer stops describing it. A
-- PAYMENT is not. Money paid for a coat does not become unpaid because a
-- designer re-cut the span it is worn across, so this keys on where the change
-- BEGINS. 0064 measured what the other choice costs — a single `costume_split`
-- took 56 spans to 57 and orphaned 1 key / 3 rows, with no error, no conflict
-- and no warning.
--
-- The CHECK is width-agnostic on the hash, deliberately. `p:` is 32 hex
-- (`scenes.ts` slice(0,32)) and `m:` is 16 (`breakdown/apply.ts` slice(0,16)),
-- so pinning {32} would refuse a legitimate merged-scene anchor. Its job is to
-- refuse a ROW UUID and pin the vocabulary, not to validate a digest length.
-- A uuid has no `c:` prefix and its hyphens fail `[0-9a-z]+` besides.
--
-- NO `u:` ARM. 0070 gives one to `measurement_specifications.scene_key` because
-- a specification's scene link is a convenience that may legitimately dangle. A
-- payment's costume link is the row's REASON FOR EXISTING; a row that names no
-- costume is not a degraded record, it is an unattributable sum of money. An
-- anchor that stops resolving is handled the way `breakdown/orphans.ts` handles
-- a stale operation — "collect, do not apply": counted, named on the interface,
-- and added to nothing.
--
-- ── EVERY CHECK DECIDES ITS NULL CASE FIRST ──
--
-- `TRUE AND UNKNOWN` is `UNKNOWN`, `UNKNOWN` is not `FALSE`, and a CHECK admits
-- a row unless the expression is FALSE — so a comparison touching a nullable
-- column silently admits the row it exists to refuse. Caught three times in
-- this schema (0028's iff, the operation log's array_to_string, 0039's swatch
-- hex). Every nullable column below is `col IS NULL OR <predicate>`, where the
-- `IS NULL` is total.

CREATE TABLE "wardrobe_spend" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"script_id" uuid NOT NULL,

	-- V1: 'invoice' ONLY, by CHECK. The column is the widening point.
	"kind" text NOT NULL DEFAULT 'invoice',

	-- `c:CHARACTER:p|m|a:<hex|digits>`. NOT a scenes row uuid — that defect has
	-- been found four times in this schema.
	"change_key" text NOT NULL,

	-- Paise. bigint minor units, as `rate_cards` already does. No float ever
	-- goes near money: the seeded card's total_budget is 400000000, and a
	-- double cannot hold a rupee figure of that size exactly at the paise.
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,

	-- Free text on purpose. A vendor table implies contact, rating, history and
	-- quoting; that is a feature, not a column. docs/wardrobe-spend.md §10.
	"payee" text,
	-- The supplier's own invoice number, for reconciliation against their ledger.
	"reference" text,
	-- THE DOCUMENT'S DATE, not now(). An invoice dated last month entered today
	-- is last month's cost, and defaulting this to the clock would quietly make
	-- every figure a fact about data entry instead of about the production.
	"incurred_on" date NOT NULL,
	"note" text,

	-- THE SUPERSESSION CHAIN. See the header.
	"supersedes" uuid,
	"superseded_by" uuid,
	"voided_reason" text,

	-- NOT NULL, and that is the rule rather than an accident. architecture.md
	-- §4.4b: "nothing enters a number without a human behind it". This is
	-- stricter than `breakdown_operations` and `rate_cards`, which tolerate a
	-- null author for rows predating attribution — this table has no such rows
	-- and never will, so the column refuses a write with no human attached at
	-- the database. There is no service account, and a model may never
	-- originate a figure of money.
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,

	-- ── NOT NULL columns: total by construction ──
	--
	-- ONE PERMITTED VALUE. Not a default, not a comment, not a convention a
	-- reviewer has to notice. See the header for why.
	CONSTRAINT "wardrobe_spend_kind_valid"
	  CHECK ("kind" = 'invoice'),

	-- Follows `rate_cards_currency_shape`.
	CONSTRAINT "wardrobe_spend_currency_shape"
	  CHECK ("currency" ~ '^[A-Z]{3}$'),

	-- Zero is legitimate — a donated or borrowed costume is a real entry at 0,
	-- and refusing it would force somebody to omit the row entirely, which
	-- loses the fact that the costume was sourced at all. Negative is refused:
	-- a correction is a NEW ROW, and a negative amount is the shape that would
	-- bypass the chain.
	CONSTRAINT "wardrobe_spend_amount_non_negative"
	  CHECK ("amount_minor" >= 0),

	-- Refuses a row uuid and pins the vocabulary. Width-agnostic on purpose.
	CONSTRAINT "wardrobe_spend_change_key_is_anchored"
	  CHECK ("change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),

	-- ── NULLABLE columns: each decides NULL first, with a total predicate ──
	--
	-- `btrim(payee) <> ''` ALONE would go UNKNOWN on a NULL payee and admit it.
	-- Harmless here, and exactly the habit that was not harmless three times.
	CONSTRAINT "wardrobe_spend_payee_usable"
	  CHECK ("payee" IS NULL OR btrim("payee") <> ''),
	CONSTRAINT "wardrobe_spend_reference_usable"
	  CHECK ("reference" IS NULL OR btrim("reference") <> ''),
	CONSTRAINT "wardrobe_spend_voided_reason_usable"
	  CHECK ("voided_reason" IS NULL OR btrim("voided_reason") <> ''),
	CONSTRAINT "wardrobe_spend_note_short"
	  CHECK ("note" IS NULL OR length("note") <= 500),

	-- A row cannot be both superseded and voided. They are different facts and
	-- a reader must not have to guess which applies.
	CONSTRAINT "wardrobe_spend_not_both_ended"
	  CHECK ("superseded_by" IS NULL OR "voided_reason" IS NULL),

	-- A row cannot supersede or be superseded by itself.
	CONSTRAINT "wardrobe_spend_supersedes_not_self"
	  CHECK ("supersedes" IS NULL OR "supersedes" <> "id"),
	CONSTRAINT "wardrobe_spend_superseded_by_not_self"
	  CHECK ("superseded_by" IS NULL OR "superseded_by" <> "id")
);--> statement-breakpoint

ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_script_id_scripts_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- ON DELETE RESTRICT, NOT SET NULL, and the difference is the point of the
-- column. `created_by` is NOT NULL, so SET NULL would fail at runtime anyway —
-- but stating RESTRICT says the intent: a money row's author is not erasable.
-- Deleting a user who entered invoices is refused until somebody decides what
-- should happen to them, which is the correct place for that decision.
ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- The chain points within the table. RESTRICT because there is no DELETE path
-- at all; if one is ever added it must decide what a broken chain means first.
ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_supersedes_fk"
  FOREIGN KEY ("supersedes") REFERENCES "public"."wardrobe_spend"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_superseded_by_fk"
  FOREIGN KEY ("superseded_by") REFERENCES "public"."wardrobe_spend"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

-- The read path: every current row for one script, newest first.
CREATE INDEX "wardrobe_spend_script_idx"
  ON "wardrobe_spend" USING btree ("script_id","incurred_on");--> statement-breakpoint
-- The per-change read, which is what the costume detail asks for.
CREATE INDEX "wardrobe_spend_change_idx"
  ON "wardrobe_spend" USING btree ("script_id","change_key");--> statement-breakpoint
-- A row may be superseded by at most one other row. Without this a correction
-- could fork — two rows both claiming to replace one original — and the "which
-- is current" question would have two answers.
CREATE UNIQUE INDEX "wardrobe_spend_supersedes_once"
  ON "wardrobe_spend" ("supersedes") WHERE "supersedes" IS NOT NULL;--> statement-breakpoint

ALTER TABLE "wardrobe_spend" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "wardrobe_spend_org_isolation" ON "wardrobe_spend";--> statement-breakpoint
CREATE POLICY "wardrobe_spend_org_isolation" ON "wardrobe_spend" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

COMMENT ON CONSTRAINT "wardrobe_spend_kind_valid" ON "wardrobe_spend" IS
  'V1 records invoices only. The column exists so widening is additive; this CHECK exists so nothing can be summed across kinds while no settlement model relates them. Widening is a deliberate migration, not a default change.';--> statement-breakpoint
COMMENT ON CONSTRAINT "wardrobe_spend_change_key_is_anchored" ON "wardrobe_spend" IS
  'c:CHARACTER:<derived scene key>. Anchored on where the change BEGINS, so a costume_split does not orphan the money. Width-agnostic: p: is 32 hex and m: is 16, and this refuses a row uuid rather than validating a digest length.';
