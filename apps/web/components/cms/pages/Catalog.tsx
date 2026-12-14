'use client';

/**
 * SIR'S 14 DECEMBER CATALOG MANAGEMENT (`VIEWS.catalog`, `catForm`): "Add stock
 * once, and its category decides where it goes". His tiles (Items in
 * inventory, Placed live, Waiting or on hold), his five place cards with Open,
 * his table with Place, Take down, Edit, and his bulk Place selected and Hold
 * selected (routes/cms-catalog.ts, 0211).
 *
 * Where this departs from his file, and why (docs/cms.md, question 20):
 *   - His one inventory, whose category picks the place, is a tab per place
 *     here. Each place needs things the others do not — a Shop product a brand
 *     and a fulfilment, Merchandise a minimum order and a template, a Component
 *     a group and an era — so each tab's form is that place's own fields, and
 *     it writes to the table that place's public page reads. His "Placed in"
 *     drop-down, which moves an item between places, and his Categories and
 *     placement tab are therefore not here: an item is made in its place.
 *   - The Marketplace is the studios' own listings: its tab is read only, and
 *     Approve and Remove stay on the Marketplace page, where his file has them.
 *   - His Cost price is kept for the places that have a price (Shop,
 *     Merchandise, Design Studio). It is the team's figure, shown only in this
 *     form, and no public read carries it.
 *   - Places a role cannot open (the Shop is Commerce, the rest Content) say
 *     so, and are left out of the tiles rather than counted as nothing.
 */
import Link from 'next/link';
import { useState } from 'react';

import { getJson, send, useRead, type Load } from '../api';
import { Chip, Empty, Note, Tabs } from '../bits';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { DSC, ERAS, GROUPS, MT, TEMPLATES, uploadCmsImage, type ComponentRow, type DesignRow, type MerchRow } from '../content';
import { cx, fmt, inr, initials } from '../format';
import { ConfirmBox, FormModal, useLayer, type Field, type FormValues } from '../layer';
import { hrefOf, type CmsKey } from '../nav';
import { brandLabel } from '../ProductEditor';
import { whereOnShop } from '../../../lib/shop-where';
import { rs } from './commerce-common';

type Kind = 'shop' | 'merch' | 'ds' | 'comp';
type Tab = Kind | 'market';
type State = 'Placed' | 'Waiting' | 'On hold' | 'Rejected';

interface ShopProduct {
  id: string; ref: string; name: string; brandId: string; brand: string; brandStatus: string; cat: string; made: string;
  priceMinor: number; stock: number; sold: number; status: string; description: string | null; pictures: { sha: string; url: string }[];
}
interface ShopBrand { id: string; ref: string; name: string; status: string }
interface Listing { id: string; ref: string; item: string; seller: string; type: string; priceMinor: number; unit: string; city: string; status: string }

/** One row of a place's table, as his inventory table draws it. `price` is rupees; null where the place has none. */
interface Row {
  id: string; kind: Kind; ref: string; name: string; sub: string; cat: string; price: number | null; stock: number | null;
  status: string; state: State; img: string | null;
  /** The place's own column: a Shop product's brand, Merchandise's minimum order. */
  extra: string;
  /** Placed, and still not seen: a Shop product of a brand that is not verified. */
  warn: string | null;
}

/** His CATD, in his order, with the page each card's Open goes to. */
const PLACES: { k: Tab; l: string; go: CmsKey }[] = [
  { k: 'shop', l: 'Shop', go: 'shop' }, { k: 'market', l: 'Marketplace', go: 'market' }, { k: 'merch', l: 'Movie Merchandise', go: 'merch' },
  { k: 'ds', l: 'Design Studio', go: 'designstudio' }, { k: 'comp', l: 'Components', go: 'components' },
];
const NAME: Record<Tab, string> = { shop: 'Shop', market: 'Marketplace', merch: 'Movie Merchandise', ds: 'Design Studio', comp: 'Components' };
const TABS: { k: Tab; l: string }[] = [
  { k: 'shop', l: 'Shop products' }, { k: 'merch', l: 'Merchandise' }, { k: 'ds', l: 'Design Studio' }, { k: 'comp', l: 'Components' },
  { k: 'market', l: 'Marketplace (read only)' },
];
/** What Place sets in each place, in its own words. Take down and Hold are the server's (0211). */
const PLACED: Record<Kind, string> = { shop: 'Live', merch: 'Live', ds: 'Published', comp: 'Published' };
const DRAFT: Record<Kind, string> = { shop: 'Pending', merch: 'Draft', ds: 'Draft', comp: 'Draft' };
const COSTED: readonly Kind[] = ['shop', 'merch', 'ds'];
const FULFILMENT = ['Made to measure', 'Ready to ship'] as const;
const SHOP_CATS = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;

