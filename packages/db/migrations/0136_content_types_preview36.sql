-- 0136 · preview36 completion — the four content types the design lists and
-- the vocabulary did not.
--
-- preview36's Content Types screen (design 10530–10580) draws eight formats:
-- Feature Film, Web Series, TV Commercial, OTT Original, Music Video,
-- Reality / Talk Show, Theater / Stage and Documentary. 0074 seeded five:
-- feature, series, ad_film, documentary and short. Series and ad_film are the
-- design's Web Series and TV Commercial under this product's own words, and
-- Short Film stays (it is not in the design, and nothing is removed). Four are
-- new, and they arrive the way 0074 says a content type arrives: as rows, by
-- migration.
--
-- ── HOW THEY REACH EVERY ORGANISATION, NEW AND EXISTING ──
--
-- `content_types` has no org_id. It is one shared vocabulary that every
-- organisation reads through `content_types_readable_by_all` (0074), so there
-- is no per-org seed, no first-use backfill and no "has this org got any yet"
-- branch to forget. A row inserted here is read by an org created a second
-- later exactly as by one created a year ago — which is also why nothing
-- below writes per organisation. (CLAUDE.md, "A FRESH ORG IS A DISTINCT TEST
-- SURFACE": the e2e suite reads these through an org it created itself.)
--
-- ── KEYS AND ORDER ──
--
-- `ott` rather than `ott_original`: the production posters already colour
-- `data-type="ott"` with the design's OTT tone (app/look.css, posterBG), so
-- the key the stylesheet anticipated is the key used. The label spells
-- "Theatre", as every other word in this product is spelt.
--
-- Sorted between ad_film (30) and documentary (40), so the eight the design
-- shows read in the design's order, with Short Film after them. Nothing that
-- exists is re-sorted: the picker's first option, `feature`, is unchanged.
--
-- The design's line above the tiles, "CostumeAI tunes its analysis to the
-- format", is not true of this product and is not repeated anywhere: a
-- content type is a word on a production, and nothing reads it to change an
-- analysis. The descriptions say what the format is, never what the product
-- does with it.

INSERT INTO "content_types" ("key", "label", "description", "sort", "enabled") VALUES
  ('ott',          'OTT Original',        'A limited series made for a streaming service; continuity runs across every episode.', 32, true),
  ('music_video',  'Music Video',         'A song on screen, often with several looks for each artist.', 34, true),
  ('reality_show', 'Reality / Talk Show', 'A recurring host wardrobe, with guests who change every episode.', 36, true),
  ('theatre',      'Theatre / Stage',     'Live performance: quick changes, and costumes built to last a run.', 38, true);
