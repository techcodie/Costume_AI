-- ════════════════════════════════════════════════════════════════════════════
-- 0172 · SIR'S CMS, THE OVERVIEW: his Dashboard, Usage analytics, Login
-- geography, Projects and characters, and Notepad usage — every figure
-- counted now from the records, none from a sample.
--
--   usage_events.user_id  WHO asked a model for something. The column fills
--                         itself from the request's acting person (the
--                         `app.current_user` every signed-in request sets),
--                         so no caller changes; rows written before today
--                         name nobody, and his "Heaviest users" says from when.
--   users.notes_limit     his "Set limit" on Notepad usage: a person's own
--                         ceiling on notes, refused at the next new note.
--
-- Dates are India's calendar (the company's hours), like the console's banner.
-- ════════════════════════════════════════════════════════════════════════════

ALTER TABLE "usage_events" ADD COLUMN "user_id" uuid DEFAULT nullif(current_setting('app.current_user', true), '')::uuid;--> statement-breakpoint
CREATE INDEX "usage_events_user" ON "usage_events" ("user_id", "ts");--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notes_limit" integer;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_notes_limit_range" CHECK ("notes_limit" IS NULL OR ("notes_limit" BETWEEN 0 AND 100000));--> statement-breakpoint

-- A day in India, for every per-day series.
CREATE OR REPLACE FUNCTION app.cms_day(p timestamptz) RETURNS date
  LANGUAGE sql IMMUTABLE AS $$ SELECT (p AT TIME ZONE 'Asia/Kolkata')::date $$;--> statement-breakpoint

-- People active in a window: a page opened, a sign-in, a studio action, or a session seen.
CREATE OR REPLACE FUNCTION app.cms_active_users(p_since timestamptz) RETURNS TABLE (user_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT e.user_id FROM public.user_events e WHERE e.created_at >= p_since
  UNION SELECT l.user_id FROM public.login_events l WHERE l.ok AND l.user_id IS NOT NULL AND l.created_at >= p_since
  UNION SELECT a.actor_user_id FROM public.activity_events a WHERE a.actor_user_id IS NOT NULL AND a.created_at >= p_since
  UNION SELECT s.user_id FROM public.sessions s WHERE s.last_seen_at >= p_since
$$;--> statement-breakpoint

-- Twelve weekly counts, oldest first, of a set of timestamps.
CREATE OR REPLACE FUNCTION app.cms_weekly(p_ts timestamptz[]) RETURNS jsonb
  LANGUAGE sql STABLE AS $$
  SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY w.i)
  FROM generate_series(0, 11) w(i)
  LEFT JOIN (SELECT 11 - floor(extract(epoch FROM (now() - t)) / 604800)::int AS i, count(*) AS n
             FROM unnest(p_ts) t WHERE t > now() - interval '12 weeks' GROUP BY 1) c ON c.i = w.i
$$;--> statement-breakpoint

