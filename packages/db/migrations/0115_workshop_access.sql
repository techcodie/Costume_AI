-- PROPOSAL — Update 3, Prompt 4b (D8 = A): a workshop opens its own desk from a
-- link a member issues. Ritik decides D8; this migration and everything that
-- reads it sit in their own commits so that B is a matter of dropping them.
--
-- ── THE LINK ──
--
-- A member issues a link; whoever holds it opens that workshop's desk. Only the
-- SHA-256 of the secret is stored: the secret is shown to the member once and
-- never written anywhere. A link is revoked, never deleted, so the list keeps
-- saying who issued what and when it was last used.
--
-- The link names its organisation in clear (`<org id>.<secret>`). Every table
-- here is FORCE ROW LEVEL SECURITY and every policy calls app.current_org(),
-- which raises when it is unset, so the one request that arrives with no token
-- must set an organisation BEFORE it can look a link up at all. Taking it from
-- the link keeps that lookup inside the same policy every other query obeys: a
-- secret presented with the wrong organisation finds nothing, exactly as an
-- unknown secret does. No SECURITY DEFINER function, no role that bypasses RLS.
--
-- ── app.current_vendor() ──
--
-- The policy on each of the workshop's own tables (0116) requires this as well
-- as the organisation. Like app.current_org() it RAISES when the setting is
-- absent, so a member's transaction — which never sets it — cannot read a
-- workshop's private rows through any route, any join, or a psql session.

CREATE OR REPLACE FUNCTION app.current_vendor() RETURNS uuid
  LANGUAGE plpgsql
  STABLE
AS $$
DECLARE
  -- nullif(..., '') for the reason 0003 gives: after a transaction-local
  -- set_config is rolled back the setting reads '' rather than NULL.
  raw text := nullif(current_setting('app.current_vendor', true), '');
BEGIN
  -- An organisation first. A workshop context means nothing without one, and
  -- with neither set this raises 0003's own sentence whichever policy Postgres
  -- happens to evaluate first — the org policy or this one.
  PERFORM app.current_org();
  IF raw IS NULL THEN
    RAISE EXCEPTION 'no workshop context is set'
      USING
        ERRCODE = 'insufficient_privilege',
        DETAIL  = 'A workshop''s own rows are read only inside a transaction that has '
                  || 'called set_config(''app.current_vendor'', $vendorId, true).',
        HINT    = 'In the API this is the workshop route in apps/api/src/tailor/desk-context.ts. '
                  || 'A member''s request never sets it, and must not read these rows.';
  END IF;
  RETURN raw::uuid;
END
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.current_vendor() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_vendor() TO costume_app;--> statement-breakpoint

CREATE TABLE "vendor_access_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"token_sha256" text NOT NULL,
	"label" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	CONSTRAINT "vendor_access_links_sha256_shape" CHECK ("token_sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "vendor_access_links_label_usable"
	  CHECK (btrim("label") <> '' AND length("label") <= 80),
	-- Revoked by somebody, at a time: both or neither. Every arm is IS [NOT]
	-- NULL, which is total, so this is TRUE or FALSE and never UNKNOWN.
	CONSTRAINT "vendor_access_links_revoked_whole" CHECK (
	  ("revoked_at" IS NULL AND "revoked_by" IS NULL)
	  OR ("revoked_at" IS NOT NULL AND "revoked_by" IS NOT NULL)
	)
);--> statement-breakpoint
ALTER TABLE "vendor_access_links" ADD CONSTRAINT "vendor_access_links_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_access_links" ADD CONSTRAINT "vendor_access_links_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_access_links" ADD CONSTRAINT "vendor_access_links_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "vendor_access_links" ADD CONSTRAINT "vendor_access_links_revoked_by_users_id_fk"
  FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_access_links_token_unique" ON "vendor_access_links" ("token_sha256");--> statement-breakpoint
CREATE INDEX "vendor_access_links_vendor_idx" ON "vendor_access_links" ("vendor_id");--> statement-breakpoint

ALTER TABLE "vendor_access_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_access_links" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_access_links_org_isolation" ON "vendor_access_links" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- What the workshop says about itself on its desk (Services & categories).
ALTER TABLE "vendors" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_about_usable"
  CHECK ("about" IS NULL OR (btrim("about") <> '' AND length("about") <= 1000));
