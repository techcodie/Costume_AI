'use client';

/**
 * THE SHOP (preview36 layers 29 and 36 `renderShop`): your workshops' and
 * suppliers' catalogue pieces, searched and filtered by kind, saved, put in a
 * cart, and ordered — the cart goes out as draft purchase orders, one per
 * vendor and currency, on the production you choose (`/api/shop-orders`).
 *
 * Prices are the charge each workshop recorded on its piece; a piece with
 * none says "Price on request" and cannot go in the cart, since an order line
 * needs a rate. The cart's sums are this page's own arithmetic on those
 * charges; the orders' totals are the API's. Saved pieces and the cart are
 * each person's own, saved on the server (Update 5, Prompt 5); a line whose
 * piece has left the catalogue says that rather than keeping an old price.
 */
import Link from 'next/link';
import { useState } from 'react';

import { money } from '../lib/money';
import { EMPTY_SHOP, KIND_LABEL, SHOP_COLLECTION, todayIso, type ShopKept, type ShopPiece } from '../lib/shop';
import { useKeptCollection } from '../lib/use-kept-collection';
import { KeptImports } from './KeptImports';
import { RecordNote } from './RecordNote';
import { W, useWordOf } from './site/Words';
import { hrefFor } from '../lib/entities';

type Result = { vendorId: string; currency: string; ok: true; orderId: string; reference: string } | { vendorId: string; currency: string; ok: false; error: string };

/*
 * preview36's chips (`.sh-cats`) are kinds of goods, each with its icon in a circle. The shop's are the kinds of
 * vendor in your network; where one is the same as a preview36 chip it takes preview36's name ("Embroidery & zari",
 * "Costume rentals"), and the rest keep their own. Shown in this order, only the kinds that have pieces.
 */
const SHOP_KINDS: readonly { kind: string; label: string; icon: string }[] = [
  { kind: 'fabric', label: 'Fabrics', icon: '🧵' }, { kind: 'embroidery', label: 'Embroidery & zari', icon: '✨' },
  { kind: 'rental', label: 'Costume rentals', icon: '👗' }, { kind: 'tailor', label: 'Tailors', icon: '✂️' },
  { kind: 'dyer', label: 'Dyeing', icon: '🎨' }, { kind: 'print', label: 'Printing', icon: '🖨️' }, { kind: 'raw_material', label: 'Raw material', icon: '🧶' },
  { kind: 'factory', label: 'Factories', icon: '🏭' }, { kind: 'other', label: 'Other', icon: '📦' },
];
const kindOf = (k: string): { label: string; icon: string } => SHOP_KINDS.find((x) => x.kind === k) ?? { label: KIND_LABEL[k] ?? k, icon: '📦' };

