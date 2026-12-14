-- ════════════════════════════════════════════════════════════════════════════
-- 0218 · SIR'S PROFILE CARDS: SECTIONS (Costume CMS, 14 December: Site →
-- Profile cards, "Every card is made of sections").
--
-- A card design (0216) may now carry `sec`, his Sections tool:
--
--   order    the card's bands top to bottom: the page card's own bands and the
--            admin's own sections, each at most once
--   names    a new name for one of the card's own bands (the CMS shows it; the
--            site does not print band names)
--   hide     a band switched off
--   st       a band's background, roundness and space above and below
--   custom   the admin's own sections, at most eight: a minted id (never made
--            from the name), a name, and at most twelve things inside, each a
--            text line, tags, a button, a picture, a divider or a space
--
-- The card's own bands are the real card's: the Shop, Marketplace and
-- Freelance gigs cards and the CMS card that Movie merchandise and the Design
-- Studio library draw (lib/page-cards.ts CARD_BANDS, the same lists).
--
-- No table and no CHECK is added. The one write path, app.cms_page_card_save,
-- already runs app.page_card_design_check; it now refuses a `sec` it could not
-- draw, as it refuses every other key. A picture must be one the CMS stored
-- (/api/cms-image/<sha256>), so a design never points the site at somebody
-- else's server.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION app.page_card_sections_check(p_page text, p_sec jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE
  v_bands text[] := CASE p_page
    WHEN 'shop' THEN ARRAY['photo', 'title', 'mtm', 'seller', 'price']
    WHEN 'market' THEN ARRAY['photo', 'title', 'seller', 'meta', 'price']
    WHEN 'fl' THEN ARRAY['photo', 'title', 'details', 'tags', 'poster', 'actions']
    ELSE ARRAY['photo', 'tag', 'title', 'sub', 'price', 'button'] END;
  v_custom text[] := ARRAY[]::text[];
  v_ids text[];
  k text; v jsonb; c jsonb; b jsonb; bk text; bv jsonb; t text; e jsonb; v_max int;
