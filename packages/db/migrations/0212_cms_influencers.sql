-- ════════════════════════════════════════════════════════════════════════════
-- 0212 · SIR'S 14 DECEMBER INFLUENCERS (his Influencers group: Registered
--        influencers, Influencer scripts, Influencer coupons, Influencer
--        conversions — `VIEWS.infl`, `inscr`, `incp`, `incv`)
--
-- His file defines each of the four pages twice. The first definitions are
-- Coming soon cards; the later ones, which replace them in the page a browser
-- renders, are the full pages. This migration is what those pages write to:
--
--   1. cms_influencers and their channels: a creator the team works with, the
--      followers and engagement of each channel as the team typed them, and
--      the campaign they applied to with the fee they asked, which his page
--      approves or declines. There is no public sign-up for creators yet: the
--      team adds each one. Nothing here is counted by us from a platform.
--   2. cms_influencer_scripts: his placeholders, written and illustrated, kept
--      ready to send. A script with nothing written is a Placeholder; one with
--      words in it is Ready.
--   3. cms_influencer_briefs and their recipients: one row per Send, with the
--      payout options and terms as they were offered, and who it went to. The
--      email itself goes through the mail outbox and is recorded in Messaging
--      (cms_messages); WhatsApp is recorded there as not connected, as every
--      other WhatsApp message in the panel is.
--   4. cms_coupons and the influencers each is given to, each with the code
--      they share (his personal codes are CODE-NAME).
--   5. cms_coupon_orders: an order that carried a coupon, with the discount it
--      took. CHECKOUT DOES NOT TAKE A COUPON YET, so nothing writes a row here
--      today; when it does, it writes one row per order. Conversions and
--      commission are computed only from these rows and the orders they name:
--      nothing is estimated.
--   6. cms_influencer_payouts: his Mark paid, one row per payment.
--
-- WHO MAY: influencers, their scripts and briefs are his Leads module (growth
-- contacts); coupons, conversions and payouts are Commerce (money). Every
-- table is functions-only, like the rest of his panel.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 0. the audit log names what these pages change ──
ALTER TABLE "admin_audit" DROP CONSTRAINT "admin_audit_target_kind_valid";--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN (
  'org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure',
  'care_message','call_request','consult_request',
  -- 0164 onwards: what sir's panel changes.
  'admin','role','kyc','house','portfolio','gig','application','workshop','tailor_request','project','note_limit',
  'design','merch','component','size_chart','measurement','shop_product','brand','listing','order','lead','proposal',
  'menu_item','page','banner','notice','template','message','storage','integration','backup','plan',
  -- 0205 onwards: sir's 14 December pages.
  'script','team_member','invoice','catalog_item','catalog_category',
  -- 0212: his Influencers group.
  'influencer','influencer_script','coupon','commission_payout'));--> statement-breakpoint

-- ── 1. influencers ──
CREATE TABLE "cms_influencers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	-- His IN-8001: a reference a person can say on the phone, given by the database in the order they were added.
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 8001),
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"city" text,
	"country" text,
	"niche" text,
	-- How they asked to be paid: his four methods.
	"payout_method" text,
	"verified" boolean DEFAULT false NOT NULL,
	-- The campaign they applied to, the fee they asked per post, and his Approve / Decline. All four, or none.
	"app_campaign" text,
	"app_rate_paise" bigint,
	"app_status" text,
	"app_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_influencers_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "cms_influencers_email_shape" CHECK ("email" IS NOT NULL AND "email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200),
	CONSTRAINT "cms_influencers_phone_shape" CHECK ("phone" IS NULL OR "phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$'),
	CONSTRAINT "cms_influencers_place_usable" CHECK (("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
		AND ("country" IS NULL OR (btrim("country") <> '' AND length("country") <= 80))),
	CONSTRAINT "cms_influencers_niche_valid" CHECK ("niche" IS NULL OR "niche" IN ('Fashion', 'Costume history', 'Styling', 'Bridal and ethnic',
		'Streetwear', 'Behind the scenes', 'Thrift and upcycling', 'Film and OTT')),
	CONSTRAINT "cms_influencers_payout_valid" CHECK ("payout_method" IS NULL OR "payout_method" IN ('UPI', 'Bank transfer', 'PayPal', 'Wise')),
	-- An application is whole or absent. Each arm decides NULL with IS NULL / IS NOT NULL first.
	CONSTRAINT "cms_influencers_application_whole" CHECK (
		("app_campaign" IS NULL AND "app_rate_paise" IS NULL AND "app_status" IS NULL AND "app_at" IS NULL)
		OR ("app_campaign" IS NOT NULL AND btrim("app_campaign") <> '' AND length("app_campaign") <= 120
			AND "app_status" IS NOT NULL AND "app_status" IN ('pending', 'approved', 'declined')
			AND "app_at" IS NOT NULL
			AND ("app_rate_paise" IS NULL OR ("app_rate_paise" >= 0 AND "app_rate_paise" <= 1000000000))))
);--> statement-breakpoint
ALTER TABLE "cms_influencers" ADD CONSTRAINT "cms_influencers_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One person, one row: the address is who they are.
CREATE UNIQUE INDEX "cms_influencers_email_key" ON "cms_influencers" (lower("email"));--> statement-breakpoint
ALTER TABLE "cms_influencers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: an address is never an organisation's id.
CREATE POLICY "cms_influencers_functions_only" ON "cms_influencers" FOR SELECT USING ("email" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "cms_influencer_channels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"influencer_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"handle" text NOT NULL,
	-- As the team typed them from the creator's own page or media kit.
	"followers" integer NOT NULL,
	"engagement" numeric(4, 1) NOT NULL,
	CONSTRAINT "cms_influencer_channels_platform_valid" CHECK ("platform" IS NOT NULL AND "platform" IN ('Instagram', 'YouTube', 'Facebook', 'X', 'Pinterest')),
	CONSTRAINT "cms_influencer_channels_handle_usable" CHECK ("handle" IS NOT NULL AND btrim("handle") <> '' AND length("handle") <= 100),
	CONSTRAINT "cms_influencer_channels_followers_range" CHECK ("followers" IS NOT NULL AND "followers" >= 0 AND "followers" <= 2000000000),
	CONSTRAINT "cms_influencer_channels_engagement_range" CHECK ("engagement" IS NOT NULL AND "engagement" >= 0 AND "engagement" <= 100)
);--> statement-breakpoint
ALTER TABLE "cms_influencer_channels" ADD CONSTRAINT "cms_influencer_channels_influencer_fk" FOREIGN KEY ("influencer_id") REFERENCES "cms_influencers"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_influencer_channels_one_each" ON "cms_influencer_channels" ("influencer_id", "platform");--> statement-breakpoint
ALTER TABLE "cms_influencer_channels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencer_channels" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_influencer_channels_functions_only" ON "cms_influencer_channels" FOR SELECT USING ("platform" = app.current_org()::text);--> statement-breakpoint

-- ── 2. scripts ──
CREATE TABLE "cms_influencer_scripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"campaign" text,
	-- His "What they make".
	"format" text NOT NULL,
	"post_by" date,
	-- Plain text; paragraphs are blank lines. Empty is his Placeholder.
	"body" text DEFAULT '' NOT NULL,
	-- His reference pictures: [{"sha": <cms_images sha>, "caption": text}].
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_influencer_scripts_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "cms_influencer_scripts_campaign_usable" CHECK ("campaign" IS NULL OR (btrim("campaign") <> '' AND length("campaign") <= 120)),
	CONSTRAINT "cms_influencer_scripts_format_valid" CHECK ("format" IS NOT NULL AND "format" IN ('Instagram reel', 'YouTube video', 'Story set', 'Static post', 'Blog or article')),
	CONSTRAINT "cms_influencer_scripts_body_bounded" CHECK ("body" IS NOT NULL AND length("body") <= 20000),
	CONSTRAINT "cms_influencer_scripts_images_list" CHECK ("images" IS NOT NULL AND jsonb_typeof("images") = 'array' AND jsonb_array_length("images") <= 12)
);--> statement-breakpoint
ALTER TABLE "cms_influencer_scripts" ADD CONSTRAINT "cms_influencer_scripts_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_influencer_scripts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencer_scripts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_influencer_scripts_functions_only" ON "cms_influencer_scripts" FOR SELECT USING ("format" = app.current_org()::text);--> statement-breakpoint

