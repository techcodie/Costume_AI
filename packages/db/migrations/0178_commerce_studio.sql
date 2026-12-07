-- ════════════════════════════════════════════════════════════════════════════
-- 0178 · SIR'S 7 DECEMBER STUDIO, COMMERCE (docs/studio-7dec.md): his
-- Marketplace, Shop, My Library, Plan a collection and Pinterest mood board,
-- on real rows.
--
--   1. A LISTING SAYS WHAT HIS "LIST AN ITEM" ASKS. Rent out, sell, or both
--      (both: the price is the day rate and `sale_price_minor` the price to
--      buy); a refundable deposit for anything rented; condition, era, pieces
--      in the set, past use; who is listing (production house, rental house,
--      private seller), the shop's name and its Instagram, Facebook, YouTube
--      and website. His eight categories join the six. The published copy
--      carries the same words, copied by app.publish_listing.
--   2. BOOKINGS (`listing_bookings`). A rental request names its days; the
--      money is worked out HERE, from the listing's stored day rate and
--      deposit and the rule `app.market_rental_rules()` (his minimum of two
--      days and his 6% damage cover, stated once). Booked dates are the
--      accepted bookings; a request or an acceptance that overlaps one is
--      refused, the listing's row locked while it is decided. No payment is
--      taken: there is no gateway (docs/cms.md question 1).
--   3. AN ENQUIRY MAY BE A MESSAGE OR AN OFFER, as his listing page asks.
--   4. THE SHOP'S TWO WAYS TO BUY: a brand sells from its own storefront or on
--      Instagram (`cms_brands.channel`, with its handle).
--   5. MY LIBRARY'S SAVED ITEMS (`library_saves`): a product, a listing or a
--      look kept in a folder the studio names.
--   6. A SAVED COLLECTION (`collection_plan_versions`): a named copy of a
--      production's looks as they were.
--   7. A PIN'S REMARK AND ITS PLACE IN THE PLAN (reference_board_items).
--
-- Every CHECK decides its NULL first.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. what a listing says ──
ALTER TABLE "market_listings" DROP CONSTRAINT "market_listings_offer_valid";--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_offer_valid" CHECK ("offer" IN ('rent', 'sell', 'both'));--> statement-breakpoint
ALTER TABLE "public_listings" DROP CONSTRAINT "public_listings_offer_valid";--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_offer_valid" CHECK ("offer" IN ('rent', 'sell', 'both'));--> statement-breakpoint
-- His eight categories (Period & historical is `period`, Contemporary is `modern`, Bridal & wedding is `bridal`), beside the six.
ALTER TABLE "market_listings" DROP CONSTRAINT "market_listings_category_valid";--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_category_valid" CHECK ("category" IN (
  'period', 'modern', 'bridal', 'heritage', 'embroidered', 'other', 'royal', 'folk', 'fantasy', 'uniforms', 'props'));--> statement-breakpoint

ALTER TABLE "market_listings" ADD COLUMN "sale_price_minor" bigint;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "deposit_minor" bigint;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "condition" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "era" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "pieces" integer;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "past_use" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "seller_kind" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "shop_name" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "instagram" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "facebook" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "youtube" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "website" text;--> statement-breakpoint
-- Both: the price is the day rate and this is the price to buy. Rent or sell alone: one price, and this is empty.
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_sale_price_valid" CHECK (
  ("offer" = 'both' AND "sale_price_minor" IS NOT NULL AND "sale_price_minor" >= 0 AND "sale_price_minor" <= 1000000000000)
  OR ("offer" <> 'both' AND "sale_price_minor" IS NULL));--> statement-breakpoint
-- A deposit is held on a rental: a piece only for sale has none. Not said is NULL (listings made before this have none).
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_deposit_valid" CHECK (
  "deposit_minor" IS NULL OR ("offer" <> 'sell' AND "deposit_minor" >= 0 AND "deposit_minor" <= 1000000000000));--> statement-breakpoint
