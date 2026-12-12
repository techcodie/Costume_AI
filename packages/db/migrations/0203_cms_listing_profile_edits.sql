-- 0203 · sir's 13 December ask for the Marketplace and Freelancers pages: "while we edit any product we
-- click on edit, if we have side bar open as profile card, as when we do changes, it should be seen on
-- live preview". The admin corrects a studio's listing, or a freelancer's profile, in one drawer whose top
-- is the site's own card drawn from what is typed.
--
-- Each lives twice: the owner's private row (market_listings, freelancer_portfolios) and the copy published
-- from it (public_listings, public_portfolios), which other studios read. The owner's next publish copies
-- the private row over the copy (app.publish_listing, app.publish_portfolio), so a change written only to
-- the copy would be silently undone by it. So each Save writes BOTH, in one function, with one audit row.
--
--   app.cms_listing(id)            one published listing in full, for the drawer: its words, its prices and
--                                  its pictures (the seller's own listing images, which the admin does not change)
--   app.cms_listing_edit(...)      the admin's Save. A published copy whose listing is gone is changed alone
--   app.cms_portfolio(id)          one freelancer's profile in full: its words, works, rating and applications
--   app.cms_portfolio_edit(...)    the admin's Save
--
-- No table, column or CHECK is added. Every value is refused here in a sentence, NULL decided first,
-- before either row is written; the private rows' own CHECKs (0109, 0168, 0178; 0143) still hold.

-- ── the marketplace ──

-- What a listing says that the admin may change, in one shape, for the audit row and the "nothing changed" test.
CREATE OR REPLACE FUNCTION app.cms_listing_words(p_title text, p_offer text, p_price_minor bigint, p_sale_price_minor bigint,
    p_deposit_minor bigint, p_city text, p_condition text, p_sizes text[], p_description text) RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('title', p_title, 'offer', p_offer, 'priceMinor', p_price_minor, 'salePriceMinor', p_sale_price_minor,
    'depositMinor', p_deposit_minor, 'city', p_city, 'condition', p_condition, 'sizes', to_jsonb(coalesce(p_sizes, '{}'::text[])),
    'description', p_description)
$$;--> statement-breakpoint

-- His drawer: a published listing as the site's card and page show it (the published copy's words), and its pictures.
CREATE OR REPLACE FUNCTION app.cms_listing(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE pl public_listings; l market_listings;
BEGIN
  PERFORM app.require_cms('Commerce');
  SELECT * INTO pl FROM public_listings WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such listing.' USING ERRCODE = 'P0002'; END IF;
  -- Its source row, when there is one (l stays all NULL when there is not).
  SELECT * INTO l FROM market_listings WHERE id = pl.listing_id;
  RETURN jsonb_build_object('id', pl.id, 'ref', app.cms_ref('MK', pl.id), 'listingId', pl.listing_id, 'sellerRow', l.id IS NOT NULL,
    'title', pl.title, 'description', pl.description, 'offer', pl.offer, 'priceMinor', pl.price_minor, 'salePriceMinor', pl.sale_price_minor,
    'depositMinor', pl.deposit_minor, 'currency', pl.currency, 'sizes', to_jsonb(pl.sizes), 'city', pl.city, 'condition', pl.condition,
    'category', pl.category, 'era', pl.era, 'pieces', pl.pieces, 'pastUse', pl.past_use, 'sellerKind', pl.seller_kind,
    'shopName', pl.shop_name, 'instagram', pl.instagram, 'facebook', pl.facebook, 'youtube', pl.youtube, 'website', pl.website,
    'seller', pl.poster_name, 'listed', pl.published_at, 'views', coalesce(l.views, 0),
    'status', app.cms_listing_status(pl.review, pl.hidden_at, l.status),
    -- The seller's own listing images, in the order the site shows them. Keys stay server-side: the API turns them into links.
    'pictures', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'key', i.storage_key) ORDER BY i.created_at, i.id)
      FROM library_items i WHERE i.library = 'listing' AND i.listing_id = pl.listing_id AND i.storage_key IS NOT NULL), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- His Save on a listing: the seller's row and its published copy, together, or neither. The same words again change nothing and leave no audit row.