-- ── 3. briefs: what was sent, to whom ──
CREATE TABLE "cms_influencer_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	-- The scripts sent, and their titles as they were then (a script can be renamed or deleted later).
	"script_ids" uuid[] NOT NULL,
	"scripts" text NOT NULL,
	-- His payout options and terms, as offered: one line each.
	"payout" text NOT NULL,
	"terms" text NOT NULL,
	"coupon_code" text,
	"whatsapp" boolean NOT NULL,
	-- The mail the first person received, for his View mail.
	"sample" text NOT NULL,
	"sent_by" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_influencer_briefs_subject_usable" CHECK ("subject" IS NOT NULL AND btrim("subject") <> '' AND length("subject") <= 300),
	CONSTRAINT "cms_influencer_briefs_text_bounded" CHECK ("message" IS NOT NULL AND length("message") <= 5000
		AND "scripts" IS NOT NULL AND length("scripts") <= 2000 AND "payout" IS NOT NULL AND btrim("payout") <> '' AND length("payout") <= 1000
		AND "terms" IS NOT NULL AND btrim("terms") <> '' AND length("terms") <= 200 AND "sample" IS NOT NULL AND length("sample") <= 100000),
	CONSTRAINT "cms_influencer_briefs_has_scripts" CHECK ("script_ids" IS NOT NULL AND cardinality("script_ids") >= 1 AND cardinality("script_ids") <= 20)
);--> statement-breakpoint
ALTER TABLE "cms_influencer_briefs" ADD CONSTRAINT "cms_influencer_briefs_sent_by_fk" FOREIGN KEY ("sent_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_influencer_briefs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencer_briefs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_influencer_briefs_functions_only" ON "cms_influencer_briefs" FOR SELECT USING ("subject" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "cms_influencer_brief_recipients" (
	"brief_id" uuid NOT NULL,
	"influencer_id" uuid NOT NULL,
	-- The address it went to, as it was then.
	"email" text NOT NULL,
	CONSTRAINT "cms_influencer_brief_recipients_pk" PRIMARY KEY ("brief_id", "influencer_id")
);--> statement-breakpoint
ALTER TABLE "cms_influencer_brief_recipients" ADD CONSTRAINT "cms_influencer_brief_recipients_brief_fk" FOREIGN KEY ("brief_id") REFERENCES "cms_influencer_briefs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_influencer_brief_recipients" ADD CONSTRAINT "cms_influencer_brief_recipients_influencer_fk" FOREIGN KEY ("influencer_id") REFERENCES "cms_influencers"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "cms_influencer_brief_recipients_influencer" ON "cms_influencer_brief_recipients" ("influencer_id");--> statement-breakpoint
ALTER TABLE "cms_influencer_brief_recipients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencer_brief_recipients" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_influencer_brief_recipients_functions_only" ON "cms_influencer_brief_recipients" FOR SELECT USING ("email" = app.current_org()::text);--> statement-breakpoint

-- ── 4. coupons ──
CREATE TABLE "cms_coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	-- His "Name (only you see this)".
	"name" text NOT NULL,
	-- pct: value is percent off; flat: value is rupees off.
	"kind" text NOT NULL,
	"value" integer NOT NULL,
	-- Rupees; 0 is no minimum. Uses: 0 is no limit.
	"min_order" integer DEFAULT 0 NOT NULL,
	"use_limit" integer DEFAULT 0 NOT NULL,
	"scope" text NOT NULL,
	"commission_pct" numeric(4, 1) NOT NULL,
	"personal" boolean DEFAULT false NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- His rule: 3 to 20 capital letters, digits, - or _.
	CONSTRAINT "cms_coupons_code_shape" CHECK ("code" IS NOT NULL AND "code" ~ '^[A-Z0-9_-]{3,20}$'),
	CONSTRAINT "cms_coupons_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "cms_coupons_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('pct', 'flat')),
	CONSTRAINT "cms_coupons_value_range" CHECK ("kind" IS NOT NULL AND "value" IS NOT NULL
		AND (("kind" = 'pct' AND "value" >= 1 AND "value" <= 100) OR ("kind" = 'flat' AND "value" >= 1 AND "value" <= 10000000))),
	CONSTRAINT "cms_coupons_limits_range" CHECK ("min_order" IS NOT NULL AND "min_order" >= 0 AND "min_order" <= 10000000
		AND "use_limit" IS NOT NULL AND "use_limit" >= 0 AND "use_limit" <= 10000000),
	CONSTRAINT "cms_coupons_scope_valid" CHECK ("scope" IS NOT NULL AND "scope" IN ('All purchases', 'Pro plan', 'Studio plan', 'Shop', 'Design Studio', 'Made to measure')),
	CONSTRAINT "cms_coupons_commission_range" CHECK ("commission_pct" IS NOT NULL AND "commission_pct" >= 0 AND "commission_pct" <= 100),
	CONSTRAINT "cms_coupons_ends_after_start" CHECK ("starts_at" IS NOT NULL AND "ends_at" IS NOT NULL AND "ends_at" > "starts_at")
);--> statement-breakpoint
ALTER TABLE "cms_coupons" ADD CONSTRAINT "cms_coupons_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_coupons_code_key" ON "cms_coupons" ("code");--> statement-breakpoint
ALTER TABLE "cms_coupons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_coupons" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_coupons_functions_only" ON "cms_coupons" FOR SELECT USING ("code" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "cms_coupon_influencers" (
	"coupon_id" uuid NOT NULL,
	"influencer_id" uuid NOT NULL,
	-- The code this person shares: the coupon's, or with personal codes their own (CODE-NAME).
	"code" text NOT NULL,
	CONSTRAINT "cms_coupon_influencers_pk" PRIMARY KEY ("coupon_id", "influencer_id"),
	CONSTRAINT "cms_coupon_influencers_code_shape" CHECK ("code" IS NOT NULL AND "code" ~ '^[A-Z0-9_-]{3,40}$')
);--> statement-breakpoint
ALTER TABLE "cms_coupon_influencers" ADD CONSTRAINT "cms_coupon_influencers_coupon_fk" FOREIGN KEY ("coupon_id") REFERENCES "cms_coupons"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_coupon_influencers" ADD CONSTRAINT "cms_coupon_influencers_influencer_fk" FOREIGN KEY ("influencer_id") REFERENCES "cms_influencers"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_coupon_influencers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_coupon_influencers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_coupon_influencers_functions_only" ON "cms_coupon_influencers" FOR SELECT USING ("code" = app.current_org()::text);--> statement-breakpoint

