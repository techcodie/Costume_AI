-- 0202 · sir's 13 December asks for the Shop: a product has several pictures, edited in one place
-- with its details, and the site's Shop shows them.
--
-- Until now a shop product had no picture at all. The CMS's "Edit card" kept one image in
-- cms_card_styles, but nothing on the site read a shop card's style, so a picture chosen there
-- never reached the Shop.
--
--   cms_shop_product_images   a product's pictures, in his order; the first is the cover. Each is a
--                             picture the CMS stored (cms_images), named by its sha.
--
-- The one image a shop card already carries becomes that product's first picture, so what an
-- admin chose before is not lost.

CREATE TABLE "cms_shop_product_images" (
	"product_id" uuid NOT NULL,
	"image_sha" text NOT NULL,
	-- Its place among the product's pictures, from 0; 0 is the cover.
	"position" smallint NOT NULL,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_shop_product_images_pkey" PRIMARY KEY ("product_id", "image_sha"),
	-- Twelve pictures a product at most. `position` is NOT NULL, so this is total.
	CONSTRAINT "cms_shop_product_images_position_valid" CHECK ("position" >= 0 AND "position" < 12),
	-- A stored picture's sha. `image_sha` is NOT NULL, so this is total; it also means the column can never hold an org id.
	CONSTRAINT "cms_shop_product_images_sha_shape" CHECK ("image_sha" ~ '^[0-9a-f]{64}$')
);--> statement-breakpoint
ALTER TABLE "cms_shop_product_images" ADD CONSTRAINT "cms_shop_product_images_product_fk" FOREIGN KEY ("product_id") REFERENCES "cms_shop_products"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cms_shop_product_images" ADD CONSTRAINT "cms_shop_product_images_image_fk" FOREIGN KEY ("image_sha") REFERENCES "cms_images"("sha256") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cms_shop_product_images" ADD CONSTRAINT "cms_shop_product_images_added_by_fk" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "cms_shop_product_images_place_once" ON "cms_shop_product_images" ("product_id", "position");--> statement-breakpoint
ALTER TABLE "cms_shop_product_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_shop_product_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a sha is 64 hex characters, never an organisation's id.
CREATE POLICY "cms_shop_product_images_functions_only" ON "cms_shop_product_images" FOR SELECT USING ("image_sha" = app.current_org()::text);--> statement-breakpoint

-- What a shop card already carries: its one image, as the product's cover.
INSERT INTO "cms_shop_product_images" ("product_id", "image_sha", "position", "added_by")
SELECT p.id, s.style ->> 'img', 0, s.updated_by
FROM cms_card_styles s
JOIN cms_shop_products p ON p.id::text = s.item_id
JOIN cms_images i ON i.sha256 = s.style ->> 'img'
WHERE s.kind = 'shop';--> statement-breakpoint

