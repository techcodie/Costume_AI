-- ════════════════════════════════════════════════════════════════════════════
-- 0168 · SIR'S CMS, COMMERCE AND GROWTH (design/uploads/costume-cms-7dec.html;
-- docs/cms.md): his Shop, Marketplace, Orders and payments, Leads, Consult us
-- requests and Proposals, and what users see of them on the site.
--
--   1. THE PLATFORM SHOP. Brands and budding designers (`cms_brands`) and
--      their products (`cms_shop_products`), his fields and his words. A
--      product reaches the site's Shop when it is Live AND its brand is
--      Verified. Nothing here has a rating: there are no product reviews in
--      the product, and a rating column would print one.
--   2. ORDERS (`cms_orders`). Placed on the site from a Live product; his
--      sources, his four payment modes, his six statuses, a time for each
--      step. No payment gateway takes money for an order (Razorpay is for
--      subscriptions only), so the site takes Cash on delivery and refuses
--      the other three with that sentence. STOCK AND SOLD move when an order
--      is first marked Paid, or Shipped (cash on delivery ships before it is
--      paid) — never at placement, so an order nobody pays never empties a
--      shelf — and move back when a counted order is refunded.
--   3. LEADS (`cms_leads`): the company's sales pipeline in his six stages.
--      Rows are made by the events themselves (triggers): a Consult us
--      request, a call booking that is not a support call, and a shop order.
--      A posted gig (the Freelance board) is NOT a lead: it is a house hiring
--      a freelancer through the board, a sale the company is not party to.
--   4. THE MARKETPLACE. A listing says Rent or Sell and its city, and counts
--      its views. A published listing waits for review when the platform
--      setting `market.reviewListings` is on — OFF by default, so nothing
--      changes until an admin turns it on — and a listing waiting, or
--      rejected, is not public.
--   5. CONSULT US. His statuses (New, In review, Quoted, Scheduled, Done,
--      Closed) are added to what a request may be; the four older ones stay
--      valid, so the console's route and the person's page keep working. A
--      call booking gets the same statuses. Each says how the person wants
--      updates (his "Updates via").
--   6. PROPOSALS: `viewed_at`, the first time the house opened the
--      production in its portal while the proposal was waiting for it.
--   7. His pages' functions, the sidebar's counts, the top bar's search.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. the platform shop ──
CREATE TABLE "cms_brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 1001),
	"name" text NOT NULL,
	"city" text,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_brands_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "cms_brands_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80)),
	-- His three: Brand, Budding designer, Made-to-measure maker.
	CONSTRAINT "cms_brands_kind_valid" CHECK ("kind" IN ('brand', 'budding_designer', 'made_to_measure')),
	CONSTRAINT "cms_brands_status_valid" CHECK ("status" IN ('verified', 'pending', 'suspended'))
);--> statement-breakpoint
ALTER TABLE "cms_brands" ADD CONSTRAINT "cms_brands_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_brands_name_once" ON "cms_brands" (lower(btrim("name")));--> statement-breakpoint
ALTER TABLE "cms_brands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_brands" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a kind is one of three words, never an organisation's id.
CREATE POLICY "cms_brands_functions_only" ON "cms_brands" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "cms_shop_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 1001),
	"brand_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	-- Rupees, in paise.
	"price_minor" bigint NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"sold" integer DEFAULT 0 NOT NULL,
	"fulfilment" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"description" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_shop_products_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	-- His seven (SC), in his words.
	CONSTRAINT "cms_shop_products_category_valid" CHECK ("category" IN ('Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear')),
	CONSTRAINT "cms_shop_products_price_valid" CHECK ("price_minor" >= 0 AND "price_minor" <= 100000000000),
	CONSTRAINT "cms_shop_products_stock_valid" CHECK ("stock" >= 0),
	CONSTRAINT "cms_shop_products_sold_valid" CHECK ("sold" >= 0),
	CONSTRAINT "cms_shop_products_fulfilment_valid" CHECK ("fulfilment" IN ('made_to_measure', 'ready_to_ship')),
	CONSTRAINT "cms_shop_products_status_valid" CHECK ("status" IN ('live', 'pending', 'hidden', 'rejected')),
	CONSTRAINT "cms_shop_products_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 2000))
);--> statement-breakpoint
ALTER TABLE "cms_shop_products" ADD CONSTRAINT "cms_shop_products_brand_fk" FOREIGN KEY ("brand_id") REFERENCES "cms_brands"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_shop_products" ADD CONSTRAINT "cms_shop_products_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "cms_shop_products_brand_idx" ON "cms_shop_products" ("brand_id");--> statement-breakpoint
ALTER TABLE "cms_shop_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_shop_products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a category is one of seven words, never an organisation's id.
CREATE POLICY "cms_shop_products_functions_only" ON "cms_shop_products" FOR SELECT USING ("category" = app.current_org()::text);--> statement-breakpoint

