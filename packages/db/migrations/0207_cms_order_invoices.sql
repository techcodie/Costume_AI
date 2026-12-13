-- ════════════════════════════════════════════════════════════════════════════
-- 0207 · SIR'S 14 DECEMBER ORDER PAGE AND TAX INVOICE (Orders and payments →
--        an order → Generate invoice → the invoice, printable)
--
--   1. cms_order_invoices: one tax invoice per order, issued once, never
--      edited. Everything printed on it is copied onto the row when it is
--      issued — the company's legal name, GSTIN, state and address from
--      platform settings (0128), the customer, the lines and the amounts —
--      because an invoice is a document of that moment: changing the
--      company's address next year must not rewrite this year's invoices.
--   2. Its number is the company's one GST series (app.next_invoice_number,
--      0128: CAI/2026-27/0001), shared with the plans' invoices, because the
--      series is the supplier's, not each kind of sale's.
--   3. The GST rate is the admin's, chosen when issuing: no rate is recorded
--      on a shop product, and a rate guessed by the software would be a
--      confident falsehood on a tax document. Prices include GST, as the Shop
--      shows them; each line's taxable value is its price taken back out of
--      the rate, rounded to the paisa, and the tax is what is left, so the
--      parts always add up to what the customer paid. Inside the company's
--      state the tax is CGST + SGST (any odd paisa to SGST); to any other
--      state, IGST. The place of supply is the admin's to choose too.
--   4. Only a paid order gets one (paid, shipped after payment, delivered):
--      "Invoice is available once payment is received", in his words.
--   5. app.cms_orders() (0168) gains each order's invoice number, for his
--      Orders table's Invoice column. Nothing else in it changes.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "cms_order_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"number" text NOT NULL,
	"gst_percent" integer NOT NULL,
	"place_of_supply" text NOT NULL,
	"supplier_name" text NOT NULL,
	"supplier_gstin" text NOT NULL,
	"supplier_state" text NOT NULL,
	"supplier_address" text NOT NULL,
	"bill_to_name" text NOT NULL,
	"bill_to_email" text,
	"bill_to_address" text NOT NULL,
	"payment_mode" text NOT NULL,
	"source" text NOT NULL,
	"lines" jsonb NOT NULL,
	"taxable_minor" bigint NOT NULL,
	"cgst_minor" bigint NOT NULL,
	"sgst_minor" bigint NOT NULL,
	"igst_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"issued_by" uuid NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- The company's series (0128).
	CONSTRAINT "cms_order_invoices_number_shape" CHECK ("number" ~ '^CAI/[0-9]{4}-[0-9]{2}/[0-9]{4}$'),
	-- A whole percent; 40 is the highest GST rate there is.
	CONSTRAINT "cms_order_invoices_gst_range" CHECK ("gst_percent" >= 0 AND "gst_percent" <= 40),
	CONSTRAINT "cms_order_invoices_states_shape" CHECK ("place_of_supply" ~ '^[0-9]{2}$' AND "supplier_state" ~ '^[0-9]{2}$'),
	CONSTRAINT "cms_order_invoices_gstin_shape" CHECK ("supplier_gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
	CONSTRAINT "cms_order_invoices_parties_usable" CHECK (btrim("supplier_name") <> '' AND length("supplier_name") <= 200
	  AND btrim("supplier_address") <> '' AND length("supplier_address") <= 500
	  AND btrim("bill_to_name") <> '' AND length("bill_to_name") <= 200
	  AND btrim("bill_to_address") <> '' AND length("bill_to_address") <= 500),
	CONSTRAINT "cms_order_invoices_email_usable" CHECK ("bill_to_email" IS NULL OR (btrim("bill_to_email") <> '' AND length("bill_to_email") <= 254)),
	CONSTRAINT "cms_order_invoices_lines_list" CHECK (jsonb_typeof("lines") = 'array' AND jsonb_array_length("lines") >= 1),
	CONSTRAINT "cms_order_invoices_amounts_non_negative" CHECK ("taxable_minor" >= 0 AND "cgst_minor" >= 0 AND "sgst_minor" >= 0 AND "igst_minor" >= 0),
	CONSTRAINT "cms_order_invoices_total_adds_up" CHECK ("total_minor" = "taxable_minor" + "cgst_minor" + "sgst_minor" + "igst_minor"),
	-- Inside the state CGST + SGST, outside it IGST: never both.
	CONSTRAINT "cms_order_invoices_gst_follows_place" CHECK (
	  ("place_of_supply" = "supplier_state" AND "igst_minor" = 0)
	  OR ("place_of_supply" <> "supplier_state" AND "cgst_minor" = 0 AND "sgst_minor" = 0))
);--> statement-breakpoint
ALTER TABLE "cms_order_invoices" ADD CONSTRAINT "cms_order_invoices_order_fk" FOREIGN KEY ("order_id") REFERENCES "cms_orders"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "cms_order_invoices" ADD CONSTRAINT "cms_order_invoices_issued_by_fk" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_order_invoices_order_once" ON "cms_order_invoices" ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cms_order_invoices_number_once" ON "cms_order_invoices" ("number");--> statement-breakpoint
ALTER TABLE "cms_order_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_order_invoices" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a number (its CHECK) is never an organisation's id.
CREATE POLICY "cms_order_invoices_functions_only" ON "cms_order_invoices" FOR SELECT USING ("number" = app.current_org()::text);--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_order_invoice_json(i cms_order_invoices) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', i.id, 'orderId', i.order_id, 'number', i.number, 'gstPercent', i.gst_percent, 'place', i.place_of_supply,
    'supplier', jsonb_build_object('name', i.supplier_name, 'gstin', i.supplier_gstin, 'state', i.supplier_state, 'address', i.supplier_address),
    'billTo', jsonb_build_object('name', i.bill_to_name, 'email', i.bill_to_email, 'address', i.bill_to_address),
    'payment', i.payment_mode, 'source', i.source, 'lines', i.lines,
    'taxableMinor', i.taxable_minor, 'cgstMinor', i.cgst_minor, 'sgstMinor', i.sgst_minor, 'igstMinor', i.igst_minor, 'totalMinor', i.total_minor,
    'issuedAt', i.issued_at, 'issuedBy', (SELECT coalesce(nullif(btrim(u.display_name), ''), u.email) FROM users u WHERE u.id = i.issued_by))