CREATE OR REPLACE FUNCTION app.cms_listing_edit(p_id uuid, p_title text, p_offer text, p_price_minor bigint, p_sale_price_minor bigint,
    p_deposit_minor bigint, p_city text, p_condition text, p_sizes text[], p_description text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_admin uuid := app.require_cms('Commerce');
  pl public_listings; l market_listings;
  v_title text := btrim(coalesce(p_title, ''));
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_sizes text[];
  v_before jsonb; v_seller jsonb; v_after jsonb;
BEGIN
  SELECT * INTO pl FROM public_listings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such listing.' USING ERRCODE = 'P0002'; END IF;
  -- Each value, NULL first: 0178's rules for rent, sale and deposit, and 0109's lengths, in words.
  IF v_title = '' OR length(v_title) > 200 THEN RAISE EXCEPTION 'A listing needs its title, 200 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_offer IS NULL OR p_offer NOT IN ('rent', 'sell', 'both') THEN RAISE EXCEPTION 'A listing is for rent, for sale, or both.' USING ERRCODE = '22023'; END IF;
  IF p_price_minor IS NULL OR p_price_minor < 0 OR p_price_minor > 1000000000000 THEN
    RAISE EXCEPTION 'The price is a number of rupees, 0 or more.' USING ERRCODE = '22023';
  END IF;
  IF p_offer = 'both' AND p_sale_price_minor IS NULL THEN RAISE EXCEPTION 'Add a sale price: a piece to rent and to buy has both.' USING ERRCODE = '22023'; END IF;
  IF p_offer <> 'both' AND p_sale_price_minor IS NOT NULL THEN
    RAISE EXCEPTION 'Only a piece to rent and to buy has a separate sale price.' USING ERRCODE = '22023';
  END IF;
  IF p_sale_price_minor IS NOT NULL AND (p_sale_price_minor < 0 OR p_sale_price_minor > 1000000000000) THEN
    RAISE EXCEPTION 'The sale price is a number of rupees, 0 or more.' USING ERRCODE = '22023';
  END IF;
  IF p_offer = 'sell' AND p_deposit_minor IS NOT NULL THEN
    RAISE EXCEPTION 'A deposit is held on a rental; a piece only for sale has none.' USING ERRCODE = '22023';
  END IF;
  IF p_deposit_minor IS NOT NULL AND (p_deposit_minor < 0 OR p_deposit_minor > 1000000000000) THEN
    RAISE EXCEPTION 'The deposit is a number of rupees, 0 or more.' USING ERRCODE = '22023';
  END IF;
  IF v_city IS NOT NULL AND length(v_city) > 80 THEN RAISE EXCEPTION 'The city is 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_condition IS NOT NULL AND p_condition NOT IN ('like_new', 'good', 'worn_in') THEN
    RAISE EXCEPTION 'The condition is Like new, Good or Worn-in, or not said.' USING ERRCODE = '22023';
  END IF;
  -- Sizes as typed, blanks dropped, in their order.
  SELECT coalesce(array_agg(btrim(x.s) ORDER BY x.n), '{}'::text[]) INTO v_sizes
  FROM unnest(coalesce(p_sizes, '{}'::text[])) WITH ORDINALITY x(s, n) WHERE x.s IS NOT NULL AND btrim(x.s) <> '';
  IF cardinality(v_sizes) > 20 THEN RAISE EXCEPTION 'A listing has 20 sizes at most.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_sizes) s WHERE length(s) > 20) THEN RAISE EXCEPTION 'A size is 20 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_description IS NOT NULL AND length(v_description) > 4000 THEN
    RAISE EXCEPTION 'The description is 4,000 characters at most.' USING ERRCODE = '22023';
  END IF;

  v_before := app.cms_listing_words(pl.title, pl.offer, pl.price_minor, pl.sale_price_minor, pl.deposit_minor, pl.city, pl.condition, pl.sizes, pl.description);
  v_after := app.cms_listing_words(v_title, p_offer, p_price_minor, p_sale_price_minor, p_deposit_minor, v_city, p_condition, v_sizes, v_description);
  SELECT * INTO l FROM market_listings WHERE id = pl.listing_id FOR UPDATE;
  IF FOUND THEN
    v_seller := app.cms_listing_words(l.title, l.offer, l.price_minor, l.sale_price_minor, l.deposit_minor, l.city, l.condition, l.sizes, l.description);
  END IF;
  IF v_after = v_before AND (v_seller IS NULL OR v_seller = v_after) THEN RETURN v_after; END IF;

  -- The seller's own row first: their next publish copies it over the published one, so the change is made here too or it is undone then.
  IF v_seller IS NOT NULL THEN
    UPDATE market_listings SET title = v_title, offer = p_offer, price_minor = p_price_minor, sale_price_minor = p_sale_price_minor,
      deposit_minor = p_deposit_minor, city = v_city, condition = p_condition, sizes = v_sizes, description = v_description, updated_at = now()
    WHERE id = l.id;
  END IF;
  UPDATE public_listings SET title = v_title, offer = p_offer, price_minor = p_price_minor, sale_price_minor = p_sale_price_minor,
    deposit_minor = p_deposit_minor, city = v_city, condition = p_condition, sizes = v_sizes, description = v_description
  WHERE id = p_id;
  -- Before is what buyers read; where the seller's row said something else (an edit they had not published), that is kept too.
  PERFORM app.cms_audit(v_admin, 'listing.edit', 'listing', p_id::text, NULL,
    CASE WHEN v_seller IS NULL OR v_seller = v_before THEN v_before ELSE v_before || jsonb_build_object('sellerRow', v_seller) END,
    v_after || jsonb_build_object('sellerRowChanged', v_seller IS NOT NULL));
  RETURN v_after;
END;
$$;--> statement-breakpoint

-- ── the freelancers ──

CREATE OR REPLACE FUNCTION app.cms_portfolio_words(p_name text, p_role text, p_category text, p_caption text, p_city text, p_years integer,
    p_rate_text text, p_rate_per text, p_available boolean) RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('name', p_name, 'role', p_role, 'category', p_category, 'caption', p_caption, 'city', p_city, 'years', p_years,
    'rateText', p_rate_text, 'ratePer', p_rate_per, 'available', p_available)
$$;--> statement-breakpoint

-- His drawer: a freelancer's profile as the Community card shows it, with the works and rating of what is published.
CREATE OR REPLACE FUNCTION app.cms_portfolio(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE f freelancer_portfolios; pp public_portfolios;
BEGIN
  PERFORM app.require_cms('Users');
  SELECT * INTO f FROM freelancer_portfolios WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such profile.' USING ERRCODE = 'P0002'; END IF;
  -- Its published copy, when there is one (pp stays all NULL when there is not).
  SELECT * INTO pp FROM public_portfolios WHERE portfolio_id = p_id;
  RETURN jsonb_build_object('id', f.id, 'publicId', pp.id,
    'name', f.name, 'role', f.role, 'category', f.category, 'city', f.city, 'caption', f.caption, 'years', f.years,
    'rateText', f.rate_text, 'ratePer', f.rate_per, 'available', f.available, 'instagram', f.instagram, 'tags', to_jsonb(f.tags),
    'isSample', f.is_sample,
    -- As the Community shows them: what was copied when published, or what publishing would copy.
    'emailVerified', CASE WHEN pp.id IS NOT NULL THEN pp.email_verified ELSE coalesce((SELECT u.email_verified_at IS NOT NULL FROM users u WHERE u.id = f.user_id), false) END,
    'contactPhone', CASE WHEN pp.id IS NOT NULL THEN pp.contact_phone WHEN f.show_contact THEN f.phone END,
    'verified', CASE WHEN f.admin_verified_at IS NULL THEN 'Pending' ELSE 'Verified' END,
    'status', CASE WHEN pp.id IS NULL THEN 'Not published' WHEN pp.hidden_at IS NOT NULL THEN 'Hidden' ELSE 'Live' END,
    'rating', (SELECT CASE WHEN count(*) = 0 THEN NULL ELSE jsonb_build_object('average', round(avg(r.stars)::numeric, 1), 'count', count(*)) END
      FROM portfolio_reviews r WHERE r.public_portfolio_id = pp.id),
    -- The works the Community shows (the published ones), or the freelancer's own while nothing is published. Keys become links in the API.
    'works', CASE WHEN pp.id IS NOT NULL THEN
        coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'tag', w.tag, 'key', w.storage_key) ORDER BY w.position, w.id)
          FROM public_portfolio_works w WHERE w.public_portfolio_id = pp.id), '[]'::jsonb)
      ELSE
        coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'tag', w.tag, 'key', o.storage_key) ORDER BY w.position, w.created_at, w.id)
          FROM portfolio_works w JOIN org_files o ON o.id = w.file_id AND o.org_id = w.org_id WHERE w.portfolio_id = f.id), '[]'::jsonb)
      END,
    -- Their five latest applications, found by who applied (never by a name, which this drawer changes).
    'applications', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'gig', x.lead_title, 'org', x.org, 'status', x.status) ORDER BY x.created_at DESC, x.id)
      FROM (SELECT a.id, a.lead_title, a.created_at, coalesce(pl.poster_name, '') AS org,
              CASE a.status WHEN 'new' THEN 'New' WHEN 'shortlisted' THEN 'Shortlisted' WHEN 'hired' THEN 'Hired' ELSE 'Rejected' END AS status
            FROM lead_applications a LEFT JOIN public_leads pl ON pl.id = a.public_lead_id
            WHERE a.applicant_user_id = f.user_id ORDER BY a.created_at DESC, a.id LIMIT 5) x), '[]'::jsonb),
    'joined', f.created_at);
