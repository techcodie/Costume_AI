-- 0186 · sir's 7 December Wish list: "heart anything in the shop, marketplace
-- or gigs. Your wish list gathers it with a running total", and his last step,
-- "move it to the project".
--
-- The wish list itself needs no table. What a studio hearts is already kept:
-- products in `library_saves` (0178, area 'products': a marketplace listing,
-- a public listing, a shop product, a design customization) and gigs in
-- `gig_saves` (0177, one person's). The list is read from those, with each
-- price read live from the thing itself.
--
-- Moving an item to a production writes it into the budget's OWN table for
-- loose costs, `budget_misc` (0145), as one row: the item's title, its seller,
-- its price, in the production's month the person picks. Nothing else in the
-- budget changes shape.
--
--   source_key   which wish-list item the row came from:
--                wish:<kind>:<uuid of the thing>. NULL for every row a person
--                typed on the budget's Miscellaneous tab, which is every row
--                that existed before this migration.
--
-- THE SAME ITEM MOVED TWICE IS NOT ADDED TWICE. The unique index below is the
-- guarantee, not the API's check: two people pressing Move at once both reach
-- `insert ... on conflict do nothing`, and one row results. It is per
-- production, so the same fabric can sit in two productions' budgets. Deleting
-- the row on the budget page frees the item to be moved again.
--
-- The key names the THING (a listing's or product's own id), never the
-- library_saves row: un-hearting and hearting again mints a new save row, and
-- it is still the same fabric already in the budget.

ALTER TABLE "budget_misc" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "budget_misc" ADD CONSTRAINT "budget_misc_source_key_shape" CHECK (
	"source_key" IS NULL
	OR "source_key" ~ '^wish:(listing|public_listing|shop_product|design_product):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);--> statement-breakpoint
CREATE UNIQUE INDEX "budget_misc_source_once" ON "budget_misc" USING btree ("project_id", "source_key")
	WHERE "source_key" IS NOT NULL;