/* preview36's sort. Its "Popular" and "Top rated" need figures nothing records, so the shop sorts by workshop or by price. */
const SORTS = [['vendor', 'By workshop'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low']] as const;
type Sort = (typeof SORTS)[number][0];

export function ShopBoard({ orgId, pieces, unreadVendors, productions, current, startKind }: {
  orgId: string;
  /** A kind of workshop to open on (the menu's Fabrics, Embroidery & zari); one with no pieces opens on All. */
  startKind?: string;
  pieces: ShopPiece[];
  /** Vendors whose catalogue could not be read: their pieces are missing, and the page says how many. */
  unreadVendors: number;
  productions: { id: string; title: string }[];
  current: string;
}): React.ReactElement {
  const { state, value: kept, save, error, reload } = useKeptCollection<ShopKept>(SHOP_COLLECTION, null, EMPTY_SHOP);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState(startKind !== undefined && pieces.some((p) => p.vendor.kind === startKind) ? startKind : 'All');
  const [sort, setSort] = useState<Sort>('vendor');
  const [onlySaved, setOnlySaved] = useState(false);
  const [projectId, setProjectId] = useState(productions.some((p) => p.id === current) ? current : productions[0]?.id ?? '');
  const [dueOn, setDueOn] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const word = useWordOf();
  const ready = state === 'ready';
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const present = new Set(pieces.map((p) => p.vendor.kind));
  const kinds = [...SHOP_KINDS.map((k) => k.kind).filter((k) => present.has(k)), ...[...present].filter((k) => !SHOP_KINDS.some((x) => x.kind === k))];
  const needle = q.trim().toLowerCase();
  const filtered = pieces
    .filter((p) => kind === 'All' || p.vendor.kind === kind)
    .filter((p) => !onlySaved || kept.saved.includes(p.id))
    .filter((p) => needle === '' || `${p.title} ${p.category ?? ''} ${p.vendor.name} ${p.vendor.city ?? ''}`.toLowerCase().includes(needle));
  /* A price sort compares stored charges; a piece with none ("Price on request") goes last either way. */
  const shown = sort === 'vendor' ? filtered : [...filtered].sort((x, y) => {
    if (x.priceMinor === null || y.priceMinor === null) return (x.priceMinor === null ? 1 : 0) - (y.priceMinor === null ? 1 : 0);
    return sort === 'price_asc' ? x.priceMinor - y.priceMinor : y.priceMinor - x.priceMinor;
  });
  const inCart = kept.cart.reduce((n, l) => n + l.quantity, 0);

  const qtyOf = (id: string): number => kept.cart.find((l) => l.pieceId === id)?.quantity ?? 0;
  const setQty = (id: string, n: number): void => {
    const rest = kept.cart.filter((l) => l.pieceId !== id);
    void save({ ...kept, cart: n <= 0 ? rest : [...rest, { pieceId: id, quantity: n }] });
  };
  const toggleSaved = (id: string): void => {
    void save({ ...kept, saved: kept.saved.includes(id) ? kept.saved.filter((x) => x !== id) : [...kept.saved, id] });
  };

  /* The cart, by vendor and currency: one purchase order each. */
  const groups = new Map<string, { vendor: ShopPiece['vendor']; currency: string; lines: { piece: ShopPiece; quantity: number }[] }>();
  const gone: { pieceId: string; quantity: number }[] = [];
  for (const line of kept.cart) {
    const piece = byId.get(line.pieceId);
    if (piece === undefined || piece.priceMinor === null || piece.currency === null) { gone.push(line); continue; }
    const k = `${piece.vendor.id}:${piece.currency}`;
    const g = groups.get(k) ?? { vendor: piece.vendor, currency: piece.currency, lines: [] };
    g.lines.push({ piece, quantity: line.quantity });
    groups.set(k, g);
  }

  /* The cart's total, per currency, from the groups above; and the currency an empty cart's zero is shown in. */
  const byCurrency = new Map<string, number>();
  for (const g of groups.values()) {
    byCurrency.set(g.currency, (byCurrency.get(g.currency) ?? 0) + g.lines.reduce((sum, l) => sum + l.quantity * (l.piece.priceMinor ?? 0), 0));
  }
  const totals = [...byCurrency.entries()];
  const shopCurrency = pieces.find((p) => p.currency !== null)?.currency ?? 'INR';

  const order = async (): Promise<void> => {
    if (projectId === '') { setProblem('Choose the production these orders are for.'); return; }
    setOrdering(true); setProblem(null); setResults(null);
    try {
      const r = await fetch('/api/shop-orders', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          projectId, orderedOn: todayIso(), dueOn,
          orders: [...groups.values()].map((g) => ({
            vendorId: g.vendor.id, currency: g.currency,
            lines: g.lines.map((l) => ({ title: l.piece.title, quantity: l.quantity, rateMinor: l.piece.priceMinor ?? 0 })),
          })),
        }),
      });
      const body = (await r.json().catch(() => null)) as { results?: Result[]; error?: string } | null;
      if (!r.ok || body?.results === undefined) { setProblem(`The orders were not raised: ${body?.error ?? `the server answered ${r.status}`}.`); return; }
      setResults(body.results);
      /* What became an order leaves the cart; what failed stays, to try again. */
      const placed = new Set(body.results.filter((x) => x.ok).map((x) => `${x.vendorId}:${x.currency}`));
      void save({ ...kept, cart: kept.cart.filter((l) => {
        const p = byId.get(l.pieceId);
        return p === undefined || p.currency === null || !placed.has(`${p.vendor.id}:${p.currency}`);
      }) });
    } finally {
      setOrdering(false);
    }
  };

  return (
    <div className="shop" data-testid="shop">
      <RecordNote state={state} what="Your saved pieces and your cart" />
      {error === null ? null : <p className="prj__note" role="alert" data-testid="shop-save-error">Not saved: {error}</p>}
      <KeptImports orgId={orgId} collection="shop" onMoved={reload} />
      {unreadVendors === 0 ? null : (
        <p className="prj__note" role="alert" data-testid="shop-unread">
          {unreadVendors} vendor{unreadVendors === 1 ? '’s' : 's’'} catalogue could not be read, so {unreadVendors === 1 ? 'its' : 'their'} pieces are missing here.
        </p>
      )}
      {/* preview36's head panel (`.sh-hero`): what the shop holds, and the search and sort on the right. Its "from
          verified vendors" is not said: nothing verifies a workshop; the pieces are your network's. */}
      <div className="mpg-shop__hero">
        <div className="mpg-shop__hero-text">
          <h3 className="mpg-shop__title"><W s="shop.workshops">Shop</W></h3>
          <p className="mpg-shop__line">
            <W s="shop.workshops">Fabrics, trims, embroidery, accessories and costume rentals — from the workshops in your</W> <Link href="/vendors"><W s="shop.workshops">Tailor Network</W></Link>
            <W s="shop.workshops">, at the charge each one recorded, straight to a purchase order.</W>
          </p>
        </div>
        <div className="mpg-shop__hs">
          <input className="mpg-shop__input" aria-label="Search the shop" placeholder="Search products, vendors, cities…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="shop-search" />
          <select className="mpg-shop__input mpg-shop__sort" aria-label="Sort" value={sort} onChange={(e) => { const picked = SORTS.find(([value]) => value === e.target.value); if (picked !== undefined) setSort(picked[0]); }} data-testid="shop-sort">
            {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </div>
      {/* preview36's chips, each with its icon in a circle and the real count; the app's "Saved" filter last. */}
      <div className="mpg-shop__cats" role="group" aria-label="Kinds of vendor">
        {['All', ...kinds].map((k) => {
          const look = k === 'All' ? { label: 'All', icon: '🛍️' } : kindOf(k);
          return (
            <button key={k} type="button" className={`mpg-shop__cat${kind === k ? ' is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} data-testid="shop-kind" data-kind={k}>
              <i aria-hidden="true">{look.icon}</i>{look.label} <span className="mpg-shop__n">{k === 'All' ? pieces.length : pieces.filter((p) => p.vendor.kind === k).length}</span>
            </button>
          );
        })}
        <button type="button" className={`mpg-shop__cat${onlySaved ? ' is-on' : ''}`} aria-pressed={onlySaved} onClick={() => setOnlySaved(!onlySaved)} data-testid="shop-saved-only">
          <i aria-hidden="true">♡</i><W s="shop.workshops">Saved</W> <span className="mpg-shop__n">{kept.saved.filter((id) => byId.has(id)).length}</span>
        </button>
      </div>
      <div className="mpg-shop__wrap">
        <div className="shop__main">
          {pieces.length === 0 ? (
            <p className="prj__empty" data-testid="shop-empty">
              No catalogue pieces yet. A workshop&rsquo;s pieces appear here once they are added to its catalogue in the <Link href="/vendors">Tailor Network</Link>.
            </p>
          ) : shown.length === 0 ? <p className="know__hint">No piece matches.</p> : (
            <ul className="mpg-shop__grid">
              {shown.map((p) => {
                const n = qtyOf(p.id);
                const saved = kept.saved.includes(p.id);
                const look = kindOf(p.vendor.kind);
                /* preview36's piece (`.shc`). Its stock badge and star ratings are figures nothing records, so neither is drawn. */
                return (
                  <li key={p.id} className="mpg-shop__card" data-testid="shop-piece" data-piece={p.id}>
                    <div className="mpg-shop__img">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a presigned catalogue picture, not a page asset */}
                      {p.imageUrl === null ? <span className="mpg-shop__img-none" aria-hidden="true">{look.icon}</span> : <img src={p.imageUrl} alt={p.title} />}
                      <button type="button" className="mpg-shop__wish" aria-pressed={saved} aria-label={saved ? `Saved — unsave ${p.title}` : `Save ${p.title}`}
                        disabled={!ready} onClick={() => toggleSaved(p.id)} data-testid="shop-save">
                        {saved ? '♥' : '♡'}
                      </button>
                    </div>
                    <div className="mpg-shop__body">
                      <small className="mpg-shop__kind">{p.category ?? look.label}</small>
                      <h5 className="mpg-shop__name">{p.title}</h5>
                      <div className="mpg-shop__vendor"><Link href={hrefFor('vendor', p.vendor.id)}>{p.vendor.name}</Link>{p.vendor.city === null ? '' : ` · ${p.vendor.city}`}</div>
                      <div className="mpg-shop__foot">
                        <span className="mpg-shop__price" data-testid="shop-price">{p.priceMinor === null || p.currency === null ? 'Price on request' : money(p.priceMinor, p.currency)}</span>
                        {p.priceMinor === null || p.currency === null ? (
                          <Link className="button button--secondary button--sm" href={hrefFor('vendor', p.vendor.id)}><W s="shop.workshops">Ask the workshop</W></Link>
                        ) : n === 0 ? (
                          <button type="button" className="button button--sm" aria-label={`＋ Add ${p.title}`} disabled={!ready} onClick={() => setQty(p.id, 1)} data-testid="shop-add">＋ Add</button>
                        ) : (
                          <span className="mpg-shop__qty" data-testid="shop-qty">
                            <button type="button" className="button button--secondary button--sm" aria-label={`One fewer ${p.title}`} onClick={() => setQty(p.id, n - 1)}>−</button>
                            <span aria-live="polite">{n} in cart</span>
                            <button type="button" className="button button--secondary button--sm" aria-label={`One more ${p.title}`} onClick={() => setQty(p.id, n + 1)} data-testid="shop-more">+</button>
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* preview36's cart panel (`.sh-cart`): the count, the lines by vendor, the total, the production and the order. */}
        <aside className="mpg-shop__cart" aria-label={word('shop.cart', 'Cart')} data-testid="shop-cart">
          <h4 className="mpg-shop__cart-title"><W s="shop.cart">Cart</W> <span className="mpg-shop__badge" data-testid="shop-cart-count">{inCart}</span></h4>
          {kept.cart.length === 0 ? <p className="mpg-shop__empty" data-testid="shop-cart-empty">Your cart is empty.</p> : (
            <>
              {[...groups.entries()].map(([k, g]) => {
                const total = g.lines.reduce((sum, l) => sum + l.quantity * (l.piece.priceMinor ?? 0), 0);
                return (
                  <section key={k} className="shop__group" data-testid="shop-cart-group" data-vendor={g.vendor.id}>
                    <b>{g.vendor.name}</b>
                    <ul className="shop__lines">
                      {g.lines.map((l) => (
                        <li key={l.piece.id} data-testid="shop-cart-line" data-piece={l.piece.id}>
                          <span>{l.piece.title} × {l.quantity}</span>
                          <span>{money(l.quantity * (l.piece.priceMinor ?? 0), g.currency)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="shop__subtotal" data-testid="shop-cart-subtotal">{money(total, g.currency)}</p>
                  </section>
                );
              })}
              {gone.length === 0 ? null : (
                <p className="prj__note" data-testid="shop-cart-gone">
                  {gone.length} line{gone.length === 1 ? ' is' : 's are'} for a piece no longer in a catalogue, or no longer priced.{' '}
                  <button type="button" className="room__link" onClick={() => {
                    const goneIds = new Set(gone.map((l) => l.pieceId));
                    void save({ ...kept, cart: kept.cart.filter((l) => !goneIds.has(l.pieceId)) });
                  }}>Remove {gone.length === 1 ? 'it' : 'them'}</button>
                </p>
              )}
            </>
          )}
          {/* The total: this page's own sum of the lines' charges, one figure per currency; an empty cart totals zero. */}
          <p className="mpg-shop__total"><span><W s="shop.cart">Total</W></span><b data-testid="shop-cart-total">{totals.length === 0 ? money(0, shopCurrency) : totals.map(([c, v]) => money(v, c)).join(' · ')}</b></p>
          <div className="mpg-shop__order">
            <label className="mpg-shop__field"><span>For project</span>
              <select className="mpg-shop__select" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="shop-order-project">
                {productions.length === 0 ? <option value="">No productions could be read</option> : null}
                {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select></label>
            <label className="mpg-shop__field"><span>Needed by (optional)</span>
              <input className="mpg-shop__select" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} data-testid="shop-order-due" /></label>
            <button type="button" className="button mpg-shop__go" disabled={ordering || !ready || groups.size === 0} onClick={() => { void order(); }} data-testid="shop-order">
              <span aria-hidden="true">📤</span>
              {ordering ? 'Raising the orders…' : groups.size === 0 ? 'Raise as purchase order' : `Raise ${groups.size} purchase order${groups.size === 1 ? '' : 's'}`}
              <span className="mpg__go" aria-hidden="true">→</span>
            </button>
            <small className="mpg-shop__note"><W s="shop.cart">One draft purchase order per vendor, in Billing.</W></small>
          </div>
          {problem === null ? null : <p className="prj__note" role="alert" data-testid="shop-order-problem">{problem}</p>}
          {results === null ? null : (
            <ul className="shop__results" data-testid="shop-results">
              {results.map((r) => (
                <li key={`${r.vendorId}:${r.currency}`} data-testid="shop-result" data-ok={r.ok ? 'true' : 'false'} data-vendor={r.vendorId}>
                  {r.ok
                    ? <>Purchase order <b>{r.reference}</b> raised as a draft. <Link href={hrefFor('purchase-order', r.orderId)}>Open it</Link></>
                    : <>Not raised for {pieces.find((p) => p.vendor.id === r.vendorId)?.vendor.name ?? 'a vendor'}: {r.error}</>}
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
