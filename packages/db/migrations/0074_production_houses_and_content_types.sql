-- TWO NAMES IN THE SIDEBAR, TWO DIFFERENT KINDS OF THING.
--
-- `Production Houses` and `Content Types` sit side by side in the PRODUCTION
-- group and read as a pair. They are not. One is an ENTITY somebody types in;
-- the other is a VOCABULARY somebody picks from. This migration gives each the
-- shape it actually needs, and the difference is why only one of them gets a
-- route.
--
-- ══ 1 · production_houses — AN ENTITY, AND IT ALREADY LEAVES THE BUILDING ══
--
-- `projects.production_house` is a bare `text` column. The same house entered
-- two ways is two houses, and this is not cosmetic: `productionHouseOf`
-- (apps/web/lib/production-house.ts) feeds the header of BOTH print surfaces —
-- the costume sheet and the measurement-specification print page. So a house
-- spelled two ways is one organisation under two names on a document handed to
-- a tailor.
--
-- ── THE BACKFILL MERGES CASE AND WHITESPACE, AND NOTHING ELSE ──
--
-- This is the part worth reading twice. There are two kinds of difference
-- between two spellings of a house, and they are not the same question:
--
--   `Dev Atelier` / `dev atelier `  — differ only by case and padding. The
--     same string under a total normalisation. Collapsing these is safe
--     because the rule is exhaustive: it cannot be wrong about a pair it
--     merges, and it never needs a person's judgement.
--
--   `Dharma Productions` / `Dharma Prod.` — PLAUSIBLY the same house and
--     possibly not. No rule settles it. These are kept as TWO rows and
--     surfaced as a SUGGESTION a person confirms.
--
-- `/summary` already draws exactly this line for locations: `suspectedAliases`
-- lists candidates, shows the shared tokens as its reason, and merges nothing.
-- CLAUDE.md's reason is that a wrong merge looks exactly like an intended one —
-- it is indistinguishable afterwards and there is nothing to undo it from. So
-- the unique index below is on `lower(btrim(name))`, which is the whole of what
-- this migration is willing to decide on its own.
--
-- ── WHICH SPELLING SURVIVES A CASE COLLAPSE ──
--
-- When one org holds `Dev Atelier` and `dev atelier`, one spelling has to go
-- into the row. The rule is stated rather than incidental: THE SPELLING OF THE
-- EARLIEST-CREATED PROJECT THAT USED IT, ordered by `(created_at, id)` — a
-- total order over the data, with `id` breaking a timestamp tie so the result
-- is deterministic across runs. CLAUDE.md bans addressing a row by POSITION;
-- this is a rule keyed on the rows' own values, which is the thing that rule
-- asks for instead.
--
-- ══ 2 · content_types — A VOCABULARY, AND NO ROUTE ══
--
-- `projects.format` and `projects.genre[]` are free text, and the measurement
-- that decided this is a zero: NOTHING in apps/api/src or apps/web reads or
-- writes either one. The only write anywhere is the dev seed, hardcoded
-- (`scripts/seed.mts:62`). `genre[]` is written nowhere at all.
--
-- So a `/content` ROUTE would list five fixed words with no production attached
-- to any of them — apps/web/README.md rule 6, do not build UI for data that
-- does not exist, and rule 3, a placeholder that looks like data. It is also
-- the mistake `/budget` was disabled for on 2026-09-06 and only un-disabled on
-- 2026-09-30, once 0071 gave it invoiced actuals that `/costume` structurally
-- could not show. A route earns a nav item by having something only it can say.
--
-- What is real is the VOCABULARY, and it belongs where a production is edited.
-- The `content` nav item stays dark.
--
-- ── A TABLE, NOT A CHECK ON projects.format ──
--
-- 0020_element_tags made this argument for element categories and it holds
-- here: "A row is the right unit of change for a list whose membership is
-- somebody else's decision." Thirteen categories shipped with one enabled. A
-- CHECK would make the sixth content type a migration, and a house that
-- distinguishes `ad film` from `music video` is not wrong to.
--
-- Unlike 0020's thirteen, ALL FIVE SHIP ENABLED — because the picker that
-- consumes them ships in this same branch. 0020's rule is not "seed things
-- disabled"; it is "do not enable a row whose UI does not exist yet". Mine
-- does.
--
-- ══ 3 · THE NULL RULE, APPLIED TO THE ONE CHECK THAT NEEDS IT ══
--
-- CLAUDE.md: a CHECK admits a row unless the expression is FALSE, so any
-- comparison touching a NULLABLE column has a hole — UNKNOWN is not FALSE and
-- the row the constraint exists to refuse goes in. Caught three times in this
-- repo, most recently 0039's swatch hex.
--
-- `production_houses_retired_after_created` is the one CHECK here over a
-- nullable column, so it decides NULL FIRST with a total predicate. Every other
-- CHECK below is a bare predicate over a NOT NULL column and cannot go UNKNOWN;
-- each is recorded in constraints.test.ts's AUDITED set with that reasoning.