-- ── 5. an order that carried a coupon ──
CREATE TABLE "cms_coupon_orders" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"coupon_id" uuid NOT NULL,
	-- Whose code it was. NULL when the code is shared by several people: then no one person earns on it.
	"influencer_id" uuid,
	"code" text NOT NULL,
	-- What the coupon took off; the order's amount is what was paid.
	"discount_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_coupon_orders_code_shape" CHECK ("code" IS NOT NULL AND "code" ~ '^[A-Z0-9_-]{3,40}$'),
	CONSTRAINT "cms_coupon_orders_discount_range" CHECK ("discount_minor" IS NOT NULL AND "discount_minor" >= 0 AND "discount_minor" <= 1000000000000)
);--> statement-breakpoint
ALTER TABLE "cms_coupon_orders" ADD CONSTRAINT "cms_coupon_orders_order_fk" FOREIGN KEY ("order_id") REFERENCES "cms_orders"("id") ON DELETE cascade;--> statement-breakpoint
-- A coupon on an order is kept: the page says to pause it instead.
ALTER TABLE "cms_coupon_orders" ADD CONSTRAINT "cms_coupon_orders_coupon_fk" FOREIGN KEY ("coupon_id") REFERENCES "cms_coupons"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_coupon_orders" ADD CONSTRAINT "cms_coupon_orders_influencer_fk" FOREIGN KEY ("influencer_id") REFERENCES "cms_influencers"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "cms_coupon_orders_coupon" ON "cms_coupon_orders" ("coupon_id");--> statement-breakpoint
ALTER TABLE "cms_coupon_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_coupon_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_coupon_orders_functions_only" ON "cms_coupon_orders" FOR SELECT USING ("code" = app.current_org()::text);--> statement-breakpoint

-- ── 6. commission paid ──
CREATE TABLE "cms_influencer_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"influencer_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	-- How it was paid: the method they chose, or NULL when they chose none.
	"method" text,
	"paid_by" uuid,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_influencer_payouts_amount_range" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" > 0 AND "amount_minor" <= 1000000000000),
	CONSTRAINT "cms_influencer_payouts_method_valid" CHECK ("method" IS NULL OR "method" IN ('UPI', 'Bank transfer', 'PayPal', 'Wise'))
);--> statement-breakpoint
-- A payment is a record of money: the person it was paid to is kept while it exists.
ALTER TABLE "cms_influencer_payouts" ADD CONSTRAINT "cms_influencer_payouts_influencer_fk" FOREIGN KEY ("influencer_id") REFERENCES "cms_influencers"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_influencer_payouts" ADD CONSTRAINT "cms_influencer_payouts_paid_by_fk" FOREIGN KEY ("paid_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cms_influencer_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_influencer_payouts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cms_influencer_payouts_functions_only" ON "cms_influencer_payouts" FOR SELECT USING ("method" = app.current_org()::text);--> statement-breakpoint

-- ════════════════════════════════════════════════════════════════════════════
-- FUNCTIONS
-- ════════════════════════════════════════════════════════════════════════════

-- One influencer as his card reads it. Followers are the sum of the channels; engagement is weighted by followers.
CREATE OR REPLACE FUNCTION app.cms_influencer_json(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', i.id, 'ref', 'IN-' || i.num, 'name', i.name, 'email', i.email, 'phone', i.phone,
    'city', i.city, 'country', i.country, 'niche', i.niche, 'payout', i.payout_method, 'verified', i.verified, 'joined', i.created_at,
    'channels', coalesce((SELECT jsonb_agg(jsonb_build_object('platform', c.platform, 'handle', c.handle, 'followers', c.followers, 'er', c.engagement)
        ORDER BY array_position(ARRAY['Instagram','YouTube','Facebook','X','Pinterest'], c.platform))
      FROM cms_influencer_channels c WHERE c.influencer_id = i.id), '[]'::jsonb),
    'followers', coalesce((SELECT sum(c.followers) FROM cms_influencer_channels c WHERE c.influencer_id = i.id), 0),
    'er', (SELECT CASE WHEN sum(c.followers) > 0 THEN round(sum(c.engagement * c.followers) / sum(c.followers), 1) END
      FROM cms_influencer_channels c WHERE c.influencer_id = i.id),
    'applied', CASE WHEN i.app_campaign IS NULL THEN NULL ELSE jsonb_build_object('campaign', i.app_campaign,
      'rate', CASE WHEN i.app_rate_paise IS NULL THEN NULL ELSE i.app_rate_paise / 100.0 END, 'status', i.app_status, 'at', i.app_at) END,
    'briefs', coalesce((SELECT jsonb_agg(jsonb_build_object('subject', b.subject, 'scripts', b.scripts, 'pay', b.payout, 'at', b.sent_at) ORDER BY b.sent_at DESC)
      FROM cms_influencer_brief_recipients r JOIN cms_influencer_briefs b ON b.id = r.brief_id WHERE r.influencer_id = i.id), '[]'::jsonb))
  FROM cms_influencers i WHERE i.id = p_id
