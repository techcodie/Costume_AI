-- 0129 · Update 5, Prompt 12 — customer care, help and training (D19, D39).
--
-- ── the care details are platform settings, with the HTML's values ──
--
-- `platform_settings` arrived in 0128 (Prompt 11 needed the company's GST
-- details first), with its shape, its read policy and its one setter. This
-- adds the four care keys D19 makes editable, seeded with preview36's values:
--
--   care.emailSoftware  help@costumeai.studio       "Software help"
--   care.emailDesigner  help@costumedesigner.live   "Costume designer help" — also
--                                                   where care messages and call
--                                                   requests are mailed
--   care.phone          NULL                        not shown until it is set: the
--                                                   HTML's +91 98200 00000 is a
--                                                   placeholder, not a number
--   care.hours          Mon–Sat · 10 am – 7 pm IST
--
-- The two addresses and the hours always hold a value. Every page shows them,
-- and the launch checklist asks the owner to confirm or replace them
-- (Appendix F, items 1 and 3), never to remove them. The phone may be NULL,
-- and NULL is its own arm of its CHECK, written first.
--
-- Each CHECK opens with `key <>` (the primary key, never NULL). A value that
-- must exist says `value IS NOT NULL AND …`, which is total: a NULL there is
-- FALSE AND …, refused, never UNKNOWN. Inside either arm the value is not
-- NULL, so jsonb_typeof and #>> are total too. A JSON `null` is not SQL NULL:
-- its jsonb_typeof is 'null', not 'string', so it is refused everywhere —
-- "absent" is spelled one way.
--
-- Written only through 0128's app.set_platform_setting (a platform
-- administrator, a key that exists). Read by members through 0128's policy,
-- and by anyone signed out through app.public_care, which returns these four
-- keys by name and nothing else.
--
-- ── training videos are the platform's, not an organisation's ──
--
-- A platform administrator uploads them (D19, D39) and every signed-in member
-- watches them, from Customer care and from their Library. So the table has no
-- `org_id`, and its one policy is SELECT-only: any organisation context may
-- read a PUBLISHED video, and a read with no context raises, as every table's
-- does (see the policy for how, on an empty table). An unpublished video, the files
-- behind the videos, and every write go through the SECURITY DEFINER
-- functions below, each of which requires a platform administrator.
--
-- The video's file is an `org_files` row of the organisation the
-- administrator uploaded it from (RESTRICT), so it is counted there and
-- cannot vanish under the video. Removing a training video removes its file
-- in the same transaction, unless another record still uses that file.
--
-- ── a length is measured, never typed ──
--
-- `duration_seconds` is what ffprobe reports for the stored file, measured by
-- the API when the video is added (numeric(12,6): ffprobe prints seconds to
-- the microsecond). No route accepts a duration, and only
-- app.admin_add_training_video writes the column.
--
-- ── order is by identity ──
--
-- `position_key` is `p` and six digits. app.admin_order_training_videos takes
-- every training video's id, once, in the order wanted, and rewrites the keys;
-- a list that leaves one out or names one twice is refused, so a stale screen
-- cannot reorder what it has not seen.
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_care_email_software" CHECK ("key" <> 'care.emailSoftware'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'string' AND length("value" #>> '{}') <= 254
      AND ("value" #>> '{}') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_care_email_designer" CHECK ("key" <> 'care.emailDesigner'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'string' AND length("value" #>> '{}') <= 254
      AND ("value" #>> '{}') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));--> statement-breakpoint
-- International form, so the tel: link dials from anywhere: a +, the country
-- code first, 8 to 15 digits in all, single spaces or hyphens between groups.
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_care_phone" CHECK ("key" <> 'care.phone' OR "value" IS NULL
  OR (jsonb_typeof("value") = 'string' AND length("value" #>> '{}') <= 30
      AND ("value" #>> '{}') ~ '^\+[0-9]+([ -][0-9]+)*$'
      AND length(regexp_replace("value" #>> '{}', '[^0-9]', '', 'g')) BETWEEN 8 AND 15));--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_care_hours" CHECK ("key" <> 'care.hours'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'string' AND btrim("value" #>> '{}') <> ''
      AND btrim("value" #>> '{}') = ("value" #>> '{}') AND length("value" #>> '{}') <= 80));--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES
  ('care.emailSoftware', '"help@costumeai.studio"'),
  ('care.emailDesigner', '"help@costumedesigner.live"'),
  ('care.phone', NULL),
  ('care.hours', '"Mon–Sat · 10 am – 7 pm IST"');--> statement-breakpoint
CREATE TABLE "training_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"duration_seconds" numeric(12, 6) NOT NULL,
	"position_key" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_videos_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "training_videos_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 1000)),
	-- Measured, so above zero; a day is far beyond any walkthrough.
	CONSTRAINT "training_videos_duration_measured" CHECK ("duration_seconds" > 0 AND "duration_seconds" <= 86400),
	CONSTRAINT "training_videos_position_key_shape" CHECK ("position_key" ~ '^p[0-9]{6}$')
);--> statement-breakpoint
ALTER TABLE "training_videos" ADD CONSTRAINT "training_videos_file_id_org_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "training_videos" ADD CONSTRAINT "training_videos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "training_videos" ADD CONSTRAINT "training_videos_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- One training video per file.
CREATE UNIQUE INDEX "training_videos_file_once" ON "training_videos" ("file_id");--> statement-breakpoint
ALTER TABLE "training_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training_videos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Any organisation context reads a PUBLISHED video. The second arm is always
-- true — `position_key` is `p` and six digits (its CHECK), never an
-- organisation's id — and it is a comparison WITH A COLUMN on purpose: the
-- planner evaluates app.current_org() to estimate it, so a read with no
-- context raises even while the table is empty, as every table's must
-- (rls.test.ts). A bare `app.current_org() IS NOT NULL` is evaluated only row
-- by row, so an empty table answered nothing instead of raising — measured
-- while this was written; 0128's invoice_sequences policy relies on the same
-- mechanism.
CREATE POLICY "training_videos_published_to_members" ON "training_videos" FOR SELECT
  USING ("published" AND "position_key" <> app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "training_videos" FROM costume_app;--> statement-breakpoint
-- ── platform administration (D39) ──
CREATE OR REPLACE FUNCTION app.require_care_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v AND is_platform_admin) THEN
    RAISE EXCEPTION 'Customer care and training videos are set by the platform''s administrators.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
-- The care details for anyone, signed in or not: the four care keys, by name.
CREATE OR REPLACE FUNCTION app.public_care() RETURNS TABLE (key text, value jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.key, s.value FROM public.platform_settings s
  WHERE s.key IN ('care.emailSoftware', 'care.emailDesigner', 'care.phone', 'care.hours')
  ORDER BY s.key
$$;--> statement-breakpoint
-- Every training video, published or not, with its file's name and size.
CREATE OR REPLACE FUNCTION app.admin_training_videos()
  RETURNS TABLE (id uuid, title text, description text, duration_seconds numeric, position_key text, published boolean,
                 file_id uuid, original_name text, byte_size bigint, content_type text, created_at timestamptz, updated_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
BEGIN
  PERFORM app.require_care_admin();
  RETURN QUERY
  SELECT t.id, t.title, t.description, t.duration_seconds, t.position_key, t.published,
         t.file_id, f.original_name, f.byte_size, f.content_type, t.created_at, t.updated_at
  FROM public.training_videos t JOIN public.org_files f ON f.id = t.file_id
  ORDER BY t.position_key, t.created_at, t.id;
END;
$$;--> statement-breakpoint
-- Add a video the administrator's own studio uploaded. The length is the
-- API's ffprobe measure. It goes last, unpublished.
CREATE OR REPLACE FUNCTION app.admin_add_training_video(p_file uuid, p_title text, p_description text, p_duration numeric) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE v_admin uuid := app.require_care_admin(); v_next integer; v_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.org_files f WHERE f.id = p_file AND f.org_id = app.current_org() AND f.kind = 'video') THEN
    RAISE EXCEPTION 'There is no such video in your studio''s files.' USING ERRCODE = 'P0002';
  END IF;
  SELECT coalesce(max(substring(t.position_key FROM 2)::integer), -1) + 1 INTO v_next FROM public.training_videos t;
  INSERT INTO public.training_videos (file_id, title, description, duration_seconds, position_key, created_by, updated_by)
  VALUES (p_file, p_title, p_description, p_duration, 'p' || lpad(v_next::text, 6, '0'), v_admin, v_admin)
  RETURNING training_videos.id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_update_training_video(p_id uuid, p_title text, p_description text, p_published boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_care_admin();
BEGIN
  UPDATE public.training_videos t SET title = p_title, description = p_description, published = p_published,
         updated_by = v_admin, updated_at = now()
  WHERE t.id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no such training video.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;--> statement-breakpoint
-- Every training video's id, once each, in the order wanted.
CREATE OR REPLACE FUNCTION app.admin_order_training_videos(p_ids uuid[]) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_care_admin();
BEGIN
  IF p_ids IS NULL
     OR cardinality(p_ids) <> (SELECT count(*) FROM public.training_videos)
     OR cardinality(p_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_ids) AS x)
     OR EXISTS (SELECT 1 FROM unnest(p_ids) AS x WHERE NOT EXISTS (SELECT 1 FROM public.training_videos t WHERE t.id = x)) THEN
    RAISE EXCEPTION 'Name every training video once, in the order you want them.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.training_videos t SET position_key = 'p' || lpad((o.n - 1)::text, 6, '0'), updated_by = v_admin, updated_at = now()
  FROM unnest(p_ids) WITH ORDINALITY AS o(vid, n)
  WHERE t.id = o.vid;
END;
$$;--> statement-breakpoint
-- Remove a training video, and its file in the same transaction unless
-- another record still uses that file. Answers the file's storage key,
-- whether its row went, and how many rows still name the key, so the API
-- removes the stored object only when nothing names it.
CREATE OR REPLACE FUNCTION app.admin_remove_training_video(p_id uuid)
  RETURNS TABLE (storage_key text, file_removed boolean, still_named bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE v_file uuid; v_key text; v_removed boolean := true;
BEGIN
  PERFORM app.require_care_admin();
  DELETE FROM public.training_videos t WHERE t.id = p_id RETURNING t.file_id INTO v_file;
  IF v_file IS NULL THEN
    RAISE EXCEPTION 'There is no such training video.' USING ERRCODE = 'P0002';
  END IF;
  SELECT f.storage_key INTO v_key FROM public.org_files f WHERE f.id = v_file;
  BEGIN
    DELETE FROM public.org_files f WHERE f.id = v_file;
  EXCEPTION WHEN foreign_key_violation THEN
    v_removed := false;
  END;
  RETURN QUERY SELECT v_key, v_removed, (SELECT count(*) FROM public.org_files f WHERE f.storage_key = v_key);
END;
$$;--> statement-breakpoint
-- A training video's stored file, to play it: a published one for any
-- signed-in member, any one for a platform administrator. No row when it does
-- not exist or may not be seen. Asks for the organisation context first, so
-- a call with none raises as every table's read does.
CREATE OR REPLACE FUNCTION app.training_video_file(p_id uuid) RETURNS TABLE (storage_key text, content_type text)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
BEGIN
  PERFORM app.current_org();
  RETURN QUERY
  SELECT f.storage_key, f.content_type FROM public.training_videos t JOIN public.org_files f ON f.id = t.file_id
  WHERE t.id = p_id
    AND (t.published OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = app.actor() AND u.is_platform_admin));
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.require_care_admin(), app.public_care(), app.admin_training_videos(),
  app.admin_add_training_video(uuid, text, text, numeric), app.admin_update_training_video(uuid, text, text, boolean),
  app.admin_order_training_videos(uuid[]), app.admin_remove_training_video(uuid), app.training_video_file(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.require_care_admin(), app.public_care(), app.admin_training_videos(),
  app.admin_add_training_video(uuid, text, text, numeric), app.admin_update_training_video(uuid, text, text, boolean),
  app.admin_order_training_videos(uuid[]), app.admin_remove_training_video(uuid), app.training_video_file(uuid) TO costume_app;