-- ── 2. orders ──
-- An order's items: 1 to 20 of {productId?, name, qty, priceMinor}, and nothing else. Total: any input,
-- NULL included, gives TRUE or FALSE, so the CHECK below is never satisfied by UNKNOWN.
CREATE OR REPLACE FUNCTION app.cms_order_items_valid(p_items jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE e jsonb; k text;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 20 THEN RETURN false; END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(e) <> 'object' THEN RETURN false; END IF;
    FOR k IN SELECT jsonb_object_keys(e) LOOP
      IF NOT (k = ANY (ARRAY['productId', 'name', 'qty', 'priceMinor'])) THEN RETURN false; END IF;
    END LOOP;
    IF NOT app.consult_text(e -> 'name', 200) THEN RETURN false; END IF;
    IF NOT app.consult_whole_number(e -> 'qty', 1, 1000) THEN RETURN false; END IF;
    IF NOT app.consult_whole_number(e -> 'priceMinor', 0, 100000000000) THEN RETURN false; END IF;
    IF e ? 'productId' AND NOT (jsonb_typeof(e -> 'productId') = 'string'
        AND (e ->> 'productId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint
-- What the items add up to, in paise; NULL for items that are not valid (the CHECK reads it through coalesce).
CREATE OR REPLACE FUNCTION app.cms_order_items_total(p_items jsonb) RETURNS bigint
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN app.cms_order_items_valid(p_items)
    THEN (SELECT sum(((e ->> 'qty')::bigint) * ((e ->> 'priceMinor')::bigint))::bigint FROM jsonb_array_elements(p_items) e) END
$$;--> statement-breakpoint

CREATE TABLE "cms_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 2001),
	"org_id" uuid NOT NULL,
	"user_id" uuid,
	"customer_name" text NOT NULL,
	"source" text NOT NULL,
	"items" jsonb NOT NULL,
	"amount_minor" bigint NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"deliver_to" text NOT NULL,
	"phone" text,
	-- Whether this order's quantities have been taken off stock and added to sold.
	"stock_taken" boolean DEFAULT false NOT NULL,
	"paid_at" timestamp with time zone,
	"shipped_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_orders_customer_usable" CHECK (btrim("customer_name") <> '' AND length("customer_name") <= 200),
	-- His four sources. Only Shop is written today; the others are the pages that will sell next.
	CONSTRAINT "cms_orders_source_valid" CHECK ("source" IN ('shop', 'marketplace', 'merchandise', 'design_studio')),
	CONSTRAINT "cms_orders_items_valid" CHECK (app.cms_order_items_valid("items")),
	-- Judged only for valid items (cms_orders_items_valid refuses the rest, by its own name); total either way.
	CONSTRAINT "cms_orders_amount_is_items" CHECK (NOT app.cms_order_items_valid("items") OR coalesce(app.cms_order_items_total("items") = "amount_minor", false)),
	CONSTRAINT "cms_orders_mode_valid" CHECK ("mode" IN ('upi', 'card', 'net_banking', 'cod')),
	CONSTRAINT "cms_orders_status_valid" CHECK ("status" IN ('pending', 'paid', 'shipped', 'delivered', 'refunded', 'failed')),
	CONSTRAINT "cms_orders_deliver_to_usable" CHECK (btrim("deliver_to") <> '' AND length("deliver_to") <= 500),
	CONSTRAINT "cms_orders_phone_shape" CHECK ("phone" IS NULL OR "phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$'),
	-- Each status carries the time it was reached; a refund was of money that was paid.
	CONSTRAINT "cms_orders_status_has_its_time" CHECK (
		("status" <> 'paid' OR "paid_at" IS NOT NULL)
		AND ("status" NOT IN ('shipped', 'delivered') OR "shipped_at" IS NOT NULL)
		AND ("status" <> 'delivered' OR ("delivered_at" IS NOT NULL AND "paid_at" IS NOT NULL))
		AND ("status" <> 'refunded' OR ("refunded_at" IS NOT NULL AND "paid_at" IS NOT NULL))
		AND ("status" <> 'failed' OR "failed_at" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "cms_orders" ADD CONSTRAINT "cms_orders_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_orders" ADD CONSTRAINT "cms_orders_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_orders" ADD CONSTRAINT "cms_orders_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "cms_orders_created_idx" ON "cms_orders" ("created_at" DESC);--> statement-breakpoint
CREATE INDEX "cms_orders_user_idx" ON "cms_orders" ("user_id", "created_at" DESC);--> statement-breakpoint
ALTER TABLE "cms_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a source is one of four words, never an organisation's id. The customer reads their own through app.shop_my_orders().
CREATE POLICY "cms_orders_functions_only" ON "cms_orders" FOR SELECT USING ("source" = app.current_org()::text);--> statement-breakpoint

-- ── 3. leads ──
CREATE TABLE "cms_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 3001),
	"name" text NOT NULL,
	"organisation" text,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	-- A figure only when one was given as a figure. A consult budget is words ("₹25–30 lakh") and stays words.
	"value_minor" bigint,
	"budget_text" text,
	"stage" text DEFAULT 'new' NOT NULL,
	"owner_id" uuid,
	"user_id" uuid,
	"city" text,
	"phone" text,
	"email" text,
	"next_follow_up" date,
	-- What made it: the request, the call or the order, by identity.
	"origin_kind" text NOT NULL,
	"origin_id" uuid NOT NULL,
	"stage_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_leads_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "cms_leads_organisation_usable" CHECK ("organisation" IS NULL OR (btrim("organisation") <> '' AND length("organisation") <= 200)),
	-- His seven (LT), and three the real sources need that his list has not: movie merchandise, AI services, a general enquiry.
	CONSTRAINT "cms_leads_kind_valid" CHECK ("kind" IN ('costume_supply', 'tailoring_bulk', 'fabric_sourcing', 'full_costume_plan', 'rental_request',
		'embroidery_work', 'script_breakdown', 'merchandise', 'ai_services', 'general_enquiry')),
	-- His five.
	CONSTRAINT "cms_leads_source_valid" CHECK ("source" IN ('post_lead', 'send_proposal', 'consult', 'shop', 'gigs')),
	CONSTRAINT "cms_leads_stage_valid" CHECK ("stage" IN ('new', 'contacted', 'proposal', 'negotiation', 'won', 'lost')),
	CONSTRAINT "cms_leads_value_valid" CHECK ("value_minor" IS NULL OR ("value_minor" >= 0 AND "value_minor" <= 100000000000000)),
	CONSTRAINT "cms_leads_budget_usable" CHECK ("budget_text" IS NULL OR (btrim("budget_text") <> '' AND length("budget_text") <= 120)),
	CONSTRAINT "cms_leads_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80)),
	CONSTRAINT "cms_leads_phone_shape" CHECK ("phone" IS NULL OR "phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$'),
	CONSTRAINT "cms_leads_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 254)),
	CONSTRAINT "cms_leads_origin_valid" CHECK ("origin_kind" IN ('consult_request', 'call_request', 'order'))
);--> statement-breakpoint
ALTER TABLE "cms_leads" ADD CONSTRAINT "cms_leads_owner_fk" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_leads" ADD CONSTRAINT "cms_leads_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_leads_origin_once" ON "cms_leads" ("origin_kind", "origin_id");--> statement-breakpoint
ALTER TABLE "cms_leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_leads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a source is one of five words, never an organisation's id.
CREATE POLICY "cms_leads_functions_only" ON "cms_leads" FOR SELECT USING ("source" = app.current_org()::text);--> statement-breakpoint

-- ── 4. the marketplace: rent or sell, the city, views, and review ──
-- Every listing that exists was offered for sale (its page said "Enquire to buy"), so the default is sell.
ALTER TABLE "market_listings" ADD COLUMN "offer" text DEFAULT 'sell' NOT NULL;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "market_listings" ADD COLUMN "views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_offer_valid" CHECK ("offer" IN ('rent', 'sell'));--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80));--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_views_valid" CHECK ("views" >= 0);--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "offer" text DEFAULT 'sell' NOT NULL;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "city" text;--> statement-breakpoint
-- What is published today was public with no review, so it stays approved. app.publish_listing sets it from now on.
ALTER TABLE "public_listings" ADD COLUMN "review" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "public_listings" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_reviewed_by_fk" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_offer_valid" CHECK ("offer" IN ('rent', 'sell'));--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80));--> statement-breakpoint
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_review_valid" CHECK ("review" IN ('pending', 'approved', 'rejected'));--> statement-breakpoint
-- Who reviewed it and when, both or neither.
ALTER TABLE "public_listings" ADD CONSTRAINT "public_listings_reviewed_whole" CHECK (("reviewed_at" IS NULL) = ("reviewed_by" IS NULL));--> statement-breakpoint
-- A listing waiting for review, or rejected, is not public: every studio reads an approved one that nobody hid.
DROP POLICY "public_listings_published" ON "public_listings";--> statement-breakpoint
CREATE POLICY "public_listings_published" ON "public_listings" FOR SELECT
  USING (hidden_at IS NULL AND review = 'approved' AND (poster_org_id = app.current_org() OR poster_org_id <> app.current_org()));--> statement-breakpoint

INSERT INTO "platform_settings" ("key", "value") VALUES ('market.reviewListings', 'false'::jsonb) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_market_review" CHECK ("key" <> 'market.reviewListings'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'boolean'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.market_review_on() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT value = 'true'::jsonb FROM public.platform_settings WHERE key = 'market.reviewListings'), false)
$$;--> statement-breakpoint

-- 0126's publish, now carrying rent or sell and the city, and waiting for review when the platform says so.
-- Publishing again while published refreshes the copy; with review on, a changed copy waits again.
CREATE OR REPLACE FUNCTION app.publish_listing(p_listing uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE l market_listings; v_id uuid; v_review text := CASE WHEN app.market_review_on() THEN 'pending' ELSE 'approved' END;
BEGIN
  SELECT * INTO l FROM market_listings WHERE id = p_listing AND org_id = app.current_org();
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not your studio''s to publish.' USING ERRCODE = '42501'; END IF;
  IF l.status <> 'listed' THEN RAISE EXCEPTION 'List it first: only a listed piece is published.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public_listings (listing_id, poster_org_id, poster_name, title, description, maker, material, price_minor, currency, sizes, category, badge,
    offer, city, review)
  VALUES (l.id, l.org_id, app.org_display_name(l.org_id), l.title, l.description, l.maker, l.material, l.price_minor, l.currency, l.sizes, l.category, l.badge,
    l.offer, l.city, v_review)
  ON CONFLICT (listing_id) DO UPDATE SET title = excluded.title, description = excluded.description, maker = excluded.maker,
    material = excluded.material, price_minor = excluded.price_minor, currency = excluded.currency, sizes = excluded.sizes,
    category = excluded.category, badge = excluded.badge, poster_name = excluded.poster_name, offer = excluded.offer, city = excluded.city,
    review = CASE WHEN excluded.review = 'pending' THEN 'pending' ELSE public_listings.review END,
    reviewed_at = CASE WHEN excluded.review = 'pending' THEN NULL ELSE public_listings.reviewed_at END,
    reviewed_by = CASE WHEN excluded.review = 'pending' THEN NULL ELSE public_listings.reviewed_by END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint
-- 0126's enquiry, now only about a listing that is public: approved and not hidden.
CREATE OR REPLACE FUNCTION app.enquire(p_public uuid, p_kind text, p_message text, p_name text, p_email text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE pl public_listings; v_id uuid;
BEGIN
  SELECT * INTO pl FROM public_listings WHERE id = p_public AND hidden_at IS NULL AND review = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'That listing is not published.' USING ERRCODE = 'P0002'; END IF;
  IF pl.poster_org_id = app.current_org() THEN RAISE EXCEPTION 'This is your own studio''s listing.' USING ERRCODE = '22023'; END IF;
  INSERT INTO listing_enquiries (public_listing_id, poster_org_id, enquirer_org_id, enquirer_user_id, listing_title, kind, message, contact_name, contact_email)
  VALUES (pl.id, pl.poster_org_id, app.current_org(), app.actor(), pl.title, p_kind, p_message, p_name, p_email)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint
-- Where your studio's published listings stand with the reviewers (the published table hides a waiting one from you too).
CREATE OR REPLACE FUNCTION app.my_listing_reviews() RETURNS TABLE (listing_id uuid, review text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT listing_id, review FROM public_listings WHERE poster_org_id = app.current_org()
$$;--> statement-breakpoint
-- A view: somebody other than its seller opened the listing in their own studio's marketplace.
CREATE OR REPLACE FUNCTION app.listing_viewed(p_listing uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE market_listings SET views = views + 1
  WHERE id = p_listing AND org_id = app.current_org() AND created_by <> app.actor() AND status IN ('listed', 'sold');
END;
$$;--> statement-breakpoint
-- …or another studio opened its published copy. Answers whether the copy is public to the caller.
CREATE OR REPLACE FUNCTION app.public_listing_viewed(p_public uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE pl public_listings;
BEGIN
  SELECT * INTO pl FROM public_listings WHERE id = p_public AND hidden_at IS NULL AND review = 'approved';
  IF NOT FOUND THEN RETURN false; END IF;
  IF pl.poster_org_id <> app.current_org() THEN
    UPDATE market_listings SET views = views + 1 WHERE id = pl.listing_id;
  END IF;
  RETURN true;
END;
$$;--> statement-breakpoint

-- ── 5. Consult us: his statuses, and how the person wants updates ──
ALTER TABLE "consult_requests" DROP CONSTRAINT "consult_requests_status_valid";--> statement-breakpoint
-- His six, and the console's in_progress and answered, which his page reads as In review and Done.
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_status_valid" CHECK ("status" IN (
	'new', 'in_review', 'quoted', 'scheduled', 'done', 'closed', 'in_progress', 'answered'));--> statement-breakpoint
-- Every request so far was answered by email, the only channel the form offered.
ALTER TABLE "consult_requests" ADD COLUMN "updates_via" text DEFAULT 'Email' NOT NULL;--> statement-breakpoint
ALTER TABLE "consult_requests" ADD CONSTRAINT "consult_requests_updates_via_valid" CHECK ("updates_via" IN (
	'Email', 'WhatsApp', 'SMS', 'WhatsApp + Email', 'Email + SMS', 'WhatsApp + SMS', 'WhatsApp + Email + SMS'));--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "status" text DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_status_valid" CHECK ("status" IN ('new', 'in_review', 'quoted', 'scheduled', 'done', 'closed'));--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "updates_via" text DEFAULT 'Email' NOT NULL;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_updates_via_valid" CHECK ("updates_via" IN (
	'Email', 'WhatsApp', 'SMS', 'WhatsApp + Email', 'Email + SMS', 'WhatsApp + SMS', 'WhatsApp + Email + SMS'));--> statement-breakpoint
-- Where each call already is: a confirmed call is scheduled, a declined one closed, an answered one in review.
UPDATE "call_requests" SET "status" = CASE WHEN "decision" = 'confirmed' THEN 'scheduled' WHEN "decision" = 'declined' THEN 'closed'
  WHEN "handled_at" IS NOT NULL THEN 'in_review' ELSE 'new' END;--> statement-breakpoint
-- 0158's decision, which now also moves the call along his steps.
CREATE OR REPLACE FUNCTION app.admin_decide_call(p_id uuid, p_decision text, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before text;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('confirmed', 'declined') THEN
    RAISE EXCEPTION 'Confirm the call or decline it.' USING ERRCODE = '22023';
  END IF;
  SELECT decision INTO v_before FROM call_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such call request.' USING ERRCODE = 'P0002'; END IF;
  IF v_before IS NOT DISTINCT FROM p_decision THEN
    RAISE EXCEPTION 'The call is already %.', p_decision USING ERRCODE = '22023';
  END IF;
  UPDATE call_requests SET decision = p_decision, decided_at = now(), decided_by = v_admin,
    handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin),
    status = CASE WHEN p_decision = 'confirmed' THEN 'scheduled' ELSE 'closed' END
  WHERE id = p_id;
  PERFORM app.admin_audit_write(v_admin, 'care.call.decide', 'call_request', p_id::text, p_reason,
    jsonb_build_object('decision', v_before), jsonb_build_object('decision', p_decision));
END;
$$;--> statement-breakpoint

-- ── 6. proposals: when the house first opened it ──
ALTER TABLE "proposals" ADD COLUMN "viewed_at" timestamp with time zone;--> statement-breakpoint
-- Viewed means a sent proposal was opened: nothing is viewed before it is sent.
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_viewed_after_sent" CHECK ("viewed_at" IS NULL OR "sent_at" IS NOT NULL);--> statement-breakpoint

-- ── 7. what his pages print, in his words ──
CREATE OR REPLACE FUNCTION app.cms_brand_kind_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'brand' THEN 'Brand' WHEN 'budding_designer' THEN 'Budding designer' WHEN 'made_to_measure' THEN 'Made-to-measure maker' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_brand_kind_key(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'Brand' THEN 'brand' WHEN 'Budding designer' THEN 'budding_designer' WHEN 'Made-to-measure maker' THEN 'made_to_measure' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_fulfilment_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'made_to_measure' THEN 'Made to measure' WHEN 'ready_to_ship' THEN 'Ready to ship' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mode_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'upi' THEN 'UPI' WHEN 'card' THEN 'Card' WHEN 'net_banking' THEN 'Net banking' WHEN 'cod' THEN 'COD' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_source_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'shop' THEN 'Shop' WHEN 'marketplace' THEN 'Marketplace' WHEN 'merchandise' THEN 'Merchandise' WHEN 'design_studio' THEN 'Design Studio' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_kind_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'costume_supply' THEN 'Costume supply' WHEN 'tailoring_bulk' THEN 'Tailoring bulk order' WHEN 'fabric_sourcing' THEN 'Fabric sourcing'
    WHEN 'full_costume_plan' THEN 'Full costume plan' WHEN 'rental_request' THEN 'Rental request' WHEN 'embroidery_work' THEN 'Embroidery work'
    WHEN 'script_breakdown' THEN 'Script breakdown' WHEN 'merchandise' THEN 'Movie merchandise' WHEN 'ai_services' THEN 'AI services'
    WHEN 'general_enquiry' THEN 'General enquiry' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_source_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'post_lead' THEN 'Post a lead' WHEN 'send_proposal' THEN 'Send proposal' WHEN 'consult' THEN 'Consult us'
    WHEN 'shop' THEN 'Shop' WHEN 'gigs' THEN 'Freelance gigs' END
$$;--> statement-breakpoint
-- A Consult us service as his four types; the two he does not list keep their menu's names.
CREATE OR REPLACE FUNCTION app.cms_consult_type(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'design' THEN 'Movie project' WHEN 'scripts' THEN 'Script request' WHEN 'ai' THEN 'AI services'
    WHEN 'call' THEN 'Call booking' WHEN 'merchandise' THEN 'Merchandise' WHEN 'ask' THEN 'Ask us more' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_consult_status_name(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'new' THEN 'New' WHEN 'in_review' THEN 'In review' WHEN 'in_progress' THEN 'In review' WHEN 'quoted' THEN 'Quoted'
    WHEN 'scheduled' THEN 'Scheduled' WHEN 'done' THEN 'Done' WHEN 'answered' THEN 'Done' WHEN 'closed' THEN 'Closed' END
$$;--> statement-breakpoint
-- His "Send next update": New → In review → Quoted → Scheduled → Done. NULL when there is no next step.
CREATE OR REPLACE FUNCTION app.cms_consult_next_status(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'new' THEN 'in_review' WHEN 'in_review' THEN 'quoted' WHEN 'in_progress' THEN 'quoted'
    WHEN 'quoted' THEN 'scheduled' WHEN 'scheduled' THEN 'done' END
$$;--> statement-breakpoint
-- A short reference a person can read out: the kind's letters and the start of the row's own id.
CREATE OR REPLACE FUNCTION app.cms_ref(p_prefix text, p_id uuid) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT p_prefix || '-' || upper(left(replace(p_id::text, '-', ''), 6))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_today() RETURNS date
  LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date
$$;--> statement-breakpoint

-- ── 8. leads from the events themselves ──
CREATE OR REPLACE FUNCTION app.cms_lead_email(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(p) <= 254 THEN p END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_phone(p text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p ~ '^\+?[0-9][0-9 ()-]{5,29}$' THEN p END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_from_consult() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO cms_leads (name, organisation, kind, source, budget_text, user_id, city, phone, email, origin_kind, origin_id, created_at)
  SELECT left(btrim(NEW.contact_name), 120), nullif(left(btrim(o.name), 200), ''),
    CASE NEW.service WHEN 'design' THEN 'full_costume_plan' WHEN 'merchandise' THEN 'merchandise' WHEN 'scripts' THEN 'script_breakdown'
      WHEN 'ai' THEN 'ai_services' ELSE 'general_enquiry' END,
    'consult', NEW.budget, NEW.user_id, u.city, app.cms_lead_phone(coalesce(NEW.contact_phone, u.phone)), app.cms_lead_email(NEW.contact_email),
    'consult_request', NEW.id, NEW.created_at
  FROM orgs o LEFT JOIN users u ON u.id = NEW.user_id WHERE o.id = NEW.org_id
  ON CONFLICT (origin_kind, origin_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "cms_lead_from_consult" AFTER INSERT ON "consult_requests" FOR EACH ROW EXECUTE FUNCTION app.cms_lead_from_consult();--> statement-breakpoint
-- A call about a demo, prices or customising is a sale in the making; a support call is not.
CREATE OR REPLACE FUNCTION app.cms_lead_from_call() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.topic = 'Support' THEN RETURN NULL; END IF;
  INSERT INTO cms_leads (name, organisation, kind, source, user_id, city, phone, email, origin_kind, origin_id, created_at)
  SELECT left(btrim(NEW.name), 120), nullif(left(btrim(o.name), 200), ''), 'general_enquiry', 'consult', NEW.user_id, u.city,
    app.cms_lead_phone(u.phone), app.cms_lead_email(NEW.email), 'call_request', NEW.id, NEW.created_at
  FROM orgs o LEFT JOIN users u ON u.id = NEW.user_id WHERE o.id = NEW.org_id
  ON CONFLICT (origin_kind, origin_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "cms_lead_from_call" AFTER INSERT ON "call_requests" FOR EACH ROW EXECUTE FUNCTION app.cms_lead_from_call();--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_from_order() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO cms_leads (name, organisation, kind, source, value_minor, user_id, city, phone, email, origin_kind, origin_id, created_at)
  SELECT left(btrim(NEW.customer_name), 120), nullif(left(btrim(o.name), 200), ''), 'costume_supply', 'shop', NEW.amount_minor, NEW.user_id, u.city,
    app.cms_lead_phone(coalesce(NEW.phone, u.phone)), app.cms_lead_email(u.email), 'order', NEW.id, NEW.created_at
  FROM orgs o LEFT JOIN users u ON u.id = NEW.user_id WHERE o.id = NEW.org_id
  ON CONFLICT (origin_kind, origin_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "cms_lead_from_order" AFTER INSERT ON "cms_orders" FOR EACH ROW EXECUTE FUNCTION app.cms_lead_from_order();--> statement-breakpoint
-- The requests and calls that already came in are leads too, dated when they came.
INSERT INTO cms_leads (name, organisation, kind, source, budget_text, user_id, city, phone, email, origin_kind, origin_id, created_at)
SELECT left(btrim(r.contact_name), 120), nullif(left(btrim(o.name), 200), ''),
  CASE r.service WHEN 'design' THEN 'full_costume_plan' WHEN 'merchandise' THEN 'merchandise' WHEN 'scripts' THEN 'script_breakdown'
    WHEN 'ai' THEN 'ai_services' ELSE 'general_enquiry' END,
  'consult', r.budget, r.user_id, u.city, app.cms_lead_phone(coalesce(r.contact_phone, u.phone)), app.cms_lead_email(r.contact_email),
  'consult_request', r.id, r.created_at
FROM consult_requests r JOIN orgs o ON o.id = r.org_id LEFT JOIN users u ON u.id = r.user_id
ON CONFLICT (origin_kind, origin_id) DO NOTHING;--> statement-breakpoint
INSERT INTO cms_leads (name, organisation, kind, source, user_id, city, phone, email, origin_kind, origin_id, created_at)
SELECT left(btrim(c.name), 120), nullif(left(btrim(o.name), 200), ''), 'general_enquiry', 'consult', c.user_id, u.city,
  app.cms_lead_phone(u.phone), app.cms_lead_email(c.email), 'call_request', c.id, c.created_at
FROM call_requests c JOIN orgs o ON o.id = c.org_id LEFT JOIN users u ON u.id = c.user_id WHERE c.topic <> 'Support'
ON CONFLICT (origin_kind, origin_id) DO NOTHING;--> statement-breakpoint

-- ── 9. his Shop ──
CREATE OR REPLACE FUNCTION app.cms_product_json(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', name, 'brandId', brand_id, 'cat', category, 'priceMinor', price_minor, 'stock', stock,
    'made', app.cms_fulfilment_name(fulfilment), 'status', initcap(status), 'description', description)
  FROM cms_shop_products WHERE id = p_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_shop() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brandId', p.brand_id, 'brand', b.name, 'brandStatus', initcap(b.status),
        'cat', p.category, 'made', app.cms_fulfilment_name(p.fulfilment), 'priceMinor', p.price_minor, 'stock', p.stock, 'sold', p.sold,
        'status', initcap(p.status), 'description', p.description, 'updated', p.updated_at) ORDER BY p.created_at DESC, p.id)
      FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id), '[]'::jsonb),
    -- A brand's sales: what its products' paid orders came to, refunds taken out.
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', b.id, 'ref', 'BR-' || b.num, 'name', b.name, 'city', coalesce(b.city, ''), 'type', app.cms_brand_kind_name(b.kind),
        'products', (SELECT count(*) FROM cms_shop_products p WHERE p.brand_id = b.id),
        'salesMinor', coalesce((SELECT sum(((i ->> 'qty')::bigint) * ((i ->> 'priceMinor')::bigint))
            FROM cms_orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) i
            JOIN cms_shop_products p ON p.id::text = i ->> 'productId'
            WHERE p.brand_id = b.id AND o.paid_at IS NOT NULL AND o.status <> 'refunded'), 0),
        'status', initcap(b.status)) ORDER BY b.name, b.id)
      FROM cms_brands b), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- Add (p_id NULL) or edit a product. Words are his: category, fulfilment, status.
CREATE OR REPLACE FUNCTION app.cms_shop_product_save(p_id uuid, p_brand uuid, p_name text, p_category text, p_price_minor bigint, p_stock integer,
  p_made text, p_status text, p_description text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_id uuid; v_before jsonb;
  v_made text := CASE p_made WHEN 'Made to measure' THEN 'made_to_measure' WHEN 'Ready to ship' THEN 'ready_to_ship' END;
  v_status text := lower(coalesce(p_status, 'Pending'));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cms_brands WHERE id = p_brand) THEN RAISE EXCEPTION 'Pick one of the brands.' USING ERRCODE = '22023'; END IF;
  IF v_made IS NULL THEN RAISE EXCEPTION 'Pick Made to measure or Ready to ship.' USING ERRCODE = '22023'; END IF;
  IF v_status NOT IN ('live', 'pending', 'hidden', 'rejected') THEN RAISE EXCEPTION 'A product is Live, Pending, Hidden or Rejected.' USING ERRCODE = '22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, description, created_by)
    VALUES (p_brand, btrim(p_name), p_category, p_price_minor, p_stock, v_made, v_status, nullif(btrim(coalesce(p_description, '')), ''), v_admin)
    RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'shop_product.add', 'shop_product', v_id::text, NULL, NULL, app.cms_product_json(v_id));
    RETURN v_id;
  END IF;
  v_before := app.cms_product_json(p_id);
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_shop_products SET brand_id = p_brand, name = btrim(p_name), category = p_category, price_minor = p_price_minor, stock = p_stock,
    fulfilment = v_made, status = v_status, description = nullif(btrim(coalesce(p_description, '')), ''), updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'shop_product.edit', 'shop_product', p_id::text, NULL, v_before, app.cms_product_json(p_id));
  RETURN p_id;
END;
$$;--> statement-breakpoint
-- His three row actions: Approve and Reject a pending product, Hide a live one.
CREATE OR REPLACE FUNCTION app.cms_shop_product_act(p_id uuid, p_verb text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_was text; v_to text;
BEGIN
  SELECT status INTO v_was FROM cms_shop_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  v_to := CASE WHEN p_verb = 'approve' AND v_was = 'pending' THEN 'live' WHEN p_verb = 'reject' AND v_was = 'pending' THEN 'rejected'
               WHEN p_verb = 'hide' AND v_was = 'live' THEN 'hidden' END;
  IF v_to IS NULL THEN
    RAISE EXCEPTION '%', CASE WHEN p_verb = 'hide' THEN 'Only a live product is hidden.' WHEN p_verb IN ('approve', 'reject') THEN 'Only a pending product is approved or rejected.'
      ELSE 'There is no such action.' END USING ERRCODE = '22023';
  END IF;
  UPDATE cms_shop_products SET status = v_to, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'shop_product.' || p_verb, 'shop_product', p_id::text, NULL, jsonb_build_object('status', initcap(v_was)), jsonb_build_object('status', initcap(v_to)));
  RETURN initcap(v_to);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_brand_save(p_id uuid, p_name text, p_city text, p_type text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_kind text := app.cms_brand_kind_key(p_type); v_id uuid; v_before jsonb;
BEGIN
  IF v_kind IS NULL THEN RAISE EXCEPTION 'Pick Brand, Budding designer or Made-to-measure maker.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM cms_brands WHERE lower(btrim(name)) = lower(btrim(p_name)) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'There is already a brand called %.', btrim(p_name) USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO cms_brands (name, city, kind, created_by) VALUES (btrim(p_name), nullif(btrim(coalesce(p_city, '')), ''), v_kind, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'brand.add', 'brand', v_id::text, NULL, NULL, jsonb_build_object('name', btrim(p_name), 'type', p_type));
    RETURN v_id;
  END IF;
  SELECT jsonb_build_object('name', name, 'city', city, 'type', app.cms_brand_kind_name(kind)) INTO v_before FROM cms_brands WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such brand.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_brands SET name = btrim(p_name), city = nullif(btrim(coalesce(p_city, '')), ''), kind = v_kind, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'brand.edit', 'brand', p_id::text, NULL, v_before,
    jsonb_build_object('name', btrim(p_name), 'city', nullif(btrim(coalesce(p_city, '')), ''), 'type', p_type));
  RETURN p_id;
END;
$$;--> statement-breakpoint
-- His Verify (any brand not verified) and Suspend (a verified one). A brand that is not verified has nothing on the site.
CREATE OR REPLACE FUNCTION app.cms_brand_act(p_id uuid, p_verb text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_was text; v_to text;
BEGIN
  SELECT status INTO v_was FROM cms_brands WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such brand.' USING ERRCODE = 'P0002'; END IF;
  v_to := CASE WHEN p_verb = 'verify' AND v_was <> 'verified' THEN 'verified' WHEN p_verb = 'suspend' AND v_was = 'verified' THEN 'suspended' END;
  IF v_to IS NULL THEN
    RAISE EXCEPTION '%', CASE WHEN p_verb = 'verify' THEN 'This brand is already verified.' WHEN p_verb = 'suspend' THEN 'Only a verified brand is suspended.'
      ELSE 'There is no such action.' END USING ERRCODE = '22023';
  END IF;
  UPDATE cms_brands SET status = v_to, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'brand.' || p_verb, 'brand', p_id::text, NULL, jsonb_build_object('status', initcap(v_was)), jsonb_build_object('status', initcap(v_to)));
  RETURN initcap(v_to);
END;
$$;--> statement-breakpoint

-- ── 10. the site's Shop: what is for sale, placing an order, your own orders ──
CREATE OR REPLACE FUNCTION app.shop_catalogue() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brand', b.name,
      'brandType', app.cms_brand_kind_name(b.kind), 'city', b.city, 'cat', p.category, 'made', app.cms_fulfilment_name(p.fulfilment),
      'priceMinor', p.price_minor, 'stock', p.stock, 'description', p.description) ORDER BY p.created_at DESC, p.id)
    FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id
    WHERE p.status = 'live' AND b.status = 'verified'), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- One product, for the person signed in. Cash on delivery only: no payment gateway takes money for an order.
