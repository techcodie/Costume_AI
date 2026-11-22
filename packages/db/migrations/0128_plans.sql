-- 0128 · Update 5, Prompt 11 — plans, payments and limits (D14, D33, D38).
--
-- preview36's pricing, made true: every organisation has a plan and a status,
-- its use is counted from the rows it keeps, a paid plan is a Razorpay
-- subscription, and every payment gets a GST invoice with a number that is
-- unique for the financial year.
--
-- ── every organisation has a subscription row, however it was made ──
--
-- A trigger on `orgs` gives a new organisation a 14-day Plus trial, so an
-- organisation made by sign-up, by a seed script or by a test cannot be
-- without one. `app.auth_create_org` then turns a student's own organisation
-- into the free Student plan (D33). Organisations that exist when this runs
-- get the same: a student's is on the Student plan, every other one starts a
-- 14-day trial today. A platform administrator extends a trial or sets a plan
-- at /admin/orgs.
--
-- `orgs.plan` (0000, default 'free', never read) becomes a mirror of
-- `subscriptions.plan`, written by one trigger and by nothing else, so the two
-- cannot disagree.
--
-- ── read-only is a status, and nothing is ever deleted for not paying ──
--
-- A trial that ends unpaid, or a subscription whose payments stopped
-- (Razorpay's `halted`), makes the organisation read-only: the API refuses new
-- work with 402 and every row stays where it is.
--
-- ── an invoice keeps what it was issued with ──
--
-- The parties and the place of supply are copied onto the invoice when it is
-- issued. A billing profile edited later must not rewrite an invoice already
-- sent; the PDF is generated once and kept (`pdf_file_id`, RESTRICT).
-- Numbers come from `invoice_sequences` inside the issuing transaction, so a
-- failed issue rolls its number back and the series has no gaps.
-- `CAI/2026-27/0001` is 16 characters, the most GST allows (CBIC, Rule 46),
-- so a financial year stops at 9999 invoices rather than printing a 17th.
--
-- ── platform settings arrive here, not in 0129 ──
--
-- The pack creates `platform_settings` in Prompt 12, but the invoice needs the
-- company's legal name, GSTIN, state and address now, and checkout needs the
-- three policies Razorpay asks for (Appendix F, items 4 and 12). The table is
-- created here with the pack's shape and those keys; 0129 adds the care keys.
--
-- ── usage is read, never kept ──
--
-- The view `org_usage` counts what an organisation holds. Storage is every
-- stored object that records its size, counted once per storage key (pictures
-- are stored by content, so the same picture kept twice takes its space once).
-- Objects stored with no size recorded (`costume_images`,
-- `design_request_concepts`, a workshop's cover picture) are not counted, and
-- the build log says so.
CREATE TABLE "platform_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_key_shape" CHECK ("key" ~ '^[a-z]+\.[A-Za-z]+$' AND length("key") <= 60),
	CONSTRAINT "platform_settings_company_name" CHECK ("key" <> 'company.legalName' OR "value" IS NULL
	  OR (jsonb_typeof("value") = 'string' AND btrim("value" #>> '{}') <> '' AND length("value" #>> '{}') <= 200)),
	CONSTRAINT "platform_settings_company_gstin" CHECK ("key" <> 'company.gstin' OR "value" IS NULL
	  OR (jsonb_typeof("value") = 'string' AND ("value" #>> '{}') ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')),
	CONSTRAINT "platform_settings_company_state" CHECK ("key" <> 'company.state' OR "value" IS NULL
	  OR (jsonb_typeof("value") = 'string' AND ("value" #>> '{}') IN ('01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','26','27','29','30','31','32','33','34','35','36','37','38','97'))),
	CONSTRAINT "platform_settings_company_address" CHECK ("key" <> 'company.address' OR "value" IS NULL
	  OR (jsonb_typeof("value") = 'string' AND btrim("value" #>> '{}') <> '' AND length("value" #>> '{}') <= 500)),
	CONSTRAINT "platform_settings_legal_text" CHECK ("key" NOT LIKE 'legal.%' OR "value" IS NULL
	  OR (jsonb_typeof("value") = 'string' AND btrim("value" #>> '{}') <> '' AND length("value" #>> '{}') <= 100000))
);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "platform_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Read by every signed-in member of any organisation, as `content_types` is
-- (0074): the predicate names `app.current_org()`, so a read with no context
-- raises rather than answering. No write policy and no write grant: written
-- only through `app.set_platform_setting`, which requires a platform
-- administrator. The public policies are read through `app.public_policy`.
CREATE POLICY "platform_settings_readable_by_all" ON "platform_settings" FOR SELECT USING (app.current_org() IS NOT NULL);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "platform_settings" FROM costume_app;--> statement-breakpoint
-- The company's details for GST invoices, and the three policies Razorpay
-- requires before it takes a payment (Appendix F, items 4 and 12). NULL until
-- the owner sets them; checkout stays off until all seven are set.
INSERT INTO "platform_settings" ("key", "value") VALUES ('company.legalName', NULL), ('company.gstin', NULL), ('company.state', NULL), ('company.address', NULL),
  ('legal.terms', NULL), ('legal.privacy', NULL), ('legal.refunds', NULL), ('legal.cookies', NULL);--> statement-breakpoint
-- Enterprise limits: four whole numbers, nothing else. Total: never NULL.
CREATE OR REPLACE FUNCTION app.plan_limits_valid(p jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN false; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p)) <> 4 THEN RETURN false; END IF;
  FOREACH k IN ARRAY ARRAY['storageGb','generations','scripts','productions'] LOOP
    IF NOT (p ? k) OR jsonb_typeof(p -> k) <> 'number' THEN RETURN false; END IF;
    IF (p ->> k)::numeric <> trunc((p ->> k)::numeric) OR (p ->> k)::numeric < 0 OR (p ->> k)::numeric > 1000000 THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"plan" text NOT NULL,
	"status" text NOT NULL,
	"trial_ends_at" timestamp with time zone,
	"current_period_start" timestamp with time zone,
	"current_period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"scheduled_plan" text,
	"razorpay_customer_id" text,
	"razorpay_subscription_id" text,
	"custom_limits" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_plan_valid" CHECK ("plan" IN ('plus','gold','platinum','enterprise','student')),
	CONSTRAINT "subscriptions_status_valid" CHECK ("status" IN ('trialing','active','past_due','cancelled','read_only')),
	CONSTRAINT "subscriptions_trial_has_end" CHECK ("status" <> 'trialing' OR "trial_ends_at" IS NOT NULL),
	CONSTRAINT "subscriptions_period_whole" CHECK (("current_period_start" IS NULL) = ("current_period_end" IS NULL)
	  AND ("current_period_start" IS NULL OR "current_period_end" > "current_period_start")),
	-- Enterprise, and only Enterprise, carries its own limits.
	CONSTRAINT "subscriptions_enterprise_iff_limits" CHECK (("plan" = 'enterprise') = ("custom_limits" IS NOT NULL)),
	CONSTRAINT "subscriptions_custom_limits_valid" CHECK ("custom_limits" IS NULL OR app.plan_limits_valid("custom_limits")),
	-- A downgrade waiting for the period end names a different paid plan.
	CONSTRAINT "subscriptions_scheduled_plan_valid" CHECK ("scheduled_plan" IS NULL
	  OR ("scheduled_plan" IN ('plus','gold','platinum') AND "scheduled_plan" <> "plan")),
	CONSTRAINT "subscriptions_razorpay_ids_shape" CHECK (("razorpay_subscription_id" IS NULL OR "razorpay_subscription_id" ~ '^sub_[A-Za-z0-9]{1,40}$')
	  AND ("razorpay_customer_id" IS NULL OR "razorpay_customer_id" ~ '^cust_[A-Za-z0-9]{1,40}$')),
	-- The Student plan is free (D33): never a payment, never a trial.
	CONSTRAINT "subscriptions_student_free" CHECK ("plan" <> 'student' OR ("razorpay_subscription_id" IS NULL AND "status" = 'active'))
);--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_org_once" ON "subscriptions" ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_razorpay_once" ON "subscriptions" ("razorpay_subscription_id");--> statement-breakpoint
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "subscriptions_org_isolation" ON "subscriptions" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "billing_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"legal_name" text NOT NULL,
	"gstin" text,
	"address_line1" text NOT NULL,
	"address_line2" text,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"pin" text NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_profiles_legal_name_usable" CHECK (btrim("legal_name") <> '' AND length("legal_name") <= 200),
	-- NULL first: a person or a business without GST registration has none.
	CONSTRAINT "billing_profiles_gstin_shape" CHECK ("gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
	-- A GSTIN begins with its state's code.
	CONSTRAINT "billing_profiles_gstin_in_state" CHECK ("gstin" IS NULL OR left("gstin", 2) = "state"),
	CONSTRAINT "billing_profiles_address_usable" CHECK (btrim("address_line1") <> '' AND length("address_line1") <= 200
	  AND ("address_line2" IS NULL OR (btrim("address_line2") <> '' AND length("address_line2") <= 200))),
	CONSTRAINT "billing_profiles_city_usable" CHECK (btrim("city") <> '' AND length("city") <= 100),
	-- The GST state and union-territory codes in use (25 and 28 are retired).
	CONSTRAINT "billing_profiles_state_valid" CHECK ("state" IN ('01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20','21','22','23','24','26','27','29','30','31','32','33','34','35','36','37','38','97')),
	CONSTRAINT "billing_profiles_pin_shape" CHECK ("pin" ~ '^[1-9][0-9]{5}$')
);--> statement-breakpoint
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_profiles_org_once" ON "billing_profiles" ("org_id");--> statement-breakpoint
ALTER TABLE "billing_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "billing_profiles_org_isolation" ON "billing_profiles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- One counter per financial year, for the whole company: the GST series is
-- the supplier's, not each customer's. Reached only through
-- `app.next_invoice_number`.
CREATE TABLE "invoice_sequences" (
	"financial_year" text PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "invoice_sequences_year_shape" CHECK ("financial_year" ~ '^[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "invoice_sequences_number_range" CHECK ("last_number" >= 1 AND "last_number" <= 9999)
);--> statement-breakpoint
ALTER TABLE "invoice_sequences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_sequences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Impossible on purpose — a financial year is never an organisation's id — and
-- it names `app.current_org()`, so a read with no context raises as every
-- table's does. `X AND false` would be folded away by the planner and never
-- raise; a column comparison is not.
CREATE POLICY "invoice_sequences_functions_only" ON "invoice_sequences" FOR ALL
  USING (financial_year = app.current_org()::text) WITH CHECK (financial_year = app.current_org()::text);--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "invoice_sequences" FROM costume_app;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"number" text NOT NULL,
	"plan" text NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"cgst_minor" bigint DEFAULT 0 NOT NULL,
	"sgst_minor" bigint DEFAULT 0 NOT NULL,
	"igst_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"bill_to_name" text NOT NULL,
	"bill_to_gstin" text,
	"place_of_supply" text NOT NULL,
	"supplier_name" text NOT NULL,
	"supplier_gstin" text NOT NULL,
	"supplier_state" text NOT NULL,
	"razorpay_payment_id" text,
	"pdf_file_id" uuid,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_number_shape" CHECK ("number" ~ '^CAI/[0-9]{4}-[0-9]{2}/[0-9]{4}$'),
	CONSTRAINT "invoices_plan_valid" CHECK ("plan" IN ('plus','gold','platinum')),
	CONSTRAINT "invoices_period_ordered" CHECK ("period_end" > "period_start"),
	CONSTRAINT "invoices_amounts_non_negative" CHECK ("subtotal_minor" >= 0 AND "cgst_minor" >= 0 AND "sgst_minor" >= 0 AND "igst_minor" >= 0),
	CONSTRAINT "invoices_total_adds_up" CHECK ("total_minor" = "subtotal_minor" + "cgst_minor" + "sgst_minor" + "igst_minor"),
	CONSTRAINT "invoices_one_kind_of_gst" CHECK (("igst_minor" = 0) OR ("cgst_minor" = 0 AND "sgst_minor" = 0)),
	-- Inside the company's state: CGST + SGST. Outside it: IGST. Both kinds at
	-- once is one_kind_of_gst's to refuse, so this rule starts where that one
	-- stops — two CHECKs that refuse the same row would leave one of them
	-- never seen refusing anything.
	CONSTRAINT "invoices_gst_follows_place" CHECK (("igst_minor" <> 0 AND ("cgst_minor" <> 0 OR "sgst_minor" <> 0))
	  OR (("place_of_supply" = "supplier_state" OR ("cgst_minor" = 0 AND "sgst_minor" = 0))
	      AND ("place_of_supply" <> "supplier_state" OR "igst_minor" = 0))),
	CONSTRAINT "invoices_currency_inr" CHECK ("currency" = 'INR'),
	CONSTRAINT "invoices_parties_usable" CHECK (btrim("bill_to_name") <> '' AND length("bill_to_name") <= 200
	  AND btrim("supplier_name") <> '' AND length("supplier_name") <= 200),
	CONSTRAINT "invoices_gstins_shape" CHECK ("supplier_gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
	  AND ("bill_to_gstin" IS NULL OR "bill_to_gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')),
	CONSTRAINT "invoices_states_shape" CHECK ("place_of_supply" ~ '^[0-9]{2}$' AND "supplier_state" ~ '^[0-9]{2}$'),
	CONSTRAINT "invoices_payment_shape" CHECK ("razorpay_payment_id" IS NULL OR "razorpay_payment_id" ~ '^pay_[A-Za-z0-9]{1,40}$')
);--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_pdf_file_id_fk" FOREIGN KEY ("pdf_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_number_once" ON "invoices" ("number");--> statement-breakpoint
-- One invoice per payment: Razorpay may deliver a webhook more than once.
CREATE UNIQUE INDEX "invoices_payment_once" ON "invoices" ("razorpay_payment_id");--> statement-breakpoint
CREATE INDEX "invoices_org_issued" ON "invoices" ("org_id","issued_at");--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "invoices_org_isolation" ON "invoices" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- Every webhook delivery Razorpay made, by its event id: a second delivery of
-- the same event is recognised and changes nothing, and an event that names
-- no subscription of ours is kept and counted rather than dropped. Not scoped
-- to an organisation — `matched_org_id` says which one it was for, if any.
CREATE TABLE "billing_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"event" text NOT NULL,
	"matched_org_id" uuid,
	"razorpay_subscription_id" text,
	"outcome" text DEFAULT 'received' NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_events_event_id_usable" CHECK (btrim("event_id") <> '' AND length("event_id") <= 100),
	CONSTRAINT "billing_events_event_usable" CHECK ("event" ~ '^[a-z_]+\.[a-z_]+$' AND length("event") <= 60),
	CONSTRAINT "billing_events_outcome_valid" CHECK ("outcome" IN ('received','applied','ignored','unmatched','failed')),
	-- Unmatched means exactly that: no organisation.
	CONSTRAINT "billing_events_unmatched_iff_no_org" CHECK (("outcome" = 'unmatched') = ("matched_org_id" IS NULL))
);--> statement-breakpoint
ALTER TABLE "billing_events" ADD CONSTRAINT "billing_events_matched_org_id_orgs_id_fk" FOREIGN KEY ("matched_org_id") REFERENCES "orgs"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "billing_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "billing_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Impossible on purpose, and naming `app.current_org()` (see invoice_sequences):
-- an event id is never empty (billing_events_event_id_usable).
CREATE POLICY "billing_events_functions_only" ON "billing_events" FOR ALL
  USING (event_id = app.current_org()::text AND event_id = '') WITH CHECK (event_id = app.current_org()::text AND event_id = '');--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "billing_events" FROM costume_app;--> statement-breakpoint
-- ── orgs.plan mirrors the subscription, written here and nowhere else ──
UPDATE "orgs" SET "plan" = 'plus' WHERE "plan" NOT IN ('plus','gold','platinum','enterprise','student');--> statement-breakpoint
ALTER TABLE "orgs" ALTER COLUMN "plan" SET DEFAULT 'plus';--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_plan_valid" CHECK ("plan" IN ('plus','gold','platinum','enterprise','student'));--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.subscriptions_mirror_plan() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.orgs SET plan = NEW.plan WHERE id = NEW.org_id AND plan IS DISTINCT FROM NEW.plan;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "subscriptions_mirror_plan" AFTER INSERT OR UPDATE OF "plan" ON "subscriptions"
  FOR EACH ROW EXECUTE FUNCTION app.subscriptions_mirror_plan();--> statement-breakpoint
-- A new organisation starts a 14-day Plus trial (D14).
CREATE OR REPLACE FUNCTION app.orgs_start_trial() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.subscriptions (org_id, plan, status, trial_ends_at)
  VALUES (NEW.id, 'plus', 'trialing', now() + interval '14 days')
  ON CONFLICT (org_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "orgs_start_trial" AFTER INSERT ON "orgs"
  FOR EACH ROW EXECUTE FUNCTION app.orgs_start_trial();--> statement-breakpoint
-- The organisations that exist now: a student's own is on the free Student
-- plan (D33); every other one starts its 14-day trial today.
INSERT INTO "subscriptions" ("org_id", "plan", "status", "trial_ends_at")
SELECT o.id,
       CASE WHEN own.persona = 'student' THEN 'student' ELSE 'plus' END,
       CASE WHEN own.persona = 'student' THEN 'active' ELSE 'trialing' END,
       CASE WHEN own.persona = 'student' THEN NULL ELSE now() + interval '14 days' END
FROM "orgs" o
LEFT JOIN LATERAL (
  SELECT u.persona FROM "memberships" m JOIN "users" u ON u.id = m.user_id
  WHERE m.org_id = o.id AND m.role = 'owner' ORDER BY m.created_at, m.user_id LIMIT 1
) own ON true
ON CONFLICT ("org_id") DO NOTHING;--> statement-breakpoint
-- 0123's function, with one step added: a student's own organisation is on
-- the Student plan from the start, not on a trial (D33).
CREATE OR REPLACE FUNCTION app.auth_create_org(p_user uuid, p_name text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE oid uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.orgs (id, org_id, name) VALUES (oid, oid, left(coalesce(nullif(btrim(p_name), ''), 'My studio'), 120));
  INSERT INTO public.memberships (org_id, user_id, role) VALUES (oid, p_user, 'owner');
  IF EXISTS (SELECT 1 FROM public.users WHERE id = p_user AND persona = 'student') THEN
    UPDATE public.subscriptions SET plan = 'student', status = 'active', trial_ends_at = NULL, updated_at = now() WHERE org_id = oid;
  END IF;
  RETURN oid;
END;
$$;--> statement-breakpoint
-- ── what an organisation holds ──
--
-- One row per organisation the caller can see (security_invoker: the
-- caller's row-level security applies, so a member sees their own). Every
-- subquery also names its organisation, so the view is equally right when a
-- platform administrator's function reads it across organisations.
--
-- The generations period is the paid period while one is running, otherwise
-- the calendar month (UTC), the same months the AI budget uses.
CREATE VIEW "org_usage" WITH (security_invoker = true) AS
SELECT o.id AS org_id,
  coalesce((
    SELECT sum(d.size) FROM (
      SELECT DISTINCT ON (x.k) x.k, x.size FROM (
        SELECT storage_key AS k, byte_size::bigint AS size FROM org_files WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM scripts WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM moodboard_images WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM moodboard_image_edits WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM vendor_documents WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM library_items WHERE org_id = o.id
        UNION ALL SELECT file_storage_key, file_byte_size FROM patterns WHERE org_id = o.id
        UNION ALL SELECT preview_storage_key, preview_byte_size FROM patterns WHERE org_id = o.id
        UNION ALL SELECT image_storage_key, image_byte_size FROM messages WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM inventory_items WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM brands WHERE org_id = o.id
        UNION ALL SELECT photo_storage_key, photo_byte_size FROM character_profiles WHERE org_id = o.id
        UNION ALL SELECT file_storage_key, file_byte_size FROM assignment_submissions WHERE org_id = o.id
        UNION ALL SELECT image_storage_key, image_byte_size FROM community_posts WHERE org_id = o.id
        UNION ALL SELECT cover_storage_key, cover_byte_size FROM projects WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM tailor_request_files WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM measurement_charts WHERE org_id = o.id
        UNION ALL SELECT storage_key, byte_size FROM measurement_guide_images WHERE org_id = o.id
      ) x WHERE x.k IS NOT NULL AND x.size IS NOT NULL
      ORDER BY x.k, x.size DESC
    ) d
  ), 0)::bigint AS storage_bytes,
  (SELECT count(*) FROM scripts WHERE org_id = o.id)::integer AS scripts,
  (SELECT count(*) FROM projects WHERE org_id = o.id)::integer AS productions,
  p.period_start,
  p.period_end,
  (SELECT count(*) FROM image_generations g WHERE g.org_id = o.id AND g.created_at >= p.period_start AND g.created_at < p.period_end)::integer AS generations
FROM orgs o
LEFT JOIN subscriptions s ON s.org_id = o.id
CROSS JOIN LATERAL (
  SELECT
    CASE WHEN s.current_period_start IS NOT NULL AND now() < s.current_period_end THEN s.current_period_start
         ELSE date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' END AS period_start,
    CASE WHEN s.current_period_start IS NOT NULL AND now() < s.current_period_end THEN s.current_period_end
         ELSE (date_trunc('month', now() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC' END AS period_end
) p;--> statement-breakpoint
-- ── invoice numbers ──
--
-- The next number in the financial year's series, inside the caller's
-- transaction: a failed issue rolls its number back.
CREATE OR REPLACE FUNCTION app.next_invoice_number(p_year text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE n integer;
BEGIN
  IF p_year IS NULL OR p_year !~ '^[0-9]{4}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'A financial year is written 2026-27.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.invoice_sequences (financial_year, last_number) VALUES (p_year, 1)
  ON CONFLICT (financial_year) DO UPDATE SET last_number = public.invoice_sequences.last_number + 1
  RETURNING last_number INTO n;
  RETURN 'CAI/' || p_year || '/' || lpad(n::text, 4, '0');
END;
$$;--> statement-breakpoint
-- ── webhook deliveries ──
--
-- The organisation a Razorpay subscription is ours for, and the owner who
-- acts for it. No row when it is not ours, or nobody owns that organisation.
CREATE OR REPLACE FUNCTION app.billing_org_of(p_subscription text) RETURNS TABLE (org_id uuid, owner_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.org_id, m.user_id FROM public.subscriptions s
  JOIN LATERAL (SELECT mm.user_id FROM public.memberships mm WHERE mm.org_id = s.org_id AND mm.role = 'owner'
                ORDER BY mm.created_at, mm.user_id LIMIT 1) m ON true
  WHERE s.razorpay_subscription_id = p_subscription
$$;--> statement-breakpoint
-- Record a delivery once, in the caller's transaction: false for a repeat.
-- Recorded with the work it causes, so a delivery that fails leaves no
-- record and Razorpay's next delivery is applied.
CREATE OR REPLACE FUNCTION app.billing_event_record(p_event_id text, p_event text, p_org uuid, p_subscription text, p_outcome text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_inserted integer;
BEGIN
  INSERT INTO public.billing_events (event_id, event, matched_org_id, razorpay_subscription_id, outcome)
  VALUES (p_event_id, p_event, p_org, p_subscription, p_outcome)
  ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted = 1;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.billing_event_outcome(p_event_id text, p_outcome text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.billing_events SET outcome = p_outcome WHERE event_id = p_event_id AND matched_org_id IS NOT NULL
$$;--> statement-breakpoint
-- ── platform administration (D39) ──
CREATE OR REPLACE FUNCTION app.require_plans_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v AND is_platform_admin) THEN
    RAISE EXCEPTION 'Plans and platform settings are set by the platform''s administrators.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.set_platform_setting(p_key text, p_value jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_plans_admin();
BEGIN
  UPDATE platform_settings SET value = p_value, updated_by = v_admin, updated_at = now() WHERE key = p_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no such setting.' USING ERRCODE = 'P0002';
  END IF;
END;
$$;--> statement-breakpoint
-- A policy's text for anyone, signed in or not (Razorpay asks for the terms,
-- privacy and refund pages to be public). Only the `legal.` keys.
CREATE OR REPLACE FUNCTION app.public_policy(p_key text) RETURNS TABLE (value jsonb, updated_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT s.value, s.updated_at FROM public.platform_settings s WHERE s.key = p_key AND s.key LIKE 'legal.%'
$$;--> statement-breakpoint
-- Every organisation, its plan and what it holds.
CREATE OR REPLACE FUNCTION app.admin_orgs_overview()
  RETURNS TABLE (org_id uuid, org_name text, source text, created_at timestamptz, plan text, status text,
                 trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean,
                 scheduled_plan text, custom_limits jsonb, paying boolean, members bigint,
                 storage_bytes bigint, scripts integer, productions integer, generations integer)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_plans_admin();
  RETURN QUERY
  SELECT o.id, o.name, o.source, o.created_at, s.plan, s.status, s.trial_ends_at, s.current_period_end,
         s.cancel_at_period_end, s.scheduled_plan, s.custom_limits, s.razorpay_subscription_id IS NOT NULL,
         (SELECT count(*) FROM memberships m WHERE m.org_id = o.id),
         u.storage_bytes, u.scripts, u.productions, u.generations
  FROM orgs o
  JOIN subscriptions s ON s.org_id = o.id
  JOIN org_usage u ON u.org_id = o.id
  ORDER BY o.created_at DESC, o.id;
END;
$$;--> statement-breakpoint
-- Webhook deliveries that named no subscription of ours.
CREATE OR REPLACE FUNCTION app.admin_billing_unmatched() RETURNS bigint
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_plans_admin();
  RETURN (SELECT count(*) FROM billing_events WHERE outcome = 'unmatched');
END;
$$;--> statement-breakpoint
-- Set an organisation's plan by hand: a grant, not a payment, so it is
-- active with no period. Enterprise needs its limits in the same call.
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
         updated_at = now()
  WHERE org_id = p_org;
END;
$$;--> statement-breakpoint
-- Extend (or restart) a trial: from its end, or from now if it has ended.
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
      plan = CASE WHEN plan IN ('enterprise','student') THEN 'plus' ELSE plan END,
      custom_limits = NULL, updated_at = now()
  WHERE org_id = p_org AND razorpay_subscription_id IS NULL
  RETURNING trial_ends_at INTO v_end;
  IF v_end IS NULL THEN
    RAISE EXCEPTION 'This organisation pays through Razorpay, so its trial cannot be extended. Set its plan instead.' USING ERRCODE = '22023';
  END IF;
  RETURN v_end;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_set_custom_limits(p_org uuid, p_limits jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_plans_admin();
  UPDATE subscriptions SET custom_limits = p_limits, updated_at = now() WHERE org_id = p_org AND plan = 'enterprise';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an Enterprise plan has its own limits. Set the plan to Enterprise first.' USING ERRCODE = '22023';
  END IF;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.next_invoice_number(text), app.billing_org_of(text), app.billing_event_record(text, text, uuid, text, text), app.billing_event_outcome(text, text),
  app.require_plans_admin(), app.set_platform_setting(text, jsonb), app.public_policy(text), app.admin_orgs_overview(), app.admin_billing_unmatched(),
  app.admin_set_plan(uuid, text, jsonb), app.admin_extend_trial(uuid, integer), app.admin_set_custom_limits(uuid, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.next_invoice_number(text), app.billing_org_of(text), app.billing_event_record(text, text, uuid, text, text), app.billing_event_outcome(text, text),
  app.require_plans_admin(), app.set_platform_setting(text, jsonb), app.public_policy(text), app.admin_orgs_overview(), app.admin_billing_unmatched(),
  app.admin_set_plan(uuid, text, jsonb), app.admin_extend_trial(uuid, integer), app.admin_set_custom_limits(uuid, jsonb) TO costume_app;