-- His three: Like new, Good, Worn-in.
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_condition_valid" CHECK ("condition" IS NULL OR "condition" IN ('like_new', 'good', 'worn_in'));--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_words_usable" CHECK (
  ("era" IS NULL OR (btrim("era") <> '' AND length("era") <= 80))
  AND ("past_use" IS NULL OR (btrim("past_use") <> '' AND length("past_use") <= 200))
  AND ("shop_name" IS NULL OR (btrim("shop_name") <> '' AND length("shop_name") <= 120)));--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_pieces_valid" CHECK ("pieces" IS NULL OR ("pieces" >= 1 AND "pieces" <= 500));--> statement-breakpoint
-- His "You are listing as": Production house, Rental house, Private seller.
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_seller_kind_valid" CHECK (
  "seller_kind" IS NULL OR "seller_kind" IN ('production_house', 'rental_house', 'private_seller'));--> statement-breakpoint
-- An Instagram handle without its @, as Instagram allows them.
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_instagram_shape" CHECK ("instagram" IS NULL OR "instagram" ~ '^[A-Za-z0-9._]{1,30}$');--> statement-breakpoint
-- A Facebook page, a YouTube channel and a website: one word each, no spaces, 200 characters at most.
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_links_usable" CHECK (
  ("facebook" IS NULL OR "facebook" ~ '^[^[:space:]]{3,200}$')
  AND ("youtube" IS NULL OR "youtube" ~ '^[^[:space:]]{3,200}$')
  AND ("website" IS NULL OR "website" ~ '^[^[:space:]]{3,200}$'));--> statement-breakpoint

-- The published copy carries the same words. Written only by app.publish_listing, from a row the checks above held.
ALTER TABLE "public_listings" ADD COLUMN "sale_price_minor" bigint;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "deposit_minor" bigint;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "condition" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "era" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "pieces" integer;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "past_use" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "seller_kind" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "shop_name" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "instagram" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "facebook" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "youtube" text;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "website" text;--> statement-breakpoint

-- 0168's publish, now copying what 0178 added.
CREATE OR REPLACE FUNCTION app.publish_listing(p_listing uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l market_listings; v_id uuid; v_review text := CASE WHEN app.market_review_on() THEN 'pending' ELSE 'approved' END;
BEGIN
  SELECT * INTO l FROM market_listings WHERE id = p_listing AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  IF l.status <> 'listed' THEN RAISE EXCEPTION 'List it first: only a listed piece is published.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public_listings (listing_id, poster_org_id, poster_name, title, description, maker, material, price_minor, currency, sizes, category, badge,
    offer, city, review, sale_price_minor, deposit_minor, condition, era, pieces, past_use, seller_kind, shop_name, instagram, facebook, youtube, website)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.description, l.maker, l.material, l.price_minor, l.currency, l.sizes, l.category, l.badge,
    l.offer, l.city, v_review, l.sale_price_minor, l.deposit_minor, l.condition, l.era, l.pieces, l.past_use, l.seller_kind, l.shop_name,
    l.instagram, l.facebook, l.youtube, l.website)
  ON CONFLICT (listing_id) DO UPDATE SET title = excluded.title, description = excluded.description, maker = excluded.maker,
    material = excluded.material, price_minor = excluded.price_minor, currency = excluded.currency, sizes = excluded.sizes,
    category = excluded.category, badge = excluded.badge, poster_name = excluded.poster_name, offer = excluded.offer, city = excluded.city,
    sale_price_minor = excluded.sale_price_minor, deposit_minor = excluded.deposit_minor, condition = excluded.condition, era = excluded.era,
    pieces = excluded.pieces, past_use = excluded.past_use, seller_kind = excluded.seller_kind, shop_name = excluded.shop_name,
    instagram = excluded.instagram, facebook = excluded.facebook, youtube = excluded.youtube, website = excluded.website,
    review = CASE WHEN excluded.review = 'pending' THEN 'pending' ELSE public_listings.review END,
    reviewed_at = CASE WHEN excluded.review = 'pending' THEN NULL ELSE public_listings.reviewed_at END,
    reviewed_by = CASE WHEN excluded.review = 'pending' THEN NULL ELSE public_listings.reviewed_by END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- A published listing's pictures, for the studios that read it: the original's listing images, never a key a caller names.
