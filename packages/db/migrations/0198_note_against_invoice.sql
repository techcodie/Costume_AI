-- 0198: a credit or debit note names the invoice it corrects.
--
-- docs/studio-7dec.md asked "should a credit or debit note name the invoice it corrects?". Decided yes:
-- under GST a credit or debit note carries the number and date of the tax invoice it corrects, and his
-- Billing app had no way to say which. A credit note corrects a tax invoice, a debit note a purchase
-- invoice; the API checks the pairing (a CHECK cannot read another row), the database the rest.
--
-- The reference is a row id, and that is safe here, unlike the scene ids CLAUDE.md warns about: a billing
-- document is never regenerated, only edited in place. Deleting an invoice a note names is REFUSED
-- (ON DELETE RESTRICT) rather than emptying the note's reference: a note that silently stops naming its
-- invoice is the failure this column exists to prevent.

ALTER TABLE "bill_documents" ADD COLUMN "corrects_id" uuid;--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_corrects_fk" FOREIGN KEY ("corrects_id") REFERENCES "bill_documents"("id") ON DELETE restrict;--> statement-breakpoint
-- Only a note names a document, and never itself. NULL (no document named) is its own arm, first.
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_corrects_is_note" CHECK (
  "corrects_id" IS NULL OR ("doc_type" IN ('credit','debit') AND "corrects_id" <> "id")
);--> statement-breakpoint
CREATE INDEX "bill_documents_corrects" ON "bill_documents" ("corrects_id") WHERE "corrects_id" IS NOT NULL;
