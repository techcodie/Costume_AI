'use client';

/**
 * A SHOP PRODUCT, EDITED IN ONE PLACE (sir, 13 December 2026: "put proper
 * profile card along with image, so all changes can be made in one go";
 * "option to add multiple images"; "when we do changes, it should be seen on
 * live preview").
 *
 * One drawer for Add product and Edit. At its top, the Shop's own product card
 * (components/commerce/ShopStudio.tsx `ProductCard`), drawn from what is typed
 * here, so the preview is the card buyers see and not a likeness of it. Under
 * the card, whether the product will be on the Shop once saved, and why not.
 * Then its pictures (up to twelve; the first is the cover) and every detail.
 * One Save writes the details and the pictures as one act
 * (PUT /api/admin/cms/shop/products/:id with `pictures`, 0202).
 *
 * Pictures are keyed by their stored picture's sha, which is what the server
 * keeps and which does not change as they move.
 *
 * The brands are read again when the drawer opens: the page's own list can be
 * a moment old (a brand added just before is still being read back), and a
 * drawer holds what it was opened with. So "add a brand first" is decided
 * here, on that fresh read, and never by the page before opening.
 */
import { useState, type CSSProperties } from 'react';

import { whereOnShop } from '../../lib/shop-where';
import { ProductCard, type ShopProduct } from '../commerce/ShopStudio';
import { send, useRead } from './api';
import { Btn } from './bits';
import { uploadCmsImage } from './content';
import { cx } from './format';
import { Drawer, useLayer } from './layer';

export interface EditedProduct {
  id: string; ref: string; name: string; brandId: string; cat: string; made: string; priceMinor: number; stock: number; status: string;
  description: string | null; createdAt: string; pictures: { sha: string; url: string }[];
}
export interface ProductBrand { id: string; ref: string; name: string; city: string; type: string; status: string; channel: 'brand' | 'instagram'; instagram: string | null }

const CATS = ['Menswear', 'Womenswear', 'Kidswear', 'Accessories', 'Footwear', 'Ethnic', 'Streetwear'] as const;
const MADE = ['Made to measure', 'Ready to ship'] as const;
const STATUSES = ['Live', 'Pending', 'Hidden', 'Rejected'] as const;
export const PICTURES_MAX = 12;
/** The site's fonts, which its own frame sets (app/studio.css `.sv-root`); the admin panel's frame does not. The Shop's and the Marketplace's previews both need them. */
export const SITE_FRAME = { '--sv-fd': "'Antonio','Arial Narrow',sans-serif", '--sv-fb': "'Inter',system-ui,sans-serif", '--sv-fm': "'JetBrains Mono',ui-monospace,monospace" } as CSSProperties;

/** A brand as the editor lists it: by name, with its reference where two brands share a name, so a pick names one brand. */
export function brandLabel(b: { name: string; ref: string }, all: readonly { name: string }[]): string {
  return all.filter((x) => x.name === b.name).length > 1 ? `${b.name} · ${b.ref}` : b.name;
}

