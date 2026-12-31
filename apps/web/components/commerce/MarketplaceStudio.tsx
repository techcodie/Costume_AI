'use client';

/**
 * COSTUMEAI MARKET — sir's 7 December Marketplace (his `mktOpen`: `mnav`, `mhome`, `mbrowse`, `mitem`, `cal`,
 * `mbox`, `mlist`, `mdone`), in his markup and words, on the API's rows (0178; apps/api/src/routes/commerce-studio.ts).
 *
 * What is real here, and how it differs from his file:
 *   - Every listing is a real one: the studio's own (listed or sold, and the person's own drafts) and other studios'
 *     published copies. His invented sellers, ratings, review counts, "Verified ✓" and Instagram handles made from a
 *     name are not drawn: a seller block shows the shop name, its kind, its city and the handle the seller typed.
 *   - A booking is stored: dates on his calendar, booked dates (struck through) from accepted bookings, his minimum
 *     of two days, the refundable deposit and his 6% damage cover, from the rule the database states. The server
 *     refuses an overlap and works out the money; the summary here uses the same rule before you ask.
 *   - Payments (0192): when the server can take them, "Buy now" is paid online through Razorpay to CostumeAI, and
 *     an accepted booking is paid from Your bookings; each is marked paid only when the server has checked
 *     Razorpay's signature. CostumeAI pays the owner, less its commission, and records the payout. Until payments
 *     are on, nothing is taken: "Buy now" goes to the seller as a request, and the page says so.
 *   - "Make an offer" goes to the seller as an offer; "Message owner" as a message.
 *   - His "How it works" and "Built for trust" say only what the product does: nobody verifies owners yet.
 *
 * Its own words (the header, the hero, How it works, Built for trust, headings, labels and buttons) are <W> texts the
 * site owner types over in Live editing (lib/site-words.ts, key `marketplace`). Listings, prices, counts, what payments
 * are on, form fields and every state or error line are the app's and stay as they are; so do a card's parts, whose
 * words are the CMS card design's (0219).
 */

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  CONDITIONS, MARKET_CATEGORIES, SELLER_KINDS, categoryLabel, conditionLabel, daysBetween, inr, instagramUrl, isBooked,
  linkUrl, mapsUrl, monthCells, priceLine, rentalQuote, sellerKindLabel, spanHitsBooked, type Offer, type RentalRules,
} from '../../lib/commerce';
import { startAndPay, type PayOutcome } from '../../lib/razorpay-checkout';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import { StudioIcon } from '../studio/StudioIcon';
import { CardBands } from '../site/CardSections';
import { useCardParts, type CardPartTools } from '../site/CardParts';
import { W, useWord } from '../site/Words';
import { SaveDialog, ShareDialog, ShareGlyph, say, type SaveTarget, type ShareTarget } from './Dialogs';
import { FacebookMark, InstagramMark, PicturePlace, PinMark, YouTubeMark } from './glyphs';
import { plural } from '../../lib/sizes';

export interface MarketItem {
  key: string; source: 'own' | 'shared'; listingId: string | null; publicId: string | null;
  title: string; description: string | null; category: string; offer: Offer;
  priceMinor: number; salePriceMinor: number | null; depositMinor: number | null; currency: string; sizes: string[];
  city: string | null; condition: string | null; era: string | null; pieces: number | null; pastUse: string | null;
  sellerKind: string | null; sellerName: string; studio: string; instagram: string | null; facebook: string | null; youtube: string | null; website: string | null;
  mine: boolean; status: string; review: string | null; images: { id: string; title: string; url: string }[]; saved: boolean; createdAt: string | null;
}
interface Booking {
  id: string; ref: string; listingId: string; title: string; startsOn: string; endsOn: string; days: number; dayRateMinor: number; depositMinor: number;
  cover: boolean; coverMinor: number; feeMinor: number; totalMinor: number; message: string | null; status: string; askedByMe: boolean;
  bookerName: string | null; bookerStudio: string | null;
  /** When it was paid through Razorpay (0192); null while unpaid. */
  paidAt?: string | null;
}
interface Payments { offered: boolean; why: string | null }

/** A payment's outcome, as the toast says it. */
function payWords(outcome: PayOutcome, paid: string): string {
  return outcome.kind === 'paid' ? paid : outcome.text;
}
type View = { v: 'home' } | { v: 'browse' } | { v: 'item'; key: string } | { v: 'list' } | { v: 'done'; title: string; review: string | null };
type Mode = 'all' | 'rent' | 'buy';
type Sort = 'new' | 'pl' | 'ph';

const STATUS_WORD: Record<string, string> = { requested: 'Requested', accepted: 'Accepted', declined: 'Declined', cancelled: 'Cancelled' };
const ICONS = ['shirt', 'gem', 'scissors', 'star'] as const;
const iconOf = (key: string): (typeof ICONS)[number] => {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 997;
  return ICONS[h % ICONS.length] ?? 'shirt';
};
/** His city list for the form; a seller may type any other. */
const CITY_SUGGESTIONS = ['Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Kolkata', 'Jaipur', 'Pune'];

async function readJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
  return r !== null && r.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}
async function send(url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<{ ok: true; body: unknown } | { ok: false; error: string }> {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }).catch(() => null);
  if (r === null) return { ok: false, error: 'The studio could not be reached.' };
  const json = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, error: (json as { error?: string }).error ?? `The studio answered ${r.status}.` };
  return { ok: true, body: json };
}

/** His sale/rent badge (`.mk-b`). On the card (`part`) its words carry the badge's part key for the card design (0219). */
function Badge({ offer, part }: { offer: Offer; part?: boolean }): React.ReactElement {
  const k = part === true ? 'badge' : undefined;
  return (
    <span className="sv-mk-b">
      {offer === 'sell' ? <i className="sv-s" data-part={k}>For sale</i> : offer === 'rent' ? <i className="sv-r" data-part={k}>For rent</i> : <><i className="sv-r" data-part={k}>Rent</i><i className="sv-s" data-part={k}>Buy</i></>}
    </span>
  );
}

/** His `pcar`: the listing's own photos to slide through, or the picture's place when it has none. */
function Pictures({ item, size = 64 }: { item: MarketItem; size?: number }): React.ReactElement {
  const shown = item.images.slice(0, 3);
  if (shown.length === 0) return <PicturePlace seed={item.key} icon={iconOf(item.key)} size={size} />;
  return (
    <span className="sv-sh-ph sv-sh-car">
      <span className="sv-sh-sl">
        {shown.map((i, n) => (
          /* eslint-disable-next-line @next/next/no-img-element -- a presigned listing photo */
          <span className="sv-sh-s" key={i.id}><img className={`sv-sh-pimg sv-v${n}`} src={i.url} alt={i.title} /></span>
        ))}
      </span>
    </span>
  );
}

/** His `brandBlk`: who sells it, what kind of seller, where, and the handle they gave. */
/** The card's seller line. Each part carries its key for the Marketplace's card design (0219); `t` gives the design's icons, if any. */
function SellerBlock({ item, t, onShare }: { item: MarketItem; t: CardPartTools; onShare: () => void }): React.ReactElement {
  const kind = sellerKindLabel(item.sellerKind);
  return (
    <div className="sv-sc-br">
      <div className="sv-sc-bi">
        {/* One line, ending in "…" in his card: the whole name on hover. */}
        <b data-part="sname" title={item.sellerName}>{item.sellerName}</b>
        {kind === null ? <span className="sv-sc-ty" data-part="stype">{item.studio === item.sellerName ? 'Studio' : item.studio}</span> : <span className="sv-sc-ty" data-part="stype">{kind}</span>}
        <div className="sv-sc-lk">
          {item.city === null ? null : <a href={mapsUrl(item.sellerName, item.city)} target="_blank" rel="noopener noreferrer" title="Open location in Google Maps" onClick={(e) => e.stopPropagation()} data-part="city">{t.icon('city', <PinMark />)}{item.city}</a>}
          {item.instagram === null ? null : <a href={instagramUrl(item.instagram)} target="_blank" rel="noopener noreferrer" title="Open Instagram page" onClick={(e) => e.stopPropagation()} data-part="handle">{t.icon('handle', <InstagramMark id={`ig-${item.key}`} />)}@{item.instagram}</a>}
        </div>
      </div>
      <button type="button" className="sv-shr-b" aria-label="Share to team or WhatsApp" title="Share to team DM or WhatsApp" onClick={(e) => { e.stopPropagation(); onShare(); }} data-part="share">{t.icon('share', <ShareGlyph />)}</button>
    </div>
  );
}

/**
 * A listing's card on the Marketplace. The admin's listing editor (components/cms/ListingEditor.tsx) draws it as its live preview.
 * Its bands go through <CardBands>, which draws them exactly as here unless the Marketplace's card design in the CMS has sections (0218).
 * Each part carries its key (data-part) for the design's per-part look (0219); its icons come through `useCardParts`. A listing's
 * words are its own, so the design changes none of them.
 */
