-- ════════════════════════════════════════════════════════════════════════════
-- 0176 · SIR'S 7 DECEMBER OPERATIONS: his Billing & Expenses app and his
-- Inventory sheet, on stored rows.
--
-- His two apps kept everything in the browser. Here every figure is read from
-- these tables and every action writes to them.
--
-- ── ONE CATALOGUE FOR BOTH PAGES ──
--
-- His Billing app has Products (name, category, HSN, unit, rate, tax, stock,
-- reorder level) and his Inventory app a sheet of the same things (category,
-- name, brand, SKU, HSN, qty, sizes, colour, supplier, location, MOQ, price
-- before GST, GST %). They are one catalogue, so they are one table:
-- `catalogue_products`. Billing's "rate" is the sheet's "price before GST";
-- "stock" is "qty"; "reorder level" is "MOQ".
--
-- A sheet's cell can be empty, so every column of a product can be NULL: his
-- "+ Add row" makes a blank row, and a blank row is a row of the sheet. A
-- product whose quantity is NULL is one nobody counts (his Services: "n/a"),
-- which is not the same fact as a count of 0.
--
-- His sheet lets a person rename, reorder, delete and add columns. The layout
-- is `catalogue_columns`, one row per column; an org with no rows there has
-- his layout, which is computed, never seeded (a seed is a value written into
-- rows nobody looked at). The first change writes the whole layout. A column
-- a person adds keeps its values in `catalogue_products.extra` under its key.
--
-- LOCKING THE SHEET (`catalogue_sheets.locked`) is the API's to enforce: while
-- it is set, every write to the catalogue is refused, whichever page sent it.
--
-- ── DOCUMENTS ──
--
-- His five documents — tax invoice, quotation, credit note, purchase invoice,
-- debit note — are `bill_documents` with `bill_document_lines`. Every total is
-- COMPUTED from the lines on read (quantity × rate, less the line's discount,
-- plus the line's tax), never stored. A rate of tax is what the person
-- entered on the line; nothing here chooses one. The customer or supplier is
-- stored as typed ("editable for this document only"), with the directory row
-- it was picked from, if any. The directory link is ON DELETE SET NULL because
-- the document's own copy of the name and address is the record of who it was
-- for; the link only filled the form.
--
-- What was PAID is `bill_payments`, one row per payment, summed on read. His
-- app records a payment by matching a bank statement line to a document; that
-- line's payment names it (`bank_line_id`, unique), so a line pays once, and a
-- line's state (open, matched, ignored) is derived from whether a payment
-- names it — it cannot say "matched" about a payment that is gone.
--
-- ── EXPENSES ──
--
-- His Add Expense is `cash_expenses` (0134), widened: his categories and
-- transaction types join the ones already allowed (nothing already stored
-- changes), and his extra fields are new nullable columns. "Create a voucher
-- for this expense" writes a `cash_vouchers` row and links it.
--
-- ── MONEY ──
--
-- Minor units in a bigint with the currency beside it, as every money column
-- here. Every nullable column's CHECK decides NULL first.
-- ════════════════════════════════════════════════════════════════════════════

-- ── catalogue_products ──
CREATE TABLE "catalogue_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"category" text,
	"name" text,
	"brand" text,
	"sku" text,
	"hsn" text,
	"quantity" numeric(12, 3),
	"unit" text,
	"sizes" text,
	"color" text,
	"supplier" text,
	"location" text,
	"moq" numeric(12, 3),
	"rate_minor" bigint,
	"currency" text NOT NULL,
	"gst_rate" numeric(5, 2),
	"description" text,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogue_products_position_valid" CHECK ("position" >= 0),
	CONSTRAINT "catalogue_products_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 200)),
	CONSTRAINT "catalogue_products_labels_usable" CHECK (
	  ("category" IS NULL OR (btrim("category") <> '' AND length("category") <= 120))
	  AND ("brand" IS NULL OR (btrim("brand") <> '' AND length("brand") <= 120))
	  AND ("sku" IS NULL OR (btrim("sku") <> '' AND length("sku") <= 60))
	  AND ("unit" IS NULL OR (btrim("unit") <> '' AND length("unit") <= 20))
	  AND ("sizes" IS NULL OR (btrim("sizes") <> '' AND length("sizes") <= 120))
	  AND ("color" IS NULL OR (btrim("color") <> '' AND length("color") <= 60))
	  AND ("supplier" IS NULL OR (btrim("supplier") <> '' AND length("supplier") <= 200))
	  AND ("location" IS NULL OR (btrim("location") <> '' AND length("location") <= 120))
	),
	-- HSN (goods) and SAC (services) codes are digits: 2, 4, 6 or 8 of them.
	CONSTRAINT "catalogue_products_hsn_shape" CHECK ("hsn" IS NULL OR "hsn" ~ '^[0-9]{2,8}$'),
	CONSTRAINT "catalogue_products_quantity_valid" CHECK ("quantity" IS NULL OR "quantity" >= 0),
	CONSTRAINT "catalogue_products_moq_valid" CHECK ("moq" IS NULL OR "moq" >= 0),
	CONSTRAINT "catalogue_products_rate_valid" CHECK ("rate_minor" IS NULL OR "rate_minor" >= 0),
	CONSTRAINT "catalogue_products_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "catalogue_products_gst_valid" CHECK ("gst_rate" IS NULL OR ("gst_rate" >= 0 AND "gst_rate" <= 100)),
	CONSTRAINT "catalogue_products_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 2000)),
	CONSTRAINT "catalogue_products_extra_object" CHECK (jsonb_typeof("extra") = 'object')
);--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD CONSTRAINT "catalogue_products_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD CONSTRAINT "catalogue_products_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "catalogue_products_order" ON "catalogue_products" ("org_id", "position", "created_at");--> statement-breakpoint
-- A SKU names one product of the studio's: two rows with one SKU is a stock count nobody can trust.
CREATE UNIQUE INDEX "catalogue_products_sku_once" ON "catalogue_products" ("org_id", lower("sku")) WHERE "sku" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "catalogue_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalogue_products" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "catalogue_products_org_isolation" ON "catalogue_products" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── catalogue_product_images: his "Product visual", one picture per view ──
CREATE TABLE "catalogue_product_images" (
	"org_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"view" text NOT NULL,
	"file_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogue_product_images_pkey" PRIMARY KEY ("product_id", "view"),
	CONSTRAINT "catalogue_product_images_view_valid" CHECK ("view" IN ('front','back','side','care','other'))
);--> statement-breakpoint
ALTER TABLE "catalogue_product_images" ADD CONSTRAINT "catalogue_product_images_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "catalogue_product_images" ADD CONSTRAINT "catalogue_product_images_product_fk" FOREIGN KEY ("product_id") REFERENCES "catalogue_products"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "catalogue_product_images" ADD CONSTRAINT "catalogue_product_images_file_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "catalogue_product_images" ADD CONSTRAINT "catalogue_product_images_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "catalogue_product_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalogue_product_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "catalogue_product_images_org_isolation" ON "catalogue_product_images" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── catalogue_columns: the sheet's layout, once a person has changed it ──
CREATE TABLE "catalogue_columns" (
	"org_id" uuid NOT NULL,
	"col_key" text NOT NULL,
	"label" text NOT NULL,
	"kind" text NOT NULL,
	"width" integer NOT NULL,
	"position" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalogue_columns_pkey" PRIMARY KEY ("org_id", "col_key"),
	-- His fourteen columns by his own keys, or a column a person added (minted by the API).
	CONSTRAINT "catalogue_columns_key_shape" CHECK ("col_key" IN ('cat','name','brand','sku','hsn','qty','sizes','color','supplier','loc','moq','pb','gst','price')
	  OR "col_key" ~ '^x_[0-9a-f]{8}$'),
	-- Text, number, a GST rate, or his computed price.
	CONSTRAINT "catalogue_columns_kind_valid" CHECK ("kind" IN ('t','n','g','c')),
	-- A column a person adds is text or a number, as his "Add column" offers.
	CONSTRAINT "catalogue_columns_added_kind" CHECK ("col_key" !~ '^x_' OR "kind" IN ('t','n')),
	CONSTRAINT "catalogue_columns_label_usable" CHECK (btrim("label") <> '' AND length("label") <= 60),
	CONSTRAINT "catalogue_columns_width_valid" CHECK ("width" >= 40 AND "width" <= 800),
	CONSTRAINT "catalogue_columns_position_valid" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "catalogue_columns" ADD CONSTRAINT "catalogue_columns_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "catalogue_columns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalogue_columns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "catalogue_columns_org_isolation" ON "catalogue_columns" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── catalogue_sheets: whether the sheet is locked, and since when ──
CREATE TABLE "catalogue_sheets" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"locked_by" uuid,
	"locked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- A locked sheet says when it was locked; an unlocked one names nobody.
	CONSTRAINT "catalogue_sheets_lock_is_whole" CHECK (("locked" AND "locked_at" IS NOT NULL)
	  OR (NOT "locked" AND "locked_by" IS NULL AND "locked_at" IS NULL))
);--> statement-breakpoint
ALTER TABLE "catalogue_sheets" ADD CONSTRAINT "catalogue_sheets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "catalogue_sheets" ADD CONSTRAINT "catalogue_sheets_locked_by_users_id_fk" FOREIGN KEY ("locked_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "catalogue_sheets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "catalogue_sheets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "catalogue_sheets_org_isolation" ON "catalogue_sheets" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── bill_documents ──
CREATE TABLE "bill_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"doc_type" text NOT NULL,
	"number" text NOT NULL,
	"issued_on" date NOT NULL,
	"due_on" date,
	"reference" text,
	"production_house_id" uuid,
	"personal_client_id" uuid,
	"vendor_id" uuid,
	"party_name" text,
	"party_person" text,
	"party_email" text,
	"party_phone" text,
	"party_address" text,
	"party_gstin" text,
	"gst_mode" text NOT NULL,
	"round_off" boolean NOT NULL,
	"ship_label" text,
	"ship_minor" bigint NOT NULL,
	"discount_minor" bigint NOT NULL,
	"notes" text,
	"terms" text,
	"bank_account_name" text,
	"bank_branch" text,
	"bank_account_number" text,
	"bank_ifsc" text,
	"bank_upi" text,
	"template" text NOT NULL,
	"status" text NOT NULL,
	"currency" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_documents_type_valid" CHECK ("doc_type" IN ('invoice','quote','credit','purchase','debit')),
	CONSTRAINT "bill_documents_number_usable" CHECK (btrim("number") <> '' AND length("number") <= 40),
	CONSTRAINT "bill_documents_due_after_issue" CHECK ("due_on" IS NULL OR "due_on" >= "issued_on"),
	CONSTRAINT "bill_documents_reference_usable" CHECK ("reference" IS NULL OR (btrim("reference") <> '' AND length("reference") <= 100)),
	-- Picked from one directory at most: a house or a personal client (sales), or a workshop (purchases).
	CONSTRAINT "bill_documents_party_is_one" CHECK (num_nonnulls("production_house_id", "personal_client_id", "vendor_id") <= 1),
	-- A sale is to a house or a client, never a workshop; a purchase is from a workshop, never a house or a client.
	-- (Written so an unknown type is left to bill_documents_type_valid to refuse, by its own name.)
	CONSTRAINT "bill_documents_party_side" CHECK (
	  ("doc_type" IN ('purchase','debit') OR "vendor_id" IS NULL)
	  AND ("doc_type" IN ('invoice','quote','credit') OR ("production_house_id" IS NULL AND "personal_client_id" IS NULL))
	),
	CONSTRAINT "bill_documents_party_usable" CHECK (
	  ("party_name" IS NULL OR (btrim("party_name") <> '' AND length("party_name") <= 200))
	  AND ("party_person" IS NULL OR (btrim("party_person") <> '' AND length("party_person") <= 120))
	  AND ("party_phone" IS NULL OR (btrim("party_phone") <> '' AND length("party_phone") <= 60))
	  AND ("party_address" IS NULL OR (btrim("party_address") <> '' AND length("party_address") <= 500))
	),
	CONSTRAINT "bill_documents_party_email_shape" CHECK ("party_email" IS NULL OR ("party_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("party_email") <= 200)),
	CONSTRAINT "bill_documents_party_gstin_shape" CHECK ("party_gstin" IS NULL OR "party_gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
	-- A document marked sent says who it is for.
	CONSTRAINT "bill_documents_sent_names_party" CHECK ("status" = 'draft' OR "party_name" IS NOT NULL),
	CONSTRAINT "bill_documents_gst_mode_valid" CHECK ("gst_mode" IN ('intra','inter','none')),
	CONSTRAINT "bill_documents_amounts_valid" CHECK ("ship_minor" >= 0 AND "discount_minor" >= 0),
	CONSTRAINT "bill_documents_footer_usable" CHECK (
	  ("ship_label" IS NULL OR (btrim("ship_label") <> '' AND length("ship_label") <= 60))
	  AND ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000))
	  AND ("terms" IS NULL OR (btrim("terms") <> '' AND length("terms") <= 2000))
	  AND ("bank_account_name" IS NULL OR (btrim("bank_account_name") <> '' AND length("bank_account_name") <= 120))
	  AND ("bank_branch" IS NULL OR (btrim("bank_branch") <> '' AND length("bank_branch") <= 120))
	  AND ("bank_account_number" IS NULL OR "bank_account_number" ~ '^[0-9A-Za-z]{4,34}$')
	  AND ("bank_upi" IS NULL OR "bank_upi" ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$')
	),
	CONSTRAINT "bill_documents_ifsc_shape" CHECK ("bank_ifsc" IS NULL OR "bank_ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
	CONSTRAINT "bill_documents_template_valid" CHECK ("template" IN ('reg','red','min')),
	CONSTRAINT "bill_documents_status_valid" CHECK ("status" IN ('draft','sent')),
	CONSTRAINT "bill_documents_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$')
);--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_house_fk" FOREIGN KEY ("production_house_id") REFERENCES "production_houses"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_client_fk" FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "bill_documents" ADD CONSTRAINT "bill_documents_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
-- A number names one document of its kind: two tax invoices numbered alike is a GST series nobody can file.
CREATE UNIQUE INDEX "bill_documents_number_once" ON "bill_documents" ("org_id", "doc_type", "number");--> statement-breakpoint
CREATE INDEX "bill_documents_by_day" ON "bill_documents" ("org_id", "issued_on" DESC, "created_at" DESC);--> statement-breakpoint
ALTER TABLE "bill_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bill_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bill_documents_org_isolation" ON "bill_documents" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── bill_document_lines ──
CREATE TABLE "bill_document_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text,
	"hsn" text,
	"description" text,
	"quantity" numeric(12, 3) NOT NULL,
	"unit" text,
	"rate_minor" bigint NOT NULL,
	"discount_pct" numeric(5, 2) NOT NULL,
	"tax_pct" numeric(5, 2),
	CONSTRAINT "bill_document_lines_position_valid" CHECK ("position" >= 0),
	CONSTRAINT "bill_document_lines_text_usable" CHECK (
	  ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 200))
	  AND ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 500))
	  AND ("unit" IS NULL OR (btrim("unit") <> '' AND length("unit") <= 20))
	),
	CONSTRAINT "bill_document_lines_hsn_shape" CHECK ("hsn" IS NULL OR "hsn" ~ '^[0-9]{2,8}$'),
	CONSTRAINT "bill_document_lines_amounts_valid" CHECK ("quantity" >= 0 AND "rate_minor" >= 0),
	CONSTRAINT "bill_document_lines_discount_valid" CHECK ("discount_pct" >= 0 AND "discount_pct" <= 100),
	CONSTRAINT "bill_document_lines_tax_valid" CHECK ("tax_pct" IS NULL OR ("tax_pct" >= 0 AND "tax_pct" <= 100)),
	-- A line says what it is, or what it costs: a line with neither is a blank row of the form, not a line.
	CONSTRAINT "bill_document_lines_not_blank" CHECK ("name" IS NOT NULL OR "rate_minor" > 0)
);--> statement-breakpoint
ALTER TABLE "bill_document_lines" ADD CONSTRAINT "bill_document_lines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bill_document_lines" ADD CONSTRAINT "bill_document_lines_document_fk" FOREIGN KEY ("document_id") REFERENCES "bill_documents"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "bill_document_lines_order" ON "bill_document_lines" ("document_id", "position");--> statement-breakpoint
ALTER TABLE "bill_document_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bill_document_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bill_document_lines_org_isolation" ON "bill_document_lines" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── bank_accounts: his "Add bank" — the name, the last four digits, the IFSC ──
CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"account_last4" text,
	"ifsc" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_accounts_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	-- Only the last four digits are kept: the page never shows more, so it never stores more.
	CONSTRAINT "bank_accounts_last4_shape" CHECK ("account_last4" IS NULL OR "account_last4" ~ '^[0-9]{4}$'),
	CONSTRAINT "bank_accounts_ifsc_shape" CHECK ("ifsc" IS NULL OR "ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
);--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "bank_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_accounts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bank_accounts_org_isolation" ON "bank_accounts" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── bank_statement_lines: his statement lines, imported from a CSV ──
CREATE TABLE "bank_statement_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"line_on" date NOT NULL,
	"description" text NOT NULL,
	"money_in_minor" bigint NOT NULL,
	"money_out_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"ignored_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_statement_lines_description_usable" CHECK (btrim("description") <> '' AND length("description") <= 300),
	-- A line is money in or money out, never both and never neither.
	CONSTRAINT "bank_statement_lines_one_way" CHECK (("money_in_minor" > 0 AND "money_out_minor" = 0) OR ("money_in_minor" = 0 AND "money_out_minor" > 0)),
	CONSTRAINT "bank_statement_lines_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$')
);--> statement-breakpoint
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bank_statement_lines" ADD CONSTRAINT "bank_statement_lines_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "bank_statement_lines_by_day" ON "bank_statement_lines" ("org_id", "line_on" DESC, "created_at" DESC);--> statement-breakpoint
ALTER TABLE "bank_statement_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_statement_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bank_statement_lines_org_isolation" ON "bank_statement_lines" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── bill_payments: what was paid against a document, one row per payment ──
CREATE TABLE "bill_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"paid_on" date NOT NULL,
	"bank_line_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_payments_amount_positive" CHECK ("amount_minor" > 0)
);--> statement-breakpoint
ALTER TABLE "bill_payments" ADD CONSTRAINT "bill_payments_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD CONSTRAINT "bill_payments_document_fk" FOREIGN KEY ("document_id") REFERENCES "bill_documents"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD CONSTRAINT "bill_payments_bank_line_fk" FOREIGN KEY ("bank_line_id") REFERENCES "bank_statement_lines"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bill_payments" ADD CONSTRAINT "bill_payments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "bill_payments_by_document" ON "bill_payments" ("document_id");--> statement-breakpoint
-- A statement line pays once.
CREATE UNIQUE INDEX "bill_payments_line_once" ON "bill_payments" ("bank_line_id") WHERE "bank_line_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "bill_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bill_payments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bill_payments_org_isolation" ON "bill_payments" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── cash_expenses: his Add Expense ──
-- His categories and transaction types JOIN the ones 0134 allowed; no stored row changes.
ALTER TABLE "cash_expenses" DROP CONSTRAINT "cash_expenses_category_valid";--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_category_valid" CHECK ("category" IS NOT NULL AND "category" IN
  ('Fabric','Trims','Tailoring','Transport','Food','Rentals','Dry-clean','Other',
   'Embroidery','Costume hire','Travel','Packaging','Shipping','Samples','Marketing','Freelancer','Office','Miscellaneous'));--> statement-breakpoint
