-- 0093 · A production's director, as the team writes it.
--
-- The prototype's context bar names the director beside the house, the type
-- and the genre. Nothing stored it, so the chip could only be invented. This is
-- the column that lets it be read instead.
--
-- ── FREE TEXT, NOT A PERSON ──
--
-- A director is not a user of this product and not a performer; there is no
-- table for them to point at, and inventing one for a single name would be a
-- record nobody maintains. It is the name as the team writes it ("R. Khanna",
-- "Two directors, see call sheet"), shown verbatim.
--
-- ── NULL MEANS NOBODY SAID ──
--
-- Nullable with no default: the context bar leaves the chip out rather than
-- filling it. A blank string is refused, so "not recorded" has one spelling.
-- The `is null` arm comes first and is total (CLAUDE.md, CHECK rule).
ALTER TABLE "projects" ADD COLUMN "director" text;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_director_usable" CHECK (
  "director" IS NULL OR (btrim("director") <> '' AND length("director") <= 120)
);
