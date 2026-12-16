'use client';

/**
 * THE COSTUMEAI SHOP (sir's CMS Shop, 0168): what the platform's admins put
 * live, from brands and budding designers they verified, and an order for
 * one. Read from GET /api/shop/catalogue; an order is POST
 * /api/shop/catalogue/:id/order.
 *
 * Cash on delivery is always open. UPI, card and net banking open when the
 * server can take payments (0192): the order is placed Pending, Razorpay's
 * checkout takes the money to CostumeAI, and the order is marked Paid only
 * when the server has checked Razorpay's signature. A payment closed before
 * it finished waits under Your orders, with Pay to finish it. Until payments
 * are on, the online modes say so and cannot be chosen.
 */
import { useCallback, useEffect, useState } from 'react';

import { payOrder, payWaiting, type OrderCheckout, type PayOutcome } from '../lib/razorpay-checkout';
import { W, useWordOf } from './site/Words';

interface Product {
  id: string; ref: string; name: string; brand: string; brandType: string; city: string | null; cat: string; made: string;
  priceMinor: number; stock: number; description: string | null;
}
interface Mode { key: string; label: string; open: boolean }
interface Payments { offered: boolean; why: string | null }
interface Catalogue { products: Product[]; modes: Mode[]; payments?: Payments }
interface MyOrder { id: string; ref: string; items: { name: string; qty: number }[]; amountMinor: number; mode: string; status: string; at: string; paymentId?: string | null }

/** A payment's outcome as a sentence for the order it was for. */
function paidWords(outcome: PayOutcome, ref: string): { ok: boolean; text: string } {
  if (outcome.kind === 'paid') return { ok: true, text: `Order ${ref} is paid. You can follow it under Your orders.` };
  if (outcome.kind === 'closed') return { ok: true, text: `Order ${ref} waits for its payment: use Pay under Your orders to finish it.` };
  return { ok: false, text: outcome.text };
}

const money = (minor: number): string => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100);

async function read<T>(path: string): Promise<T | null> {
  const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
  return r !== null && r.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}