$$;--> statement-breakpoint

-- His Registered influencers page: every influencer, newest first, and every brief sent.
CREATE OR REPLACE FUNCTION app.cms_influencers() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads');
BEGIN
  RETURN jsonb_build_object(
    'influencers', coalesce((SELECT jsonb_agg(app.cms_influencer_json(i.id) ORDER BY i.created_at DESC, i.id) FROM cms_influencers i), '[]'::jsonb),
    'briefs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'at', b.sent_at, 'subject', b.subject, 'scripts', b.scripts,
        'count', (SELECT count(*) FROM cms_influencer_brief_recipients r WHERE r.brief_id = b.id),
        'pay', b.payout || ' · ' || b.terms || coalesce(' · coupon ' || b.coupon_code, '') || CASE WHEN b.whatsapp THEN ' · WhatsApp' ELSE '' END,
        'sample', b.sample) ORDER BY b.sent_at DESC, b.id) FROM cms_influencer_briefs b), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- Add (p_id NULL) or edit an influencer, with their channels and any application. Returns the id.
-- p: {name, email, phone, city, country, niche, payout, verified, channels: [{platform, handle, followers, er}],
--     application: null | {campaign, ratePaise}}. An application whose campaign is unchanged keeps its status and time.
CREATE OR REPLACE FUNCTION app.cms_influencer_save(p_id uuid, p jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_id uuid; v_was cms_influencers; v_app jsonb := p->'application';
  v_campaign text; v_rate bigint; v_ch jsonb; v_before jsonb;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023'; END IF;
  IF nullif(btrim(coalesce(p->>'name', '')), '') IS NULL THEN RAISE EXCEPTION 'Give their name.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p->>'email', '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Give an email address the brief can go to.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p->'channels', '[]'::jsonb)) <> 'array' THEN RAISE EXCEPTION 'Channels are a list.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM cms_influencers WHERE lower(email) = lower(btrim(p->>'email')) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Another influencer already has that email address.' USING ERRCODE = '23514';
  END IF;
  IF v_app IS NOT NULL AND jsonb_typeof(v_app) = 'object' THEN
    v_campaign := nullif(btrim(coalesce(v_app->>'campaign', '')), '');
    IF v_campaign IS NULL THEN RAISE EXCEPTION 'Say which campaign they applied to.' USING ERRCODE = '22023'; END IF;
    v_rate := CASE WHEN jsonb_typeof(v_app->'ratePaise') = 'number' THEN (v_app->>'ratePaise')::bigint END;
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO cms_influencers (name, email, phone, city, country, niche, payout_method, verified, app_campaign, app_rate_paise, app_status, app_at, created_by)
    VALUES (btrim(p->>'name'), btrim(p->>'email'), nullif(btrim(coalesce(p->>'phone', '')), ''), nullif(btrim(coalesce(p->>'city', '')), ''),
      nullif(btrim(coalesce(p->>'country', '')), ''), nullif(p->>'niche', ''), nullif(p->>'payout', ''), coalesce((p->>'verified')::boolean, false),
      v_campaign, v_rate, CASE WHEN v_campaign IS NOT NULL THEN 'pending' END, CASE WHEN v_campaign IS NOT NULL THEN now() END, v_admin)
    RETURNING id INTO v_id;
  ELSE
    SELECT * INTO v_was FROM cms_influencers WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'There is no such influencer.' USING ERRCODE = 'P0002'; END IF;
    v_before := app.cms_influencer_json(p_id);
    UPDATE cms_influencers SET name = btrim(p->>'name'), email = btrim(p->>'email'), phone = nullif(btrim(coalesce(p->>'phone', '')), ''),
      city = nullif(btrim(coalesce(p->>'city', '')), ''), country = nullif(btrim(coalesce(p->>'country', '')), ''),
      niche = nullif(p->>'niche', ''), payout_method = nullif(p->>'payout', ''), verified = coalesce((p->>'verified')::boolean, false),
      app_campaign = v_campaign, app_rate_paise = v_rate,
      app_status = CASE WHEN v_campaign IS NULL THEN NULL WHEN v_campaign = v_was.app_campaign THEN v_was.app_status ELSE 'pending' END,
      app_at = CASE WHEN v_campaign IS NULL THEN NULL WHEN v_campaign = v_was.app_campaign THEN v_was.app_at ELSE now() END,
      updated_at = now()
    WHERE id = p_id;
    v_id := p_id;
    DELETE FROM cms_influencer_channels WHERE influencer_id = v_id;
  END IF;
  FOR v_ch IN SELECT value FROM jsonb_array_elements(coalesce(p->'channels', '[]'::jsonb)) LOOP
    IF jsonb_typeof(v_ch->'followers') IS DISTINCT FROM 'number' OR jsonb_typeof(v_ch->'er') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Each channel needs its followers and engagement.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO cms_influencer_channels (influencer_id, platform, handle, followers, engagement)
    VALUES (v_id, v_ch->>'platform', btrim(coalesce(v_ch->>'handle', '')), (v_ch->>'followers')::numeric::integer, (v_ch->>'er')::numeric);
  END LOOP;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_id IS NULL THEN 'influencer.add' ELSE 'influencer.edit' END, 'influencer', v_id::text, NULL,
    v_before, app.cms_influencer_json(v_id));
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Each channel once: that one is listed twice.' USING ERRCODE = '23514';
END;
$$;--> statement-breakpoint

-- His Approve and Decline, on an application that is waiting.
CREATE OR REPLACE FUNCTION app.cms_influencer_decide(p_id uuid, p_status text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_was text; v_name text;
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('approved', 'declined') THEN RAISE EXCEPTION 'Approve or decline.' USING ERRCODE = '22023'; END IF;
  SELECT app_status, name INTO v_was, v_name FROM cms_influencers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such influencer.' USING ERRCODE = 'P0002'; END IF;
  IF v_was IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Only an application that is waiting can be decided.' USING ERRCODE = '22023'; END IF;
  UPDATE cms_influencers SET app_status = p_status, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'influencer.' || CASE p_status WHEN 'approved' THEN 'approve' ELSE 'decline' END, 'influencer', p_id::text, NULL,
    jsonb_build_object('name', v_name, 'status', v_was), jsonb_build_object('name', v_name, 'status', p_status));
END;
$$;--> statement-breakpoint