-- ── his Dashboard ──
CREATE OR REPLACE FUNCTION app.cms_dashboard() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_week timestamptz := now() - interval '7 days'; v_users bigint := (SELECT count(*) FROM users);
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN jsonb_build_object(
    'users', v_users,
    'signupsWeekly', app.cms_weekly((SELECT array_agg(created_at) FROM users)),
    -- Active in each of the last twelve weeks, oldest first: someone who did anything recorded that week.
    'activeWeekly', (SELECT jsonb_agg((SELECT count(DISTINCT x.user_id) FROM (
          SELECT e.user_id FROM user_events e WHERE e.created_at >= now() - (w.i + 1) * interval '7 days' AND e.created_at < now() - w.i * interval '7 days'
          UNION SELECT l.user_id FROM login_events l WHERE l.ok AND l.created_at >= now() - (w.i + 1) * interval '7 days' AND l.created_at < now() - w.i * interval '7 days'
          UNION SELECT a.actor_user_id FROM activity_events a WHERE a.created_at >= now() - (w.i + 1) * interval '7 days' AND a.created_at < now() - w.i * interval '7 days') x
        WHERE x.user_id IS NOT NULL) ORDER BY w.i DESC) FROM generate_series(0, 11) w(i)),
    'activeThisWeek', (SELECT count(DISTINCT user_id) FROM app.cms_active_users(v_week)),
    'houses', (SELECT count(DISTINCT org_id) FROM app.cms_house_orgs()),
    'housesVerified', (SELECT count(DISTINCT h.org_id) FROM app.cms_house_orgs() h JOIN orgs o ON o.id = h.org_id WHERE o.verified_at IS NOT NULL),
    'housesWeekly', app.cms_weekly((SELECT array_agg(o.created_at) FROM orgs o WHERE o.id IN (SELECT org_id FROM app.cms_house_orgs()))),
    'freelancers', (SELECT count(*) FROM freelancer_portfolios),
    'freelancersLive', (SELECT count(*) FROM public_portfolios WHERE hidden_at IS NULL),
    'freelancersWeekly', app.cms_weekly((SELECT array_agg(created_at) FROM freelancer_portfolios)),
    'characters', (SELECT count(*) FROM characters c JOIN projects p ON p.id = c.project_id WHERE p.archived_at IS NULL),
    'projects', (SELECT count(*) FROM projects WHERE archived_at IS NULL),
    'charsRecent', (SELECT coalesce(jsonb_agg(n ORDER BY created_at), '[]'::jsonb) FROM (
        SELECT p.created_at, (SELECT count(*) FROM characters c WHERE c.project_id = p.id) AS n FROM projects p WHERE p.archived_at IS NULL ORDER BY p.created_at DESC LIMIT 12) x),
    'listings', (SELECT count(*) FROM public_listings), 'listingsLive', (SELECT count(*) FROM public_listings WHERE hidden_at IS NULL),
    'listingsWeekly', app.cms_weekly((SELECT array_agg(published_at) FROM public_listings)),
    'images', coalesce((SELECT sum(images) FROM app.cms_user_files()), 0),
    'bytes', coalesce((SELECT sum(storage_bytes) FROM org_usage), 0),
    'notes', (SELECT count(*) FROM notepad_notes), 'notePeople', (SELECT count(DISTINCT user_id) FROM notepad_notes),
    'aiRequests30', (SELECT count(*) FROM usage_events WHERE ts > now() - interval '30 days'),
    'aiCostUsd30', (SELECT coalesce(sum(cost_usd), 0) FROM usage_events WHERE ts > now() - interval '30 days'),
    'aiDaily', (SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY d.day) FROM generate_series(app.cms_day(now()) - 11, app.cms_day(now()), interval '1 day') d(day)
                LEFT JOIN (SELECT app.cms_day(ts) AS day, count(*) AS n FROM usage_events WHERE ts > now() - interval '13 days' GROUP BY 1) c ON c.day = d.day::date),
    'openGigs', (SELECT count(*) FROM public_leads WHERE status = 'open' AND hidden_at IS NULL),
    'applications', (SELECT count(*) FROM lead_applications),
    'roles', (SELECT coalesce(jsonb_agg(jsonb_build_object('l', l, 'v', n) ORDER BY n DESC, l), '[]'::jsonb)
              FROM (SELECT app.cms_role_of(persona) AS l, count(*) AS n FROM users GROUP BY 1) r),
    'features', (SELECT coalesce(jsonb_agg(jsonb_build_object('l', module, 'v', n) ORDER BY n DESC, module), '[]'::jsonb)
                 FROM (SELECT module, count(DISTINCT user_id) AS n FROM user_events WHERE path IS NOT NULL AND module <> 'Other' GROUP BY module ORDER BY 2 DESC LIMIT 10) f),
    'imagesByModule', (SELECT coalesce(jsonb_agg(jsonb_build_object('l', module, 'v', n) ORDER BY n DESC), '[]'::jsonb)
                       FROM (SELECT module, sum(images) AS n FROM app.cms_user_files() GROUP BY module HAVING sum(images) > 0) m),
    'attention', jsonb_build_object(
      'signups', (SELECT count(*) FROM users WHERE approval = 'pending' AND disabled_at IS NULL),
      'kyc', (SELECT count(*) FROM users WHERE kyc_status = 'pending'),
      'reports', (SELECT count(*) FROM moderation_reports WHERE status = 'open'),
      'failedMessages', (SELECT count(*) FROM cms_messages m LEFT JOIN mail_outbox o ON o.id = m.mail_id WHERE (m.mail_id IS NULL AND m.status = 'Failed') OR o.status = 'failed'),
      'overStorage', (SELECT count(*) FROM org_usage u JOIN subscriptions s ON s.org_id = u.org_id
                      WHERE s.plan IN ('plus', 'student') AND u.storage_bytes > 0.9 * 1 * 1073741824
                         OR s.plan = 'gold' AND u.storage_bytes > 0.9 * 20 * 1073741824
                         OR s.plan = 'platinum' AND u.storage_bytes > 0.9 * 50 * 1073741824)),
    'health', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', h.check_key, 'state', h.state,
                 'uptime', (SELECT round(100.0 * count(*) FILTER (WHERE x.ok) / nullif(count(*) FILTER (WHERE x.state <> 'not_set_up'), 0), 2)
                            FROM health_checks x WHERE x.check_key = h.check_key AND x.checked_at > now() - interval '7 days'),
                 'at', h.checked_at) ORDER BY h.check_key), '[]'::jsonb)
               FROM (SELECT DISTINCT ON (check_key) check_key, state, checked_at FROM health_checks ORDER BY check_key, checked_at DESC) h),
    'feed', (SELECT coalesce(jsonb_agg(f ORDER BY (f ->> 'at') DESC), '[]'::jsonb) FROM (
        SELECT jsonb_build_object('id', e.id, 'user', coalesce(nullif(btrim(u.display_name), ''), u.email), 'act', e.action, 'mod', e.module,
                                  'role', app.cms_role_of(u.persona), 'at', e.created_at) AS f
        FROM user_events e JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 10) x));