CREATE OR REPLACE FUNCTION app.shop_place_order(p_product uuid, p_qty integer, p_mode text, p_deliver_to text, p_phone text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); p cms_shop_products; v_name text; v_id uuid; v_num integer;
BEGIN
  SELECT pr.* INTO p FROM cms_shop_products pr JOIN cms_brands b ON b.id = pr.brand_id WHERE pr.id = p_product AND pr.status = 'live' AND b.status = 'verified';
  IF NOT FOUND THEN RAISE EXCEPTION 'That product is not on sale.' USING ERRCODE = 'P0002'; END IF;
  IF p_qty IS NULL OR p_qty NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Order 1 to 1,000.' USING ERRCODE = '22023'; END IF;
  IF p_mode IS DISTINCT FROM 'cod' THEN
    RAISE EXCEPTION 'Online payment is not open yet. Choose Cash on delivery.' USING ERRCODE = '22023';
  END IF;
  IF p.stock < p_qty THEN
    RAISE EXCEPTION '%', CASE WHEN p.stock = 0 THEN 'This product is out of stock.' ELSE 'Only ' || p.stock || ' left in stock.' END USING ERRCODE = '22023';
  END IF;
  IF p_deliver_to IS NULL OR btrim(p_deliver_to) = '' OR length(p_deliver_to) > 500 THEN
    RAISE EXCEPTION 'Write the delivery address (500 characters at most).' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(btrim(display_name), ''), email) INTO v_name FROM users WHERE id = v_user;
  INSERT INTO cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, deliver_to, phone)
  VALUES (v_org, v_user, left(v_name, 200), 'shop',
    jsonb_build_array(jsonb_build_object('productId', p.id, 'name', p.name, 'qty', p_qty, 'priceMinor', p.price_minor)),
    p.price_minor * p_qty, 'cod', btrim(p_deliver_to), nullif(btrim(coalesce(p_phone, '')), ''))
  RETURNING id, num INTO v_id, v_num;
  RETURN jsonb_build_object('id', v_id, 'ref', 'OR-' || v_num, 'status', 'Pending');
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.shop_my_orders() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor();
BEGIN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'ref', 'OR-' || o.num, 'items', o.items, 'amountMinor', o.amount_minor,
      'mode', app.cms_mode_name(o.mode), 'status', initcap(o.status), 'at', o.created_at, 'shippedAt', o.shipped_at, 'deliveredAt', o.delivered_at)
      ORDER BY o.created_at DESC, o.id)
    FROM cms_orders o WHERE o.user_id = v_user AND o.org_id = app.current_org()), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── 11. his Orders and payments ──
