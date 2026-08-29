-- TAGGING, NOT DETECTION.
--
-- The song survey found zero markers across 54 sources and read as a thin
-- corpus. It was not: no standard convention exists for marking a musical
-- number — Final Draft's own guidance lists three alternatives and films use
-- all of them plus (singing) parentheticals and plain prose. THE MARKER IS NOT
-- IN THE CORPUS BECAUSE IT IS NOT IN THE CRAFT.
--
-- Every scheduling tool in the industry treats Music as one of about thirteen
-- MANUALLY TAGGED element categories. A person highlights a span and picks a
-- category; the software propagates the tag to repeats and records who did it.
-- It never decides what an element is.
--
-- So three things this project treated as separate automation problems — song
-- detection, non-speaking cast detection, location alias resolution — are one
-- problem wearing three names: a tagged breakdown element. The silent-character
-- work was parked after four attempts at a detector, and the reason underneath
-- all four is that we were automating the half that is meant to be judgement.
--
-- ── WHY THE CATEGORY LIST IS A TABLE AND NOT AN ENUM ──
--
-- Thirteen categories exist in the industry and this ships with ONE. A CHECK
-- constraint or a Postgres enum would make the fourteenth a migration, and the
-- fourteenth is the likely case: productions differ, and a house that tags
-- `Livestock` separately from `Animals` is not wrong. A row is the right unit
-- of change for a list whose membership is somebody else's decision.
--
-- The tags themselves are NOT here. A tag is an operation in
-- `breakdown_operations`, so it replays across a re-parse, undoes like every
-- other edit, and carries who made it — the same reasons costume_split is an
-- operation rather than a column. This table is only the vocabulary.
CREATE TABLE "element_categories" (
  "key" text PRIMARY KEY,
  "label" text NOT NULL,
  /** What a person is being asked to identify. Shown beside the picker. */
  "description" text NOT NULL,
  /** Display order. Sparse, so a category can be inserted between two others. */
  "sort" integer NOT NULL,
  /**
   * Categories not yet built are VISIBLE AND UNSELECTABLE, the same rule the
   * sidebar follows for unbuilt pages: the shape of the product reads, and
   * nothing pretends to work. Flip to true in the commit that makes it real.
   */
  "enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),

  CONSTRAINT "element_categories_key_shape" CHECK ("key" ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT "element_categories_sort_positive" CHECK ("sort" > 0)
);--> statement-breakpoint

-- Readable by anyone in any org: a vocabulary is not tenant data, and scoping
-- it would mean thirteen identical rows per production.
GRANT SELECT ON "element_categories" TO costume_app;--> statement-breakpoint

-- RLS ON, FORCED, AND DELIBERATELY PERMISSIVE FOR READS.
--
-- `rls.test.ts` asserts that EVERY table has RLS enabled and forced, with no
-- allow-list, and the reasoning there is worth preserving: a list of exempt
-- tables gets appended to by whoever is unblocking themselves, not by whoever
-- thought about the policy.
--
-- This table has no org_id and cannot have one — it is a shared vocabulary, and
-- scoping it would mean thirteen identical rows per production. So the
-- exception is expressed HERE, in SQL, as a policy that says out loud that
-- every org may read it, rather than as a name on a list in a test file. The
-- invariant stays absolute and the deviation stays visible.
--
-- There is no INSERT, UPDATE or DELETE policy and no grant for them: the app
-- role reads this table and nothing else. A new category arrives by migration,
-- which is the right amount of friction for changing everyone's vocabulary.
ALTER TABLE "element_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "element_categories" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
--
-- `app.current_org()` IS STILL CALLED, and that is the point. It RAISES when no
-- org context is set, so a contextless read of the vocabulary fails exactly as
-- a contextless read of any other table does — the invariant "you must be
-- somebody to read anything" stays absolute, and `rls.test.ts` enumerates every
-- table from the catalogue to prove it.
--
-- `USING (true)` would have been simpler and would have carved the first hole
-- in that property. The hole is not dangerous here; the precedent is, because
-- the next reader has to check which tables are exempt before trusting it.
CREATE POLICY "element_categories_readable_by_all" ON "element_categories"
  FOR SELECT USING (app.current_org() IS NOT NULL);--> statement-breakpoint

/*
 * The industry's thirteen. ONE is enabled.
 *
 * The rest are seeded disabled rather than omitted so the list is a statement
 * of what the product will cover, and so enabling one is a data change made in
 * the same commit that builds it — never before.
 */
INSERT INTO "element_categories" ("key", "label", "description", "sort", "enabled") VALUES
  ('cast',              'Cast',              'A speaking role appearing in this scene.', 10, false),
  ('extras',            'Extras',            'Background performers.', 20, false),
  ('props',             'Props',             'Something a performer handles.', 30, false),
  ('set_dressing',      'Set Dressing',      'Something in the set that nobody handles.', 40, false),
  ('costumes',          'Costumes',          'A garment identified in the text.', 50, false),
  ('makeup',            'Makeup',            'Makeup, hair or prosthetics.', 60, false),
  ('vehicles',          'Vehicles',          'A vehicle appearing or driven.', 70, false),
  ('stunts',            'Stunts',            'Action needing a stunt performer or coordinator.', 80, false),
  ('vfx',               'VFX',               'Anything to be created or removed in post.', 90, false),
  ('livestock',         'Livestock',         'Animals, with their handlers.', 100, false),
  ('sound',             'Sound',             'A specific sound effect or source.', 110, false),
  ('music',             'Music',             'A song or musical number. A scheduled and costed unit in its own right.', 120, true),
  ('special_equipment', 'Special Equipment', 'Camera, rigging or lighting beyond the standard package.', 130, false);--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" IN (
    'merge','undo','add','approve','override','costume_split','costume_join',
    'tag','untag'
  ));--> statement-breakpoint

COMMENT ON TABLE "element_categories" IS
  'The breakdown element vocabulary. Data, not code: a fourteenth category is a row rather than a migration. Tags themselves live in breakdown_operations so they replay, undo and carry an author.';
