-- ════════════════════════════════════════════════════════════════════════════
-- 0173 · SIR'S CMS, THE SYSTEM PAGES: Storage and images, AI usage, Activity
-- log, Admin audit log, and what his Settings reads that the database holds.
--
--   subscriptions.extra_storage_gb  his "Raise quota": gigabytes an admin adds
--                                   to a studio on top of its plan. The plan
--                                   limit check (billing/state.ts) counts it,
--                                   so the raise is real the moment it is set.
--   platform_settings 'backup.requestedAt'  his "Back up now": the backup
--                                   service looks for it every minute and runs
--                                   once when it is newer than its last run.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE "subscriptions" ADD COLUMN "extra_storage_gb" integer;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_extra_storage_range" CHECK ("extra_storage_gb" IS NULL OR ("extra_storage_gb" BETWEEN 1 AND 10000));--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES ('backup.requestedAt', NULL) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_backup_request" CHECK ("key" <> 'backup.requestedAt'
  OR "value" IS NULL OR (jsonb_typeof("value") = 'string' AND ("value" #>> '{}') ~ '^\d{4}-\d{2}-\d{2}T'));--> statement-breakpoint

-- ── Storage and images ──
-- Bytes and pictures by where they live, for every studio: his "GB by module" and "Storage per user".
CREATE OR REPLACE FUNCTION app.cms_file_rows() RETURNS TABLE (org_id uuid, module text, files bigint, images bigint, bytes bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT org_id, CASE kind WHEN 'picture' THEN 'Pictures' WHEN 'video' THEN 'Videos' WHEN 'audio' THEN 'Audio' WHEN 'kyc' THEN 'Crew KYC' ELSE 'Documents' END,
         count(*), count(*) FILTER (WHERE kind = 'picture'), coalesce(sum(byte_size), 0)::bigint FROM public.org_files GROUP BY 1, 2
  UNION ALL SELECT org_id, 'Pinterest mood board', count(*), count(*), coalesce(sum(byte_size), 0)::bigint FROM public.moodboard_images GROUP BY 1
  UNION ALL SELECT org_id, 'My Library', count(*) FILTER (WHERE storage_key IS NOT NULL), count(*) FILTER (WHERE storage_key IS NOT NULL), coalesce(sum(byte_size), 0)::bigint
            FROM public.library_items GROUP BY 1
  UNION ALL SELECT org_id, 'Scripts', count(*), 0, coalesce(sum(byte_size), 0)::bigint FROM public.scripts WHERE storage_key IS NOT NULL GROUP BY 1
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_storage() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Storage');
  RETURN jsonb_build_object(
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('l', module, 'bytes', b, 'images', i) ORDER BY b DESC)
                         FROM (SELECT module, sum(bytes) AS b, sum(images) AS i FROM app.cms_file_rows() GROUP BY module HAVING sum(bytes) > 0) m), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'owner', (SELECT coalesce(nullif(btrim(u.display_name), ''), u.email) FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = o.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1),
        'plan', app.cms_plan_name(s.plan), 'planKey', s.plan, 'extraGb', s.extra_storage_gb, 'customGb', (s.custom_limits ->> 'storageGb')::numeric,
        'images', coalesce((SELECT sum(r.images) FROM app.cms_file_rows() r WHERE r.org_id = o.id), 0),
        'bytes', coalesce(ou.storage_bytes, 0)) ORDER BY coalesce(ou.storage_bytes, 0) DESC, o.id)
      FROM orgs o JOIN subscriptions s ON s.org_id = o.id LEFT JOIN org_usage ou ON ou.org_id = o.id), '[]'::jsonb),
    -- The same picture kept twice in one studio's files: content-addressed keys make a repeat visible by its hash.
    'duplicates', (SELECT jsonb_build_object('groups', count(*), 'extraCopies', coalesce(sum(n - 1), 0), 'bytes', coalesce(sum(extra), 0))
                   FROM (SELECT count(*) AS n, (count(*) - 1) * max(byte_size) AS extra FROM org_files GROUP BY org_id, sha256 HAVING count(DISTINCT storage_key) > 1) d),
    'keys', (SELECT count(*) FROM (SELECT storage_key FROM org_files UNION SELECT storage_key FROM moodboard_images
                                   UNION SELECT storage_key FROM library_items WHERE storage_key IS NOT NULL
                                   UNION SELECT storage_key FROM scripts WHERE storage_key IS NOT NULL) k));
