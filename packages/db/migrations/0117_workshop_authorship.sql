-- PROPOSAL — Update 3, Prompt 4b (D8 = A): the rows a workshop writes in two
-- shared tables — its gallery (`library_items` where library = 'vendor_work')
-- and its categories and services (`vendor_tags`).
--
-- Both recorded a MEMBER as their author, NOT NULL (0094, 0098). A workshop is
-- not a member, and crediting its rows to the member who issued its link would
-- put that member's name on work they never added. So, as tailor_requests
-- already does (0111): a workshop's own row has no member author and says so
-- with `created_by_vendor`, and exactly one of the two is set.
--
-- `created_by_vendor` defaults to false because every existing writer is a
-- member and writes a member author; the CHECK is what makes that default
-- safe — a writer that leaves created_by empty without saying the workshop
-- wrote the row is refused, never silently credited to nobody.

ALTER TABLE "library_items" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "created_by_vendor" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Every arm tests IS [NOT] NULL or a NOT NULL column, so this is TRUE or FALSE.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_one_author" CHECK (
  ("created_by" IS NOT NULL AND "created_by_vendor" = false)
  OR ("created_by" IS NULL AND "created_by_vendor" = true AND "library" = 'vendor_work')
);--> statement-breakpoint

ALTER TABLE "vendor_tags" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD COLUMN "created_by_vendor" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD CONSTRAINT "vendor_tags_one_author" CHECK (
  ("created_by" IS NOT NULL AND "created_by_vendor" = false)
  OR ("created_by" IS NULL AND "created_by_vendor" = true)
);