const stateOf = (status: string): State =>
  status === 'Live' || status === 'Published' ? 'Placed' : status === 'Hidden' ? 'On hold' : status === 'Rejected' ? 'Rejected' : 'Waiting';

function shopRows(d: { products: ShopProduct[] }): Row[] {
  return d.products.map((p) => ({
    id: p.id, kind: 'shop', ref: p.ref, name: p.name, sub: p.made, cat: p.cat, price: p.priceMinor / 100, stock: p.stock,
    status: p.status, state: stateOf(p.status), img: p.pictures[0]?.url ?? null, extra: p.brand,
    // Live and on the Shop are two things: the Shop shows a Live product of a Verified brand only.
    warn: p.status === 'Live' && p.brandStatus !== 'Verified' ? `Not on the Shop: ${p.brand} is not verified` : null,
  }));
}
const merchRows = (d: { rows: MerchRow[] }): Row[] => d.rows.map((m) => ({
  id: m.id, kind: 'merch', ref: m.ref, name: m.name, sub: `${m.type} · ${m.tpl}`, cat: m.type, price: m.price, stock: m.stock,
  status: m.status, state: stateOf(m.status), img: m.imgUrl, extra: fmt(m.moq), warn: null,
}));
const designRows = (d: { rows: DesignRow[] }): Row[] => d.rows.map((x) => ({
  id: x.id, kind: 'ds', ref: x.ref, name: x.title, sub: x.cat, cat: x.cat, price: x.price, stock: null,
  status: x.status, state: stateOf(x.status), img: x.imgUrl, extra: '', warn: null,
}));
const compRows = (d: { rows: ComponentRow[] }): Row[] => d.rows.map((c) => ({
  id: c.id, kind: 'comp', ref: c.ref, name: c.name, sub: [c.era, c.region].filter(Boolean).join(' · '), cat: c.cat, price: null, stock: null,
  status: c.status, state: stateOf(c.status), img: c.imgUrl, extra: '', warn: null,
}));

/** His catThumb: the item's picture, or its initials on his tint. */
function Thumb({ r }: { r: { name: string; img: string | null } }): React.ReactElement {
  return r.img !== null
    ? <span className={cx('cmt')}><img src={r.img} alt="" /></span>
    : <span className={cx('cmt cmi')}>{initials(r.name)}</span>;
}
/** His catPill. */
function Pill({ s }: { s: State }): React.ReactElement {
  return <span className={cx(`cmp ${s === 'Placed' ? 'g' : s === 'Waiting' ? 'w' : 'h'}`)} data-state={s}>{s}</span>;
}

/** A cost as typed: blank keeps none; otherwise rupees from 0 to 1,00,00,000, or the sentence that refuses it. */
function readCost(v: unknown): { cost: number | null } | { error: string } {
  const t = String(v ?? '').trim().replace(/,/g, '');
  if (t === '') return { cost: null };
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? { cost: Math.round(n * 100) / 100 } : { error: 'A cost price is 0 or more rupees, at most 1,00,00,000.' };
}

