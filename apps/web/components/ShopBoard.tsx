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
import { hrefFor } from '../lib/entities';

type Result = { vendorId: string; currency: string; ok: true; orderId: string; reference: string } | { vendorId: string; currency: string; ok: false; error: string };

export function ShopBoard({ orgId, pieces, unreadVendors, productions, current }: {
  orgId: string;
  pieces: ShopPiece[];
  /** Vendors whose catalogue could not be read: their pieces are missing, and the page says how many. */
  unreadVendors: number;
  productions: { id: string; title: string }[];
  current: string;
}): React.ReactElement {
  const { state, value: kept, save, error, reload } = useKeptCollection<ShopKept>(SHOP_COLLECTION, null, EMPTY_SHOP);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('All');
  const [onlySaved, setOnlySaved] = useState(false);
  const [projectId, setProjectId] = useState(productions.some((p) => p.id === current) ? current : productions[0]?.id ?? '');
  const [dueOn, setDueOn] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = state === 'ready';
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const kinds = [...new Set(pieces.map((p) => p.vendor.kind))];
  const needle = q.trim().toLowerCase();
  const shown = pieces
    .filter((p) => kind === 'All' || p.vendor.kind === kind)
    .filter((p) => !onlySaved || kept.saved.includes(p.id))
    .filter((p) => needle === '' || `${p.title} ${p.category ?? ''} ${p.vendor.name} ${p.vendor.city ?? ''}`.toLowerCase().includes(needle));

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
      <p className="know__hint">
        Pieces from the catalogues of the workshops and suppliers in your <Link href="/vendors">Tailor Network</Link>, at
        the charge each one recorded. A cart goes out as draft purchase orders, one per vendor.
      </p>
      {unreadVendors === 0 ? null : (
        <p className="prj__note" role="alert" data-testid="shop-unread">
          {unreadVendors} vendor{unreadVendors === 1 ? '’s' : 's’'} catalogue could not be read, so {unreadVendors === 1 ? 'its' : 'their'} pieces are missing here.
        </p>
      )}
      <div className="shop__layout">
        <div className="shop__main">
          <div className="know__bar">
            <input className="phx__input know__search" aria-label="Search the shop" placeholder="Search a piece, a vendor or a city" value={q} onChange={(e) => setQ(e.target.value)} data-testid="shop-search" />
            <button type="button" className={`know__chip${onlySaved ? ' is-on' : ''}`} aria-pressed={onlySaved} onClick={() => setOnlySaved(!onlySaved)} data-testid="shop-saved-only">
              Saved <span className="know__chip-n">{kept.saved.filter((id) => byId.has(id)).length}</span>
            </button>
          </div>
          <div className="know__chips" role="group" aria-label="Kinds of vendor">
            {['All', ...kinds].map((k) => (
              <button key={k} type="button" className={`know__chip${kind === k ? ' is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} data-testid="shop-kind" data-kind={k}>
                {k === 'All' ? 'All' : KIND_LABEL[k] ?? k} <span className="know__chip-n">{k === 'All' ? pieces.length : pieces.filter((p) => p.vendor.kind === k).length}</span>
              </button>
            ))}
          </div>
          {pieces.length === 0 ? (
            <p className="prj__empty" data-testid="shop-empty">
              No catalogue pieces yet. A workshop&rsquo;s pieces appear here once they are added to its catalogue in the <Link href="/vendors">Tailor Network</Link>.
            </p>
          ) : shown.length === 0 ? <p className="know__hint">No piece matches.</p> : (
            <ul className="shop__grid">
              {shown.map((p) => {
                const n = qtyOf(p.id);
                const saved = kept.saved.includes(p.id);
                return (
                  <li key={p.id} className="shop__card" data-testid="shop-piece" data-piece={p.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a presigned catalogue picture, not a page asset */}
                    {p.imageUrl === null ? <span className="shop__img shop__img--none" aria-hidden="true">{KIND_LABEL[p.vendor.kind] ?? p.vendor.kind}</span> : <img className="shop__img" src={p.imageUrl} alt={p.title} />}
                    <b className="shop__title">{p.title}</b>
                    {p.category === null ? null : <small>{p.category}</small>}
                    <small><Link href={hrefFor('vendor', p.vendor.id)}>{p.vendor.name}</Link>{p.vendor.city === null ? '' : ` · ${p.vendor.city}`}</small>
                    <span className="shop__price" data-testid="shop-price">{p.priceMinor === null || p.currency === null ? 'Price on request' : money(p.priceMinor, p.currency)}</span>
                    <div className="know__acts">
                      <button type="button" className={`know__chip${saved ? ' is-on' : ''}`} aria-pressed={saved} disabled={!ready} onClick={() => toggleSaved(p.id)} data-testid="shop-save">
                        {saved ? 'Saved' : 'Save'}
                      </button>
                      {p.priceMinor === null || p.currency === null ? (
                        <Link className="button button--ghost button--sm" href={hrefFor('vendor', p.vendor.id)}>Ask the workshop</Link>
                      ) : n === 0 ? (
                        <button type="button" className="button button--primary button--sm" disabled={!ready} onClick={() => setQty(p.id, 1)} data-testid="shop-add">Add to cart</button>
                      ) : (
                        <span className="shop__qty" data-testid="shop-qty">
                          <button type="button" className="button button--ghost button--sm" aria-label={`One fewer ${p.title}`} onClick={() => setQty(p.id, n - 1)}>−</button>
                          <span aria-live="polite">{n} in cart</span>
                          <button type="button" className="button button--ghost button--sm" aria-label={`One more ${p.title}`} onClick={() => setQty(p.id, n + 1)} data-testid="shop-more">+</button>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="shop__cart" aria-label="Cart" data-testid="shop-cart">
          <h3 className="know__h">Cart</h3>
          {kept.cart.length === 0 ? <p className="know__hint" data-testid="shop-cart-empty">Nothing in the cart.</p> : (
            <>
              {[...groups.entries()].map(([k, g]) => {
                const total = g.lines.reduce((s, l) => s + l.quantity * (l.piece.priceMinor ?? 0), 0);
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
              {groups.size === 0 ? null : (
                <div className="shop__order">
                  <label className="gig__field"><span>For the production</span>
                    <select className="phx__input" value={projectId} onChange={(e) => setProjectId(e.target.value)} data-testid="shop-order-project">
                      {productions.length === 0 ? <option value="">No productions could be read</option> : null}
                      {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                    </select></label>
                  <label className="gig__field"><span>Needed by (optional)</span>
                    <input className="phx__input" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} data-testid="shop-order-due" /></label>
                  <button type="button" className="button button--primary button--sm" disabled={ordering || !ready} onClick={() => { void order(); }} data-testid="shop-order">
                    {ordering ? 'Raising the orders…' : `Raise ${groups.size} purchase order${groups.size === 1 ? '' : 's'}`}
                  </button>
                </div>
              )}
            </>
          )}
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