END;
$$;--> statement-breakpoint

-- ── his Usage analytics ──
CREATE OR REPLACE FUNCTION app.cms_analytics() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM users),
    'dau', (SELECT count(DISTINCT user_id) FROM app.cms_active_users(now() - interval '1 day')),
    'wau', (SELECT count(DISTINCT user_id) FROM app.cms_active_users(now() - interval '7 days')),
    'mau', (SELECT count(DISTINCT user_id) FROM app.cms_active_users(now() - interval '30 days')),
    'roles', (SELECT coalesce(jsonb_agg(jsonb_build_object('role', l, 'n', n) ORDER BY l), '[]'::jsonb)
              FROM (SELECT app.cms_role_of(persona) AS l, count(*) AS n FROM users GROUP BY 1) r),
    -- Who uses what: for each feature and role, how many people of that role opened it.
    'heat', (SELECT coalesce(jsonb_agg(jsonb_build_object('f', module, 'role', role, 'n', n)), '[]'::jsonb) FROM (
        SELECT e.module, app.cms_role_of(u.persona) AS role, count(DISTINCT e.user_id) AS n
        FROM user_events e JOIN users u ON u.id = e.user_id WHERE e.path IS NOT NULL AND e.module <> 'Other' GROUP BY 1, 2) h),
    'byHour', (SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY hh.h) FROM generate_series(0, 23) hh(h)
               LEFT JOIN (SELECT extract(hour FROM created_at AT TIME ZONE 'Asia/Kolkata')::int AS h, count(*) AS n FROM user_events GROUP BY 1) c ON c.h = hh.h),
    'devices', (SELECT coalesce(jsonb_agg(jsonb_build_object('l', device, 'v', n) ORDER BY n DESC), '[]'::jsonb)
                FROM (SELECT device, count(*) AS n FROM user_events GROUP BY 1) d),
    'cohorts', (SELECT jsonb_agg(jsonb_build_object('month', to_char(m.m, 'Mon YYYY'),
                  'joined', (SELECT count(*) FROM users u WHERE date_trunc('month', u.created_at AT TIME ZONE 'Asia/Kolkata') = m.m),
                  'active', (SELECT count(*) FROM users u WHERE date_trunc('month', u.created_at AT TIME ZONE 'Asia/Kolkata') = m.m
                               AND u.id IN (SELECT user_id FROM app.cms_active_users(now() - interval '30 days')))) ORDER BY m.m)
                FROM generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') - interval '5 months',
                                     date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata'), interval '1 month') m(m)),
    'logins', (SELECT coalesce(jsonb_agg(jsonb_build_object('l', role, 'logins', logins, 'people', people) ORDER BY role), '[]'::jsonb) FROM (
        SELECT app.cms_role_of(u.persona) AS role, count(l.id) AS logins, count(DISTINCT u.id) AS people
        FROM users u LEFT JOIN login_events l ON l.user_id = u.id AND l.ok GROUP BY 1) x));