-- His Influencer scripts: every script, newest first, with how many people each has been sent to.
CREATE OR REPLACE FUNCTION app.cms_influencer_scripts() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads');
BEGIN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'campaign', s.campaign, 'format', s.format,
      'postBy', s.post_by, 'body', s.body, 'images', s.images, 'updated', s.updated_at,
      'status', CASE WHEN btrim(s.body) <> '' THEN 'Ready' ELSE 'Placeholder' END,
      'sent', (SELECT count(*) FROM cms_influencer_briefs b JOIN cms_influencer_brief_recipients r ON r.brief_id = b.id WHERE s.id = ANY (b.script_ids)))
    ORDER BY s.updated_at DESC, s.id) FROM cms_influencer_scripts s), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- Write a script (p_id NULL for a new one). p: {title, campaign, format, postBy, body, images: [{sha, caption}]}.
CREATE OR REPLACE FUNCTION app.cms_influencer_script_save(p_id uuid, p jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_id uuid; v_images jsonb := coalesce(p->'images', '[]'::jsonb); v_title text;
BEGIN
  v_title := nullif(btrim(coalesce(p->>'title', '')), '');
  IF v_title IS NULL THEN RAISE EXCEPTION 'Give the script a name.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(v_images) <> 'array' OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_images) e
      WHERE coalesce(e->>'sha', '') !~ '^[0-9a-f]{64}$' OR NOT EXISTS (SELECT 1 FROM cms_images m WHERE m.sha256 = e->>'sha')) THEN
    RAISE EXCEPTION 'A reference picture was not uploaded.' USING ERRCODE = '22023';
  END IF;
  -- Keep only the two fields a picture has.
  v_images := coalesce((SELECT jsonb_agg(jsonb_build_object('sha', e->>'sha', 'caption', left(coalesce(e->>'caption', ''), 120)) ORDER BY o)
    FROM jsonb_array_elements(v_images) WITH ORDINALITY AS t(e, o)), '[]'::jsonb);
  IF p_id IS NULL THEN
    INSERT INTO cms_influencer_scripts (title, campaign, format, post_by, body, images, created_by)
    VALUES (v_title, nullif(btrim(coalesce(p->>'campaign', '')), ''), p->>'format', nullif(p->>'postBy', '')::date, coalesce(p->>'body', ''), v_images, v_admin)
    RETURNING id INTO v_id;
  ELSE
    UPDATE cms_influencer_scripts SET title = v_title, campaign = nullif(btrim(coalesce(p->>'campaign', '')), ''), format = p->>'format',
      post_by = nullif(p->>'postBy', '')::date, body = coalesce(p->>'body', ''), images = v_images, updated_at = now()
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'There is no such script.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_id IS NULL THEN 'influencer_script.add' ELSE 'influencer_script.edit' END, 'influencer_script', v_id::text, NULL,
    NULL, jsonb_build_object('title', v_title));
  RETURN v_id;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
  RAISE EXCEPTION 'Post by is a date.' USING ERRCODE = '22023';
END;
$$;--> statement-breakpoint

-- His Copy: the same script, "(copy)" after its name, never sent.
CREATE OR REPLACE FUNCTION app.cms_influencer_script_copy(p_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_id uuid;
BEGIN
  INSERT INTO cms_influencer_scripts (title, campaign, format, post_by, body, images, created_by)
  SELECT left(s.title || ' (copy)', 120), s.campaign, s.format, s.post_by, s.body, s.images, v_admin FROM cms_influencer_scripts s WHERE s.id = p_id
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'There is no such script.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'influencer_script.copy', 'influencer_script', v_id::text, NULL, jsonb_build_object('from', p_id), NULL);
  RETURN v_id;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_influencer_script_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_title text;
BEGIN
  DELETE FROM cms_influencer_scripts WHERE id = p_id RETURNING title INTO v_title;
  IF v_title IS NULL THEN RAISE EXCEPTION 'There is no such script.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'influencer_script.delete', 'influencer_script', p_id::text, NULL, jsonb_build_object('title', v_title), NULL);
END;
$$;--> statement-breakpoint

-- What a Send needs to write its mail: the scripts, the people (in the order given) and, with a coupon, the coupon and
-- each person's own code. With p_give it also gives the coupon to each of them, as his Send does, so the code in each
-- mail is the code they hold; without it (his Preview mail) nothing is written. Refuses a script or person that is gone.
CREATE OR REPLACE FUNCTION app.cms_influencer_brief_prepare(p_scripts uuid[], p_people uuid[], p_coupon uuid, p_give boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_coupon jsonb;
BEGIN
  IF coalesce(cardinality(p_scripts), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one script.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_people), 0) = 0 THEN RAISE EXCEPTION 'Pick at least one influencer.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM cms_influencer_scripts WHERE id = ANY (p_scripts)) <> (SELECT count(DISTINCT x) FROM unnest(p_scripts) x) THEN
    RAISE EXCEPTION 'A script you picked has been deleted.' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT count(*) FROM cms_influencers WHERE id = ANY (p_people)) <> (SELECT count(DISTINCT x) FROM unnest(p_people) x) THEN
    RAISE EXCEPTION 'An influencer you picked is no longer listed.' USING ERRCODE = 'P0002';
  END IF;
  IF p_coupon IS NOT NULL THEN
    SELECT jsonb_build_object('id', c.id, 'code', c.code, 'kind', c.kind, 'value', c.value, 'min', c.min_order, 'scope', c.scope,
        'start', c.starts_at, 'end', c.ends_at) INTO v_coupon FROM cms_coupons c WHERE c.id = p_coupon;
    IF v_coupon IS NULL THEN RAISE EXCEPTION 'That coupon has been deleted.' USING ERRCODE = 'P0002'; END IF;
    IF p_give THEN PERFORM app.cms_coupon_give(p_coupon, p_people); END IF;
  END IF;
  RETURN jsonb_build_object('coupon', v_coupon,
    'scripts', (SELECT jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'campaign', s.campaign, 'format', s.format, 'postBy', s.post_by,
        'body', s.body, 'images', s.images) ORDER BY array_position(p_scripts, s.id)) FROM cms_influencer_scripts s WHERE s.id = ANY (p_scripts)),
    'people', (SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'email', i.email, 'phone', i.phone, 'payout', i.payout_method,
        'couponCode', CASE WHEN p_coupon IS NULL THEN NULL
          ELSE coalesce((SELECT ci.code FROM cms_coupon_influencers ci WHERE ci.coupon_id = p_coupon AND ci.influencer_id = i.id),
            app.cms_coupon_code_for(p_coupon, i.id)) END)
        ORDER BY array_position(p_people, i.id)) FROM cms_influencers i WHERE i.id = ANY (p_people)));
END;
$$;--> statement-breakpoint