CREATE OR REPLACE FUNCTION app.cms_orders() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'ref', 'OR-' || o.num, 'at', o.created_at,
        'cust', coalesce(nullif(btrim(u.display_name), ''), u.email, o.customer_name), 'custId', o.user_id, 'email', u.email,
        'src', app.cms_source_name(o.source), 'items', o.items, 'n', (SELECT sum((i ->> 'qty')::int) FROM jsonb_array_elements(o.items) i),
        'amountMinor', o.amount_minor, 'mode', app.cms_mode_name(o.mode), 'status', initcap(o.status), 'deliverTo', o.deliver_to, 'phone', o.phone,
        'paidAt', o.paid_at, 'shippedAt', o.shipped_at, 'deliveredAt', o.delivered_at, 'refundedAt', o.refunded_at, 'failedAt', o.failed_at)
        ORDER BY o.created_at DESC, o.id)
      FROM cms_orders o LEFT JOIN users u ON u.id = o.user_id), '[]'::jsonb),
    -- Revenue per day, the last 30 days in India's calendar: money received (paid_at), refunds taken out.
    'days', (SELECT jsonb_agg(jsonb_build_object('day', d::date, 'amountMinor', coalesce((SELECT sum(o.amount_minor) FROM cms_orders o
          WHERE o.paid_at IS NOT NULL AND o.status <> 'refunded' AND (o.paid_at AT TIME ZONE 'Asia/Kolkata')::date = d::date), 0)) ORDER BY d)
      FROM generate_series(app.cms_today() - 29, app.cms_today(), interval '1 day') d));