BEGIN
  -- jsonb_typeof of a missing key is NULL, and IF treats NULL as false, so
  -- every type test here is IS DISTINCT FROM, never <>.
  IF jsonb_typeof(p_sec) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Those sections could not be kept.' USING ERRCODE = '22023'; END IF;

  IF p_sec ? 'custom' THEN
    v := p_sec -> 'custom';
    IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) > 8 THEN RAISE EXCEPTION 'A card has at most eight sections of your own.' USING ERRCODE = '22023'; END IF;
    FOR c IN SELECT * FROM jsonb_array_elements(v) LOOP
      IF jsonb_typeof(c) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(c) x WHERE x NOT IN ('id', 'name', 'blocks')) THEN
        RAISE EXCEPTION 'Those sections could not be kept.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(c -> 'id') IS DISTINCT FROM 'string' OR (c ->> 'id') !~ '^x[a-z0-9]{4,16}$' OR (c ->> 'id') = ANY(v_custom) THEN
        RAISE EXCEPTION 'A section of your own needs its own id.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(c -> 'name') IS DISTINCT FROM 'string' OR length(btrim(c ->> 'name')) NOT BETWEEN 1 AND 40 THEN
        RAISE EXCEPTION 'A section needs a name of 40 characters or fewer.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(c -> 'blocks') IS DISTINCT FROM 'array' OR jsonb_array_length(c -> 'blocks') > 12 THEN
        RAISE EXCEPTION 'A section holds at most twelve things.' USING ERRCODE = '22023';
      END IF;
      FOR b IN SELECT * FROM jsonb_array_elements(c -> 'blocks') LOOP
        IF jsonb_typeof(b) IS DISTINCT FROM 'object' OR jsonb_typeof(b -> 't') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'That is not something a section holds.' USING ERRCODE = '22023'; END IF;
        t := b ->> 't';
        IF t NOT IN ('text', 'tags', 'btn', 'img', 'hr', 'sp') THEN RAISE EXCEPTION 'That is not something a section holds.' USING ERRCODE = '22023'; END IF;
        FOR bk, bv IN SELECT * FROM jsonb_each(b) LOOP
          IF bk = 't' THEN CONTINUE; END IF;
          IF bk = 'v' AND t IN ('text', 'tags', 'btn') THEN
            -- A button's words are 60 at most, a text line's and tags' 200 (plpgsql ends an IF's test at its first THEN, so no CASE here).
            v_max := 200;
            IF t = 'btn' THEN v_max := 60; END IF;
            IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR length(bv #>> '{}') > v_max THEN
              RAISE EXCEPTION 'That text is too long for a card.' USING ERRCODE = '22023';
            END IF;
          ELSIF bk = 'col' AND t IN ('text', 'btn') THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'sz' AND t = 'text' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 10 AND 28 THEN RAISE EXCEPTION 'Text size is 10 to 28.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'b' AND t = 'text' OR bk = 'o' AND t = 'btn' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'That is a switch: on or off.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'al' AND t = 'text' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') NOT IN ('left', 'center', 'right') THEN RAISE EXCEPTION 'Text sits left, centre or right.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'img' AND t = 'img' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^/api/cms-image/[0-9a-f]{64}$' THEN RAISE EXCEPTION 'A picture must be one stored in the CMS.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'h' AND t = 'img' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 40 AND 260 THEN RAISE EXCEPTION 'A picture is 40 to 260 high.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'rad' AND t = 'img' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 0 AND 40 THEN RAISE EXCEPTION 'Picture roundness is 0 to 40.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'h' AND t = 'sp' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 4 AND 60 THEN RAISE EXCEPTION 'A space is 4 to 60 high.' USING ERRCODE = '22023'; END IF;
          ELSE
            RAISE EXCEPTION 'That is not something a section holds.' USING ERRCODE = '22023';
          END IF;
        END LOOP;
      END LOOP;
      v_custom := v_custom || (c ->> 'id');
    END LOOP;
  END IF;
  v_ids := v_bands || v_custom;

  FOR k, v IN SELECT * FROM jsonb_each(p_sec) LOOP
    IF k = 'custom' THEN
      CONTINUE;
    ELSIF k = 'order' THEN
      IF jsonb_typeof(v) IS DISTINCT FROM 'array'
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(v) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR NOT ((x #>> '{}') = ANY(v_ids)))
        OR (SELECT count(*) FROM jsonb_array_elements_text(v)) <> (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(v) x) THEN
        RAISE EXCEPTION 'That order names a section this card does not have.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'names' THEN
      IF jsonb_typeof(v) IS DISTINCT FROM 'object'
        OR EXISTS (SELECT 1 FROM jsonb_each(v) x WHERE NOT (x.key = ANY(v_bands)) OR jsonb_typeof(x.value) IS DISTINCT FROM 'string' OR length(btrim(x.value #>> '{}')) NOT BETWEEN 1 AND 40) THEN
        RAISE EXCEPTION 'A section needs a name of 40 characters or fewer.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'hide' THEN
      IF jsonb_typeof(v) IS DISTINCT FROM 'object'
        OR EXISTS (SELECT 1 FROM jsonb_each(v) x WHERE NOT (x.key = ANY(v_ids)) OR jsonb_typeof(x.value) IS DISTINCT FROM 'boolean') THEN
        RAISE EXCEPTION 'That hides a section this card does not have.' USING ERRCODE = '22023';
      END IF;
    ELSIF k = 'st' THEN
      IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_each(v) x WHERE NOT (x.key = ANY(v_ids)) OR jsonb_typeof(x.value) IS DISTINCT FROM 'object') THEN
        RAISE EXCEPTION 'That styles a section this card does not have.' USING ERRCODE = '22023';
      END IF;
      FOR e IN SELECT x.value FROM jsonb_each(v) x LOOP
        FOR bk, bv IN SELECT * FROM jsonb_each(e) LOOP
          IF bk = 'bg' THEN
            -- His "None" clears the background: null is allowed, and said so here.
            IF jsonb_typeof(bv) = 'null' THEN CONTINUE; END IF;
            IF jsonb_typeof(bv) IS DISTINCT FROM 'string' OR (bv #>> '{}') !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'A colour is #rrggbb.' USING ERRCODE = '22023'; END IF;
          ELSIF bk = 'rad' THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 0 AND 30 THEN RAISE EXCEPTION 'Section roundness is 0 to 30.' USING ERRCODE = '22023'; END IF;
          ELSIF bk IN ('pt', 'pb') THEN
            IF jsonb_typeof(bv) IS DISTINCT FROM 'number' OR (bv #>> '{}')::numeric NOT BETWEEN 0 AND 40 THEN RAISE EXCEPTION 'Space above and below is 0 to 40.' USING ERRCODE = '22023'; END IF;
          ELSE
            RAISE EXCEPTION 'That styles a section in a way the card cannot draw.' USING ERRCODE = '22023';
          END IF;
        END LOOP;
      END LOOP;
    ELSE
      RAISE EXCEPTION 'Those sections could not be kept.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

-- 0216's check, with one more key: `sec`, checked above.
CREATE OR REPLACE FUNCTION app.page_card_design_check(p_page text, p_design jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public AS $$
DECLARE k text; v jsonb;
  v_parts text[] := CASE p_page
    WHEN 'shop' THEN ARRAY['tags', 'save', 'mtm', 'maker', 'share', 'buy']
    WHEN 'market' THEN ARRAY['badge', 'save', 'seller', 'meta', 'share', 'buy']
    WHEN 'fl' THEN ARRAY['role', 'stats', 'desc', 'tags', 'poster', 'buttons']
    ELSE ARRAY['badge', 'tag', 'sub', 'price', 'button'] END;
BEGIN
  IF p_page IS NULL OR p_page NOT IN ('shop', 'merch', 'ds', 'market', 'fl') THEN
    RAISE EXCEPTION 'There is no such page of cards.' USING ERRCODE = 'P0002';
  END IF;
  IF p_design IS NULL OR jsonb_typeof(p_design) <> 'object' THEN RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023'; END IF;
  IF length(p_design::text) > 32000 THEN RAISE EXCEPTION 'That design is too large to keep.' USING ERRCODE = '22023'; END IF;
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
    ELSE
      RAISE EXCEPTION 'That design could not be kept.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.page_card_sections_check(text, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.page_card_sections_check(text, jsonb) TO costume_app;
