-- A CONDITION STATE IS A DISTINCT PHYSICAL GARMENT, NOT A FIELD ON ONE.
--
-- ── WHY A TABLE AND NOT A COLUMN ──
--
-- "A single costume can exist as clean, lightly worn, rain soaked, blood stage
-- one, blood stage two, and burned. Each state is a distinct physical garment,
-- or several, because you cannot un-bloody a shirt between takes."
--
-- A column would let one garment hold ONE condition. The whole point is that a
-- garment holds several simultaneously — the clean shirt and the bloodied
-- shirt exist at the same time, in different boxes. A column forces the model
-- to be wrong about the case it exists for.
--
-- This is why `condition` was deliberately left out of the attribute editors:
-- the field was never going to be the answer, and building one would have
-- meant holding it in two places and migrating out of one.
--
-- ── THE KEY IS DERIVED, LIKE EVERY OTHER KEY HERE ──
--
-- `(script_id, costume_key, aggregation_key, state_name)`. No row uuids: a
-- re-parse rebuilds `costume_looks`, and a state pointing at a row id would be
-- orphaned exactly as 110 looks were. `costume_key` is already `c:<char>:<hash>`
-- and `aggregation_key` is derived from the item text — both survive a
-- re-parse, and the key was verified settled (0 of 140 choices orphaned)
-- before this table was created.
--
-- ── AND `garment_choices` IS UNTOUCHED ──
--
-- Deliberately no migration there. Everything in `chosen` is a design decision
-- about the item — a bloodied navy coat is still navy — so choices stay on the
-- garment and are shared across every state.

CREATE TABLE "garment_states" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  "script_id" uuid NOT NULL REFERENCES "scripts"("id") ON DELETE CASCADE,

  -- DERIVED IDENTITY. See the header: never a row uuid.
  "costume_key" text NOT NULL,
  "aggregation_key" text NOT NULL,

  -- The state's name, from the `condition` vocabulary. `clean` is not stored:
  -- every garment has an implicit default state, and storing it would make
  -- "nobody has touched this" indistinguishable from "somebody chose clean".
  "state_name" text NOT NULL,

  -- HOW MANY OF THIS STATE EXIST. A count, deliberately, and labelled as one:
  -- three rows pretending to be separately tracked objects would claim a
  -- distinction the model cannot make. Promote to rows when somebody needs to
  -- check one in separately.
  "multiples" integer NOT NULL DEFAULT 1,

  "note" text,
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

-- ONE ROW PER STATE PER GARMENT. Two rows named `burned` on one garment is two
-- answers to one question.
CREATE UNIQUE INDEX "garment_states_identity"
  ON "garment_states" ("script_id", "costume_key", "aggregation_key", "state_name");--> statement-breakpoint

CREATE INDEX "garment_states_by_costume"
  ON "garment_states" ("script_id", "costume_key");--> statement-breakpoint

-- MULTIPLES IS A COUNT OF PHYSICAL THINGS, so it is at least one. A zero would
-- be a state that exists and costs nothing, which is not a state — it is a
-- state somebody should have deleted.
ALTER TABLE "garment_states"
  ADD CONSTRAINT "garment_states_multiples_positive"
  CHECK ("multiples" >= 1);--> statement-breakpoint

-- THE KEYS ARE DERIVED, AND THE COLUMN REFUSES ANYTHING ELSE.
--
-- `costume_key` is `c:<character>:<hash>`; a uuid-shaped value here means
-- somebody stored a row id, which is the failure this whole scheme exists to
-- prevent. Per CLAUDE.md, the NULL case is decided FIRST by a total predicate:
-- both columns are NOT NULL so neither test can yield UNKNOWN, and the check
-- is written that way rather than relying on it.
ALTER TABLE "garment_states"
  ADD CONSTRAINT "garment_states_keys_are_derived"
  CHECK (
    "costume_key" IS NOT NULL
    AND "costume_key" LIKE 'c:%'
    AND "aggregation_key" IS NOT NULL
    AND "aggregation_key" <> ''
    AND "aggregation_key" !~ '^[0-9a-f]{8}-[0-9a-f]{4}-'
  );--> statement-breakpoint

-- A NAME IS A NAME, not an empty string somebody will read as "default".
ALTER TABLE "garment_states"
  ADD CONSTRAINT "garment_states_name_present"
  CHECK ("state_name" IS NOT NULL AND btrim("state_name") <> '');--> statement-breakpoint

ALTER TABLE "garment_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE POLICY "garment_states_org_isolation" ON "garment_states"
  USING ("org_id" = current_setting('app.org_id', true)::uuid)
  WITH CHECK ("org_id" = current_setting('app.org_id', true)::uuid);--> statement-breakpoint

COMMENT ON TABLE "garment_states" IS
  'A condition state is a distinct physical garment — clean, blood stage one, burned — each separately sourced and budgeted. Created by a human only; the extraction may surface evidence that one exists but never creates it.';--> statement-breakpoint

COMMENT ON COLUMN "garment_states"."multiples" IS
  'How many physical items of THIS state exist. A count, deliberately: a stunt copy and a spare have different fates, and rows pretending to track them separately would claim a distinction nothing here can make.';
