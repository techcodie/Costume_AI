'use client';

/**
 * SIR'S SHOP (`VIEWS.shop`, his `sForm`): Products and Brands and designers,
 * his four KPI tiles, his columns, filters and row actions. Read from
 * app.cms_shop() (0168). A product is on the site's Shop when it is Live
 * and its brand is Verified, and the row says so when the brand is not.
 *
 * Where this departs from his file, and why:
 *   - Rating: the product has no reviews, so the column says "No ratings yet"
 *     rather than a figure.
 *   - Add product and Add brand: his file has neither, because his data is
 *     generated. Nothing else creates them yet, so the table's add button does.
 *   - Edit opens his `sForm` fields (with fulfilment and a description). His
 *     "Edit card" is the card editor, which is the Our content group's.
 */
import { useState } from 'react';

import { whereOnShop } from '../../../lib/shop-where';
import { send, useRead } from '../api';
import { Chip, Nm, Nmt, Tabs } from '../bits';
import { Kpi } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { cx, fmt } from '../format';
import { FormModal, useLayer, type FormValues } from '../layer';
import { PageBar, Reading, rs } from './commerce-common';
import { useEditCard } from '../EditCard';

interface Product {
  id: string; ref: string; name: string; brandId: string; brand: string; brandStatus: string; cat: string; made: string;
  priceMinor: number; stock: number; sold: number; status: string; description: string | null;
}
interface Brand { id: string; ref: string; name: string; city: string; type: string; products: number; salesMinor: number; status: string; channel: 'brand' | 'instagram'; instagram: string | null }
interface ShopData { products: Product[]; brands: Brand[] }

const CATS = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;
const MADE = ['Made to measure', 'Ready to ship'] as const;
const STATUSES = ['Live', 'Pending', 'Hidden', 'Rejected'] as const;
const TYPES = ['Brand', 'Budding designer', 'Made-to-measure maker'] as const;
/* Sir's 7 December Shop sells through two kinds of seller (0178): his "Instagram sellers" and "Brands". */
const SELLS_ON = ['Own storefront', 'Instagram'] as const;
/* A brand the team adds itself is one it vouches for, so it starts Verified; Pending keeps it off the Shop for now. */
const NEW_BRAND_STATUSES = ['Verified', 'Pending'] as const;

/** A brand as the product form lists it: by name, with its reference where two brands share a name, so a pick names one brand. */
function brandLabel(b: Brand, all: readonly Brand[]): string {
  return all.filter((x) => x.name === b.name).length > 1 ? `${b.name} · ${b.ref}` : b.name;
}

export function ShopPage(): React.ReactElement {
  const [load, reload] = useRead<ShopData>('/api/admin/cms/shop');
  return (
    <>
      <PageBar t="Shop" />
      <Reading load={load}>{(d) => <Shop d={d} reload={reload} />}</Reading>
    </>
  );
}