export function CatalogPage(): React.ReactElement {
  const [shop, reloadShop] = useRead<{ products: ShopProduct[]; brands: ShopBrand[] }>('/api/admin/cms/shop');
  const [merch, reloadMerch] = useRead<{ rows: MerchRow[] }>('/api/admin/cms/merch');
  const [designs, reloadDesigns] = useRead<{ rows: DesignRow[] }>('/api/admin/cms/designs');
  const [comps, reloadComps] = useRead<{ rows: ComponentRow[] }>('/api/admin/cms/components');
  const [market] = useRead<{ listings: Listing[] }>('/api/admin/cms/catalog/market');
  const [tab, setTab] = useState<Tab>('shop');
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();

  const loads: Record<Kind, Load<unknown>> = { shop, merch, ds: designs, comp: comps };
  const rows: Record<Kind, Row[] | null> = {
    shop: shop.state === 'ok' ? shopRows(shop.value) : null,
    merch: merch.state === 'ok' ? merchRows(merch.value) : null,
    ds: designs.state === 'ok' ? designRows(designs.value) : null,
    comp: comps.state === 'ok' ? compRows(comps.value) : null,
  };
  const reload: Record<Kind, () => void> = { shop: reloadShop, merch: reloadMerch, ds: reloadDesigns, comp: reloadComps };
  const done = (k: Kind): void => { reload[k](); refreshCounts(); };
  const brands = shop.state === 'ok' ? shop.value.brands : [];

  /* ── his Place, Take down, Hold ── */
  const act = async (k: Kind, ids: string[], to: 'place' | 'take_down' | 'hold', said: (moved: number) => string): Promise<void> => {
    const r = await send<{ moved: number }>(`/api/admin/cms/catalog/${k}/place`, 'POST', { ids, to });
    if (r.error !== null) { toast(r.error); return; }
    toast(said(r.value?.moved ?? 0));
    done(k);
  };

  /* ── his catForm, as each place's own fields ── */
  const form = async (k: Kind, r: Row | null): Promise<void> => {
    if (k === 'shop' && brands.length === 0) { toast('Add a brand first, in Shop → Brands and designers.'); return; }
    let costWas: number | null = null;
    if (r !== null && COSTED.includes(k)) {
      const c = await getJson<{ costs: Record<string, number> }>(`/api/admin/cms/catalog/costs/${k}`);
      if (c.state === 'refused') { toast(c.error); return; }
      costWas = c.state === 'ok' ? c.value.costs[r.id] ?? null : null;
    }
    const product = k === 'shop' && r !== null && shop.state === 'ok' ? shop.value.products.find((p) => p.id === r.id) : undefined;
    const merchRow = k === 'merch' && r !== null && merch.state === 'ok' ? merch.value.rows.find((m) => m.id === r.id) : undefined;
    const design = k === 'ds' && r !== null && designs.state === 'ok' ? designs.value.rows.find((x) => x.id === r.id) : undefined;
    const comp = k === 'comp' && r !== null && comps.state === 'ok' ? comps.value.rows.find((x) => x.id === r.id) : undefined;
    const labels = brands.map((b) => brandLabel(b, brands));
    const cost: Field = { k: 'cost', l: 'Cost price (optional, only you see it)', half: true, ph: 'In rupees' };
    const now: Field = { k: 'now', l: 'Place it straight away', t: 'toggle' };
    const fields: Field[] = k === 'shop' ? [
      { k: 'name', l: 'Item name' }, { k: 'brand', l: 'Brand', t: 'select', o: labels, half: true }, { k: 'cat', l: 'Category', t: 'select', o: SHOP_CATS, half: true },
      { k: 'made', l: 'Fulfilment', t: 'select', o: FULFILMENT, half: true }, { k: 'stock', l: 'Quantity', t: 'number', half: true },
      { k: 'price', l: 'Selling price', t: 'number', half: true }, cost, { k: 'description', l: 'Description (optional)', t: 'textarea' },
      { k: 'img', l: 'Photo (optional)', t: 'file' }, now,
    ] : k === 'merch' ? [
      { k: 'name', l: 'Item name' }, { k: 'type', l: 'Product type', t: 'select', o: MT, half: true }, { k: 'tpl', l: 'Canvas template', t: 'select', o: TEMPLATES, half: true },
      { k: 'moq', l: 'Minimum order', t: 'number', half: true }, { k: 'stock', l: 'Quantity', t: 'number', half: true },
      { k: 'price', l: 'Selling price (₹2,000 or more)', t: 'number', half: true }, cost, { k: 'img', l: 'Mockup image (optional)', t: 'file' }, now,
    ] : k === 'ds' ? [
      { k: 'name', l: 'Item name' }, { k: 'cat', l: 'Category', t: 'select', o: DSC, half: true },
      { k: 'price', l: 'Selling price (0 for free)', t: 'number', half: true }, cost, { k: 'img', l: 'Photo (optional)', t: 'file' }, now,
    ] : [
      { k: 'name', l: 'Item name' }, { k: 'cat', l: 'Group', t: 'select', o: GROUPS, half: true }, { k: 'era', l: 'Era', t: 'select', o: ERAS, half: true },
      { k: 'region', l: 'Region (optional)', half: true }, { k: 'img', l: 'Reference image (optional)', t: 'file' }, now,
    ];
    const placed = r !== null && r.state === 'Placed';
    const vals: Record<string, string | number | boolean | null> = r === null
      ? { now: true, ...(k === 'shop' ? { brand: labels[0] ?? '', cat: SHOP_CATS[0], made: 'Ready to ship', stock: 0, price: 0 }
        : k === 'merch' ? { type: MT[0], tpl: TEMPLATES[0], moq: 25, stock: 0, price: 2000 }
          : k === 'ds' ? { cat: DSC[0], price: 0 } : { cat: GROUPS[0], era: 'Regional' }) }
      : {
        name: r.name, now: placed, cost: costWas === null ? '' : String(costWas),
        ...(product !== undefined ? {
          brand: labels[brands.findIndex((b) => b.id === product.brandId)] ?? '', cat: product.cat, made: product.made, stock: product.stock,
          price: product.priceMinor / 100, description: product.description ?? '', img: product.pictures.length > 0 ? 'yes' : null,
        } : {}),
        ...(merchRow !== undefined ? { type: merchRow.type, tpl: merchRow.tpl, moq: merchRow.moq, stock: merchRow.stock, price: merchRow.price, img: merchRow.img } : {}),
        ...(design !== undefined ? { cat: design.cat, price: design.price, img: design.img } : {}),
        ...(comp !== undefined ? { cat: comp.cat, era: comp.era, region: comp.region ?? '', img: comp.img } : {}),
      };

    const save = async (o: FormValues): Promise<string | null> => {
      const name = String(o['name'] ?? '').trim();
      if (name === '') return 'Give the item a name';
      const c = COSTED.includes(k) ? readCost(o['cost']) : { cost: null };
      if ('error' in c) return c.error;
      // Place it straight away: placed or not. An item left as it was keeps its own status (Hidden, In review…).
      const status = o['now'] === true ? PLACED[k] : r === null ? DRAFT[k] : placed ? (k === 'shop' ? 'Hidden' : DRAFT[k]) : r.status;
      let image: string | null = null;
      if (o['img'] instanceof File) {
        const up = await uploadCmsImage(o['img'], k === 'shop' ? 'shop_product' : k === 'merch' ? 'merch' : k === 'ds' ? 'design' : 'component');
        if (up.error !== null) return up.error;
        image = up.sha;
      }
      const path = { shop: '/api/admin/cms/shop/products', merch: '/api/admin/cms/merch', ds: '/api/admin/cms/designs', comp: '/api/admin/cms/components' }[k];
      const brand = brands[labels.indexOf(String(o['brand'] ?? ''))];
      const payload = k === 'shop' ? {
        brandId: brand?.id ?? null, name, cat: o['cat'], price: Number(o['price']), stock: Number(o['stock']), made: o['made'], status,
        description: String(o['description'] ?? ''),
        // A new photo becomes the cover; the product's other pictures stay, in their order. No photo keeps them all.
        ...(image !== null ? { pictures: [image, ...(product?.pictures ?? []).map((p) => p.sha).filter((s) => s !== image)].slice(0, 12) } : {}),
      } : k === 'merch' ? {
        name, type: o['type'], price: Number(o['price']), moq: Number(o['moq']), stock: Number(o['stock']), tpl: o['tpl'], status, image,
      } : k === 'ds' ? {
        title: name, cat: o['cat'], price: Number(o['price']), status, image,
      } : {
        name, cat: o['cat'], era: o['era'], region: String(o['region'] ?? ''), status, image,
      };
      const saved = await send<{ id: string }>(r === null ? path : `${path}/${r.id}`, r === null ? 'POST' : 'PUT', payload);
      if (saved.error !== null) return saved.error;
      const id = r?.id ?? saved.value?.id ?? null;
      done(k);
      if (id !== null && COSTED.includes(k) && c.cost !== costWas) {
        const kept = await send(`/api/admin/cms/catalog/costs/${k}/${id}`, 'PUT', { cost: c.cost });
        if (kept.error !== null) { toast(`Saved, but the cost price was not: ${kept.error}`); return null; }
      }
      const where = k === 'shop' ? whereOnShop(status, brand === undefined ? undefined : { name: brand.name, status: brand.status }) : null;
      toast(r !== null ? (where !== null ? `Saved: ${where}` : 'Saved')
        : where !== null ? `${name} added: ${where}` : status === PLACED[k] ? `${name} added and placed in ${NAME[k]}` : `${name} added`);
      return null;
    };
    open(<FormModal title={r === null ? `Add stock to ${NAME[k]}` : `Edit ${r.name}`} testId="cms-catalog-form"
      sub={r === null ? `Add what has come in. It is placed in ${NAME[k]}, the page whose fields these are.` : r.ref}
      fields={fields} vals={vals} save={save} label={r === null ? 'Add stock' : 'Save'} />);
  };

  const remove = (r: Row): void => open(
    <ConfirmBox msg={`Delete "${r.name}"? This removes it from ${NAME[r.kind]}.`} label="Delete" onYes={async () => {
      const path = { shop: `/api/admin/cms/catalog/shop/${r.id}`, merch: `/api/admin/cms/merch/${r.id}`, ds: `/api/admin/cms/designs/${r.id}`, comp: `/api/admin/cms/components/${r.id}` }[r.kind];
      const x = await send(path, 'DELETE');
      if (x.error !== null) return x.error;
      toast('Deleted');
      done(r.kind);
      return null;
    }} />,
  );

  /* ── his tiles and place cards, over what this role can read ── */
  const readable = (Object.keys(rows) as Kind[]).flatMap((k) => rows[k] ?? []);
  const live = readable.filter((x) => x.state === 'Placed');
  const hidden = live.filter((x) => x.warn !== null).length;
  const waiting = readable.filter((x) => x.state !== 'Placed');
  const units = readable.reduce((a, x) => a + (x.stock ?? 0), 0);
  const refused = (Object.keys(loads) as Kind[]).filter((k) => loads[k].state === 'refused');
  const marketLive = market.state === 'ok' ? market.value.listings.filter((l) => l.status === 'Live').length : null;

  const card = (p: { k: Tab; l: string; go: CmsKey }): React.ReactElement => {
    const load = p.k === 'market' ? market : loads[p.k];
    const list = p.k === 'market' ? null : rows[p.k];
    return (
      <div key={p.k} className={cx('cmd')} data-place={p.k}>
        <div className={cx('cmdh')}><b>{p.l}</b><Link className={cx('btn g sm')} href={hrefOf(p.go)}>Open</Link></div>
        {load.state === 'refused' ? <div className={cx('cmdw')}>{load.error}</div>
          : load.state === 'loading' ? <div className={cx('cmdw')}>Reading…</div>
            : p.k === 'market' ? <>
              <div className={cx('cmdn')} data-testid="catalog-live-market">{fmt(marketLive ?? 0)}<small> live, listed by studios</small></div>
              <div className={cx('cmdw')}>Not placed from the catalog</div>
            </> : <>
              <div className={cx('cmdn')} data-testid={`catalog-live-${p.k}`}>{fmt((list ?? []).filter((x) => x.state === 'Placed').length)}<small> live from the catalog</small></div>
              <div className={cx('cmdw')} data-testid={`catalog-waiting-${p.k}`}>{(() => {
                const w = (list ?? []).filter((x) => x.state !== 'Placed').length;
                return w > 0 ? `${fmt(w)} waiting to be placed` : 'Nothing waiting';
              })()}</div>
            </>}
      </div>
    );
  };

  /* ── a place's table ── */
  const itemCol: Col<Row> = { k: 'name', l: 'Item', f: (r) => <div className={cx('nm')}><Thumb r={r} /><div><b>{r.name}</b><small>{r.ref}{r.sub !== '' ? ` · ${r.sub}` : ''}</small></div></div> };
  const stateCol: Col<Row> = { k: 'state', l: 'State', f: (r) => <><Pill s={r.state} />{r.warn !== null ? <small className={cx('cmo')}>{r.warn}</small> : null}</> };
  const priceCol: Col<Row> = { k: 'price', l: 'Price', a: 'right', f: (r) => (r.price === null ? '' : r.kind === 'ds' && r.price === 0 ? 'Free' : r.kind === 'shop' ? rs(Math.round(r.price * 100)) : inr(r.price)) };
  const stockCol: Col<Row> = { k: 'stock', l: 'In stock', a: 'right', f: (r) => fmt(r.stock ?? 0) };
  const colsOf = (k: Kind): Col<Row>[] => k === 'shop'
    ? [itemCol, { k: 'cat', l: 'Category' }, { k: 'extra', l: 'Brand' }, stockCol, priceCol, stateCol]
    : k === 'merch' ? [itemCol, { k: 'cat', l: 'Type' }, { k: 'extra', l: 'Minimum order', a: 'right', v: (r) => Number(r.extra.replace(/,/g, '')) }, stockCol, priceCol, stateCol]
      : k === 'ds' ? [itemCol, { k: 'cat', l: 'Category' }, priceCol, stateCol]
        : [itemCol, { k: 'cat', l: 'Group' }, stateCol];

  const table = (k: Kind): React.ReactElement => {
    const load = loads[k];
    const list = rows[k];
    if (load.state === 'refused') return <p className={cx('note')} role="alert" data-testid="cms-refused">{load.error}</p>;
    if (list === null) return <Empty>Reading…</Empty>;
    return (
      <CmsTable<Row> id={`cat-${k}`} name={NAME[k].toLowerCase()} rows={list}
        filters={[{ k: 'cat', l: k === 'comp' ? 'Group' : k === 'merch' ? 'Type' : 'Category' }, { k: 'state', l: 'State' }]}
        search={['name', 'ref', 'cat', 'sub']} add="Add stock" onAdd={() => void form(k, null)}
        bulk={[
          { l: 'Place selected', fn: (ids) => act(k, ids, 'place', (n) => `${fmt(n)} item${n === 1 ? '' : 's'} placed`) },
          { l: 'Hold selected', fn: (ids) => act(k, ids, 'hold', () => 'Held back') },
        ]}
        cols={colsOf(k)}
        actions={[
          { l: 'Place', c: 'vi', if: (r) => r.state !== 'Placed', fn: (r) => void act(k, [r.id], 'place', () => `${r.name} placed in ${NAME[k]}`) },
          { l: 'Take down', if: (r) => r.state === 'Placed', fn: (r) => void act(k, [r.id], 'take_down', () => `${r.name} taken down`) },
          { l: 'Edit', i: 'pen', fn: (r) => void form(k, r) },
          { l: 'Delete', c: 'no', i: 'trash', ico: true, fn: remove },
        ]} />
    );
  };

  const marketTable = (): React.ReactElement => {
    if (market.state === 'refused') return <p className={cx('note')} role="alert" data-testid="cms-refused">{market.error}</p>;
    if (market.state === 'loading') return <Empty>Reading…</Empty>;
    return (
      <>
        <Note>Marketplace listings belong to the studios and people who list them, so they are shown here read only. Approve and Remove are on the Marketplace page.</Note>
        <CmsTable<Listing> id="cat-market" name="listings" rows={market.value.listings}
          filters={[{ k: 'status', l: 'Status' }, { k: 'type', l: 'Rent or sell' }]} search={['item', 'seller', 'ref', 'city']}
          cols={[
            { k: 'item', l: 'Listing', f: (r) => <div className={cx('nm')}><Thumb r={{ name: r.item, img: null }} /><div><b>{r.item}</b><small>{r.ref} · {r.seller}</small></div></div> },
            { k: 'type', l: 'Type', f: (r) => <Chip t={r.type} /> },
            { k: 'priceMinor', l: 'Price', a: 'right', f: (r) => `${rs(r.priceMinor)} ${r.unit}`.trim() },
            { k: 'city', l: 'City' },
            { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
          ]} />
      </>
    );
  };

  const counts: Record<Tab, number | undefined> = {
    shop: rows.shop?.length, merch: rows.merch?.length, ds: rows.ds?.length, comp: rows.comp?.length,
    market: market.state === 'ok' ? market.value.listings.length : undefined,
  };

  return (
    <div data-testid="cms-page-catalog">
      <div className={cx('card')} data-card>
        <Tabs tabs={TABS.map((t) => ({ k: t.k, l: t.l, ...(counts[t.k] !== undefined ? { n: fmt(counts[t.k]) } : {}) }))} cur={tab} onPick={(k) => setTab(k as Tab)} />
        <div className={cx('rg-k')} style={{ marginBottom: 12 }} data-testid="catalog-tiles">
          <div><small>Items in inventory</small><b data-testid="catalog-items">{fmt(readable.length)}</b><em>{fmt(units)} units in stock</em></div>
          <div><small>Placed live</small><b data-testid="catalog-placed">{fmt(live.length)}</b>
            <em>{hidden > 0 ? `${fmt(hidden)} not visible: brand not verified` : 'visible on the platform'}</em></div>
          <div><small>Waiting or on hold</small><b data-testid="catalog-waiting">{fmt(waiting.length)}</b><em>{fmt(waiting.filter((x) => x.state === 'On hold').length)} on hold</em></div>
        </div>
        {refused.length > 0 ? <Note>Not counted above: {refused.map((k) => NAME[k]).join(', ')}, which your admin role does not open.</Note> : null}
        <div className={cx('cmds')}>{PLACES.map(card)}</div>
        {tab === 'market' ? marketTable() : table(tab)}
      </div>
    </div>
  );
}
