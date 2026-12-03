-- 0146 — THE PRODUCTION HOUSE DIRECTORY (the teacher's design, "Production
-- Houses, Budget & Size Universe", 2 December 2026).
--
-- For Ritik's review: a packages/ change.
--
-- His directory card and profile show four things about a house the app did
-- not hold. Each is what a person typed, and NULL (or empty) until then:
--
--   tier       Studio, Agency, Boutique or Indie
--   rating     payment reliability, one to five stars in halves
--   pay_days   how long the house usually takes to pay, in days
--   tags       his free tags ("Period drama", "Repeat client")
--
-- His "Active / Prospect" and "working together since" are NOT stored: a
-- house with a production is active, and the year of its first production is
-- when working together began. A stored copy of either would drift from the
-- productions that decide it.
ALTER TABLE "production_houses"
	ADD COLUMN "tier" text,
	ADD COLUMN "rating" numeric(2, 1),
	ADD COLUMN "pay_days" integer,
	ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_tier_valid"
  CHECK ("tier" IS NULL OR "tier" IN ('studio','agency','boutique','indie'));--> statement-breakpoint
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_rating_in_halves"
  CHECK ("rating" IS NULL OR ("rating" BETWEEN 1 AND 5 AND "rating" * 2 = floor("rating" * 2)));--> statement-breakpoint
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_pay_days_in_range"
  CHECK ("pay_days" IS NULL OR "pay_days" BETWEEN 1 AND 365);--> statement-breakpoint
-- Every tag a usable word: none blank, none over 60 characters, none NULL (which array_to_string skips).
ALTER TABLE "production_houses" ADD CONSTRAINT "production_houses_tags_usable"
  CHECK (cardinality("tags") <= 20
    AND array_position("tags", NULL) IS NULL
    AND (cardinality("tags") = 0 OR array_to_string("tags", chr(10)) !~ '(?n)^\s*$|^[^\n]{61,}$'));