$$;--> statement-breakpoint

-- The order page: its invoice when it has one, and whether the company's GST details are there to issue one.
CREATE OR REPLACE FUNCTION app.cms_order_invoice(p_order uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r cms_order_invoices%ROWTYPE;
BEGIN
  PERFORM app.require_cms('Commerce');
  IF NOT EXISTS (SELECT 1 FROM cms_orders WHERE id = p_order) THEN RAISE EXCEPTION 'There is no such order.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO r FROM cms_order_invoices WHERE order_id = p_order;
  RETURN jsonb_build_object(
    'invoice', CASE WHEN r.id IS NULL THEN NULL ELSE app.cms_order_invoice_json(r) END,
    'company', jsonb_build_object(
      'name', (SELECT value #>> '{}' FROM platform_settings WHERE key = 'company.legalName'),
      'gstin', (SELECT value #>> '{}' FROM platform_settings WHERE key = 'company.gstin'),
      'state', (SELECT value #>> '{}' FROM platform_settings WHERE key = 'company.state'),
      'address', (SELECT value #>> '{}' FROM platform_settings WHERE key = 'company.address')));
END;
$$;--> statement-breakpoint

-- Generate invoice: once per paid order, numbered in the company's series, with the rate and place the admin chose.
CREATE OR REPLACE FUNCTION app.cms_order_invoice_issue(p_order uuid, p_percent integer, p_place text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); o cms_orders%ROWTYPE; v_has text;
  v_name text; v_gstin text; v_state text; v_addr text; v_email text; v_cust text;
  v_lines jsonb; v_taxable bigint; v_tax bigint; v_cgst bigint := 0; v_sgst bigint := 0; v_igst bigint := 0;
  v_ist date; v_fy integer; v_number text; r cms_order_invoices%ROWTYPE;
BEGIN
  SELECT * INTO o FROM cms_orders WHERE id = p_order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such order.' USING ERRCODE = 'P0002'; END IF;
  SELECT number INTO v_has FROM cms_order_invoices WHERE order_id = p_order;
  IF v_has IS NOT NULL THEN RAISE EXCEPTION 'This order already has invoice %.', v_has USING ERRCODE = '22023'; END IF;
  IF o.paid_at IS NULL OR o.status NOT IN ('paid', 'shipped', 'delivered') THEN
    RAISE EXCEPTION 'An invoice is issued once payment is received.' USING ERRCODE = '22023';
  END IF;
  IF p_percent IS NULL OR p_percent < 0 OR p_percent > 40 THEN RAISE EXCEPTION 'The GST rate is a whole percent from 0 to 40.' USING ERRCODE = '22023'; END IF;
  SELECT value #>> '{}' INTO v_name FROM platform_settings WHERE key = 'company.legalName';
  SELECT value #>> '{}' INTO v_gstin FROM platform_settings WHERE key = 'company.gstin';
  SELECT value #>> '{}' INTO v_state FROM platform_settings WHERE key = 'company.state';
  SELECT value #>> '{}' INTO v_addr FROM platform_settings WHERE key = 'company.address';
  IF v_name IS NULL OR v_gstin IS NULL OR v_state IS NULL OR v_addr IS NULL THEN
    RAISE EXCEPTION 'Add the company''s legal name, GSTIN, state and address under Settings before issuing an invoice.' USING ERRCODE = '22023';
  END IF;
  IF p_place IS NULL OR p_place !~ '^[0-9]{2}$' THEN RAISE EXCEPTION 'Pick the state the goods go to.' USING ERRCODE = '22023'; END IF;
  SELECT u.email, coalesce(nullif(btrim(u.display_name), ''), u.email) INTO v_email, v_cust FROM users u WHERE u.id = o.user_id;
  -- Each line's price includes GST; its taxable value is the price taken back out of the rate, to the paisa.
  SELECT jsonb_agg(jsonb_build_object('name', l.name, 'qty', l.qty, 'priceMinor', l.price, 'grossMinor', l.gross,
           'taxableMinor', round(l.gross * 100.0 / (100 + p_percent))::bigint) ORDER BY l.ord),
         sum(round(l.gross * 100.0 / (100 + p_percent))::bigint)
    INTO v_lines, v_taxable
    FROM (SELECT i.ord, i.e ->> 'name' AS name, (i.e ->> 'qty')::bigint AS qty, (i.e ->> 'priceMinor')::bigint AS price,
                 (i.e ->> 'qty')::bigint * (i.e ->> 'priceMinor')::bigint AS gross
            FROM jsonb_array_elements(o.items) WITH ORDINALITY AS i(e, ord)) l;
  v_tax := o.amount_minor - v_taxable;
  IF v_tax < 0 THEN RAISE EXCEPTION 'impossible: the taxable value % is more than the order %', v_taxable, o.amount_minor; END IF;
  IF p_place = v_state THEN v_cgst := v_tax / 2; v_sgst := v_tax - v_cgst; ELSE v_igst := v_tax; END IF;
  v_ist := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_fy := CASE WHEN extract(month FROM v_ist) >= 4 THEN extract(year FROM v_ist)::integer ELSE extract(year FROM v_ist)::integer - 1 END;
  v_number := app.next_invoice_number(v_fy::text || '-' || lpad(((v_fy + 1) % 100)::text, 2, '0'));
  INSERT INTO cms_order_invoices (order_id, number, gst_percent, place_of_supply, supplier_name, supplier_gstin, supplier_state, supplier_address,
      bill_to_name, bill_to_email, bill_to_address, payment_mode, source, lines, taxable_minor, cgst_minor, sgst_minor, igst_minor, total_minor, issued_by)
  VALUES (p_order, v_number, p_percent, p_place, v_name, v_gstin, v_state, v_addr,
      coalesce(v_cust, o.customer_name), v_email, o.deliver_to, app.cms_mode_name(o.mode), app.cms_source_name(o.source), v_lines,
      v_taxable, v_cgst, v_sgst, v_igst, o.amount_minor, v_admin)
  RETURNING * INTO r;
  PERFORM app.cms_audit(v_admin, 'invoice.issue', 'invoice', r.id::text, NULL, NULL,
    jsonb_build_object('order', 'OR-' || o.num, 'number', v_number, 'gstPercent', p_percent, 'place', p_place));
  RETURN app.cms_order_invoice_json(r);
END;
$$;--> statement-breakpoint

-- His Orders table's Invoice column: 0168's list, with each order's invoice number (NULL when it has none).
CREATE OR REPLACE FUNCTION app.cms_orders() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'ref', 'OR-' || o.num, 'at', o.created_at,
        'cust', coalesce(nullif(btrim(u.display_name), ''), u.email, o.customer_name), 'custId', o.user_id, 'email', u.email,
        'src', app.cms_source_name(o.source), 'items', o.items, 'n', (SELECT sum((i ->> 'qty')::int) FROM jsonb_array_elements(o.items) i),
        'amountMinor', o.amount_minor, 'mode', app.cms_mode_name(o.mode), 'status', initcap(o.status), 'deliverTo', o.deliver_to, 'phone', o.phone,
        'paidAt', o.paid_at, 'shippedAt', o.shipped_at, 'deliveredAt', o.delivered_at, 'refundedAt', o.refunded_at, 'failedAt', o.failed_at,
        'invoice', (SELECT v.number FROM cms_order_invoices v WHERE v.order_id = o.id))
        ORDER BY o.created_at DESC, o.id)
      FROM cms_orders o LEFT JOIN users u ON u.id = o.user_id), '[]'::jsonb),
    -- Revenue per day, the last 30 days in India's calendar: money received (paid_at), refunds taken out.
    'days', (SELECT jsonb_agg(jsonb_build_object('day', d::date, 'amountMinor', coalesce((SELECT sum(o.amount_minor) FROM cms_orders o
          WHERE o.paid_at IS NOT NULL AND o.status <> 'refunded' AND (o.paid_at AT TIME ZONE 'Asia/Kolkata')::date = d::date), 0)) ORDER BY d)
      FROM generate_series(app.cms_today() - 29, app.cms_today(), interval '1 day') d));
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.cms_order_invoice_json(cms_order_invoices) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['app.cms_order_invoice(uuid)', 'app.cms_order_invoice_issue(uuid, integer, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
