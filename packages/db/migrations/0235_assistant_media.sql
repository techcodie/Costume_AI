-- ════════════════════════════════════════════════════════════════════════════
-- 0235 · THE ASSISTANT'S PICTURES (sir's 19 December call: costume is visual).
--
-- An admin puts up to four pictures on a library note, each with a caption, in
-- his order; an answer that quotes the note shows them under its source. Each
-- is a picture the CMS stored (0167's cms_images), named by its sha256 and
-- shown at its permanent address (0174's /api/cms-image/<sha>).
--
--   assistant_item_images   a note's pictures. (item, sha) is the identity;
--                           `position` is only their order on the note
--
-- The item id is a stable identity: a note is never deleted and re-added by a
-- re-import (0232's guides import updates in place, found by `source`), so its
-- pictures survive one. Deleting the note deletes its pictures with it.
--
-- 0227's rule holds here as on every portal table: a picture that has been on a
-- mood board or in the Image workspace is reference-only.
--   - It is refused when it is put on a note, by a trigger function of this
--     table's own. 0227's shared app.reference_only_refuses() is NOT replaced:
--     its ELSE refuses a table it does not know, and redefining it here would
--     race any other migration that adds a table to it.
--   - One marked AFTER it was put on a note (the register is append-only, and a
--     picture reaches it when somebody pins it to a board) is left out of every
--     answer from then on: app.assistant_pictures leaves it out, and the admin
--     sees it as withheld. His Save refuses the note while it holds one, changed
--     or not. Its permanent address is NOT closed here: 0174's app.site_image
--     serves any picture the CMS stored, reference-only or not, so an address
--     already handed out (an earlier answer, a saved sheet) still opens it.
--     Closing that is a change to every CMS picture, not this table's alone.
--
-- Functions only, as every assistant table: app.assistant_pictures for anyone's
-- chat; app.cms_assistant_item_pictures and _set for his Add data tab, which
-- start with app.require_cms('Content'); a change leaves one admin_audit row.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "assistant_item_images" (
	"item_id" uuid NOT NULL,
	"image_sha" text NOT NULL,
	-- Its place among the note's pictures, from 0.
	"position" smallint NOT NULL,
	-- NULL: no caption, and the chat names the picture by the note's title.
	"caption" text,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_item_images_pkey" PRIMARY KEY ("item_id", "image_sha"),
	-- Four a note. `position` is NOT NULL, so this is total.
	CONSTRAINT "assistant_item_images_position_valid" CHECK ("position" BETWEEN 0 AND 3),
	-- A stored picture's sha. `image_sha` is NOT NULL, so this is total; it also means the column never holds an org id.
	CONSTRAINT "assistant_item_images_sha_shape" CHECK ("image_sha" ~ '^[0-9a-f]{64}$'),
	-- NULL decided first, as its own arm; past it, one line of words, 1 to 200 characters.
	CONSTRAINT "assistant_item_images_caption_usable" CHECK ("caption" IS NULL
		OR (length(btrim("caption")) BETWEEN 1 AND 200 AND "caption" !~ '[[:cntrl:]]'))
);--> statement-breakpoint
ALTER TABLE "assistant_item_images" ADD CONSTRAINT "assistant_item_images_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "assistant_items"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_item_images" ADD CONSTRAINT "assistant_item_images_image_sha_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "assistant_item_images" ADD CONSTRAINT "assistant_item_images_added_by_fk" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_item_images_place_once" ON "assistant_item_images" ("item_id", "position");--> statement-breakpoint
ALTER TABLE "assistant_item_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_item_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a sha is 64 hex characters, never an organisation's id, so the application role sees no row.
CREATE POLICY "assistant_item_images_functions_only" ON "assistant_item_images" FOR SELECT USING ("image_sha" = app.current_org()::text);--> statement-breakpoint

-- ── 0227's rule, by a trigger of this table's own ──
-- Said in one place: the trigger, for any writer, and his Save (below), which refuses a note holding such a picture
-- even when nothing else changed. Raised as 0227's refusal is: the same state, the same constraint name and the same
-- sentence, which the API answers with 409 (apps/api/src/app.ts isReferenceRefusal).
CREATE OR REPLACE FUNCTION app.assistant_item_images_refuse(p_sha text) RETURNS void
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reference_only_pictures r WHERE r.sha256 = p_sha) THEN
    RAISE EXCEPTION 'This picture has been on a mood board or in the Image workspace. Those pictures are for reference only and cannot be published on the portal.'
      USING ERRCODE = 'object_not_in_prerequisite_state', CONSTRAINT = 'reference_only_picture';
  END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.assistant_item_images_reference_only() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.assistant_item_images_refuse(NEW.image_sha);
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "assistant_item_images_reference_only" BEFORE INSERT OR UPDATE OF "image_sha" ON "assistant_item_images"
  FOR EACH ROW EXECUTE FUNCTION app.assistant_item_images_reference_only();--> statement-breakpoint

-- ── what a note's pictures read as, for the admin: in order, each saying whether it is withheld ──
CREATE OR REPLACE FUNCTION app.assistant_item_pictures_json(p_item uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('sha256', g.image_sha, 'position', g.position, 'caption', g.caption,
      'withheld', EXISTS (SELECT 1 FROM reference_only_pictures r WHERE r.sha256 = g.image_sha)) ORDER BY g.position), '[]'::jsonb)
  FROM assistant_item_images g WHERE g.item_id = p_item
$$;--> statement-breakpoint

-- ── for anyone's chat (the API calls it with no session): the pictures of the notes an answer quotes ──
-- Only a note's, in each note's order; never a picture on the register.
CREATE OR REPLACE FUNCTION app.assistant_pictures(p_items uuid[]) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('itemId', g.item_id, 'sha256', g.image_sha, 'position', g.position, 'caption', g.caption)
      ORDER BY g.item_id, g.position), '[]'::jsonb)
  FROM assistant_item_images g
  JOIN assistant_items i ON i.id = g.item_id AND i.kind = 'note'
  WHERE g.item_id = ANY (coalesce(p_items, '{}'::uuid[]))
    AND NOT EXISTS (SELECT 1 FROM reference_only_pictures r WHERE r.sha256 = g.image_sha)
