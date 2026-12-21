'use client';

/**
 * COSTUMEAI SHOP — sir's 7 December Shop: his landing page (`html()` of the shop: hero, collections, two ways to
 * shop, who sells, customisation, why, how, questions) and his store (`shopStore`: Instagram sellers, Brands, a
 * product), in his markup, on the platform's real shop (0168's live products of verified brands; 0178 says how each
 * brand sells, on its own storefront or on Instagram).
 *
 * Where it differs from his file, and why:
 *   - Every figure is counted from the products and brands that are live: his 12,400 products, 340 sellers, "New
 *     this week 23", 48 options and "96% on-time" are not drawn; a figure the shop has no data for is left out.
 *   - No ratings, reviews, MRP or "% off": the shop's products have none.
 *   - His fabric, colour, embroidery and size options with prices are not drawn: no product carries options yet.
 *   - His Cart is the person's own orders: an order is one product, paid cash on delivery or, when payments are
 *     on (0192), online through Razorpay to CostumeAI; an online order is Paid only when the server has checked
 *     Razorpay's signature, and one left unpaid waits in Your orders with Pay.
 *   - "Message seller" is the seller's Instagram, where they have one: brands are not accounts on the platform.
 *   - Words that promised what the product does not do (milestone payments, a commission, paying "from here") are
 *     replaced with what it does.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { inr, instagramUrl, mapsUrl } from '../../lib/commerce';
import { payOrder, payWaiting, type OrderCheckout, type PayOutcome } from '../../lib/razorpay-checkout';
import type { StudioIconName } from '../../lib/studio-icons';
import { StudioIcon } from '../studio/StudioIcon';
import { CardBands } from '../site/CardSections';
import { useCardParts, type CardPartTools } from '../site/CardParts';
import { W, useWordOf } from '../site/Words';
import { SaveDialog, ShareDialog, ShareGlyph, say, type SaveTarget, type ShareTarget } from './Dialogs';
import { InstagramMark, PicturePlace, PinMark } from './glyphs';

export interface ShopProduct {
  id: string; ref: string; name: string; brandId: string; brand: string; brandType: string; channel: 'brand' | 'instagram'; instagram: string | null;
  city: string | null; cat: string; madeToMeasure: boolean; made: string; priceMinor: number; stock: number; description: string | null; createdAt: string; saved: boolean;
  /** The product's pictures (0202), in order: the first is the cover. Each is named by its stored picture's sha. */
  pictures: { sha: string; url: string }[];
}
export interface ShopBrand { id: string; name: string; type: string; channel: 'brand' | 'instagram'; instagram: string | null; city: string | null; products: number }
interface MyOrder { id: string; ref: string; items: { name: string; qty: number }[]; amountMinor: number; mode: string; status: string; at: string; paymentId?: string | null }
interface Payments { offered: boolean; why: string | null }
type Storefront = { products: ShopProduct[]; brands: ShopBrand[]; payments?: Payments };

/** A payment's outcome as a sentence for the order it was for. */
function paidWords(outcome: PayOutcome, ref: string): { ok: boolean; text: string } {
  if (outcome.kind === 'paid') return { ok: true, text: `Order ${ref} is paid. Follow it under Your orders.` };
  if (outcome.kind === 'closed') return { ok: true, text: `Order ${ref} waits for its payment: open Your orders and choose Pay to finish it.` };
  return { ok: false, text: outcome.text };
}
type Src = 'all' | 'ig' | 'brand';
export type ShopStart = { view: 'home' } | { view: 'store'; src: Src } | { view: 'product'; id: string };

const WEEK = 7 * 86_400_000;
const CAT_ICON: Record<string, StudioIconName> = { Accessories: 'bag', Footwear: 'foot', Ethnic: 'gem' };
const iconFor = (cat: string): StudioIconName => CAT_ICON[cat] ?? 'shirt';

async function readJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url, { cache: 'no-store' }).catch(() => null);
  return r !== null && r.ok ? ((await r.json().catch(() => null)) as T | null) : null;
}

/** His star tag mark: mint, or his peach for Made to measure (app/studio-commerce.css). */
const Star = ({ s = 12, peach = false }: { s?: number; peach?: boolean }): React.ReactElement => (
  <svg className={`sv-sh-st ${peach ? 'sv-star-peach' : 'sv-star-mint'}`} viewBox="0 0 24 24" width={s} height={s} aria-hidden="true">
    <path d="M12 2l1.8 6.2L20 6l-3.2 5.4L22 12l-5.2.6L20 18l-6.2-2.2L12 22l-1.8-6.2L4 18l3.2-5.4L2 12l5.2-.6L4 6l6.2 2.2z" />
  </svg>
);

