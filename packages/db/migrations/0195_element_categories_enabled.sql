-- 0195 · THE OTHER TWELVE BREAKDOWN ELEMENT CATEGORIES ARE BUILT.
--
-- 0020 seeded the industry's thirteen categories and enabled one, `music`, with
-- the rule that a category is flipped "in the commit that makes it real, never
-- before". The mechanism was never music-shaped: a tag is a `tag` operation in
-- `breakdown_operations` naming a scene, a category key and the text a person
-- highlighted, and the route validates the key against this table rather than
-- a list in code. What kept the twelve unselectable was this column and nothing
-- else. The same commit series makes every category show on Scene Studio and
-- print on the master breakdown, so all thirteen are real now.
--
-- TAGGING, NOT DETECTION, for every one of them. Nothing in the product
-- proposes a Prop, a Vehicle or a Stunt; a person highlights the words and
-- picks the category. See docs/parser-design.md §7.
--
-- A FRESH ORG needs nothing. The vocabulary has no org_id (0020 explains why),
-- so there is no per-org seed to forget and no default to re-create: every org,
-- new or old, reads these same thirteen rows.
--
-- THE KEYS ARE NAMED, NOT "WHERE NOT enabled". A fourteenth category added
-- later arrives disabled on purpose, and a blanket flip would also have enabled
-- any row somebody had deliberately left off. The guard below refuses to record
-- this migration unless every one of the twelve exists and is now enabled — a
-- key that has drifted out of the vocabulary must stop the deploy, not leave a
-- category quietly greyed out on a screen that says all thirteen are built.
UPDATE "element_categories" SET "enabled" = true
WHERE "key" IN (
  'cast', 'extras', 'props', 'set_dressing', 'costumes', 'makeup', 'vehicles',
  'stunts', 'vfx', 'livestock', 'sound', 'special_equipment'
);--> statement-breakpoint

DO $$
DECLARE
  enabled_count integer;
BEGIN
  SELECT count(*) INTO enabled_count FROM "element_categories"
  WHERE "enabled" IS TRUE AND "key" IN (
    'cast', 'extras', 'props', 'set_dressing', 'costumes', 'makeup', 'vehicles',
    'stunts', 'vfx', 'livestock', 'sound', 'music', 'special_equipment'
  );
  IF enabled_count <> 13 THEN
    RAISE EXCEPTION
      'element_categories: expected the thirteen 0020 categories enabled, found %', enabled_count;
  END IF;
END
$$;
