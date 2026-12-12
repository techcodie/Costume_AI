'use client';

/**
 * A MARKETPLACE LISTING, CORRECTED IN ONE PLACE (sir, 13 December 2026: "while we edit any product we click on edit,
 * if we have side bar open as profile card, as when we do changes, it should be seen on live preview").
 *
 * The listing is a studio's own, published to every studio. At the drawer's top, the Marketplace's own card
 * (components/commerce/MarketplaceStudio.tsx `MarketCard`), drawn from what is typed here, so the preview is the card
 * other studios see and not a likeness of it. Then the listing's pictures, read-only: they are the seller's own
 * library images. Then what the card and the listing page say that a seller would want corrected. One Save writes the
 * seller's listing and its published copy together (PUT /api/admin/cms/market/:id, 0203), so the seller's next
 * publish keeps the change instead of undoing it.
 *
 * Pictures are keyed by their image's id; every field is one input whose identity never depends on what is typed.
 */
import { useState } from 'react';

import { CONDITIONS, type Offer } from '../../lib/commerce';
import { MarketCard, type MarketItem } from '../commerce/MarketplaceStudio';
import { send, useRead } from './api';
import { Btn, Empty } from './bits';
import { cx } from './format';
import { Drawer, useLayer } from './layer';
import { SITE_FRAME } from './ProductEditor';

export interface EditedListing {
  id: string; ref: string; listingId: string; sellerRow: boolean; title: string; description: string | null; offer: Offer;
  priceMinor: number; salePriceMinor: number | null; depositMinor: number | null; currency: string; sizes: string[]; city: string | null;
  condition: string | null; category: string; era: string | null; pieces: number | null; pastUse: string | null; sellerKind: string | null;
  shopName: string | null; instagram: string | null; facebook: string | null; youtube: string | null; website: string | null;
  seller: string; listed: string; views: number; status: string;
  /** The seller's own listing images, in the Marketplace's order, by short-lived links. */
  pictures: { id: string; title: string; url: string }[];
}

const OFFERS: readonly { key: Offer; label: string }[] = [
  { key: 'rent', label: 'For rent' }, { key: 'sell', label: 'For sale' }, { key: 'both', label: 'For rent and for sale' },
];

/** An amount as the field shows it: rupees, from the paise stored. */
const asRupees = (minor: number | null): string => (minor === null ? '' : String(minor / 100));
const toMinor = (typed: string): number => Math.max(0, Math.round((Number(typed) || 0) * 100));
/** An amount as the server takes it: rupees, or nothing when the field is empty. */
const amount = (typed: string): number | null => (typed.trim() === '' ? null : Number(typed));

export function ListingEditor({ id, onDone }: {
  /** The published listing's id, as the Marketplace table lists it. */
  id: string;
  /** Told what to say once the listing is saved; the page reloads its rows. */
  onDone: (message: string) => void;
}): React.ReactElement {
  const [load] = useRead<EditedListing>(`/api/admin/cms/market/${encodeURIComponent(id)}`);
  if (load.state !== 'ok') {
    return (
      <Drawer title="Edit listing" testId="listing-editor" sub="The Marketplace card as other studios see it">
        {load.state === 'loading' ? <p className={cx('sub')} aria-busy="true">Reading the listing…</p> : <Empty>{load.error}</Empty>}
      </Drawer>
    );
  }
  return <ListingForm key={load.value.id} l={load.value} onDone={onDone} />;
}

