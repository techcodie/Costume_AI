-- PINTEREST CONNECT — one person's own Pinterest account, linked to Costume AI
-- so they can browse THEIR boards here. Optional feature (build prompt 6).
-- packages/db is Ritik's; proposed for his review.
--
-- ── TOKENS ARE NEVER STORED IN THE CLEAR ──
--
-- `access_token_enc` and `refresh_token_enc` are AES-256-GCM, encrypted by the
-- API with PINTEREST_TOKEN_KEY, a fresh 12-byte nonce for every value, stored
-- as `v1:<nonce>:<ciphertext>:<tag>` (base64). The CHECK refuses anything not
-- in that shape, so a plaintext token cannot be written by mistake. Pinterest
-- returns a NEW refresh token on every refresh; the API replaces the stored
-- one each time.
--
-- ── ONE CONNECTION PER PERSON PER ORG, AND ONLY THEIRS ──
--
-- UNIQUE (org_id, user_id). RLS isolates organisations; every query in the API
-- also filters on the signed-in user, so nobody can use a teammate's
-- connection.
--
-- ── OAUTH STATES ──
--
-- A state is 32 random bytes in hex, belongs to one person in one org, lives
-- ten minutes and is used once (`used_at`). The callback refuses a missing,
-- mismatched, expired or replayed one.
--
-- Every CHECK decides NULL first.

CREATE TABLE "pinterest_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token_enc" text NOT NULL,
	"refresh_token_enc" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_expires_at" timestamp with time zone NOT NULL,
	"scopes" text NOT NULL,
	"pinterest_username" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pinterest_connections_user_unique" UNIQUE ("org_id", "user_id"),
	CONSTRAINT "pinterest_connections_access_encrypted" CHECK (
	  "access_token_enc" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'
	),
	CONSTRAINT "pinterest_connections_refresh_encrypted" CHECK (
	  "refresh_token_enc" ~ '^v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$'
	),
	CONSTRAINT "pinterest_connections_status_valid" CHECK ("status" in ('active', 'needs_reconnect')),
	CONSTRAINT "pinterest_connections_username_shape" CHECK (
	  "pinterest_username" is null or length(btrim("pinterest_username")) between 1 and 100
	)
);--> statement-breakpoint

ALTER TABLE "pinterest_connections" ADD CONSTRAINT "pinterest_connections_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pinterest_connections" ADD CONSTRAINT "pinterest_connections_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "pinterest_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pinterest_connections" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "pinterest_connections_org_isolation" ON "pinterest_connections";--> statement-breakpoint
CREATE POLICY "pinterest_connections_org_isolation" ON "pinterest_connections" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "pinterest_oauth_states" (
	"state" text PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pinterest_oauth_states_state_shape" CHECK ("state" ~ '^[0-9a-f]{64}$')
);--> statement-breakpoint

ALTER TABLE "pinterest_oauth_states" ADD CONSTRAINT "pinterest_oauth_states_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pinterest_oauth_states" ADD CONSTRAINT "pinterest_oauth_states_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "pinterest_oauth_states_org_idx" ON "pinterest_oauth_states" USING btree ("org_id");--> statement-breakpoint

ALTER TABLE "pinterest_oauth_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pinterest_oauth_states" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "pinterest_oauth_states_org_isolation" ON "pinterest_oauth_states";--> statement-breakpoint
CREATE POLICY "pinterest_oauth_states_org_isolation" ON "pinterest_oauth_states" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
