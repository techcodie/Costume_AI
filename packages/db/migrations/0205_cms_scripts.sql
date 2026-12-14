-- ════════════════════════════════════════════════════════════════════════════
-- 0205 · SIR'S 14 DECEMBER SCRIPTS PAGE (Projects → Scripts, `VIEWS.scripts`)
--
--   1. THE AUDIT LOG'S TARGETS widen with what the 14 December pages change:
--      a script (reviewed, downloaded), a team member, an invoice, a catalog
--      item and a catalog category. One list, here, so the pages after this
--      one do not each redefine it.
--   2. "MARK REVIEWED". A parse that finished with warnings, or that hit a
--      size limit, is a breakdown a person should look at: his "Needs review".
--      `scripts.admin_reviewed_at` is when an admin said they had; who did it
--      is the audit row's actor, not a second copy here. NULL is "nobody has
--      said so", which is every script before today. No CHECK: any instant is
--      a real answer and NULL is its own.
--   3. app.cms_scripts(): every script uploaded to any studio's production,
--      newest first, with the figures the parser wrote. Its "version" is its
--      place in upload order within the production (v1 the first upload); the
--      page says so. Who uploaded it is the person on the first parse event,
--      or nobody when none was recorded (the dev login shim records none).
--   4. app.cms_script_file(id): the stored original, for Download. Audited,
--      because a script is confidential and a download is the act sir's file
--      audits.
--   5. Counts and search for the sidebar and the top bar.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. what the 14 December pages change ──
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN (
  'org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure',
  'care_message','call_request','consult_request',
  -- 0164 onwards: what sir's panel changes.
  'admin','role','kyc','house','portfolio','gig','application','workshop','tailor_request','project','note_limit',
  'design','merch','component','size_chart','measurement','shop_product','brand','listing','order','lead','proposal',
  'menu_item','page','banner','notice','template','message','storage','integration','backup','plan',
  -- 0205 onwards: sir's 14 December pages.
  'script','team_member','invoice','catalog_item','catalog_category'));--> statement-breakpoint

-- ── 2. an admin's review of a breakdown ──
ALTER TABLE "scripts" ADD COLUMN "admin_reviewed_at" timestamp with time zone;--> statement-breakpoint

-- His status words, from the parser's own: an older upload is Superseded; a parse still running is
-- Processing; a parse with warnings or cut short Needs review until an admin marks it reviewed.
CREATE OR REPLACE FUNCTION app.cms_script_status(p_status text, p_latest boolean, p_warnings jsonb, p_truncated boolean, p_reviewed timestamptz) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN NOT p_latest THEN 'Superseded'
    WHEN p_status IN ('uploaded', 'extracting', 'parsing', 'analyzing') THEN 'Processing'
    WHEN p_status = 'failed' THEN 'Failed'
    WHEN p_status = 'ready' AND p_reviewed IS NULL AND (p_truncated OR jsonb_array_length(coalesce(p_warnings, '[]'::jsonb)) > 0) THEN 'Needs review'
    WHEN p_status = 'ready' THEN 'Breakdown ready'
    ELSE p_status END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_script_format(p_format text, p_mime text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_format = 'pdf' THEN 'PDF'
    WHEN p_format = 'fdx' THEN 'Final Draft'
    WHEN p_format = 'fountain' THEN 'Fountain'
    WHEN p_mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' THEN 'DOCX'
    ELSE 'Text' END
$$;--> statement-breakpoint

-- ── 3. every script, with its breakdown ──
CREATE OR REPLACE FUNCTION app.cms_scripts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'projects', (SELECT count(*) FROM projects WHERE archived_at IS NULL),
    'scripts', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', x.id, 'pid', x.project_id, 'project', p.title, 'house', o.name, 'by', x.uploader,
      'file', coalesce(nullif(btrim(x.filename), ''), 'Untitled script'), 'fmt', app.cms_script_format(x.source_format, x.mime),
      'pages', x.page_count, 'bytes', x.byte_size, 'ver', x.ver, 'versions', x.versions, 'latest', x.ver = x.versions,
      'at', x.created_at, 'scenes', x.scene_count, 'chars', x.chars,
      'songs', greatest(coalesce(p.songs_count, 0), (SELECT count(*) FROM project_songs ps WHERE ps.project_id = p.id)),
      'looks', (SELECT count(*) FROM costume_looks cl WHERE cl.script_id = x.id AND cl.is_current),
      'status', app.cms_script_status(x.status, x.ver = x.versions, x.warnings, x.truncated, x.admin_reviewed_at),
      'warnings', jsonb_array_length(coalesce(x.warnings, '[]'::jsonb)), 'truncated', x.truncated,
      'reviewedAt', x.admin_reviewed_at, 'hasFile', x.storage_key IS NOT NULL, 'archived', p.archived_at IS NOT NULL)
      ORDER BY x.created_at DESC, x.id)
    FROM (SELECT s.*,
            row_number() OVER (PARTITION BY s.project_id ORDER BY s.created_at, s.id) AS ver,
            count(*) OVER (PARTITION BY s.project_id) AS versions,
            (SELECT coalesce(nullif(btrim(u.display_name), ''), u.email) FROM script_parse_events e JOIN users u ON u.id = e.created_by
              WHERE e.script_id = s.id AND e.kind = 'parse' ORDER BY e.created_at, e.id LIMIT 1) AS uploader,
            (SELECT count(DISTINCT sc.character_id) FROM scene_characters sc JOIN scenes sn ON sn.id = sc.scene_id WHERE sn.script_id = s.id) AS chars
          FROM scripts s) x
    JOIN projects p ON p.id = x.project_id JOIN orgs o ON o.id = x.org_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── 4. the original file, for Download ──
