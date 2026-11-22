'use client';

/**
 * THE CATALOGUE TAB (preview25 `tpCatalogue`, design line 16177; Update 3,
 * Prompt 3b): the workshop's own work, each piece with what it was made for,
 * its consumption, what it cost and what it was charged — each row only when
 * someone recorded it. Category tags and filter chips count the pieces on this
 * page; nothing is a figure the page did not read.
 *
 * "Download catalogue PDF" is a print route, A4, like every printed sheet here.
 *
 * The same screen is the workshop's own "My Gallery" on its desk (Prompt 4b,
 * preview25 `galleryHTML`): there it reads and writes through the desk's
 * routes, and a piece it adds is the workshop's (0117).
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { DESK, uploadToDesk } from '../lib/desk';
import { money } from '../lib/money';
import { categoryTone, pieceAuthor, type Catalogue, type CataloguePiece } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { Monogram } from './Monogram';
import { hrefFor } from '../lib/entities';

type Phase = 'loading' | 'ready' | 'failed';

/** The design's placeholder suggestions — free text, not a vocabulary. */
const MADE_FOR = ['Movie', 'Web series', 'Ad film', 'Wedding', 'Event', 'Personal order'] as const;

/** Rupees as typed to minor units, or null when blank; NaN when it is not a number. */
function toMinor(v: string): number | null {
  const t = v.trim().replace(/,/g, '');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : Number.NaN;
}

export function CategoryTag({ tag }: { tag: string }): React.ReactElement {
  return <span className="tcat__tag" style={{ '--c': categoryTone(tag) } as React.CSSProperties}>{tag}</span>;
}

function PieceCard({ piece, onOpen }: { piece: CataloguePiece; onOpen: (id: string) => void }): React.ReactElement {
  const madeFor = [piece.madeFor, piece.madeForName].filter((x): x is string => x !== null).join(' · ');
  return (
    <article className="tcat__card" data-testid="catalogue-piece" data-piece={piece.id}>
      <button type="button" className="tcat__img tcat__open" data-testid="catalogue-piece-open" data-piece={piece.id} onClick={() => onOpen(piece.id)}>
        {piece.imageUrl === null ? <Monogram name={piece.title} size="fill" /> : <img src={piece.imageUrl} alt="" />}
        <span className="visually-hidden">View {piece.title}</span>
      </button>
      <div className="tcat__card-head">
        {piece.category === null ? <span /> : <CategoryTag tag={piece.category} />}
        {piece.year === null ? null : <span className="tcat__year">{piece.year}</span>}
      </div>
      <h4 className="tcat__title">{piece.title}</h4>
      {madeFor === '' ? null : <p className="tcat__for" data-testid="piece-made-for">{madeFor}</p>}
      {piece.consumption === null && piece.costMinor === null && piece.priceMinor === null ? null : (
        <dl className="tcat__rows">
          {piece.consumption === null ? null : <div><dt>Consumption</dt><dd data-testid="piece-consumption">{piece.consumption}</dd></div>}
          {piece.costMinor === null || piece.currency === null ? null : <div><dt>Cost price</dt><dd data-testid="piece-cost">{money(piece.costMinor, piece.currency)}</dd></div>}
          {piece.priceMinor === null || piece.currency === null ? null : <div><dt>Charged</dt><dd data-testid="piece-charged">{money(piece.priceMinor, piece.currency)}</dd></div>}
        </dl>
      )}
      {piece.note === null ? null : <p className="tcat__note">{piece.note}</p>}
    </article>
  );
}

/**
 * ONE PIECE, LARGE. ← and → walk the pieces the page is showing (the category
 * chosen above), Escape or the backdrop closes it, Tab stays inside it, and the
 * page behind does not scroll. On a production's side it offers "a piece like
 * this": a new request to the workshop that names the piece — by its id, so a
 * piece renamed since is still the piece. Nothing is sent from here.
 */
