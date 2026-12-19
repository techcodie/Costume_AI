-- The assistant library's text bound, raised from 500,000 characters to 5,242,880: as many characters as a 5 MB file
-- has bytes (apps/api/src/assistant/files.ts TEXT_MAX_CHARS). A 200-page reference book set close holds about a
-- million characters (docs/big-files.md, measured), so the old bound refused a file the 5 MB check had let in.
--
-- A NEW migration, not an edit to 0232: the 19 Dec release branches carry 0232 with the old bound, and the ledger
-- records file names only (packages/db/src/migrate.ts), so an edit to 0232 never reaches a database that has applied
-- it. Raising a bound refuses no row that is already kept. `body` is NOT NULL, so the comparison is total.
ALTER TABLE "assistant_items" DROP CONSTRAINT "assistant_items_body_bounded";--> statement-breakpoint
ALTER TABLE "assistant_items" ADD CONSTRAINT "assistant_items_body_bounded" CHECK (length("body") <= 5242880);
