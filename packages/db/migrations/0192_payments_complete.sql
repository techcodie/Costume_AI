-- ════════════════════════════════════════════════════════════════════════════
-- 0192 · PAYMENTS, COMPLETE (sir's 10 December Studio file, its Settings ›
-- Billing and its Payments page: "Credits, seats and space").
--
--   1. THE PLANS ARE A CATALOGUE AN ADMIN EDITS (`plan_catalogue`). The three
--      paid plans keep their keys — plus, gold, platinum are identities the
--      subscriptions, limits and Razorpay mapping already hold — and their
--      NAME, MONTHLY PRICE, YEARLY PRICE, whether they are offered and a
--      badge are rows. Seeded from sir's 10 December file: Studio ₹1,499 a
--      month (his "Most chosen") and Production House ₹7,999, each yearly at
--      ten months ("Yearly · 2 months free", `price=p=>p.m*10` in his file).
--      Gold, which his file does not show, is kept and not offered. Every
--      place that prints a plan's name reads it from here (app.plan_name).
--   2. RAZORPAY PLANS ARE MADE FOR A PRICE (`razorpay_plans`). A Razorpay
--      plan charges a fixed amount, so the API makes one for each plan, cycle
--      and price with GST the first time a studio pays it, and keeps the id.
--      An admin's new price is a new Razorpay plan; a studio already paying
--      keeps what it agreed to until it changes plan.
--   3. A SUBSCRIPTION IS MONTHLY OR YEARLY (`subscriptions.billing_cycle`):
--      NULL until it is paid for.
--   4. ADD-ONS AND CREDIT PACKS (`billing_extras`), from sir's price list:
--      +10, +50 and +200 GB of space; 50, 150 and 500 credits; a designer
--      seat (₹299 a month) and a viewer seat (₹99 a month), since every plan
--      now has team seats (his `PLN`, `SEAT=299`, `VIEWER=99`).
--   5. ONE-OFF PAYMENTS (`payment_orders`): a Razorpay order for a credit
--      top-up, an add-on, a Shop order, a Marketplace purchase or a rental.
--      Paid only by app.payment_order_paid, which the API calls after a
--      Razorpay signature checks out (checkout's handler, or the signed
--      webhook) — never because the browser said so. Paying it does what it
--      paid for, once: the payment id is unique, and so is each thing a
--      payment makes.
--   6. THE CREDIT WALLET (`wallet_entries`): an append-only ledger. The
--      balance is the sum of its rows and is stored nowhere. A top-up is made
--      by its payment (unique per payment, so a replayed webhook cannot credit
--      twice); a spend by app.wallet_spend, which refuses to go below zero.
--   7. ADD-ONS BOUGHT (`org_addons`): a block of space, a designer seat or a
--      viewer seat for a month or a year, paid in advance. The storage limit
--      and the seats count the ones running now.
--   8. AN INVOICE MAY BE FOR AN ADD-ON OR CREDITS (`invoices.item`): a plan
--      invoice names its plan, any other names its item, never both.
--   9. THE SHOP TAKES ONLINE PAYMENT. UPI, card and net banking place a
--      pending order that is paid through Razorpay; an admin can no longer
--      mark an online order paid by hand. Cash on delivery is unchanged.
--  10. MARKETPLACE PURCHASES AND RENTALS are paid to CostumeAI through
--      Razorpay. What belongs to the seller or the lender is kept on the
--      payment with the commission that applied (`market.commissionBps`,
--      0 unless an admin sets it), and an admin records each payout
--      (`market_payouts`, append-only). A rental's deposit is held for the
--      renter and its return is recorded the same way.
--  11. STARTER, THE FREE PLAN (his `PLN`: ₹0, 1 seat, 20 credits, 5 GB, 2
--      projects). A studio with no paid plan — its trial ended unpaid, its
--      plan ran out, or its payments stopped — is on Starter instead of
--      read-only: everything it holds stays, and only making more than
--      Starter allows is refused. The API moves a studio there the first
--      time it finds the lapse (billing/state.ts); this moves every studio
--      that had already lapsed. Starter's limits are the release's
--      (billing/plans.ts), as every plan's are.
--  12. SAMPLE-DATA STUDIOS (`orgs.source = 'demo'`, 0077) are put on
--      Production House, as an administrator's "Set plan" grants one, so a
--      demo does not fall to Starter when its fourteen days end.
--
-- Every CHECK decides its NULL first.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. the plan catalogue ──
CREATE TABLE "plan_catalogue" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"monthly_minor" bigint NOT NULL,
	"yearly_minor" bigint NOT NULL,
	"offered" boolean NOT NULL,
	"badge" text,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_catalogue_key_valid" CHECK ("key" IS NOT NULL AND "key" IN ('plus', 'gold', 'platinum')),
	CONSTRAINT "plan_catalogue_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 40 AND "name" = btrim("name")),
	-- ₹1 to ₹10,00,000 a month, ₹1 to ₹1,00,00,000 a year, in paise, before GST.
	CONSTRAINT "plan_catalogue_prices_valid" CHECK ("monthly_minor" IS NOT NULL AND "yearly_minor" IS NOT NULL
	  AND "monthly_minor" BETWEEN 100 AND 100000000 AND "yearly_minor" BETWEEN 100 AND 1000000000),
	CONSTRAINT "plan_catalogue_badge_usable" CHECK ("badge" IS NULL OR (btrim("badge") <> '' AND length("badge") <= 30)),
	CONSTRAINT "plan_catalogue_position_valid" CHECK ("position" IS NOT NULL AND "position" BETWEEN 0 AND 99)
);--> statement-breakpoint
ALTER TABLE "plan_catalogue" ADD CONSTRAINT "plan_catalogue_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- Two plans with one name would be two spellings of different facts.
CREATE UNIQUE INDEX "plan_catalogue_name_once" ON "plan_catalogue" (lower("name"));--> statement-breakpoint
ALTER TABLE "plan_catalogue" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan_catalogue" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Read by any member with a context (the predicate names app.current_org(), so a contextless read raises);
-- never written through the policy: a key is never an organisation's id. Written by app.admin_set_plan_catalogue.
CREATE POLICY "plan_catalogue_read_by_members" ON "plan_catalogue" FOR ALL
  USING (app.current_org() IS NOT NULL) WITH CHECK ("key" = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "plan_catalogue" FROM costume_app;--> statement-breakpoint
-- Sir's 10 December file (Settings › Billing and Payments): Studio ₹1,499 and Production House ₹7,999 a month,
-- yearly at ten months. Gold is not in his file: kept for any studio on it, not offered.
INSERT INTO "plan_catalogue" ("key", "name", "monthly_minor", "yearly_minor", "offered", "badge", "position") VALUES
  ('plus', 'Studio', 149900, 1499000, true, 'Most chosen', 0),
  ('gold', 'Gold', 299900, 2999000, false, NULL, 1),
  ('platinum', 'Production House', 799900, 7999000, true, NULL, 2);--> statement-breakpoint

-- A plan's name as every page prints it: the catalogue's for the three paid plans, the fixed word for the other three.
CREATE OR REPLACE FUNCTION app.plan_name(p_plan text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE p_plan WHEN 'enterprise' THEN 'Enterprise' WHEN 'student' THEN 'Student' WHEN 'starter' THEN 'Starter'
    ELSE (SELECT c.name FROM public.plan_catalogue c WHERE c.key = p_plan) END
$$;--> statement-breakpoint
-- Sir's CMS prints plans through this (0165): now the catalogue's names.
CREATE OR REPLACE FUNCTION app.cms_plan_name(p_plan text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT app.plan_name(p_plan)
$$;--> statement-breakpoint

-- ── 2. Razorpay plans, one per plan, cycle and price ──
CREATE TABLE "razorpay_plans" (
	"razorpay_plan_id" text PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"cycle" text NOT NULL,
	-- What Razorpay charges each cycle, GST included, in paise.
	"amount_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "razorpay_plans_id_shape" CHECK ("razorpay_plan_id" IS NOT NULL AND "razorpay_plan_id" ~ '^plan_[A-Za-z0-9]{1,40}$'),
	CONSTRAINT "razorpay_plans_cycle_valid" CHECK ("cycle" IS NOT NULL AND "cycle" IN ('monthly', 'yearly')),
	CONSTRAINT "razorpay_plans_amount_valid" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" BETWEEN 100 AND 2000000000)
);--> statement-breakpoint
ALTER TABLE "razorpay_plans" ADD CONSTRAINT "razorpay_plans_plan_fk" FOREIGN KEY ("plan") REFERENCES "plan_catalogue"("key") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "razorpay_plans_price_once" ON "razorpay_plans" ("plan", "cycle", "amount_minor");--> statement-breakpoint
ALTER TABLE "razorpay_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "razorpay_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a Razorpay plan id is never an organisation's id.
CREATE POLICY "razorpay_plans_functions_only" ON "razorpay_plans" FOR ALL
  USING ("razorpay_plan_id" = app.current_org()::text) WITH CHECK ("razorpay_plan_id" = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "razorpay_plans" FROM costume_app;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.razorpay_plan_for(p_plan text, p_cycle text, p_amount bigint) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT razorpay_plan_id FROM public.razorpay_plans WHERE plan = p_plan AND cycle = p_cycle AND amount_minor = p_amount
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.razorpay_plan_record(p_id text, p_plan text, p_cycle text, p_amount bigint) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v text;
BEGIN
  PERFORM app.current_org();
  INSERT INTO public.razorpay_plans (razorpay_plan_id, plan, cycle, amount_minor) VALUES (p_id, p_plan, p_cycle, p_amount)
  ON CONFLICT (plan, cycle, amount_minor) DO NOTHING;
  SELECT razorpay_plan_id INTO v FROM public.razorpay_plans WHERE plan = p_plan AND cycle = p_cycle AND amount_minor = p_amount;
  RETURN v;
END;
$$;--> statement-breakpoint
-- Which plan and cycle a Razorpay plan id is: for the webhook, which has no organisation yet.
CREATE OR REPLACE FUNCTION app.razorpay_plan_of(p_id text) RETURNS TABLE (plan text, cycle text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT r.plan, r.cycle FROM public.razorpay_plans r WHERE r.razorpay_plan_id = p_id
$$;--> statement-breakpoint

-- ── 3. monthly or yearly ──
ALTER TABLE "subscriptions" ADD COLUMN "billing_cycle" text;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_billing_cycle_valid" CHECK ("billing_cycle" IS NULL OR "billing_cycle" IN ('monthly', 'yearly'));--> statement-breakpoint

-- ── 3b. Starter, the free plan ──
-- 0128's two plan lists gain Starter, and now say IS NOT NULL first rather than leaning on the column's NOT NULL.
ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_plan_valid";--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_valid" CHECK ("plan" IS NOT NULL AND "plan" IN ('starter','plus','gold','platinum','enterprise','student'));--> statement-breakpoint
ALTER TABLE "orgs" DROP CONSTRAINT "orgs_plan_valid";--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_plan_valid" CHECK ("plan" IS NOT NULL AND "plan" IN ('starter','plus','gold','platinum','enterprise','student'));--> statement-breakpoint
-- Starter is free: never a trial, never a cycle, never past due or read-only. It may hold a Razorpay subscription
-- id: a checkout started from Starter, or the stopped one it lapsed from, so a payment Razorpay takes for it later
-- still finds this studio and puts it on the plan it paid for.
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_starter_free" CHECK ("plan" IS NOT NULL AND ("plan" <> 'starter'
  OR ("trial_ends_at" IS NULL AND "billing_cycle" IS NULL AND "status" IS NOT NULL AND "status" = 'active')));--> statement-breakpoint
-- An administrator sets Starter as Student is set: no payment, so no cycle.
CREATE OR REPLACE FUNCTION app.admin_set_plan(p_org uuid, p_plan text, p_limits jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_plans_admin();
  IF NOT EXISTS (SELECT 1 FROM orgs WHERE id = p_org) THEN
    RAISE EXCEPTION 'There is no such organisation.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE subscriptions SET plan = p_plan, status = 'active', trial_ends_at = NULL,
         custom_limits = CASE WHEN p_plan = 'enterprise' THEN p_limits ELSE NULL END,
         scheduled_plan = NULL, cancel_at_period_end = false,
         razorpay_subscription_id = CASE WHEN p_plan = 'student' THEN NULL ELSE razorpay_subscription_id END,
         billing_cycle = CASE WHEN p_plan IN ('student', 'starter') THEN NULL ELSE billing_cycle END,
         updated_at = now()
  WHERE org_id = p_org;
END;
$$;--> statement-breakpoint
-- A trial extended from Starter is a Studio trial again, as one extended from Enterprise or Student is.
CREATE OR REPLACE FUNCTION app.admin_extend_trial(p_org uuid, p_days integer) RETURNS timestamptz
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_end timestamptz;
BEGIN
  PERFORM app.require_plans_admin();
  IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
    RAISE EXCEPTION 'A trial is extended by 1 to 365 days.' USING ERRCODE = '22023';
  END IF;
  UPDATE subscriptions
  SET status = 'trialing',
      trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days),
      plan = CASE WHEN plan IN ('enterprise', 'student', 'starter') THEN 'plus' ELSE plan END,
      custom_limits = NULL, billing_cycle = NULL, updated_at = now()
  WHERE org_id = p_org AND razorpay_subscription_id IS NULL
  RETURNING trial_ends_at INTO v_end;
  IF v_end IS NULL THEN
    RAISE EXCEPTION 'This organisation pays through Razorpay, so its trial cannot be extended. Set its plan instead.' USING ERRCODE = '22023';
  END IF;
  RETURN v_end;
END;
$$;--> statement-breakpoint
-- Sir's CMS puts a person on a plan by its name (0165): the catalogue's names, Starter and Student.
CREATE OR REPLACE FUNCTION app.cms_set_user_plan(p_user uuid, p_plan text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Users'); v_org uuid; v_key text;
BEGIN
  v_key := CASE WHEN p_plan IN ('Starter', 'Student') THEN lower(p_plan)
                WHEN p_plan = 'Plus' THEN 'plus' WHEN p_plan = 'Gold' THEN 'gold' WHEN p_plan = 'Platinum' THEN 'platinum'
                ELSE (SELECT c.key FROM public.plan_catalogue c WHERE lower(c.name) = lower(btrim(p_plan))) END;
  IF v_key IS NULL THEN
    RAISE EXCEPTION 'Pick % or Student. Enterprise is agreed per organisation, on Production houses.',
      (SELECT 'Starter, ' || string_agg(c.name, ', ' ORDER BY c.position) FROM public.plan_catalogue c) USING ERRCODE = '22023';
  END IF;
  SELECT org_id INTO v_org FROM app.auth_home_org(p_user);
  IF v_org IS NULL THEN RAISE EXCEPTION 'This person has no organisation to put on a plan.' USING ERRCODE = '22023'; END IF;
  PERFORM app.admin_set_plan(v_org, v_key, NULL, NULL);
END;
$$;--> statement-breakpoint
-- 12. Sample-data studios are on Production House, granted as "Set plan" grants it, before anything lapses below.
UPDATE "subscriptions" s SET "plan" = 'platinum', "status" = 'active', "trial_ends_at" = NULL, "custom_limits" = NULL,
  "scheduled_plan" = NULL, "cancel_at_period_end" = false, "updated_at" = now()
FROM "orgs" o WHERE o."id" = s."org_id" AND o."source" = 'demo' AND s."razorpay_subscription_id" IS NULL
  AND s."plan" IN ('plus', 'gold', 'platinum');--> statement-breakpoint
-- 11. Every studio whose trial or plan has already lapsed is on Starter: the lapses billing/state.ts recognises.
UPDATE "subscriptions" SET "plan" = 'starter', "status" = 'active', "trial_ends_at" = NULL, "custom_limits" = NULL,
  "current_period_start" = NULL, "current_period_end" = NULL, "cancel_at_period_end" = false, "scheduled_plan" = NULL,
  "billing_cycle" = NULL, "updated_at" = now()
WHERE "plan" <> 'student' AND (
  "status" = 'read_only'
  OR ("status" = 'trialing' AND "trial_ends_at" IS NOT NULL AND "trial_ends_at" <= now())
  OR ("status" = 'cancelled' AND ("current_period_end" IS NULL OR "current_period_end" <= now()))
  OR ("status" = 'active' AND "cancel_at_period_end" AND "current_period_end" IS NOT NULL AND "current_period_end" <= now()));--> statement-breakpoint

-- ── 4. add-ons and credit packs ──
CREATE TABLE "billing_extras" (
	"key" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	-- Before GST, in paise: a month of an add-on, or the pack.
	"price_minor" bigint NOT NULL,
	"storage_gb" integer,
	"credits" integer,
	"badge" text,
	"offered" boolean NOT NULL,
	"position" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_extras_key_shape" CHECK ("key" IS NOT NULL AND "key" ~ '^[a-z][a-z0-9_]{1,39}$'),
	-- An add-on is space and nothing else; a pack is credits and nothing else; a seat is one person, designer or viewer.
	CONSTRAINT "billing_extras_kind_whole" CHECK ("kind" IS NOT NULL AND (
	  ("kind" = 'addon' AND "storage_gb" IS NOT NULL AND "storage_gb" BETWEEN 1 AND 10000 AND "credits" IS NULL)
	  OR ("kind" = 'credits' AND "credits" IS NOT NULL AND "credits" BETWEEN 1 AND 100000 AND "storage_gb" IS NULL)
	  OR ("kind" IN ('seat', 'viewer') AND "storage_gb" IS NULL AND "credits" IS NULL))),
	CONSTRAINT "billing_extras_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 60 AND "name" = btrim("name")),
	CONSTRAINT "billing_extras_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 200)),
	CONSTRAINT "billing_extras_price_valid" CHECK ("price_minor" IS NOT NULL AND "price_minor" BETWEEN 100 AND 100000000),
	CONSTRAINT "billing_extras_badge_usable" CHECK ("badge" IS NULL OR (btrim("badge") <> '' AND length("badge") <= 30)),
	CONSTRAINT "billing_extras_position_valid" CHECK ("position" IS NOT NULL AND "position" BETWEEN 0 AND 99)
);--> statement-breakpoint
ALTER TABLE "billing_extras" ADD CONSTRAINT "billing_extras_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "billing_extras" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_extras" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "billing_extras_read_by_members" ON "billing_extras" FOR ALL
  USING (app.current_org() IS NOT NULL) WITH CHECK ("key" = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "billing_extras" FROM costume_app;--> statement-breakpoint
-- Sir's price list and wallet (10 December, Payments): space added to a plan, and his three top-ups.
INSERT INTO "billing_extras" ("key", "kind", "name", "description", "price_minor", "storage_gb", "credits", "badge", "offered", "position") VALUES
  ('storage_10', 'addon', '+10 GB', 'Images, boards, PDFs and Word files', 14900, 10, NULL, NULL, true, 0),
  ('storage_50', 'addon', '+50 GB', 'For a long series or a big wardrobe', 59900, 50, NULL, NULL, true, 1),
  ('storage_200', 'addon', '+200 GB', 'A whole production house', 199900, 200, NULL, NULL, true, 2),
  ('credits_50', 'credits', '50 credits', NULL, 49900, NULL, 50, NULL, true, 10),
  ('credits_150', 'credits', '150 credits', NULL, 129900, NULL, 150, 'Popular', true, 11),
  ('credits_500', 'credits', '500 credits', NULL, 399900, NULL, 500, 'Best value', true, 12),
  ('designer_seat', 'seat', 'Designer seat', 'Create looks, boards, budgets and closets', 29900, NULL, NULL, NULL, true, 20),
  ('viewer_seat', 'viewer', 'Viewer seat', 'Read, comment and approve', 9900, NULL, NULL, NULL, true, 21);--> statement-breakpoint

-- ── 5. one-off payments ──
CREATE TABLE "payment_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 5001),
	-- The studio paying, and the person who started it.
	"org_id" uuid NOT NULL,
	"user_id" uuid,
	"purpose" text NOT NULL,
	-- What Razorpay is asked to take, in paise (GST included for credits and add-ons).
	"amount_minor" bigint NOT NULL,
	-- Credits and add-ons: the price before GST, which the invoice's taxable value must equal.
	"subtotal_minor" bigint,
	"currency" text NOT NULL,
	"razorpay_order_id" text NOT NULL,
	"status" text NOT NULL,
	"razorpay_payment_id" text,
	"payment_method" text,
	"paid_at" timestamp with time zone,
	"credits" integer,
	"extra_key" text,
	"cycle" text,
	"cms_order_id" uuid,
	-- Marketplace and rentals: the listing or booking it paid for, by id and by its reference. Not foreign
	-- keys: a payment is a record of money taken, and outlives the listing or a studio that closes.
	"listing_id" uuid,
	"booking_id" uuid,
	"reference" text,
	"payee_org_id" uuid,
	"payee_name" text,
	-- The part of the payment that belongs to the seller or lender before commission, and a deposit held for the renter.
	"payee_minor" bigint,
	"held_minor" bigint,
	-- The commission in basis points when the payment was made (100 = 1%).
	"commission_bps" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_orders_purpose_valid" CHECK ("purpose" IS NOT NULL AND "purpose" IN ('credits', 'addon', 'shop', 'marketplace', 'rental')),
	CONSTRAINT "payment_orders_amount_valid" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" BETWEEN 100 AND 1000000000000),
	CONSTRAINT "payment_orders_currency_inr" CHECK ("currency" IS NOT NULL AND "currency" = 'INR'),
	CONSTRAINT "payment_orders_razorpay_ids_shape" CHECK ("razorpay_order_id" IS NOT NULL AND "razorpay_order_id" ~ '^order_[A-Za-z0-9]{1,40}$'
	  AND ("razorpay_payment_id" IS NULL OR "razorpay_payment_id" ~ '^pay_[A-Za-z0-9]{1,40}$')),
	-- Paid means a payment id and a time; waiting means neither. The method is Razorpay's word, when it said one.
	CONSTRAINT "payment_orders_status_whole" CHECK ("status" IS NOT NULL AND (
	  ("status" = 'paid' AND "razorpay_payment_id" IS NOT NULL AND "paid_at" IS NOT NULL)
	  OR ("status" = 'created' AND "razorpay_payment_id" IS NULL AND "paid_at" IS NULL AND "payment_method" IS NULL))),
	CONSTRAINT "payment_orders_method_shape" CHECK ("payment_method" IS NULL OR "payment_method" ~ '^[a-z_]{2,20}$'),
	-- Each purpose names what it pays for, and nothing another purpose names.
	CONSTRAINT "payment_orders_purpose_whole" CHECK ("purpose" IS NOT NULL AND (
	  ("purpose" = 'credits' AND "credits" IS NOT NULL AND "credits" BETWEEN 1 AND 1000000 AND "subtotal_minor" IS NOT NULL
	    AND "extra_key" IS NULL AND "cycle" IS NULL AND "cms_order_id" IS NULL AND "listing_id" IS NULL AND "booking_id" IS NULL AND "payee_org_id" IS NULL)
	  OR ("purpose" = 'addon' AND "extra_key" IS NOT NULL AND "cycle" IS NOT NULL AND "cycle" IN ('monthly', 'yearly') AND "subtotal_minor" IS NOT NULL
	    AND "credits" IS NULL AND "cms_order_id" IS NULL AND "listing_id" IS NULL AND "booking_id" IS NULL AND "payee_org_id" IS NULL)
	  OR ("purpose" = 'shop' AND "cms_order_id" IS NOT NULL AND "subtotal_minor" IS NULL
	    AND "credits" IS NULL AND "extra_key" IS NULL AND "cycle" IS NULL AND "listing_id" IS NULL AND "booking_id" IS NULL AND "payee_org_id" IS NULL)
	  OR ("purpose" = 'marketplace' AND "cms_order_id" IS NOT NULL AND "listing_id" IS NOT NULL AND "payee_org_id" IS NOT NULL
	    AND "payee_minor" IS NOT NULL AND "commission_bps" IS NOT NULL AND "reference" IS NOT NULL AND "subtotal_minor" IS NULL
	    AND "credits" IS NULL AND "extra_key" IS NULL AND "cycle" IS NULL AND "booking_id" IS NULL)
	  OR ("purpose" = 'rental' AND "booking_id" IS NOT NULL AND "listing_id" IS NOT NULL AND "payee_org_id" IS NOT NULL
	    AND "payee_minor" IS NOT NULL AND "held_minor" IS NOT NULL AND "commission_bps" IS NOT NULL AND "reference" IS NOT NULL
	    AND "subtotal_minor" IS NULL AND "credits" IS NULL AND "extra_key" IS NULL AND "cycle" IS NULL AND "cms_order_id" IS NULL))),
	-- GST on credits and add-ons is what is left above the price: never negative.
	CONSTRAINT "payment_orders_subtotal_within" CHECK ("subtotal_minor" IS NULL OR ("amount_minor" IS NOT NULL AND "subtotal_minor" > 0 AND "subtotal_minor" <= "amount_minor")),
	-- What belongs to others fits inside what was paid.
	CONSTRAINT "payment_orders_payee_within" CHECK (("payee_minor" IS NULL AND "held_minor" IS NULL)
	  OR ("payee_minor" IS NOT NULL AND "amount_minor" IS NOT NULL AND "payee_minor" >= 0 AND coalesce("held_minor", 0) >= 0
	      AND "payee_minor" + coalesce("held_minor", 0) <= "amount_minor")),
	CONSTRAINT "payment_orders_commission_range" CHECK ("commission_bps" IS NULL OR "commission_bps" BETWEEN 0 AND 10000),
	CONSTRAINT "payment_orders_reference_usable" CHECK ("reference" IS NULL OR "reference" ~ '^[A-Z]{2}-[0-9]{1,10}$'),
	CONSTRAINT "payment_orders_payee_name_usable" CHECK ("payee_name" IS NULL OR (btrim("payee_name") <> '' AND length("payee_name") <= 200))
);--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_extra_key_fk" FOREIGN KEY ("extra_key") REFERENCES "billing_extras"("key") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_cms_order_id_fk" FOREIGN KEY ("cms_order_id") REFERENCES "cms_orders"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_razorpay_order_once" ON "payment_orders" ("razorpay_order_id");--> statement-breakpoint
-- One payment pays one order, once: a replayed delivery finds it already paid.
CREATE UNIQUE INDEX "payment_orders_payment_once" ON "payment_orders" ("razorpay_payment_id");--> statement-breakpoint
-- An order in the Shop is paid through one payment order; so is a rental booking.
CREATE UNIQUE INDEX "payment_orders_cms_order_once" ON "payment_orders" ("cms_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_booking_once" ON "payment_orders" ("booking_id");--> statement-breakpoint
CREATE INDEX "payment_orders_org_created" ON "payment_orders" ("org_id", "created_at" DESC);--> statement-breakpoint
CREATE INDEX "payment_orders_payee" ON "payment_orders" ("payee_org_id") WHERE "payee_org_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_orders_org_isolation" ON "payment_orders" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- The API inserts the order it made with Razorpay; only app.payment_order_paid changes one.
REVOKE UPDATE, DELETE ON "payment_orders" FROM costume_app;--> statement-breakpoint

-- Whose a Razorpay order is, and who acts for it: the person who started it while they are still a member,
-- else the studio's owner. For the webhook, which has no organisation yet.
CREATE OR REPLACE FUNCTION app.payment_order_of(p_razorpay_order text) RETURNS TABLE (id uuid, org_id uuid, acting uuid, amount_minor bigint, status text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT o.id, o.org_id,
    coalesce((SELECT m.user_id FROM public.memberships m WHERE m.org_id = o.org_id AND m.user_id = o.user_id),
             (SELECT m.user_id FROM public.memberships m WHERE m.org_id = o.org_id AND m.role = 'owner' ORDER BY m.created_at, m.user_id LIMIT 1)),
    o.amount_minor, o.status
  FROM public.payment_orders o WHERE o.razorpay_order_id = p_razorpay_order
$$;--> statement-breakpoint

-- ── 6. the credit wallet ──
CREATE TABLE "wallet_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"credits" integer NOT NULL,
	"payment_order_id" uuid,
	"note" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_entries_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('topup', 'spend')),
	-- A top-up adds what a payment bought; a spend takes credits away and says what for.
	CONSTRAINT "wallet_entries_kind_whole" CHECK ("kind" IS NOT NULL AND "credits" IS NOT NULL AND (
	  ("kind" = 'topup' AND "credits" > 0 AND "payment_order_id" IS NOT NULL)
	  OR ("kind" = 'spend' AND "credits" < 0 AND "payment_order_id" IS NULL AND "note" IS NOT NULL))),
	CONSTRAINT "wallet_entries_credits_range" CHECK ("credits" IS NOT NULL AND "credits" BETWEEN -1000000 AND 1000000),
	CONSTRAINT "wallet_entries_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 200))
);--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_payment_order_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- A payment credits the wallet once, however many times its webhook arrives.
CREATE UNIQUE INDEX "wallet_entries_payment_once" ON "wallet_entries" ("payment_order_id");--> statement-breakpoint
CREATE INDEX "wallet_entries_org_created" ON "wallet_entries" ("org_id", "created_at" DESC);--> statement-breakpoint
ALTER TABLE "wallet_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "wallet_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wallet_entries_org_isolation" ON "wallet_entries" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- Append-only: written by app.wallet_spend and app.payment_order_paid, never edited.
REVOKE INSERT, UPDATE, DELETE ON "wallet_entries" FROM costume_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.wallet_entries_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The wallet is a ledger: an entry is never changed. Add another entry instead.' USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "wallet_entries_append_only" BEFORE UPDATE ON "wallet_entries" FOR EACH ROW EXECUTE FUNCTION app.wallet_entries_append_only();--> statement-breakpoint

-- The balance: the sum of the ledger. Nothing stores it.
CREATE OR REPLACE FUNCTION app.wallet_balance() RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(sum(credits), 0)::bigint FROM public.wallet_entries WHERE org_id = app.current_org()
$$;--> statement-breakpoint
-- Spend credits, or refuse: the studio's spends wait for each other, so two at once cannot take the balance below zero.
CREATE OR REPLACE FUNCTION app.wallet_spend(p_credits integer, p_note text) RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_org uuid := app.current_org(); v_have bigint;
BEGIN
  IF p_credits IS NULL OR p_credits < 1 OR p_credits > 1000000 THEN RAISE EXCEPTION 'Spend 1 or more credits.' USING ERRCODE = '22023'; END IF;
  IF p_note IS NULL OR btrim(p_note) = '' OR length(p_note) > 200 THEN RAISE EXCEPTION 'Say what the credits were spent on.' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wallet:' || v_org::text, 0));
  SELECT coalesce(sum(credits), 0) INTO v_have FROM public.wallet_entries WHERE org_id = v_org;
  IF v_have < p_credits THEN
    RAISE EXCEPTION 'The wallet holds % credits; this needs %.', v_have, p_credits USING ERRCODE = 'P0001', HINT = 'wallet_short';
  END IF;
  INSERT INTO public.wallet_entries (org_id, kind, credits, note, created_by) VALUES (v_org, 'spend', -p_credits, btrim(p_note), app.actor());
  RETURN v_have - p_credits;
END;
$$;--> statement-breakpoint

-- ── 7. add-ons bought ──
CREATE TABLE "org_addons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"extra_key" text NOT NULL,
	-- What was bought, copied from the catalogue when it was paid: a later edit to the catalogue does not change it.
	-- One of the three, never two: space, designer seats or viewer seats.
	"storage_gb" integer NOT NULL,
	"seats" integer NOT NULL,
	"viewers" integer NOT NULL,
	"cycle" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"payment_order_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_addons_storage_range" CHECK ("storage_gb" IS NOT NULL AND "storage_gb" BETWEEN 0 AND 10000),
	CONSTRAINT "org_addons_seats_range" CHECK ("seats" IS NOT NULL AND "viewers" IS NOT NULL AND "seats" BETWEEN 0 AND 1000 AND "viewers" BETWEEN 0 AND 1000),
	CONSTRAINT "org_addons_one_thing" CHECK ("storage_gb" IS NOT NULL AND "seats" IS NOT NULL AND "viewers" IS NOT NULL
	  AND ("storage_gb" > 0)::int + ("seats" > 0)::int + ("viewers" > 0)::int = 1),
	CONSTRAINT "org_addons_cycle_valid" CHECK ("cycle" IS NOT NULL AND "cycle" IN ('monthly', 'yearly')),
	CONSTRAINT "org_addons_period_ordered" CHECK ("starts_at" IS NOT NULL AND "ends_at" IS NOT NULL AND "ends_at" > "starts_at")
);--> statement-breakpoint
ALTER TABLE "org_addons" ADD CONSTRAINT "org_addons_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "org_addons" ADD CONSTRAINT "org_addons_extra_key_fk" FOREIGN KEY ("extra_key") REFERENCES "billing_extras"("key") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "org_addons" ADD CONSTRAINT "org_addons_payment_order_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "org_addons_payment_once" ON "org_addons" ("payment_order_id");--> statement-breakpoint
CREATE INDEX "org_addons_org_ends" ON "org_addons" ("org_id", "ends_at");--> statement-breakpoint
ALTER TABLE "org_addons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_addons" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "org_addons_org_isolation" ON "org_addons" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "org_addons" FROM costume_app;--> statement-breakpoint

-- ── 8. an invoice for an add-on or credits ──
ALTER TABLE "invoices" ADD COLUMN "item" text;--> statement-breakpoint
ALTER TABLE "invoices" ALTER COLUMN "plan" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_plan_valid";--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_plan_valid" CHECK ("plan" IS NULL OR "plan" IN ('plus', 'gold', 'platinum'));--> statement-breakpoint
-- A plan's invoice names its plan; any other names what it was for. Never both, never neither.
CREATE OR REPLACE FUNCTION app.invoice_item_valid(p text) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT p IS NOT NULL AND btrim(p) <> '' AND length(p) <= 120
$$;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_plan_or_item" CHECK (("plan" IS NOT NULL AND "item" IS NULL)
  OR ("plan" IS NULL AND "item" IS NOT NULL AND app.invoice_item_valid("item")));--> statement-breakpoint

-- ── 10. the commission, and payouts ──
-- Basis points (100 = 1%), 0 to 5,000. Seeded 0: CostumeAI takes nothing until an admin sets it.
-- The CASE keeps the cast away from a value that is not a number: a string is FALSE, never a cast error.
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_market_commission" CHECK ("key" IS NOT NULL AND ("key" <> 'market.commissionBps' OR "value" IS NULL
  OR CASE WHEN jsonb_typeof("value") = 'number'
       THEN ("value" #>> '{}')::numeric = trunc(("value" #>> '{}')::numeric) AND ("value" #>> '{}')::numeric BETWEEN 0 AND 5000
       ELSE false END));--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES ('market.commissionBps', '0'::jsonb) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.market_commission_bps() RETURNS integer
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value #>> '{}')::integer END
                   FROM public.platform_settings WHERE key = 'market.commissionBps'), 0)
