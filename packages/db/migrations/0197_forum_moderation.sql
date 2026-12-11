-- 0197: the CMS moderates the Global forum.
--
-- docs/studio-7dec.md left open "who moderates the Global forum: should the CMS be able to hide posts and
-- replies?". Decided yes. 0177 gave forum_posts and forum_replies a `hidden_at` that every read already
-- honours (its policies, forum_reply, forum_like_counts), and nothing could set it. Now:
--
--   * app.hide_public_item learns 'forum_post' and 'forum_reply'. The console's reasoned wrapper (0133) is
--     unchanged and calls it, so a hide carries a reason into admin_audit like every other hide.
--   * app.admin_forum_recent lists the newest posts and replies, hidden ones included, for the CMS to read.
--   * app.admin_show_forum_item puts a hidden one back, with its reason, because a hide made in error
--     should not need a database session to undo.

-- Hides a published item everywhere, and settles every open report on it (0126; the forum's two kinds added).
CREATE OR REPLACE FUNCTION app.hide_public_item(p_kind text, p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_platform_admin();
BEGIN
  CASE p_kind
    WHEN 'lead' THEN UPDATE public_leads SET hidden_at = now() WHERE id = p_id;
    WHEN 'profile' THEN UPDATE public_profiles SET hidden_at = now() WHERE id = p_id;
    WHEN 'listing' THEN UPDATE public_listings SET hidden_at = now() WHERE id = p_id;
    WHEN 'catalogue' THEN UPDATE public_catalogue_items SET hidden_at = now() WHERE id = p_id;
    -- A forum item already hidden is not hidden again: its first hide's time is the one that stands.
    WHEN 'forum_post' THEN UPDATE forum_posts SET hidden_at = now() WHERE id = p_id AND hidden_at IS NULL;
    WHEN 'forum_reply' THEN UPDATE forum_replies SET hidden_at = now() WHERE id = p_id AND hidden_at IS NULL;
    ELSE RAISE EXCEPTION 'Nothing of that kind is published.' USING ERRCODE = '22023';
  END CASE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is nothing published there to hide.' USING ERRCODE = 'P0002'; END IF;
  UPDATE moderation_reports SET status = 'hidden', resolved_by = v_admin, resolved_at = now()
  WHERE target_kind = p_kind AND target_id = p_id AND status = 'open';
END;
$$;--> statement-breakpoint

-- The newest posts and replies on the forum, hidden ones included (the console reads what it moderates).
CREATE OR REPLACE FUNCTION app.admin_forum_recent(p_limit integer)
  RETURNS TABLE (kind text, id uuid, post_id uuid, post_title text, body text, author_name text, studio text, country text, created_at timestamptz, hidden_at timestamptz)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN QUERY
  SELECT x.k, x.item, x.post, x.ptitle, x.txt, x.author, x.org_name, x.ctry, x.at, x.hid
  FROM (
    SELECT 'forum_post'::text AS k, p.id AS item, p.id AS post, p.title AS ptitle, p.body AS txt, p.author_name AS author,
           o.name AS org_name, p.country AS ctry, p.created_at AS at, p.hidden_at AS hid
    FROM forum_posts p JOIN orgs o ON o.id = p.poster_org_id
    UNION ALL
    SELECT 'forum_reply'::text, r.id, r.post_id, p.title, r.body, r.author_name, o.name, p.country, r.created_at, r.hidden_at
    FROM forum_replies r JOIN forum_posts p ON p.id = r.post_id JOIN orgs o ON o.id = r.poster_org_id
  ) x
  ORDER BY x.at DESC, x.item DESC
  LIMIT least(greatest(coalesce(p_limit, 60), 1), 200);
END;
$$;--> statement-breakpoint

-- Puts a hidden forum post or reply back on the forum, with the reason, kept in admin_audit.
CREATE OR REPLACE FUNCTION app.admin_show_forum_item(p_kind text, p_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin();
BEGIN
  CASE p_kind
    WHEN 'forum_post' THEN UPDATE forum_posts SET hidden_at = NULL WHERE id = p_id AND hidden_at IS NOT NULL;
    WHEN 'forum_reply' THEN UPDATE forum_replies SET hidden_at = NULL WHERE id = p_id AND hidden_at IS NOT NULL;
    ELSE RAISE EXCEPTION 'Only a forum post or reply is shown again here.' USING ERRCODE = '22023';
  END CASE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That is not hidden.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.admin_audit_write(v_admin, p_kind || '.show', 'published', p_id::text, p_reason,
    jsonb_build_object('hidden', true), jsonb_build_object('hidden', false, 'kind', p_kind));
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.admin_forum_recent(integer), app.admin_show_forum_item(text, uuid, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.admin_forum_recent(integer), app.admin_show_forum_item(text, uuid, text) TO costume_app;
