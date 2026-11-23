-- 0137 — A TAILOR'S OWN ACCOUNT OPENS ITS WORKSHOP'S DESK (D34) — preview36
-- completion, 23 November 2026.
--
-- A workshop's desk opens from a link a member of a studio issues (0115): the
-- link's holder gets a token admitted to /v1/tailor/* and nowhere else. D34
-- asks for a tailor's own email sign-in to open the desk too. This is the step
-- that joins the two: a CLAIM. A tailor, signed in to their own account, opens
-- the link a production sent and keeps the desk on that account, once. From
-- then on their own sign-in opens it. The link keeps working, unchanged, for
-- anyone who holds it.
--
-- ── WHY THE LINK, AND NOT A NAME ──
--
-- The link is the studio's own grant: the one fact that says "this desk is for
-- this workshop". Nothing else joins a tailor's account to a studio's workshop.
-- A published workshop is added to a studio's network by its NAME (and matched
-- to a workshop already there by name), and a tailor's account names its
-- workshop in a free-text answer — anybody can type any name, so a name is not
-- an identity. Holding a live link is.
--
-- ── ONE ACCOUNT PER LINK ──
--
-- The unique index on link_id. A second account claiming the same link is
-- refused, so a link that leaks cannot be kept by many; the studio revokes it
-- and issues another.
--
-- ── THE CLAIM IS THE LINK'S ──
--
-- A claim names a link, not a workshop. The token an account is given names
-- the same link, and the desk checks that link is live on EVERY request
-- (apps/api/src/tailor/desk-context.ts): revoking the link, or retiring the
-- workshop, closes the account's way in on its next request, as it closes the
-- link's. Deleting the link deletes its claim (CASCADE). There is nothing new
-- for a studio to revoke and nothing that outlives the studio's own grant.
--
-- ── RLS ──
--
-- The claim lives in the studio that issued the link, under that studio's
-- policy both ways (org_id = app.current_org()), as vendor_access_links does.
-- A tailor's account is in a studio of its own, so it reads its claims across
-- studios only through app.workshop_desks_of, a SECURITY DEFINER function the
-- API calls with the signed-in person's id — never an id from a request — and
-- which returns only claims on links that are live, of workshops not retired.
--
-- No CHECK here: every column is NOT NULL and keyed, so there is no NULL case
-- for a CHECK to mis-decide.

CREATE TABLE "workshop_desk_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "workshop_desk_claims" ADD CONSTRAINT "workshop_desk_claims_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "workshop_desk_claims" ADD CONSTRAINT "workshop_desk_claims_link_id_fk" FOREIGN KEY ("link_id") REFERENCES "vendor_access_links"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "workshop_desk_claims" ADD CONSTRAINT "workshop_desk_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "workshop_desk_claims_one_account_per_link" ON "workshop_desk_claims" ("link_id");--> statement-breakpoint
CREATE INDEX "workshop_desk_claims_user_idx" ON "workshop_desk_claims" ("user_id");--> statement-breakpoint
ALTER TABLE "workshop_desk_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "workshop_desk_claims" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "workshop_desk_claims_org_isolation" ON "workshop_desk_claims" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
COMMENT ON TABLE "workshop_desk_claims" IS
  'A tailor''s own account keeping a workshop desk it opened from a studio''s link (D34). One account per link; the claim is the link''s, so revoking the link or retiring the workshop closes the account''s way in too. Read across studios only through app.workshop_desks_of.';--> statement-breakpoint

-- The desks a person keeps, across studios: each claim whose link is live and whose workshop is not retired.
CREATE OR REPLACE FUNCTION app.workshop_desks_of(p_user uuid) RETURNS TABLE (
  org_id uuid, org_name text, link_id uuid, vendor_id uuid, workshop text, claimed_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.org_id, o.name, c.link_id, l.vendor_id, v.name, c.created_at
  FROM public.workshop_desk_claims c
  JOIN public.vendor_access_links l ON l.id = c.link_id AND l.org_id = c.org_id
  JOIN public.vendors v ON v.id = l.vendor_id AND v.org_id = c.org_id
  JOIN public.orgs o ON o.id = c.org_id
  WHERE c.user_id = p_user AND l.revoked_at IS NULL AND v.retired_at IS NULL
  ORDER BY lower(o.name), lower(v.name), c.link_id
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.workshop_desks_of(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.workshop_desks_of(uuid) TO costume_app;