CREATE OR REPLACE FUNCTION app.cms_script_file(p_script uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_key text; v_name text; v_mime text; v_found boolean;
BEGIN
  SELECT storage_key, coalesce(nullif(btrim(filename), ''), 'script'), mime, true INTO v_key, v_name, v_mime, v_found FROM scripts WHERE id = p_script;
  IF v_found IS NULL THEN RAISE EXCEPTION 'There is no such script.' USING ERRCODE = 'P0002'; END IF;
  IF v_key IS NULL THEN RAISE EXCEPTION 'No original file was stored for this script.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'script.download', 'script', p_script::text, NULL, NULL, jsonb_build_object('file', v_name));
  RETURN jsonb_build_object('key', v_key, 'name', v_name, 'mime', v_mime);
END;
$$;--> statement-breakpoint

-- His "Mark reviewed": only a breakdown that needs one; audited with the admin as its actor.
CREATE OR REPLACE FUNCTION app.cms_script_review(p_script uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_status text;
BEGIN
  SELECT app.cms_script_status(s.status, NOT EXISTS (SELECT 1 FROM scripts n WHERE n.project_id = s.project_id AND (n.created_at, n.id) > (s.created_at, s.id)),
                               s.warnings, s.truncated, s.admin_reviewed_at)
    INTO v_status FROM scripts s WHERE s.id = p_script;
  IF v_status IS NULL THEN RAISE EXCEPTION 'There is no such script.' USING ERRCODE = 'P0002'; END IF;
  IF v_status <> 'Needs review' THEN RAISE EXCEPTION 'This script does not need a review.' USING ERRCODE = '22023'; END IF;
  UPDATE scripts SET admin_reviewed_at = now() WHERE id = p_script;
  PERFORM app.cms_audit(v_admin, 'script.review', 'script', p_script::text, NULL,
    jsonb_build_object('status', 'Needs review'), jsonb_build_object('status', 'Breakdown ready'));
END;
$$;--> statement-breakpoint

-- ── 5. the sidebar's figure and the top bar's hits ──
CREATE OR REPLACE FUNCTION app.cms_counts_scripts() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('scripts', (SELECT count(*) FROM scripts))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search_scripts(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('kind', 'Scripts', 'page', 'scripts', 'table', 'scr', 'id', s.id,
             'title', coalesce(nullif(btrim(s.filename), ''), 'Untitled script'), 'sub', p.title) h
    FROM scripts s JOIN projects p ON p.id = s.project_id
    WHERE coalesce(s.filename, '') ILIKE app.cms_like(p_query) OR p.title ILIKE app.cms_like(p_query)
    ORDER BY s.created_at DESC LIMIT 3) x
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_counts_scripts(), app.cms_search_scripts(text) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.cms_scripts()', 'app.cms_script_file(uuid)', 'app.cms_script_review(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
