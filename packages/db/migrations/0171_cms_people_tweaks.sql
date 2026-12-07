-- ════════════════════════════════════════════════════════════════════════════
-- 0171 · his approval queue shows, under each waiting sign-up, a row of small
-- tags. In his file they are features; a person who has not been let in has
-- used none, so here they are what the person told us when they signed up
-- (their workshop, their city, their specialities…), as words.
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION app.cms_queue_people() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'signups', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email,
        'role', app.cms_role_of(u.persona), 'city', coalesce(u.city, ''), 'joined', u.created_at,
        'answers', coalesce((SELECT jsonb_agg(v ORDER BY a.question_key) FROM user_profile_answers a
                             CROSS JOIN LATERAL (SELECT app.cms_answer(u.id, a.question_key) AS v) x WHERE a.user_id = u.id AND x.v IS NOT NULL), '[]'::jsonb))
        ORDER BY u.created_at, u.id) FROM users u WHERE u.approval = 'pending' AND u.disabled_at IS NULL), '[]'::jsonb),
    'kyc', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email), 'role', app.cms_role_of(u.persona),
        'documents', (SELECT jsonb_agg(jsonb_build_object('kind', d.kind, 'contentType', d.content_type, 'uploadedAt', d.created_at) ORDER BY d.kind)
                      FROM user_kyc_documents d WHERE d.user_id = u.id))
        ORDER BY u.created_at, u.id) FROM users u WHERE u.kyc_status = 'pending'), '[]'::jsonb));
END;
$$;
--> statement-breakpoint

-- His Add production house: the house's name for the studio, the contact person's name for their account.
CREATE OR REPLACE FUNCTION app.cms_create_house(p_name text, p_contact text, p_email text, p_type text, p_city text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  IF nullif(btrim(coalesce(p_name, '')), '') IS NULL THEN RAISE EXCEPTION 'Name is needed' USING ERRCODE = '22023'; END IF;
  v := app.cms_create_user(p_email, coalesce(nullif(btrim(coalesce(p_contact, '')), ''), btrim(p_name)), 'Production house', NULL, coalesce(p_type, 'Production house'), p_city);
  UPDATE orgs SET name = left(btrim(p_name), 120) WHERE id = (v ->> 'orgId')::uuid;
  RETURN v;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_create_house(text, text, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_create_house(text, text, text, text, text) TO costume_app;--> statement-breakpoint

-- His house drawer messages the house's contact: the owner's id travels with the row.
CREATE OR REPLACE FUNCTION app.cms_houses() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Users');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', o.id, 'name', o.name, 'ownerId', u.id, 'contact', coalesce(nullif(btrim(u.display_name), ''), u.email), 'email', u.email, 'phone', u.phone,
      'type', coalesce(o.house_type, 'Production house'), 'city', coalesce(u.city, ''), 'since', o.founded_year,
      'verified', CASE WHEN o.verified_at IS NULL THEN 'Pending' ELSE 'Verified' END,
      'projects', (SELECT count(*) FROM projects p WHERE p.org_id = o.id AND p.archived_at IS NULL),
      'chars', (SELECT count(*) FROM characters c WHERE c.org_id = o.id),
      'openGigs', (SELECT count(*) FROM leads l WHERE l.org_id = o.id AND l.status = 'open'),
      'team', (SELECT count(*) FROM memberships m WHERE m.org_id = o.id),
      'plan', app.cms_plan_name(s.plan), 'status', app.cms_org_status(o.id),
      'bytes', coalesce((SELECT ou.storage_bytes FROM org_usage ou WHERE ou.org_id = o.id), 0),
      'joined', o.created_at) ORDER BY o.created_at DESC, o.id)
    FROM app.cms_house_orgs() h JOIN orgs o ON o.id = h.org_id JOIN users u ON u.id = h.owner_id
    LEFT JOIN subscriptions s ON s.org_id = o.id), '[]'::jsonb);
END;
$$;