$$;--> statement-breakpoint

CREATE TABLE "market_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_order_id" uuid NOT NULL,
	-- Earnings go to the seller or lender; a deposit goes back to the renter.
	"kind" text NOT NULL,
	"payee_org_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"paid_on" date NOT NULL,
	"note" text,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_payouts_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('earning', 'deposit')),
	CONSTRAINT "market_payouts_amount_valid" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" BETWEEN 1 AND 1000000000000),
	CONSTRAINT "market_payouts_method_valid" CHECK ("method" IS NOT NULL AND "method" IN ('bank_transfer', 'upi', 'cheque', 'cash', 'other')),
	CONSTRAINT "market_payouts_reference_usable" CHECK ("reference" IS NULL OR (btrim("reference") <> '' AND length("reference") <= 100)),
	CONSTRAINT "market_payouts_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 500))
);--> statement-breakpoint
ALTER TABLE "market_payouts" ADD CONSTRAINT "market_payouts_payment_order_id_fk" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_payouts" ADD CONSTRAINT "market_payouts_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "market_payouts_payment" ON "market_payouts" ("payment_order_id", "kind");--> statement-breakpoint
ALTER TABLE "market_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_payouts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a method is one of five words, never an organisation's id.
CREATE POLICY "market_payouts_functions_only" ON "market_payouts" FOR ALL
  USING ("method" = app.current_org()::text) WITH CHECK ("method" = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "market_payouts" FROM costume_app;--> statement-breakpoint

-- ── 9 and 10. the Shop online, a Marketplace purchase, a rental's payment, and paying ──

-- One product, for the person signed in: cash on delivery as before, or UPI, card or net banking paid
-- through Razorpay. An online order waits as Pending until app.payment_order_paid marks it Paid.
CREATE OR REPLACE FUNCTION app.shop_place_order(p_product uuid, p_qty integer, p_mode text, p_deliver_to text, p_phone text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); p cms_shop_products; v_name text; v_id uuid; v_num integer;
BEGIN
  SELECT pr.* INTO p FROM cms_shop_products pr JOIN cms_brands b ON b.id = pr.brand_id WHERE pr.id = p_product AND pr.status = 'live' AND b.status = 'verified';
  IF NOT FOUND THEN RAISE EXCEPTION 'That product is not on sale.' USING ERRCODE = 'P0002'; END IF;
  IF p_qty IS NULL OR p_qty NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Order 1 to 1,000.' USING ERRCODE = '22023'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('cod', 'upi', 'card', 'net_banking') THEN
    RAISE EXCEPTION 'Choose Cash on delivery, UPI, card or net banking.' USING ERRCODE = '22023';
  END IF;
  IF p.stock < p_qty THEN
    RAISE EXCEPTION '%', CASE WHEN p.stock = 0 THEN 'This product is out of stock.' ELSE 'Only ' || p.stock || ' left in stock.' END USING ERRCODE = '22023';
  END IF;
  IF p_deliver_to IS NULL OR btrim(p_deliver_to) = '' OR length(p_deliver_to) > 500 THEN
    RAISE EXCEPTION 'Write the delivery address (500 characters at most).' USING ERRCODE = '22023';
  END IF;
  IF p.price_minor * p_qty < 100 AND p_mode <> 'cod' THEN
    RAISE EXCEPTION 'An online payment is ₹1 or more. Choose Cash on delivery.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(btrim(display_name), ''), email) INTO v_name FROM users WHERE id = v_user;
  INSERT INTO cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, deliver_to, phone)
  VALUES (v_org, v_user, left(v_name, 200), 'shop',
    jsonb_build_array(jsonb_build_object('productId', p.id, 'name', p.name, 'qty', p_qty, 'priceMinor', p.price_minor)),
    p.price_minor * p_qty, p_mode, btrim(p_deliver_to), nullif(btrim(coalesce(p_phone, '')), ''))
  RETURNING id, num INTO v_id, v_num;
  RETURN jsonb_build_object('id', v_id, 'ref', 'OR-' || v_num, 'status', 'Pending', 'amountMinor', p.price_minor * p_qty, 'mode', p_mode, 'name', p.name);