END;
$$;--> statement-breakpoint
-- Every object key the database points at under a prefix, so the API can tell which stored objects nothing names.
CREATE OR REPLACE FUNCTION app.cms_known_keys(p_prefix text) RETURNS SETOF text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r record; v_like text := replace(replace(p_prefix, '%', '\%'), '_', '\_') || '%';
BEGIN
  PERFORM app.require_cms('Storage');
  -- Every column in the public schema named storage_key or ending in _key that holds a key under the prefix.
  FOR r IN SELECT c.table_name, c.column_name FROM information_schema.columns c
           WHERE c.table_schema = 'public' AND c.data_type = 'text' AND (c.column_name = 'storage_key' OR c.column_name LIKE '%\_storage\_key' OR c.column_name LIKE '%\_key')
             AND c.table_name IN (SELECT tablename FROM pg_tables WHERE schemaname = 'public') LOOP
    RETURN QUERY EXECUTE format('SELECT %I FROM public.%I WHERE %I LIKE $1', r.column_name, r.table_name, r.column_name) USING v_like;
  END LOOP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_set_extra_storage(p_org uuid, p_gb integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Storage'); v_was integer; v_found boolean;
BEGIN
  SELECT extra_storage_gb, true INTO v_was, v_found FROM subscriptions WHERE org_id = p_org;
  IF v_found IS NULL THEN RAISE EXCEPTION 'There is no such studio.' USING ERRCODE = 'P0002'; END IF;
  UPDATE subscriptions SET extra_storage_gb = nullif(p_gb, 0), updated_at = now() WHERE org_id = p_org;
  PERFORM app.cms_audit(v_admin, 'storage.quota', 'storage', p_org::text, NULL, jsonb_build_object('extraGb', v_was), jsonb_build_object('extraGb', nullif(p_gb, 0)));
END;
$$;--> statement-breakpoint

-- ── AI usage ──
CREATE OR REPLACE FUNCTION app.cms_ai() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  RETURN jsonb_build_object(
    'usdToInr', coalesce((SELECT (value #>> '{}')::numeric FROM platform_settings WHERE key = 'ai.usdToInr'), NULL),
    'daily', (SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY d.day) FROM generate_series(app.cms_day(now()) - 29, app.cms_day(now()), interval '1 day') d(day)
              LEFT JOIN (SELECT app.cms_day(ts) AS day, count(*) AS n FROM usage_events WHERE ts > now() - interval '31 days' GROUP BY 1) c ON c.day = d.day::date),
    'features', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', kind, 'req', n, 'tin', tin, 'tout', tout, 'usd', usd) ORDER BY n DESC)
      FROM (SELECT kind, count(*) AS n, coalesce(sum(tokens_in), 0) AS tin, coalesce(sum(tokens_out), 0) AS tout, coalesce(sum(cost_usd), 0) AS usd
            FROM usage_events WHERE ts > now() - interval '30 days' GROUP BY kind) f), '[]'::jsonb),
    -- Where a job records failing: transcription jobs, scene analyses.
    'errors', jsonb_build_object(
      'transcription', jsonb_build_object('failed', (SELECT count(*) FROM transcription_jobs WHERE status = 'failed' AND created_at > now() - interval '30 days'),
                                          'all', (SELECT count(*) FROM transcription_jobs WHERE created_at > now() - interval '30 days')),
      'analysis', jsonb_build_object('failed', (SELECT count(*) FROM scene_analyses WHERE status = 'failed' AND created_at > now() - interval '30 days'),
                                     'all', (SELECT count(*) FROM scene_analyses WHERE created_at > now() - interval '30 days'),
                                     'latencyMs', (SELECT round(avg(latency_ms)) FROM scene_analyses WHERE latency_ms IS NOT NULL AND created_at > now() - interval '30 days'))),
    'since', (SELECT min(ts) FROM usage_events WHERE user_id IS NOT NULL),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'role', app.cms_role_of(u.persona),
        'plan', app.cms_plan_name(s.plan), 'planKey', s.plan, 'req', x.n, 'images', x.images) ORDER BY x.n DESC, u.id)
      FROM (SELECT user_id, count(*) AS n, count(*) FILTER (WHERE kind = 'image') AS images FROM usage_events WHERE user_id IS NOT NULL AND ts > now() - interval '30 days' GROUP BY user_id) x
      JOIN users u ON u.id = x.user_id
      LEFT JOIN LATERAL (SELECT org_id FROM app.auth_home_org(u.id)) h ON true LEFT JOIN subscriptions s ON s.org_id = h.org_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── Activity log: what people did, from the two logs that record it ──