END;
$$;--> statement-breakpoint

-- ── his Login geography: every sign-in of the last p_days, with its place (the person's own) ──
CREATE OR REPLACE FUNCTION app.cms_logins(p_days integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  IF p_days NOT IN (7, 30, 90) THEN RAISE EXCEPTION 'Pick 7, 30 or 90 days.' USING ERRCODE = '22023'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'ts', l.created_at, 'uid', l.user_id,
      'name', coalesce(nullif(btrim(u.display_name), ''), u.email, 'No account'), 'role', CASE WHEN u.id IS NULL THEN '-' ELSE app.cms_role_of(u.persona) END,
      'country', coalesce(l.country, 'Not given'), 'state', coalesce(l.state, 'Not given'), 'city', coalesce(l.city, 'Not given'),
      'dev', l.device, 'ip', host(l.ip), 'ok', l.ok) ORDER BY l.created_at DESC, l.id)
    FROM login_events l LEFT JOIN users u ON u.id = l.user_id WHERE l.created_at > now() - make_interval(days => p_days)), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── his Projects and characters ──
CREATE OR REPLACE FUNCTION app.cms_projects() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'house', o.name, 'type', coalesce(ct.label, p.format, 'Not set'),
      'genre', coalesce(array_to_string(p.genre, ', '), ''),
      'chars', (SELECT count(*) FROM characters c WHERE c.project_id = p.id),
      'scenes', coalesce((SELECT s.scene_count FROM scripts s WHERE s.project_id = p.id ORDER BY s.created_at DESC LIMIT 1), 0),
      'songs', greatest(coalesce(p.songs_count, 0), (SELECT count(*) FROM project_songs ps WHERE ps.project_id = p.id)),
      'budget', d.movie_budget_minor, 'currency', d.currency,
      'stage', CASE p.status WHEN 'development' THEN 'Planning' WHEN 'pre_production' THEN 'Pre-production' WHEN 'shooting' THEN 'Shooting'
                             WHEN 'post' THEN 'Post' WHEN 'wrapped' THEN 'Wrapped' ELSE p.status END,
      'looks', (SELECT count(*) FROM costume_looks cl JOIN scripts s ON s.id = cl.script_id WHERE s.project_id = p.id AND cl.is_current),
      'images', (SELECT count(*) FROM org_files f WHERE f.project_id = p.id AND f.kind = 'picture'),
      'updated', p.updated_at) ORDER BY p.updated_at DESC, p.id)
    FROM projects p JOIN orgs o ON o.id = p.org_id LEFT JOIN content_types ct ON ct.key = p.content_type
    LEFT JOIN project_details d ON d.project_id = p.id
    WHERE p.archived_at IS NULL), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_project(p_project uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'locations', (SELECT count(DISTINCT sc.location) FROM scenes sc WHERE sc.project_id = p_project
                    AND sc.script_id = (SELECT s.id FROM scripts s WHERE s.project_id = p_project ORDER BY s.created_at DESC LIMIT 1)),
    'shootStart', (SELECT shoot_start FROM project_details WHERE project_id = p_project),
    'shootEnd', (SELECT shoot_end FROM project_details WHERE project_id = p_project),
    'characters', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'n', c.canonical_name, 'scenes', c.scene_count,
        'first', (SELECT sc.display_number FROM scenes sc WHERE sc.id = c.first_scene_id),
        'firstIndex', (SELECT sc.scene_index FROM scenes sc WHERE sc.id = c.first_scene_id),
        'looks', (SELECT count(*) FROM costume_looks cl JOIN scripts s ON s.id = cl.script_id WHERE s.project_id = p_project AND cl.is_current AND cl.character = c.canonical_name))
        ORDER BY c.scene_count DESC, c.canonical_name) FROM characters c WHERE c.project_id = p_project), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- His "Move to next stage": a studio's production moved on by an admin, audited.
