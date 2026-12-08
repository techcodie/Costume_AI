'use client';

/**
 * DESIGN CUSTOMIZATIONS AND STYLING — sir's 7 December page (his `build()`,
 * `shopHTML()`, `shopCard()`, `favDialog()`, `myCard()`, `studioHTML()`,
 * `panelHTML()` and `saveModal()`), in his markup, on real rows:
 *
 *   Shop products  the products CostumeAI Studio publishes from its CMS (Design Studio, category "Design
 *                  customization"; GET /api/customize/shop): its picture, what it can be customised with, its
 *                  price per piece, its sizes, "Make for" one of the studio's productions, Start customization;
 *   Saved          the heart: a product kept in a folder of My Library's saved products (POST /api/library/saves);
 *   My designs     the studio's saved customisations (GET/POST/PUT/DELETE /api/customize/designs);
 *   the studio     his seven tools on the product's photograph: garment, fabric (the product's own), colours,
 *                  all-over prints, artwork and an uploaded picture, text, embroidery, and editing what is placed;
 *                  front and back, undo, zoom; quantity, subtotal and GST; Save design with who it is made for.
 *
 * Where it differs from his file, and why:
 *   - A tool the product is not offered with is drawn and disabled: an admin lists the product's options.
 *   - His charges for a print (₹120), an embroidery (₹250), an all-over print (₹300) and each fabric are nobody's
 *     prices yet, so "Per piece" is the product's own price, "from", and the page says the workshop quotes the rest.
 *   - "Ship to merchandise" is not connected: Movie Merchandise keeps its own garments per production (a T-shirt,
 *     a hoodie, a cap…), and a photographed blazer is not one of them yet. It is drawn, disabled, and says so.
 *   - "To mood board" pins a picture of the design's front to one of the studio's reference boards.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  ART_KEYS, COLOURS, DROP, EMB_KEYS, FONTS, FONT_KEYS, OPTIONS, PATTERN_KEYS, TOOLS, colourwaysOf, fromSaved, newDraft, nextId, offers,
  quote, rupees, sizeLine, toBody, toolOpen,
  type ArtKey, type Draft, type FontKey, type PatternKey, type PlacedItem, type Product, type Production, type SavedDesign, type Side, type Tool,
} from '../../lib/customize';
import { fileUrl as freshFileUrl, uploadFile } from '../../lib/files';
import { ShareDialog, ShareGlyph, say, type ShareTarget } from '../commerce/Dialogs';
import { Art, Garment, Ico, PatternTile } from './garment';

type View = 'shop' | 'fav' | 'my' | 'studio';
interface Save { kind: string; refId: string; folder: string; title: string }
interface Board { id: string; name: string }

async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: (answer as { error?: string }).error ?? `The studio answered ${r.status}.` };
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}

const picture = (p: Product | undefined): string | null => (p === undefined ? null : p.imgUrl ?? p.cardImgUrl);
const copy = (d: Draft): Draft => JSON.parse(JSON.stringify(d)) as Draft;

/** Signed links for the studio's uploaded pictures placed on a garment, fetched once each. */
function useFileUrls(): { urlOf: (id: string) => string | null; want: (ids: readonly string[]) => void } {
  const [urls, setUrls] = useState<ReadonlyMap<string, string | null>>(new Map());
  const asked = useRef(new Set<string>());
  const want = useCallback((ids: readonly string[]) => {
    for (const id of ids) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void freshFileUrl(id).then((r) => setUrls((m) => new Map(m).set(id, 'url' in r ? r.url : null)));
    }
  }, []);
  const urlOf = useCallback((id: string) => urls.get(id) ?? null, [urls]);
  return { urlOf, want };
}

const filesIn = (items: { front: readonly PlacedItem[]; back: readonly PlacedItem[] }): string[] =>
  [...items.front, ...items.back].flatMap((it) => (it.k === 'img' && it.file !== undefined ? [it.file] : []));