export function ShopCatalogue(): React.ReactElement {
  const [cat, setCat] = useState<Catalogue | null | 'unread'>(null);
  const [mine, setMine] = useState<MyOrder[] | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [paidSaid, setPaidSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const word = useWordOf();
  const load = useCallback(async () => {
    const [c, m] = await Promise.all([read<Catalogue>('/api/shop/catalogue'), read<{ orders: MyOrder[] }>('/api/shop/orders/mine')]);
    setCat(c ?? 'unread');
    setMine(m?.orders ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (cat === null) return <p className="know__hint" aria-busy="true">Reading the shop…</p>;
  if (cat === 'unread') return <p className="prj__note" role="alert" data-testid="shop-catalogue-unread">The CostumeAI shop could not be read just now.</p>;
  return (
    <div className="pub" data-testid="shop-catalogue">
      <section className="know__panel" aria-label={word('shop.catalogue', 'From the CostumeAI shop')}>
        <h3 className="know__h"><W s="shop.catalogue">From the CostumeAI shop</W> <span>{cat.products.length}</span></h3>
        <p className="know__hint"><W s="shop.catalogue">Pieces from brands and budding designers the CostumeAI team has verified.</W> {cat.payments?.offered === true
          ? 'Pay cash on delivery, or online by UPI, card or net banking through Razorpay.' : 'Pay cash on delivery; online payment is not open yet.'}</p>
        {cat.products.length === 0 ? <p className="know__hint" data-testid="shop-catalogue-none">Nothing is on sale yet.</p> : (
          <ul className="gig__grid">{cat.products.map((p) => <ProductCard key={p.id} p={p} modes={cat.modes} why={cat.payments?.why ?? null} onOrdered={load} />)}</ul>
        )}
      </section>
      <section className="know__panel" aria-label={word('shop.orders', 'Your orders')} data-testid="shop-my-orders">
        <h3 className="know__h"><W s="shop.orders">Your orders</W> <span>{mine?.length ?? 0}</span></h3>
        {mine === null ? <p className="tlib__error" role="alert">Your orders could not be read just now.</p>
          : mine.length === 0 ? <p className="know__hint">None yet.</p> : (
            <ul className="gig__list">
              {mine.map((o) => (
                <li key={o.id} data-testid="shop-my-order" data-order={o.id} data-status={o.status}>
                  <b>{o.ref}</b> · {o.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ')} · {money(o.amountMinor)} · {o.mode === 'COD' ? 'cash on delivery' : o.mode}{' '}
                  <small data-testid="shop-my-order-status">{o.status}</small>
                  {o.paymentId != null && o.status === 'Pending' ? (
                    <>
                      {' '}<button type="button" className="button button--ghost button--sm" disabled={paying !== null} data-testid="shop-my-order-pay" onClick={() => {
                        const id = o.paymentId;
                        if (id == null) return;
                        setPaying(o.id); setPaidSaid(null);
                        void payWaiting(id).then(async (outcome) => { setPaidSaid(paidWords(outcome, o.ref)); setPaying(null); await load(); });
                      }}>{paying === o.id ? 'Working…' : <W s="shop.orders">Pay</W>}</button>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        {paidSaid === null ? null : <p className={paidSaid.ok ? 'know__hint' : 'tlib__error'} role={paidSaid.ok ? 'status' : 'alert'} data-testid="shop-my-order-said">{paidSaid.text}</p>}
      </section>
    </div>
  );
}

function ProductCard({ p, modes, why, onOrdered }: { p: Product; modes: Mode[]; why: string | null; onOrdered: () => Promise<void> }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('1');
  const [mode, setMode] = useState('cod');
  const [deliverTo, setDeliverTo] = useState('');
  const [phone, setPhone] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = modes.find((m) => m.key === mode);
  const order = async (): Promise<void> => {
    setBusy(true);
    const r = await fetch(`/api/shop/catalogue/${encodeURIComponent(p.id)}/order`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ qty: Number(qty), mode, deliverTo, phone: phone.trim() === '' ? null : phone }),
    }).catch(() => null);
    const body = r === null ? null : ((await r.json().catch(() => null)) as { ref?: string; error?: string; checkout?: OrderCheckout } | null);
    if (r === null || !r.ok) { setBusy(false); setSaid({ ok: false, text: body?.error ?? 'The order did not go through.' }); return; }
    const ref = body?.ref ?? '';
    setOpen(false);
    if (body?.checkout === undefined) {
      setSaid({ ok: true, text: `Order ${ref} placed. Pay cash on delivery; you can follow it under Your orders.` });
    } else {
      // Placed Pending; paid only when the server has checked Razorpay's signature.
      setSaid(paidWords(await payOrder(body.checkout), ref));
    }
    setBusy(false);
    await onOrdered();
  };
  return (
    <li className="gig__card" data-testid="shop-product" data-product={p.id}>
      <div className="gig__top"><span className="know__badge">{p.cat}</span><small>{p.brand} · {p.brandType}</small></div>
      <h3 className="gig__title">{p.name}</h3>
      <p className="gig__meta">
        <span data-testid="shop-product-price">{money(p.priceMinor)}</span><span>{p.made}</span>
        <span>{p.stock === 0 ? 'Out of stock' : p.stock < 10 ? `Only ${p.stock} left` : 'In stock'}</span>
      </p>
      {p.description === null ? null : <p className="gig__brief">{p.description}</p>}
      {open ? (
        <div data-testid="shop-order-form">
          <label className="dcreate__field"><span>Quantity</span>
            <input className="phx__input" type="number" min={1} max={Math.max(1, p.stock)} value={qty} onChange={(e) => setQty(e.target.value)} data-testid="shop-order-qty" />
          </label>
          <label className="dcreate__field"><span>Pay by</span>
            <select className="phx__input" value={mode} onChange={(e) => setMode(e.target.value)} data-testid="shop-order-mode">
              {modes.map((m) => <option key={m.key} value={m.key}>{m.open ? m.label : `${m.label} (not open yet)`}</option>)}
            </select>
          </label>
          {chosen !== undefined && !chosen.open ? (
            <p className="know__hint" role="status"><span data-testid="shop-order-closed">Online payment is not open yet. Choose Cash on delivery.</span>{why === null ? null : <> <span data-testid="shop-order-why">{why}</span></>}</p>
          ) : chosen !== undefined && chosen.key !== 'cod' ? <p className="know__hint" data-testid="shop-order-online">Razorpay’s checkout opens next. The order is paid when Razorpay confirms it.</p> : null}
          <label className="dcreate__field"><span>Deliver to</span>
            <textarea className="phx__input" rows={2} maxLength={500} value={deliverTo} onChange={(e) => setDeliverTo(e.target.value)} data-testid="shop-order-address" />
          </label>
          <label className="dcreate__field"><span>Phone (for the delivery)</span>
            <input className="phx__input" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} data-testid="shop-order-phone" />
          </label>
          <div className="know__acts">
            <button type="button" className="button button--primary button--sm" disabled={chosen?.open !== true || busy} onClick={() => { void order(); }} data-testid="shop-order-place">{busy ? 'Working…' : chosen !== undefined && chosen.key !== 'cod' ? <W s="shop.catalogue">Place order and pay</W> : <W s="shop.catalogue">Place order</W>}</button>
            <button type="button" className="button button--ghost button--sm" onClick={() => setOpen(false)}><W s="shop.catalogue">Cancel</W></button>
          </div>
        </div>
      ) : (
        <div className="know__acts">
          <button type="button" className="button button--primary button--sm" disabled={p.stock === 0} onClick={() => { setOpen(true); setSaid(null); }} data-testid="shop-order-open"><W s="shop.catalogue">Order</W></button>
        </div>
      )}
      {said === null ? null : <p className={said.ok ? 'know__hint' : 'tlib__error'} role={said.ok ? 'status' : 'alert'} data-testid="shop-order-said">{said.text}</p>}
    </li>
  );
}