CREATE OR REPLACE FUNCTION app.public_listing_images(p_ids uuid[]) RETURNS TABLE (public_id uuid, image_id uuid, title text, storage_key text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT pl.id, i.id, i.title, i.storage_key
  FROM public_listings pl JOIN library_items i ON i.listing_id = pl.listing_id AND i.library = 'listing'
  WHERE pl.id = ANY (p_ids) AND pl.hidden_at IS NULL AND pl.review = 'approved' AND app.current_org() IS NOT NULL AND i.storage_key IS NOT NULL
  ORDER BY pl.id, i.created_at, i.id
$$;--> statement-breakpoint

-- His Market page in the CMS: "Both" is priced by the day too.
CREATE OR REPLACE FUNCTION app.cms_market() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object('review', app.market_review_on(),
    'listings', coalesce((SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'ref', app.cms_ref('MK', pl.id), 'item', pl.title, 'seller', pl.poster_name,
        'type', initcap(pl.offer), 'priceMinor', pl.price_minor, 'currency', pl.currency, 'unit', CASE WHEN pl.offer IN ('rent', 'both') THEN '/ day' ELSE '' END,
        'city', coalesce(pl.city, ''), 'views', coalesce(l.views, 0),
        'reports', (SELECT count(*) FROM moderation_reports r WHERE r.target_kind = 'listing' AND r.target_id = pl.id AND r.status = 'open'),
        'listed', pl.published_at, 'status', app.cms_listing_status(pl.review, pl.hidden_at, l.status)) ORDER BY pl.published_at DESC, pl.id)
      FROM public_listings pl LEFT JOIN market_listings l ON l.id = pl.listing_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_queue_listings() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'ref', app.cms_ref('MK', pl.id), 'item', pl.title, 'type', initcap(pl.offer),
      'seller', pl.poster_name, 'priceMinor', pl.price_minor, 'currency', pl.currency, 'unit', CASE WHEN pl.offer IN ('rent', 'both') THEN '/ day' ELSE '' END,
      'city', coalesce(pl.city, ''), 'listed', pl.published_at) ORDER BY pl.published_at, pl.id)
    FROM public_listings pl WHERE pl.review = 'pending' AND pl.hidden_at IS NULL), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── 2. bookings ──
-- His rental terms, stated once. The API reads them from here and the page prints what the API says.
CREATE OR REPLACE FUNCTION app.market_rental_rules() RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('minDays', 2, 'coverPercent', 6, 'lateDayRateTimes', 1.5, 'freeCancelHours', 48, 'maxDays', 365)
$$;--> statement-breakpoint