ALTER TABLE "cash_expenses" DROP CONSTRAINT "cash_expenses_paid_by_valid";--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_paid_by_valid" CHECK ("paid_by" IS NOT NULL AND "paid_by" IN
  ('Cash','UPI','Card','Company account','Bank Transfer','Cheque','Other'));--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "spent_at" time;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "production_house_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "personal_client_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "vendor_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "gstin" text;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "expense_type" text;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "gst_rate" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD COLUMN "voucher_id" uuid;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_house_fk" FOREIGN KEY ("production_house_id") REFERENCES "production_houses"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_client_fk" FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_vendor_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_voucher_fk" FOREIGN KEY ("voucher_id") REFERENCES "cash_vouchers"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_party_is_one" CHECK (num_nonnulls("production_house_id", "personal_client_id", "vendor_id") <= 1);--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_gstin_shape" CHECK ("gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_extra_usable" CHECK (
  ("department" IS NULL OR (btrim("department") <> '' AND length("department") <= 120))
  AND ("expense_type" IS NULL OR (btrim("expense_type") <> '' AND length("expense_type") <= 120)));--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_gst_rate_valid" CHECK ("gst_rate" IS NULL OR ("gst_rate" >= 0 AND "gst_rate" <= 100));--> statement-breakpoint

-- ── cash_vouchers: his transaction types reach a voucher made from an expense ──
ALTER TABLE "cash_vouchers" DROP CONSTRAINT "cash_vouchers_pay_mode_valid";--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_pay_mode_valid" CHECK ("pay_mode" IS NOT NULL AND "pay_mode" IN
  ('Cash','UPI','Card','Bank transfer','Cheque','Other'));