function ListingForm({ l, onDone }: { l: EditedListing; onDone: (message: string) => void }): React.ReactElement {
  const { close, toast } = useLayer();
  const [title, setTitle] = useState(l.title);
  const [offer, setOffer] = useState<Offer>(l.offer);
  const [price, setPrice] = useState(asRupees(l.priceMinor));
  const [salePrice, setSalePrice] = useState(asRupees(l.salePriceMinor));
  const [deposit, setDeposit] = useState(asRupees(l.depositMinor));
  const [city, setCity] = useState(l.city ?? '');
  const [condition, setCondition] = useState(l.condition ?? '');
  // One text field for every size, as typed: "S, M, L".
  const [sizes, setSizes] = useState(l.sizes.join(', '));
  const [description, setDescription] = useState(l.description ?? '');
  const [busy, setBusy] = useState(false);

  const unit = l.currency === 'INR' ? 'rupees' : l.currency;
  const sizeList = sizes.split(',').map((s) => s.trim()).filter((s) => s !== '');
  const preview: MarketItem = {
    key: `pub.${l.id}`, source: 'shared', listingId: null, publicId: l.id,
    title: title.trim() === '' ? 'Title of the listing' : title.trim(), description: description.trim() === '' ? null : description.trim(),
    category: l.category, offer, priceMinor: toMinor(price), salePriceMinor: offer === 'both' ? toMinor(salePrice) : null,
    depositMinor: offer === 'sell' || deposit.trim() === '' ? null : toMinor(deposit), currency: l.currency, sizes: sizeList,
    city: city.trim() === '' ? null : city.trim(), condition: condition === '' ? null : condition, era: l.era, pieces: l.pieces, pastUse: l.pastUse,
    sellerKind: l.sellerKind, sellerName: l.shopName ?? l.seller, studio: l.seller, instagram: l.instagram, facebook: l.facebook,
    youtube: l.youtube, website: l.website, mine: false, status: 'listed', review: 'approved', images: l.pictures, saved: false, createdAt: l.listed,
  };

  const save = async (): Promise<void> => {
    if (title.trim() === '') { toast('Add a title'); return; }
    setBusy(true);
    const body = {
      title: title.trim(), offer, price: amount(price), salePrice: offer === 'both' ? amount(salePrice) : null,
      deposit: offer === 'sell' ? null : amount(deposit), city, condition: condition === '' ? null : condition, sizes: sizeList, description,
    };
    const r = await send(`/api/admin/cms/market/${encodeURIComponent(l.id)}`, 'PUT', body);
    setBusy(false);
    if (r.error !== null) { toast(r.error); return; }
    close();
    onDone(l.sellerRow ? `Saved. ${l.seller} sees the change in their own listing too.` : 'Saved on the Marketplace.');
  };

  return (
    <Drawer title="Edit listing" testId="listing-editor" sub={`${l.ref} · ${l.status} · the card is the Marketplace card as other studios see it`}
      foot={<>
        <Btn c="vi" onClick={() => void save()} disabled={busy} testId="listing-editor-save">Save</Btn>
        <Btn onClick={close}>Cancel</Btn>
      </>}>
      <div style={{ position: 'sticky', top: -16, zIndex: 2, background: '#fff', padding: '4px 0 12px' }}>
        {/* Drawn, not used: the preview takes no clicks and no focus. */}
        <div className="sv-mkp" style={{ ...SITE_FRAME, maxWidth: 250, margin: '0 auto', background: 'transparent' }} inert data-testid="listing-editor-preview">
          <MarketCard item={preview} onOpen={() => undefined} onSave={() => undefined} onShare={() => undefined} />
        </div>
      </div>

      <p className={cx('note')} data-testid="listing-editor-whose">
        {l.sellerRow
          ? `You are editing ${l.seller}'s own listing. They will see your change in their listing, and it stays when they publish it again.`
          : `${l.seller}'s own listing is no longer there, so only what other studios see is changed.`}
      </p>

      <h4 className={cx('ch')} style={{ marginTop: 6 }}>Pictures</h4>
      <p className={cx('sub')} style={{ marginBottom: 8 }}>The seller&apos;s own photos, shown as they are. The seller changes them from their listing.</p>
      {l.pictures.length === 0 ? <Empty>No pictures yet.</Empty> : (
        <div className={cx('se-pics')} data-testid="listing-editor-pictures">
          {l.pictures.map((x, i) => (
            <figure key={x.id} className={cx('se-pic')} data-testid="listing-editor-picture" data-picture={x.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a seller's photo from the platform's own store, by a short-lived link */}
              <img src={x.url} alt={x.title} />
              {i === 0 ? <span className={cx('se-cover')}>Cover</span> : null}
            </figure>
          ))}
        </div>
      )}

      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Details</h4>
      <div className={cx('g2')}>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="le-title">Title</label>
          <input id="le-title" type="text" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="le-offer">Rent or sell</label>
          <select id="le-offer" value={offer} onChange={(e) => setOffer(e.target.value as Offer)}>
            {OFFERS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="le-price">{offer === 'sell' ? `Price to buy, in ${unit}` : `Day rate, in ${unit}`}</label>
          <input id="le-price" type="number" min={0} step="any" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        {offer === 'both' ? (
          <div><label className={cx('fl')} htmlFor="le-sale">Price to buy, in {unit}</label>
            <input id="le-sale" type="number" min={0} step="any" inputMode="decimal" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} /></div>
        ) : null}
        {offer === 'sell' ? null : (
          <div><label className={cx('fl')} htmlFor="le-deposit">Refundable deposit, in {unit}</label>
            <input id="le-deposit" type="number" min={0} step="any" inputMode="decimal" value={deposit} placeholder="Not said" onChange={(e) => setDeposit(e.target.value)} /></div>
        )}
        <div><label className={cx('fl')} htmlFor="le-city">City</label>
          <input id="le-city" type="text" value={city} maxLength={80} onChange={(e) => setCity(e.target.value)} /></div>
        <div><label className={cx('fl')} htmlFor="le-condition">Condition</label>
          <select id="le-condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
            <option value="">Not said</option>
            {CONDITIONS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select></div>
        <div><label className={cx('fl')} htmlFor="le-sizes">Sizes, separated by commas</label>
          <input id="le-sizes" type="text" value={sizes} placeholder="S, M, L" onChange={(e) => setSizes(e.target.value)} /></div>
        <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="le-desc">Description</label>
          <textarea id="le-desc" rows={4} value={description} maxLength={4000} placeholder="What the listing's page says about the piece"
            onChange={(e) => setDescription(e.target.value)} /></div>
      </div>
    </Drawer>
  );
}
