-- 0179 · sir's 7 December Studio file, the frame's share of it.
--
-- His Shop sells through two kinds of seller, Instagram sellers and Brands
-- (0178 gave cms_brands its channel and Instagram handle). The CMS's own
-- Shop page reads its brands through app.cms_shop(), which did not return
-- them, so an admin could not see or set how a brand sells. The function is
-- the same as 0168's with those two fields added to each brand.

CREATE OR REPLACE FUNCTION app.cms_shop() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Commerce');
  RETURN jsonb_build_object(
    'products', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'ref', 'SP-' || p.num, 'name', p.name, 'brandId', p.brand_id, 'brand', b.name, 'brandStatus', initcap(b.status),
        'cat', p.category, 'made', app.cms_fulfilment_name(p.fulfilment), 'priceMinor', p.price_minor, 'stock', p.stock, 'sold', p.sold,
        'status', initcap(p.status), 'description', p.description, 'updated', p.updated_at) ORDER BY p.created_at DESC, p.id)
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
$$;