END;
$$;--> statement-breakpoint

-- His Save on a profile: the freelancer's row and, when published, its copy, together or neither. The same words again leave no audit row.
CREATE OR REPLACE FUNCTION app.cms_portfolio_edit(p_id uuid, p_name text, p_role text, p_category text, p_caption text, p_city text,
    p_years integer, p_rate_text text, p_rate_per text, p_available boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_admin uuid := app.require_cms('Users');
  f freelancer_portfolios; pp public_portfolios;
  v_name text := btrim(coalesce(p_name, ''));
  v_role text := btrim(coalesce(p_role, ''));
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
  v_rate_text text := nullif(btrim(coalesce(p_rate_text, '')), '');
  v_rate_per text := nullif(btrim(coalesce(p_rate_per, '')), '');
  v_before jsonb; v_copy jsonb; v_after jsonb;
BEGIN
  SELECT * INTO f FROM freelancer_portfolios WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such profile.' USING ERRCODE = 'P0002'; END IF;
  -- Each value, NULL first: 0143's lengths and ranges, in words.
  IF v_name = '' OR length(v_name) > 120 THEN RAISE EXCEPTION 'A profile needs a name, 120 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_role = '' OR length(v_role) > 80 THEN RAISE EXCEPTION 'Say what they do, for example Costume Illustrator, in 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_category IS NULL OR p_category NOT IN ('illustration', 'tailoring', 'embroidery', 'textile', 'styling', 'accessories') THEN
    RAISE EXCEPTION 'Pick one of the six crafts.' USING ERRCODE = '22023';
  END IF;
  IF v_caption IS NOT NULL AND length(v_caption) > 160 THEN RAISE EXCEPTION 'The caption is 160 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_city IS NOT NULL AND length(v_city) > 80 THEN RAISE EXCEPTION 'The city is 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_years IS NOT NULL AND (p_years < 0 OR p_years > 70) THEN
    RAISE EXCEPTION 'Years of experience is a whole number from 0 to 70.' USING ERRCODE = '22023';
  END IF;
  IF v_rate_text IS NOT NULL AND length(v_rate_text) > 40 THEN RAISE EXCEPTION 'The rate is 40 characters at most.' USING ERRCODE = '22023'; END IF;
  IF v_rate_per IS NOT NULL AND length(v_rate_per) > 40 THEN RAISE EXCEPTION 'What the rate is per is 40 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_available IS NULL THEN RAISE EXCEPTION 'Say whether they are available now.' USING ERRCODE = '22023'; END IF;

  v_before := app.cms_portfolio_words(f.name, f.role, f.category, f.caption, f.city, f.years, f.rate_text, f.rate_per, f.available);
  v_after := app.cms_portfolio_words(v_name, v_role, p_category, v_caption, v_city, p_years, v_rate_text, v_rate_per, p_available);
  SELECT * INTO pp FROM public_portfolios WHERE portfolio_id = p_id FOR UPDATE;
  IF FOUND THEN
    v_copy := app.cms_portfolio_words(pp.name, pp.role, pp.category, pp.caption, pp.city, pp.years, pp.rate_text, pp.rate_per, pp.available);
  END IF;
  IF v_after = v_before AND (v_copy IS NULL OR v_copy = v_after) THEN RETURN v_after; END IF;

  -- The freelancer's own row: their next publish copies it over the published one, so the change is made here too or it is undone then.
  UPDATE freelancer_portfolios SET name = v_name, role = v_role, category = p_category, caption = v_caption, city = v_city, years = p_years,
    rate_text = v_rate_text, rate_per = v_rate_per, available = p_available, updated_by = v_admin, updated_at = now()
  WHERE id = p_id;
  IF v_copy IS NOT NULL THEN
    UPDATE public_portfolios SET name = v_name, role = v_role, category = p_category, caption = v_caption, city = v_city, years = p_years,
      rate_text = v_rate_text, rate_per = v_rate_per, available = p_available, updated_at = now()
    WHERE id = pp.id;
  END IF;
  PERFORM app.cms_audit(v_admin, 'portfolio.edit', 'portfolio', p_id::text, NULL,
    CASE WHEN v_copy IS NULL OR v_copy = v_before THEN v_before ELSE v_before || jsonb_build_object('published', v_copy) END,
    v_after || jsonb_build_object('publishedChanged', v_copy IS NOT NULL));
  RETURN v_after;
END;
$$;--> statement-breakpoint

-- ── grants ──
-- The two shapes are read only inside the functions above, which run as their owner.
REVOKE ALL ON FUNCTION app.cms_listing_words(text, text, bigint, bigint, bigint, text, text, text[], text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_portfolio_words(text, text, text, text, text, integer, text, text, boolean) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_listing(uuid)', 'app.cms_listing_edit(uuid, text, text, bigint, bigint, bigint, text, text, text[], text)',
    'app.cms_portfolio(uuid)', 'app.cms_portfolio_edit(uuid, text, text, text, text, text, integer, text, text, boolean)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