CREATE TABLE "listing_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 1001),
	"listing_id" uuid NOT NULL,
	"poster_org_id" uuid NOT NULL,
	"booker_org_id" uuid NOT NULL,
	"booker_user_id" uuid NOT NULL,
	"listing_title" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"days" integer NOT NULL,
	"day_rate_minor" bigint NOT NULL,
	"deposit_minor" bigint NOT NULL,
	"cover" boolean DEFAULT false NOT NULL,
	"cover_minor" bigint DEFAULT 0 NOT NULL,
	"fee_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"message" text,
	"status" text DEFAULT 'requested' NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- The days counted are the days named, both ends included.
	CONSTRAINT "listing_bookings_days_match" CHECK ("ends_on" >= "starts_on" AND "days" = ("ends_on" - "starts_on") + 1),
	-- The fee is the days at the day rate; the cover is nothing unless taken; what is paid adds up.
	CONSTRAINT "listing_bookings_money_adds_up" CHECK (
	  "day_rate_minor" >= 0 AND "deposit_minor" >= 0 AND "fee_minor" = "days" * "day_rate_minor"
	  AND "cover_minor" >= 0 AND ("cover" OR "cover_minor" = 0)
	  AND "total_minor" = "fee_minor" + "cover_minor" + "deposit_minor"),
	CONSTRAINT "listing_bookings_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "listing_bookings_title_usable" CHECK (btrim("listing_title") <> '' AND length("listing_title") <= 200),
	CONSTRAINT "listing_bookings_message_usable" CHECK ("message" IS NULL OR (btrim("message") <> '' AND length("message") <= 2000)),
	CONSTRAINT "listing_bookings_status_valid" CHECK ("status" IN ('requested', 'accepted', 'declined', 'cancelled')),
	-- A request is undecided; anything else was decided at a time.
	CONSTRAINT "listing_bookings_decided_whole" CHECK (("decided_at" IS NULL) = ("status" = 'requested'))
);--> statement-breakpoint
ALTER TABLE "listing_bookings" ADD CONSTRAINT "listing_bookings_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_bookings" ADD CONSTRAINT "listing_bookings_poster_org_id_fk" FOREIGN KEY ("poster_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_bookings" ADD CONSTRAINT "listing_bookings_booker_org_id_fk" FOREIGN KEY ("booker_org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_bookings" ADD CONSTRAINT "listing_bookings_booker_user_id_fk" FOREIGN KEY ("booker_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "listing_bookings" ADD CONSTRAINT "listing_bookings_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "listing_bookings_listing_idx" ON "listing_bookings" ("listing_id", "status", "starts_on");--> statement-breakpoint
CREATE INDEX "listing_bookings_booker_idx" ON "listing_bookings" ("booker_org_id", "created_at");--> statement-breakpoint
ALTER TABLE "listing_bookings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "listing_bookings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Either party reads it; only the functions below write it.
CREATE POLICY "listing_bookings_either_party" ON "listing_bookings" FOR SELECT
  USING (poster_org_id = app.current_org() OR booker_org_id = app.current_org());--> statement-breakpoint

-- Whether the caller may see a listing on the marketplace: their own studio's listed piece, or another studio's approved copy.
CREATE OR REPLACE FUNCTION app.market_listing_open(p_listing uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM market_listings l WHERE l.id = p_listing AND l.org_id = app.current_org())
      OR EXISTS (SELECT 1 FROM public_listings pl WHERE pl.listing_id = p_listing AND pl.hidden_at IS NULL AND pl.review = 'approved')
$$;--> statement-breakpoint

-- The booked dates of a listing the caller can see: accepted bookings only, and nothing about who booked them.
CREATE OR REPLACE FUNCTION app.market_booked(p_listing uuid) RETURNS TABLE (starts_on date, ends_on date)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT app.market_listing_open(p_listing) THEN RETURN; END IF;
  RETURN QUERY SELECT b.starts_on, b.ends_on FROM listing_bookings b
    WHERE b.listing_id = p_listing AND b.status = 'accepted' AND b.ends_on >= app.cms_today()
    ORDER BY b.starts_on, b.ends_on;
END;
$$;--> statement-breakpoint

-- A rental request. Its money comes from the listing's own day rate and deposit and the rules above; nothing the caller sends is a price.
CREATE OR REPLACE FUNCTION app.market_request_booking(p_listing uuid, p_starts date, p_ends date, p_cover boolean, p_message text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  l market_listings; v_rules jsonb := app.market_rental_rules(); v_days integer; v_fee bigint; v_cover bigint; v_id uuid;
  v_poster uuid;
BEGIN
  IF p_listing IS NULL OR NOT app.market_listing_open(p_listing) THEN
    RAISE EXCEPTION 'That listing is not on the marketplace.' USING ERRCODE = 'P0002';
  END IF;
  -- Locked: two requests for one listing are decided one after the other, so neither misses the other's dates.
  SELECT * INTO l FROM market_listings WHERE id = p_listing FOR UPDATE;
  v_poster := l.org_id;
  IF l.status <> 'listed' THEN RAISE EXCEPTION 'This piece is not listed just now.' USING ERRCODE = '22023'; END IF;
  IF l.offer = 'sell' THEN RAISE EXCEPTION 'This piece is for sale, not for rent.' USING ERRCODE = '22023'; END IF;
  IF l.created_by = app.actor() THEN RAISE EXCEPTION 'This is your own listing.' USING ERRCODE = '22023'; END IF;
  IF l.deposit_minor IS NULL THEN
    RAISE EXCEPTION 'The owner has not set a refundable deposit yet, so it cannot be booked.' USING ERRCODE = '22023';
  END IF;
  IF p_starts IS NULL OR p_ends IS NULL THEN RAISE EXCEPTION 'Pick your start and end dates.' USING ERRCODE = '22023'; END IF;
  IF p_ends < p_starts THEN RAISE EXCEPTION 'The end date is before the start date.' USING ERRCODE = '22023'; END IF;
  IF p_starts < app.cms_today() THEN RAISE EXCEPTION 'Pick dates from today on.' USING ERRCODE = '22023'; END IF;
  v_days := (p_ends - p_starts) + 1;
  IF v_days < (v_rules ->> 'minDays')::integer THEN
    RAISE EXCEPTION 'Minimum rental is % days.', v_rules ->> 'minDays' USING ERRCODE = '22023';
  END IF;
  IF v_days > (v_rules ->> 'maxDays')::integer THEN
    RAISE EXCEPTION 'Book at most % days at a time.', v_rules ->> 'maxDays' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM listing_bookings b WHERE b.listing_id = l.id AND b.status = 'accepted'
      AND b.starts_on <= p_ends AND b.ends_on >= p_starts) THEN
    RAISE EXCEPTION 'Those dates are already booked.' USING ERRCODE = '23P01';
  END IF;
  IF EXISTS (SELECT 1 FROM listing_bookings b WHERE b.listing_id = l.id AND b.status = 'requested' AND b.booker_user_id = app.actor()
      AND b.starts_on <= p_ends AND b.ends_on >= p_starts) THEN
    RAISE EXCEPTION 'You have already asked for some of those dates.' USING ERRCODE = '23P01';
  END IF;
  IF p_message IS NOT NULL AND (btrim(p_message) = '' OR length(p_message) > 2000) THEN
    RAISE EXCEPTION 'A message is 2,000 characters at most.' USING ERRCODE = '22023';
  END IF;
  v_fee := v_days * l.price_minor;
  v_cover := CASE WHEN coalesce(p_cover, false) THEN round(v_fee * (v_rules ->> 'coverPercent')::numeric / 100)::bigint ELSE 0 END;
  INSERT INTO listing_bookings (listing_id, poster_org_id, booker_org_id, booker_user_id, listing_title, starts_on, ends_on, days,
    day_rate_minor, deposit_minor, cover, cover_minor, fee_minor, total_minor, currency, message)
  VALUES (l.id, v_poster, app.current_org(), app.actor(), l.title, p_starts, p_ends, v_days,
    l.price_minor, l.deposit_minor, coalesce(p_cover, false), v_cover, v_fee, v_fee + v_cover + l.deposit_minor, l.currency, nullif(btrim(p_message), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- The listing's seller accepts or declines a request. Accepting dates somebody else's accepted booking holds is refused.
CREATE OR REPLACE FUNCTION app.market_decide_booking(p_booking uuid, p_accept boolean) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE b listing_bookings; l market_listings;
BEGIN
  SELECT * INTO b FROM listing_bookings WHERE id = p_booking;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such booking.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO l FROM market_listings WHERE id = b.listing_id FOR UPDATE;
  IF l.org_id <> app.current_org() OR l.created_by <> app.actor() THEN
    RAISE EXCEPTION 'Only the listing''s seller answers its bookings.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO b FROM listing_bookings WHERE id = p_booking FOR UPDATE;
  IF b.status <> 'requested' THEN RAISE EXCEPTION 'This booking was already answered.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_accept, false) AND EXISTS (SELECT 1 FROM listing_bookings o WHERE o.listing_id = b.listing_id AND o.status = 'accepted'
      AND o.id <> b.id AND o.starts_on <= b.ends_on AND o.ends_on >= b.starts_on) THEN
    RAISE EXCEPTION 'Those dates are already booked.' USING ERRCODE = '23P01';
  END IF;
  UPDATE listing_bookings SET status = CASE WHEN coalesce(p_accept, false) THEN 'accepted' ELSE 'declined' END,
    decided_at = now(), decided_by = app.actor() WHERE id = b.id;
  RETURN CASE WHEN coalesce(p_accept, false) THEN 'accepted' ELSE 'declined' END;
END;
$$;--> statement-breakpoint

-- The person who asked withdraws. An accepted booking is withdrawn freely only up to his cancellation window before it starts.
CREATE OR REPLACE FUNCTION app.market_cancel_booking(p_booking uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE b listing_bookings; v_hours integer := (app.market_rental_rules() ->> 'freeCancelHours')::integer;
BEGIN
  SELECT * INTO b FROM listing_bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND OR b.booker_user_id <> app.actor() OR b.booker_org_id <> app.current_org() THEN
    RAISE EXCEPTION 'There is no such booking of yours.' USING ERRCODE = 'P0002';
  END IF;
  IF b.status NOT IN ('requested', 'accepted') THEN RAISE EXCEPTION 'This booking is already closed.' USING ERRCODE = '22023'; END IF;
  IF b.status = 'accepted' AND (b.starts_on::timestamp AT TIME ZONE 'Asia/Kolkata') - now() < make_interval(hours => v_hours) THEN
    RAISE EXCEPTION 'Free cancellation ends % hours before the start date. Message the owner to cancel.', v_hours USING ERRCODE = '22023';
  END IF;
  UPDATE listing_bookings SET status = 'cancelled', decided_at = now(), decided_by = app.actor() WHERE id = b.id;
  RETURN 'cancelled';
END;
$$;--> statement-breakpoint

-- ── 3. an enquiry may be a message or an offer ──
ALTER TABLE "market_enquiries" DROP CONSTRAINT "market_enquiries_kind_valid";--> statement-breakpoint
ALTER TABLE "market_enquiries" ADD CONSTRAINT "market_enquiries_kind_valid" CHECK ("kind" IN ('buy', 'custom', 'message', 'offer'));--> statement-breakpoint
ALTER TABLE "listing_enquiries" DROP CONSTRAINT "listing_enquiries_kind_valid";--> statement-breakpoint
ALTER TABLE "listing_enquiries" ADD CONSTRAINT "listing_enquiries_kind_valid" CHECK ("kind" IN ('buy', 'custom', 'message', 'offer'));--> statement-breakpoint

-- ── 4. the shop: a brand's own storefront, or Instagram ──
-- Every brand in the table today was added as a Brand by the CMS, so `brand` is what each already is.
ALTER TABLE "cms_brands" ADD COLUMN "channel" text DEFAULT 'brand' NOT NULL;--> statement-breakpoint
ALTER TABLE "cms_brands" ADD COLUMN "instagram" text;--> statement-breakpoint
ALTER TABLE "cms_brands" ADD CONSTRAINT "cms_brands_channel_valid" CHECK ("channel" IN ('brand', 'instagram'));--> statement-breakpoint
ALTER TABLE "cms_brands" ADD CONSTRAINT "cms_brands_instagram_shape" CHECK ("instagram" IS NULL OR "instagram" ~ '^[A-Za-z0-9._]{1,30}$');--> statement-breakpoint
-- An Instagram seller is reached on Instagram: it has its handle.
ALTER TABLE "cms_brands" ADD CONSTRAINT "cms_brands_instagram_seller_handle" CHECK ("channel" <> 'instagram' OR "instagram" IS NOT NULL);--> statement-breakpoint

-- The admin says how a brand sells (sir's Shop menu: Instagram sellers, Brands). Audited like every CMS write.
CREATE OR REPLACE FUNCTION app.cms_brand_channel(p_id uuid, p_channel text, p_instagram text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_before jsonb; v_handle text := nullif(ltrim(btrim(coalesce(p_instagram, '')), '@'), '');
BEGIN
  SELECT jsonb_build_object('channel', channel, 'instagram', instagram) INTO v_before FROM cms_brands WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such brand.' USING ERRCODE = 'P0002'; END IF;
  IF p_channel IS NULL OR p_channel NOT IN ('brand', 'instagram') THEN
    RAISE EXCEPTION 'A brand sells from its own storefront (brand) or on Instagram (instagram).' USING ERRCODE = '22023';
  END IF;
  IF v_handle IS NOT NULL AND v_handle !~ '^[A-Za-z0-9._]{1,30}$' THEN
    RAISE EXCEPTION 'An Instagram handle is letters, numbers, dots and underscores, 30 at most.' USING ERRCODE = '22023';
  END IF;
  IF p_channel = 'instagram' AND v_handle IS NULL THEN
    RAISE EXCEPTION 'An Instagram seller needs its Instagram handle.' USING ERRCODE = '22023';
  END IF;
  UPDATE cms_brands SET channel = p_channel, instagram = v_handle, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'brand.channel', 'brand', p_id::text, NULL, v_before, jsonb_build_object('channel', p_channel, 'instagram', v_handle));
  RETURN jsonb_build_object('channel', p_channel, 'instagram', v_handle);
END;
$$;--> statement-breakpoint

-- What the site's Shop sells, with how each maker sells: the live products of verified brands, and those brands.
CREATE OR REPLACE FUNCTION app.shop_storefront() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brandId', b.id, 'brand', b.name,
        'brandType', app.cms_brand_kind_name(b.kind), 'channel', b.channel, 'instagram', b.instagram, 'city', b.city, 'cat', p.category,
        'madeToMeasure', p.fulfilment = 'made_to_measure', 'made', app.cms_fulfilment_name(p.fulfilment),
        'priceMinor', p.price_minor, 'stock', p.stock, 'description', p.description, 'createdAt', p.created_at) ORDER BY p.created_at DESC, p.id)
      FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id
      WHERE p.status = 'live' AND b.status = 'verified'), '[]'::jsonb),
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'type', app.cms_brand_kind_name(b.kind), 'channel', b.channel,
        'instagram', b.instagram, 'city', b.city,
        'products', (SELECT count(*) FROM cms_shop_products p WHERE p.brand_id = b.id AND p.status = 'live')) ORDER BY b.name, b.id)
      FROM cms_brands b WHERE b.status = 'verified'), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── 5. My Library: what the studio keeps, in folders it names ──