-- One Send, after app.cms_influencer_brief_prepare(…, true): the brief and who it went to. Returns the brief's id.
-- The API queues the mails and records the messages in the same transaction.
CREATE OR REPLACE FUNCTION app.cms_influencer_brief_record(p_subject text, p_message text, p_scripts uuid[], p_people uuid[],
  p_payout text, p_terms text, p_coupon uuid, p_whatsapp boolean, p_sample text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Leads'); v_id uuid; v_code text; v_titles text;
BEGIN
  IF nullif(btrim(coalesce(p_subject, '')), '') IS NULL THEN RAISE EXCEPTION 'Add a subject.' USING ERRCODE = '22023'; END IF;
  IF nullif(btrim(coalesce(p_payout, '')), '') IS NULL THEN RAISE EXCEPTION 'Choose at least one payout option.' USING ERRCODE = '22023'; END IF;
  IF coalesce(cardinality(p_people), 0) = 0 OR (SELECT count(*) FROM cms_influencers WHERE id = ANY (p_people)) <> (SELECT count(DISTINCT x) FROM unnest(p_people) x) THEN
    RAISE EXCEPTION 'An influencer you picked is no longer listed.' USING ERRCODE = 'P0002';
  END IF;
  SELECT string_agg(s.title, ', ' ORDER BY array_position(p_scripts, s.id)) INTO v_titles FROM cms_influencer_scripts s WHERE s.id = ANY (p_scripts);
  IF v_titles IS NULL THEN RAISE EXCEPTION 'Pick at least one script.' USING ERRCODE = '22023'; END IF;
  IF p_coupon IS NOT NULL THEN SELECT code INTO v_code FROM cms_coupons WHERE id = p_coupon; END IF;
  INSERT INTO cms_influencer_briefs (subject, message, script_ids, scripts, payout, terms, coupon_code, whatsapp, sample, sent_by)
  VALUES (btrim(p_subject), coalesce(p_message, ''), p_scripts, left(v_titles, 2000), p_payout, p_terms, v_code, coalesce(p_whatsapp, false), p_sample, v_admin)
  RETURNING id INTO v_id;
  INSERT INTO cms_influencer_brief_recipients (brief_id, influencer_id, email)
  SELECT v_id, i.id, i.email FROM cms_influencers i WHERE i.id = ANY (p_people);
  PERFORM app.cms_audit(v_admin, 'message.influencer_brief', 'message', v_id::text, NULL, NULL,
    jsonb_build_object('subject', btrim(p_subject), 'scripts', v_titles, 'people', cardinality(p_people), 'coupon', v_code));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- ── coupons ──

-- His status words. A paused coupon is Paused whatever its dates.
CREATE OR REPLACE FUNCTION app.cms_coupon_status(p_paused boolean, p_starts timestamptz, p_ends timestamptz) RETURNS text
  LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN p_paused THEN 'Paused' WHEN now() < p_starts THEN 'Scheduled' WHEN now() > p_ends THEN 'Expired' ELSE 'Active' END
$$;--> statement-breakpoint

-- The code one person shares: his CODE-FIRSTNAME for personal codes, with their reference number when two would match.
CREATE OR REPLACE FUNCTION app.cms_coupon_code_for(p_coupon uuid, p_influencer uuid) RETURNS text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE c cms_coupons; v_first text; v_code text; v_num integer;
BEGIN
  SELECT * INTO c FROM cms_coupons WHERE id = p_coupon;
  IF NOT c.personal THEN RETURN c.code; END IF;
  SELECT upper(regexp_replace(split_part(btrim(name), ' ', 1), '[^A-Za-z]', '', 'g')), num INTO v_first, v_num FROM cms_influencers WHERE id = p_influencer;
  v_code := c.code || '-' || CASE WHEN v_first = '' THEN v_num::text ELSE left(v_first, 12) END;
  IF EXISTS (SELECT 1 FROM cms_coupon_influencers WHERE coupon_id = p_coupon AND code = v_code AND influencer_id <> p_influencer) THEN
    v_code := v_code || '-' || v_num;
  END IF;
  RETURN v_code;
END;
$$;--> statement-breakpoint

-- Give a coupon to people (adds; never takes it from anyone).
CREATE OR REPLACE FUNCTION app.cms_coupon_give(p_coupon uuid, p_people uuid[]) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_person uuid;
BEGIN
  FOREACH v_person IN ARRAY coalesce(p_people, '{}'::uuid[]) LOOP
    IF NOT EXISTS (SELECT 1 FROM cms_coupon_influencers WHERE coupon_id = p_coupon AND influencer_id = v_person) THEN
      INSERT INTO cms_coupon_influencers (coupon_id, influencer_id, code) VALUES (p_coupon, v_person, app.cms_coupon_code_for(p_coupon, v_person));
    END IF;
  END LOOP;
END;
$$;--> statement-breakpoint

-- One conversion: an order that carried a coupon, priced from the order. Pending, Confirmed (paid, shipped or
-- delivered) or Refunded; a failed payment is not a sale. Commission is on what was paid, at the coupon's rate,
-- for one person's code only, and nothing on a refund.
CREATE OR REPLACE VIEW app.cms_coupon_conversions AS
  SELECT co.order_id, o.num, o.created_at AS at, co.coupon_id, c.code AS coupon, co.code, co.influencer_id, i.name AS influencer,
    o.items, o.amount_minor + co.discount_minor AS gross_minor, co.discount_minor, o.amount_minor AS net_minor,
    CASE o.status WHEN 'pending' THEN 'Pending' WHEN 'refunded' THEN 'Refunded' ELSE 'Confirmed' END AS status,
    CASE WHEN co.influencer_id IS NULL OR o.status = 'refunded' THEN 0 ELSE round(o.amount_minor * c.commission_pct / 100)::bigint END AS commission_minor
  FROM cms_coupon_orders co
  JOIN cms_orders o ON o.id = co.order_id
  JOIN cms_coupons c ON c.id = co.coupon_id
  LEFT JOIN cms_influencers i ON i.id = co.influencer_id
  WHERE o.status <> 'failed';--> statement-breakpoint
REVOKE ALL ON app.cms_coupon_conversions FROM PUBLIC;--> statement-breakpoint

-- His Influencer coupons page.
CREATE OR REPLACE FUNCTION app.cms_coupons() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce');
BEGIN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'kind', c.kind, 'value', c.value,
      'min', c.min_order, 'limit', c.use_limit, 'scope', c.scope, 'comm', c.commission_pct, 'personal', c.personal, 'paused', c.paused,
      'start', c.starts_at, 'end', c.ends_at, 'status', app.cms_coupon_status(c.paused, c.starts_at, c.ends_at),
      'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'code', ci.code) ORDER BY i.name, i.id)
        FROM cms_coupon_influencers ci JOIN cms_influencers i ON i.id = ci.influencer_id WHERE ci.coupon_id = c.id), '[]'::jsonb),
      'used', (SELECT count(*) FROM app.cms_coupon_conversions v WHERE v.coupon_id = c.id AND v.status <> 'Refunded'))
    ORDER BY c.created_at DESC, c.id) FROM cms_coupons c), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- New (p_id NULL) or edit. p: {code, name, kind, value, min, limit, scope, comm, personal, start, end, people: [uuid]}.