END;
$$;--> statement-breakpoint
-- Who an order's customer is, to tell them. Email from the account; phone from the order, else the account.
CREATE OR REPLACE FUNCTION app.cms_order_recipient(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN (SELECT jsonb_build_object('id', o.user_id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email, o.customer_name),
      'email', u.email, 'phone', coalesce(o.phone, u.phone))
    FROM cms_orders o LEFT JOIN users u ON u.id = o.user_id AND u.disabled_at IS NULL WHERE o.id = p_id);
END;
$$;--> statement-breakpoint
-- One step of an order: paid, shipped, delivered, refunded or failed. Stock and sold move the first time it is
-- paid or shipped, and back when a counted order is refunded. Cash on delivery ships unpaid; delivery is when it is paid.
CREATE OR REPLACE FUNCTION app.cms_order_act(p_id uuid, p_verb text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); o cms_orders; v_to text; v_take boolean := false; v_give boolean := false;
BEGIN
  SELECT * INTO o FROM cms_orders WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such order.' USING ERRCODE = 'P0002'; END IF;
  IF p_verb = 'paid' THEN
    IF o.status <> 'pending' THEN RAISE EXCEPTION 'Only a pending order is marked paid.' USING ERRCODE = '22023'; END IF;
    v_to := 'paid'; v_take := NOT o.stock_taken;
  ELSIF p_verb = 'shipped' THEN
    IF o.status = 'pending' AND o.mode <> 'cod' THEN RAISE EXCEPTION 'Mark it paid first: only a cash-on-delivery order ships before it is paid.' USING ERRCODE = '22023'; END IF;
    IF o.status NOT IN ('pending', 'paid') THEN RAISE EXCEPTION 'This order is already %.', initcap(o.status) USING ERRCODE = '22023'; END IF;
    v_to := 'shipped'; v_take := NOT o.stock_taken;
  ELSIF p_verb = 'delivered' THEN
    IF o.status <> 'shipped' THEN RAISE EXCEPTION 'Only a shipped order is marked delivered.' USING ERRCODE = '22023'; END IF;
    v_to := 'delivered';
  ELSIF p_verb = 'refunded' THEN
    IF o.paid_at IS NULL OR o.status NOT IN ('paid', 'shipped', 'delivered') THEN RAISE EXCEPTION 'Only a paid order is refunded.' USING ERRCODE = '22023'; END IF;
    v_to := 'refunded'; v_give := o.stock_taken;
  ELSIF p_verb = 'failed' THEN
    IF o.status <> 'pending' THEN RAISE EXCEPTION 'Only a pending order is marked failed.' USING ERRCODE = '22023'; END IF;
    v_to := 'failed';
  ELSE
    RAISE EXCEPTION 'There is no such step.' USING ERRCODE = '22023';
  END IF;
  IF v_take THEN
    IF EXISTS (SELECT 1 FROM (SELECT (i ->> 'productId')::uuid AS pid, sum((i ->> 'qty')::int) AS qty FROM jsonb_array_elements(o.items) i
                              WHERE i ->> 'productId' IS NOT NULL GROUP BY 1) x JOIN cms_shop_products p ON p.id = x.pid WHERE p.stock < x.qty) THEN
      RAISE EXCEPTION 'Not enough stock for this order. Restock the product first.' USING ERRCODE = '22023';
    END IF;
    UPDATE cms_shop_products p SET stock = p.stock - x.qty, sold = p.sold + x.qty, updated_at = now()
    FROM (SELECT (i ->> 'productId')::uuid AS pid, sum((i ->> 'qty')::int) AS qty FROM jsonb_array_elements(o.items) i
          WHERE i ->> 'productId' IS NOT NULL GROUP BY 1) x WHERE p.id = x.pid;
  END IF;
  IF v_give THEN
    UPDATE cms_shop_products p SET stock = p.stock + x.qty, sold = greatest(p.sold - x.qty, 0), updated_at = now()
    FROM (SELECT (i ->> 'productId')::uuid AS pid, sum((i ->> 'qty')::int) AS qty FROM jsonb_array_elements(o.items) i
          WHERE i ->> 'productId' IS NOT NULL GROUP BY 1) x WHERE p.id = x.pid;
  END IF;
  UPDATE cms_orders SET status = v_to,
    paid_at = CASE WHEN v_to = 'paid' THEN now() WHEN v_to = 'delivered' THEN coalesce(paid_at, now()) ELSE paid_at END,
    shipped_at = CASE WHEN v_to = 'shipped' THEN now() ELSE shipped_at END,
    delivered_at = CASE WHEN v_to = 'delivered' THEN now() ELSE delivered_at END,
    refunded_at = CASE WHEN v_to = 'refunded' THEN now() ELSE refunded_at END,
    failed_at = CASE WHEN v_to = 'failed' THEN now() ELSE failed_at END,
    stock_taken = CASE WHEN v_take THEN true WHEN v_give THEN false ELSE stock_taken END,
    updated_by = v_admin, updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'order.' || p_verb, 'order', 'OR-' || o.num, NULL, jsonb_build_object('status', initcap(o.status)), jsonb_build_object('status', initcap(v_to)));
  RETURN jsonb_build_object('ref', 'OR-' || o.num, 'status', initcap(v_to), 'items', o.items, 'amountMinor', o.amount_minor);
