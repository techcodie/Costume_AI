-- 0138 · Preview36 completion — Courier Partners' Shiprocket connection (23 November 2026).
-- packages/db is Ritik's; proposed for his review.
--
-- preview36 draws Courier Partners with Shiprocket connected (7834–7857):
-- shipments, labels and tracking from inside the app. Two tables:
--
--   shiprocket_connections  one studio's own Shiprocket account, by its API user
--   shiprocket_bookings     one shipment row booked through that account: the
--                           ids Shiprocket gave it, the AWB, the courier
--                           Shiprocket assigned, the pickup, the label, the
--                           latest tracking, and the last refusal in words
--
-- Every endpoint and field the API uses is from Shiprocket's own API
-- documentation (https://apidocs.shiprocket.in/, read 23 November 2026); the
-- build log lists them.
--
-- ── ONE CONNECTION PER STUDIO, AND ITS SECRET NEVER IN THE CLEAR ──
--
-- The design connects "your Shiprocket account", so each studio brings its own
-- (its wallet pays, its pickup addresses are its own). `login_secret_enc` holds
-- the API user's email and password, AES-256-GCM encrypted by the API with
-- SHIPROCKET_CREDENTIALS_KEY and a fresh nonce, as `v1:<nonce>:<ciphertext>:<tag>`
-- (base64) — the shape 0089 uses for Pinterest. The CHECK refuses anything
-- else, so a plain value cannot be written by mistake. `session_token_enc` is
-- the token Shiprocket issued (valid ten days, by its documentation), encrypted
-- the same way. `updates_token_hmac` is never the tracking-update token itself:
-- it is HMAC-SHA256 of it under the server key, compared in constant time.
-- The column names carry "secret" and "token" on purpose: a studio export
-- leaves such columns out (apps/api/src/org/jobs.ts).
--
-- ── A BOOKING IS KEYED BY ITS SHIPMENT, AND MATCHED BY ITS AWB ──
--
-- One booking per shipment (`shipment_id` UNIQUE; deleting the shipment deletes
-- it). Shiprocket's tracking updates name the AWB, so (org_id, awb_code) is
-- unique: an update can only ever touch the one booking in the studio whose
-- connection it arrived on. The order exists before the AWB, the AWB before a
-- pickup, a label or tracking — each CHECK says so, NULL first.
--
-- ── A REFUSAL IS A RECORDED STATE ──
--
-- `last_error` keeps Shiprocket's refusal in words, with the step it stopped
-- at, so the shipment says why rather than looking untouched.
--
-- Every CHECK decides NULL first; each is watched refusing its row in
-- packages/db/test/constraints.test.ts.

-- ── shiprocket_connections ──
CREATE TABLE "shiprocket_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"login_secret_enc" text NOT NULL,
	"session_token_enc" text,
	"session_expires_at" timestamp with time zone,
	"updates_token_hmac" text,
	"status" text DEFAULT 'active' NOT NULL,
	"connected_by" uuid NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shiprocket_connections_org_once" UNIQUE ("org_id"),
	CONSTRAINT "shiprocket_connections_secret_encrypted" CHECK (
	  "login_secret_enc" IS NOT NULL AND "login_secret_enc" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'
	),
	CONSTRAINT "shiprocket_connections_session_whole" CHECK (
	  ("session_token_enc" IS NULL AND "session_expires_at" IS NULL)
	  OR ("session_token_enc" IS NOT NULL AND "session_expires_at" IS NOT NULL
	      AND "session_token_enc" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$')
	),
	CONSTRAINT "shiprocket_connections_updates_hmac_shape" CHECK (
	  "updates_token_hmac" IS NULL OR "updates_token_hmac" ~ '^[0-9a-f]{64}$'
	),
	CONSTRAINT "shiprocket_connections_status_valid" CHECK ("status" IS NOT NULL AND "status" IN ('active', 'needs_reconnect'))
);--> statement-breakpoint
ALTER TABLE "shiprocket_connections" ADD CONSTRAINT "shiprocket_connections_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shiprocket_connections" ADD CONSTRAINT "shiprocket_connections_connected_by_users_id_fk"
  FOREIGN KEY ("connected_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "shiprocket_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shiprocket_connections" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shiprocket_connections_org_isolation" ON "shiprocket_connections" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── shiprocket_bookings ──
CREATE TABLE "shiprocket_bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"shipment_id" uuid NOT NULL,
	"sr_order_id" bigint,
	"sr_shipment_id" bigint,
	"awb_code" text,
	"courier_name" text,
	"pickup_scheduled_for" text,
	"pickup_reference" text,
	"manifest_url" text,
	"label_url" text,
	"status_code" integer,
	"status_label" text,
	"etd" text,
	"activities" jsonb,
	"tracked_at" timestamp with time zone,
	"last_error" text,
	"last_error_step" text,
	"last_error_at" timestamp with time zone,
	"booked_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shiprocket_bookings_shipment_once" UNIQUE ("shipment_id"),
	CONSTRAINT "shiprocket_bookings_awb_once" UNIQUE ("org_id", "awb_code"),
	CONSTRAINT "shiprocket_bookings_ids_whole" CHECK (
	  ("sr_order_id" IS NULL AND "sr_shipment_id" IS NULL)
	  OR ("sr_order_id" IS NOT NULL AND "sr_shipment_id" IS NOT NULL AND "sr_order_id" > 0 AND "sr_shipment_id" > 0)
	),
	CONSTRAINT "shiprocket_bookings_awb_after_order" CHECK (
	  "awb_code" IS NULL OR ("sr_shipment_id" IS NOT NULL AND "awb_code" ~ '^[A-Za-z0-9-]{4,40}$')
	),
	CONSTRAINT "shiprocket_bookings_courier_usable" CHECK (
	  "courier_name" IS NULL OR ("awb_code" IS NOT NULL AND btrim("courier_name") <> '' AND length("courier_name") <= 120)
	),
	CONSTRAINT "shiprocket_bookings_pickup_usable" CHECK (
	  "pickup_scheduled_for" IS NULL
	  OR ("awb_code" IS NOT NULL AND btrim("pickup_scheduled_for") <> '' AND length("pickup_scheduled_for") <= 40)
	),
	CONSTRAINT "shiprocket_bookings_pickup_reference_usable" CHECK (
	  "pickup_reference" IS NULL
	  OR ("awb_code" IS NOT NULL AND btrim("pickup_reference") <> '' AND length("pickup_reference") <= 200)
	),
	CONSTRAINT "shiprocket_bookings_manifest_url_shape" CHECK (
	  "manifest_url" IS NULL
	  OR ("awb_code" IS NOT NULL AND "manifest_url" ~ '^https?://[^[:space:]]+$' AND length("manifest_url") <= 1000)
	),
	CONSTRAINT "shiprocket_bookings_label_url_shape" CHECK (
	  "label_url" IS NULL
	  OR ("awb_code" IS NOT NULL AND "label_url" ~ '^https?://[^[:space:]]+$' AND length("label_url") <= 1000)
	),
	CONSTRAINT "shiprocket_bookings_status_code_range" CHECK (
	  "status_code" IS NULL OR ("awb_code" IS NOT NULL AND "status_code" BETWEEN 0 AND 999)
	),
	CONSTRAINT "shiprocket_bookings_status_label_usable" CHECK (
	  "status_label" IS NULL OR ("awb_code" IS NOT NULL AND btrim("status_label") <> '' AND length("status_label") <= 120)
	),
	CONSTRAINT "shiprocket_bookings_etd_usable" CHECK (
	  "etd" IS NULL OR ("awb_code" IS NOT NULL AND btrim("etd") <> '' AND length("etd") <= 40)
	),
	CONSTRAINT "shiprocket_bookings_activities_array" CHECK (
	  "activities" IS NULL OR ("awb_code" IS NOT NULL AND jsonb_typeof("activities") = 'array')
	),
	CONSTRAINT "shiprocket_bookings_tracked_after_awb" CHECK ("tracked_at" IS NULL OR "awb_code" IS NOT NULL),
	CONSTRAINT "shiprocket_bookings_error_whole" CHECK (
	  ("last_error" IS NULL AND "last_error_step" IS NULL AND "last_error_at" IS NULL)
	  OR ("last_error" IS NOT NULL AND "last_error_step" IS NOT NULL AND "last_error_at" IS NOT NULL
	      AND btrim("last_error") <> '' AND length("last_error") <= 500
	      AND "last_error_step" IN ('book', 'pickup', 'label', 'track'))
	)
);--> statement-breakpoint
ALTER TABLE "shiprocket_bookings" ADD CONSTRAINT "shiprocket_bookings_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shiprocket_bookings" ADD CONSTRAINT "shiprocket_bookings_shipment_id_shipments_id_fk"
  FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shiprocket_bookings" ADD CONSTRAINT "shiprocket_bookings_booked_by_users_id_fk"
  FOREIGN KEY ("booked_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "shiprocket_bookings_org_idx" ON "shiprocket_bookings" ("org_id");--> statement-breakpoint
ALTER TABLE "shiprocket_bookings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shiprocket_bookings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shiprocket_bookings_org_isolation" ON "shiprocket_bookings" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── where a tracking update belongs ──
--
-- Shiprocket's updates arrive with no session, at an address that names the
-- connection. Before any org context exists, the API needs three things: the
-- connection's studio, a member to act as (whoever connected it while they
-- are still a member, else the studio's first owner), and the HMAC to compare
-- the update's x-api-key against. Nothing else about the studio is returned.
CREATE OR REPLACE FUNCTION app.courier_update_target(p_connection uuid)
  RETURNS TABLE (org_id uuid, acting_user uuid, updates_token_hmac text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.org_id, m.user_id, c.updates_token_hmac FROM public.shiprocket_connections c
  JOIN LATERAL (
    SELECT mm.user_id FROM public.memberships mm
    WHERE mm.org_id = c.org_id AND (mm.user_id = c.connected_by OR mm.role = 'owner')
    ORDER BY (mm.user_id = c.connected_by) DESC, mm.created_at, mm.user_id
    LIMIT 1
  ) m ON true
  WHERE c.id = p_connection
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.courier_update_target(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.courier_update_target(uuid) TO costume_app;