END;
$$;--> statement-breakpoint

-- A Marketplace purchase: a piece for sale (or for rent and sale), at the listing's own price, paid online to
-- CostumeAI. It is an order in sir's Orders and payments, from the Marketplace. Nothing the caller sends is a price.
CREATE OR REPLACE FUNCTION app.market_buy(p_listing uuid, p_mode text, p_deliver_to text, p_phone text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_org uuid := app.current_org(); l market_listings; v_price bigint; v_name text; v_id uuid; v_num integer;
BEGIN
  IF p_listing IS NULL OR NOT app.market_listing_open(p_listing) THEN RAISE EXCEPTION 'That listing is not on the marketplace.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO l FROM market_listings WHERE id = p_listing FOR UPDATE;
  IF l.status <> 'listed' THEN RAISE EXCEPTION 'This piece is not listed just now.' USING ERRCODE = '22023'; END IF;
  IF l.offer = 'rent' THEN RAISE EXCEPTION 'This piece is for rent, not for sale. Book it instead.' USING ERRCODE = '22023'; END IF;
  IF l.org_id = v_org THEN RAISE EXCEPTION 'This is your own studio''s listing.' USING ERRCODE = '22023'; END IF;
  IF l.currency <> 'INR' THEN RAISE EXCEPTION 'Only a piece priced in rupees can be paid for here.' USING ERRCODE = '22023'; END IF;
  v_price := CASE WHEN l.offer = 'both' THEN l.sale_price_minor ELSE l.price_minor END;
  IF v_price IS NULL OR v_price < 100 THEN RAISE EXCEPTION 'This piece has no price to pay online. Send the seller a message.' USING ERRCODE = '22023'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('upi', 'card', 'net_banking') THEN
    RAISE EXCEPTION 'A Marketplace purchase is paid online: choose UPI, card or net banking.' USING ERRCODE = '22023';
  END IF;
  IF p_deliver_to IS NULL OR btrim(p_deliver_to) = '' OR length(p_deliver_to) > 500 THEN
    RAISE EXCEPTION 'Write the delivery address (500 characters at most).' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM payment_orders po JOIN cms_orders o ON o.id = po.cms_order_id
             WHERE po.listing_id = l.id AND po.purpose = 'marketplace' AND (po.status = 'paid' OR (o.status = 'pending' AND o.user_id <> v_user))) THEN
    RAISE EXCEPTION 'Somebody is already buying this piece.' USING ERRCODE = '23P01';
  END IF;
  SELECT coalesce(nullif(btrim(display_name), ''), email) INTO v_name FROM users WHERE id = v_user;
  INSERT INTO cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, deliver_to, phone)
  VALUES (v_org, v_user, left(v_name, 200), 'marketplace',
    jsonb_build_array(jsonb_build_object('name', left(l.title, 200), 'qty', 1, 'priceMinor', v_price)),
    v_price, p_mode, btrim(p_deliver_to), nullif(btrim(coalesce(p_phone, '')), ''))
  RETURNING id, num INTO v_id, v_num;
  RETURN jsonb_build_object('id', v_id, 'ref', 'OR-' || v_num, 'amountMinor', v_price, 'listingId', l.id, 'title', l.title,
    'payeeOrgId', l.org_id, 'payeeName', left(app.org_display_name(l.org_id), 200), 'commissionBps', app.market_commission_bps());
