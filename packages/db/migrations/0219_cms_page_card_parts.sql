-- ════════════════════════════════════════════════════════════════════════════
-- 0219 · SIR'S PROFILE CARDS: ONE PART AT A TIME (Costume CMS, 14 December:
-- Site → Profile cards, "Click any part of the card").
--
-- A card design (0216) may now carry his per-part editing:
--
--   el     one part's look: for a part drawn as text its font, colour, size,
--          bold, italic and capitals; for a decoration (a button, the price
--          bar) its fill, corner roundness and no fill
--   tx     a part's words for every card (his "Text (all cards)"), only for
--          the card's own fixed words: "Made to measure", "Apply on WhatsApp"
--   ico    a part's icon: one of his 32 or a picture the CMS stored, its size,
--          and for a button whether the picture fills it
--   pos    where his rating goes, one of his places for that card
--   rt     how his rating is drawn: stars, number, review count, star size and
--          colour
--   card   his "Text (this card only)": one card's own words, by the id of the
--          real record the card draws, only for the words a card may have of
--          its own (a title, a gig's description), for at most 60 cards
--
-- The parts are each page's REAL card's (lib/page-cards.ts CARD_PART_LIST,
-- the same lists, in app.page_card_parts). A part that is the record's own
-- fact (a price, a seller, a city) never takes words here: the page draws it
-- from the record. Only the Shop and the CMS card (Movie merchandise, Design
-- Studio library) have his rating; none of those pages keeps reviews, so the
-- pages draw no rating, and these settings wait for real reviews.
--
-- "Show or hide parts" (`hide`) now also takes every one of these parts.
--
-- No table and no CHECK is added. The one write path, app.cms_page_card_save,
-- already runs app.page_card_design_check; it now refuses what a card could
-- not draw in these keys too, and takes a design of up to 64,000 characters.
-- ════════════════════════════════════════════════════════════════════════════

-- Each page's parts by what may be done to them. A page with none of a kind
-- has an empty list, and `x = ANY('{}')` is false, so it takes none.
CREATE OR REPLACE FUNCTION app.page_card_parts(p_page text, p_kind text) RETURNS text[]
  LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, public AS $$
  SELECT CASE p_kind
    WHEN 'text' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['pill', 'brandtag', 'new', 'title', 'mtm', 'seller', 'stype', 'city', 'handle', 'price']
      WHEN 'market' THEN ARRAY['badge', 'title', 'sname', 'stype', 'city', 'handle', 'meta', 'price', 'unit']
      WHEN 'fl' THEN ARRAY['role', 'pay_l', 'pay', 'city_l', 'city', 'avail_l', 'avail', 'org', 'port', 'title', 'desc', 'skills', 'dur', 'pname', 'pkind', 'wa', 'dash']
      ELSE ARRAY['badge', 'tag', 'title', 'subl', 'desc', 'amount', 'meta', 'button'] END
    WHEN 'deco' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['save', 'share', 'buy', 'cart']
      WHEN 'market' THEN ARRAY['save', 'share', 'buy', 'cart']
      WHEN 'fl' THEN ARRAY['save']
      ELSE ARRAY[]::text[] END
    WHEN 'label' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['pill', 'brandtag', 'new', 'mtm']
      WHEN 'fl' THEN ARRAY['pay_l', 'city_l', 'avail_l', 'port', 'wa', 'dash']
      ELSE ARRAY[]::text[] END
    WHEN 'own' THEN CASE p_page
      WHEN 'market' THEN ARRAY[]::text[]
      WHEN 'fl' THEN ARRAY['title', 'desc']
      ELSE ARRAY['title'] END
    WHEN 'icon' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['pill', 'brandtag', 'save', 'city', 'handle', 'share', 'cart']
      WHEN 'market' THEN ARRAY['save', 'city', 'handle', 'share', 'cart']
      WHEN 'fl' THEN ARRAY['port', 'dur', 'save', 'wa', 'dash']
      ELSE ARRAY['button'] END
    WHEN 'cover' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['save', 'share', 'cart']
      WHEN 'market' THEN ARRAY['save', 'share', 'cart']
      WHEN 'fl' THEN ARRAY['save']
      ELSE ARRAY[]::text[] END
    WHEN 'slots' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['imtl', 'imbl', 'imbr', 'title', 'seller', 'end']
      WHEN 'market' THEN ARRAY[]::text[]
      WHEN 'fl' THEN ARRAY[]::text[]
      ELSE ARRAY['imtl', 'imbl', 'imbr', 'title', 'desc', 'end'] END
    -- 0216's "Show or hide parts", some of which are a group of parts.
    WHEN 'coarse' THEN CASE p_page
      WHEN 'shop' THEN ARRAY['tags', 'save', 'mtm', 'maker', 'share', 'buy']
      WHEN 'market' THEN ARRAY['badge', 'save', 'seller', 'meta', 'share', 'buy']
      WHEN 'fl' THEN ARRAY['role', 'stats', 'desc', 'tags', 'poster', 'buttons']
      ELSE ARRAY['badge', 'tag', 'sub', 'price', 'button'] END
    ELSE ARRAY[]::text[] END
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.page_card_parts_check(p_page text, p_key text, p_value jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE
  v_text text[] := app.page_card_parts(p_page, 'text');
  v_deco text[] := app.page_card_parts(p_page, 'deco');
  v_slots text[] := app.page_card_parts(p_page, 'slots');
  k text; v jsonb; bk text; bv jsonb;
BEGIN
  -- Every value here comes from jsonb_each, so its type is never NULL; a key
  -- that may be missing is tested with IS DISTINCT FROM, never <>.
  IF p_key = 'el' THEN
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That part''s look could not be kept.' USING ERRCODE = '22023'; END IF;
    FOR k, v IN SELECT * FROM jsonb_each(p_value) LOOP
      IF NOT (k = ANY(v_text || v_deco)) THEN RAISE EXCEPTION 'That part is not on this page''s card.' USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That part''s look could not be kept.' USING ERRCODE = '22023'; END IF;
      FOR bk, bv IN SELECT * FROM jsonb_each(v) LOOP
        IF bk = 'col' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
        ELSIF k = ANY(v_deco) AND bk = 'rad' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 0 AND 40 THEN RAISE EXCEPTION 'Corner roundness is 0 to 40.' USING ERRCODE = '22023'; END IF;
        ELSIF k = ANY(v_deco) AND bk = 'tr' OR k = ANY(v_text) AND bk IN ('b', 'i', 'u') THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'That is a switch: on or off.' USING ERRCODE = '22023'; END IF;
        ELSIF k = ANY(v_text) AND bk = 'sz' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 9 AND 40 THEN RAISE EXCEPTION 'Text size is 9 to 40.' USING ERRCODE = '22023'; END IF;
        ELSIF k = ANY(v_text) AND bk = 'f' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') NOT IN ('Inter', 'Instrument Serif', 'Antonio', 'JetBrains Mono', 'Georgia', 'System') THEN
            RAISE EXCEPTION 'Pick one of the card fonts.' USING ERRCODE = '22023';
          END IF;
        ELSE
          RAISE EXCEPTION 'That part cannot be styled that way.' USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END LOOP;

  ELSIF p_key = 'tx' THEN
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Those words could not be kept.' USING ERRCODE = '22023'; END IF;
    FOR k, v IN SELECT * FROM jsonb_each(p_value) LOOP
      IF NOT (k = ANY(app.page_card_parts(p_page, 'label'))) THEN RAISE EXCEPTION 'That part''s words are not set for every card.' USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(v) IS DISTINCT FROM 'string' OR length(btrim(v #>> '{}')) = 0 OR length(v #>> '{}') > 60 THEN
        RAISE EXCEPTION 'A part''s words are 1 to 60 characters.' USING ERRCODE = '22023';
      END IF;
    END LOOP;

  ELSIF p_key = 'ico' THEN
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That icon could not be kept.' USING ERRCODE = '22023'; END IF;
    FOR k, v IN SELECT * FROM jsonb_each(p_value) LOOP
      IF NOT (k = ANY(app.page_card_parts(p_page, 'icon'))) THEN RAISE EXCEPTION 'That part has no icon.' USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That icon could not be kept.' USING ERRCODE = '22023'; END IF;
      IF v ? 'lib' AND v ? 'img' THEN RAISE EXCEPTION 'An icon is one from the list or a picture, not both.' USING ERRCODE = '22023'; END IF;
      FOR bk, bv IN SELECT * FROM jsonb_each(v) LOOP
        IF bk = 'lib' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') NOT IN (
            'heart', 'bookmark', 'bolt', 'T', 'star', 'spark', 'send', 'chat', 'mail', 'phone', 'cart', 'tag', 'pen', 'palette', 'layers', 'image',
            'scissors', 'ruler', 'flag', 'pin', 'box', 'eye', 'link', 'check', 'plus', 'globe', 'gear', 'shield', 'coin', 'truck', 'film', 'book') THEN
            RAISE EXCEPTION 'Pick one of the icons.' USING ERRCODE = '22023';
          END IF;
        ELSIF bk = 'img' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^/api/cms-image/[0-9a-f]{64}$' THEN RAISE EXCEPTION 'A picture must be one stored in the CMS.' USING ERRCODE = '22023'; END IF;
        ELSIF bk = 'sz' THEN
          IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 10 AND 48 THEN RAISE EXCEPTION 'Icon size is 10 to 48.' USING ERRCODE = '22023'; END IF;
        ELSIF bk = 'cover' THEN
          IF NOT (k = ANY(app.page_card_parts(p_page, 'cover'))) THEN RAISE EXCEPTION 'Only a button''s picture can fill it.' USING ERRCODE = '22023'; END IF;
          IF jsonb_typeof(bv) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'That is a switch: on or off.' USING ERRCODE = '22023'; END IF;
        ELSE
          RAISE EXCEPTION 'That icon could not be kept.' USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END LOOP;

  ELSIF p_key = 'pos' THEN
    IF cardinality(v_slots) = 0 THEN RAISE EXCEPTION 'This page''s card has no rating.' USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object'
      OR EXISTS (SELECT 1 FROM jsonb_each(p_value) x WHERE x.key <> 'rating' OR jsonb_typeof(x.value) IS DISTINCT FROM 'string' OR NOT ((x.value #>> '{}') = ANY(v_slots))) THEN
      RAISE EXCEPTION 'The rating goes in one of its places on the card.' USING ERRCODE = '22023';
    END IF;

  ELSIF p_key = 'rt' THEN
    IF cardinality(v_slots) = 0 THEN RAISE EXCEPTION 'This page''s card has no rating.' USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That rating setting could not be kept.' USING ERRCODE = '22023'; END IF;
    FOR bk, bv IN SELECT * FROM jsonb_each(p_value) LOOP
      IF bk IN ('stars', 'num', 'cnt') THEN
        IF jsonb_typeof(bv) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'That is a switch: on or off.' USING ERRCODE = '22023'; END IF;
      ELSIF bk = 'sc' THEN
        IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
      ELSIF bk = 'ss' THEN
        IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 10 AND 26 THEN RAISE EXCEPTION 'Star size is 10 to 26.' USING ERRCODE = '22023'; END IF;
      ELSE
        RAISE EXCEPTION 'That rating setting could not be kept.' USING ERRCODE = '22023';
      END IF;
    END LOOP;

  ELSIF p_key = 'card' THEN
    IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Those card words could not be kept.' USING ERRCODE = '22023'; END IF;
    IF (SELECT count(*) FROM jsonb_object_keys(p_value)) > 60 THEN RAISE EXCEPTION 'A card''s own words are kept for at most 60 cards.' USING ERRCODE = '22023'; END IF;
    FOR k, v IN SELECT * FROM jsonb_each(p_value) LOOP
      -- The id of the real record the card draws: a product, a gig, an item.
      IF k !~ '^[A-Za-z0-9._:-]{1,80}$' THEN RAISE EXCEPTION 'That is not a card on this page.' USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Those card words could not be kept.' USING ERRCODE = '22023'; END IF;
      FOR bk, bv IN SELECT * FROM jsonb_each(v) LOOP
        IF NOT (bk = ANY(app.page_card_parts(p_page, 'own'))) THEN RAISE EXCEPTION 'That part''s words are not changed card by card.' USING ERRCODE = '22023'; END IF;
        IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR length(btrim(bv #>> '{}')) = 0 OR length(bv #>> '{}') > 200 THEN
          RAISE EXCEPTION 'A card''s own words are 1 to 200 characters.' USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END LOOP;

  ELSE
    RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.page_card_design_check(p_page text, p_design jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE k text; v jsonb;
  v_parts text[];
BEGIN
  IF p_page IS NULL OR p_page NOT IN ('shop', 'merch', 'ds', 'market', 'fl') THEN
    RAISE EXCEPTION 'There is no such page of cards.' USING ERRCODE = 'P0002';
  END IF;
  -- Every part "Show or hide parts" may switch off: 0216's, each part here, and the rating where the card has one.
  v_parts := app.page_card_parts(p_page, 'coarse') || app.page_card_parts(p_page, 'text') || app.page_card_parts(p_page, 'deco');
  IF cardinality(app.page_card_parts(p_page, 'slots')) > 0 THEN v_parts := v_parts || 'rating'::text; END IF;
  IF p_design IS NULL OR jsonb_typeof(p_design) <> 'object' THEN RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023'; END IF;
  IF length(p_design::text) > 64000 THEN RAISE EXCEPTION 'That design is too large to keep.' USING ERRCODE = '22023'; END IF;
  FOR k, v IN SELECT * FROM jsonb_each(p_design) LOOP
    IF k IN ('accent', 'bg', 'btn', 'btx', 'tc') THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'rad' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT BETWEEN 0 AND 40 THEN RAISE EXCEPTION 'Corner roundness is 0 to 40.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'ts' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT BETWEEN 12 AND 34 THEN RAISE EXCEPTION 'Title size is 12 to 34.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'w' THEN
      IF jsonb_typeof(v) <> 'number' OR (v #>> '{}')::numeric NOT IN (250, 290, 340) THEN RAISE EXCEPTION 'Card size is Compact, Comfortable or Large.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'fit' THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('contain', 'cover') THEN RAISE EXCEPTION 'Photo fit shows the whole photo or fills the area.' USING ERRCODE = '22023'; END IF;
    ELSIF k = 'tf' THEN
      IF jsonb_typeof(v) <> 'string' OR (v #>> '{}') NOT IN ('Inter', 'Instrument Serif', 'Antonio', 'JetBrains Mono', 'Georgia', 'System') THEN
        RAISE EXCEPTION 'Pick one of the title fonts.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'hide' THEN
      IF jsonb_typeof(v) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(v) e WHERE jsonb_typeof(e) <> 'string' OR NOT ((e #>> '{}') = ANY(v_parts))) THEN
        RAISE EXCEPTION 'That part is not on this page''s card.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'sec' THEN
      PERFORM app.page_card_sections_check(p_page, v);
    ELSIF k IN ('el', 'tx', 'ico', 'pos', 'rt', 'card') THEN
      PERFORM app.page_card_parts_check(p_page, k, v);
    ELSE
      RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.page_card_parts(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.page_card_parts(text, text) TO costume_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.page_card_parts_check(text, text, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.page_card_parts_check(text, text, jsonb) TO costume_app;
