-- 0156 — THE RESEARCH BOX'S DOCUMENTS ("CostumeAI Studio", 30 November 2026):
-- the files attached to a question, and the studio's own costume books.
--
-- For Ritik's review: a packages/ change.
--
-- His research box has "Attach — PDF, image, doc, up to 4" and "Search books".
-- Both are a file the studio keeps (org_files) whose text research may cite:
--
--   research_documents          one file, kept for research: an `attachment`
--                               given with a question, or a `book` on the
--                               studio's shelf. What its text came to — read
--                               (`text`), none to read (`no_text`: a picture,
--                               a scan), or not readable (`unreadable`) — is
--                               recorded, never guessed at search time.
--   research_document_passages  its text in passages short enough for one
--                               source (the answer model reads 1,500
--                               characters of each), each with the page it
--                               is on when the file has pages (a PDF), so a
--                               citation can say "p. 12".
--
-- No search result from the web is stored here or anywhere: the web-search
-- provider's terms allow only transient use, so web results are fetched per
-- search and per answer and kept nowhere.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns.

CREATE TABLE "research_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"content_type" text NOT NULL,
	-- A PDF has pages; a Word document or a text file is read as one run of text.
	"pages_known" boolean NOT NULL,
	"passage_count" integer NOT NULL,
	"text_state" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_documents_kind_valid" CHECK ("kind" IS NOT NULL AND "kind" IN ('attachment','book')),
	CONSTRAINT "research_documents_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 255),
	CONSTRAINT "research_documents_type_usable" CHECK ("content_type" IS NOT NULL AND btrim("content_type") <> '' AND length("content_type") <= 100),
	CONSTRAINT "research_documents_state_valid" CHECK ("text_state" IS NOT NULL AND "text_state" IN ('text','no_text','unreadable')),
	-- Passages exactly when its text was read; never more than the reader keeps.
	CONSTRAINT "research_documents_passages_match" CHECK (
		"passage_count" IS NOT NULL AND "text_state" IS NOT NULL
		AND "passage_count" >= 0 AND "passage_count" <= 20000
		AND ("text_state" = 'text') = ("passage_count" > 0))
);--> statement-breakpoint
ALTER TABLE "research_documents" ADD CONSTRAINT "research_documents_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
-- The file goes, its research reading goes with it.
ALTER TABLE "research_documents" ADD CONSTRAINT "research_documents_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "research_documents" ADD CONSTRAINT "research_documents_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- One file is read once per use: the same file on the shelf twice is one book.
CREATE UNIQUE INDEX "research_documents_one_per_file" ON "research_documents" ("org_id", "kind", "file_id");--> statement-breakpoint
CREATE INDEX "research_documents_kind_idx" ON "research_documents" ("org_id", "kind", "created_at");--> statement-breakpoint
ALTER TABLE "research_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "research_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "research_documents_org_isolation" ON "research_documents" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

CREATE TABLE "research_document_passages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	-- The page it is on when the document has pages; NULL when it has none (a Word document, a text file).
	"page_no" integer,
	-- Its place in the document, from 1: the order passages are read in.
	"seq" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "research_document_passages_page_positive" CHECK ("page_no" IS NULL OR "page_no" >= 1),
	CONSTRAINT "research_document_passages_seq_positive" CHECK ("seq" IS NOT NULL AND "seq" >= 1),
	CONSTRAINT "research_document_passages_text_usable" CHECK ("text" IS NOT NULL AND btrim("text") <> '' AND length("text") <= 1500)
);--> statement-breakpoint
ALTER TABLE "research_document_passages" ADD CONSTRAINT "research_document_passages_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "research_document_passages" ADD CONSTRAINT "research_document_passages_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "research_documents"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "research_document_passages_one_per_seq" ON "research_document_passages" ("document_id", "seq");--> statement-breakpoint
-- Searched as every other research source is: the same document function, so the index and the query agree (0127).
CREATE INDEX "research_document_passages_research" ON "research_document_passages" USING gin (app.research_doc(NULL::text, "text", NULL::text, NULL::text[]));--> statement-breakpoint
ALTER TABLE "research_document_passages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "research_document_passages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "research_document_passages_org_isolation" ON "research_document_passages" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