END;
$$;--> statement-breakpoint

-- ── 12. his Marketplace and the approval queue's listings ──
-- A published listing in his words: Pending (waiting for review), Rejected (refused, or taken down), Sold, Withdrawn, Live.
CREATE OR REPLACE FUNCTION app.cms_listing_status(p_review text, p_hidden timestamptz, p_listing_status text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_review = 'rejected' OR p_hidden IS NOT NULL THEN 'Rejected' WHEN p_review = 'pending' THEN 'Pending'
    WHEN p_listing_status = 'sold' THEN 'Sold' WHEN p_listing_status IN ('withdrawn', 'draft') THEN 'Withdrawn' ELSE 'Live' END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_market() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object('review', app.market_review_on(),
    'listings', coalesce((SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'ref', app.cms_ref('MK', pl.id), 'item', pl.title, 'seller', pl.poster_name,
        'type', initcap(pl.offer), 'priceMinor', pl.price_minor, 'currency', pl.currency, 'unit', CASE WHEN pl.offer = 'rent' THEN '/ day' ELSE '' END,
        'city', coalesce(pl.city, ''), 'views', coalesce(l.views, 0),
        'reports', (SELECT count(*) FROM moderation_reports r WHERE r.target_kind = 'listing' AND r.target_id = pl.id AND r.status = 'open'),
        'listed', pl.published_at, 'status', app.cms_listing_status(pl.review, pl.hidden_at, l.status)) ORDER BY pl.published_at DESC, pl.id)
      FROM public_listings pl LEFT JOIN market_listings l ON l.id = pl.listing_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- The approval queue's "Marketplace listings" tab: what waits for review, oldest first.
CREATE OR REPLACE FUNCTION app.cms_queue_listings() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', pl.id, 'ref', app.cms_ref('MK', pl.id), 'item', pl.title, 'type', initcap(pl.offer),
      'seller', pl.poster_name, 'priceMinor', pl.price_minor, 'currency', pl.currency, 'unit', CASE WHEN pl.offer = 'rent' THEN '/ day' ELSE '' END,
      'city', coalesce(pl.city, ''), 'listed', pl.published_at) ORDER BY pl.published_at, pl.id)
    FROM public_listings pl WHERE pl.review = 'pending' AND pl.hidden_at IS NULL), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- Approve a waiting listing; Remove a waiting one (rejected) or a live one (taken down). Either settles its open reports.
CREATE OR REPLACE FUNCTION app.cms_listing_act(p_id uuid, p_verb text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); pl public_listings; v_listing text; v_was text; v_to text;
BEGIN
  SELECT * INTO pl FROM public_listings WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such listing.' USING ERRCODE = 'P0002'; END IF;
  SELECT status INTO v_listing FROM market_listings WHERE id = pl.listing_id;
  v_was := app.cms_listing_status(pl.review, pl.hidden_at, v_listing);
  IF p_verb = 'approve' THEN
    IF v_was <> 'Pending' THEN RAISE EXCEPTION 'Only a listing waiting for review is approved.' USING ERRCODE = '22023'; END IF;
    UPDATE public_listings SET review = 'approved', reviewed_at = now(), reviewed_by = v_admin WHERE id = p_id;
  ELSIF p_verb = 'remove' THEN
    IF v_was NOT IN ('Pending', 'Live') THEN RAISE EXCEPTION 'Only a live or waiting listing is removed.' USING ERRCODE = '22023'; END IF;
    IF pl.review = 'pending' THEN
      UPDATE public_listings SET review = 'rejected', reviewed_at = now(), reviewed_by = v_admin WHERE id = p_id;
    ELSE
      UPDATE public_listings SET hidden_at = now() WHERE id = p_id;
    END IF;
    UPDATE moderation_reports SET status = 'hidden', resolved_by = v_admin, resolved_at = now()
    WHERE target_kind = 'listing' AND target_id = p_id AND status = 'open';
  ELSE
    RAISE EXCEPTION 'There is no such action.' USING ERRCODE = '22023';
  END IF;
  SELECT app.cms_listing_status(review, hidden_at, v_listing) INTO v_to FROM public_listings WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'listing.' || p_verb, 'listing', p_id::text, NULL, jsonb_build_object('status', v_was), jsonb_build_object('status', v_to));
  RETURN v_to;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_set_listing_review(p_on boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_was boolean := app.market_review_on();
BEGIN
  IF p_on IS NULL THEN RAISE EXCEPTION 'Say on or off.' USING ERRCODE = '22023'; END IF;
  INSERT INTO platform_settings (key, value) VALUES ('market.reviewListings', to_jsonb(p_on))
  ON CONFLICT (key) DO UPDATE SET value = excluded.value;
  PERFORM app.cms_audit(v_admin, 'setting.set', 'setting', 'market.reviewListings', NULL, jsonb_build_object('on', v_was), jsonb_build_object('on', p_on));
END;
$$;--> statement-breakpoint

-- ── 13. his Leads ──
CREATE OR REPLACE FUNCTION app.cms_leads() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN jsonb_build_object('today', app.cms_today(),
    'admins', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email)) ORDER BY u.created_at, u.id)
      FROM users u WHERE u.is_platform_admin AND u.disabled_at IS NULL), '[]'::jsonb),
    'leads', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'ref', 'LD-' || l.num, 'name', l.name, 'org', coalesce(l.organisation, ''),
        'type', app.cms_lead_kind_name(l.kind), 'src', app.cms_lead_source_name(l.source), 'valueMinor', l.value_minor, 'budget', l.budget_text,
        'stage', initcap(l.stage), 'ownerId', l.owner_id, 'owner', coalesce(nullif(btrim(ow.display_name), ''), ow.email, ''),
        'city', coalesce(l.city, ''), 'phone', coalesce(l.phone, ''), 'email', coalesce(l.email, ''), 'at', l.created_at, 'next', l.next_follow_up,
        'origin', CASE l.origin_kind WHEN 'order' THEN (SELECT 'OR-' || o.num FROM cms_orders o WHERE o.id = l.origin_id)
          WHEN 'consult_request' THEN (SELECT app.cms_ref(CASE r.service WHEN 'design' THEN 'INQ' WHEN 'scripts' THEN 'SCR' WHEN 'ai' THEN 'SVC'
            WHEN 'merchandise' THEN 'MER' ELSE 'ASK' END, r.id) FROM consult_requests r WHERE r.id = l.origin_id)
          ELSE app.cms_ref('CALL', l.origin_id) END) ORDER BY l.created_at DESC, l.id)
      FROM cms_leads l LEFT JOIN users ow ON ow.id = l.owner_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_lead_stage(p_id uuid, p_stage text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_was text; v_to text := lower(coalesce(p_stage, ''));
BEGIN
  IF v_to NOT IN ('new', 'contacted', 'proposal', 'negotiation', 'won', 'lost') THEN
    RAISE EXCEPTION 'A lead is New, Contacted, Proposal, Negotiation, Won or Lost.' USING ERRCODE = '22023';
  END IF;
  SELECT stage INTO v_was FROM cms_leads WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such lead.' USING ERRCODE = 'P0002'; END IF;
  IF v_was = v_to THEN RAISE EXCEPTION 'The lead is already %.', initcap(v_to) USING ERRCODE = '22023'; END IF;
  UPDATE cms_leads SET stage = v_to, stage_changed_at = now(), updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'lead.stage', 'lead', p_id::text, NULL, jsonb_build_object('stage', initcap(v_was)), jsonb_build_object('stage', initcap(v_to)));
  RETURN initcap(v_to);