function PieceLightbox({ pieces, openId, onClose, onGo, askHref, askLabel }: {
  pieces: readonly CataloguePiece[];
  openId: string;
  onClose: () => void;
  onGo: (id: string) => void;
  /** Where "a piece like this" opens a request; null on the workshop's own desk. */
  askHref: ((p: CataloguePiece) => string) | null;
  askLabel: string;
}): React.ReactElement | null {
  const at = pieces.findIndex((p) => p.id === openId);
  const piece = at < 0 ? undefined : pieces[at];
  const prev = at > 0 ? pieces[at - 1] : undefined;
  const next = at >= 0 ? pieces[at + 1] : undefined;
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => { close.current?.focus(); }, []);
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = was; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key === 'ArrowLeft' && prev !== undefined) { e.preventDefault(); onGo(prev.id); return; }
      if (e.key === 'ArrowRight' && next !== undefined) { e.preventDefault(); onGo(next.id); return; }
      if (e.key !== 'Tab' || box.current === null) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (first === undefined || last === undefined) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onGo, prev, next]);

  if (piece === undefined) return null;
  const madeFor = [piece.madeFor, piece.madeForName].filter((x): x is string => x !== null).join(' · ');
  return (
    <div className="tcat__lightbox" data-testid="piece-lightbox-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="tcat__lb" role="dialog" aria-modal="true" aria-labelledby="piece-lightbox-title"
        data-testid="piece-lightbox" data-piece={piece.id}>
        <div className="tcat__lb-img">
          {piece.imageUrl === null ? <Monogram name={piece.title} size="fill" /> : <img src={piece.imageUrl} alt={piece.title} />}
        </div>
        <div className="tcat__lb-text">
          <div className="tcat__card-head">
            {piece.category === null ? <span /> : <CategoryTag tag={piece.category} />}
            {piece.year === null ? null : <span className="tcat__year">{piece.year}</span>}
          </div>
          <h3 id="piece-lightbox-title" className="tcat__lb-title">{piece.title}</h3>
          {madeFor === '' ? null : <p className="tcat__for">{madeFor}</p>}
          {piece.consumption === null && piece.costMinor === null && piece.priceMinor === null ? null : (
            <dl className="tcat__rows">
              {piece.consumption === null ? null : <div><dt>Consumption</dt><dd>{piece.consumption}</dd></div>}
              {piece.costMinor === null || piece.currency === null ? null : <div><dt>Cost price</dt><dd>{money(piece.costMinor, piece.currency)}</dd></div>}
              {piece.priceMinor === null || piece.currency === null ? null : <div><dt>Charged</dt><dd>{money(piece.priceMinor, piece.currency)}</dd></div>}
            </dl>
          )}
          {piece.note === null ? null : <p className="tcat__note">{piece.note}</p>}
          <p className="tcat__lb-by">{pieceAuthor(piece)}</p>
          {askHref === null ? null : <Link className="button" href={askHref(piece)} data-testid="piece-ask">{askLabel}</Link>}
          <div className="tcat__lb-nav">
            <button type="button" className="button button--ghost button--sm" disabled={prev === undefined} data-testid="piece-prev"
              onClick={() => { if (prev !== undefined) onGo(prev.id); }}>← Previous</button>
            <button type="button" className="button button--ghost button--sm" disabled={next === undefined} data-testid="piece-next"
              onClick={() => { if (next !== undefined) onGo(next.id); }}>Next →</button>
          </div>
        </div>
        <button ref={close} type="button" className="tcat__lb-close" data-testid="piece-close" onClick={onClose}>
          <span aria-hidden="true">×</span><span className="visually-hidden">Close</span>
        </button>
      </div>
    </div>
  );
}

const EMPTY = { title: '', category: '', year: '', madeFor: '', madeForName: '', consumption: '', cost: '', charged: '', currency: 'INR', note: '' };