CREATE TABLE "production_houses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE CASCADE,
  /** As somebody typed it. Case and padding are normalised for UNIQUENESS
      only — the stored spelling is the one a person wrote. */
  "name" text NOT NULL,
  /**
   * A HOUSE WITH PRODUCTIONS ATTACHED IS RETIRED, NEVER DELETED.
   *
   * The name is printed on costume sheets that are already out in the world.
   * Deleting the row would either orphan those documents' provenance or, with
   * ON DELETE SET NULL, silently empty the link — which is the defect 0075
   * exists to fix on a different table. A retired house keeps every production
   * it has and is simply not offered for new ones.
   */
  "retired_at" timestamp with time zone,
  /** Who asserted this house exists. NOT NULL: a person said so, and an
      unattributed assertion is not one. */
  "created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "production_houses_name_usable"
    CHECK (length(btrim("name")) BETWEEN 1 AND 200),
  /* NULLABLE COLUMN: `IS NULL` first, and it is total, so the second arm can
     never be reached with a NULL. See the header. */
  CONSTRAINT "production_houses_retired_after_created"
    CHECK ("retired_at" IS NULL OR "retired_at" >= "created_at")
);--> statement-breakpoint

-- Case- and whitespace-insensitive, which is the whole of what this schema is
-- willing to decide. `Dharma Prod.` and `Dharma Productions` both fit.
CREATE UNIQUE INDEX "production_houses_name_unique"
  ON "production_houses" ("org_id", lower(btrim("name")));--> statement-breakpoint

CREATE INDEX "production_houses_org_idx" ON "production_houses" ("org_id");--> statement-breakpoint

ALTER TABLE "production_houses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "production_houses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Both USING and WITH CHECK, so reads and writes are constrained together —
-- the 0050 pattern. A table with no policy is a table the app cannot read at
-- all, because the role is NOBYPASSRLS.
CREATE POLICY "production_houses_org_isolation" ON "production_houses" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE ON "production_houses" TO costume_app;--> statement-breakpoint

-- ── THE VOCABULARY ────────────────────────────────────────────────────────

CREATE TABLE "content_types" (
  "key" text PRIMARY KEY,
  "label" text NOT NULL,
  /** What a person is being asked to identify. Shown beside the picker. */
  "description" text NOT NULL,
  /** Display order. Sparse, so a type can be inserted between two others. */
  "sort" integer NOT NULL,
  /** Types not yet offered are VISIBLE AND UNSELECTABLE, the rule the sidebar
      and element_categories both follow. All five ship true: the picker that
      reads them ships in the same branch. */
  "enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "content_types_key_shape" CHECK ("key" ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT "content_types_sort_positive" CHECK ("sort" > 0),
  CONSTRAINT "content_types_label_present" CHECK (length(btrim("label")) > 0)
);--> statement-breakpoint

GRANT SELECT ON "content_types" TO costume_app;--> statement-breakpoint

-- RLS ON, FORCED, AND DELIBERATELY PERMISSIVE FOR READS — 0020's exception,
-- expressed the same way and for the same reason.
--
-- `rls.test.ts` asserts EVERY table has RLS enabled and forced with no
-- allow-list, because a list of exempt tables gets appended to by whoever is
-- unblocking themselves. This table has no org_id and cannot have one: it is a
-- shared vocabulary, and scoping it would mean five identical rows per
-- production. So the deviation lives HERE, in SQL, as a policy that says out
-- loud that every org may read it.
--
-- `app.current_org()` is still called, and that is the point: it RAISES when no
-- org context is set, so a contextless read of the vocabulary fails exactly as
-- a contextless read of any other table does. `USING (true)` would have been
-- simpler and would have carved the first hole in that property.
--
-- No INSERT, UPDATE or DELETE policy and no grant for them: a new content type
-- arrives by migration, which is the right amount of friction for changing
-- everyone's vocabulary.
ALTER TABLE "content_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "content_types" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "content_types_readable_by_all" ON "content_types"
  FOR SELECT USING (app.current_org() IS NOT NULL);--> statement-breakpoint

