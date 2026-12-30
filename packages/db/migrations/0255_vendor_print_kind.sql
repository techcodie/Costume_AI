-- Vendor Network has a Printing Resources category, so a workshop can be a printer.
-- vendors.kind is NOT NULL, so this CHECK has no NULL case. Old values first, unchanged.
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_kind_valid";--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_kind_valid" CHECK (
  "kind" IN ('tailor','fabric','rental','embroidery','dyer','other','raw_material','factory','print')
);
