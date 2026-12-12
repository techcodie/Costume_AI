-- 0200: how many times the production house saved or printed a sent proposal.
--
-- His Send proposal draws "9 downloaded", and nothing recorded a download (docs/studio-7dec.md asked
-- whether downloads should be counted). Decided yes. The house reads a sent proposal on its printed page
-- and saves it with "Print or save as PDF"; each press by the HOUSE adds one. The studio's own prints are
-- not the house downloading, and are not counted. Every proposal starts at 0, which is true: nothing was
-- counted before this column existed, and the page says "downloaded", never "never downloaded".

ALTER TABLE "proposals" ADD COLUMN "download_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "last_downloaded_at" timestamp with time zone;--> statement-breakpoint
-- NOT NULL, so this is total; and a count is never negative.
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_download_count_valid" CHECK ("download_count" >= 0);