END;
$$;--> statement-breakpoint
-- What his drawer shows and a person keeps up to date: the value, the owner (an admin), the next follow-up, city and phone.
CREATE OR REPLACE FUNCTION app.cms_lead_edit(p_id uuid, p_value_minor bigint, p_owner uuid, p_next date, p_city text, p_phone text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('valueMinor', value_minor, 'ownerId', owner_id, 'next', next_follow_up, 'city', city, 'phone', phone) INTO v_before
  FROM cms_leads WHERE id = p_id FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such lead.' USING ERRCODE = 'P0002'; END IF;
  IF p_owner IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users WHERE id = p_owner AND is_platform_admin) THEN
    RAISE EXCEPTION 'The owner is somebody on the admin team.' USING ERRCODE = '22023';
  END IF;
  UPDATE cms_leads SET value_minor = p_value_minor, owner_id = p_owner, next_follow_up = p_next,
    city = nullif(btrim(coalesce(p_city, '')), ''), phone = nullif(btrim(coalesce(p_phone, '')), ''), updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'lead.edit', 'lead', p_id::text, NULL, v_before,
    jsonb_build_object('valueMinor', p_value_minor, 'ownerId', p_owner, 'next', p_next, 'city', nullif(btrim(coalesce(p_city, '')), ''),
      'phone', nullif(btrim(coalesce(p_phone, '')), '')));
END;
$$;--> statement-breakpoint
-- Who a lead is, to message them: the details the lead carries.
CREATE OR REPLACE FUNCTION app.cms_lead_recipient(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN (SELECT jsonb_build_object('id', l.user_id, 'name', l.name, 'email', l.email, 'phone', l.phone) FROM cms_leads l WHERE l.id = p_id);
END;
$$;--> statement-breakpoint
-- One audit row for a message sent from a lead's drawer (each message is its own cms_messages row).
CREATE OR REPLACE FUNCTION app.cms_lead_messaged(p_id uuid, p_channels text, p_queued integer, p_failed integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads');
BEGIN
  PERFORM app.cms_audit(v_admin, 'lead.message', 'lead', p_id::text, NULL, NULL,
    jsonb_build_object('channels', p_channels, 'queued', p_queued, 'failed', p_failed));
END;
$$;--> statement-breakpoint

-- ── 14. his Consult us requests ──
CREATE OR REPLACE FUNCTION app.cms_consult_subject(p_service text, p_production text, p_details jsonb, p_message text) RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_service
    WHEN 'design' THEN coalesce(p_production, left(p_message, 80))
    WHEN 'scripts' THEN (p_details ->> 'scripts') || CASE WHEN p_details ->> 'scripts' = '1' THEN ' script' ELSE ' scripts' END
    WHEN 'ai' THEN (SELECT string_agg(CASE e #>> '{}' WHEN 'research' THEN 'Costume research' WHEN 'breakdown' THEN 'Script breakdowns'
        WHEN 'transcription' THEN 'Transcription' WHEN 'images' THEN 'Reference images' WHEN 'budgeting' THEN 'Budgets' ELSE 'Something else' END, ', ')
      FROM jsonb_array_elements(p_details -> 'services') e)
    WHEN 'merchandise' THEN coalesce(p_production || ' · ', '') || (p_details ->> 'items')
    ELSE left(p_message, 80) END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_consult() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN jsonb_build_object(
    'requests', coalesce((SELECT jsonb_agg(x.v ORDER BY x.at DESC, x.id) FROM (
      SELECT r.id, r.created_at AS at, jsonb_build_object('id', r.id, 'kind', 'consult',
          'ref', app.cms_ref(CASE r.service WHEN 'design' THEN 'INQ' WHEN 'scripts' THEN 'SCR' WHEN 'ai' THEN 'SVC' WHEN 'merchandise' THEN 'MER' ELSE 'ASK' END, r.id),
          'type', app.cms_consult_type(r.service), 'who', coalesce(nullif(btrim(u.display_name), ''), u.email, r.contact_name),
          'role', app.cms_role_of(u.persona), 'org', o.name,
          'title', app.cms_consult_subject(r.service, r.production_name, r.details, r.message),
          'scope', '-', 'budget', coalesce(r.budget, '-'), 'chan', r.updates_via, 'at', r.created_at, 'status', app.cms_consult_status_name(r.status),
          'message', r.message, 'contact', r.contact_name, 'email', r.contact_email, 'phone', r.contact_phone,
          'startOn', r.start_on, 'details', r.details) AS v
      FROM consult_requests r JOIN orgs o ON o.id = r.org_id LEFT JOIN users u ON u.id = r.user_id
      UNION ALL
      SELECT c.id, c.created_at, jsonb_build_object('id', c.id, 'kind', 'call', 'ref', app.cms_ref('CALL', c.id), 'type', 'Call booking',
          'who', coalesce(nullif(btrim(u.display_name), ''), u.email, c.name), 'role', app.cms_role_of(u.persona), 'org', o.name,
          'title', c.topic || ' · ' || to_char(c.on_date, 'FMDD Mon') || ', ' || c.at_time, 'scope', '-', 'budget', '-', 'chan', c.updates_via,
          'at', c.created_at, 'status', app.cms_consult_status_name(c.status), 'message', c.topic || ', ' || c.minutes || ' minutes, ' || c.time_zone,
          'contact', c.name, 'email', c.email, 'phone', u.phone, 'startOn', c.on_date, 'details', '{}'::jsonb)
      FROM call_requests c JOIN orgs o ON o.id = c.org_id LEFT JOIN users u ON u.id = c.user_id
    ) x), '[]'::jsonb),
    'care', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'subject', m.subject, 'body', m.body, 'contact', m.contact, 'page', m.page,
        'org', o.name, 'from', coalesce(nullif(btrim(u.display_name), ''), u.email), 'at', m.created_at, 'handledAt', m.handled_at,
        'status', CASE WHEN m.handled_at IS NULL THEN 'New' ELSE 'Done' END) ORDER BY m.created_at DESC, m.id)
      FROM care_messages m JOIN orgs o ON o.id = m.org_id JOIN users u ON u.id = m.user_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- His "Send next update": the request moves one step, and the API sends the update on the channels the person chose.
CREATE OR REPLACE FUNCTION app.cms_consult_next(p_kind text, p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_was text; v_to text; v_out jsonb;
BEGIN
  IF p_kind = 'consult' THEN
    SELECT status INTO v_was FROM consult_requests WHERE id = p_id FOR UPDATE;
  ELSIF p_kind = 'call' THEN
    SELECT status INTO v_was FROM call_requests WHERE id = p_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'There is no such request.' USING ERRCODE = 'P0002';
  END IF;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such request.' USING ERRCODE = 'P0002'; END IF;
  v_to := app.cms_consult_next_status(v_was);
  IF v_to IS NULL THEN RAISE EXCEPTION 'This request is %: there is no next step to send.', app.cms_consult_status_name(v_was) USING ERRCODE = '22023'; END IF;
  IF p_kind = 'consult' THEN
    UPDATE consult_requests SET status = v_to, status_changed_at = now(), status_changed_by = v_admin WHERE id = p_id;
    SELECT jsonb_build_object('ref', app.cms_ref(CASE r.service WHEN 'design' THEN 'INQ' WHEN 'scripts' THEN 'SCR' WHEN 'ai' THEN 'SVC' WHEN 'merchandise' THEN 'MER' ELSE 'ASK' END, r.id),
        'type', app.cms_consult_type(r.service), 'title', app.cms_consult_subject(r.service, r.production_name, r.details, r.message), 'chan', r.updates_via,
        'to', jsonb_build_object('id', r.user_id, 'name', r.contact_name, 'email', r.contact_email, 'phone', coalesce(r.contact_phone, u.phone)))
      INTO v_out FROM consult_requests r LEFT JOIN users u ON u.id = r.user_id WHERE r.id = p_id;
  ELSE
    -- A call the team has moved on has been looked at; a scheduled one is confirmed, which is what the person reads on Customer care.
    UPDATE call_requests SET status = v_to, handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin),
      decision = CASE WHEN v_to = 'scheduled' AND decision IS NULL THEN 'confirmed' ELSE decision END,
      decided_at = CASE WHEN v_to = 'scheduled' AND decision IS NULL THEN now() ELSE decided_at END,
      decided_by = CASE WHEN v_to = 'scheduled' AND decision IS NULL THEN v_admin ELSE decided_by END
    WHERE id = p_id;
    SELECT jsonb_build_object('ref', app.cms_ref('CALL', c.id), 'type', 'Call booking', 'title', c.topic || ' · ' || to_char(c.on_date, 'FMDD Mon') || ', ' || c.at_time,
        'chan', c.updates_via, 'to', jsonb_build_object('id', c.user_id, 'name', c.name, 'email', c.email, 'phone', u.phone))
      INTO v_out FROM call_requests c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = p_id;
  END IF;
  PERFORM app.cms_audit(v_admin, 'consult.update', CASE WHEN p_kind = 'call' THEN 'call_request' ELSE 'consult_request' END, p_id::text, NULL,
    jsonb_build_object('status', app.cms_consult_status_name(v_was)), jsonb_build_object('status', app.cms_consult_status_name(v_to)));
  RETURN v_out || jsonb_build_object('status', app.cms_consult_status_name(v_to));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_consult_close(p_kind text, p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_was text;
BEGIN
  IF p_kind = 'consult' THEN
    SELECT status INTO v_was FROM consult_requests WHERE id = p_id FOR UPDATE;
  ELSIF p_kind = 'call' THEN
    SELECT status INTO v_was FROM call_requests WHERE id = p_id FOR UPDATE;
  END IF;
  IF v_was IS NULL THEN RAISE EXCEPTION 'There is no such request.' USING ERRCODE = 'P0002'; END IF;
  IF v_was = 'closed' THEN RAISE EXCEPTION 'The request is already closed.' USING ERRCODE = '22023'; END IF;
  IF p_kind = 'consult' THEN
    UPDATE consult_requests SET status = 'closed', status_changed_at = now(), status_changed_by = v_admin WHERE id = p_id;
  ELSE
    UPDATE call_requests SET status = 'closed', handled_at = coalesce(handled_at, now()), handled_by = coalesce(handled_by, v_admin) WHERE id = p_id;
  END IF;
  PERFORM app.cms_audit(v_admin, 'consult.close', CASE WHEN p_kind = 'call' THEN 'call_request' ELSE 'consult_request' END, p_id::text, NULL,
    jsonb_build_object('status', app.cms_consult_status_name(v_was)), jsonb_build_object('status', 'Closed'));
END;
$$;--> statement-breakpoint
-- The support messages people sent from Customer care, kept on his Consult us page as their own tab: mark one handled.
CREATE OR REPLACE FUNCTION app.cms_care_handled(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads');
BEGIN
  PERFORM 1 FROM care_messages WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such message.' USING ERRCODE = 'P0002'; END IF;
  UPDATE care_messages SET handled_at = now(), handled_by = v_admin WHERE id = p_id AND handled_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'That message is already handled.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_audit(v_admin, 'care.handled', 'care_message', p_id::text, NULL, NULL, jsonb_build_object('handled', true));
END;
$$;--> statement-breakpoint

-- ── 15. his Proposals: read only ──
CREATE OR REPLACE FUNCTION app.cms_proposals() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Leads');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'ref', app.cms_ref('PO', p.id), 'title', 'Costume plan for ' || pr.title,
      'from', coalesce(nullif(btrim(u.display_name), ''), u.email), 'fromOrg', o.name,
      'to', coalesce(h.name, nullif(btrim(pr.production_house), ''), '-'), 'at', p.sent_at, 'viewedAt', p.viewed_at, 'decidedAt', p.decided_at,
      'status', CASE p.status WHEN 'accepted' THEN 'Accepted' WHEN 'declined' THEN 'Declined' ELSE CASE WHEN p.viewed_at IS NULL THEN 'Sent' ELSE 'Viewed' END END)
      ORDER BY p.sent_at DESC, p.id)
    FROM proposals p JOIN projects pr ON pr.id = p.project_id JOIN orgs o ON o.id = p.org_id JOIN users u ON u.id = p.created_by
    LEFT JOIN production_houses h ON h.id = coalesce(p.sent_to_house_id, pr.production_house_id)
    WHERE p.status <> 'draft'), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── 16. the sidebar's counts and the top bar's search: this group's share ──