export function ShopStudio({ start }: { start: ShopStart }): React.ReactElement {
  const [data, setData] = useState<Storefront | null | 'unread'>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [paidSaid, setPaidSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [orders, setOrders] = useState<MyOrder[] | null>(null);
  const [view, setView] = useState<ShopStart>(start);
  const [share, setShare] = useState<ShareTarget | null>(null);
  const [save, setSave] = useState<SaveTarget | null>(null);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const word = useWordOf();
  const load = useCallback(async () => {
    const [s, o] = await Promise.all([readJson<Storefront>('/api/shop/storefront'), readJson<{ orders: MyOrder[] }>('/api/shop/orders/mine')]);
    setData(s ?? 'unread');
    setOrders(o?.orders ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const go = useCallback((next: ShopStart) => {
    setView(next);
    const u = new URL(window.location.href);
    u.searchParams.delete('tab'); u.searchParams.delete('product');
    if (next.view === 'store') u.searchParams.set('tab', next.src === 'ig' ? 'instagram' : next.src === 'brand' ? 'brands' : 'all');
    if (next.view === 'product') u.searchParams.set('product', next.id);
    window.history.replaceState(null, '', u.toString());
    document.querySelector('.sv-shp')?.scrollIntoView({ block: 'start' });
  }, []);
  const products = data === null || data === 'unread' ? [] : data.products;
  const brands = data === null || data === 'unread' ? [] : data.brands;
  const openSave = (p: ShopProduct): void => setSave({ kind: 'shop_product', refId: p.id, area: 'products', name: p.name, what: `Shop · ${p.brand}` });
  const openShare = (p: ShopProduct): void => setShare({ title: p.name, subtitle: `${p.brand} · ${inr(p.priceMinor)}`, kind: 'Shop', link: `/shop?product=${p.id}` });
  const markSaved = (id: string, saved: boolean): void => setData((d) => (d === null || d === 'unread' ? d : { ...d, products: d.products.map((p) => (p.id === id ? { ...p, saved } : p)) }));

  const storeNav = (
    <header className="sv-sh-nav">
      <a data-w-view className="sv-sh-brand" onClick={() => go({ view: 'home' })} role="link" tabIndex={0}><span><StudioIcon n="cart" s={20} sw={1.8} /></span><b>Costume<em>AI</em> Shop</b><small><W s="shop.nav">brands &amp; designers</W></small></a>
      <nav>
        <a data-w-view onClick={() => go({ view: 'store', src: 'ig' })} role="link" tabIndex={0} data-testid="shop-nav-instagram"><W s="shop.nav">Instagram sellers</W></a>
        <a data-w-view onClick={() => go({ view: 'store', src: 'brand' })} role="link" tabIndex={0} data-testid="shop-nav-brands"><W s="shop.nav">Brands</W></a>
        <Link className="sv-ul" href="/marketplace"><W s="shop.nav">Marketplace</W> ↗</Link>
      </nav>
      <button data-w-view type="button" className="sv-sh-cartb" onClick={() => setOrdersOpen(true)} data-testid="shop-orders"><StudioIcon n="bag" s={17} sw={1.8} /> <W s="shop.orders">Your orders</W> <i>{orders?.length ?? 0}</i></button>
      <Link className="sv-x sv-sh-x" href="/studio/my-space">✕ <W s="shop.nav">Close</W></Link>
    </header>
  );

  return (
    <div className={`sv-abp sv-sup sv-shp${view.view === 'home' ? '' : ' sv-shs'} sv-own`} data-testid="shop-page" data-view={view.view}>
      {view.view === 'home' ? (
        <Home products={products} brands={brands} unread={data === 'unread'} loading={data === null} go={go} />
      ) : (
        <>
          {storeNav}
          <div className="sv-shs-body" data-body>
            {data === null ? <p className="sv-mk-empty" aria-busy="true">Reading the shop…</p>
              : data === 'unread' ? <p className="sv-mk-empty" role="alert" data-testid="shop-unread">The shop could not be read just now.</p>
              : view.view === 'store' ? <Store key={view.src} src={view.src} products={products} go={go} onSave={openSave} onShare={openShare} />
              : <Product key={view.id} id={view.id} products={products} payments={data.payments ?? null} go={go} onSave={openSave} onShare={openShare} onOrdered={load} />}
          </div>
        </>
      )}
      {ordersOpen ? (
        <div className="sv-mk-ov" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) setOrdersOpen(false); }}>
          <div className="sv-mk-md" role="dialog" aria-label={word('shop.orders', 'Your orders')} data-testid="shop-orders-list">
            <button data-w-view type="button" className="sv-mk-mx" onClick={() => setOrdersOpen(false)} aria-label="Close">✕</button>
            <h4><W s="shop.orders">Your orders</W></h4>
            <div className="sv-mk-mb">
              {orders === null ? <p role="alert">Your orders could not be read just now.</p> : orders.length === 0 ? <p>No orders yet.</p> : orders.map((o) => (
                <div className="sv-ct-r" key={o.id} data-order={o.id}>
                  <b>{o.ref} · {o.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ')}</b>
                  <small>{o.mode === 'COD' ? 'Cash on delivery' : o.mode} · {o.status}</small><span>{inr(o.amountMinor)}</span>
                  {o.paymentId != null && o.status === 'Pending' ? (
                    <button type="button" className="sv-g" disabled={paying !== null} data-testid="shop-orders-pay" onClick={() => {
                      const id = o.paymentId;
                      if (id == null) return;
                      setPaying(o.id); setPaidSaid(null);
                      void payWaiting(id).then(async (outcome) => { setPaidSaid(paidWords(outcome, o.ref)); setPaying(null); await load(); });
                    }}>{paying === o.id ? 'Working…' : <W s="shop.orders">Pay</W>}</button>
                  ) : null}
                </div>
              ))}
              {paidSaid === null ? null : <p className={paidSaid.ok ? 'sv-mk-ok' : 'sv-mk-err'} role={paidSaid.ok ? 'status' : 'alert'} data-testid="shop-orders-said">{paidSaid.text}</p>}
            </div>
            <div className="sv-mk-mf"><button data-w-view type="button" className="sv-g" onClick={() => setOrdersOpen(false)}><W s="shop.orders">Keep shopping</W></button></div>
          </div>
        </div>
      ) : null}
      {share === null ? null : <ShareDialog target={share} onClose={() => setShare(null)} />}
      {save === null ? null : <SaveDialog target={save} onClose={() => setSave(null)} onSaved={(s) => markSaved(save.refId, s)} />}
    </div>
  );
}

/** His shop landing page. */
function Home({ products, brands, unread, loading, go }: { products: ShopProduct[]; brands: ShopBrand[]; unread: boolean; loading: boolean; go: (v: ShopStart) => void }): React.ReactElement {
  const [now] = useState(() => Date.now());
  const fresh = products.filter((p) => now - Date.parse(p.createdAt) < WEEK);
  const freshMakers = new Set(fresh.map((p) => p.brandId)).size;
  const cats = [...new Set(products.map((p) => p.cat))].sort().map((c) => {
    const ps = products.filter((p) => p.cat === c);
    return { name: c, n: ps.length, makers: new Set(ps.map((p) => p.brandId)).size, from: Math.min(...ps.map((p) => p.priceMinor)) };
  });
  const ig = products.filter((p) => p.channel === 'instagram').length;
  const br = products.length - ig;
  const mtm = products.filter((p) => p.madeToMeasure).length;
  const scrollTo = (id: string): void => { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const figure = (n: number): string => (loading ? '…' : unread ? '—' : n.toLocaleString('en-IN'));
  return (
    <>
      <header className="sv-sh-nav">
        <a data-w-view className="sv-sh-brand" onClick={() => scrollTo('shop-top')} role="link" tabIndex={0}><span><StudioIcon n="cart" s={20} sw={1.8} /></span><b>Costume<em>AI</em> Shop</b><small><W s="shop.nav">marketplace</W></small></a>
        <nav>
          <a data-w-view onClick={() => scrollTo('shop-coll')} role="link" tabIndex={0}><W s="shop.nav">Collections</W> <sup>{cats.length}</sup></a>
          <a data-w-view onClick={() => scrollTo('shop-sell')} role="link" tabIndex={0}><W s="shop.nav">Sellers</W> <sup>{brands.length}</sup></a>
          <a data-w-view onClick={() => scrollTo('shop-cust')} role="link" tabIndex={0}><W s="shop.nav">Customise</W></a>
          <a data-w-view onClick={() => scrollTo('shop-why')} role="link" tabIndex={0}><W s="shop.nav">Why curated</W></a>
          <Link className="sv-ul" href="/marketplace"><W s="shop.nav">Marketplace</W> ↗</Link>
        </nav>
        <div className="sv-sh-auth">
          <button data-w-view type="button" onClick={() => go({ view: 'store', src: 'ig' })}><W s="shop.nav">Instagram sellers</W></button>
          <button data-w-view type="button" className="sv-on" onClick={() => go({ view: 'store', src: 'brand' })}><W s="shop.nav">Brands</W></button>
        </div>
        <Link className="sv-x sv-sh-x" href="/studio/my-space">✕ <W s="shop.nav">Close</W></Link>
      </header>
      {unread ? <p className="sv-mk-empty" role="alert" data-testid="shop-unread">The shop could not be read just now.</p> : null}
      <section className="sv-sh-hero" id="shop-top">
        <div className="sv-sh-l">
          <div className="sv-sh-tags"><span><Star /> <W s="shop.hero">Curated</W></span><span className="sv-p"><Star peach /> <W s="shop.hero">Made to measure</W></span></div>
          <h1><W s="shop.hero">Where every</W> <span className="sv-sh-ring"><W s="shop.hero">costume</W></span><br /><Star s={26} /><W s="shop.hero">finds its maker</W></h1>
          <hr />
          <p><W s="shop.hero">A marketplace of curated products from brands, budding designers and made-to-measure tailors. Fabrics, garments, embroidery, accessories and more.</W></p>
          <div className="sv-sh-cta">
            <button data-w-view type="button" className="sv-mint" onClick={() => go({ view: 'store', src: 'all' })} data-testid="shop-browse"><W s="shop.hero">Browse the shop</W></button>
            <button data-w-view type="button" onClick={() => scrollTo('shop-sell')}><W s="shop.hero">Sell with us</W></button>
          </div>
          <div className="sv-sh-rnd">
            <button data-w-view type="button" title="Customise" aria-label="Customise" onClick={() => scrollTo('shop-cust')}><StudioIcon n="pen" s={20} sw={1.8} /></button>
            <button data-w-view type="button" title="Scroll" aria-label="Scroll" onClick={() => scrollTo('shop-coll')}><StudioIcon n="chev" s={20} sw={2} /></button>
          </div>
        </div>
        <div className="sv-sh-c">
          <PicturePlace seed="shop-hero" icon="shirt" size={190} big />
          <div className="sv-sh-glass sv-g1" data-testid="shop-products-count"><b>{figure(products.length)}</b><small><W s="shop.hero">curated products from verified sellers</W></small><span>↗</span></div>
          <div className="sv-sh-chips"><span><Star /> {mtm === 0 ? 'Ready to ship' : `${mtm} made to measure`}</span><span><W s="shop.hero">Cash on delivery</W></span></div>
          <i className="sv-sh-dots" />
        </div>
        <div className="sv-sh-r">
          <div className="sv-sh-drop" data-testid="shop-new-this-week">
            <small><W s="shop.hero">New this week</W> <b>{figure(fresh.length)}</b></small><hr />
            <p>{fresh.length === 0 ? 'Nothing new this week yet.' : `${fresh.length} new product${fresh.length === 1 ? '' : 's'} from ${freshMakers} seller${freshMakers === 1 ? '' : 's'}.`}</p>
          </div>
          <button data-w-view type="button" className="sv-sh-circ" onClick={() => go({ view: 'store', src: 'all' })} aria-label="Explore catalog">
            <svg viewBox="0 0 160 160" aria-hidden="true"><defs><path id="shc" d="M80,80 m-62,0 a62,62 0 1,1 124,0 a62,62 0 1,1 -124,0" /></defs><text><textPath href="#shc">Explore catalog · Explore catalog · Explore catalog ·</textPath></text></svg>
            <span><StudioIcon n="arrow" s={30} sw={1.6} /></span>
          </button>
          <div className="sv-sh-card2">
            <PicturePlace seed="shop-sellers" icon="gem" size={120} />
            <div className="sv-sh-tags sv-tg2"><span><W s="shop.hero">Brands</W></span><span className="sv-p"><W s="shop.hero">Instagram</W></span></div>
            <div className="sv-sh-glass sv-g2" data-testid="shop-sellers-count"><b>{figure(brands.length)}</b><small><W s="shop.hero">verified sellers, from ateliers to tailors</W></small><span>↗</span></div>
          </div>
        </div>
      </section>
      <section className="sv-sh-sec" id="shop-coll">
        <div className="sv-sh-hd"><div className="sv-sh-tags"><span><Star /> <W s="shop.coll">Collections</W></span></div><h2><W s="shop.coll">What you will find in the shop</W></h2>
          <p>{cats.length === 0 ? 'Nothing is on sale yet. Collections appear here as sellers put products live.' : `${cats.length} collection${cats.length === 1 ? '' : 's'}, each with its own makers and price range.`}</p></div>
        <div className="sv-sh-lst" data-testid="shop-collections">
          {cats.map((c) => (
            <button data-w-view key={c.name} type="button" className="sv-sh-row sv-rv sv-in" data-collection={c.name} onClick={() => go({ view: 'store', src: 'all' })}>
              <span className="sv-sh-dd"><i /><i /></span>
              <div><h4>{c.name} <sup>({c.n})</sup></h4><small>{c.makers} maker{c.makers === 1 ? '' : 's'} · from {inr(c.from)}</small></div>
              <span className="sv-sh-ar"><StudioIcon n="arrow" s={22} sw={1.8} /></span>
            </button>
          ))}
        </div>
      </section>
      <section className="sv-sh-sec sv-alt">
        <div className="sv-sh-hd"><div className="sv-sh-tags"><span><Star /> <W s="shop.ways">Shop by category</W></span></div><h2><W s="shop.ways">Two ways to shop</W></h2></div>
        <div className="sv-sh-cats">
          <button data-w-view type="button" className="sv-sh-cat sv-rv sv-in" onClick={() => go({ view: 'store', src: 'ig' })} data-testid="shop-way-instagram">
            <PicturePlace seed="ig" icon="spark" size={64} /><div><b><W s="shop.ways">Instagram sellers</W></b><small>{ig} product{ig === 1 ? '' : 's'}</small><i className="sv-sh-und" /></div>
          </button>
          <button data-w-view type="button" className="sv-sh-cat sv-rv sv-in" onClick={() => go({ view: 'store', src: 'brand' })} data-testid="shop-way-brands">
            <PicturePlace seed="brand" icon="tag" size={64} /><div><b><W s="shop.ways">Brands</W></b><small>{br} product{br === 1 ? '' : 's'}</small><i className="sv-sh-und" /></div>
          </button>
        </div>
      </section>
      <section className="sv-sh-sec" id="shop-sell">
        <div className="sv-sh-hd"><div className="sv-sh-tags"><span><Star /> <W s="shop.who">Who sells here</W></span></div><h2><W s="shop.who">Three kinds of sellers, one trusted place</W></h2>
          <p><W s="shop.who">Brands, budding designers and made-to-measure makers show their work to costume designers, stylists and production houses.</W></p></div>
        <div className="sv-sh-who">
          {/* These lists are keyed by a fixed id, never by their words: the words are texts an admin types over. */}
          {([
            ['brands', 'building', <W s="shop.who">Brands</W>, <W s="shop.who">Labels and studios list their collections, on their own storefront or on Instagram.</W>, [
              ['verified', <W s="shop.who">Products live on the Shop once the CostumeAI team verifies the brand</W>],
              ['orders', <W s="shop.who">Orders reach the CostumeAI team, who pass them on</W>],
            ]],
            ['designers', 'pen', <W s="shop.who">Budding designers</W>, <W s="shop.who">New designers get a first audience without a retail shop.</W>, [
              ['listed', <W s="shop.who">Listed the same way as brands</W>],
              ['sell', <W s="shop.who">Sell on Instagram and through CostumeAI</W>],
            ]],
            ['makers', 'ruler', <W s="shop.who">Made-to-measure makers</W>, <W s="shop.who">Tailors make to your own measurements.</W>, [
              ['marked', <W s="shop.who">Products marked made to measure</W>],
              ['agreed', <W s="shop.who">Measurements and briefs are agreed with the maker</W>],
            ]],
          ] as const).map(([id, icon, title, text, points]) => (
            <article key={id} className="sv-rv sv-in">
              <span className="sv-ico"><StudioIcon n={icon} s={22} sw={1.7} /></span>
              <h3>{title}</h3><p>{text}</p><ul>{points.map(([k, x]) => <li key={k}>{x}</li>)}</ul>
              <Link href="/care"><W s="shop.who">Ask to sell here</W> →</Link>
            </article>
          ))}
        </div>
      </section>
      <section className="sv-sh-sec sv-alt" id="shop-cust">
        <div className="sv-sh-hd"><div className="sv-sh-tags"><span><Star /> <W s="shop.cust">Customisation</W></span></div><h2><W s="shop.cust">Make it yours before you buy</W></h2>
          <p><W s="shop.cust">Made-to-measure products are tailored to your own measurements: the maker confirms fabric, colour and fit with you before they cut.</W></p></div>
        <div className="sv-sh-cz">
          <div className="sv-sh-pv"><PicturePlace seed="custom" icon="ruler" size={150} big /></div>
          <div className="sv-sh-op">
            <p data-testid="shop-made-to-measure">{mtm === 0 ? 'No product is made to measure yet.' : `${mtm} product${mtm === 1 ? ' is' : 's are'} made to measure.`}</p>
            <div className="sv-sh-tot"><div><small><W s="shop.cust">Find them</W></small><b>{mtm}</b></div><button data-w-view type="button" onClick={() => go({ view: 'store', src: 'all' })}><W s="shop.cust">See the products</W></button></div>
          </div>
        </div>
      </section>
      <section className="sv-sh-sec" id="shop-why">
        <div className="sv-sh-hd"><div className="sv-sh-tags"><span><Star /> <W s="shop.why">Why it matters</W></span></div><h2><W s="shop.why">Why a curated marketplace</W></h2>
          <p><W s="shop.why">Costume work is deadline work. You need the right thing from someone you can trust.</W></p></div>
        <div className="sv-sh-why">
          {([
            ['curated', <W s="shop.why">Curated, not crowded</W>, <W s="shop.why">A product reaches the Shop only when the CostumeAI team has put it live and verified its seller.</W>],
            ['measure', <W s="shop.why">Made to measure, by choice</W>, <W s="shop.why">Made-to-measure makers sit beside ready-to-ship products, marked on every card.</W>],
            ['costume', <W s="shop.why">Made for costume work</W>, <W s="shop.why">Save a find to My Library, in a folder you name, and share it with your team.</W>],
            ['plain', <W s="shop.why">Plain to buy</W>, <W s="shop.why">Order with cash on delivery and follow each order as it is shipped and delivered.</W>],
          ] as const).map(([id, h, p], i) => <div key={id} className="sv-rv sv-in"><b>0{i + 1}</b><h4>{h}</h4><p>{p}</p></div>)}
        </div>
        <div className="sv-sh-kp">
          <div><b>{figure(products.length)}</b><small><W s="shop.why">curated products</W></small></div>
          <div><b>{figure(brands.length)}</b><small><W s="shop.why">verified sellers</W></small></div>
        </div>
      </section>
      <section className="sv-sh-sec sv-alt">
        <div className="sv-sh-hd"><h2><W s="shop.how">How it works</W></h2></div>
        <div className="sv-sh-steps">
          {([
            ['discover', <W s="shop.how">Discover</W>, <W s="shop.how">Browse Instagram sellers and brands, or search by product and seller.</W>],
            ['ask', <W s="shop.how">Ask</W>, <W s="shop.how">Reach an Instagram seller on Instagram about fabric, colour and fit.</W>],
            ['order', <W s="shop.how">Order</W>, <W s="shop.how">Order with cash on delivery, or pay online through Razorpay when it is open.</W>],
            ['deliver', <W s="shop.how">Deliver</W>, <W s="shop.how">Your orders show where each one is: placed, shipped, delivered.</W>],
          ] as const).map(([id, h, p], i) => <div key={id} className="sv-rv sv-in"><i>{i + 1}</i><h4>{h}</h4><p>{p}</p></div>)}
        </div>
      </section>
      <section className="sv-sh-sec" id="shop-faq">
        <div className="sv-sh-hd"><h2><W s="shop.faq">Questions</W></h2></div>
        <div className="sv-sh-faq">
          {([
            ['sell', <W s="shop.faq">Who can sell on the Shop?</W>, <W s="shop.faq">Brands, budding designers, tailors and made-to-measure makers whom the CostumeAI team adds and verifies. Ask Support to sell here.</W>],
            ['curated', <W s="shop.faq">What does &quot;curated&quot; mean here?</W>, <W s="shop.faq">The CostumeAI team checks each seller and puts each product live; nothing reaches the Shop on its own.</W>],
            ['custom', <W s="shop.faq">Can I order something custom?</W>, <W s="shop.faq">Made-to-measure products are made to your measurements; agree the details with the maker.</W>],
            ['pay', <W s="shop.faq">How do I pay?</W>, <W s="shop.faq">Cash on delivery, or online by UPI, card or net banking through Razorpay when the shop shows Pay online.</W>],
            ['projects', <W s="shop.faq">Does it connect to my projects?</W>, <W s="shop.faq">Yes. Save any product to My Library, and share it with your team.</W>],
          ] as const).map(([id, qq, a]) => <details key={id}><summary>{qq}</summary><p>{a}</p></details>)}
        </div>
      </section>
      <section className="sv-sh-band">
        <h2><W s="shop.band">Ready to sell, or ready to shop?</W></h2>
        <div className="sv-sh-cta"><button data-w-view type="button" className="sv-mint" onClick={() => go({ view: 'store', src: 'all' })}><W s="shop.band">Browse the shop</W></button><Link href="/care"><W s="shop.band">Ask to sell here</W></Link></div>
        <p><W s="shop.band">Your workshops&rsquo; catalogues and purchase orders are</W> <Link href="/shop?tab=workshops" data-testid="shop-workshops-link"><W s="shop.band">here</W></Link><W s="shop.band">. Questions?</W> <Link href="/care"><W s="shop.band">Ask Support</W></Link></p>
      </section>
    </>
  );
}

/** His `brandBlk` for a shop product: the maker, its kind, its city and its Instagram. */
/** The card's seller line. Each part carries its key for the Shop's card design (0219); `t` gives the design's icons, if any. */
function Maker({ p, t, onShare }: { p: ShopProduct; t: CardPartTools; onShare: () => void }): React.ReactElement {
  return (
    <div className="sv-sc-br">
      <div className="sv-sc-bi">
        <b data-part="seller" title={p.brand}>{p.brand}</b><span className="sv-sc-ty" data-part="stype">{p.channel === 'instagram' ? 'Instagram seller' : p.brandType}</span>
        <div className="sv-sc-lk">
          {p.city === null ? null : <a href={mapsUrl(p.brand, p.city)} target="_blank" rel="noopener noreferrer" title="Open location in Google Maps" onClick={(e) => e.stopPropagation()} data-part="city">{t.icon('city', <PinMark />)}{p.city}</a>}
          {p.instagram === null ? null : <a href={instagramUrl(p.instagram)} target="_blank" rel="noopener noreferrer" title="Open Instagram page" onClick={(e) => e.stopPropagation()} data-part="handle">{t.icon('handle', <InstagramMark id={`sig-${p.id}`} />)}@{p.instagram}</a>}
        </div>
      </div>
      <button type="button" className="sv-shr-b" aria-label="Share to team or WhatsApp" onClick={(e) => { e.stopPropagation(); onShare(); }} data-part="share">{t.icon('share', <ShareGlyph />)}</button>
    </div>
  );
}

function SrcTag({ p, t }: { p: ShopProduct; t: CardPartTools }): React.ReactElement {
  return p.channel === 'instagram'
    ? <i className="sv-sc-igt" data-part="pill">{t.icon('pill', <InstagramMark id={`tag-${p.id}`} />)}{t.label('pill', 'seller')}</i>
    : <i className="sv-sc-brt" data-part="brandtag">{t.icon('brandtag', <StudioIcon n="tag" s={12} sw={2.2} />)}{t.label('brandtag', 'Brand')}</i>;
}

/**
 * A product's card. The admin panel's product editor draws this same card as its live preview.
 * Its bands go through <CardBands>, which draws them exactly as here unless the Shop's card
 * design in the CMS has sections (0218). Each part carries its key (data-part) for the design's
 * per-part look (0219), and its words and icons come through `useCardParts`, which gives back
 * the card's own unless the design changes them; the name a screen reader hears is the one shown.
 */
export function ProductCard({ p, now, onOpen, onSave, onShare }: { p: ShopProduct; now: number; onOpen: () => void; onSave: () => void; onShare: () => void }): React.ReactElement {
  const cover = p.pictures[0];
  const t = useCardParts('shop', p.id);
  const name = t.words('title', p.name);
  return (
    <article data-w-view className="sv-sc-card" data-prod={p.id} data-testid="shop-card" onClick={onOpen} role="link" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}>
      <CardBands page="shop" head={1} bodyClass="sv-sc-b" tokens={{ title: name, price: inr(p.priceMinor), city: p.city ?? '', seller: p.brand }} bands={[
        ['photo', <div key="photo" className="sv-sc-im">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture from the platform's own store, by a short-lived link */}
          {cover === undefined ? <PicturePlace seed={p.id} icon={iconFor(p.cat)} size={60} /> : <img className="sv-sc-pic" src={cover.url} alt={name} data-testid="shop-card-picture" />}
          <span className="sv-sc-tg"><SrcTag p={p} t={t} />{now - Date.parse(p.createdAt) < WEEK ? <i data-part="new">{t.label('new', 'New')}</i> : null}</span>
          <button type="button" className={`sv-sc-hb${p.saved ? ' sv-on' : ''}`} aria-label={`Save ${name}`} aria-pressed={p.saved} onClick={(e) => { e.stopPropagation(); onSave(); }} data-testid="shop-save" data-part="save">{t.icon('save', <StudioIcon n="bookmark" s={15} sw={2} />)}</button>
        </div>],
        ['title', <h4 key="title" data-part="title">{name}</h4>],
        ['mtm', <div key="mtm" className="sv-sc-mtr">{p.madeToMeasure ? <span className="sv-sc-mt" data-part="mtm">{t.label('mtm', 'Made to measure')}</span> : null}</div>],
        ['seller', <Maker key="seller" p={p} t={t} onShare={onShare} />],
        ['price', <button data-w-view key="price" type="button" className="sv-sc-cart" aria-label={`Open ${name}`} onClick={(e) => { e.stopPropagation(); onOpen(); }} data-part="buy">
          <span className="sv-pp"><b data-testid="shop-card-price" data-part="price">{inr(p.priceMinor)}</b></span><span className="sv-ci" data-part="cart">{t.icon('cart', <StudioIcon n="bag" s={17} sw={1.9} />)}</span>
        </button>],
      ]} />
    </article>
  );
}

/** His store: Instagram sellers, Brands or both, with his groups, price filter and sort. */
function Store({ src: start, products, go, onSave, onShare }: { src: Src; products: ShopProduct[]; go: (v: ShopStart) => void; onSave: (p: ShopProduct) => void; onShare: (p: ShopProduct) => void }): React.ReactElement {
  const [src, setSrc] = useState<Src>(start);
  const [grp, setGrp] = useState('All');
  const [q, setQ] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [mtm, setMtm] = useState(false);
  const [sort, setSort] = useState<'rel' | 'nw' | 'pl' | 'ph'>('rel');
  const [now] = useState(() => Date.now());
  const of = (s: Src): ShopProduct[] => products.filter((p) => s === 'all' || (s === 'ig' ? p.channel === 'instagram' : p.channel === 'brand'));
  const base = of(src);
  const groups = ['All', ...[...new Set(base.map((p) => p.cat))].sort()];
  const list = useMemo(() => {
    let l = base.filter((p) => grp === 'All' || p.cat === grp);
    const lo = min.trim() === '' ? null : Number(min) * 100;
    const hi = max.trim() === '' ? null : Number(max) * 100;
    if (lo !== null && Number.isFinite(lo)) l = l.filter((p) => p.priceMinor >= lo);
    if (hi !== null && Number.isFinite(hi)) l = l.filter((p) => p.priceMinor <= hi);
    if (mtm) l = l.filter((p) => p.madeToMeasure);
    const t = q.trim().toLowerCase();
    if (t !== '') l = l.filter((p) => `${p.name} ${p.cat} ${p.brand}`.toLowerCase().includes(t));
    const sorted = l.slice();
    if (sort === 'pl') sorted.sort((a, b) => a.priceMinor - b.priceMinor || a.id.localeCompare(b.id));
    if (sort === 'ph') sorted.sort((a, b) => b.priceMinor - a.priceMinor || a.id.localeCompare(b.id));
    if (sort === 'nw') sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return sorted;
  }, [base, grp, min, max, mtm, q, sort]);
  const ig = src === 'ig';
  return (
    <div data-testid="shop-store" data-src={src}>
      <div className="sv-sc-top">
        <div>
          <div className="sv-sh-tags"><span><Star /> <W s="shop.store">Shop</W></span></div>
          <h1>{src === 'all' ? <W s="shop.store">All sellers</W> : ig ? <W s="shop.store">Instagram sellers</W> : <W s="shop.store">Brands</W>}{grp === 'All' ? null : <em> · {grp}</em>}</h1>
          <p>{src === 'all' ? <W s="shop.store">Instagram sellers and established brands, in one place.</W>
            : ig ? <W s="shop.store">Independent makers who sell on Instagram. Order through CostumeAI with cash on delivery, or reach the seller on Instagram.</W>
              : <W s="shop.store">Labels and ateliers with their own storefronts, shopping direct from their own collections.</W>}</p>
        </div>
        <label className="sv-sc-s"><StudioIcon n="search" s={15} sw={2} /><input placeholder="Search products, sellers…" value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search the shop" data-testid="shop-search" /></label>
      </div>
      <div className="sv-sc-src">
        <div className="sv-sc-seg">
          <button data-w-view type="button" className={`sv-sc-all${src === 'all' ? ' sv-on' : ''}`} onClick={() => { setSrc('all'); setGrp('All'); go({ view: 'store', src: 'all' }); }}><StudioIcon n="spark" s={14} sw={2} /><W s="shop.store">All</W><em>{products.length}</em></button>
          <button data-w-view type="button" className={src === 'ig' ? 'sv-on' : ''} onClick={() => { setSrc('ig'); setGrp('All'); go({ view: 'store', src: 'ig' }); }} data-testid="shop-src-instagram"><InstagramMark id="seg-ig" /><W s="shop.store">Instagram sellers</W><em>{of('ig').length}</em></button>
          <button data-w-view type="button" className={src === 'brand' ? 'sv-on' : ''} onClick={() => { setSrc('brand'); setGrp('All'); go({ view: 'store', src: 'brand' }); }} data-testid="shop-src-brands"><StudioIcon n="tag" s={14} sw={2} /><W s="shop.store">Brands</W><em>{of('brand').length}</em></button>
        </div>
        <div className="sv-sc-gr">
          {groups.map((g) => <button data-w-view key={g} type="button" className={grp === g ? 'sv-on' : ''} onClick={() => setGrp(g)} data-group={g}>{g}<em>{g === 'All' ? base.length : base.filter((p) => p.cat === g).length}</em></button>)}
        </div>
      </div>
      <div className="sv-sc-w">
        <aside className="sv-sc-f">
          <h5>Price (₹)</h5>
          <div className="sv-sc-pr"><input type="number" placeholder="Min" value={min} onChange={(e) => setMin(e.currentTarget.value)} aria-label="Lowest price" /><span>to</span><input type="number" placeholder="Max" value={max} onChange={(e) => setMax(e.currentTarget.value)} aria-label="Highest price" /></div>
          <label className="sv-sc-ck"><input type="checkbox" checked={mtm} onChange={(e) => setMtm(e.currentTarget.checked)} />Made to measure only</label>
          <button data-w-view type="button" className="sv-sc-rs" onClick={() => { setMin(''); setMax(''); setMtm(false); setQ(''); setGrp('All'); }}><W s="shop.store">Clear filters</W></button>
        </aside>
        <div>
          <div className="sv-sc-bar">
            <span data-testid="shop-results">{list.length} result{list.length === 1 ? '' : 's'}</span>
            <select value={sort} onChange={(e) => { const v = e.currentTarget.value; setSort(v === 'nw' || v === 'pl' || v === 'ph' ? v : 'rel'); }} aria-label="Sort">
              <option value="rel">Sort: Relevance</option><option value="nw">Newest</option><option value="pl">Price: low to high</option><option value="ph">Price: high to low</option>
            </select>
          </div>
          {list.length > 0 ? (
            <div className="sv-sc-grid" data-testid="shop-grid">{list.map((p) => <ProductCard key={p.id} p={p} now={now} onOpen={() => go({ view: 'product', id: p.id })} onSave={() => onSave(p)} onShare={() => onShare(p)} />)}</div>
          ) : <div className="sv-mk-empty" data-testid="shop-none">{base.length === 0 ? (ig ? 'No Instagram seller has a product live yet.' : src === 'brand' ? 'No brand has a product live yet.' : 'Nothing is on sale yet.') : 'No products match. Clear a filter to see more.'}</div>}
        </div>
      </div>
    </div>
  );
}

/** His product page, with the order the platform takes: one product, cash on delivery or paid online (0192). */
function Product({ id, products, payments, go, onSave, onShare, onOrdered }: {
  id: string; products: ShopProduct[]; payments: Payments | null; go: (v: ShopStart) => void; onSave: (p: ShopProduct) => void; onShare: (p: ShopProduct) => void; onOrdered: () => Promise<void>;
}): React.ReactElement {
  const p = products.find((x) => x.id === id);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState(0);
  const [deliverTo, setDeliverTo] = useState('');
  const [phone, setPhone] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [payBy, setPayBy] = useState<'upi' | 'card' | 'net_banking'>('upi');
  const [now] = useState(() => Date.now());
  const [shown, setShown] = useState<string | null>(null);
  const online = payments?.offered === true;
  if (p === undefined) return <><div className="sv-pd-bc"><a data-w-view onClick={() => go({ view: 'home' })} role="link" tabIndex={0}><W s="shop.product">Shop</W></a></div><p className="sv-mk-empty" data-testid="shop-missing">That product is not on sale.</p></>;
  const src: Src = p.channel === 'instagram' ? 'ig' : 'brand';
  const similar = products.filter((x) => x.id !== p.id && (x.cat === p.cat || x.brandId === p.brandId)).slice(0, 6);
  const order = async (mode: 'cod' | 'upi' | 'card' | 'net_banking'): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const r = await fetch(`/api/shop/catalogue/${encodeURIComponent(p.id)}/order`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ qty, mode, deliverTo, phone: phone.trim() === '' ? null : phone }),
    }).catch(() => null);
    const body = r === null ? null : ((await r.json().catch(() => null)) as { ref?: string; error?: string; checkout?: OrderCheckout } | null);
    if (r === null || !r.ok) { setBusy(false); setSaid({ ok: false, text: body?.error ?? 'The order did not go through.' }); return; }
    const ref = body?.ref ?? '';
    if (body?.checkout === undefined) {
      setSaid({ ok: true, text: `Order ${ref} placed. Pay cash on delivery; follow it under Your orders.` });
      say('Order placed');
    } else {
      // Placed Pending; Razorpay's checkout chooses UPI, card or net banking, and the server checks its signature.
      setSaid(paidWords(await payOrder(body.checkout), ref));
    }
    setBusy(false);
    await onOrdered();
  };
  return (
    <>
      <div className="sv-pd-bc">
        <a data-w-view onClick={() => go({ view: 'home' })} role="link" tabIndex={0}><W s="shop.product">Shop</W></a> › <a data-w-view onClick={() => go({ view: 'store', src })} role="link" tabIndex={0}>{src === 'ig' ? <W s="shop.store">Instagram sellers</W> : <W s="shop.store">Brands</W>}</a> › <span>{p.name}</span>
      </div>
      <div className="sv-pd-w" data-testid="shop-product" data-prod={p.id}>
        <div className="sv-pd-g">
          {/* The picture chosen from the thumbnails, by its sha; the cover until one is chosen, or when the chosen one is gone. */}
          {(() => {
            const main = p.pictures.find((x) => x.sha === shown) ?? p.pictures[0];
            return (
              <>
                <div className="sv-pd-main">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture from the platform's own store, by a short-lived link */}
                  {main === undefined ? <PicturePlace seed={p.id} icon={iconFor(p.cat)} size={150} big /> : <img className="sv-sc-pic" src={main.url} alt={p.name} data-testid="shop-product-picture" data-sha={main.sha} />}
                  <span className="sv-sc-tg">{now - Date.parse(p.createdAt) < WEEK ? <i><W s="shop.product">New</W></i> : null}{p.madeToMeasure ? <i className="sv-m"><W s="shop.product">Made to measure</W></i> : null}</span></div>
                {p.pictures.length > 1 ? (
                  <div className="sv-pd-th" data-testid="shop-product-thumbs">
                    {p.pictures.map((x, i) => (
                      <button data-w-view key={x.sha} type="button" className={x.sha === main?.sha ? 'sv-on' : undefined} aria-pressed={x.sha === main?.sha}
                        aria-label={`Picture ${i + 1} of ${p.pictures.length}`} onClick={() => setShown(x.sha)} data-sha={x.sha}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
                        <img className="sv-sc-pic" src={x.url} alt="" />
                      </button>
                    ))}
                  </div>
                ) : null}
                {main === undefined ? <p className="sv-pd-note">No photos yet. The maker&rsquo;s own photos will appear here.</p> : null}
              </>
            );
          })()}
        </div>
        <div className="sv-pd-i">
          <div className="sv-sh-tags">
            {p.channel === 'instagram' ? <span className="sv-pd-ig"><InstagramMark id="pd-ig" /> <W s="shop.product">Instagram seller</W></span> : <span className="sv-pd-bt"><StudioIcon n="tag" s={13} sw={2} /> <W s="shop.product">Brand</W></span>}
            <span><Star /> {p.cat}</span>{p.madeToMeasure ? <span className="sv-p"><Star /> <W s="shop.product">Made to measure</W></span> : null}
          </div>
          <h1>{p.name}</h1>
          <div className="sv-pd-sl">
            <span className="sv-pd-av">{p.brand.slice(0, 1).toUpperCase()}</span>
            <div><b>{p.brand}</b><small>{p.channel === 'instagram' ? 'Instagram seller' : p.brandType} · Verified ✓{p.city === null ? '' : ` · ${p.city}`}</small></div>
            {p.instagram === null ? null : <a className="sv-pd-msg" href={instagramUrl(p.instagram)} target="_blank" rel="noopener noreferrer"><W s="shop.product">Message on Instagram</W></a>}
          </div>
          {p.channel === 'instagram' ? (
            <aside className="sv-pd-ds"><span className="sv-pd-dh"><InstagramMark id="pd-ds" /><b><W s="shop.product">You are buying from an Instagram seller</W></b></span>
              <p>You can order through CostumeAI with cash on delivery{online ? ' or pay online' : ''}, or reach the seller directly on Instagram. A conversation on Instagram is between you and the seller.</p></aside>
          ) : (
            <aside className="sv-pd-ds sv-pd-bd"><span className="sv-pd-dh"><StudioIcon n="tag" s={16} sw={2} /><b><W s="shop.product">You are buying from a brand on CostumeAI</W></b></span>
              <p><W s="shop.product">The CostumeAI team verified this brand and put this product live.</W> {online ? 'Pay cash on delivery, or online through Razorpay to CostumeAI.' : 'Orders are cash on delivery; online payment is not open yet.'}</p></aside>
          )}
          <div className="sv-pd-pr"><b data-testid="shop-product-price">{inr(p.priceMinor * qty)}</b></div>
          <small className="sv-pd-tax">{p.made} · {p.stock === 0 ? 'Out of stock' : p.stock < 10 ? `Only ${p.stock} left` : 'In stock'}</small>
          <div className="sv-pd-q">
            <label>Qty</label>
            <div className="sv-pd-qb">
              <button type="button" onClick={() => setQty((n) => Math.max(1, n - 1))} aria-label="One fewer">−</button>
              <b data-testid="shop-qty">{qty}</b>
              <button type="button" onClick={() => setQty((n) => Math.min(Math.max(1, p.stock), n + 1))} aria-label="One more">+</button>
            </div>
          </div>
          <label className="sv-pd-addr">Deliver to<textarea rows={2} maxLength={500} value={deliverTo} onChange={(e) => setDeliverTo(e.currentTarget.value)} data-testid="shop-order-address" /></label>
          <label className="sv-pd-addr">Phone (for the delivery)<input maxLength={30} value={phone} onChange={(e) => setPhone(e.currentTarget.value)} data-testid="shop-order-phone" /></label>
          <div className="sv-pd-act">
            <button type="button" className="sv-blk" disabled={p.stock === 0 || busy} onClick={() => { void order('cod'); }} data-testid="shop-buy"><W s="shop.product">Buy now · cash on delivery</W></button>
            {online ? (
              <>
                <select value={payBy} onChange={(e) => setPayBy(e.currentTarget.value === 'card' ? 'card' : e.currentTarget.value === 'net_banking' ? 'net_banking' : 'upi')} aria-label="Pay online by" data-testid="shop-pay-by">
                  <option value="upi">UPI</option><option value="card">Card</option><option value="net_banking">Net banking</option>
                </select>
                <button type="button" className="sv-blk" disabled={p.stock === 0 || busy} onClick={() => { void order(payBy); }} data-testid="shop-buy-online">{busy ? 'Working…' : <W s="shop.product">Pay online</W>}</button>
              </>
            ) : null}
            <button type="button" className={`sv-rnd${p.saved ? ' sv-on' : ''}`} title="Save to My Library" aria-label="Save to My Library" onClick={() => onSave(p)} data-testid="shop-product-save"><StudioIcon n="bookmark" s={18} sw={2} /></button>
            <button type="button" className="sv-rnd" title="Share to team or WhatsApp" aria-label="Share to team or WhatsApp" onClick={() => onShare(p)}><ShareGlyph /></button>
          </div>
          {said === null ? null : <p className={said.ok ? 'sv-mk-ok' : 'sv-mk-err'} role={said.ok ? 'status' : 'alert'} data-testid="shop-order-said">{said.text}</p>}
          {online || payments === null ? null : <p className="sv-pd-tax" data-testid="shop-online-off">{payments.why ?? 'Online payment is not open yet.'}</p>}
          <ul className="sv-pd-tr"><li><W s="shop.product">Verified seller</W></li><li>{online ? 'Cash on delivery or online' : 'Cash on delivery'}</li><li>{p.madeToMeasure ? 'Made to your measurements' : 'Ready to ship'}</li></ul>
        </div>
      </div>
      <div className="sv-pd-tabs">
        <nav>
          <button data-w-view type="button" className={tab === 0 ? 'sv-on' : ''} onClick={() => setTab(0)}><W s="shop.product">Description</W></button>
          <button data-w-view type="button" className={tab === 1 ? 'sv-on' : ''} onClick={() => setTab(1)}><W s="shop.product">Details</W></button>
        </nav>
        {tab === 0 ? <div><p>{p.description ?? `${p.name} from ${p.brand}.`}</p></div> : (
          <div><table><tbody>
            <tr><td><W s="shop.product-details">Category</W></td><td>{p.cat}</td></tr><tr><td><W s="shop.product-details">Fulfilment</W></td><td>{p.made}</td></tr><tr><td><W s="shop.product-details">Seller</W></td><td>{p.brand}</td></tr>
            {p.city === null ? null : <tr><td><W s="shop.product-details">City</W></td><td>{p.city}</td></tr>}<tr><td><W s="shop.product-details">Reference</W></td><td>{p.ref}</td></tr>
          </tbody></table></div>
        )}
      </div>
      {similar.length === 0 ? null : (
        <><h3 className="sv-pd-h"><W s="shop.product">You may also like</W></h3>
          <div className="sv-sc-grid sv-sm">{similar.map((x) => <ProductCard key={x.id} p={x} now={now} onOpen={() => go({ view: 'product', id: x.id })} onSave={() => onSave(x)} onShare={() => onShare(x)} />)}</div></>
      )}
    </>
  );
}