function Shop({ d, reload }: { d: ShopData; reload: () => void }): React.ReactElement {
  const editCard = useEditCard('shop');
  const [tab, setTab] = useState<'p' | 'b'>('p');
  const layer = useLayer();
  const { refreshCounts } = useCms();
  const done = (msg: string): void => { layer.toast(msg); reload(); refreshCounts(); };

  const act = async (p: Product, verb: 'approve' | 'reject' | 'hide', msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/shop/products/${encodeURIComponent(p.id)}/${verb}`, 'POST');
    if (r.error !== null) { layer.toast(r.error); return; }
    done(msg);
  };
  const brandAct = async (b: Brand, verb: 'verify' | 'suspend', msg: string): Promise<void> => {
    const r = await send(`/api/admin/cms/shop/brands/${encodeURIComponent(b.id)}/${verb}`, 'POST');
    if (r.error !== null) { layer.toast(r.error); return; }
    done(msg);
  };

  /* His sForm: name, brand, category, price, stock, status — and fulfilment, which his card editor's details carry. */
  const productForm = (p: Product | null): void => {
    if (d.brands.length === 0) { layer.toast('Add a brand first: every product belongs to one.'); return; }
    const labelOf = (id: string): string => { const b = d.brands.find((x) => x.id === id); return b === undefined ? '' : brandLabel(b, d.brands); };
    layer.open(
      <FormModal title={p === null ? 'Add product' : 'Edit product'} sub={p === null ? 'A Live product of a Verified brand is on the Shop as soon as it is saved' : p.ref}
        fields={[
          { k: 'name', l: 'Name', half: true },
          { k: 'brand', l: 'Brand', t: 'select', o: d.brands.map((b) => brandLabel(b, d.brands)), half: true },
          { k: 'cat', l: 'Category', t: 'select', o: CATS, half: true },
          { k: 'price', l: 'Price in rupees', t: 'number', half: true },
          { k: 'stock', l: 'Stock', t: 'number', half: true },
          { k: 'made', l: 'Fulfilment', t: 'select', o: MADE, half: true },
          { k: 'status', l: 'Status', t: 'select', o: STATUSES, half: true },
          { k: 'description', l: 'Description', t: 'textarea', ph: 'What a buyer reads on the Shop' },
        ]}
        vals={p === null ? { status: 'Live', cat: CATS[0], made: 'Ready to ship', price: 0, stock: 0 }
          : { name: p.name, brand: labelOf(p.brandId), cat: p.cat, price: p.priceMinor / 100, stock: p.stock, made: p.made, status: p.status, description: p.description ?? '' }}
        save={async (o: FormValues) => {
          const brand = d.brands.find((b) => brandLabel(b, d.brands) === o['brand']);
          if (brand === undefined) return 'Pick one of the brands.';
          const body = { brandId: brand.id, name: String(o['name'] ?? '').trim(), cat: o['cat'], price: Number(o['price']), stock: Number(o['stock']),
            made: o['made'], status: o['status'], description: String(o['description'] ?? '') };
          const r = p === null ? await send('/api/admin/cms/shop/products', 'POST', body) : await send(`/api/admin/cms/shop/products/${encodeURIComponent(p.id)}`, 'PUT', body);
          if (r.error !== null) return r.error;
          done(`${p === null ? 'Product added' : 'Saved'}: ${whereOnShop(String(o['status']), brand)}`);
          return null;
        }} />,
    );
  };

  const brandForm = (b: Brand | null): void => {
    layer.open(
      <FormModal title={b === null ? 'Add brand' : 'Edit brand'} sub={b === null ? 'Verified: its Live products are on the Shop. Pending: kept off the Shop until you verify it' : b.ref}
        fields={[{ k: 'name', l: 'Name', half: true }, { k: 'city', l: 'City', half: true }, { k: 'type', l: 'Type', t: 'select', o: TYPES, half: true },
          { k: 'sells', l: 'Sells on', t: 'select', o: SELLS_ON, half: true }, { k: 'instagram', l: 'Instagram handle (without @)', half: true },
          ...(b === null ? [{ k: 'status', l: 'Status', t: 'select' as const, o: NEW_BRAND_STATUSES, half: true }] : [])]}
        vals={b === null ? { type: 'Brand', sells: 'Own storefront', status: 'Verified' } : { name: b.name, city: b.city, type: b.type, sells: b.channel === 'instagram' ? 'Instagram' : 'Own storefront', instagram: b.instagram ?? '' }}
        save={async (o: FormValues) => {
          const handle = String(o['instagram'] ?? '').trim().replace(/^@/, '');
          const channel = o['sells'] === 'Instagram' ? 'instagram' : 'brand';
          if (channel === 'instagram' && handle === '') return 'An Instagram seller needs its Instagram handle.';
          const body = { name: String(o['name'] ?? '').trim(), city: String(o['city'] ?? ''), type: o['type'] };
          const r = b === null ? await send<{ id: string }>('/api/admin/cms/shop/brands', 'POST', body) : await send<{ id: string }>(`/api/admin/cms/shop/brands/${encodeURIComponent(b.id)}`, 'PUT', body);
          if (r.error !== null) return r.error;
          const id = b === null ? r.value?.id : b.id;
          if (id === undefined) return 'The brand was saved, but how it sells was not. Open it and save again.';
          if (b === null || channel !== b.channel || (handle === '' ? null : handle) !== b.instagram) {
            const c = await send(`/api/admin/cms/brands/${encodeURIComponent(id)}/channel`, 'PUT', { channel, instagram: handle === '' ? null : handle });
            if (c.error !== null) return c.error;
          }
          if (b === null && o['status'] === 'Verified') {
            const v = await send(`/api/admin/cms/shop/brands/${encodeURIComponent(id)}/verify`, 'POST');
            if (v.error !== null) { done(`Brand added, but it could not be verified: ${v.error}`); return null; }
            done('Brand added and verified: its Live products are on the Shop');
            return null;
          }
          if (b === null) { done('Brand added as Pending: its products stay off the Shop until you Verify it'); return null; }
          done('Saved');
          return null;
        }} />,
    );
  };

  const pCols: Col<Product>[] = [
    { k: 'name', l: 'Product', f: (r) => <Nmt n={r.name} s={`${r.ref} · ${r.brand}${r.brandStatus === 'Verified' ? '' : ` · brand ${r.brandStatus.toLowerCase()}`}`} /> },
    { k: 'cat', l: 'Category' },
    { k: 'made', l: 'Fulfilment' },
    { k: 'price', l: 'Price', a: 'right', f: (r) => rs(r.priceMinor), v: (r) => r.priceMinor },
    { k: 'stock', l: 'Stock', a: 'right', f: (r) => (r.stock === 0 ? <span className={cx('chip ch-r')}>Out</span> : fmt(r.stock)) },
    { k: 'sold', l: 'Sold', a: 'right', f: (r) => fmt(r.sold) },
    { k: 'rating', l: 'Rating', a: 'right', s: false, f: () => <span className={cx('sub')}>No ratings yet</span>, v: () => '' },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  const bCols: Col<Brand>[] = [
    { k: 'name', l: 'Brand', f: (r) => <Nm n={r.name} s={`${r.ref}${r.city === '' ? '' : ` · ${r.city}`}`} /> },
    { k: 'type', l: 'Type' },
    { k: 'channel', l: 'Sells on', f: (r) => (r.channel === 'instagram' ? `Instagram${r.instagram === null ? '' : ` · @${r.instagram}`}` : 'Own storefront'), v: (r) => r.channel },
    { k: 'products', l: 'Products', a: 'right' },
    { k: 'sales', l: 'Sales', a: 'right', f: (r) => rs(r.salesMinor), v: (r) => r.salesMinor },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];

  const live = d.products.filter((p) => p.status === 'Live').length;
  const verified = d.brands.filter((b) => b.status === 'Verified').length;
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Products" v={fmt(d.products.length)} d={`${fmt(live)} live`} k="#b24fc4" ico="cart" testId="kpi-products" /></div>
        <div className={cx('c3')}><Kpi l="Brands" v={fmt(d.brands.length)} d={`${fmt(verified)} verified`} k="#8b6cf0" ico="building" testId="kpi-brands" /></div>
        <div className={cx('c3')}><Kpi l="Units sold" v={fmt(d.products.reduce((a, p) => a + p.sold, 0))} d="all time" k="#1f9a7b" ico="box" testId="kpi-sold" /></div>
        <div className={cx('c3')}><Kpi l="Out of stock" v={fmt(d.products.filter((p) => p.stock === 0).length)} d="need restocking" k="#d2603a" ico="alert" testId="kpi-out" /></div>
      </div>
      <div className={cx('card')} data-card>
        <Tabs tabs={[{ k: 'p', l: 'Products', n: d.products.length }, { k: 'b', l: 'Brands and designers', n: d.brands.length }]} cur={tab} onPick={(k) => setTab(k === 'b' ? 'b' : 'p')} />
        {tab === 'p' ? (
          <CmsTable<Product> id="sp" name="shop-products" rows={d.products} cols={pCols}
            filters={[{ k: 'status', l: 'Status' }, { k: 'cat', l: 'Category' }, { k: 'brand', l: 'Brand' }, { k: 'made', l: 'Fulfilment' }]}
            search={['name', 'brand', 'ref']} add="Add product" onAdd={() => productForm(null)} onRow={(r) => productForm(r)}
            actions={[
              { l: 'Edit', i: 'pen', fn: (r) => productForm(r) },
              { l: 'Edit card', i: 'image', ico: true, fn: (r) => editCard({ id: r.id, name: r.name, brand: r.brand, cat: r.cat, price: r.priceMinor / 100, stock: r.stock, made: r.made, status: r.status, rating: 'New', sold: r.sold }) },
              { l: 'Approve', c: 'ok', if: (r) => r.status === 'Pending', fn: (r) => { void act(r, 'approve', 'Live'); } },
              { l: 'Reject', c: 'no', if: (r) => r.status === 'Pending', fn: (r) => { void act(r, 'reject', 'Rejected'); } },
              { l: 'Hide', if: (r) => r.status === 'Live', fn: (r) => { void act(r, 'hide', 'Hidden'); } },
            ]} />
        ) : (
          <CmsTable<Brand> id="br" name="brands" rows={d.brands} cols={bCols}
            filters={[{ k: 'type', l: 'Type' }, { k: 'status', l: 'Status' }, { k: 'city', l: 'City' }]}
            search={['name', 'ref', 'city']} add="Add brand" onAdd={() => brandForm(null)} onRow={(r) => brandForm(r)}
            actions={[
              { l: 'Verify', c: 'ok', if: (r) => r.status !== 'Verified', fn: (r) => { void brandAct(r, 'verify', 'Verified'); } },
              { l: 'Suspend', c: 'no', if: (r) => r.status === 'Verified', fn: (r) => { void brandAct(r, 'suspend', 'Suspended'); } },
            ]} />
        )}
      </div>
    </>
  );
}