CREATE OR REPLACE FUNCTION app.cms_counts_commerce() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object(
    'shop', (SELECT count(*) FROM cms_shop_products),
    'market', (SELECT count(*) FROM public_listings),
    'orders', (SELECT count(*) FROM cms_orders),
    'leads', (SELECT count(*) FROM cms_leads WHERE stage NOT IN ('won', 'lost')),
    'consult', (SELECT count(*) FROM consult_requests) + (SELECT count(*) FROM call_requests),
    'proposals', (SELECT count(*) FROM proposals WHERE status <> 'draft'),
    'approvals', (SELECT count(*) FROM public_listings WHERE review = 'pending' AND hidden_at IS NULL))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search_commerce(p_query text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(h), '[]'::jsonb) FROM (
    (SELECT jsonb_build_object('kind', 'Leads', 'page', 'leads', 'table', 'ld', 'id', l.id, 'title', l.name,
        'sub', coalesce(l.organisation, app.cms_lead_kind_name(l.kind))) h
     FROM cms_leads l WHERE l.name ILIKE app.cms_like(p_query) OR coalesce(l.organisation, '') ILIKE app.cms_like(p_query) ORDER BY l.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Shop', 'page', 'shop', 'table', 'sp', 'id', p.id, 'title', p.name, 'sub', b.name)
     FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id WHERE p.name ILIKE app.cms_like(p_query) ORDER BY p.created_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Marketplace', 'page', 'market', 'table', 'mk', 'id', pl.id, 'title', pl.title, 'sub', pl.poster_name)
     FROM public_listings pl WHERE pl.title ILIKE app.cms_like(p_query) ORDER BY pl.published_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Consult us', 'page', 'consult', 'table', 'cs', 'id', r.id,
        'title', coalesce(nullif(btrim(u.display_name), ''), u.email, r.contact_name), 'sub', app.cms_consult_type(r.service)) h
     FROM consult_requests r LEFT JOIN users u ON u.id = r.user_id
     WHERE coalesce(r.production_name, '') ILIKE app.cms_like(p_query) OR r.contact_name ILIKE app.cms_like(p_query)
        OR coalesce(u.display_name, '') ILIKE app.cms_like(p_query)
     ORDER BY r.created_at DESC LIMIT 3)
  ) x
$$;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.cms_counts_commerce(), app.cms_search_commerce(text), app.cms_product_json(uuid),
  app.cms_lead_from_consult(), app.cms_lead_from_call(), app.cms_lead_from_order() FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.market_review_on()', 'app.my_listing_reviews()', 'app.listing_viewed(uuid)', 'app.public_listing_viewed(uuid)',
    'app.shop_catalogue()', 'app.shop_place_order(uuid, integer, text, text, text)', 'app.shop_my_orders()',
    'app.cms_shop()', 'app.cms_shop_product_save(uuid, uuid, text, text, bigint, integer, text, text, text)', 'app.cms_shop_product_act(uuid, text)',
    'app.cms_brand_save(uuid, text, text, text)', 'app.cms_brand_act(uuid, text)',
    'app.cms_orders()', 'app.cms_order_recipient(uuid)', 'app.cms_order_act(uuid, text)',
    'app.cms_market()', 'app.cms_queue_listings()', 'app.cms_listing_act(uuid, text)', 'app.cms_set_listing_review(boolean)',
    'app.cms_leads()', 'app.cms_lead_stage(uuid, text)', 'app.cms_lead_edit(uuid, bigint, uuid, date, text, text)',
    'app.cms_lead_recipient(uuid)', 'app.cms_lead_messaged(uuid, text, integer, integer)',
    'app.cms_consult()', 'app.cms_consult_next(text, uuid)', 'app.cms_consult_close(text, uuid)', 'app.cms_care_handled(uuid)',
    'app.cms_proposals()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