END;
$$;--> statement-breakpoint

-- What a rental booking's payment is: the booker pays the whole total once the lender has accepted.
CREATE OR REPLACE FUNCTION app.market_booking_payable(p_booking uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE b listing_bookings;
BEGIN
  SELECT * INTO b FROM listing_bookings WHERE id = p_booking;
  IF NOT FOUND OR b.booker_org_id <> app.current_org() OR b.booker_user_id <> app.actor() THEN
    RAISE EXCEPTION 'There is no such booking of yours.' USING ERRCODE = 'P0002';
  END IF;
  IF b.status <> 'accepted' THEN RAISE EXCEPTION 'A booking is paid once the owner has accepted it.' USING ERRCODE = '22023'; END IF;
  IF b.currency <> 'INR' THEN RAISE EXCEPTION 'Only a booking in rupees can be paid for here.' USING ERRCODE = '22023'; END IF;
  IF b.total_minor < 100 THEN RAISE EXCEPTION 'This booking has nothing to pay online.' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('bookingId', b.id, 'ref', 'BK-' || b.num, 'listingId', b.listing_id, 'title', b.listing_title,
    'totalMinor', b.total_minor, 'feeMinor', b.fee_minor, 'coverMinor', b.cover_minor, 'depositMinor', b.deposit_minor,
    'payeeOrgId', b.poster_org_id, 'payeeName', left(app.org_display_name(b.poster_org_id), 200), 'commissionBps', app.market_commission_bps());
END;
$$;--> statement-breakpoint

-- When a rental booking was paid, for the studio that booked it and the studio that lent it; NULL while unpaid.
CREATE OR REPLACE FUNCTION app.market_booking_paid_at(p_booking uuid) RETURNS timestamptz
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT po.paid_at FROM public.payment_orders po JOIN public.listing_bookings b ON b.id = po.booking_id
  WHERE po.booking_id = p_booking AND po.status = 'paid' AND app.current_org() IN (b.booker_org_id, b.poster_org_id)
$$;--> statement-breakpoint

-- PAID. Called by the API only after Razorpay's signature checked out, with the payment id Razorpay named.
-- Does what the payment bought, once: a second call for the same payment answers what the first did.
CREATE OR REPLACE FUNCTION app.payment_order_paid(p_order uuid, p_payment text, p_method text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  o payment_orders; c cms_orders; e billing_extras; v_mode text; v_enough boolean; v_ends timestamptz; v_method text;
BEGIN
  SELECT * INTO o FROM payment_orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND OR o.org_id <> app.current_org() THEN RAISE EXCEPTION 'There is no such payment.' USING ERRCODE = 'P0002'; END IF;
  IF p_payment IS NULL OR p_payment !~ '^pay_[A-Za-z0-9]{1,40}$' THEN RAISE EXCEPTION 'That is not a Razorpay payment id.' USING ERRCODE = '22023'; END IF;
  IF o.status = 'paid' THEN
    RETURN jsonb_build_object('fresh', false, 'purpose', o.purpose, 'samePayment', o.razorpay_payment_id = p_payment);
  END IF;
  v_method := CASE WHEN p_method IS NOT NULL AND p_method ~ '^[a-z_]{2,20}$' THEN p_method END;
  UPDATE payment_orders SET status = 'paid', razorpay_payment_id = p_payment, payment_method = v_method, paid_at = now() WHERE id = o.id;
  IF o.purpose = 'credits' THEN
    INSERT INTO wallet_entries (org_id, kind, credits, payment_order_id, created_by) VALUES (o.org_id, 'topup', o.credits, o.id, o.user_id);
  ELSIF o.purpose = 'addon' THEN
    SELECT * INTO e FROM billing_extras WHERE key = o.extra_key;
    v_ends := now() + CASE WHEN o.cycle = 'yearly' THEN interval '1 year' ELSE interval '1 month' END;
    INSERT INTO org_addons (org_id, extra_key, storage_gb, seats, viewers, cycle, starts_at, ends_at, payment_order_id)
    VALUES (o.org_id, o.extra_key, coalesce(e.storage_gb, 0), CASE WHEN e.kind = 'seat' THEN 1 ELSE 0 END,
            CASE WHEN e.kind = 'viewer' THEN 1 ELSE 0 END, o.cycle, now(), v_ends, o.id);
  ELSIF o.purpose IN ('shop', 'marketplace') THEN
    SELECT * INTO c FROM cms_orders WHERE id = o.cms_order_id FOR UPDATE;
    -- The order's mode becomes the way Razorpay says it was paid, where that is one of sir's four.
    v_mode := CASE v_method WHEN 'upi' THEN 'upi' WHEN 'card' THEN 'card' WHEN 'netbanking' THEN 'net_banking' ELSE c.mode END;
    IF c.status IN ('pending', 'failed') THEN
      -- Stock moves when an order is first paid (0168), when there is stock to move. A paid order with too little
      -- stays paid with its stock not taken: shipping it takes the stock, once the product is restocked.
      v_enough := NOT EXISTS (SELECT 1 FROM (SELECT (i ->> 'productId')::uuid AS pid, sum((i ->> 'qty')::int) AS qty FROM jsonb_array_elements(c.items) i
                              WHERE i ->> 'productId' IS NOT NULL GROUP BY 1) x JOIN cms_shop_products p ON p.id = x.pid WHERE p.stock < x.qty);
      IF v_enough AND NOT c.stock_taken THEN
        UPDATE cms_shop_products p SET stock = p.stock - x.qty, sold = p.sold + x.qty, updated_at = now()
        FROM (SELECT (i ->> 'productId')::uuid AS pid, sum((i ->> 'qty')::int) AS qty FROM jsonb_array_elements(c.items) i
              WHERE i ->> 'productId' IS NOT NULL GROUP BY 1) x WHERE p.id = x.pid;
      END IF;
      UPDATE cms_orders SET status = 'paid', paid_at = now(), mode = v_mode,
        stock_taken = c.stock_taken OR v_enough, updated_at = now()
      WHERE id = c.id;
    END IF;
    IF o.purpose = 'marketplace' THEN
      UPDATE market_listings SET status = 'sold', updated_at = now() WHERE id = o.listing_id AND status = 'listed';
    END IF;
  END IF;
  RETURN jsonb_build_object('fresh', true, 'purpose', o.purpose, 'samePayment', true);
END;
$$;--> statement-breakpoint

-- Sir's order steps (0168), with one change: an ONLINE order is marked paid by its Razorpay payment and by
-- nothing else. Cash on delivery is marked paid by an admin, as before.
CREATE OR REPLACE FUNCTION app.cms_order_act(p_id uuid, p_verb text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); o cms_orders; v_to text; v_take boolean := false; v_give boolean := false;
BEGIN
  SELECT * INTO o FROM cms_orders WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such order.' USING ERRCODE = 'P0002'; END IF;
  IF p_verb = 'paid' THEN
    IF o.mode <> 'cod' THEN RAISE EXCEPTION 'An online order is marked paid when Razorpay confirms its payment, not by hand.' USING ERRCODE = '22023'; END IF;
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

-- ── the admin's side: prices, the commission, and payouts ──

CREATE OR REPLACE FUNCTION app.admin_set_plan_catalogue(p_key text, p_name text, p_monthly bigint, p_yearly bigint, p_offered boolean, p_badge text, p_reason text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_before jsonb; v_after jsonb;
BEGIN
  SELECT to_jsonb(c) - 'updated_by' - 'updated_at' INTO v_before FROM plan_catalogue c WHERE key = p_key FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such plan.' USING ERRCODE = 'P0002'; END IF;
  IF p_offered IS NULL THEN RAISE EXCEPTION 'Say whether the plan is offered.' USING ERRCODE = '22023'; END IF;
  IF NOT p_offered AND NOT EXISTS (SELECT 1 FROM plan_catalogue WHERE key <> p_key AND offered) THEN
    RAISE EXCEPTION 'At least one plan stays on offer.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_catalogue WHERE key <> p_key AND lower(name) = lower(btrim(coalesce(p_name, '')))) THEN
    RAISE EXCEPTION 'Another plan is already called %.', btrim(p_name) USING ERRCODE = '22023';
  END IF;
  UPDATE plan_catalogue SET name = btrim(p_name), monthly_minor = p_monthly, yearly_minor = p_yearly, offered = p_offered,
    badge = nullif(btrim(coalesce(p_badge, '')), ''), updated_by = v_admin, updated_at = now()
  WHERE key = p_key;
  SELECT to_jsonb(c) - 'updated_by' - 'updated_at' INTO v_after FROM plan_catalogue c WHERE key = p_key;
  PERFORM app.cms_audit(v_admin, 'plan.price', 'plan', p_key, p_reason, v_before, v_after);
  RETURN v_after;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.admin_set_billing_extra(p_key text, p_name text, p_description text, p_price bigint, p_offered boolean, p_badge text, p_reason text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_before jsonb; v_after jsonb;
BEGIN
  SELECT to_jsonb(e) - 'updated_by' - 'updated_at' INTO v_before FROM billing_extras e WHERE key = p_key FOR UPDATE;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such add-on or pack.' USING ERRCODE = 'P0002'; END IF;
  IF p_offered IS NULL THEN RAISE EXCEPTION 'Say whether it is offered.' USING ERRCODE = '22023'; END IF;
  UPDATE billing_extras SET name = btrim(coalesce(p_name, '')), description = nullif(btrim(coalesce(p_description, '')), ''), price_minor = p_price,
    offered = p_offered, badge = nullif(btrim(coalesce(p_badge, '')), ''), updated_by = v_admin, updated_at = now()
  WHERE key = p_key;
  SELECT to_jsonb(e) - 'updated_by' - 'updated_at' INTO v_after FROM billing_extras e WHERE key = p_key;
  PERFORM app.cms_audit(v_admin, 'plan.extra', 'plan', p_key, p_reason, v_before, v_after);
  RETURN v_after;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.admin_set_commission(p_bps integer, p_reason text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Settings'); v_before integer := app.market_commission_bps();
BEGIN
  IF p_bps IS NULL OR p_bps < 0 OR p_bps > 5000 THEN RAISE EXCEPTION 'The commission is 0%% to 50%%.' USING ERRCODE = '22023'; END IF;
  UPDATE platform_settings SET value = to_jsonb(p_bps), updated_by = v_admin, updated_at = now() WHERE key = 'market.commissionBps';
  PERFORM app.cms_audit(v_admin, 'setting.set', 'setting', 'market.commissionBps', p_reason,
    jsonb_build_object('commissionBps', v_before), jsonb_build_object('commissionBps', p_bps));
  RETURN p_bps;
END;
$$;--> statement-breakpoint

-- Every Marketplace and rental payment received: what belongs to whom, and what has been paid out.
CREATE OR REPLACE FUNCTION app.market_payouts_overview() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'commissionBps', app.market_commission_bps(),
    'items', coalesce((SELECT jsonb_agg(x ORDER BY x ->> 'paidAt' DESC, x ->> 'id') FROM (
      SELECT jsonb_build_object('id', po.id, 'ref', po.reference, 'kind', po.purpose, 'paidAt', po.paid_at, 'paymentId', po.razorpay_payment_id,
        'title', coalesce((SELECT o.items -> 0 ->> 'name' FROM cms_orders o WHERE o.id = po.cms_order_id),
                          (SELECT b.listing_title FROM listing_bookings b WHERE b.id = po.booking_id)),
        'amountMinor', po.amount_minor, 'payeeOrgId', po.payee_org_id,
        'payee', coalesce(app.org_display_name(po.payee_org_id), po.payee_name),
        'payeeEmail', (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = po.payee_org_id AND m.role = 'owner'
                       ORDER BY m.created_at, m.user_id LIMIT 1),
        'payerOrgId', po.org_id, 'payer', app.org_display_name(po.org_id),
        'grossMinor', po.payee_minor, 'commissionBps', po.commission_bps,
        'commissionMinor', round(po.payee_minor * po.commission_bps / 10000.0)::bigint,
        'owedMinor', po.payee_minor - round(po.payee_minor * po.commission_bps / 10000.0)::bigint,
        'paidOutMinor', coalesce((SELECT sum(p.amount_minor) FROM market_payouts p WHERE p.payment_order_id = po.id AND p.kind = 'earning'), 0),
        'depositMinor', coalesce(po.held_minor, 0),
        'depositReturnedMinor', coalesce((SELECT sum(p.amount_minor) FROM market_payouts p WHERE p.payment_order_id = po.id AND p.kind = 'deposit'), 0),
        'payouts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'amountMinor', p.amount_minor, 'method', p.method,
            'reference', p.reference, 'paidOn', p.paid_on, 'note', p.note, 'at', p.created_at) ORDER BY p.created_at, p.id)
          FROM market_payouts p WHERE p.payment_order_id = po.id), '[]'::jsonb)) AS x
      FROM payment_orders po WHERE po.status = 'paid' AND po.purpose IN ('marketplace', 'rental')) q), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- Record money paid out: earnings to the seller or lender, or a deposit back to the renter. Never more than is owed.
CREATE OR REPLACE FUNCTION app.market_record_payout(p_payment uuid, p_kind text, p_amount bigint, p_method text, p_reference text, p_paid_on date, p_note text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); po payment_orders; v_due bigint; v_done bigint; v_id uuid; v_payee uuid;
BEGIN
  SELECT * INTO po FROM payment_orders WHERE id = p_payment AND status = 'paid' AND purpose IN ('marketplace', 'rental') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such paid Marketplace or rental payment.' USING ERRCODE = 'P0002'; END IF;
  IF p_kind NOT IN ('earning', 'deposit') OR p_kind IS NULL THEN RAISE EXCEPTION 'A payout is the earnings or the deposit.' USING ERRCODE = '22023'; END IF;
  IF p_kind = 'deposit' AND po.purpose <> 'rental' THEN RAISE EXCEPTION 'Only a rental holds a deposit.' USING ERRCODE = '22023'; END IF;
  IF p_amount IS NULL OR p_amount < 1 THEN RAISE EXCEPTION 'A payout is ₹0.01 or more.' USING ERRCODE = '22023'; END IF;
  IF p_paid_on IS NULL OR p_paid_on > app.cms_today() THEN RAISE EXCEPTION 'The day it was paid is today or before.' USING ERRCODE = '22023'; END IF;
  v_due := CASE WHEN p_kind = 'earning' THEN po.payee_minor - round(po.payee_minor * po.commission_bps / 10000.0)::bigint ELSE coalesce(po.held_minor, 0) END;
  SELECT coalesce(sum(amount_minor), 0) INTO v_done FROM market_payouts WHERE payment_order_id = po.id AND kind = p_kind;
  IF v_done + p_amount > v_due THEN
    RAISE EXCEPTION 'That is more than is owed: % paise owed, % already paid out.', v_due, v_done USING ERRCODE = '22023';
  END IF;
  -- Earnings go to the studio that listed it; a deposit goes back to the studio that rented it.
  v_payee := CASE WHEN p_kind = 'earning' THEN po.payee_org_id ELSE po.org_id END;
  INSERT INTO market_payouts (payment_order_id, kind, payee_org_id, amount_minor, method, reference, paid_on, note, recorded_by)
  VALUES (po.id, p_kind, v_payee, p_amount, p_method, nullif(btrim(coalesce(p_reference, '')), ''), p_paid_on, nullif(btrim(coalesce(p_note, '')), ''), v_admin)
  RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'order.payout', 'order', po.reference, NULL,
    jsonb_build_object('paidOutMinor', v_done), jsonb_build_object('paidOutMinor', v_done + p_amount, 'kind', p_kind, 'method', p_method));
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- The paying studios by plan and cycle, for the platform console's monthly total: a yearly plan counts a twelfth.
CREATE OR REPLACE FUNCTION app.admin_paying_cycles() RETURNS TABLE (plan text, cycle text, n bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN QUERY SELECT s.plan, coalesce(s.billing_cycle, 'monthly'), count(*) FROM public.subscriptions s
    WHERE s.razorpay_subscription_id IS NOT NULL AND s.status IN ('active', 'past_due') GROUP BY 1, 2;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.plan_name(text), app.razorpay_plan_for(text, text, bigint), app.razorpay_plan_record(text, text, text, bigint),
  app.razorpay_plan_of(text), app.payment_order_of(text), app.wallet_balance(), app.wallet_spend(integer, text),
  app.market_commission_bps(), app.market_buy(uuid, text, text, text), app.market_booking_payable(uuid), app.market_booking_paid_at(uuid),
  app.payment_order_paid(uuid, text, text), app.admin_set_plan_catalogue(text, text, bigint, bigint, boolean, text, text),
  app.admin_set_billing_extra(text, text, text, bigint, boolean, text, text), app.admin_set_commission(integer, text),
  app.market_payouts_overview(), app.market_record_payout(uuid, text, bigint, text, text, date, text), app.admin_paying_cycles() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.plan_name(text), app.razorpay_plan_for(text, text, bigint), app.razorpay_plan_record(text, text, text, bigint),
  app.razorpay_plan_of(text), app.payment_order_of(text), app.wallet_balance(), app.wallet_spend(integer, text),
  app.market_commission_bps(), app.market_buy(uuid, text, text, text), app.market_booking_payable(uuid), app.market_booking_paid_at(uuid),
  app.payment_order_paid(uuid, text, text), app.admin_set_plan_catalogue(text, text, bigint, bigint, boolean, text, text),
  app.admin_set_billing_extra(text, text, text, bigint, boolean, text, text), app.admin_set_commission(integer, text),
  app.market_payouts_overview(), app.market_record_payout(uuid, text, bigint, text, text, date, text), app.admin_paying_cycles() TO costume_app;