-- A product's pictures, in order, as shas.
CREATE OR REPLACE FUNCTION app.cms_shop_product_pictures(p_id uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce(jsonb_agg(i.image_sha ORDER BY i.position), '[]'::jsonb) FROM cms_shop_product_images i WHERE i.product_id = p_id
$$;--> statement-breakpoint

-- His one Save: the product's pictures become these, in this order. The same list again changes nothing and leaves no audit row.
CREATE OR REPLACE FUNCTION app.cms_shop_product_pictures_set(p_id uuid, p_shas text[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Commerce'); v_before jsonb; v_after jsonb; v_sha text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cms_shop_products WHERE id = p_id) THEN RAISE EXCEPTION 'There is no such product.' USING ERRCODE = 'P0002'; END IF;
  IF p_shas IS NULL THEN RAISE EXCEPTION 'The pictures are a list.' USING ERRCODE = '22023'; END IF;
  IF coalesce(array_length(p_shas, 1), 0) > 12 THEN RAISE EXCEPTION 'A product has 12 pictures at most.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_shas) x) <> coalesce(array_length(p_shas, 1), 0) THEN
    RAISE EXCEPTION 'The same picture is in the list twice.' USING ERRCODE = '22023';
  END IF;
  FOREACH v_sha IN ARRAY p_shas LOOP
    -- NULL or blank is not a picture; anything else must be one the server stored.
    IF v_sha IS NULL OR v_sha = '' THEN RAISE EXCEPTION 'That image was not uploaded. Choose it again.' USING ERRCODE = '22023'; END IF;
    PERFORM app.cms_content_image(v_sha);
  END LOOP;
  v_before := app.cms_shop_product_pictures(p_id);
  v_after := to_jsonb(p_shas);
  IF v_before = v_after THEN RETURN v_after; END IF;
  DELETE FROM cms_shop_product_images WHERE product_id = p_id;
  INSERT INTO cms_shop_product_images (product_id, image_sha, position, added_by)
  SELECT p_id, x.sha, (x.n - 1)::smallint, v_admin FROM unnest(p_shas) WITH ORDINALITY x(sha, n);
  PERFORM app.cms_audit(v_admin, 'shop_product.pictures', 'shop_product', p_id::text, NULL,
    jsonb_build_object('pictures', v_before), jsonb_build_object('pictures', v_after));
  RETURN v_after;
END;
$$;--> statement-breakpoint

-- The CMS's Shop (0179's, each product with its pictures and when it was added, so the editor's preview says New as the Shop does).
CREATE OR REPLACE FUNCTION app.cms_shop() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brandId', p.brand_id, 'brand', b.name, 'brandStatus', initcap(b.status),
        'cat', p.category, 'made', app.cms_fulfilment_name(p.fulfilment), 'priceMinor', p.price_minor, 'stock', p.stock, 'sold', p.sold,
        'status', initcap(p.status), 'description', p.description, 'updated', p.updated_at, 'createdAt', p.created_at,
        'pictures', app.cms_shop_product_pictures(p.id)) ORDER BY p.created_at DESC, p.id)
      FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id), '[]'::jsonb),
    -- A brand's sales: what its products' paid orders came to, refunds taken out.
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', b.id, 'ref', 'BR-' || b.num, 'name', b.name, 'city', coalesce(b.city, ''), 'type', app.cms_brand_kind_name(b.kind),
        'products', (SELECT count(*) FROM cms_shop_products p WHERE p.brand_id = b.id),
        'salesMinor', coalesce((SELECT sum(((i ->> 'qty')::bigint) * ((i ->> 'priceMinor')::bigint))
            FROM cms_orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) i
            JOIN cms_shop_products p ON p.id::text = i ->> 'productId'
            WHERE p.brand_id = b.id AND o.paid_at IS NOT NULL AND o.status <> 'refunded'), 0),
        'status', initcap(b.status), 'channel', b.channel, 'instagram', b.instagram) ORDER BY b.name, b.id)
      FROM cms_brands b), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- What the site's Shop sells (0178's, each product with its pictures).
CREATE OR REPLACE FUNCTION app.shop_storefront() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.current_org();
  RETURN jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brandId', b.id, 'brand', b.name,
        'brandType', app.cms_brand_kind_name(b.kind), 'channel', b.channel, 'instagram', b.instagram, 'city', b.city, 'cat', p.category,
        'madeToMeasure', p.fulfilment = 'made_to_measure', 'made', app.cms_fulfilment_name(p.fulfilment),
        'priceMinor', p.price_minor, 'stock', p.stock, 'description', p.description, 'createdAt', p.created_at,
        'pictures', app.cms_shop_product_pictures(p.id)) ORDER BY p.created_at DESC, p.id)
      FROM cms_shop_products p JOIN cms_brands b ON b.id = p.brand_id
      WHERE p.status = 'live' AND b.status = 'verified'), '[]'::jsonb),
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'type', app.cms_brand_kind_name(b.kind), 'channel', b.channel,
        'instagram', b.instagram, 'city', b.city,
        'products', (SELECT count(*) FROM cms_shop_products p WHERE p.brand_id = b.id AND p.status = 'live')) ORDER BY b.name, b.id)
      FROM cms_brands b WHERE b.status = 'verified'), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── grants ──
-- The list helper is read only inside the functions above, which run as their owner.
REVOKE ALL ON FUNCTION app.cms_shop_product_pictures(uuid) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.cms_shop_product_pictures_set(uuid, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.cms_shop_product_pictures_set(uuid, text[]) TO costume_app;