export function MarketCard({ item, onOpen, onSave, onShare }: { item: MarketItem; onOpen: () => void; onSave: () => void; onShare: () => void }): React.ReactElement {
  const price = item.offer === 'sell' ? { amount: inr(item.priceMinor), unit: 'to buy' } : { amount: inr(item.priceMinor), unit: 'per day' };
  const cond = conditionLabel(item.condition);
  const t = useCardParts('market');
  return (
    <article data-w-view className="sv-mk-card" data-item={item.key} data-testid="market-card" onClick={onOpen} role="link" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}>
      <CardBands page="market" head={1} bodyClass="sv-mk-cb" tokens={{ title: item.title, price: price.amount, city: item.city ?? '', seller: item.sellerName }} bands={[
        ['photo', <div key="photo" className="sv-mk-im">
          <Pictures item={item} />
          <Badge offer={item.offer} part />
          <button type="button" className={`sv-sc-hb${item.saved ? ' sv-on' : ''}`} aria-label={item.saved ? 'Saved to My Library' : 'Save to My Library'} aria-pressed={item.saved}
            data-testid="market-save" onClick={(e) => { e.stopPropagation(); onSave(); }} data-part="save">{t.icon('save', <StudioIcon n="bookmark" s={15} sw={2} />)}</button>
        </div>],
        ['title', <h4 key="title" data-part="title">{item.title}</h4>],
        ['seller', <SellerBlock key="seller" item={item} t={t} onShare={onShare} />],
        ['meta', <div key="meta" className="sv-mk-meta">
          {cond === null ? null : <span data-part="meta">{cond}</span>}
          {item.sizes.length === 0 ? null : <span data-part="meta">Size {item.sizes.join(', ')}</span>}
          {item.pieces === null ? null : <span data-part="meta">{item.pieces} pc</span>}
          {item.mine && item.status !== 'listed' ? <span data-testid="market-card-status" data-part="meta">{item.status === 'draft' ? 'Draft' : item.status === 'sold' ? 'Sold' : 'Withdrawn'}</span> : null}
        </div>],
        ['price', <button data-w-view key="price" type="button" className="sv-sc-cart" aria-label={`Open ${item.title}`} onClick={(e) => { e.stopPropagation(); onOpen(); }} data-part="buy">
          <span className="sv-pp"><b data-testid="market-card-price" data-part="price">{price.amount}</b><i data-part="unit">{price.unit}</i></span>
          <span className="sv-ci" data-part="cart">{t.icon('cart', <StudioIcon n="bag" s={17} sw={1.9} />)}</span>
        </button>],
      ]} />
    </article>
  );
}

/**
 * His modal (`modal(d, title, inner, ok)`): `.mk-ov` over the page. `s` is the section of the button that opens it, whose
 * text the title is: one text, one key, so a renamed opener and its dialog's title (and accessible name) say the same.
 */
function Modal({ title, s, children, onClose, foot }: { title: string; s: string; children: React.ReactNode; onClose: () => void; foot?: React.ReactNode }): React.ReactElement {
  const named = useWord(s, title);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sv-mk-ov" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-mk-md" role="dialog" aria-label={named}>
        <button data-w-view type="button" className="sv-mk-mx" onClick={onClose} aria-label="Close">✕</button>
        <h4><W s={s}>{title}</W></h4>
        <div className="sv-mk-mb">{children}</div>
        <div className="sv-mk-mf">{foot ?? <button data-w-view type="button" className="sv-p" onClick={onClose}><W s="marketplace.dialog">Got it</W></button>}</div>
      </div>
    </div>
  );
}

const CHECKER = <span className="sv-mk-chk"><i /><i /><i /><i /><i /></span>;