CREATE TABLE "library_saves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	-- Which of his My Library folders it is kept in: Saved products, Movie collection planner, Mood boards.
	"area" text NOT NULL,
	-- The folder inside it, as the studio named it ("Wishlist", "Fabric ideas").
	"folder" text NOT NULL,
	"kind" text NOT NULL,
	"ref_id" uuid NOT NULL,
	-- What it was called when it was saved, so a piece taken down still says what it was.
	"title" text NOT NULL,
	"subtitle" text,
	"price_minor" bigint,
	"saved_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_saves_area_valid" CHECK ("area" IN ('products', 'plan', 'mood')),
	CONSTRAINT "library_saves_kind_valid" CHECK ("kind" IN ('listing', 'public_listing', 'shop_product', 'collection_look', 'collection_version', 'board')),
	CONSTRAINT "library_saves_folder_usable" CHECK (btrim("folder") <> '' AND length("folder") <= 40),
	CONSTRAINT "library_saves_text_usable" CHECK (btrim("title") <> '' AND length("title") <= 200
	  AND ("subtitle" IS NULL OR (btrim("subtitle") <> '' AND length("subtitle") <= 200))),
	CONSTRAINT "library_saves_price_valid" CHECK ("price_minor" IS NULL OR ("price_minor" >= 0 AND "price_minor" <= 1000000000000))
);--> statement-breakpoint
ALTER TABLE "library_saves" ADD CONSTRAINT "library_saves_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_saves" ADD CONSTRAINT "library_saves_saved_by_fk" FOREIGN KEY ("saved_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- One save of a thing per studio: saving it again moves it to the folder chosen.
CREATE UNIQUE INDEX "library_saves_once" ON "library_saves" ("org_id", "kind", "ref_id");--> statement-breakpoint
CREATE INDEX "library_saves_area_idx" ON "library_saves" ("org_id", "area", "created_at");--> statement-breakpoint
ALTER TABLE "library_saves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "library_saves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "library_saves_org_isolation" ON "library_saves" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── 6. a saved collection ──
CREATE TABLE "collection_plan_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"budget_minor" bigint,
	-- The looks as they were: [{character, scene, description, garments, costMinor, status}].
	"looks" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "collection_plan_versions_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "collection_plan_versions_budget_valid" CHECK ("budget_minor" IS NULL OR ("budget_minor" >= 0 AND "budget_minor" <= 1000000000000000)),
	-- A list of at most 500 looks. CASE keeps a non-array from reaching jsonb_array_length, and jsonb_typeof of a NOT NULL value is never NULL.
	CONSTRAINT "collection_plan_versions_looks_list" CHECK (
	  CASE WHEN jsonb_typeof("looks") = 'array' THEN jsonb_array_length("looks") BETWEEN 1 AND 500 ELSE false END)
);--> statement-breakpoint
ALTER TABLE "collection_plan_versions" ADD CONSTRAINT "collection_plan_versions_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_plan_versions" ADD CONSTRAINT "collection_plan_versions_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "collection_plan_versions" ADD CONSTRAINT "collection_plan_versions_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id");--> statement-breakpoint
CREATE INDEX "collection_plan_versions_project_idx" ON "collection_plan_versions" ("project_id", "created_at");--> statement-breakpoint
ALTER TABLE "collection_plan_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "collection_plan_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "collection_plan_versions_org_isolation" ON "collection_plan_versions" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "collection_plan_versions_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "collection_plan_versions"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- ── 7. a pin's remark, and its place in the plan ──
ALTER TABLE "reference_board_items" ADD COLUMN "remark" text;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD COLUMN "plan_slot" smallint;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_remark_usable" CHECK ("remark" IS NULL OR (btrim("remark") <> '' AND length("remark") <= 1000));--> statement-breakpoint
-- His plan holds four pictures from a board.
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_plan_slot_valid" CHECK ("plan_slot" IS NULL OR ("plan_slot" >= 1 AND "plan_slot" <= 4));--> statement-breakpoint
CREATE UNIQUE INDEX "reference_board_items_plan_slot_once" ON "reference_board_items" ("board_id", "plan_slot") WHERE "plan_slot" IS NOT NULL;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.market_listing_open(uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.publish_listing(uuid)', 'app.public_listing_images(uuid[])', 'app.cms_market()', 'app.cms_queue_listings()',
    'app.market_rental_rules()', 'app.market_booked(uuid)', 'app.market_request_booking(uuid, date, date, boolean, text)',
    'app.market_decide_booking(uuid, boolean)', 'app.market_cancel_booking(uuid)',
    'app.cms_brand_channel(uuid, text, text)', 'app.shop_storefront()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