/*
 * The five. No `genre` equivalent is seeded, because genre is a different
 * question from format and nothing in this product asks it yet — seeding a
 * vocabulary nobody reads is the trap this migration's header refuses.
 */
INSERT INTO "content_types" ("key", "label", "description", "sort", "enabled") VALUES
  ('feature',     'Feature Film',  'A single theatrical or streaming film.', 10, true),
  ('series',      'Series',        'Episodic work — a season is one production here.', 20, true),
  ('ad_film',     'Ad Film',       'A commercial. Days are short and wardrobe turnaround is tight.', 30, true),
  ('documentary', 'Documentary',   'Non-fiction. Costume work is usually contemporary sourcing.', 40, true),
  ('short',       'Short Film',    'A short. Listed because budgets and crews differ in kind, not only in size.', 50, true);--> statement-breakpoint

-- ── LINKING PROJECTS TO BOTH ──────────────────────────────────────────────

ALTER TABLE "projects"
  ADD COLUMN "production_house_id" uuid REFERENCES "production_houses"("id") ON DELETE SET NULL;--> statement-breakpoint

ALTER TABLE "projects"
  ADD COLUMN "content_type" text REFERENCES "content_types"("key") ON DELETE RESTRICT;--> statement-breakpoint

CREATE INDEX "projects_production_house_idx" ON "projects" ("production_house_id");--> statement-breakpoint

/*
 * THE BACKFILL. One house per DISTINCT (org, case-folded name), and the
 * spelling is the earliest-created project's — see the header for why that
 * rule rather than "the first row".
 *
 * `created_by` is NOT NULL, and a backfilled house was asserted by whoever
 * typed the project. So it takes the project's own `created_by`. Projects whose
 * `created_by` is NULL (it is nullable, ON DELETE SET NULL) cannot produce an
 * attributed house and are LEFT FOR A PERSON rather than attributed to nobody —
 * their free-text `production_house` is untouched and still renders.
 */
INSERT INTO "production_houses" ("org_id", "name", "created_by")
SELECT DISTINCT ON (p."org_id", lower(btrim(p."production_house")))
  p."org_id",
  btrim(p."production_house"),
  p."created_by"
FROM "projects" p
WHERE p."production_house" IS NOT NULL
  AND btrim(p."production_house") <> ''
  AND p."created_by" IS NOT NULL
ORDER BY p."org_id", lower(btrim(p."production_house")), p."created_at", p."id";--> statement-breakpoint

-- Link every project to the house its own spelling folds onto.
UPDATE "projects" p
SET "production_house_id" = h."id"
FROM "production_houses" h
WHERE h."org_id" = p."org_id"
  AND lower(btrim(h."name")) = lower(btrim(p."production_house"));--> statement-breakpoint

COMMENT ON TABLE "production_houses" IS
  'A production house as an entity rather than a string. projects.production_house is kept and still renders where no link exists; it is no longer where a new house is recorded. Case and whitespace variants are one row; anything else is two rows and a suggestion a person confirms.';--> statement-breakpoint

COMMENT ON TABLE "content_types" IS
  'The content-type vocabulary. Data, not code: a sixth type is a row. Read by the picker on /projects; there is deliberately no /content route, because a page listing five fixed words would be a placeholder that looks like data.';--> statement-breakpoint

COMMENT ON COLUMN "projects"."production_house" IS
  'LEGACY FREE TEXT, still read as a fallback where production_house_id is null. New writes go to production_house_id. Not dropped: it is the only record of a house for projects whose created_by is null, which could not be backfilled into an attributed row.';--> statement-breakpoint

COMMENT ON COLUMN "projects"."format" IS
  'LEGACY FREE TEXT, UNREAD. Superseded by content_type, which is constrained to the content_types vocabulary. Written only by scripts/seed.mts and read by nothing at the time 0074 ran; kept rather than dropped because dropping a column is Ritik''s call.';
