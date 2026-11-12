-- 0095 · Your team's reviews.
--
-- The design shows "★ 4.8 · 142 reviews" on every tailor. Those numbers were
-- invented, and a star rating from nobody is the claim this product refuses
-- most consistently. A rating here is the average of reviews written by
-- members of THIS organisation, and every surface that shows it says so:
-- "4.5 · 6 reviews by your team".
--
-- ── ONE REVIEW PER MEMBER PER SUBJECT ──
--
-- A member edits their review rather than adding a second one, so one person's
-- opinion cannot be counted six times. Enforced by a unique index.
--
-- ── A SUBJECT THAT CAN GROW ──
--
-- `vendor_id` is nullable with a CHECK that it is set. Prompt 10 of the parity
-- build adds a nullable `talent_id` and replaces the CHECK with "exactly one of
-- the two", so the same table holds reviews of freelance talent without a
-- second ratings mechanism.
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid,
	"rating" integer NOT NULL,
	"comment" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_subject_is_set" CHECK ("vendor_id" IS NOT NULL),
	CONSTRAINT "reviews_rating_in_range" CHECK ("rating" BETWEEN 1 AND 5),
	CONSTRAINT "reviews_comment_usable"
	  CHECK ("comment" IS NULL OR (btrim("comment") <> '' AND length("comment") <= 1000))
);--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_one_per_member_per_vendor" ON "reviews" ("created_by", "vendor_id")
  WHERE "vendor_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "reviews_vendor_idx" ON "reviews" ("vendor_id");--> statement-breakpoint
ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reviews" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reviews_org_isolation" ON "reviews" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