-- The people given it are exactly those listed; a person who leaves the list keeps no code.
CREATE OR REPLACE FUNCTION app.cms_coupon_save(p_id uuid, p jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_id uuid; v_code text := upper(btrim(coalesce(p->>'code', ''))); v_people uuid[];
  v_start timestamptz; v_end timestamptz; v_value integer;
BEGIN
  IF v_code !~ '^[A-Z0-9_-]{3,20}$' THEN RAISE EXCEPTION 'Code needs 3 to 20 letters, numbers, - or _.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM cms_coupons WHERE code = v_code AND id IS DISTINCT FROM p_id) THEN RAISE EXCEPTION 'That code is already used.' USING ERRCODE = '23514'; END IF;
  v_value := CASE WHEN jsonb_typeof(p->'value') = 'number' THEN (p->>'value')::numeric::integer END;
  IF v_value IS NULL OR v_value < 1 OR (p->>'kind' = 'pct' AND v_value > 100) OR v_value > 10000000 THEN
    RAISE EXCEPTION 'Check the discount value.' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_start := (p->>'start')::timestamptz; v_end := (p->>'end')::timestamptz;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN
    RAISE EXCEPTION 'Give when it starts and ends.' USING ERRCODE = '22023';
  END;
  IF v_start IS NULL OR v_end IS NULL OR v_end <= v_start THEN RAISE EXCEPTION 'The end time must be after the start.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(x::uuid), '{}') INTO v_people FROM jsonb_array_elements_text(coalesce(p->'people', '[]'::jsonb)) x;
  IF (SELECT count(*) FROM cms_influencers WHERE id = ANY (v_people)) <> (SELECT count(DISTINCT x) FROM unnest(v_people) x) THEN
    RAISE EXCEPTION 'An influencer you picked is no longer listed.' USING ERRCODE = 'P0002';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO cms_coupons (code, name, kind, value, min_order, use_limit, scope, commission_pct, personal, starts_at, ends_at, created_by)
    VALUES (v_code, coalesce(nullif(btrim(coalesce(p->>'name', '')), ''), v_code), p->>'kind', v_value,
      coalesce((p->>'min')::numeric::integer, 0), coalesce((p->>'limit')::numeric::integer, 0), p->>'scope',
      coalesce((p->>'comm')::numeric, 0), coalesce((p->>'personal')::boolean, false), v_start, v_end, v_admin)
    RETURNING id INTO v_id;
  ELSE
    UPDATE cms_coupons SET code = v_code, name = coalesce(nullif(btrim(coalesce(p->>'name', '')), ''), v_code), kind = p->>'kind', value = v_value,
      min_order = coalesce((p->>'min')::numeric::integer, 0), use_limit = coalesce((p->>'limit')::numeric::integer, 0), scope = p->>'scope',
      commission_pct = coalesce((p->>'comm')::numeric, 0), personal = coalesce((p->>'personal')::boolean, false), starts_at = v_start, ends_at = v_end,
      updated_at = now()
    WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'There is no such coupon.' USING ERRCODE = 'P0002'; END IF;
    -- A changed code or personal setting changes everyone's code: give it again.
    DELETE FROM cms_coupon_influencers WHERE coupon_id = v_id;
  END IF;
  PERFORM app.cms_coupon_give(v_id, v_people);
  PERFORM app.cms_audit(v_admin, CASE WHEN p_id IS NULL THEN 'coupon.add' ELSE 'coupon.edit' END, 'coupon', v_id::text, NULL, NULL,
    jsonb_build_object('code', v_code, 'people', cardinality(v_people)));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- His Pause, Resume and Delete. A coupon on an order is kept.
CREATE OR REPLACE FUNCTION app.cms_coupon_act(p_id uuid, p_verb text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_code text;
BEGIN
  SELECT code INTO v_code FROM cms_coupons WHERE id = p_id FOR UPDATE;
  IF v_code IS NULL THEN RAISE EXCEPTION 'There is no such coupon.' USING ERRCODE = 'P0002'; END IF;
  IF p_verb = 'pause' THEN UPDATE cms_coupons SET paused = true, updated_at = now() WHERE id = p_id;
  ELSIF p_verb = 'resume' THEN UPDATE cms_coupons SET paused = false, updated_at = now() WHERE id = p_id;
  ELSIF p_verb = 'delete' THEN
    IF EXISTS (SELECT 1 FROM cms_coupon_orders WHERE coupon_id = p_id) THEN
      RAISE EXCEPTION 'This coupon is on orders, so it is kept. Pause it instead.' USING ERRCODE = '23514';
    END IF;
    DELETE FROM cms_coupons WHERE id = p_id;
  ELSE RAISE EXCEPTION 'Pause, resume or delete.' USING ERRCODE = '22023';
  END IF;
  PERFORM app.cms_audit(v_admin, 'coupon.' || p_verb, 'coupon', p_id::text, NULL, jsonb_build_object('code', v_code), NULL);
END;
$$;--> statement-breakpoint

-- What his coupon Email needs: the coupon and each person with their own code.
CREATE OR REPLACE FUNCTION app.cms_coupon_send_inputs(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v jsonb;
BEGIN
  SELECT jsonb_build_object('code', c.code, 'kind', c.kind, 'value', c.value, 'min', c.min_order, 'scope', c.scope, 'start', c.starts_at, 'end', c.ends_at,
      'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'email', i.email, 'phone', i.phone, 'code', ci.code) ORDER BY i.name, i.id)
        FROM cms_coupon_influencers ci JOIN cms_influencers i ON i.id = ci.influencer_id WHERE ci.coupon_id = c.id), '[]'::jsonb))
    INTO v FROM cms_coupons c WHERE c.id = p_id;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such coupon.' USING ERRCODE = 'P0002'; END IF;
  IF jsonb_array_length(v->'people') = 0 THEN RAISE EXCEPTION 'Give this coupon to at least one influencer first.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_audit(v_admin, 'coupon.email', 'coupon', p_id::text, NULL, NULL, jsonb_build_object('code', v->>'code', 'people', jsonb_array_length(v->'people')));
  RETURN v;
END;
$$;--> statement-breakpoint

-- His Influencer conversions: every order that carried a coupon, and each person's commission, payments and due.
CREATE OR REPLACE FUNCTION app.cms_coupon_conversions_read() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce');
BEGIN
  RETURN jsonb_build_object(
    'conversions', coalesce((SELECT jsonb_agg(jsonb_build_object('id', v.order_id, 'ref', 'ORD-' || v.num, 'at', v.at, 'couponId', v.coupon_id,
        'coupon', v.code, 'influencerId', v.influencer_id, 'influencer', v.influencer,
        'item', (SELECT string_agg(e->>'name', ', ') FROM jsonb_array_elements(v.items) e),
        'gross', v.gross_minor / 100.0, 'disc', v.discount_minor / 100.0, 'net', v.net_minor / 100.0, 'comm', v.commission_minor / 100.0, 'status', v.status)
      ORDER BY v.at DESC, v.order_id) FROM app.cms_coupon_conversions v), '[]'::jsonb),
    'payouts', coalesce((SELECT jsonb_agg(x ORDER BY (x->>'due')::numeric DESC, x->>'name') FROM (
      SELECT jsonb_build_object('id', i.id, 'name', i.name, 'email', i.email, 'payout', i.payout_method,
        'earned', coalesce((SELECT sum(v.commission_minor) FROM app.cms_coupon_conversions v WHERE v.influencer_id = i.id AND v.status = 'Confirmed'), 0) / 100.0,
        'pending', coalesce((SELECT sum(v.commission_minor) FROM app.cms_coupon_conversions v WHERE v.influencer_id = i.id AND v.status = 'Pending'), 0) / 100.0,
        'paid', coalesce((SELECT sum(p.amount_minor) FROM cms_influencer_payouts p WHERE p.influencer_id = i.id), 0) / 100.0,
        'due', greatest(0, coalesce((SELECT sum(v.commission_minor) FROM app.cms_coupon_conversions v WHERE v.influencer_id = i.id AND v.status = 'Confirmed'), 0)
          - coalesce((SELECT sum(p.amount_minor) FROM cms_influencer_payouts p WHERE p.influencer_id = i.id), 0)) / 100.0) AS x
      FROM cms_influencers i
      WHERE EXISTS (SELECT 1 FROM cms_coupon_orders co WHERE co.influencer_id = i.id) OR EXISTS (SELECT 1 FROM cms_influencer_payouts p WHERE p.influencer_id = i.id)
    ) q), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- His Mark paid: what is due now, computed here, paid by the method they chose. Nothing due is refused.
CREATE OR REPLACE FUNCTION app.cms_commission_pay(p_influencer uuid) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_due bigint; v_name text; v_method text;
BEGIN
  SELECT name, payout_method INTO v_name, v_method FROM cms_influencers WHERE id = p_influencer FOR UPDATE;
  IF v_name IS NULL THEN RAISE EXCEPTION 'There is no such influencer.' USING ERRCODE = 'P0002'; END IF;
  v_due := coalesce((SELECT sum(v.commission_minor) FROM app.cms_coupon_conversions v WHERE v.influencer_id = p_influencer AND v.status = 'Confirmed'), 0)
    - coalesce((SELECT sum(p.amount_minor) FROM cms_influencer_payouts p WHERE p.influencer_id = p_influencer), 0);
  IF v_due <= 0 THEN RAISE EXCEPTION 'Nothing is due to %.', v_name USING ERRCODE = '22023'; END IF;
  INSERT INTO cms_influencer_payouts (influencer_id, amount_minor, method, paid_by) VALUES (p_influencer, v_due, v_method, v_admin);
  PERFORM app.cms_audit(v_admin, 'commission_payout.paid', 'commission_payout', p_influencer::text, NULL, NULL,
    jsonb_build_object('name', v_name, 'amountMinor', v_due, 'method', v_method));
  RETURN v_due;
END;
$$;--> statement-breakpoint

-- ── the sections' routes, and the sidebar's figures ──
-- Coupons are Influencer coupons' alone: a member with Registered influencers sends briefs without attaching one. The coupon
-- page reads influencers for its picker, so it has their route.
INSERT INTO "cms_section_routes" ("section", "route") VALUES
  ('infl', 'cms/influencers'), ('inscr', 'cms/influencers'), ('inscr', 'cms/images'),
  ('incp', 'cms/coupons'), ('incp', 'cms/influencers'), ('incv', 'cms/coupons');--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_counts_influencers() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('infl', (SELECT count(*) FROM cms_influencers), 'inscr', (SELECT count(*) FROM cms_influencer_scripts),
    'incp', (SELECT count(*) FROM cms_coupons c WHERE app.cms_coupon_status(c.paused, c.starts_at, c.ends_at) = 'Active'),
    'incv', (SELECT count(*) FROM app.cms_coupon_conversions))
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_influencer_json(uuid), app.cms_influencers(), app.cms_influencer_save(uuid, jsonb), app.cms_influencer_decide(uuid, text),
  app.cms_influencer_scripts(), app.cms_influencer_script_save(uuid, jsonb), app.cms_influencer_script_copy(uuid), app.cms_influencer_script_delete(uuid),
  app.cms_influencer_brief_prepare(uuid[], uuid[], uuid, boolean), app.cms_influencer_brief_record(text, text, uuid[], uuid[], text, text, uuid, boolean, text),
  app.cms_coupon_code_for(uuid, uuid), app.cms_coupon_give(uuid, uuid[]), app.cms_coupons(), app.cms_coupon_save(uuid, jsonb), app.cms_coupon_act(uuid, text),
  app.cms_coupon_send_inputs(uuid), app.cms_coupon_conversions_read(), app.cms_commission_pay(uuid), app.cms_counts_influencers() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_influencers(), app.cms_influencer_save(uuid, jsonb), app.cms_influencer_decide(uuid, text),
  app.cms_influencer_scripts(), app.cms_influencer_script_save(uuid, jsonb), app.cms_influencer_script_copy(uuid), app.cms_influencer_script_delete(uuid),
  app.cms_influencer_brief_prepare(uuid[], uuid[], uuid, boolean), app.cms_influencer_brief_record(text, text, uuid[], uuid[], text, text, uuid, boolean, text),
  app.cms_coupons(), app.cms_coupon_save(uuid, jsonb), app.cms_coupon_act(uuid, text), app.cms_coupon_send_inputs(uuid),
  app.cms_coupon_conversions_read(), app.cms_commission_pay(uuid) TO costume_app;