const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function ProductEditor({ product: p, brands: opened, onDone }: {
  product: EditedProduct | null; brands: readonly ProductBrand[];
  /** Told what to say once the product is saved; the page reloads its rows. */
  onDone: (message: string) => void;
}): React.ReactElement {
  const { close, toast } = useLayer();
  const [fresh] = useRead<{ brands: ProductBrand[] }>('/api/admin/cms/shop');
  const brands = fresh.state === 'ok' ? fresh.value.brands : opened;
  const [now] = useState(() => Date.now());
  const [name, setName] = useState(p?.name ?? '');
  const [picked, setBrandId] = useState(p?.brandId ?? '');
  // A new product's brand is the first one listed until one is picked.
  const brandId = picked !== '' ? picked : brands[0]?.id ?? '';
  const [cat, setCat] = useState(p?.cat ?? CATS[0]);
  const [made, setMade] = useState(p?.made ?? 'Ready to ship');
  const [price, setPrice] = useState(p === null ? '' : String(p.priceMinor / 100));
  const [stock, setStock] = useState(p === null ? '' : String(p.stock));
  // A new product starts Live: a Live product of a Verified brand is on the Shop as soon as it is saved.
  const [status, setStatus] = useState(p?.status ?? 'Live');
  const [description, setDescription] = useState(p?.description ?? '');
  const [pictures, setPictures] = useState<{ sha: string; url: string }[]>(p?.pictures ?? []);
  const [uploading, setUploading] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const brand = brands.find((b) => b.id === brandId);
  const noBrands = fresh.state === 'ok' && brands.length === 0;
  const where = whereOnShop(status, brand);
  const preview: ShopProduct = {
    id: p?.id ?? 'new-product', ref: p?.ref ?? '', name: name.trim() === '' ? 'Name of the product' : name.trim(), brandId,
    brand: brand?.name ?? '', brandType: brand?.type ?? 'Brand', channel: brand?.channel ?? 'brand', instagram: brand?.instagram ?? null,
    city: brand === undefined || brand.city === '' ? null : brand.city, cat, madeToMeasure: made === 'Made to measure', made,
    priceMinor: Math.max(0, Math.round((Number(price) || 0) * 100)), stock: Number(stock) || 0,
    description: description.trim() === '' ? null : description.trim(), createdAt: p?.createdAt ?? new Date(now).toISOString(), saved: false, pictures,
  };

  const addPictures = async (files: File[]): Promise<void> => {
    const room = PICTURES_MAX - pictures.length;
    if (room <= 0) { toast(`A product has ${PICTURES_MAX} pictures at most.`); return; }
    const take = files.slice(0, room);
    if (files.length > room) toast(`Only ${room} more fit: a product has ${PICTURES_MAX} pictures at most.`);
    for (const [i, f] of take.entries()) {
      setUploading(take.length === 1 ? 'Uploading the picture…' : `Uploading picture ${i + 1} of ${take.length}…`);
      const up = await uploadCmsImage(f, 'shop');
      if (up.error !== null || up.sha === null || up.url === null) { toast(up.error ?? 'The picture was stored, but has no address to show it at.'); continue; }
      const { sha, url } = up;
      setPictures((xs) => (xs.some((x) => x.sha === sha) ? xs : [...xs, { sha, url }]));
    }
    setUploading(null);
  };
  const move = (sha: string, step: -1 | 1): void => setPictures((xs) => {
    const i = xs.findIndex((x) => x.sha === sha), j = i + step;
    if (i < 0 || j < 0 || j >= xs.length) return xs;
    const out = xs.slice();
    const a = out[i], b = out[j];
    if (a === undefined || b === undefined) return xs;
    out[i] = b; out[j] = a;
    return out;
  });

  const save = async (): Promise<void> => {
    if (name.trim() === '') { toast('Add a name'); return; }
    if (brand === undefined) { toast('Pick one of the brands.'); return; }
    setBusy(true);
    const body = { brandId: brand.id, name: name.trim(), cat, price: Number(price === '' ? 0 : price), stock: Number(stock === '' ? 0 : stock), made, status,
      description, pictures: pictures.map((x) => x.sha) };
    const r = p === null ? await send('/api/admin/cms/shop/products', 'POST', body) : await send(`/api/admin/cms/shop/products/${encodeURIComponent(p.id)}`, 'PUT', body);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    close();
    onDone(`${p === null ? 'Product added' : 'Saved'}: ${where}`);
  };

  return (
    <Drawer title={p === null ? 'Add product' : 'Edit product'} testId="shop-editor"
      sub={p === null ? 'Everything about the product in one place. The card is the Shop card as buyers will see it.' : `${p.ref} · the card is the Shop card as buyers see it`}
      foot={<>
        <Btn c="vi" onClick={() => void save()} disabled={busy || uploading !== null || noBrands} testId="shop-editor-save">{p === null ? 'Add product' : 'Save'}</Btn>
        <Btn onClick={close}>Cancel</Btn>
      </>}>
      <div style={{ position: 'sticky', top: -16, zIndex: 2, background: '#fff', padding: '4px 0 12px' }}>
        {/* Drawn, not used: the preview takes no clicks and no focus. */}
        <div className="sv-shp" style={{ ...SITE_FRAME, maxWidth: 230, margin: '0 auto', background: 'transparent' }} inert data-testid="shop-editor-preview">
          <ProductCard p={preview} now={now} onOpen={() => undefined} onSave={() => undefined} onShare={() => undefined} />
        </div>
        <p className={cx('sub')} style={{ textAlign: 'center', marginTop: 6 }} data-testid="shop-editor-where" data-on={where === 'it is on the Shop now' ? 'yes' : 'no'}>
          Once saved: {where === 'it is on the Shop now' ? 'on the Shop.' : `${where}.`}
        </p>
      </div>

      <h4 className={cx('ch')} style={{ marginTop: 6 }}>Pictures</h4>
      <p className={cx('sub')} style={{ marginBottom: 8 }}>Up to {PICTURES_MAX}. The first is the cover on the Shop card; the arrows change the order.</p>
      <div className={cx('se-pics')} data-testid="shop-editor-pictures">
        {pictures.map((x, i) => (
          <figure key={x.sha} className={cx('se-pic')} data-testid="shop-editor-picture" data-sha={x.sha}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture from the platform's own store, by a short-lived link */}
            <img src={x.url} alt={`Picture ${i + 1}`} />
            {i === 0 ? <span className={cx('se-cover')}>Cover</span> : null}
            <figcaption>
              <button type="button" className={cx('btn g sm')} onClick={() => move(x.sha, -1)} disabled={i === 0} aria-label={`Move picture ${i + 1} earlier`}>←</button>
              <button type="button" className={cx('btn g sm')} onClick={() => move(x.sha, 1)} disabled={i === pictures.length - 1} aria-label={`Move picture ${i + 1} later`}>→</button>
              <button type="button" className={cx('btn no sm')} onClick={() => setPictures((xs) => xs.filter((y) => y.sha !== x.sha))} aria-label={`Remove picture ${i + 1}`}>Remove</button>
            </figcaption>
          </figure>
        ))}
        {pictures.length < PICTURES_MAX ? (
          <label className={cx('se-add')}>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading !== null} data-testid="shop-editor-add-pictures"
              onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length > 0) void addPictures(fs); }} />
            <b>+ Add pictures</b><small>JPG, PNG or WebP, 8 MB each</small>
          </label>
        ) : null}
      </div>
      {uploading !== null ? <p className={cx('sub')} role="status" style={{ marginTop: 6 }}>{uploading}</p> : null}

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Details</h4>
      {noBrands ? <p className={cx('note')} style={{ marginBottom: 10 }} data-testid="shop-editor-no-brands">Add a brand first, in Brands and designers: every product belongs to one.</p> : null}
      <div className={cx('g2')}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="se-name">Name</label>
          <input id="se-name" type="text" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="se-brand">Brand</label>
          <select id="se-brand" value={brandId} onChange={(e) => setBrandId(e.target.value)}>
            {brands.map((b) => <option key={b.id} value={b.id}>{brandLabel(b, brands)}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="se-cat">Category</label>
          <select id="se-cat" value={cat} onChange={(e) => setCat(e.target.value)}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className={cx('fl')} htmlFor="se-price">Price in rupees</label>
          <input id="se-price" type="number" min={0} step="any" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="se-stock">Stock</label>
          <input id="se-stock" type="number" min={0} step={1} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="se-made">Fulfilment</label>
          <select id="se-made" value={made} onChange={(e) => setMade(e.target.value)}>{MADE.map((m) => <option key={m}>{m}</option>)}</select></div>
        <div><label className={cx('fl')} htmlFor="se-status">Status</label>
          <select id="se-status" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="se-desc">Description</label>
          <textarea id="se-desc" rows={4} value={description} maxLength={2000} placeholder="What a buyer reads on the product's page" onChange={(e) => setDescription(e.target.value)} /></div>
      </div>
      {brand !== undefined && brand.status !== 'Verified' ? (
        <p className={cx('note')} style={{ marginTop: 10 }}>{sentence(`${brand.name} is ${brand.status === 'Suspended' ? 'suspended' : 'not verified yet'}: its products stay off the Shop until it is Verified in Brands.`)}</p>
      ) : null}
    </Drawer>
  );
}