export function MarketplaceStudio({ start }: { start: { view: 'home' | 'browse' | 'list' | 'mine'; item: string | null; mode: Mode } }): React.ReactElement {
  const [items, setItems] = useState<MarketItem[] | null | 'unread'>(null);
  const [rules, setRules] = useState<RentalRules | null>(null);
  const [payments, setPayments] = useState<Payments | null>(null);
  const [view, setView] = useState<View>(start.item !== null ? { v: 'item', key: start.item } : start.view === 'mine' ? { v: 'home' } : { v: start.view });
  const [mode, setMode] = useState<Mode>(start.mode);
  const [cat, setCat] = useState('');
  const [city, setCity] = useState('');
  const [sort, setSort] = useState<Sort>('new');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState<null | 'mine' | 'terms'>(start.view === 'mine' ? 'mine' : null);
  const [share, setShare] = useState<ShareTarget | null>(null);
  const [save, setSave] = useState<SaveTarget | null>(null);

  const load = useCallback(async () => {
    const [b, r] = await Promise.all([readJson<{ listings: MarketItem[] }>('/api/market/board'), readJson<{ rules: RentalRules; payments?: Payments }>('/api/market/rules')]);
    setItems(b?.listings ?? 'unread');
    setRules(r?.rules ?? null);
    setPayments(r?.payments ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /* The address follows the view, so a listing can be shared and opened again. */
  const go = useCallback((next: View) => {
    setView(next);
    const u = new URL(window.location.href);
    u.searchParams.delete('item'); u.searchParams.delete('view'); u.searchParams.delete('sell');
    if (next.v === 'item') u.searchParams.set('item', next.key);
    else if (next.v !== 'home' && next.v !== 'done') u.searchParams.set('view', next.v);
    window.history.replaceState(null, '', u.toString());
    document.querySelector('.sv-mkp')?.scrollIntoView({ block: 'start' });
  }, []);

  const list = items === null || items === 'unread' ? [] : items;
  const live = list.filter((l) => l.status === 'listed');
  const shown = useMemo(() => {
    let l = live.slice();
    if (mode === 'rent') l = l.filter((x) => x.offer !== 'sell');
    if (mode === 'buy') l = l.filter((x) => x.offer !== 'rent');
    if (cat !== '') l = l.filter((x) => x.category === cat);
    if (city !== '') l = l.filter((x) => x.city === city);
    const t = q.trim().toLowerCase();
    if (t !== '') l = l.filter((x) => [x.title, categoryLabel(x.category), x.era ?? '', x.city ?? '', x.sellerName].join(' ').toLowerCase().includes(t));
    if (sort === 'pl') l.sort((a, b) => a.priceMinor - b.priceMinor || a.key.localeCompare(b.key));
    if (sort === 'ph') l.sort((a, b) => b.priceMinor - a.priceMinor || a.key.localeCompare(b.key));
    return l;
  }, [live, mode, cat, city, q, sort]);
  const cities = [...new Set(live.map((l) => l.city).filter((c): c is string => c !== null))].sort();

  const openSave = (item: MarketItem): void => setSave({
    kind: item.source === 'own' ? 'listing' : 'public_listing', refId: item.source === 'own' ? item.listingId ?? '' : item.publicId ?? '',
    area: 'products', name: item.title, what: 'Marketplace', image: item.images[0]?.url ?? null,
  });
  const openShare = (item: MarketItem): void => setShare({
    title: item.title, subtitle: [categoryLabel(item.category), item.city].filter((x): x is string => x !== null).join(' · '), kind: 'Marketplace',
    link: `/marketplace?item=${encodeURIComponent(item.key)}`, image: item.images[0]?.url ?? null,
  });
  const markSaved = (key: string, saved: boolean): void => setItems((xs) => (xs === null || xs === 'unread' ? xs : xs.map((x) => (x.key === key ? { ...x, saved } : x))));
  const card = (l: MarketItem): React.ReactElement => (
    <MarketCard key={l.key} item={l} onOpen={() => go({ v: 'item', key: l.key })} onSave={() => openSave(l)} onShare={() => openShare(l)} />
  );

  return (
    <div className="sv-abp sv-sup sv-mkp sv-own" data-testid="market-page" data-view={view.v}>
      <header className="sv-mk-nav">
        <a data-w-view className="sv-mk-brand" onClick={() => go({ v: 'home' })} role="link" tabIndex={0}><W s="marketplace.nav">Costume</W><b><W s="marketplace.nav">AI</W></b> <W s="marketplace.nav">Market</W></a>
        <nav>
          <a data-w-view onClick={() => go({ v: 'home' })} role="link" tabIndex={0}><W s="marketplace.nav">Home</W></a>
          <a data-w-view onClick={() => { setMode('rent'); setCat(''); go({ v: 'browse' }); }} role="link" tabIndex={0} data-testid="market-nav-rent"><W s="marketplace.nav">Rent</W></a>
          <a data-w-view onClick={() => { setMode('buy'); setCat(''); go({ v: 'browse' }); }} role="link" tabIndex={0} data-testid="market-nav-buy"><W s="marketplace.nav">Buy</W></a>
          <a data-w-view onClick={() => go({ v: 'list' })} role="link" tabIndex={0}><W s="marketplace.nav">Sell or rent out</W></a>
          <Link href="/shop"><W s="marketplace.nav">Shop</W> ↗</Link>
        </nav>
        <span className="sv-mk-ln" />
        <div className="sv-mk-pl">
          <button data-w-view type="button" onClick={() => go({ v: 'list' })} data-testid="market-list-item"><W s="marketplace.nav">List an item</W></button>
          <button data-w-view type="button" onClick={() => setModal('mine')} data-testid="market-mine"><W s="marketplace.nav">My listings</W></button>
          <button data-w-view type="button" onClick={() => setModal('terms')} data-testid="market-terms"><W s="marketplace.nav">Rental terms</W></button>
        </div>
        <Link className="sv-mk-x" href="/studio/my-space">✕ <W s="marketplace.nav">Close</W></Link>
      </header>
      <div className="sv-mk-body" data-body>
        {items === null ? <p className="sv-mk-empty" aria-busy="true">Reading the marketplace…</p>
          : items === 'unread' ? <p className="sv-mk-empty" role="alert" data-testid="market-unread">The marketplace could not be read just now.</p>
          : view.v === 'home' ? (
            <Home live={live} online={payments?.offered === true} cardOf={card} go={go} setMode={setMode} setCat={setCat} />
          ) : view.v === 'browse' ? (
            <>
              {CHECKER}<hr className="sv-mk-hr" />
              <div className="sv-mk-bh">
                <h1>{mode === 'rent' ? <W s="marketplace.browse">Rent a costume</W> : mode === 'buy' ? <W s="marketplace.browse">Buy a costume</W> : <W s="marketplace.browse">All listings</W>}</h1>
                <label className="sv-mk-s"><StudioIcon n="search" s={15} sw={2} />
                  <input placeholder="Search era, costume, city…" value={q} onChange={(e) => setQ(e.currentTarget.value)} data-testid="market-search" aria-label="Search listings" />
                </label>
              </div>
              <div className="sv-mk-fl">
                <div className="sv-mk-seg">
                  {([['all', <W s="marketplace.mode">All</W>], ['rent', <W s="marketplace.mode">Rent</W>], ['buy', <W s="marketplace.mode">Buy</W>]] as const).map(([k, label]) => (
                    <button data-w-view key={k} type="button" className={mode === k ? 'sv-on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)} data-testid={`market-mode-${k}`}>{label}</button>
                  ))}
                </div>
                <select value={city} onChange={(e) => setCity(e.currentTarget.value)} aria-label="City" data-testid="market-city">
                  <option value="">All cities</option>
                  {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={sort} onChange={(e) => setSort(e.currentTarget.value === 'pl' ? 'pl' : e.currentTarget.value === 'ph' ? 'ph' : 'new')} aria-label="Sort">
                  <option value="new">Newest</option><option value="pl">Price: low to high</option><option value="ph">Price: high to low</option>
                </select>
                <span data-testid="market-count">{shown.length} listing{shown.length === 1 ? '' : 's'}</span>
              </div>
              <div className="sv-mk-chips">
                <button data-w-view type="button" className={cat === '' ? 'sv-on' : ''} onClick={() => setCat('')}><W s="marketplace.chips">All</W></button>
                {MARKET_CATEGORIES.map((c) => <button data-w-view key={c.key} type="button" className={cat === c.key ? 'sv-on' : ''} onClick={() => setCat(c.key)} data-category={c.key}>{c.label}</button>)}
              </div>
              {shown.length > 0 ? <div className="sv-mk-grid" data-testid="market-grid">{shown.map(card)}</div>
                : <div className="sv-mk-empty" data-testid="market-none">{live.length === 0 ? 'Nothing is listed yet. List the first piece.' : 'No listings match. Try another city or category.'}</div>}
            </>
          ) : view.v === 'item' ? (
            <Item key={view.key} itemKey={view.key} rules={rules} payments={payments} all={live} go={go} cardOf={card} onSave={openSave} onShare={openShare} onChanged={load} />
          ) : view.v === 'list' ? (
            <ListForm onCancel={() => go({ v: 'browse' })} onDone={(title, review) => { void load(); go({ v: 'done', title, review }); }} />
          ) : (
            <>
              {CHECKER}<hr className="sv-mk-hr" />
              <div className="sv-mk-dn" data-testid="market-done">
                <span>✓</span>
                {view.review === 'pending' ? (
                  <><h1>Sent for review</h1><p>We will check <b>{view.title}</b> before it goes live on the marketplace. It is listed in your studio now.</p></>
                ) : (
                  <><h1>Listed</h1><p><b>{view.title}</b> is live on the marketplace for every studio on CostumeAI.</p></>
                )}
                <div className="sv-mk-fa">
                  <button data-w-view type="button" className="sv-mk-cta sv-sm" onClick={() => go({ v: 'browse' })}><W s="marketplace.done">BROWSE LISTINGS</W> <span>↘</span></button>
                  <button data-w-view type="button" className="sv-g" onClick={() => go({ v: 'home' })}><W s="marketplace.done">Back to home</W></button>
                </div>
              </div>
            </>
          )}
      </div>
      {modal === 'terms' ? (
        <Modal title="Rental terms" s="marketplace.nav" onClose={() => setModal(null)}>
          {rules === null ? <p role="alert">The rental terms could not be read just now.</p> : (
            <ul className="sv-mk-tl" data-testid="market-terms-list">
              <li>Minimum rental is {rules.minDays} days.</li>
              <li><W s="marketplace.terms">A refundable deposit, stated on every rental, is held until the piece is inspected on return.</W></li>
              <li>Late returns are charged at {rules.lateDayRateTimes}x the day rate.</li>
              <li>Free cancellation up to {rules.freeCancelHours} hours before the start date.</li>
              <li>Damage is assessed on return. Optional damage cover ({rules.coverPercent}% of the rental fee) reduces your risk.</li>
              <li>{payments?.offered === true
                ? 'Once the owner accepts, the fee, cover and deposit are paid online through Razorpay to CostumeAI, which pays the owner and returns the deposit.'
                : 'No payment is taken on CostumeAI yet: the fee, cover and deposit are settled with the owner.'}</li>
            </ul>
          )}
        </Modal>
      ) : null}
      {modal === 'mine' ? <Mine items={list} payments={payments} onClose={() => setModal(null)} onOpen={(key) => { setModal(null); go({ v: 'item', key }); }} onList={() => { setModal(null); go({ v: 'list' }); }} /> : null}
      {share === null ? null : <ShareDialog target={share} onClose={() => setShare(null)} />}
      {save === null ? null : (
        <SaveDialog target={save} onClose={() => setSave(null)} onSaved={(s) => {
          const it = list.find((x) => (x.source === 'own' ? x.listingId : x.publicId) === save.refId);
          if (it !== undefined) markSaved(it.key, s);
        }} />
      )}
    </div>
  );
}

function Home({ live, online, cardOf, go, setMode, setCat }: {
  live: MarketItem[]; online: boolean; cardOf: (l: MarketItem) => React.ReactElement; go: (v: View) => void; setMode: (m: Mode) => void; setCat: (c: string) => void;
}): React.ReactElement {
  const rent = live.find((l) => l.offer !== 'sell');
  const newest = live[0];
  const browse = (m: Mode, c = ''): void => { setMode(m); setCat(c); go({ v: 'browse' }); };
  return (
    <>
      {CHECKER}<hr className="sv-mk-hr" />
      <section className="sv-mk-hero">
        <h1><W s="marketplace.hero">Give every costume a second act.</W></h1>
        <i className="sv-mk-sl" />
        <div className="sv-mk-hr2">
          <button type="button" className="sv-mk-season" onClick={() => browse('rent')} data-testid="market-season">
            <small>This season</small><b>Hire period wear by the day.</b><span>A refundable deposit and damage cover are stated on every rental.</span>
          </button>
          <div className="sv-mk-globes"><span><StudioIcon n="globe" s={30} sw={1.3} /></span><span><StudioIcon n="globe" s={30} sw={1.3} /></span></div>
          <p><W s="marketplace.hero">Production houses and people with beautiful pieces rent them out or sell them on. Find period wear, bridal looks and one-off costumes you can hire by the day or own.</W></p>
          <div className="sv-mk-ways">
            <button type="button" onClick={() => browse('rent')} data-testid="market-hero-rent"><b>Rent ↗</b><small>By the day</small></button>
            <button type="button" onClick={() => browse('buy')} data-testid="market-hero-buy"><b>Buy ↗</b><small>Own it</small></button>
            <button type="button" className="sv-mk-dk" onClick={() => go({ v: 'list' })} data-testid="market-hero-sell"><b>Sell ↗</b><small>List yours</small></button>
          </div>
          <button data-w-view type="button" className="sv-mk-cta" onClick={() => browse('all')}><W s="marketplace.hero">BROWSE LISTINGS</W> <span>↘</span></button>
        </div>
      </section>
      <hr className="sv-mk-hr" />
      <section className="sv-mk-three">
        {/* His first two cards name featured pieces; here they are the newest piece to rent and the newest of all, or say there is none. */}
        <article data-w-view className="sv-o" onClick={() => (rent === undefined ? browse('rent') : go({ v: 'item', key: rent.key }))} data-testid="market-feature-rent">
          <span className="sv-mk-pill"><W s="marketplace.feature">FOR RENT</W></span>
          {rent === undefined || rent.images[0] === undefined ? <PicturePlace seed="rent" icon="shirt" size={120} big /> : <Pictures item={rent} size={120} />}
          <h3>{rent === undefined ? <>Nothing to rent yet.<br />Be the first to list.</> : rent.title}</h3>
        </article>
        <article data-w-view onClick={() => (newest === undefined ? go({ v: 'list' }) : go({ v: 'item', key: newest.key }))} data-testid="market-feature-new">
          <span className="sv-mk-dot"><W s="marketplace.feature">Just listed</W></span>
          {newest === undefined || newest.images[0] === undefined ? <PicturePlace seed="new" icon="gem" size={120} big /> : <Pictures item={newest} size={120} />}
          <h3>{newest === undefined ? <>Nothing listed yet.</> : newest.title}</h3>
        </article>
        <article data-w-view className="sv-w" onClick={() => go({ v: 'list' })}>
          <PicturePlace seed="owners" icon="star" size={120} big />
          <span className="sv-mk-dot"><W s="marketplace.feature">For owners</W></span>
          <h3><W s="marketplace.feature">Own something special?</W><br /><W s="marketplace.feature">List it for rent or sale.</W></h3>
          <button type="button" className="sv-mk-rnd" aria-label="List">↘</button>
        </article>
      </section>
      <section className="sv-mk-vs">
        <div className="sv-mk-vs1"><small><W s="marketplace.split">Marketplace</W></small><h2><W s="marketplace.split">Rent it. Sell it. Pass it on.</W></h2><p><W s="marketplace.split">Pre-owned and one-off pieces from production houses, rental houses and private owners. Hire by the day for a shoot, or buy outright.</W></p></div>
        <div className="sv-mk-vs2"><small><W s="marketplace.split">Shop</W></small><h2><W s="marketplace.split">New from brands and designers.</W></h2><p><W s="marketplace.split">Brand-new products from labels, budding designers and made-to-measure makers.</W></p><Link href="/shop"><W s="marketplace.split">Visit the Shop</W> ↗</Link></div>
      </section>
      <section className="sv-mk-sec">
        <div className="sv-mk-sh"><h2><W s="marketplace.categories">Browse by category</W></h2><button data-w-view type="button" onClick={() => browse('all')}><W s="marketplace.categories">All listings</W> →</button></div>
        <div className="sv-mk-cats" data-testid="market-categories">
          {MARKET_CATEGORIES.map((c) => {
            const n = live.filter((l) => l.category === c.key).length;
            return (
              <button data-w-view key={c.key} type="button" onClick={() => browse('all', c.key)} data-category={c.key}>
                <PicturePlace seed={c.key} icon={c.icon} size={40} />
                <b>{c.label}</b><small data-testid="market-category-count">{n} listing{n === 1 ? '' : 's'}</small>
              </button>
            );
          })}
        </div>
      </section>
      <section className="sv-mk-sec">
        <div className="sv-mk-sh"><h2><W s="marketplace.fresh">Fresh on the marketplace</W></h2><button data-w-view type="button" onClick={() => browse('all')}><W s="marketplace.fresh">See all</W> →</button></div>
        {live.length === 0 ? <div className="sv-mk-empty" data-testid="market-none">Nothing is listed yet. List the first piece.</div> : <div className="sv-mk-grid">{live.slice(0, 8).map(cardOf)}</div>}
      </section>
      <section className="sv-mk-sec" id="mk-how">
        <div className="sv-mk-sh"><h2><W s="marketplace.how">How it works</W></h2></div>
        <div className="sv-mk-how">
          <div><h3><W s="marketplace.how">Renting</W></h3><ol>
            <li><b><W s="marketplace.how">Find</W></b> <W s="marketplace.how">a costume and check the dates it is free.</W></li>
            <li><b><W s="marketplace.how">Book</W></b> <W s="marketplace.how">your days. The owner accepts or declines; the refundable deposit is stated up front.</W></li>
            <li><b><W s="marketplace.how">Receive</W></b> <W s="marketplace.how">it by courier or pick up. Fit check on arrival.</W></li>
            <li><b><W s="marketplace.how">Return</W></b> <W s="marketplace.how">it on time. The deposit is returned after inspection.</W></li>
          </ol></div>
          <div><h3><W s="marketplace.how">Selling or renting out</W></h3><ol>
            <li><b><W s="marketplace.how">List</W></b> <W s="marketplace.how">with photos, condition, size and your price or day rate.</W></li>
            <li><b><W s="marketplace.how">Go live</W></b><W s="marketplace.how">. Every studio on CostumeAI sees it once it is published.</W></li>
            <li><b><W s="marketplace.how">Handle requests</W></b><W s="marketplace.how">. Accept bookings or answer offers in My listings.</W></li>
            <li><b><W s="marketplace.how">Get paid</W></b>{online ? '. Buyers and renters pay CostumeAI online; CostumeAI pays you, less its commission.' : ' by the renter or buyer directly. No payment is taken on CostumeAI yet.'}</li>
          </ol></div>
        </div>
      </section>
      <section className="sv-mk-sec sv-dark">
        <div className="sv-mk-sh"><h2><W s="marketplace.trust">Built for trust</W></h2></div>
        <div className="sv-mk-tr">
          <div><b><W s="marketplace.trust">Refundable deposits</W></b><p><W s="marketplace.trust">Every rental states its deposit before you book.</W></p></div>
          <div><b><W s="marketplace.trust">Damage cover</W></b><p><W s="marketplace.trust">Optional cover on every rental, worked out the same way for everyone.</W></p></div>
          <div><b><W s="marketplace.trust">Booked dates you can see</W></b><p><W s="marketplace.trust">Dates already booked are struck through, and an overlapping request is refused.</W></p></div>
          <div><b><W s="marketplace.trust">Condition notes</W></b><p><W s="marketplace.trust">Listings state condition, size and past use.</W></p></div>
        </div>
      </section>
      <section className="sv-mk-band">
        <h2><W s="marketplace.band">Got racks of costumes sitting idle?</W></h2>
        <button data-w-view type="button" className="sv-mk-cta" onClick={() => go({ v: 'list' })}><W s="marketplace.band">LIST AN ITEM</W> <span>↘</span></button>
        <p><W s="marketplace.band">Questions?</W> <Link href="/care"><W s="marketplace.band">Ask Support</W></Link></p>
      </section>
    </>
  );
}

function Item({ itemKey, rules, payments, all, go, cardOf, onSave, onShare, onChanged }: {
  itemKey: string; rules: RentalRules | null; payments: Payments | null; all: MarketItem[]; go: (v: View) => void; cardOf: (l: MarketItem) => React.ReactElement;
  onSave: (l: MarketItem) => void; onShare: (l: MarketItem) => void; onChanged: () => Promise<void>;
}): React.ReactElement {
  const [read, setRead] = useState<{ listing: MarketItem; booked: { startsOn: string; endsOn: string }[]; bookings: Booking[]; today: string | null } | null | 'missing'>(null);
  const [tab, setTab] = useState<'rent' | 'buy'>('rent');
  const [pic, setPic] = useState(0);
  const [infoTab, setInfoTab] = useState(0);
  const [month, setMonth] = useState(0);
  const [range, setRange] = useState<{ a: string | null; b: string | null }>({ a: null, b: null });
  const [cover, setCover] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Booking | null>(null);
  const [ask, setAsk] = useState<null | 'message' | 'offer' | 'buy' | 'pay'>(null);
  const online = payments?.offered === true;
  const load = useCallback(async () => {
    const b = await readJson<{ listing: MarketItem; booked: { startsOn: string; endsOn: string }[]; bookings: Booking[]; today: string | null }>(`/api/market/board/${encodeURIComponent(itemKey)}`);
    setRead(b ?? 'missing');
    if (b !== null) setTab(b.listing.offer === 'sell' ? 'buy' : 'rent');
  }, [itemKey]);
  useEffect(() => { void load(); }, [load]);
  if (read === null) return <p className="sv-mk-empty" aria-busy="true">Opening the listing…</p>;
  if (read === 'missing') return <><div className="sv-pd-bc"><a data-w-view onClick={() => go({ v: 'home' })}><W s="marketplace.item">Marketplace</W></a></div><p className="sv-mk-empty" data-testid="market-missing">That listing is not on the marketplace.</p></>;
  const l = read.listing;
  const today = read.today ?? new Date().toISOString().slice(0, 10);
  const base = new Date(`${today}T00:00:00Z`);
  const shownMonth = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + month, 1));
  const cells = monthCells(shownMonth.getUTCFullYear(), shownMonth.getUTCMonth());
  const days = range.a !== null && range.b !== null ? daysBetween(range.a, range.b) : 0;
  const minDays = rules?.minDays ?? 2;
  const quote = rules !== null && l.depositMinor !== null && days > 0 ? rentalQuote(days, l.priceMinor, l.depositMinor, rules.coverPercent, cover) : null;
  const similar = all.filter((x) => x.key !== l.key && x.category === l.category).concat(all.filter((x) => x.key !== l.key && x.category !== l.category)).slice(0, 4);
  const cond = conditionLabel(l.condition);
  const kind = sellerKindLabel(l.sellerKind);
  const pick = (d: string): void => {
    setError(null); setBooked(null);
    if (range.a === null || range.b !== null) { setRange({ a: d, b: null }); return; }
    if (d < range.a) { setRange({ a: d, b: null }); return; }
    if (spanHitsBooked(range.a, d, read.booked)) { setError('Those dates run over days already booked. Pick days that are free.'); return; }
    setRange({ a: range.a, b: d });
  };
  const book = async (): Promise<void> => {
    if (range.a === null || range.b === null) return;
    const r = await send('/api/market/bookings', 'POST', { key: l.key, startsOn: range.a, endsOn: range.b, cover, message: note.trim() === '' ? null : note });
    if (!r.ok) { setError(r.error); return; }
    setBooked((r.body as { booking: Booking }).booking);
    setRange({ a: null, b: null });
    say('Booking request sent to the owner');
    await load();
  };
  const decide = async (b: Booking, accept: boolean): Promise<void> => {
    const r = await send(`/api/market/bookings/${b.id}/decide`, 'POST', { accept });
    if (!r.ok) { say(r.error); return; }
    say(accept ? 'Booking accepted' : 'Booking declined');
    await load();
    await onChanged();
  };
  return (
    <>
      {CHECKER}<hr className="sv-mk-hr" />
      <div className="sv-pd-bc">
        <a data-w-view onClick={() => go({ v: 'home' })} role="link" tabIndex={0}><W s="marketplace.item">Marketplace</W></a> › <a data-w-view onClick={() => go({ v: 'browse' })} role="link" tabIndex={0}>{categoryLabel(l.category)}</a> › <span>{l.title}</span>
      </div>
      <div className="sv-pd-w" data-testid="market-item" data-item={l.key}>
        <div className="sv-pd-g">
          <div className="sv-pd-main">
            {l.images[pic] === undefined ? <PicturePlace seed={l.key} icon={iconOf(l.key)} size={150} big />
              : <span className="sv-sh-ph sv-big sv-mk-photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- a presigned listing photo */}
                <img className="sv-sh-pimg" src={l.images[pic]?.url} alt={l.title} /></span>}
            <Badge offer={l.offer} />
          </div>
          {l.images.length > 1 ? (
            <div className="sv-pd-th">
              {l.images.slice(0, 4).map((im, i) => (
                <button data-w-view key={im.id} type="button" className={i === pic ? 'sv-on' : ''} onClick={() => setPic(i)} aria-label={`Photo ${i + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a presigned listing photo */}
                  <span className="sv-sh-ph"><img className="sv-sh-pimg" src={im.url} alt="" /></span>
                </button>
              ))}
            </div>
          ) : null}
          <p className="sv-pd-note">{l.images.length === 0 ? 'No photos yet. The owner adds their own.' : 'Photos from the owner.'}</p>
        </div>
        <div className="sv-pd-i sv-mk-di">
          <div className="sv-mk-meta sv-big">
            <span>{categoryLabel(l.category)}</span>{l.era === null ? null : <span>{l.era}</span>}{l.city === null ? null : <span>{l.city}</span>}
          </div>
          <h1>{l.title}</h1>
          <div className="sv-pd-sl">
            <span className="sv-pd-av">{l.sellerName.slice(0, 1).toUpperCase()}</span>
            <div><b>{l.sellerName}</b><small>{[kind, l.sellerName === l.studio ? null : l.studio].filter((x): x is string => x !== null).join(' · ') || 'Studio on CostumeAI'}</small></div>
            {l.mine ? null : <button data-w-view type="button" onClick={() => setAsk('message')} data-testid="market-message"><W s="marketplace.item">Message owner</W></button>}
          </div>
          <div className="sv-mk-spec">
            <div><small><W s="marketplace.item">Condition</W></small><b>{cond ?? 'Not stated'}</b></div>
            <div><small><W s="marketplace.item">Size</W></small><b>{l.sizes.length === 0 ? 'Not stated' : l.sizes.join(', ')}</b></div>
            <div><small><W s="marketplace.item">Pieces</W></small><b>{l.pieces ?? 'Not stated'}</b></div>
            <div><small><W s="marketplace.item">Used in</W></small><b>{l.pastUse ?? 'Not stated'}</b></div>
          </div>
          {l.offer === 'both' ? (
            <div className="sv-mk-seg sv-two">
              <button data-w-view type="button" className={tab === 'rent' ? 'sv-on' : ''} onClick={() => setTab('rent')}><W s="marketplace.item">Rent it</W></button>
              <button data-w-view type="button" className={tab === 'buy' ? 'sv-on' : ''} onClick={() => setTab('buy')}><W s="marketplace.item">Buy it</W></button>
            </div>
          ) : null}
          <div className="sv-mk-box" data-testid="market-box">
            {tab === 'buy' ? (
              <>
                <div className="sv-mk-pr2"><b>{inr(l.offer === 'both' ? l.salePriceMinor ?? l.priceMinor : l.priceMinor)}</b><small><W s="marketplace.item">one-time purchase · as priced by the owner</W></small></div>
                <div className="sv-mk-act">
                  {l.mine ? null : <button data-w-view type="button" className="sv-blk" onClick={() => setAsk(online ? 'pay' : 'buy')} data-testid="market-buy"><W s="marketplace.item">Buy now</W></button>}
                  {l.mine ? null : <button data-w-view type="button" className="sv-mint" onClick={() => setAsk('offer')} data-testid="market-offer"><W s="marketplace.item">Make an offer</W></button>}
                  <button type="button" className={`sv-rnd${l.saved ? ' sv-on' : ''}`} aria-label="Save to My Library" onClick={() => onSave(l)}><StudioIcon n="bookmark" s={18} sw={2} /></button>
                </div>
                <small className="sv-pd-note" data-testid="market-buy-note">{online
                  ? 'Buy now is paid online through Razorpay to CostumeAI, which pays the owner. The owner arranges delivery.'
                  : 'Buy now sends your request to the owner, who replies to arrange payment and delivery. No payment is taken on CostumeAI yet.'}</small>
              </>
            ) : (
              <>
                <div className="sv-mk-pr2"><b>{inr(l.priceMinor)}</b><small>per day · minimum {plural(minDays, 'day')} · {l.depositMinor === null ? 'deposit not set yet' : `deposit ${inr(l.depositMinor)} (refundable)`}</small></div>
                <div className="sv-mk-cal" data-testid="market-calendar">
                  <div className="sv-mk-ch">
                    <button data-w-view type="button" onClick={() => setMonth((m) => Math.max(0, m - 1))} disabled={month <= 0} aria-label="Previous month">‹</button>
                    <b>{shownMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</b>
                    <button data-w-view type="button" onClick={() => setMonth((m) => Math.min(11, m + 1))} aria-label="Next month">›</button>
                  </div>
                  <div className="sv-mk-cg">
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <em key={`h${String(i)}`}>{d}</em>)}
                    {cells.map((d, i) => {
                      if (d === null) return <i key={`b${String(i)}`} />;
                      const off = d < today || isBooked(d, read.booked);
                      const inside = range.a !== null && range.b !== null && d >= range.a && d <= range.b;
                      const sel = d === range.a || d === range.b;
                      return (
                        <button key={d} type="button" className={`${off ? 'sv-x' : ''}${inside ? ' sv-in' : ''}${sel ? ' sv-sel' : ''}`} disabled={off || l.mine}
                          data-day={d} data-booked={isBooked(d, read.booked) ? 'true' : undefined} onClick={() => pick(d)}>{Number(d.slice(8, 10))}</button>
                      );
                    })}
                  </div>
                  <small><W s="marketplace.item">Struck-through dates are already booked.</W></small>
                </div>
                <div className="sv-mk-sum" data-testid="market-summary">
                  {quote === null || l.depositMinor === null ? <p>{l.depositMinor === null ? 'The owner has not set a deposit yet, so it cannot be booked.' : range.a !== null ? 'Now pick your end date.' : 'Pick your start and end dates.'}</p> : (
                    <>
                      <div><span>{days} day{days === 1 ? '' : 's'} × {inr(l.priceMinor)}</span><b>{inr(quote.feeMinor)}</b></div>
                      <label className="sv-mk-cv"><input type="checkbox" checked={cover} onChange={(e) => setCover(e.currentTarget.checked)} data-testid="market-cover" />Damage cover ({rules?.coverPercent ?? 0}%)<b>{cover ? inr(quote.coverMinor) : ''}</b></label>
                      <div><span><W s="marketplace.item">Refundable deposit</W></span><b>{inr(l.depositMinor)}</b></div>
                      <div className="sv-tot"><span><W s="marketplace.item">Due to the owner</W></span><b data-testid="market-total">{inr(quote.totalMinor)}</b></div>
                    </>
                  )}
                </div>
                {l.mine ? null : (
                  <label className="sv-mk-msg"><span className="sv-shr-lb">Message to the owner (optional)</span>
                    <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.currentTarget.value)} data-testid="market-booking-note" />
                  </label>
                )}
                <div className="sv-mk-act">
                  {l.mine ? null : <button type="button" className="sv-blk" disabled={days < minDays || l.depositMinor === null} onClick={() => { void book(); }} data-testid="market-book"><W s="marketplace.item">Request to book</W></button>}
                  <button type="button" className={`sv-rnd${l.saved ? ' sv-on' : ''}`} aria-label="Save to My Library" onClick={() => onSave(l)}><StudioIcon n="bookmark" s={18} sw={2} /></button>
                </div>
                {days === 1 ? <small className="sv-mk-warn">Minimum rental is {minDays} days.</small> : null}
                {error === null ? null : <small className="sv-mk-warn" role="alert" data-testid="market-error">{error}</small>}
                {booked === null ? null : (
                  <p className="sv-mk-ok" role="status" data-testid="market-booked">
                    Request {booked.ref} sent: {booked.days} days, {inr(booked.totalMinor)} {online ? 'to pay online once the owner accepts' : 'due to the owner if accepted'}. It shows in My listings until the owner answers.{online ? '' : ' No payment is taken here.'}
                  </p>
                )}
              </>
            )}
          </div>
          <ul className="sv-pd-tr"><li><W s="marketplace.item">Refundable deposit stated</W></li><li><W s="marketplace.item">Damage cover available</W></li><li><W s="marketplace.item">Booked dates shown</W></li></ul>
          {l.mine ? (
            <section className="sv-mk-own" data-testid="market-requests">
              <h3 className="sv-pd-h"><W s="marketplace.requests">Booking requests</W></h3>
              {read.bookings.length === 0 ? <p className="sv-pd-note">No requests yet.</p> : read.bookings.map((b) => (
                <div key={b.id} className="sv-mk-rq" data-booking={b.id} data-status={b.status}>
                  <b>{b.bookerName ?? 'Someone'}{b.bookerStudio === null ? '' : ` · ${b.bookerStudio}`}</b>
                  <small>{b.startsOn} to {b.endsOn} · {plural(b.days, 'day')} · {inr(b.totalMinor)}{b.cover ? ' · with cover' : ''} · {STATUS_WORD[b.status] ?? b.status}</small>
                  {b.message === null ? null : <p>{b.message}</p>}
                  {b.status === 'requested' ? (
                    <div className="sv-mk-act">
                      <button type="button" className="sv-blk" onClick={() => { void decide(b, true); }} data-testid="market-accept"><W s="marketplace.requests">Accept</W></button>
                      <button type="button" className="sv-mint" onClick={() => { void decide(b, false); }}><W s="marketplace.requests">Decline</W></button>
                    </div>
                  ) : null}
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </div>
      <div className="sv-pd-tabs">
        <nav>{([
          ['About this costume', <W s="marketplace.item-tabs">About this costume</W>],
          ['Rental terms', <W s="marketplace.item-tabs">Rental terms</W>],
          ['Seller', <W s="marketplace.item-tabs">Seller</W>],
        ] as const).map(([t, label], i) => <button data-w-view key={t} type="button" className={infoTab === i ? 'sv-on' : ''} onClick={() => setInfoTab(i)}>{label}</button>)}</nav>
        {infoTab === 0 ? (
          <div>
            <p>{l.description ?? `${l.title}, listed by ${l.sellerName}.`}</p>
            <ul>
              {l.pieces === null ? null : <li>Includes {l.pieces} piece{l.pieces === 1 ? '' : 's'}</li>}
              {l.pastUse === null ? null : <li>Previously used in: {l.pastUse}</li>}
              {l.city === null ? null : <li>Pickup from {l.city} or courier on request</li>}
            </ul>
          </div>
        ) : infoTab === 1 ? (
          <div>
            {rules === null ? <p role="alert">The rental terms could not be read just now.</p> : (
              <table><tbody>
                <tr><td><W s="marketplace.item-terms">Minimum rental</W></td><td>{plural(rules.minDays, 'day')}</td></tr>
                <tr><td><W s="marketplace.item-terms">Deposit</W></td><td>{l.depositMinor === null ? 'Not set yet' : `${inr(l.depositMinor)} (refundable)`}</td></tr>
                <tr><td><W s="marketplace.item-terms">Late return</W></td><td>{rules.lateDayRateTimes}x day rate per extra day</td></tr>
                <tr><td><W s="marketplace.item-terms">Damage</W></td><td>Assessed on return. Optional cover ({rules.coverPercent}%) covers minor wear.</td></tr>
                <tr><td><W s="marketplace.item-terms">Cancellation</W></td><td>Free up to {rules.freeCancelHours} hours before the start date</td></tr>
              </tbody></table>
            )}
          </div>
        ) : (
          <div>
            <p>{l.sellerName}{kind === null ? '' : `, ${kind.toLowerCase()}`}{l.city === null ? '' : `, ${l.city}`}. Listed through {l.studio} on CostumeAI.</p>
            <ul className="sv-pv-soc">
              {l.instagram === null ? null : <li><a href={instagramUrl(l.instagram)} target="_blank" rel="noopener noreferrer"><InstagramMark id={`igd-${l.key}`} /> @{l.instagram}</a></li>}
              {l.facebook === null ? null : <li><a href={linkUrl(l.facebook)} target="_blank" rel="noopener noreferrer"><FacebookMark /> Facebook</a></li>}
              {l.youtube === null ? null : <li><a href={linkUrl(l.youtube)} target="_blank" rel="noopener noreferrer"><YouTubeMark /> YouTube</a></li>}
              {l.website === null ? null : <li><a href={linkUrl(l.website)} target="_blank" rel="noopener noreferrer"><StudioIcon n="globe" s={13} sw={2} /> Website</a></li>}
            </ul>
          </div>
        )}
      </div>
      {similar.length === 0 ? null : <><h3 className="sv-pd-h"><W s="marketplace.item">Similar listings</W></h3><div className="sv-mk-grid">{similar.map(cardOf)}</div></>}
      <div className="sv-mk-share-row"><button type="button" className="sv-g" onClick={() => onShare(l)}><ShareGlyph s={14} /> <W s="marketplace.item">Share to team or WhatsApp</W></button></div>
      {ask === null ? null : ask === 'pay' ? <BuyOnline item={l} onClose={() => setAsk(null)} onPaid={onChanged} /> : <Ask kind={ask} item={l} onClose={() => setAsk(null)} />}
    </>
  );
}

/** His "Message the owner", "Make an offer" and Buy now: each goes to the seller's enquiries. */
function Ask({ kind, item, onClose }: { kind: 'message' | 'offer' | 'buy'; item: MarketItem; onClose: () => void }): React.ReactElement {
  const [text, setText] = useState('');
  const [offer, setOffer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const go = async (): Promise<void> => {
    const offerMinor = Math.round(Number(offer.replace(/[₹,\s]/g, '')) * 100);
    if (kind === 'offer' && (!Number.isFinite(offerMinor) || offerMinor <= 0)) { setError('Write your offer in rupees.'); return; }
    const r = await send(`/api/market/board/${encodeURIComponent(item.key)}/enquiries`, 'POST', { kind, message: text, ...(kind === 'offer' ? { offerMinor } : {}) });
    if (!r.ok) { setError(r.error); return; }
    say(kind === 'offer' ? 'Offer sent to the owner' : kind === 'buy' ? 'Request to buy sent to the owner' : 'Message sent to the owner');
    onClose();
  };
  // Make an offer and Buy now are their buttons' texts; "Message the owner" is its own (its button says "Message owner").
  const title = kind === 'offer' ? 'Make an offer' : kind === 'buy' ? 'Buy now' : 'Message the owner';
  return (
    <Modal title={title} s={kind === 'message' ? 'marketplace.dialog' : 'marketplace.item'} onClose={onClose} foot={<><button data-w-view type="button" className="sv-g" onClick={onClose}><W s="marketplace.dialog">Cancel</W></button><button type="button" className="sv-p" onClick={() => { void go(); }} data-testid="market-ask-send">{kind === 'offer' ? <W s="marketplace.dialog">Send offer</W> : kind === 'buy' ? <W s="marketplace.dialog">Send request</W> : <W s="marketplace.dialog">Send</W>}</button></>}>
      {kind === 'offer' ? <label>Your offer (₹)<input type="number" min={1} value={offer} onChange={(e) => setOffer(e.currentTarget.value)} data-testid="market-offer-amount" /></label> : null}
      {kind === 'buy' ? <p>Your request goes to {item.sellerName}, who replies to arrange payment and delivery. No payment is taken on CostumeAI yet.</p> : null}
      <label>{kind === 'message' ? 'Your message' : 'Message'}
        <textarea rows={3} value={text} maxLength={1800} placeholder="Ask about fit, dates, pickup or care" onChange={(e) => setText(e.currentTarget.value)} data-testid="market-ask-text" />
      </label>
      {error === null ? null : <p className="sv-mk-err" role="alert">{error}</p>}
    </Modal>
  );
}

/** Buy now, paid online (0192): where to deliver, then Razorpay's checkout; the piece is sold when the server has checked the payment. */
function BuyOnline({ item, onClose, onPaid }: { item: MarketItem; onClose: () => void; onPaid: () => Promise<void> }): React.ReactElement {
  const [deliverTo, setDeliverTo] = useState('');
  const [phone, setPhone] = useState('');
  const [mode, setMode] = useState<'upi' | 'card' | 'net_banking'>('upi');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pay = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    const outcome = await startAndPay(`/api/market/board/${encodeURIComponent(item.key)}/buy`, { mode, deliverTo, phone: phone.trim() === '' ? null : phone });
    setBusy(false);
    if (outcome.kind === 'problem') { setError(outcome.text); return; }
    say(payWords(outcome, `Paid. ${item.title} is yours; the owner arranges delivery.`));
    onClose();
    await onPaid();
  };
  return (
    <Modal title="Buy now" s="marketplace.item" onClose={onClose} foot={<><button data-w-view type="button" className="sv-g" onClick={onClose} disabled={busy}><W s="marketplace.dialog">Cancel</W></button><button type="button" className="sv-p" disabled={busy} onClick={() => { void pay(); }} data-testid="market-pay-go">{busy ? 'Working…' : `Pay ${inr(item.offer === 'both' ? item.salePriceMinor ?? item.priceMinor : item.priceMinor)}`}</button></>}>
      <p>You pay CostumeAI through Razorpay; CostumeAI pays {item.sellerName}, who arranges delivery.</p>
      <label>Deliver to<textarea rows={2} maxLength={500} value={deliverTo} onChange={(e) => setDeliverTo(e.currentTarget.value)} data-testid="market-pay-address" /></label>
      <label>Phone (for the delivery)<input maxLength={30} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} data-testid="market-pay-phone" /></label>
      <label>Pay by<select value={mode} onChange={(e) => setMode(e.currentTarget.value === 'card' ? 'card' : e.currentTarget.value === 'net_banking' ? 'net_banking' : 'upi')} data-testid="market-pay-mode">
        <option value="upi">UPI</option><option value="card">Card</option><option value="net_banking">Net banking</option>
      </select></label>
      {error === null ? null : <p className="sv-mk-err" role="alert" data-testid="market-pay-error">{error}</p>}
    </Modal>
  );
}

/** My listings: the person's own pieces, the requests on them, and the bookings they asked for. */
function Mine({ items, payments, onClose, onOpen, onList }: { items: MarketItem[]; payments: Payments | null; onClose: () => void; onOpen: (key: string) => void; onList: () => void }): React.ReactElement {
  const [b, setB] = useState<{ asked: Booking[]; received: Booking[] } | null | 'unread'>(null);
  const load = useCallback(async () => { setB((await readJson<{ asked: Booking[]; received: Booking[] }>('/api/market/bookings')) ?? 'unread'); }, []);
  useEffect(() => { void load(); }, [load]);
  const mine = items.filter((i) => i.mine);
  const act = async (url: string, body: unknown, done: string): Promise<void> => {
    const r = await send(url, 'POST', body);
    say(r.ok ? done : r.error);
    await load();
  };
  return (
    <Modal title="My listings" s="marketplace.nav" onClose={onClose}>
      <div data-testid="market-mine-list">
        <p className="sv-pd-note"><Link href="/marketplace?tab=studio" data-testid="market-studio-view"><W s="marketplace.mine">Publishing, enquiries and drafts</W></Link> <W s="marketplace.mine">are in your studio view.</W></p>
        {mine.length === 0 ? <p>You have no listings yet. Tap <b><W s="marketplace.nav">List an item</W></b> to add your first one. <button data-w-view type="button" className="sv-g" onClick={onList}><W s="marketplace.nav">List an item</W></button></p> : (
          <ul className="sv-mk-tl">
            {mine.map((m) => (
              <li key={m.key} data-item={m.key}>
                <a data-w-view onClick={() => onOpen(m.key)} role="link" tabIndex={0}>{m.title}</a> · {m.status === 'listed' ? (m.review === 'pending' ? 'waiting for review' : m.review === 'rejected' ? 'not approved' : 'live') : m.status}
              </li>
            ))}
          </ul>
        )}
        <h4><W s="marketplace.mine">Requests on your listings</W></h4>
        {b === null ? <p aria-busy="true">Reading…</p> : b === 'unread' ? <p role="alert">Your bookings could not be read just now.</p>
          : b.received.length === 0 ? <p>None yet.</p> : (
            <ul className="sv-mk-tl">
              {b.received.map((x) => (
                <li key={x.id} data-booking={x.id} data-status={x.status}>
                  <b>{x.title}</b> · {x.bookerName ?? 'Someone'}{x.bookerStudio === null ? '' : ` (${x.bookerStudio})`} · {x.startsOn} to {x.endsOn} · {inr(x.totalMinor)} · {STATUS_WORD[x.status] ?? x.status}{x.paidAt == null ? '' : ' · Paid to CostumeAI'}
                  {x.status === 'requested' ? <> <button type="button" className="sv-p" onClick={() => { void act(`/api/market/bookings/${x.id}/decide`, { accept: true }, 'Booking accepted'); }}><W s="marketplace.mine">Accept</W></button>
                    <button type="button" className="sv-g" onClick={() => { void act(`/api/market/bookings/${x.id}/decide`, { accept: false }, 'Booking declined'); }}><W s="marketplace.mine">Decline</W></button></> : null}
                </li>
              ))}
            </ul>
          )}
        <h4><W s="marketplace.mine">Your bookings</W></h4>
        {b === null || b === 'unread' ? null : b.asked.length === 0 ? <p>None yet.</p> : (
          <ul className="sv-mk-tl">
            {b.asked.map((x) => (
              <li key={x.id} data-booking={x.id} data-status={x.status}>
                <b>{x.title}</b> · {x.ref} · {x.startsOn} to {x.endsOn} · {inr(x.totalMinor)} · {STATUS_WORD[x.status] ?? x.status}{x.paidAt == null ? '' : ' · Paid'}
                {x.status === 'accepted' && x.paidAt == null && payments?.offered === true
                  ? <> <button type="button" className="sv-p" data-testid="market-booking-pay" onClick={() => {
                    void startAndPay(`/api/market/bookings/${x.id}/pay`, {}).then(async (o) => { say(payWords(o, `Paid ${inr(x.totalMinor)} for ${x.title}.`)); await load(); });
                  }}>Pay {inr(x.totalMinor)}</button></> : null}
                {(x.status === 'requested' || x.status === 'accepted') && x.paidAt == null
                  ? <> <button type="button" className="sv-g" onClick={() => { void act(`/api/market/bookings/${x.id}/cancel`, {}, 'Booking withdrawn'); }}><W s="marketplace.mine">Withdraw</W></button></> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

/** His "List an item": what to do, photos, the piece, the price, who is listing, and a live preview of the card. */
function ListForm({ onCancel, onDone }: { onCancel: () => void; onDone: (title: string, review: string | null) => void }): React.ReactElement {
  const [mode, setMode] = useState<Offer>('rent');
  const [f, setF] = useState({ title: '', cat: 'period', era: '', cond: 'like_new', size: '', pcs: '1', city: '', desc: '', pastUse: '', rent: '', dep: '', sale: '',
    seller: '', ig: '', fb: '', yt: '', web: '', kind: 'production_house' });
  const [photos, setPhotos] = useState<(File | null)[]>([null, null, null]);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const previews = useMemo(() => photos.map((p) => (p === null ? null : URL.createObjectURL(p))), [photos]);
  useEffect(() => () => { previews.forEach((u) => { if (u !== null) URL.revokeObjectURL(u); }); }, [previews]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>): void => { const v = e.currentTarget.value; setF((x) => ({ ...x, [k]: v })); };
  const rupees = (t: string): number | null => { const n = Number(t.replace(/[₹,\s]/g, '')); return t.trim() === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100); };
  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (f.title.trim() === '') { setError('Add a title.'); return; }
    if (f.size.trim() === '') { setError('Add the size.'); return; }
    const rent = rupees(f.rent); const dep = rupees(f.dep); const sale = rupees(f.sale);
    if (mode !== 'sell' && (rent === null || dep === null)) { setError('Add a day rate and a deposit.'); return; }
    if (mode !== 'rent' && sale === null) { setError('Add a sale price.'); return; }
    if (!agree) { setError('Please confirm the terms.'); return; }
    const pieces = Number(f.pcs);
    setBusy(true);
    const r = await send('/api/market/listings', 'POST', {
      title: f.title.trim(), currency: 'INR', category: f.cat, status: 'listed', offer: mode,
      priceMinor: mode === 'sell' ? sale : rent, ...(mode === 'both' ? { salePriceMinor: sale } : {}), ...(mode === 'sell' ? {} : { depositMinor: dep }),
      condition: f.cond, era: f.era.trim() || null, sizes: [f.size.trim()], pieces: Number.isInteger(pieces) && pieces >= 1 ? pieces : null,
      city: f.city.trim() || null, description: f.desc.trim() || null, pastUse: f.pastUse.trim() || null, sellerKind: f.kind,
      shopName: f.seller.trim() || null, instagram: f.ig.trim() || null, facebook: f.fb.trim() || null, youtube: f.yt.trim() || null, website: f.web.trim() || null,
    });
    if (!r.ok) { setBusy(false); setError(r.error); return; }
    const id = (r.body as { listing: { id: string } }).listing.id;
    const failed: string[] = [];
    for (const p of photos) {
      if (p === null) continue;
      const up = await uploadFile(p, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { failed.push(up.error); continue; }
      const im = await send(`/api/market/listings/${id}/images`, 'POST', { title: f.title.trim().slice(0, 120), ...up });
      if (!im.ok) failed.push(im.error);
    }
    const pub = await send(`/api/market/listings/${id}/publish`, 'POST', {});
    const reviews = await readJson<{ listings: MarketItem[] }>('/api/market/board');
    setBusy(false);
    if (failed.length > 0) say(`${failed.length} photo${failed.length === 1 ? ' was' : 's were'} not kept: ${failed[0] ?? ''}`);
    if (!pub.ok) { say(`Listed in your studio; not yet on the marketplace: ${pub.error}`); }
    const review = reviews?.listings.find((x) => x.listingId === id)?.review ?? null;
    onDone(f.title.trim(), pub.ok ? review : 'pending');
  };
  const pv = mode === 'sell' ? rupees(f.sale) : rupees(f.rent);
  return (
    <>
      {CHECKER}<hr className="sv-mk-hr" />
      <div className="sv-mk-bh"><h1><W s="marketplace.list">List an item</W></h1><p><W s="marketplace.list">Rent it out, sell it, or both. Every studio on CostumeAI sees it once it is live.</W></p></div>
      <div className="sv-mk-lw">
        <div className="sv-mk-lf">
          <form className="sv-mk-form" noValidate onSubmit={(e) => { void submit(e); }} data-testid="market-form">
            <div className="sv-mk-fg">
              <div className="sv-full"><label>What do you want to do?</label>
                <div className="sv-mk-seg">
                  {([['rent', 'Rent out'], ['sell', 'Sell'], ['both', 'Both']] as const).map(([k, label]) => (
                    <button data-w-view key={k} type="button" className={mode === k ? 'sv-on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)} data-testid={`market-form-mode-${k}`}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="sv-full"><label>Photos <em>front, back and detail shots help</em></label>
                <div className="sv-mk-ph">
                  {photos.map((p, i) => (
                    <label key={`photo${String(i)}`} className="sv-mk-up">
                      <input type="file" accept={IMAGE_TYPES.join(',')} hidden onChange={(e) => { const file = e.currentTarget.files?.[0] ?? null; setPhotos((ps) => ps.map((x, j) => (j === i ? file : x))); }} />
                      {previews[i] == null ? <span><StudioIcon n="plus" s={22} sw={1.6} /><small>Add photo</small></span>
                        : <span style={{ background: `url(${previews[i] ?? ''}) center/cover`, color: 'transparent' }} aria-label={p?.name} />}
                    </label>
                  ))}
                </div>
              </div>
              <div className="sv-full"><label htmlFor="mk-title">Title</label><input id="mk-title" maxLength={200} placeholder="e.g. Mughal court angarkha with jewels" value={f.title} onChange={set('title')} data-testid="market-form-title" /></div>
              <div><label htmlFor="mk-cat">Category</label><select id="mk-cat" value={f.cat} onChange={set('cat')} data-testid="market-form-category">{MARKET_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
              <div><label htmlFor="mk-era">Era or style</label><input id="mk-era" maxLength={80} placeholder="e.g. 1800s, Mughal" value={f.era} onChange={set('era')} /></div>
              <div><label htmlFor="mk-cond">Condition</label><select id="mk-cond" value={f.cond} onChange={set('cond')}>{CONDITIONS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
              <div><label htmlFor="mk-size">Size</label><input id="mk-size" maxLength={20} placeholder="e.g. M, Free size" value={f.size} onChange={set('size')} data-testid="market-form-size" /></div>
              <div><label htmlFor="mk-pcs">Pieces in the set</label><input id="mk-pcs" type="number" min={1} max={500} value={f.pcs} onChange={set('pcs')} /></div>
              <div><label htmlFor="mk-city">City</label><input id="mk-city" list="mk-cities" maxLength={80} value={f.city} onChange={set('city')} data-testid="market-form-city" />
                <datalist id="mk-cities">{CITY_SUGGESTIONS.map((c) => <option key={c} value={c} />)}</datalist></div>
              <div className="sv-full"><label htmlFor="mk-desc">Description and past use</label>
                <textarea id="mk-desc" rows={3} maxLength={4000} placeholder="Materials, measurements, where it was used, care notes" value={f.desc} onChange={set('desc')} data-testid="market-form-description" /></div>
              <div className="sv-full"><label htmlFor="mk-used">Used in <em>the film, series or show, and year</em></label><input id="mk-used" maxLength={200} placeholder="e.g. Feature film, 2024" value={f.pastUse} onChange={set('pastUse')} /></div>
              {mode === 'sell' ? null : <div><label htmlFor="mk-rent">Rent per day (₹)</label><input id="mk-rent" type="number" min={0} placeholder="e.g. 1500" value={f.rent} onChange={set('rent')} data-testid="market-form-rent" /></div>}
              {mode === 'sell' ? null : <div><label htmlFor="mk-dep">Refundable deposit (₹)</label><input id="mk-dep" type="number" min={0} placeholder="e.g. 8000" value={f.dep} onChange={set('dep')} data-testid="market-form-deposit" /></div>}
              {mode === 'rent' ? null : <div><label htmlFor="mk-sale">Sale price (₹)</label><input id="mk-sale" type="number" min={0} placeholder="e.g. 28000" value={f.sale} onChange={set('sale')} data-testid="market-form-sale" /></div>}
              <div className="sv-full sv-mk-soc"><label>Seller page and social <em>shown on your card so buyers can find you</em></label>
                <div className="sv-mk-sg">
                  <div><span>Seller or shop name</span><input maxLength={120} placeholder="e.g. Kalakar Costumes" value={f.seller} onChange={set('seller')} data-testid="market-form-seller" /></div>
                  <div><span>Instagram handle</span><input maxLength={31} placeholder="@yourhandle" value={f.ig} onChange={set('ig')} /></div>
                  <div><span>Facebook page</span><input maxLength={200} placeholder="facebook.com/yourpage" value={f.fb} onChange={set('fb')} /></div>
                  <div><span>YouTube channel</span><input maxLength={200} placeholder="youtube.com/@channel" value={f.yt} onChange={set('yt')} /></div>
                  <div className="sv-full"><span>Website or catalogue link</span><input maxLength={200} placeholder="https://" value={f.web} onChange={set('web')} /></div>
                </div>
              </div>
              <div className="sv-full"><label>You are listing as</label>
                <div className="sv-mk-seg">
                  {SELLER_KINDS.map((k) => <button key={k.key} type="button" className={f.kind === k.key ? 'sv-on' : ''} aria-pressed={f.kind === k.key} onClick={() => setF((x) => ({ ...x, kind: k.key }))}>{k.label}</button>)}
                </div>
              </div>
              <label className="sv-full sv-mk-ag"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.currentTarget.checked)} data-testid="market-form-agree" /> I own this item and agree to the rental and selling terms.</label>
            </div>
            <div className="sv-mk-fa">
              <button data-w-view type="button" className="sv-g" onClick={onCancel}><W s="marketplace.list">Cancel</W></button>
              <button type="submit" className="sv-mk-cta sv-sm" disabled={busy} data-testid="market-form-submit"><W s="marketplace.list">LIST IT</W> <span>↘</span></button>
            </div>
            <small className="sv-mk-err" role="alert" data-testid="market-form-error">{error ?? ''}</small>
          </form>
        </div>
        <aside className="sv-mk-pv">
          <small className="sv-mk-pvh"><W s="marketplace.list">LIVE PREVIEW</W> <em><W s="marketplace.list">this is how buyers will see your card</W></em></small>

          <div>
            <article className="sv-mk-card sv-pv">
              <div className="sv-mk-im">
                {/* eslint-disable-next-line @next/next/no-img-element -- the photo being chosen, shown before it is uploaded */}
                {previews[0] == null ? <PicturePlace seed="preview" icon="shirt" size={60} /> : <span className="sv-sh-ph sv-sh-car sv-pv-im"><img src={previews[0]} alt="" /></span>}
                <Badge offer={mode} />
              </div>
              <div className="sv-mk-cb">
                <h4>{f.title.trim() || 'Your title appears here'}</h4>
                <div className="sv-sc-br"><div className="sv-sc-bi">
                  <b title={f.seller.trim() || 'Your shop name'}>{f.seller.trim() || 'Your shop name'}</b><span className="sv-sc-ty">{sellerKindLabel(f.kind)}</span>
                  <div className="sv-sc-lk">{f.city.trim() === '' ? null : <a><PinMark />{f.city.trim()}</a>}{f.ig.trim() === '' ? null : <a><InstagramMark id="ig-preview" />@{f.ig.trim().replace(/^@+/, '')}</a>}</div>
                </div></div>
                <div className="sv-mk-meta"><span>{conditionLabel(f.cond)}</span><span>Size {f.size.trim() || '-'}</span><span>{f.pcs} pc</span></div>
                <div className="sv-sc-cart"><span className="sv-pp"><b>{pv === null ? '₹ ____' : priceLine(mode, pv, rupees(f.sale)).amount}</b><i>{mode === 'sell' ? 'to buy' : mode === 'rent' ? 'per day' : `per day · or buy ${rupees(f.sale) === null ? '₹ ____' : inr(rupees(f.sale) ?? 0)}`}</i></span><span className="sv-ci"><StudioIcon n="bag" s={17} sw={1.9} /></span></div>
              </div>
            </article>
          </div>
        </aside>
      </div>
    </>
  );
}
