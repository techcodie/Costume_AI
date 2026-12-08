-- 0182 · sir's 7 December Send proposal: the proposal as a paged document.
--
-- His Send proposal is a document editor: a proposal laid out on A4 pages,
-- edited page by page, started from a template. The app's proposal (0120) is
-- one per production and was assembled fresh from the production's records
-- every time it was opened or printed; it had no place for a document a
-- designer had edited. These columns are that place. While `body_pages` is
-- NULL the proposal prints as it always has, from the records; once a
-- designer saves an edited document, that document is what is printed and
-- what the production house's link opens.
--
--   title            the proposal's own title ("Monsoon Letters · costume proposal")
--   template_key     which of his twelve starting structures it began from
--   body_pages       the pages, each one page's HTML, in order. The API admits
--                    only an allowlist of tags and attributes (no script, no
--                    style, no event handler, links only http(s)/mailto);
--                    the screens rebuild every page from the same allowlist
--                    before drawing it
--   body_saved_at    when the document was last saved; NULL exactly when
--                    there is no document
--   watermark        his None / Draft / Confidential / For review mark
--   signing_checks   his "Before you sign" items the designer ticked. The
--                    clause checklist is NOT stored: it is worked out from the
--                    document's headings each time, so it cannot claim a
--                    clause the text does not have
--
-- Every new column is nullable or NOT NULL with a total predicate, and each
-- CHECK decides the NULL case first (CLAUDE.md: a CHECK passes on UNKNOWN).
-- The page array is judged through CASE, so a non-array is refused rather than
-- raising inside jsonb_array_length.

ALTER TABLE "proposals" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "template_key" text;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "body_pages" jsonb;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "body_saved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "watermark" text;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "signing_checks" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_title_usable"
  CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 200));--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_template_known"
  CHECK ("template_key" IS NULL OR "template_key" IN ('film','ott','ad','bridal','period','rental','tailor','mood','budget','merch','fit','intro'));--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_body_pages_list"
  CHECK ("body_pages" IS NULL OR CASE
    WHEN jsonb_typeof("body_pages") = 'array' THEN
      jsonb_array_length("body_pages") BETWEEN 1 AND 60
      AND NOT jsonb_path_exists("body_pages", '$[*] ? (@.type() != "string")')
      AND octet_length("body_pages"::text) <= 600000
    ELSE false END);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_body_saved_whole"
  CHECK (("body_pages" IS NULL) = ("body_saved_at" IS NULL));--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_watermark_known"
  CHECK ("watermark" IS NULL OR "watermark" IN ('DRAFT','CONFIDENTIAL','FOR REVIEW'));--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_signing_checks_known"
  CHECK ("signing_checks" IS NOT NULL AND "signing_checks" <@ ARRAY['parties','authority','gstin','inventory','fittings','deposit']::text[]);
