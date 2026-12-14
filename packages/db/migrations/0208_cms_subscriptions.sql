-- ════════════════════════════════════════════════════════════════════════════
-- 0208 · SIR'S 14 DECEMBER SUBSCRIPTIONS (Commerce → Subscriptions: Overview,
--        Members, Purchases, Teams and seats, Plans and prices)
--
--   Read from the billing tables as they are (0128, 0192). Nothing is added
--   and nothing is written.
--
--   1. A MEMBER is a studio (its subscription row), listed when it is on a
--      plan now — a trial, a paid plan, a plan the platform team granted — or
--      has ever paid for one. A studio whose trial ran out unpaid is not a
--      member. Sample-data and development-seed studios (orgs.source) are not
--      listed: nobody pays for them.
--   2. ITS STATUS is billing/state.ts's own reading (lapseOf), applied here
--      WITHOUT writing: the row is moved to Starter by the studio's next
--      request, not by an admin looking at it. Active, Trial, Past due,
--      Cancelled (runs to the period's end), Expired (a paid plan that ended).
--   3. PAID BY says whether Razorpay charges it, or the platform team granted
--      the plan with no payment (Set plan, Enterprise), or it is a trial —
--      "paying" is the first only.
--   4. ITS AMOUNT is what its last plan invoice charged before GST, for that
--      invoice's period: a price changed since applies from the next charge.
--      No plan invoice, no amount.
--   5. A PURCHASE is an invoice (0105): every payment of a plan, an add-on or
--      credits has exactly one. A plan invoice is New (the studio's first),
--      Renewal (the same plan as its last) or Change of plan; the others say
--      what was bought, from the payment they were issued for.
-- ════════════════════════════════════════════════════════════════════════════

-- The studios listed, with the status as billing/state.ts reads it. Internal: only the definer functions below call it.
CREATE OR REPLACE FUNCTION app.cms_sub_rows()
  RETURNS TABLE (org_id uuid, status text, paid_by text, paid_ever boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH s AS (
    SELECT s.*, EXISTS (SELECT 1 FROM invoices i WHERE i.org_id = s.org_id AND i.plan IS NOT NULL) AS paid_ever,
      -- billing/state.ts lapseOf: which lapse applies now. Starter and Student never lapse; they are not plans anybody pays for.
      (s.status = 'read_only'
        OR (s.status = 'trialing' AND s.trial_ends_at IS NOT NULL AND s.trial_ends_at <= now())
        OR (s.status = 'cancelled' AND (s.current_period_end IS NULL OR s.current_period_end <= now()))
        OR (s.status = 'active' AND s.cancel_at_period_end AND s.current_period_end IS NOT NULL AND s.current_period_end <= now())) AS lapsed
    FROM subscriptions s JOIN orgs o ON o.id = s.org_id
    WHERE o.source = 'user'
  )
  SELECT s.org_id,
    CASE WHEN s.plan IN ('starter', 'student') OR s.lapsed THEN 'Expired'
         WHEN s.status = 'trialing' THEN 'Trial'
         WHEN s.status = 'past_due' THEN 'Past due'
         WHEN s.status = 'cancelled' OR s.cancel_at_period_end THEN 'Cancelled'
         ELSE 'Active' END,
    CASE WHEN s.plan IN ('starter', 'student') OR s.lapsed THEN 'Nobody now'
         WHEN s.status = 'trialing' THEN 'Trial'
         WHEN s.razorpay_subscription_id IS NOT NULL THEN 'Razorpay'
         ELSE 'Granted' END,
    s.paid_ever
  FROM s
  WHERE (s.plan NOT IN ('starter', 'student') AND NOT s.lapsed) OR s.paid_ever
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_subscriptions() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN (
    WITH r AS (SELECT * FROM app.cms_sub_rows()),
    inv AS (
      SELECT i.*, (i.cgst_minor + i.sgst_minor + i.igst_minor) AS gst_minor,
        lag(i.plan) OVER (PARTITION BY i.org_id, (i.plan IS NOT NULL) ORDER BY i.issued_at, i.number) AS prev_plan,
        row_number() OVER (PARTITION BY i.org_id, (i.plan IS NOT NULL) ORDER BY i.issued_at, i.number) AS nth,
        row_number() OVER (PARTITION BY i.org_id, (i.plan IS NOT NULL) ORDER BY i.issued_at DESC, i.number DESC) AS latest,
        po.purpose
      FROM invoices i
      LEFT JOIN payment_orders po ON i.plan IS NULL AND po.razorpay_payment_id = i.razorpay_payment_id AND po.org_id = i.org_id
      JOIN orgs o ON o.id = i.org_id AND o.source = 'user'
    ),
    owner AS (
      SELECT DISTINCT ON (m.org_id) m.org_id, u.id, u.display_name, u.email
      FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.role = 'owner' ORDER BY m.org_id, m.created_at, u.id
    )
    SELECT jsonb_build_object(
      'members', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', s.org_id, 'name', o.name, 'plan', s.plan, 'planName', app.plan_name(s.plan),
          'owner', CASE WHEN ow.id IS NULL THEN NULL ELSE jsonb_build_object('id', ow.id, 'name', coalesce(ow.display_name, ow.email), 'email', ow.email) END,
          'status', r.status, 'paidBy', r.paid_by, 'cycle', s.billing_cycle,
          'amountMinor', li.subtotal_minor, 'amountDays', CASE WHEN li.id IS NULL THEN NULL ELSE round(extract(epoch FROM li.period_end - li.period_start) / 86400) END,
          'since', coalesce(fi.issued_at, s.created_at), 'paidSince', fi.issued_at,
          'trialEndsAt', s.trial_ends_at, 'periodEnd', s.current_period_end, 'scheduledPlan', s.scheduled_plan,
          'team', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(u.display_name, u.email), 'email', u.email, 'role', m.role, 'since', m.created_at)
                              ORDER BY (m.role = 'owner') DESC, m.created_at, u.id)
                            FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = s.org_id), '[]'::jsonb),
          'boughtSeats', (SELECT coalesce(sum(a.seats), 0) FROM org_addons a WHERE a.org_id = s.org_id AND a.starts_at <= now() AND a.ends_at > now()),
          'boughtViewers', (SELECT coalesce(sum(a.viewers), 0) FROM org_addons a WHERE a.org_id = s.org_id AND a.starts_at <= now() AND a.ends_at > now()),
          'invited', (SELECT count(*) FROM invitations v WHERE v.org_id = s.org_id AND v.accepted_at IS NULL AND v.expires_at > now())
        ) ORDER BY coalesce(fi.issued_at, s.created_at) DESC, s.org_id)
        FROM r JOIN subscriptions s ON s.org_id = r.org_id JOIN orgs o ON o.id = s.org_id
        LEFT JOIN owner ow ON ow.org_id = s.org_id
        LEFT JOIN inv fi ON fi.org_id = s.org_id AND fi.plan IS NOT NULL AND fi.nth = 1
        LEFT JOIN inv li ON li.org_id = s.org_id AND li.plan IS NOT NULL AND li.latest = 1), '[]'::jsonb),
      'purchases', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'id', i.id, 'number', i.number, 'at', i.issued_at, 'orgId', i.org_id, 'org', o.name,
          'plan', i.plan, 'planName', CASE WHEN i.plan IS NULL THEN NULL ELSE app.plan_name(i.plan) END, 'item', i.item,
          'kind', CASE WHEN i.plan IS NULL THEN CASE i.purpose WHEN 'credits' THEN 'Credits' WHEN 'addon' THEN 'Add-on' ELSE 'Other' END
                       WHEN i.nth = 1 THEN 'New' WHEN i.prev_plan = i.plan THEN 'Renewal' ELSE 'Change of plan' END,
          'subtotalMinor', i.subtotal_minor, 'gstMinor', i.gst_minor, 'totalMinor', i.total_minor
        ) ORDER BY i.issued_at DESC, i.number DESC)
        FROM inv i JOIN orgs o ON o.id = i.org_id), '[]'::jsonb),
      'plans', coalesce((SELECT jsonb_agg(jsonb_build_object('key', c.key, 'name', c.name, 'monthlyMinor', c.monthly_minor, 'yearlyMinor', c.yearly_minor,
          'offered', c.offered, 'badge', c.badge) ORDER BY c.position, c.key) FROM plan_catalogue c), '[]'::jsonb),
      -- The extra seats a studio can buy, with their prices before GST (0192 billing_extras).
      'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('key', e.key, 'kind', e.kind, 'name', e.name, 'priceMinor', e.price_minor, 'offered', e.offered)
          ORDER BY e.position, e.key) FROM billing_extras e WHERE e.kind IN ('seat', 'viewer')), '[]'::jsonb),
      -- Sir's "Free, not paying": studios on no plan now (Starter, or a trial that has run out) other than students.
      'free', (SELECT count(*) FROM subscriptions s JOIN orgs o ON o.id = s.org_id
               WHERE o.source = 'user' AND s.plan <> 'student'
                 AND NOT EXISTS (SELECT 1 FROM app.cms_sub_rows() r WHERE r.org_id = s.org_id AND r.status <> 'Expired')),
      'students', (SELECT count(*) FROM subscriptions s JOIN orgs o ON o.id = s.org_id WHERE o.source = 'user' AND s.plan = 'student')
    )
  );
END;
$$;--> statement-breakpoint

-- The sidebar's figure: paying members, as the Overview counts them (Razorpay charges them; active or past due).
CREATE OR REPLACE FUNCTION app.cms_counts_subs() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('subs', (SELECT count(*) FROM app.cms_sub_rows() r WHERE r.paid_by = 'Razorpay' AND r.status IN ('Active', 'Past due')))
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_sub_rows(), app.cms_counts_subs() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_subscriptions() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_subscriptions() TO costume_app;