$$;--> statement-breakpoint

-- ── his Add data tab ──
CREATE OR REPLACE FUNCTION app.cms_assistant_item_pictures(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Content');
  IF NOT EXISTS (SELECT 1 FROM assistant_items WHERE id = p_id) THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  RETURN app.assistant_item_pictures_json(p_id);
END;
$$;--> statement-breakpoint

-- His one Save: the note's pictures become these, in this order, each `{sha256, caption}`. A caption's spaces are
-- tidied and an empty one is none. The same list again changes nothing and leaves no audit row. A picture on the
-- register is refused, so a note that holds one cannot be saved with it, even unchanged: it is removed first.
CREATE OR REPLACE FUNCTION app.cms_assistant_item_pictures_set(p_id uuid, p_pictures jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_kind text; v_title text; v_before jsonb; v_after jsonb; p jsonb;
  v_shas text[] := '{}'::text[]; v_caps text[] := '{}'::text[]; v_sha text; v_cap text;
BEGIN
  SELECT i.kind, i.title INTO v_kind, v_title FROM assistant_items i WHERE i.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such item.' USING ERRCODE = 'P0002'; END IF;
  IF v_kind <> 'note' THEN
    RAISE EXCEPTION 'Pictures go on notes. Write a note about this file and add the pictures to it.' USING ERRCODE = '22023';
  END IF;
  IF p_pictures IS NULL OR jsonb_typeof(p_pictures) <> 'array' THEN RAISE EXCEPTION 'Send the pictures as a list.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_pictures) > 4 THEN RAISE EXCEPTION 'A note takes four pictures at most.' USING ERRCODE = '22023'; END IF;
  FOR p IN SELECT e.value FROM jsonb_array_elements(p_pictures) WITH ORDINALITY e(value, n) ORDER BY e.n LOOP
    IF jsonb_typeof(p) <> 'object' OR coalesce(jsonb_typeof(p -> 'sha256'), '') <> 'string'
        OR coalesce(jsonb_typeof(p -> 'caption'), 'null') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'A picture is its upload and its caption.' USING ERRCODE = '22023';
    END IF;
    v_sha := p ->> 'sha256';
    IF v_sha !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'That image was not uploaded. Choose it again.' USING ERRCODE = '22023'; END IF;
    IF v_sha = ANY (v_shas) THEN RAISE EXCEPTION 'The same picture is on the note twice.' USING ERRCODE = '22023'; END IF;
    PERFORM app.cms_content_image(v_sha);
    PERFORM app.assistant_item_images_refuse(v_sha);
    v_cap := nullif(btrim(regexp_replace(coalesce(p ->> 'caption', ''), '[[:space:]]+', ' ', 'g')), '');
    IF v_cap IS NOT NULL AND (length(v_cap) > 200 OR v_cap ~ '[[:cntrl:]]') THEN
      RAISE EXCEPTION 'A caption is one line, 200 characters at most.' USING ERRCODE = '22023';
    END IF;
    v_shas := array_append(v_shas, v_sha);
    v_caps := array_append(v_caps, v_cap);
  END LOOP;
  v_before := app.assistant_item_pictures_json(p_id);
  IF (SELECT coalesce(array_agg(g.image_sha ORDER BY g.position), '{}'::text[]) FROM assistant_item_images g WHERE g.item_id = p_id) IS NOT DISTINCT FROM v_shas
      AND (SELECT coalesce(array_agg(g.caption ORDER BY g.position), '{}'::text[]) FROM assistant_item_images g WHERE g.item_id = p_id) IS NOT DISTINCT FROM v_caps THEN
    RETURN v_before;
  END IF;
  DELETE FROM assistant_item_images WHERE item_id = p_id;
  INSERT INTO assistant_item_images (item_id, image_sha, position, caption, added_by)
  SELECT p_id, s.sha, (s.n - 1)::smallint, v_caps[s.n], v_admin FROM unnest(v_shas) WITH ORDINALITY s(sha, n);
  v_after := app.assistant_item_pictures_json(p_id);
  PERFORM app.cms_audit(v_admin, 'assistant.item_pictures', 'assistant', p_id::text, NULL,
    jsonb_build_object('title', v_title, 'pictures', v_before), jsonb_build_object('title', v_title, 'pictures', v_after));
  RETURN v_after;
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.assistant_item_images_refuse(text)', 'app.assistant_item_images_reference_only()', 'app.assistant_item_pictures_json(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['app.assistant_pictures(uuid[])', 'app.cms_assistant_item_pictures(uuid)', 'app.cms_assistant_item_pictures_set(uuid, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