CREATE OR REPLACE FUNCTION app.cms_project_next_stage(p_project uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_was text; v_to text;
BEGIN
  SELECT status INTO v_was FROM projects WHERE id = p_project AND archived_at IS NULL;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such production.' USING ERRCODE = 'P0002'; END IF;
  v_to := CASE v_was WHEN 'development' THEN 'pre_production' WHEN 'pre_production' THEN 'shooting' WHEN 'shooting' THEN 'post' WHEN 'post' THEN 'wrapped' END;
  IF v_to IS NULL THEN RAISE EXCEPTION 'This production is wrapped.' USING ERRCODE = '22023'; END IF;
  UPDATE projects SET status = v_to, updated_at = now() WHERE id = p_project;
  PERFORM app.cms_audit(v_admin, 'project.stage', 'project', p_project::text, NULL, jsonb_build_object('status', v_was), jsonb_build_object('status', v_to));
  RETURN v_to;
END;
$$;--> statement-breakpoint

-- ── his Notepad usage: counts and sizes only, never a note's words ──
CREATE OR REPLACE FUNCTION app.cms_notepad() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Logs');
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM users),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'role', app.cms_role_of(u.persona),
        'notes', x.notes, 'words', x.words, 'pinned', x.pinned, 'shared', x.shared, 'bytes', x.bytes, 'last', x.last, 'limit', u.notes_limit) ORDER BY x.notes DESC, u.id)
      FROM (SELECT user_id, count(*) AS notes,
                   sum(coalesce(array_length(regexp_split_to_array(btrim(coalesce(title, '') || ' ' || coalesce(body, '')), '\s+'), 1), 0)) AS words,
                   count(*) FILTER (WHERE pinned) AS pinned, count(*) FILTER (WHERE shared) AS shared,
                   sum(octet_length(coalesce(title, '')) + octet_length(coalesce(body, ''))) AS bytes, max(updated_at) AS last
            FROM notepad_notes GROUP BY user_id) x JOIN users u ON u.id = x.user_id), '[]'::jsonb),
    'daily', (SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY d.day) FROM generate_series(app.cms_day(now()) - 29, app.cms_day(now()), interval '1 day') d(day)
              LEFT JOIN (SELECT app.cms_day(created_at) AS day, count(*) AS n FROM notepad_notes WHERE created_at > now() - interval '31 days' GROUP BY 1) c ON c.day = d.day::date));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_set_notes_limit(p_user uuid, p_limit integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Logs'); v_was integer; v_found boolean;
BEGIN
  SELECT notes_limit, true INTO v_was, v_found FROM users WHERE id = p_user;
  IF v_found IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  UPDATE users SET notes_limit = p_limit WHERE id = p_user;
  PERFORM app.cms_audit(v_admin, 'note_limit.set', 'note_limit', p_user::text, NULL, jsonb_build_object('limit', v_was), jsonb_build_object('limit', p_limit));
END;
$$;--> statement-breakpoint
-- The person's own ceiling, read by the Notepad before a new note (NULL: no ceiling of their own).
CREATE OR REPLACE FUNCTION app.my_notes_limit() RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT notes_limit FROM public.users WHERE id = app.actor()
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_active_users(timestamptz), app.cms_weekly(timestamptz[]) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_dashboard()', 'app.cms_analytics()', 'app.cms_logins(integer)', 'app.cms_projects()', 'app.cms_project(uuid)',
    'app.cms_project_next_stage(uuid)', 'app.cms_notepad()', 'app.cms_set_notes_limit(uuid, integer)', 'app.my_notes_limit()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