export function CustomizeStudio({ initialProducts, productions, startView, startProduct, startDesign }: {
  initialProducts: Product[]; productions: Production[] | null; startView: 'shop' | 'fav' | 'my'; startProduct: string | null; startDesign: string | null;
}): React.ReactElement {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [designs, setDesigns] = useState<SavedDesign[] | null | 'unread'>(null);
  const [saves, setSaves] = useState<Save[] | null | 'unread'>(null);
  const [view, setView] = useState<View>(startView);
  const [makeFor, setMakeFor] = useState<Readonly<Record<string, string>>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [side, setSide] = useState<Side>('front');
  const [tool, setTool] = useState<Tool>('print');
  const [selId, setSelId] = useState<number | null>(null);
  const [undo, setUndo] = useState<Draft[]>([]);
  const [qty, setQty] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [favFor, setFavFor] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [share, setShare] = useState<ShareTarget | null>(null);
  const [pinFor, setPinFor] = useState<string | null>(null);
  // `want` is stable (a callback with no dependencies), so the reads below run once, not on every render.
  const { urlOf, want } = useFileUrls();
  const started = useRef(false);

  const productOf = useCallback((id: string | null) => (id === null ? undefined : products.find((p) => p.id === id)), [products]);

  const loadDesigns = useCallback(async () => {
    const r = await api<{ designs: SavedDesign[] }>('GET', 'customize/designs');
    setDesigns(r.ok ? r.value.designs : 'unread');
    if (r.ok) want(r.value.designs.flatMap((d) => filesIn(d.items)));
    return r.ok ? r.value.designs : null;
  }, [want]);
  const loadSaves = useCallback(async () => {
    const r = await api<{ saves: Save[] }>('GET', 'library/saves?area=products');
    setSaves(r.ok ? r.value.saves.filter((s) => s.kind === 'design_product') : 'unread');
  }, []);
  const loadProducts = useCallback(async () => {
    const r = await api<{ products: Product[] }>('GET', 'customize/shop');
    if (r.ok) setProducts(r.value.products);
  }, []);
  useEffect(() => { void loadDesigns(); void loadSaves(); }, [loadDesigns, loadSaves]);

  const go = (v: 'shop' | 'fav' | 'my'): void => {
    setView(v);
    const u = new URL(window.location.href);
    u.searchParams.delete('product'); u.searchParams.delete('design');
    if (v === 'shop') u.searchParams.delete('view'); else u.searchParams.set('view', v === 'fav' ? 'saved' : 'my');
    window.history.replaceState(null, '', u.toString());
  };

  const openStudio = useCallback((d: Draft, p: Product) => {
    setDraft(d); setSide('front'); setTool(toolOpen(p, 'print') ? 'print' : 'garment'); setSelId(null); setUndo([]);
    setQty(p.minPieces ?? 1); setZoom(1); setView('studio');
    want(filesIn(d.items));
  }, [want]);
  const start = (p: Product): void => openStudio(newDraft(p, makeFor[p.id] === undefined || makeFor[p.id] === '' ? null : makeFor[p.id] ?? null), p);

  // ?product=<id> opens the studio on it; ?design=<id> opens a saved design.
  useEffect(() => {
    if (started.current) return;
    if (startProduct !== null) {
      const p = productOf(startProduct);
      if (p !== undefined) { started.current = true; openStudio(newDraft(p, null), p); }
      return;
    }
    if (startDesign !== null && Array.isArray(designs)) {
      started.current = true;
      const s = designs.find((d) => d.id === startDesign);
      const p = s === undefined ? undefined : productOf(s.productId);
      if (s !== undefined && p !== undefined) openStudio(fromSaved(s, p.id), p);
    }
  }, [startProduct, startDesign, designs, productOf, openStudio]);

  const shareProduct = (p: Product): void => setShare({ title: p.title, subtitle: [p.price > 0 ? `from ${rupees(p.price)}` : 'Free', sizeLine(p.sizes)].filter((x) => x !== null).join(' · '),
    kind: 'Design Studio', link: `/designer/styling?product=${p.id}`, image: picture(p) });
  const savedCount = Array.isArray(saves) ? saves.length : null;
  const designCount = Array.isArray(designs) ? designs.length : null;

  const head = (
    <div className="sv-sp-head">
      <span className="sv-sp-logo"><Ico n="palette" s={12} w={2} /></span>
      <span className="sv-sp-title">Design customizations and styling</span>
      <span className="sv-ms-sub">Pick a product, customize it in the studio, then save it or pin it to a mood board</span>
      <Link className="sv-x sv-sp-x" href="/studio/design-studio" data-testid="dcs-close">✕ Close</Link>
    </div>
  );

  const product = draft === null ? undefined : productOf(draft.productId);
  return (
    <div className={`sv-abp sv-sup sv-mmp sv-dsp sv-own sv-dcs${view === 'studio' ? ' sv-dsx' : ''}`} data-ds-pg data-testid="dcs-page">
      {head}
      <div data-studio>
        {view === 'studio' && draft !== null && product !== undefined ? (
          <Studio draft={draft} product={product} products={products} productions={productions} side={side} tool={tool} selId={selId}
            undo={undo} qty={qty} zoom={zoom} fileUrl={urlOf}
            set={(next, snap = true) => { if (snap) setUndo((u) => [...u.slice(-39), copy(draft)]); setDraft(next); want(filesIn(next.items)); }}
            pushUndo={(before) => setUndo((u) => [...u.slice(-39), before])}
            setSide={(s) => { setSide(s); setSelId(null); }} setTool={setTool} setSelId={setSelId} setQty={setQty} setZoom={setZoom}
            onUndo={() => { const prev = undo[undo.length - 1]; if (prev !== undefined) { setDraft(prev); setUndo(undo.slice(0, -1)); setSelId(null); } }}
            onBack={() => { const known = draft.id !== null; setView(known ? 'my' : 'shop'); }}
            onSave={() => setSaving(true)}
            onShare={() => setShare({ title: draft.name, subtitle: product.title, kind: 'Design Studio',
              link: draft.id === null ? `/designer/styling?product=${product.id}` : `/designer/styling?design=${draft.id}`, image: picture(product) })} />
        ) : (
          <>
            <nav className="sv-mm-tabs" style={{ position: 'static' }}>
              <button type="button" className={view === 'shop' ? 'sv-on' : ''} onClick={() => go('shop')} data-testid="dcs-tab-shop"><Ico n="shirt" /> Shop products</button>
              <button type="button" className={view === 'fav' ? 'sv-on' : ''} onClick={() => go('fav')} data-testid="dcs-tab-saved"><Ico n="heart" /> Saved<em data-testid="dcs-saved-count">{savedCount ?? '—'}</em></button>
              <button type="button" className={view === 'my' ? 'sv-on' : ''} onClick={() => go('my')} data-testid="dcs-tab-my"><Ico n="edit" /> My designs<em data-testid="dcs-my-count">{designCount ?? '—'}</em></button>
            </nav>
            <div className="sv-mm-b" data-body>
              <div className="sv-mm-note">{view === 'shop' ? 'Pick a product, choose the project you are making it for, and open the design studio. Prices are per piece before GST.'
                : view === 'fav' ? 'Products you keep with the heart, by folder. They are in My Library’s saved products too.'
                : 'Everything you have designed. Open one to keep editing, or pin it to a mood board.'}</div>
              {view === 'shop' ? (
                products.length === 0 ? (
                  <div className="sv-mm-e" data-testid="dcs-shop-empty">
                    <b>No products to customise yet.</b>
                    <span>CostumeAI Studio publishes them from its CMS: Design Studio, category “Design customization”, with a picture, a price per piece, the sizes and what each can be customised with. Each one appears here once it is published.</span>
                  </div>
                ) : (
                  <div className="sv-dsg" data-testid="dcs-grid">
                    {products.map((p) => (
                      <ShopCard key={p.id} p={p} productions={productions} makeFor={makeFor[p.id] ?? ''}
                        onMakeFor={(v) => setMakeFor((m) => ({ ...m, [p.id]: v }))} onFav={() => setFavFor(p.id)} onStart={() => start(p)}
                        onShare={() => shareProduct(p)} />
                    ))}
                  </div>
                )
              ) : view === 'fav' ? (
                <SavedView saves={saves} products={products} productions={productions} makeFor={makeFor}
                  onMakeFor={(id, v) => setMakeFor((m) => ({ ...m, [id]: v }))} onFav={setFavFor} onStart={start} onBrowse={() => go('shop')} onShare={shareProduct}
                  onRemoved={() => { void loadSaves(); void loadProducts(); }} />
              ) : (
                <MyDesigns designs={designs} productOf={productOf} fileUrl={urlOf} onBrowse={() => go('shop')}
                  onOpen={(s) => { const p = productOf(s.productId); if (p !== undefined) openStudio(fromSaved(s, p.id), p); }}
                  onPin={(id) => setPinFor(id)}
                  onDelete={async (s) => {
                    if (!window.confirm('Delete this design?')) return;
                    const r = await api('DELETE', `customize/designs/${s.id}`);
                    if (!r.ok) { say(r.error); return; }
                    say('Design deleted');
                    await loadDesigns();
                  }} />
              )}
            </div>
          </>
        )}
      </div>
      {favFor === null ? null : (
        <FavDialog product={productOf(favFor)} saves={Array.isArray(saves) ? saves : []} onClose={() => setFavFor(null)}
          onDone={() => { setFavFor(null); void loadSaves(); void loadProducts(); }} />
      )}
      {saving && draft !== null && product !== undefined ? (
        <SaveDialog draft={draft} product={product} productions={productions} fileUrl={urlOf} onClose={() => setSaving(false)}
          onSaved={async (saved, note) => {
            setSaving(false);
            setDraft((d) => (d === null ? d : { ...d, id: saved.id, name: saved.name, madeFor: saved.madeFor, projectId: saved.projectId, characterId: saved.characterId, scene: saved.scene }));
            say(note);
            await loadDesigns();
          }} />
      ) : null}
      {pinFor === null ? null : (
        <PinDialog design={Array.isArray(designs) ? designs.find((d) => d.id === pinFor) : undefined} productOf={productOf} fileUrl={urlOf}
          onClose={() => setPinFor(null)} />
      )}
      {share === null ? null : <ShareDialog target={share} onClose={() => setShare(null)} />}
    </div>
  );
}