CREATE OR REPLACE FUNCTION app.cms_activity(p_days integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  IF p_days < 1 OR p_days > 90 THEN RAISE EXCEPTION 'Pick between 1 and 90 days.' USING ERRCODE = '22023'; END IF;
  RETURN coalesce((SELECT jsonb_agg(r ORDER BY (r ->> 'ts') DESC) FROM (
    (SELECT jsonb_build_object('id', e.id, 'ts', e.created_at, 'uid', e.user_id, 'user', coalesce(nullif(btrim(u.display_name), ''), u.email),
        'role', app.cms_role_of(u.persona), 'mod', e.module, 'act', e.action, 'ent', coalesce(e.item, e.path, '-'), 'dev', e.device,
        'ip', coalesce(host(e.ip), '-'), 'sev', initcap(e.level), 'ms', e.ms) AS r
     FROM user_events e JOIN users u ON u.id = e.user_id WHERE e.created_at > now() - make_interval(days => p_days) ORDER BY e.created_at DESC LIMIT 4000)
    UNION ALL
    (SELECT jsonb_build_object('id', a.id, 'ts', a.created_at, 'uid', a.actor_user_id, 'user', coalesce(nullif(btrim(u.display_name), ''), u.email, 'Someone'),
        'role', app.cms_role_of(u.persona), 'mod', CASE a.entity_kind WHEN 'production' THEN 'My Space' WHEN 'member' THEN 'Team' WHEN 'script' THEN 'Content Studio'
          WHEN 'moodboard' THEN 'Pinterest mood board' WHEN 'costume' THEN 'Closet Studio' WHEN 'character' THEN 'Closet Studio' WHEN 'performer' THEN 'Cast'
          WHEN 'specification' THEN 'Measurements library' WHEN 'vendor' THEN 'Tailor requests' WHEN 'tailor-request' THEN 'Tailor requests' ELSE initcap(a.entity_kind) END,
        'act', initcap(a.verb) || ' ' || replace(a.entity_kind, '-', ' '), 'ent', coalesce(a.summary, '-'), 'dev', '-', 'ip', '-', 'sev', 'Info', 'ms', NULL) AS r
     FROM activity_events a LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.created_at > now() - make_interval(days => p_days) ORDER BY a.created_at DESC LIMIT 4000)
  ) x), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── Admin audit log: every change made from his panel (and the console before it) ──
CREATE OR REPLACE FUNCTION app.cms_audit_list() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'ts', a.created_at, 'admin', coalesce(nullif(btrim(u.display_name), ''), u.email),
      'action', a.action, 'kind', a.target_kind, 'target', a.target_id, 'reason', a.reason, 'ip', host(a.ip), 'before', a.before, 'after', a.after)
      ORDER BY a.created_at DESC, a.id)
    FROM (SELECT * FROM admin_audit ORDER BY created_at DESC, id LIMIT 5000) a JOIN users u ON u.id = a.actor_user_id), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── Settings: users on each plan, and Back up now ──
CREATE OR REPLACE FUNCTION app.cms_plan_counts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Settings');
  RETURN coalesce((SELECT jsonb_object_agg(plan, n) FROM (SELECT s.plan, count(DISTINCT m.user_id) AS n FROM subscriptions s
    JOIN memberships m ON m.org_id = s.org_id AND m.role = 'owner' GROUP BY s.plan) x), '{}'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_request_backup() RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_at text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
BEGIN
  UPDATE platform_settings SET value = to_jsonb(v_at), updated_by = v_admin, updated_at = now() WHERE key = 'backup.requestedAt';
  PERFORM app.cms_audit(v_admin, 'backup.request', 'backup', v_at, NULL, NULL, NULL);
  RETURN v_at;
END;
$$;--> statement-breakpoint
-- Read by the backup service (as the owner): is a run asked for that is newer than the last one?
CREATE OR REPLACE FUNCTION app.backup_requested() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT (value #>> '{}')::timestamptz > coalesce((SELECT max(started_at) FROM public.backup_runs), '-infinity')
                   FROM public.platform_settings WHERE key = 'backup.requestedAt' AND value IS NOT NULL), false)
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_file_rows(), app.backup_requested() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_storage()', 'app.cms_known_keys(text)', 'app.cms_set_extra_storage(uuid, integer)', 'app.cms_ai()', 'app.cms_activity(integer)',
    'app.cms_audit_list()', 'app.cms_plan_counts()', 'app.cms_request_backup()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