function AddPiece({ endpoint, desk, categories, onAdded }: {
  /** Where a piece is posted: the member's /work route, or the desk's gallery. */
  endpoint: string; desk: boolean; categories: readonly string[]; onAdded: () => void;
}): React.ReactElement {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY, v: string): void => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.title.trim() === '') { setError('Give the piece a title.'); return; }
    const cost = toMinor(form.cost);
    const charged = toMinor(form.charged);
    if (Number.isNaN(cost) || Number.isNaN(charged)) { setError('Cost and charged are amounts in rupees, 0 or more.'); return; }
    const year = form.year.trim() === '' ? null : Number(form.year.trim());
    if (year !== null && (!Number.isInteger(year) || year < 1800 || year > 2100)) { setError('The year is a year, e.g. 2025.'); return; }
    setBusy(true);
    try {
      let image: { sha256: string; mediaType: string; projectId?: string } | null = null;
      if (file !== null) {
        // The desk names the production its photo is stored with; the attach names it back.
        const up = desk ? await uploadToDesk(file, IMAGE_TYPES, MAX_IMAGE_BYTES) : await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        image = up;
      }
      const text = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
      const r = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim(), category: text(form.category), year: year ?? undefined, madeFor: text(form.madeFor),
          madeForName: text(form.madeForName), consumption: text(form.consumption), note: text(form.note),
          ...(cost === null ? {} : { costMinor: cost }), ...(charged === null ? {} : { priceMinor: charged }),
          ...(cost === null && charged === null ? {} : { currency: form.currency }),
          ...(image === null ? {} : image),
        }),
      });
      if (!r.ok) {
        setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${r.status}).`);
        return;
      }
      setForm(EMPTY);
      setFile(null);
      onAdded();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tsend__form" onSubmit={(e) => { void submit(e); }} data-testid="piece-form">
      <div className="tsend__grid">
        <label className="tsend__field is-wide"><span className="tsend__label">Title</span>
          <input className="phx__input" value={form.title} maxLength={120} required data-testid="piece-title"
            onChange={(e) => set('title', e.target.value)} placeholder="e.g. Officer greatcoat" /></label>
        <label className="tsend__field"><span className="tsend__label">Category</span>
          <input className="phx__input" value={form.category} maxLength={60} list="piece-categories" data-testid="piece-category"
            onChange={(e) => set('category', e.target.value)} />
          <datalist id="piece-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className="tsend__field"><span className="tsend__label">Year</span>
          <input className="phx__input" value={form.year} inputMode="numeric" maxLength={4} data-testid="piece-year"
            onChange={(e) => set('year', e.target.value)} /></label>
        <label className="tsend__field"><span className="tsend__label">Made for</span>
          <input className="phx__input" value={form.madeFor} maxLength={40} list="piece-made-for" data-testid="piece-made-for-input"
            onChange={(e) => set('madeFor', e.target.value)} placeholder="Movie, Wedding…" />
          <datalist id="piece-made-for">{MADE_FOR.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className="tsend__field"><span className="tsend__label">Its name</span>
          <input className="phx__input" value={form.madeForName} maxLength={120} data-testid="piece-made-for-name"
            onChange={(e) => set('madeForName', e.target.value)} placeholder="The production or occasion" /></label>
        <label className="tsend__field is-wide"><span className="tsend__label">Consumption</span>
          <input className="phx__input" value={form.consumption} maxLength={120} data-testid="piece-consumption-input"
            onChange={(e) => set('consumption', e.target.value)} placeholder="e.g. 6 m wool + 2 m lining" /></label>
        <label className="tsend__field"><span className="tsend__label">Cost price</span>
          <input className="phx__input" value={form.cost} inputMode="decimal" data-testid="piece-cost-input"
            onChange={(e) => set('cost', e.target.value)} placeholder="₹" /></label>
        <label className="tsend__field"><span className="tsend__label">Charged</span>
          <input className="phx__input" value={form.charged} inputMode="decimal" data-testid="piece-charged-input"
            onChange={(e) => set('charged', e.target.value)} placeholder="₹" /></label>
        <label className="tsend__field"><span className="tsend__label">Currency</span>
          <select className="phx__input" value={form.currency} data-testid="piece-currency" onChange={(e) => set('currency', e.target.value)}>
            {['INR', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
        <label className="tsend__field"><span className="tsend__label">Photo</span>
          <input type="file" accept={IMAGE_TYPES.join(',')} data-testid="piece-image"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        <label className="tsend__field is-wide"><span className="tsend__label">Notes</span>
          <input className="phx__input" value={form.note} maxLength={1000} data-testid="piece-note"
            onChange={(e) => set('note', e.target.value)} /></label>
      </div>
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="piece-error">{error}</p>}
      <div className="tsend__foot">
        <button type="submit" className="button" disabled={busy} data-testid="piece-save">{busy ? 'Saving…' : desk ? 'Add product' : 'Add piece'}</button>
      </div>
    </form>
  );
}

export function TailorCatalogue({ vendorId, vendorName, side = 'member' }: {
  vendorId: string; vendorName: string;
  /** 'workshop': the desk's My Gallery — its routes, its print, its words. */
  side?: 'member' | 'workshop';
}): React.ReactElement {
  const desk = side === 'workshop';
  const listUrl = desk ? `${DESK}/gallery` : `/api/tailors/${vendorId}/catalogue`;
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<Catalogue | null>(null);
  const [filter, setFilter] = useState<string>('All');
  const [adding, setAdding] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => { setHydrated(true); }, []);

  /** Closed, focus goes back to the piece last shown — found by its id, wherever the grid has put it. */
  const closeLightbox = useCallback((lastShown: string): void => {
    setOpenId(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="catalogue-piece-open"][data-piece="${lastShown}"]`)?.focus());
  }, []);

  const load = useCallback(async () => {
    const r = await fetch(listUrl).catch(() => null);
    if (r === null || !r.ok) { setPhase('failed'); return; }
    setData(await r.json() as Catalogue);
    setPhase('ready');
  }, [listUrl]);
  useEffect(() => { void load(); }, [load]);

  if (phase === 'failed') {
    return <section className="tsend" data-testid="tcat-failed"><p className="tsend__error" role="alert">The catalogue could not be read. This is a failed request, not an empty catalogue.</p></section>;
  }
  const products = data?.products ?? [];
  const shown = filter === 'All' ? products : products.filter((p) => (p.category ?? '').toLowerCase() === filter.toLowerCase());
  return (
    <section className="tsend" data-testid="catalogue" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">{desk ? 'My Gallery' : `${vendorName} — catalogue`}</h3>
          <p className="tsend__lede" data-testid="catalogue-summary">
            {data === null ? 'Reading the catalogue…'
              : `${data.productCount} product${data.productCount === 1 ? '' : 's'}${data.services.length === 0 ? '' : ` · ${data.services.join(', ')}`}`}
          </p>
        </div>
        <div className="tsend__actions">
          <Link href={desk ? '/tailor/gallery/print' : hrefFor('vendor', vendorId, { view: 'catalogue/print' })} className="button button--ghost" data-testid="catalogue-print">
            Download {desk ? 'PDF catalogue' : 'catalogue PDF'}
          </Link>
          <button type="button" className="button" disabled={!hydrated} data-testid="piece-add"
            aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
            {desk ? '+ Add product' : '+ Add piece'}
          </button>
        </div>
      </div>
      {data === null || data.categories.length === 0 ? null : (
        <div className="tcat__tags-row" data-testid="catalogue-categories">
          {data.categories.map((c) => <CategoryTag key={c.tag} tag={c.tag} />)}
        </div>
      )}
      {adding ? (
        <AddPiece endpoint={desk ? `${DESK}/gallery` : `/api/tailors/${vendorId}/work`} desk={desk}
          categories={(data?.categories ?? []).map((c) => c.tag)} onAdded={() => { setAdding(false); void load(); }} />
      ) : null}
      {data === null ? null : (
        <div className="tsend__chips" role="group" aria-label="Filter by category" data-testid="catalogue-filters">
          {[{ tag: 'All', count: data.productCount }, ...data.categories].map((c) => (
            <button key={c.tag} type="button" className={`tsend__chip${filter === c.tag ? ' is-on' : ''}`} aria-pressed={filter === c.tag}
              data-testid="catalogue-filter" data-filter={c.tag} onClick={() => setFilter(c.tag)}>
              {c.tag} <span className="tsend__n">{c.count}</span>
            </button>
          ))}
        </div>
      )}
      {phase === 'ready' && products.length === 0 ? (
        <p className="tsend__empty" data-testid="catalogue-empty">
          {desk ? 'No products yet. Add what you have made, with a photo of each.' : 'No pieces yet. Add what this workshop has made, with a photo of each.'}
        </p>
      ) : (
        <div className="tcat__grid" data-testid="catalogue-grid">
          {shown.map((p) => <PieceCard key={p.id} piece={p} onOpen={setOpenId} />)}
        </div>
      )}
      {openId === null || !shown.some((p) => p.id === openId) ? null : (
        <PieceLightbox pieces={shown} openId={openId} onClose={() => closeLightbox(openId)} onGo={setOpenId}
          askHref={desk ? null : (p) => `/tailor-requests?vendorId=${vendorId}&new=1&like=${p.id}`}
          askLabel={`Ask ${vendorName} for a piece like this →`} />
      )}
    </section>
  );
}