/* ── the shop card (his `shopCard`) ── */

function ShopCard({ p, productions, makeFor, onMakeFor, onFav, onStart, onShare }: {
  p: Product; productions: Production[] | null; makeFor: string; onMakeFor: (v: string) => void; onFav: () => void; onStart: () => void; onShare: () => void;
}): React.ReactElement {
  const img = picture(p);
  const slides = img !== null && offers(p, 'Colours') ? [null, ...colourwaysOf(p.id)] : [null];
  const [shown, setShown] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const saved = p.savedFolder !== null;
  const ready = (p.customiseWith ?? []).length > 0;
  const sizes = sizeLine(p.sizes);
  return (
    <article className="sv-dsc" data-product={p.id} data-testid="dcs-card">
      <div className="sv-dsc-i sv-dsc-ph">
        <div className="sv-dsc-sl" ref={strip} onScroll={(e) => { const el = e.currentTarget; setShown(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}>
          {slides.map((c) => (
            <div className="sv-dsc-s" key={c ?? 'photo'}>
              <Garment look={{ img, garmentHex: c, fabric: null, pattern: null, items: [] }} side="front" fileUrl={() => null} title={c === null ? p.title : `${p.title} in ${c}`} />
            </div>
          ))}
        </div>
        {slides.length > 1 ? (
          <div className="sv-dsc-dt">
            {slides.map((c, i) => (
              <button type="button" key={c ?? 'photo'} className={i === shown ? 'sv-on' : ''} aria-label={`Image ${i + 1}`}
                onClick={() => { const el = strip.current; if (el !== null) el.scrollTo({ left: el.clientWidth * i, behavior: 'smooth' }); }} />
            ))}
          </div>
        ) : null}
        <button type="button" className={`sv-dsc-h${saved ? ' sv-on' : ''}`} onClick={onFav} data-testid="dcs-heart"
          aria-label={saved ? 'Saved to a folder' : 'Save to a folder'} title={saved ? `Saved in ${p.savedFolder ?? ''} · change folder` : 'Save to a folder'} aria-pressed={saved}>
          <Ico n="heart" s={22} w={2} />
        </button>
      </div>
      <div className="sv-dsc-cz"><b>Customize with</b><em>{ready ? 'Infinite variations' : 'Options not listed yet'}</em></div>
      <div className="sv-dsc-o" data-testid="dcs-options">
        {OPTIONS.filter((o) => offers(p, o.key)).map((o) => (
          <span key={o.key} data-option={o.key}><i style={{ color: o.fg, background: o.bg }}><Ico n={o.icon} s={17} /></i><small>{o.key}</small></span>
        ))}
      </div>
      <hr className="sv-dsc-hr" />
      <div className="sv-dsc-b">
        <div className="sv-dsc-nm"><h3>{p.title}</h3><button type="button" className="sv-shr-b" aria-label="Share to team or WhatsApp" title="Share to team DM or WhatsApp" onClick={onShare} data-testid="dcs-share"><ShareGlyph /></button></div>
        <p className="sv-dsc-cp">{p.description ?? ''}</p>
        <div className="sv-dsc-m">
          <span><Ico n="tag" s={14} /> {p.price > 0 ? <>from <b data-testid="dcs-price">{rupees(p.price)}</b></> : <b data-testid="dcs-price">Free</b>}</span>
          {sizes === null ? null : <span><Ico n="ruler" s={14} /> <b data-testid="dcs-sizes">{sizes}</b></span>}
        </div>
        <label className="sv-dsc-f"><span>Make for</span>
          <select value={makeFor} onChange={(e) => onMakeFor(e.currentTarget.value)} disabled={productions === null} data-testid="dcs-make-for">
            <option value="">{productions === null ? 'Productions could not be read' : 'General design'}</option>
            {(productions ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <button type="button" className="sv-dsc-go" onClick={onStart} disabled={!ready} data-testid="dcs-start"
          title={ready ? undefined : 'CostumeAI Studio has not listed what this can be customised with yet.'}>
          <Ico n="edit" s={15} w={2} /> Start customization
        </button>
      </div>
    </article>
  );
}

/* ── Saved (his `favHTML`) ── */

function SavedView({ saves, products, productions, makeFor, onMakeFor, onFav, onStart, onBrowse, onShare, onRemoved }: {
  saves: Save[] | null | 'unread'; products: Product[]; productions: Production[] | null; makeFor: Readonly<Record<string, string>>;
  onMakeFor: (id: string, v: string) => void; onFav: (id: string) => void; onStart: (p: Product) => void; onBrowse: () => void;
  onShare: (p: Product) => void; onRemoved: () => void;
}): React.ReactElement {
  if (saves === null) return <p className="sv-mm-e" aria-busy="true">Reading what you saved…</p>;
  if (saves === 'unread') return <p className="sv-mm-e" role="alert" data-testid="dcs-saved-unread">What you saved could not be read just now.</p>;
  if (saves.length === 0) {
    return (
      <div className="sv-mm-e" data-testid="dcs-saved-empty">
        <b>Nothing saved yet.</b><span>Tap the heart on any garment to save it into a folder.</span>
        <button type="button" className="sv-mmb sv-dk" onClick={onBrowse}>Browse products</button>
      </div>
    );
  }
  const folders = [...new Set(saves.map((s) => s.folder))];
  return (
    <>
      {folders.map((f) => {
        const here = saves.filter((s) => s.folder === f);
        return (
          <section className="sv-dsfs" key={f} data-folder={f} data-testid="dcs-folder">
            <h3><Ico n="heart" s={16} w={2} /> {f} <small>{here.length}</small></h3>
            <div className="sv-dsg">
              {here.map((s) => {
                const p = products.find((x) => x.id === s.refId);
                return p !== undefined ? (
                  <ShopCard key={s.refId} p={p} productions={productions} makeFor={makeFor[p.id] ?? ''} onMakeFor={(v) => onMakeFor(p.id, v)}
                    onFav={() => onFav(p.id)} onStart={() => onStart(p)} onShare={() => onShare(p)} />
                ) : (
                  <article className="sv-dsc sv-my" key={s.refId} data-product={s.refId} data-testid="dcs-card-gone">
                    <div className="sv-dsc-b"><h3>{s.title}</h3><p>No longer in the shop.</p>
                      <div className="sv-dsc-a">
                        <button type="button" className="sv-mmb sv-ghost" onClick={async () => {
                          const r = await api('DELETE', `library/saves/design_product/${s.refId}`);
                          if (!r.ok) { say(r.error); return; }
                          say('Removed from saved'); onRemoved();
                        }}><Ico n="trash" s={13} /> Remove</button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

/* ── My designs (his `myCard`) ── */

function MyDesigns({ designs, productOf, fileUrl, onBrowse, onOpen, onPin, onDelete }: {
  designs: SavedDesign[] | null | 'unread'; productOf: (id: string | null) => Product | undefined; fileUrl: (id: string) => string | null;
  onBrowse: () => void; onOpen: (s: SavedDesign) => void; onPin: (id: string) => void; onDelete: (s: SavedDesign) => Promise<void>;
}): React.ReactElement {
  if (designs === null) return <p className="sv-mm-e" aria-busy="true">Reading your designs…</p>;
  if (designs === 'unread') return <p className="sv-mm-e" role="alert" data-testid="dcs-my-unread">Your designs could not be read just now.</p>;
  if (designs.length === 0) {
    return (
      <div className="sv-mm-e" data-testid="dcs-my-empty">
        <b>No designs yet.</b><span>Start customizing a product and save it. It shows up here.</span>
        <button type="button" className="sv-mmb sv-dk" onClick={onBrowse}>Browse products</button>
      </div>
    );
  }
  return (
    <div className="sv-dsg" data-testid="dcs-my">
      {designs.map((d) => {
        const p = productOf(d.productId);
        return (
          <article className="sv-dsc sv-my" key={d.id} data-design={d.id} data-testid="dcs-design">
            <div className="sv-dsc-i" style={{ background: 'linear-gradient(150deg,#eef0f3,#d9dee6)' }}>
              <Garment look={{ img: picture(p), garmentHex: d.garmentHex, fabric: d.fabric, pattern: d.pattern === null || d.patternHex === null ? null : { k: d.pattern, c: d.patternHex }, items: d.items.front }}
                side="front" fileUrl={fileUrl} title={d.name} />
            </div>
            <div className="sv-dsc-b">
              <h3>{d.name}</h3>
              <p>{d.productTitle} · {p === undefined ? 'no longer in the shop' : p.price > 0 ? `from ${rupees(p.price)} per piece` : 'free'}</p>
              <div className="sv-dsc-t">
                {d.madeFor === 'character' ? <span className="sv-c">{d.characterName === null ? 'For a character no longer in the cast' : `For ${d.characterName}`}</span> : null}
                {d.projectTitle === null ? null : <span>{d.projectTitle}</span>}
                {d.scene === null ? null : <span>{d.scene}</span>}
              </div>
              <div className="sv-dsc-a">
                <button type="button" className="sv-mmb sv-dk" onClick={() => onOpen(d)} disabled={p === undefined} data-testid="dcs-open"
                  title={p === undefined ? 'Its product is no longer in the shop, so it cannot be opened in the studio.' : undefined}><Ico n="edit" s={13} /> Open</button>
                <button type="button" className="sv-mmb" disabled title="Not connected yet: Movie Merchandise keeps its own garments per production."
                  data-testid="dcs-ship"><Ico n="ship" s={13} /> Ship to merchandise</button>
                <button type="button" className="sv-mmb" onClick={() => onPin(d.id)} disabled={p === undefined} data-testid="dcs-pin"><Ico n="pin" s={13} /> To mood board</button>
                <button type="button" className="sv-mmb sv-ghost" aria-label={`Delete ${d.name}`} onClick={() => { void onDelete(d); }} data-testid="dcs-delete"><Ico n="trash" s={13} /></button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ── the heart's dialog (his `favDialog`) ── */

function FavDialog({ product, saves, onClose, onDone }: { product: Product | undefined; saves: Save[]; onClose: () => void; onDone: () => void }): React.ReactElement | null {
  const current = product === undefined ? null : saves.find((s) => s.refId === product.id)?.folder ?? null;
  const folders = [...new Set(saves.map((s) => s.folder))];
  const all = folders.length === 0 ? ['Favourites'] : folders;
  const [choice, setChoice] = useState<string>(current ?? all[0] ?? 'Favourites');
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (product === undefined) return null;
  const save = async (): Promise<void> => {
    const typed = fresh.trim();
    const folder = typed === '' ? choice : (all.find((f) => f.toLowerCase() === typed.toLowerCase()) ?? typed);
    setBusy(true);
    const r = await api('POST', 'library/saves', { kind: 'design_product', refId: product.id, folder });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    say(`Saved to ${folder}`);
    onDone();
  };
  const remove = async (): Promise<void> => {
    setBusy(true);
    const r = await api('DELETE', `library/saves/design_product/${product.id}`);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    say('Removed from saved');
    onDone();
  };
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="dcs-fav-dialog">
      <div className="sv-mbmo-c sv-dsmo" role="dialog" aria-label="Save to a folder">
        <h4 style={{ margin: '0 0 4px' }}>Save to a folder</h4>
        <p className="sv-dsm">{product.title}</p>
        <div className="sv-dsfv">
          {all.map((f) => (
            <label className="sv-ck" key={f} data-folder={f}>
              <input type="radio" name="fvf" checked={choice === f && fresh.trim() === ''} onChange={() => { setChoice(f); setFresh(''); }} /> {f}{' '}
              <small style={{ color: '#9a9a9a' }}>· {saves.filter((s) => s.folder === f).length} saved</small>
            </label>
          ))}
        </div>
        <label>Or create a new folder<input placeholder="e.g. Winter scenes, Lead actress" maxLength={40} value={fresh} onChange={(e) => setFresh(e.currentTarget.value)} data-testid="dcs-new-folder" /></label>
        {error === null ? null : <p className="sv-mk-err" role="alert">{error}</p>}
        <div className="sv-dsmo-f sv-mbp-r">
          {current !== null ? <button type="button" className="sv-mmb sv-ghost" onClick={() => { void remove(); }} disabled={busy} data-testid="dcs-unfav">Remove</button> : null}
          <button type="button" className="sv-mmb" onClick={onClose}>Cancel</button>
          <button type="button" className="sv-mmb sv-dk" onClick={() => { void save(); }} disabled={busy} data-testid="dcs-fav-save">Save</button>
        </div>
      </div>
    </div>
  );
}

/* ── the studio (his `studioHTML`, `panelHTML`) ── */

function Studio({ draft, product, products, productions, side, tool, selId, undo, qty, zoom, fileUrl, set, pushUndo, setSide, setTool, setSelId, setQty, setZoom, onUndo, onBack, onSave, onShare }: {
  draft: Draft; product: Product; products: Product[]; productions: Production[] | null; side: Side; tool: Tool; selId: number | null;
  undo: readonly Draft[]; qty: number; zoom: number; fileUrl: (id: string) => string | null;
  set: (next: Draft, snap?: boolean) => void; pushUndo: (before: Draft) => void; setSide: (s: Side) => void; setTool: (t: Tool) => void; setSelId: (id: number | null) => void;
  setQty: (n: number) => void; setZoom: (z: number) => void; onUndo: () => void; onBack: () => void; onSave: () => void; onShare: () => void;
}): React.ReactElement {
  const [txt, setTxt] = useState('');
  const [font, setFont] = useState<FontKey>('serif');
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number; moved: boolean; before: Draft } | null>(null);
  const items = draft.items[side];
  const sel = items.find((x) => x.id === selId) ?? null;
  const look = { img: picture(product), garmentHex: draft.garmentHex, fabric: draft.fabric, pattern: draft.pattern, items };

  const withItems = (next: PlacedItem[], s: Side = side): Draft => ({ ...draft, items: { ...draft.items, [s]: next } });
  const add = (o: Omit<PlacedItem, 'id' | 'x' | 'y' | 's' | 'r'> & { s?: number }): void => {
    const id = nextId(draft.items);
    set(withItems([...items, { x: DROP.x, y: DROP.y, s: 1.1, r: 0, ...o, id }]));
    setSelId(id);
  };
  const change = (patch: Partial<PlacedItem>, snap = true): void => {
    if (sel === null) return;
    set(withItems(items.map((x) => (x.id === sel.id ? { ...x, ...patch } : x))), snap);
  };
  const remove = (): void => { if (sel === null) return; set(withItems(items.filter((x) => x.id !== sel.id))); setSelId(null); };

  // The stage's point under the pointer, in his 200-unit coordinates (the zoom is a CSS scale, which the CTM includes).
  const point = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const svg = stage.current?.querySelector('svg');
    const m = svg?.getScreenCTM();
    if (svg === undefined || svg === null || m === null || m === undefined) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const onItemDown = (e: React.PointerEvent<SVGGElement>, id: number): void => {
    e.preventDefault(); e.stopPropagation();
    const it = items.find((x) => x.id === id);
    const p = point(e);
    setSelId(id);
    if (it === undefined || p === null) return;
    drag.current = { id, dx: p.x - it.x, dy: p.y - it.y, moved: false, before: copy(draft) };
    (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent): void => {
    const d = drag.current;
    if (d === null) return;
    const p = point(e);
    if (p === null) return;
    const x = Math.max(-60, Math.min(260, Math.round((p.x - d.dx) * 10) / 10));
    const y = Math.max(-60, Math.min(260, Math.round((p.y - d.dy) * 10) / 10));
    d.moved = true;
    set(withItems(items.map((it) => (it.id === d.id ? { ...it, x, y } : it))), false);
  };
  const onUp = (): void => {
    const d = drag.current;
    drag.current = null;
    // One undo step for the whole drag: the design as it was when the item was picked up (his `snap` on pointerdown).
    if (d !== null && d.moved) pushUndo(d.before);
  };

  // His wheel resizes the selected item; React's wheel listener is passive, so this one is added by hand.
  useEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    const onWheel = (e: WheelEvent): void => {
      if (sel === null) return;
      e.preventDefault();
      change({ s: Math.max(0.3, Math.min(3, Math.round(sel.s * (e.deltaY < 0 ? 1.06 : 0.94) * 100) / 100)) }, false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  // Delete or Backspace takes out the selected item, unless a field has the keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel !== null && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement | null)?.tagName ?? '')) remove();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const upload = async (f: File): Promise<void> => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { say('Upload a PNG, JPG or WebP picture.'); return; }
    setBusy(true);
    const ar = await new Promise<number>((resolve) => {
      const url = URL.createObjectURL(f);
      const im = new Image();
      im.onload = () => { resolve(im.naturalWidth > 0 ? Math.min(10, im.naturalHeight / im.naturalWidth) : 1); URL.revokeObjectURL(url); };
      im.onerror = () => { resolve(1); URL.revokeObjectURL(url); };
      im.src = url;
    });
    const r = await uploadFile(f, { kind: 'picture' });
    setBusy(false);
    if (!r.ok) { say(r.error); return; }
    add({ k: 'img', file: r.file.id, ar: Math.round(ar * 1000) / 1000, m: 'print', s: 1.4 });
  };

  const q = quote(product.price, qty, product.minPieces);
  const projectTitle = productions?.find((p) => p.id === draft.projectId)?.title ?? null;
  const characterName = productions?.find((p) => p.id === draft.projectId)?.characters.find((c) => c.id === draft.characterId)?.name ?? null;
  const tags = [projectTitle, draft.scene, draft.madeFor === 'character' && characterName !== null ? `Character ${characterName}` : null].filter((x): x is string => x !== null && x !== '');
  const emb = offers(product, 'Embroidery');
  const printable = offers(product, 'Print');

  const panel = (): React.ReactElement => {
    if (tool === 'garment') {
      return (
        <><h4>Garment</h4>
          <div className="sv-dsp-g">
            {products.filter((p) => picture(p) !== null || p.id === draft.productId).map((p) => (
              <button type="button" key={p.id} className={draft.productId === p.id ? 'sv-on' : ''} data-gar={p.id}
                onClick={() => { set({ ...draft, productId: p.id, fabric: (p.fabrics ?? []).includes(draft.fabric ?? '') ? draft.fabric : null }); if (!toolOpen(p, tool)) setTool('garment'); }}>
                <Garment look={{ img: picture(p), garmentHex: draft.garmentHex, fabric: null, pattern: null, items: [] }} side="front" fileUrl={() => null} title={p.title} />
                <span>{p.title}</span>
              </button>
            ))}
          </div>
        </>
      );
    }
    if (tool === 'fabric') {
      return (
        <><h4>Fabric</h4>
          <p className="sv-dsm">The workshop prices a change of fabric when you order.</p>
          <div className="sv-dsp-l">
            <button type="button" className={draft.fabric === null ? 'sv-on' : ''} onClick={() => set({ ...draft, fabric: null })} data-fab=""><b>As it comes</b><small>Pictured</small></button>
            {(product.fabrics ?? []).map((f) => (
              <button type="button" key={f} className={draft.fabric === f ? 'sv-on' : ''} onClick={() => set({ ...draft, fabric: f })} data-fab={f}><b>{f}</b></button>
            ))}
          </div>
          {(product.fabrics ?? []).length === 0 ? <p className="sv-dsm">No fabrics are listed for this product yet.</p> : null}
        </>
      );
    }
    if (tool === 'color') {
      return (
        <><h4>Garment colour</h4>
          <div className="sv-dsp-c">
            {COLOURS.map((c) => (
              <button type="button" key={c} className={(draft.garmentHex ?? '#ffffff') === c ? 'sv-on' : ''} style={{ background: c }} aria-label={`Colour ${c}`} data-col={c}
                onClick={() => set({ ...draft, garmentHex: c === '#ffffff' ? null : c })} />
            ))}
          </div>
          <label className="sv-dsp-r">Custom colour<input type="color" value={draft.garmentHex ?? '#ffffff'} onChange={(e) => set({ ...draft, garmentHex: e.currentTarget.value === '#ffffff' ? null : e.currentTarget.value.toLowerCase() })} data-testid="dcs-colour-custom" /></label>
        </>
      );
    }
    if (tool === 'print') {
      return (
        <><h4>All-over prints</h4>
          <div className="sv-dsp-p">
            {PATTERN_KEYS.map((k) => (
              <button type="button" key={k} className={draft.pattern?.k === k ? 'sv-on' : ''} aria-label={`${k} print`} data-pat={k}
                onClick={() => set({ ...draft, pattern: { k, c: draft.pattern?.c ?? '#1b3a5c' } })}>
                <svg viewBox="0 0 48 48"><defs><pattern id={`pp${k}`} width={12} height={12} patternUnits="userSpaceOnUse"><PatternTile k={k} c="#1b3a5c" /></pattern></defs><rect width={48} height={48} fill="#f3ead6" /><rect width={48} height={48} fill={`url(#pp${k})`} /></svg>
              </button>
            ))}
            <button type="button" className="sv-none" aria-label="No all-over print" data-pat="" onClick={() => set({ ...draft, pattern: null })}><Ico n="x" s={16} /></button>
          </div>
          {draft.pattern === null ? null : (
            <label className="sv-dsp-r">Print colour<input type="color" value={draft.pattern.c} onChange={(e) => { const pat = draft.pattern; if (pat !== null) set({ ...draft, pattern: { k: pat.k, c: e.currentTarget.value.toLowerCase() } }); }} /></label>
          )}
          <h4>Artwork</h4>
          <div className="sv-dsp-p">
            {ART_KEYS.map((k) => (
              <button type="button" key={k} aria-label={`${k} artwork`} data-art={k} onClick={() => add({ k: 'art', a: k, m: 'print', c: '#e2703a' })}>
                <svg viewBox="-20 -20 40 40"><Art a={k} c="#e2703a" /></svg>
              </button>
            ))}
          </div>
          <label className="sv-dsb" style={{ cursor: 'pointer' }}><Ico n="up" s={14} /> {busy ? 'Uploading…' : 'Upload your artwork'}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-testid="dcs-upload"
              onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f !== undefined) void upload(f); }} />
          </label>
        </>
      );
    }
    if (tool === 'text') {
      const addText = (): void => { const t = txt.trim().slice(0, 30); if (t === '') return; add({ k: 'text', t, f: font, m: 'print', c: '#1b3a5c' }); setTxt(''); };
      return (
        <><h4>Text</h4>
          <input className="sv-dsi" placeholder="Type text, press Enter" maxLength={30} value={txt} onChange={(e) => setTxt(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addText(); } }} data-testid="dcs-text" />
          <div className="sv-dsp-l">
            {FONT_KEYS.map((k) => (
              <button type="button" key={k} className={font === k ? 'sv-on' : ''} data-font={k}
                onClick={() => { setFont(k); if (sel !== null && sel.k === 'text') change({ f: k }); }}>
                <b style={{ fontFamily: FONTS[k].family }}>Costume AI</b><small>{FONTS[k].label}</small>
              </button>
            ))}
          </div>
          <button type="button" className="sv-dsb" onClick={addText} data-testid="dcs-add-text"><Ico n="plus" s={14} /> Add text</button>
        </>
      );
    }
    if (tool === 'emb') {
      return (
        <><h4>Embroidery</h4>
          <p className="sv-dsm">Stitched look. The workshop prices each placement when you order.</p>
          <div className="sv-dsp-p">
            {EMB_KEYS.map((k: ArtKey) => (
              <button type="button" key={k} aria-label={`${k} embroidery`} data-embart={k} onClick={() => add({ k: 'art', a: k, m: 'emb', c: '#e0b45a' })}>
                <svg viewBox="-20 -20 40 40"><g stroke="#0006" strokeWidth={0.6} strokeDasharray="1.4 1"><Art a={k} c="#e0b45a" /></g></svg>
              </button>
            ))}
          </div>
          <button type="button" className="sv-dsb" disabled={!offers(product, 'Text')} data-testid="dcs-emb-text"
            onClick={() => {
              const t = txt.trim().slice(0, 30);
              if (t === '') { say('Type the text in the Text tab first.'); setTool('text'); return; }
              add({ k: 'text', t, f: font, m: 'emb', c: '#e0b45a' }); setTxt('');
            }}><Ico n="text" s={14} /> Embroider the text from the Text tab</button>
        </>
      );
    }
    if (sel === null) return <><h4>Edit</h4><p className="sv-dsm">Click an item on the garment to edit it. You can drag it, or use the controls here.</p></>;
    return (
      <><h4>Edit item</h4>
        <label className="sv-dsr">Size<input type="range" min={0.3} max={3} step={0.05} value={sel.s} onChange={(e) => change({ s: Number(e.currentTarget.value) }, false)} data-testid="dcs-size" /></label>
        <label className="sv-dsr">Rotate<input type="range" min={-180} max={180} step={1} value={sel.r} onChange={(e) => change({ r: Number(e.currentTarget.value) }, false)} data-testid="dcs-rotate" /></label>
        {sel.k !== 'img' ? <label className="sv-dsr">Colour<input type="color" value={sel.c ?? '#111111'} onChange={(e) => change({ c: e.currentTarget.value.toLowerCase() }, false)} /></label> : null}
        <div className="sv-dsp-sg">
          <button type="button" className={sel.m !== 'emb' ? 'sv-on' : ''} disabled={!printable && sel.k !== 'text'} onClick={() => change({ m: 'print' })}>Print</button>
          <button type="button" className={sel.m === 'emb' ? 'sv-on' : ''} disabled={!emb || sel.k === 'img'} onClick={() => change({ m: 'emb' })}>Embroidery</button>
        </div>
        <div className="sv-dsp-sg">
          <button type="button" onClick={() => { const id = nextId(draft.items); set(withItems([...items, { ...sel, id, x: sel.x + 8, y: sel.y + 8 }])); setSelId(id); }}><Ico n="copy" s={13} /> Duplicate</button>
          <button type="button" onClick={() => {
            const o: Side = side === 'front' ? 'back' : 'front';
            set({ ...draft, items: { ...draft.items, [side]: items.filter((x) => x.id !== sel.id), [o]: [...draft.items[o], sel] } as Draft['items'] });
            setSide(o); setSelId(sel.id);
          }}><Ico n="front" s={13} /> To {side === 'front' ? 'back' : 'front'}</button>
          <button type="button" className="sv-red" onClick={remove} data-testid="dcs-remove-item"><Ico n="trash" s={13} /> Delete</button>
        </div>
      </>
    );
  };

  return (
    <>
      <div className="sv-ds-top">
        <button type="button" className="sv-dsb" onClick={onBack} data-testid="dcs-back"><Ico n="back" s={14} /> Shop</button>
        <input className="sv-ds-name" value={draft.name} aria-label="Design name" maxLength={120} onChange={(e) => set({ ...draft, name: e.currentTarget.value }, false)} data-testid="dcs-name" />
        <div className="sv-ds-sides">
          <button type="button" className={side === 'front' ? 'sv-on' : ''} onClick={() => setSide('front')} data-testid="dcs-front">Front</button>
          <button type="button" className={side === 'back' ? 'sv-on' : ''} onClick={() => setSide('back')} data-testid="dcs-back-side">Back</button>
        </div>
        <span style={{ flex: 1 }} />
        <button type="button" className="sv-dsb sv-sm" onClick={onShare}><ShareGlyph s={14} /> Share</button>
        <button type="button" className="sv-dsb sv-sm" onClick={onUndo} disabled={undo.length === 0} data-testid="dcs-undo">Undo</button>
        <div className="sv-ds-z">
          <button type="button" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.6, Math.round((zoom - 0.15) * 100) / 100))}>−</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => setZoom(Math.min(2, Math.round((zoom + 0.15) * 100) / 100))}>+</button>
        </div>
        <button type="button" className="sv-dsb sv-pr" onClick={onSave} data-testid="dcs-save"><Ico n="save" s={14} /> Save design</button>
      </div>
      <div className="sv-ds-w" data-testid="dcs-studio" data-product={product.id}>
        <nav className="sv-ds-rail">
          {TOOLS.map((t) => (
            <button type="button" key={t.key} className={tool === t.key ? 'sv-on' : ''} onClick={() => setTool(t.key)} disabled={!toolOpen(product, t.key)}
              title={toolOpen(product, t.key) ? undefined : `${product.title} is not offered with ${t.needs === null ? '' : t.needs.toLowerCase()}.`} data-tool={t.key}>
              <Ico n={t.icon} s={18} /><span>{t.label}</span><i>›</i>
            </button>
          ))}
        </nav>
        <div className="sv-ds-pn" data-pn2>{panel()}</div>
        <div className="sv-ds-cv" ref={canvas} data-cv onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onPointerDown={(e) => { if (!(e.target as Element).closest('[data-it]')) setSelId(null); }}>
          <div className="sv-ds-st" style={{ transform: `scale(${zoom})` }} ref={stage} data-stage>
            <Garment look={look} side={side} fileUrl={fileUrl} selected={selId} onItemDown={onItemDown} title={draft.name} />
          </div>
          {items.length === 0 && draft.pattern === null ? <div className="sv-ds-hint">Choose a print, artwork or text from the left. Drag items to place them.</div> : null}
        </div>
        <div className="sv-ds-in">
          <h4>{product.title}</h4>
          <dl>
            <div><dt>Fabric</dt><dd data-testid="dcs-fabric">{draft.fabric ?? 'As it comes'}</dd></div>
            <div><dt>Items</dt><dd data-testid="dcs-items">{draft.items.front.length} front · {draft.items.back.length} back</dd></div>
            <div><dt>Per piece</dt><dd className="sv-pr">{product.price > 0 ? `from ${rupees(product.price)}` : 'Free'}</dd></div>
          </dl>
          <label className="sv-dsr">Quantity<input type="number" min={product.minPieces ?? 1} value={Math.max(qty, product.minPieces ?? 1)}
            onChange={(e) => setQty(Math.max(1, Number(e.currentTarget.value) || 1))} data-testid="dcs-qty" /></label>
          <dl>
            <div><dt>Subtotal</dt><dd data-testid="dcs-subtotal">{product.price > 0 ? `from ${rupees(q.subtotal)}` : '—'}</dd></div>
            <div><dt>GST {Math.round(q.rate * 100)}%</dt><dd data-testid="dcs-gst">{product.price > 0 ? `from ${rupees(q.gst)}` : '—'}</dd></div>
          </dl>
          <p className="sv-dsm">{product.minPieces === null ? '' : `Minimum ${product.minPieces} for this product. `}Prices are the product’s, before customisation: the workshop quotes prints, embroidery and fabric changes.</p>
          <h4 style={{ marginTop: 14 }}>Tagged for</h4>
          <p className="sv-dsm" data-testid="dcs-tags">{tags.length > 0 ? tags.join(' · ') : 'Nothing yet. Add tags when you save.'}</p>
        </div>
      </div>
    </>
  );
}

/* ── Save this design (his `saveModal`) ── */

function SaveDialog({ draft, product, productions, fileUrl, onClose, onSaved }: {
  draft: Draft; product: Product; productions: Production[] | null; fileUrl: (id: string) => string | null;
  onClose: () => void; onSaved: (saved: SavedDesign, note: string) => Promise<void>;
}): React.ReactElement {
  const [name, setName] = useState(draft.name);
  const [madeFor, setMadeFor] = useState(draft.madeFor);
  const [projectId, setProjectId] = useState(draft.projectId ?? '');
  const [characterId, setCharacterId] = useState(draft.characterId ?? '');
  const [scene, setScene] = useState(draft.scene ?? '');
  const [pin, setPin] = useState(false);
  const [boards, setBoards] = useState<Board[] | null | 'unread'>(null);
  const [board, setBoard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cast = productions?.find((p) => p.id === projectId)?.characters ?? [];
  const front = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pin || boards !== null) return;
    void api<{ boards: Board[] }>('GET', 'reference-boards').then((r) => setBoards(r.ok ? r.value.boards.map((b) => ({ id: b.id, name: b.name })) : 'unread'));
  }, [pin, boards]);
  const save = async (): Promise<void> => {
    if (madeFor === 'character' && characterId === '') { setError('Choose the character it is made for.'); return; }
    setBusy(true); setError(null);
    const next: Draft = { ...draft, name: name.trim() === '' ? draft.name : name, madeFor, projectId: projectId === '' ? null : projectId,
      characterId: madeFor === 'character' && characterId !== '' ? characterId : null, scene: scene.trim() === '' ? null : scene };
    const r = draft.id === null
      ? await api<{ design: SavedDesign }>('POST', 'customize/designs', toBody(next))
      : await api<{ design: SavedDesign }>('PUT', `customize/designs/${draft.id}`, toBody(next));
    if (!r.ok) { setBusy(false); setError(r.error); return; }
    const notes = ['Design saved'];
    if (pin) {
      const svg = front.current?.querySelector('svg');
      const pinned = svg === null || svg === undefined ? { ok: false as const, error: 'The picture could not be drawn.' } : await pinToBoard(svg, board, r.value.design.name);
      notes.push(pinned.ok ? `pinned to “${pinned.board}”` : `not pinned: ${pinned.error}`);
    }
    setBusy(false);
    await onSaved(r.value.design, notes.join(', '));
  };
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="dcs-save-dialog">
      <div className="sv-mbmo-c sv-dsmo" role="dialog" aria-label="Save this design">
        <h3>Save this design</h3>
        <label>Design name<input value={name} maxLength={120} onChange={(e) => setName(e.currentTarget.value)} data-testid="dcs-save-name" /></label>
        <div className="sv-dsp-sg sv-wide">
          <button type="button" className={madeFor === 'character' ? 'sv-on' : ''} onClick={() => setMadeFor('character')} data-testid="dcs-made-character">Made for a character</button>
          <button type="button" className={madeFor !== 'character' ? 'sv-on' : ''} onClick={() => setMadeFor('general')} data-testid="dcs-made-general">General design</button>
        </div>
        {madeFor === 'character' ? (
          <label>Character
            <select value={characterId} onChange={(e) => setCharacterId(e.currentTarget.value)} data-testid="dcs-save-character">
              <option value="">{projectId === '' ? 'Choose a production first' : cast.length === 0 ? 'No characters in this production yet' : 'Choose…'}</option>
              {cast.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        ) : null}
        <label>Movie / project
          <select value={projectId} onChange={(e) => { setProjectId(e.currentTarget.value); setCharacterId(''); }} disabled={productions === null} data-testid="dcs-save-project">
            <option value="">{productions === null ? 'Productions could not be read' : 'No project'}</option>
            {(productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <label>Scene<input placeholder="e.g. Sc 12, frozen lake" maxLength={120} value={scene} onChange={(e) => setScene(e.currentTarget.value)} data-testid="dcs-save-scene" /></label>
        <label className="sv-ck" title="Not connected yet: Movie Merchandise keeps its own garments per production."><input type="checkbox" disabled /> Ship to the movie merchandise shop <small>(not connected yet)</small></label>
        <label className="sv-ck"><input type="checkbox" checked={pin} onChange={(e) => setPin(e.currentTarget.checked)} data-testid="dcs-save-pin" /> Ship to a Pinterest mood board</label>
        {pin ? (
          <label>Board
            <select value={board} onChange={(e) => setBoard(e.currentTarget.value)} disabled={boards === null || boards === 'unread'} data-testid="dcs-save-board">
              {boards === 'unread' ? <option value="">Your boards could not be read</option> : null}
              {Array.isArray(boards) ? boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>) : null}
              <option value="">New board “Designs”</option>
            </select>
          </label>
        ) : null}
        {error === null ? null : <p className="sv-mk-err" role="alert" data-testid="dcs-save-error">{error}</p>}
        <div className="sv-mbp-r">
          <button type="button" className="sv-mmb sv-dk" onClick={() => { void save(); }} disabled={busy} data-testid="dcs-save-confirm"><Ico n="save" s={13} /> Save design</button>
          <button type="button" className="sv-mmb" onClick={onClose}>Cancel</button>
        </div>
        {/* The picture a pin carries: the front, drawn off screen as it is saved. */}
        <div ref={front} className="sv-dcs-offscreen" aria-hidden="true">
          <Garment look={{ img: picture(product), garmentHex: draft.garmentHex, fabric: draft.fabric, pattern: draft.pattern, items: draft.items.front }} side="front" fileUrl={fileUrl} />
        </div>
      </div>
    </div>
  );
}

/* ── To mood board (his `shipFromList` … `shipMB`) ── */

function PinDialog({ design, productOf, fileUrl, onClose }: {
  design: SavedDesign | undefined; productOf: (id: string | null) => Product | undefined; fileUrl: (id: string) => string | null; onClose: () => void;
}): React.ReactElement | null {
  const [boards, setBoards] = useState<Board[] | null | 'unread'>(null);
  const [board, setBoard] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const front = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void api<{ boards: Board[] }>('GET', 'reference-boards').then((r) => {
      const list = r.ok ? r.value.boards.map((b) => ({ id: b.id, name: b.name })) : 'unread';
      setBoards(list);
      if (Array.isArray(list)) setBoard(list[0]?.id ?? '');
    });
  }, []);
  const look = useMemo(() => (design === undefined ? null : {
    img: picture(productOf(design.productId)), garmentHex: design.garmentHex, fabric: design.fabric,
    pattern: design.pattern === null || design.patternHex === null ? null : { k: design.pattern as PatternKey, c: design.patternHex }, items: design.items.front,
  }), [design, productOf]);
  if (design === undefined || look === null) return null;
  const pinIt = async (): Promise<void> => {
    const svg = front.current?.querySelector('svg');
    if (svg === null || svg === undefined) return;
    setBusy(true); setError(null);
    const r = await pinToBoard(svg, board, design.name);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    say(`Pinned to “${r.board}”`);
    onClose();
  };
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="dcs-pin-dialog">
      <div className="sv-mbmo-c sv-dsmo" role="dialog" aria-label="Pin to a mood board">
        <h3>Pin to a mood board</h3>
        <label>Board
          <select value={board} onChange={(e) => setBoard(e.currentTarget.value)} disabled={boards === null} data-testid="dcs-pin-board">
            {boards === 'unread' ? <option value="">Your boards could not be read</option> : null}
            {Array.isArray(boards) ? boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>) : null}
            <option value="">New board “Designs”</option>
          </select>
        </label>
        {error === null ? null : <p className="sv-mk-err" role="alert">{error}</p>}
        <div className="sv-mbp-r">
          <button type="button" className="sv-mmb sv-dk" onClick={() => { void pinIt(); }} disabled={busy || boards === null} data-testid="dcs-pin-confirm">{busy ? 'Pinning…' : 'Pin design'}</button>
          <button type="button" className="sv-mmb" onClick={onClose}>Cancel</button>
        </div>
        <div ref={front} className="sv-dcs-offscreen" aria-hidden="true"><Garment look={look} side="front" fileUrl={fileUrl} /></div>
      </div>
    </div>
  );
}

/**
 * The design's front as a picture, pinned to a reference board: every picture in the drawing is read and written into
 * it, the drawing is painted onto a canvas, and the PNG is uploaded as the studio's own picture and pinned (POST
 * /api/reference-boards/<id>/items). No board chosen makes one called "Designs", as his "New board “Designs”" does.
 */
async function pinToBoard(svg: SVGSVGElement, boardId: string, caption: string): Promise<{ ok: true; board: string } | { ok: false; error: string }> {
  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', '800'); clone.setAttribute('height', '800');
    for (const im of [...clone.querySelectorAll('image')]) {
      const href = im.getAttribute('href');
      if (href === null || href.startsWith('data:')) continue;
      const blob = await (await fetch(href, { mode: 'cors' })).blob();
      const data = await new Promise<string>((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(new Error('unreadable')); fr.readAsDataURL(blob); });
      im.setAttribute('href', data);
    }
    const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('undrawable')); i.src = src; });
    const c = document.createElement('canvas');
    c.width = 800; c.height = 800;
    const g = c.getContext('2d');
    if (g === null) return { ok: false, error: 'This browser cannot draw the picture.' };
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 800, 800);
    g.drawImage(img, 0, 0, 800, 800);
    const png = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, 'image/png'));
    if (png === null) return { ok: false, error: 'The picture could not be made.' };
    const up = await uploadFile(new File([png], `${caption.replace(/[^\w -]+/g, '').slice(0, 60) || 'design'}.png`, { type: 'image/png' }), { kind: 'picture' });
    if (!up.ok) return { ok: false, error: up.error };
    let id = boardId;
    let name = 'Designs';
    if (id === '') {
      const made = await api<{ id: string }>('POST', 'reference-boards', { name: 'Designs' });
      if (!made.ok) return { ok: false, error: made.error };
      id = made.value.id;
    } else {
      const all = await api<{ boards: Board[] }>('GET', 'reference-boards');
      name = all.ok ? all.value.boards.find((b) => b.id === id)?.name ?? 'your board' : 'your board';
    }
    const pinned = await api('POST', `reference-boards/${id}/items`, { kind: 'image', fileId: up.file.id, caption: caption.slice(0, 200), category: 'costume' });
    return pinned.ok ? { ok: true, board: name } : { ok: false, error: pinned.error };
  } catch {
    return { ok: false, error: 'The picture could not be read to pin it.' };
  }
}
