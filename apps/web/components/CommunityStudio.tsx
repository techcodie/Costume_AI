'use client';

/**
 * THE COMMUNITY, AS THE TEACHER DREW IT (27 November 2026) — on 0143.
 *
 * Freelancers who published a portfolio, as cards in columns: their work in a
 * little carousel, their craft, name, rating, a line about them, city, years,
 * reviews, tags, Instagram and rate, then View portfolio, a message, WhatsApp
 * and a call. A card opens the portfolio in a sheet that rises from the
 * bottom, shown as a desktop page, a phone, or both; a picture opens large.
 * Hire and Message send a request the freelancer reads by email and here.
 *
 * A freelancer's own account also sees its own portfolio at the top: edit it,
 * preview it, publish or withdraw it, and answer the requests made to it. Only
 * that account writes it (the API refuses a studio's).
 *
 * Nothing is a number nobody recorded: the rating is the average of stored
 * reviews and says how many; years, rates and skills are the freelancer's own
 * words, and the page says so; "verified" is a verified email; WhatsApp and a
 * call are offered only for a number the freelancer chose to show. Sample
 * portfolios say "Sample".
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { uploadFile } from '../lib/files';
import { W } from './site/Words';
import { TOAST_EVENT } from './Toast';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };

type Category = 'illustration' | 'tailoring' | 'embroidery' | 'textile' | 'styling' | 'accessories';
interface Work { id: string; title: string; tag: string | null; url: string | null; fileId?: string }
export interface Shown {
  id: string; name: string; role: string; category: Category; city: string | null; caption: string | null; bio: string | null; years: number | null;
  rateText: string | null; ratePer: string | null; instagram: string | null; tags: string[]; tools: string[];
  skills: { name: string; level: number }[]; jobs: { title: string; detail: string; note: string }[];
  education: { title: string; detail: string }[]; awards: { title: string; detail: string }[];
  testimonials: { name: string; role: string; quote: string }[]; services: { label: string; value: string }[];
  available: boolean; replyTime: string | null; nextFree: string | null; languages: string | null;
  showreelId: string | null; behindId: string | null; isSample: boolean; mine: boolean; emailVerified: boolean;
  contact: { phone: string | null; email: string | null } | null; portraitUrl: string | null; works: Work[];
  rating: { average: number; count: number } | null; reviews: { name: string; stars: number; body: string | null; at: string | null; yours: boolean }[];
  canReview: boolean;
}
interface Community { me: { freelancer: boolean; portfolioId: string | null; publishedId: string | null }; saved: string[]; portfolios: Shown[] }
interface Mine {
  freelancer: boolean;
  portfolio: (Omit<Shown, 'mine' | 'emailVerified' | 'contact' | 'works' | 'rating' | 'reviews' | 'canReview'> & { phone: string | null; email: string | null; showContact: boolean; portraitFileId: string | null; updatedAt: string | null }) | null;
  works: Work[];
  published: { id: string; at: string | null } | null;
}
interface Req { id: string; portfolioId: string | null; kind: 'hire' | 'message'; from: string; to: string; production: string | null; scene: string | null; neededFrom: string | null; deadline: string | null; budget: string | null; scope: string | null; message: string | null; status: 'new' | 'accepted' | 'declined'; at: string | null }

export const CATEGORIES: readonly { id: Category; label: string; icon: string }[] = [
  { id: 'illustration', label: 'Costume illustration', icon: 'pen' },
  { id: 'tailoring', label: 'Tailoring & patterns', icon: 'scissors' },
  { id: 'embroidery', label: 'Embroidery & zardozi', icon: 'needle' },
  { id: 'textile', label: 'Textile & block print', icon: 'layers' },
  { id: 'styling', label: 'Wardrobe styling', icon: 'hanger' },
  { id: 'accessories', label: 'Props & accessories', icon: 'gem' },
];
const BUDGETS = ['Under ₹10,000', '₹10,000 to 50,000', '₹50,000 to 2 lakh', 'Above 2 lakh', 'Open to quote'] as const;
const SCOPES = ['Single piece', 'One character', 'Full cast', 'Consultation only'] as const;
/** The design's chip colours: a label always takes the same pair. */
const PG: readonly [string, string][] = [['#fff4c2', '#ffe19a'], ['#ffe3d0', '#ffc9ad'], ['#fde0ec', '#f6bdd6'], ['#ece3fb', '#d4c2f3'], ['#dbe9fb', '#b9d3f5'], ['#d9f3e6', '#b4e3cc'], ['#e8f2d6', '#cfe4a8'], ['#f5ead9', '#e6cfa9']];
const hs = (s: string): number => { let h = 0; for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const tint = (label: string): React.CSSProperties => { const p = PG[hs(label.toLowerCase()) % PG.length] ?? PG[0] ?? ['#fff', '#eee']; return { '--a': p[0], '--b': p[1] } as React.CSSProperties; };
const hsl = (h: number, s: number, l: number): string => `hsl(${((h % 360) + 360) % 360},${s}%,${l}%)`;
const hueOf = (id: string): number => hs(id) % 360;
/** A card's picture is cropped to one of the design's proportions, picked by the portfolio's identity (display only). */
const RATIOS = [1.2, 0.88, 1.0, 1.35, 0.85, 1.1, 0.95, 1.3, 0.8] as const;
const ratioOf = (id: string): number => RATIOS[hs(id) % RATIOS.length] ?? 1;
const initials = (name: string): string => name.split(/\s+/).map((w) => w.charAt(0)).slice(0, 2).join('').toUpperCase();
const avatar = (s: { id: string }): React.CSSProperties => { const h = hueOf(s.id); return { background: `linear-gradient(135deg,${hsl(h, 70, 88)},${hsl(h + 30, 70, 72)})`, color: hsl(h, 50, 24) }; };
const catOf = (id: Category) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0] ?? { id: 'illustration' as Category, label: 'Costume illustration', icon: 'pen' };
const first = (name: string): string => name.split(/\s+/)[0] ?? name;
const day = (iso: string | null): string => (iso === null ? '' : new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));
const bg = (url: string | null): React.CSSProperties => (url === null ? {} : { backgroundImage: `url("${url}")` });

const PATHS: Record<string, string> = {
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  brief: 'M5 7h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2zM9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18',
  chat: 'M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.3 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z',
  arrUR: 'M7 17L17 7M8 7h9v9', arrL: 'M15 5l-7 7 7 7', arrR: 'M9 5l7 7-7 7', x: 'M6 6l12 12M18 6L6 18',
  insta: 'M8 3h8a5 5 0 015 5v8a5 5 0 01-5 5H8a5 5 0 01-5-5V8a5 5 0 015-5zM12 16a4 4 0 100-8 4 4 0 000 8zM17.3 6.7h.01',
  desk: 'M5 4h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 20h8M12 16v4',
  phone: 'M9.5 2h5A2.5 2.5 0 0117 4.5v15a2.5 2.5 0 01-2.5 2.5h-5A2.5 2.5 0 017 19.5v-15A2.5 2.5 0 019.5 2zM11 18h2',
  both: 'M3.5 5h10A1.5 1.5 0 0115 6.5v7a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 012 13.5v-7A1.5 1.5 0 013.5 5zM18.5 7h2A1.5 1.5 0 0122 8.5v9a1.5 1.5 0 01-1.5 1.5h-2a1.5 1.5 0 01-1.5-1.5v-9A1.5 1.5 0 0118.5 7z',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  lock: 'M7 11h10a2 2 0 012 2v5a2 2 0 01-2 2H7a2 2 0 01-2-2v-5a2 2 0 012-2zM8 11V8a4 4 0 018 0v3',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  wa: 'M20 12a8 8 0 01-11.8 7L4 20l1.1-4.1A8 8 0 1120 12zM9.2 8.6c-.3 2.8 2.8 6 6 6.2l1-1.4-2-1-.9.6c-.8-.4-1.5-1.1-1.9-1.9l.6-.9-1-2z',
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  play: 'M7 4l13 8-13 8z', user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z',
  scissors: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
  needle: 'M4 20L20 4M17.5 8.1a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM6 14c3 0 3 4 6 4',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  hanger: 'M12 8a2.5 2.5 0 10-2.5-2.5M12 8v2L3 16.5a1 1 0 00.6 1.8h16.8a1 1 0 00.6-1.8L12 10',
  gem: 'M6 4h12l4 6-10 11L2 10zM2 10h20M9 4l-2 6 5 11 5-11-2-6',
};
function Icon({ n, s = 16, fill = 'none' }: { n: string; s?: number; fill?: string }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[n] ?? ''} />
    </svg>
  );
}
const VERIFIED = (
  <svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label="Email verified">
    <title>Email verified</title>
    <path d="M12 2l2.4 2 3.1-.2 1 3 2.6 1.7-.9 3 .9 3-2.6 1.7-1 3-3.1-.2L12 22l-2.4-2-3.1.2-1-3L2.9 15.5l.9-3-.9-3L5.5 7.8l1-3 3.1.2z" fill="#2a5282" />
    <path d="M8.5 12l2.5 2.5 4.5-5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) {
      const a = answer as { error?: string; detail?: string[] };
      return { ok: false, error: a.detail !== undefined && a.detail.length > 0 ? a.detail.join(' ') : a.error ?? `The studio answered ${r.status}.` };
    }
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}

/** Esc closes the top-most layer only: each layer registers, and only the last one answers. */
const layers: (() => void)[] = [];
function useEsc(close: () => void): void {
  const ref = useRef(close);
  ref.current = close;
  useEffect(() => {
    const me = (): void => ref.current();
    layers.push(me);
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape' && layers[layers.length - 1] === me) me(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); const i = layers.indexOf(me); if (i > -1) layers.splice(i, 1); };
  }, []);
}

/** `initialQuery`: the About page's "Find designers in {city}" opens the directory already searched for that city. */
export function CommunityStudio({ initialQuery = '' }: { initialQuery?: string } = {}): React.ReactElement {
  const [data, setData] = useState<Community | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [requests, setRequests] = useState<{ received: Req[]; sent: Req[] } | null>(null);
  const [q, setQ] = useState(initialQuery);
  const [cat, setCat] = useState<Category | 'All'>('All');
  const [avail, setAvail] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [view, setView] = useState<'both' | 'desktop' | 'mobile'>('both');
  const [zoom, setZoom] = useState<{ id: string; i: number } | null>(null);
  const [hire, setHire] = useState<{ id: string; mode: 'hire' | 'message' } | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    const [c, r] = await Promise.all([api<Community>('GET', 'community'), api<{ received: Req[]; sent: Req[] }>('GET', 'community/requests')]);
    if (!c.ok) { setFailed(c.error); return; }
    setFailed(null);
    setData(c.value);
    if (r.ok) setRequests(r.value);
    if (c.value.me.freelancer) {
      const m = await api<Mine>('GET', 'community/mine');
      if (m.ok) setMine(m.value);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  /* The freelancer's own, unpublished, previews from its private row. */
  const preview: Shown | null = useMemo(() => {
    const p = mine?.portfolio;
    if (p === undefined || p === null) return null;
    return { ...p, id: 'preview', mine: true, emailVerified: false, contact: p.showContact ? { phone: p.phone, email: p.email } : null, works: mine?.works ?? [], rating: null, reviews: [], canReview: false };
  }, [mine]);
  const all = data?.portfolios ?? [];
  const byId = (id: string): Shown | undefined => (id === 'preview' ? preview ?? undefined : all.find((p) => p.id === id));
  const saved = new Set(data?.saved ?? []);
  const needle = q.trim().toLowerCase();
  const list = all.filter((f) => {
    if (cat !== 'All' && f.category !== cat) return false;
    if (avail && !f.available) return false;
    if (onlySaved && !saved.has(f.id)) return false;
    return needle === '' || [f.name, f.role, f.city ?? '', f.tags.join(' '), catOf(f.category).label].join(' ').toLowerCase().includes(needle);
  });

  const toggleSave = async (f: Shown): Promise<void> => {
    const on = saved.has(f.id);
    const r = await api(on ? 'DELETE' : 'PUT', `community/saves/${f.id}`);
    if (!r.ok) { toast(r.error); return; }
    setData((d) => (d === null ? d : { ...d, saved: on ? d.saved.filter((x) => x !== f.id) : [...d.saved, f.id] }));
    toast(on ? 'Removed from saved' : `Saved ${f.name}`);
  };

  const open = sheet === null ? undefined : byId(sheet);
  const zoomed = zoom === null ? undefined : byId(zoom.id);
  return (
    <div className="mtm cm" data-testid="cm-studio" data-hydrated={data === null ? 'false' : 'true'}>
      {failed === null ? null : <p className="prj__note" role="alert" data-testid="cm-unavailable">The Community could not be read: {failed}</p>}
      {data?.me.freelancer === true ? (
        <OwnPortfolio mine={mine} requests={requests?.received ?? []} onEdit={() => setEditing(true)} reload={load}
          onPreview={() => setSheet(mine?.published?.id ?? 'preview')} />
      ) : null}
      <div className="cm-bar">
        <label className="cm-sr"><Icon n="search" s={18} />
          <input type="search" placeholder="Search by name, skill or city" aria-label="Search freelancers" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" data-testid="cm-search" />
        </label>
        <button data-w-view type="button" className={`cm-tg2${avail ? ' is-on' : ''}`} aria-pressed={avail} onClick={() => setAvail(!avail)} data-testid="cm-avail"><i className="dot" aria-hidden="true" /><W s="community.filters">Available now</W></button>
        <button data-w-view type="button" className={`cm-tg2${onlySaved ? ' is-on' : ''}`} aria-pressed={onlySaved} onClick={() => setOnlySaved(!onlySaved)} data-testid="cm-saved">
          <Icon n="heart" s={15} /><W s="community.filters">Saved</W> <b data-testid="cm-saved-count">{saved.size}</b>
        </button>
      </div>
      <div className="cm-pills" role="group" aria-label="Craft">
        <button data-w-view type="button" className={`cm-pill${cat === 'All' ? ' is-on' : ''}`} style={tint('All')} aria-pressed={cat === 'All'} onClick={() => setCat('All')} data-testid="cm-pill" data-cat="All"><W s="community.filters">All</W> <b>{all.length}</b></button>
        {CATEGORIES.map((c) => (
          <button data-w-view key={c.id} type="button" className={`cm-pill${cat === c.id ? ' is-on' : ''}`} style={tint(c.id)} aria-pressed={cat === c.id} onClick={() => setCat(c.id)} data-testid="cm-pill" data-cat={c.id}>
            <Icon n={c.icon} s={15} />{c.label} <b>{all.filter((f) => f.category === c.id).length}</b>
          </button>
        ))}
      </div>
      <div className="cm-num" data-testid="cm-count">{data === null ? 'Reading the Community…' : `${list.length} ${list.length === 1 ? 'creator' : 'creators'} · tap a card to open the portfolio`}</div>
      {data === null ? null : (
        <Masonry items={list} onReset={() => { setCat('All'); setQ(''); setAvail(false); setOnlySaved(false); }} render={(f) => (
          <CommunityCard key={f.id} f={f} saved={saved.has(f.id)} onOpen={() => setSheet(f.id)} onSave={() => { void toggleSave(f); }}
            onMessage={() => setHire({ id: f.id, mode: 'message' })} />
        )} none={all.length === 0} empty={all.length === 0 ? 'Nobody has published a portfolio yet.' : 'Try another category or clear the filters.'} />
      )}
      {requests !== null && requests.sent.length > 0 ? <SentRequests sent={requests.sent} /> : null}

      {open === undefined ? null : (
        <Sheet f={open} view={view} onView={setView} onClose={() => setSheet(null)} onHire={() => setHire({ id: open.id, mode: 'hire' })}
          onMessage={() => setHire({ id: open.id, mode: 'message' })} onZoom={(i) => setZoom({ id: open.id, i })} onReview={() => setReview(open.id)}
          onEdit={() => { setSheet(null); setEditing(true); }} />
      )}
      {zoom === null || zoomed === undefined ? null : <Zoom f={zoomed} i={zoom.i} onStep={(i) => setZoom({ id: zoom.id, i })} onClose={() => setZoom(null)} />}
      {hire === null ? null : (() => {
        const f = byId(hire.id);
        return f === undefined ? null : <HireModal f={f} mode={hire.mode} onClose={() => setHire(null)} onSent={async () => { setHire(null); await load(); }} />;
      })()}
      {review === null ? null : (() => {
        const f = byId(review);
        return f === undefined ? null : <ReviewModal f={f} onClose={() => setReview(null)} onSent={async () => { setReview(null); await load(); }} />;
      })()}
      {editing && mine !== null ? <Editor mine={mine} onClose={() => setEditing(false)} reload={load} /> : null}
    </div>
  );
}

/* ── the list ── */

function Masonry({ items, render, onReset, empty, none = false }: {
  items: Shown[]; render: (f: Shown) => React.ReactElement; onReset: () => void; empty: string;
  /** Nobody has published a portfolio at all: nothing was filtered out, so there is nothing to "match" and no filter to clear. */
  none?: boolean;
}): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(4);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    const fit = (): void => { const w = el.clientWidth || window.innerWidth; setN(w >= 1080 ? 4 : w >= 780 ? 3 : w >= 500 ? 2 : 1); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The design's columns: each card goes to the shortest, by an estimate of its height.
  const cols: Shown[][] = Array.from({ length: n }, () => []);
  const heights: number[] = Array.from({ length: n }, () => 0);
  for (const f of items) {
    const k = heights.indexOf(Math.min(...heights));
    cols[k]?.push(f);
    heights[k] = (heights[k] ?? 0) + 300 / ratioOf(f.id) + 235;
  }
  return (
    <div className="cm-grid" ref={ref} data-n={n} data-testid="cm-grid">
      {items.length === 0 ? (
        <div className="cm-empty" data-testid="cm-empty"><b>{none ? 'No portfolios yet' : 'No creators match'}</b>{empty}
          {none ? null : <><br /><button data-w-view type="button" className="mtm__btn" style={{ marginTop: 14 }} onClick={onReset}><W s="community.filters">Clear filters</W></button></>}
        </div>
      ) : cols.map((c, i) => <div key={i} className="cm-col">{c.map(render)}</div>)}
    </div>
  );
}

/** A freelancer's card in the Community. The admin's profile editor (components/cms/ProfileEditor.tsx) draws it as its live preview. */
export function CommunityCard({ f, saved, onOpen, onSave, onMessage }: { f: Shown; saved: boolean; onOpen: () => void; onSave: () => void; onMessage: () => void }): React.ReactElement {
  const cat = catOf(f.category);
  const covers = f.works.slice(0, 3);
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const h = hueOf(f.id);
  const tags = [...new Set(f.tags)].slice(0, 4);
  const digits = f.contact?.phone?.replace(/[^\d]/g, '') ?? '';
  const slide = (d: number): void => { const t = track.current; if (t !== null) t.scrollBy({ left: d * t.clientWidth, behavior: 'smooth' }); };
  return (
    <article data-w-view className="cm-card" aria-label={f.name} onClick={onOpen} data-testid="cm-card" data-portfolio={f.id}>
      <div className="cm-cov" style={{ '--ar': ratioOf(f.id), background: `linear-gradient(160deg,${hsl(h, 60, 90)},${hsl(h + 40, 60, 80)})` } as React.CSSProperties}>
        {covers.length === 0 ? (
          <div className="cm-nowork"><Icon n={cat.icon} s={34} /><span>No work shown yet</span></div>
        ) : (
          <div className="cm-trk" ref={track} onScroll={(e) => { const t = e.currentTarget; setAt(Math.round(t.scrollLeft / Math.max(1, t.clientWidth))); }}>
            {covers.map((w) => <div key={w.id} className="cm-sl" style={bg(w.url)} role="img" aria-label={w.title} />)}
          </div>
        )}
        <span className="cm-cat" style={tint(f.category)}><Icon n={cat.icon} s={12} />{cat.label}</span>
        <button type="button" className={`cm-sv${saved ? ' is-on' : ''}`} aria-pressed={saved} aria-label={`${saved ? 'Unsave' : 'Save'} ${f.name}`} onClick={(e) => { e.stopPropagation(); onSave(); }} data-testid="cm-save">
          <Icon n="heart" s={16} />
        </button>
        {covers.length > 1 ? (
          <>
            <button type="button" className="cm-nav is-l" aria-label="Previous work" onClick={(e) => { e.stopPropagation(); slide(-1); }}><Icon n="arrL" /></button>
            <button type="button" className="cm-nav is-r" aria-label="Next work" onClick={(e) => { e.stopPropagation(); slide(1); }}><Icon n="arrR" /></button>
            <div className="cm-dots" aria-hidden="true">{covers.map((w, i) => <i key={w.id} className={i === at ? 'is-on' : ''} />)}</div>
          </>
        ) : null}
        {covers.length > 0 ? <span className="cm-ct">{Math.min(at + 1, covers.length)} / {covers.length}</span> : null}
      </div>
      <div className="cm-bd2">
        <div className="cm-l1">
          <span className="cm-nm2">{f.name}</span>{f.emailVerified ? VERIFIED : null}
          {f.isSample ? <span className="cm-smp" data-testid="cm-sample">Sample</span> : null}
          {f.rating === null ? null : <span className="cm-rt" data-testid="cm-rating" title={`${f.rating.count} ${f.rating.count === 1 ? 'review' : 'reviews'} from studios`}><Icon n="star" s={13} fill="currentColor" />{f.rating.average.toFixed(1)}</span>}
        </div>
        <p className="cm-cp2">{f.caption ?? f.role}</p>
        <div className="cm-meta2">
          {f.city === null ? null : <span><Icon n="pin" s={13} />{f.city.split(',')[0]}</span>}
          {f.years === null ? null : <span><Icon n="brief" s={13} />{f.years} yrs</span>}
          <span data-testid="cm-reviews"><Icon n="chat" s={13} />{f.rating === null ? 'No reviews yet' : `${f.rating.count} ${f.rating.count === 1 ? 'review' : 'reviews'}`}</span>
        </div>
        {tags.length === 0 ? null : <div className="cm-tg3">{tags.map((t) => <span key={t} style={tint(t)}>{t}</span>)}</div>}
        <div className="cm-ft2" style={{ '--g1': hsl(h, 85, 96), '--g2': hsl(h + 45, 85, 91) } as React.CSSProperties}>
          <div className="cm-st">
            {f.instagram === null ? <span className="cm-ig" /> : (
              <a className="cm-ig" href={`https://www.instagram.com/${f.instagram}/`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                <Icon n="insta" s={14} /><span>@{f.instagram}</span>
              </a>
            )}
            {f.rateText === null ? null : <span className="cm-pz"><b>{f.rateText}</b> {f.ratePer ?? ''}</span>}
          </div>
          <div className="cm-bt">
            <button data-w-view type="button" className="cm-vp" onClick={(e) => { e.stopPropagation(); onOpen(); }} data-testid="cm-view"><W s="community.card">View portfolio</W> <Icon n="arrUR" s={13} /></button>
            {f.mine ? null : (
              <button type="button" className="cm-ic" title={f.available ? 'Available now' : 'Busy at the moment'} aria-label={`Message ${f.name} (${f.available ? 'available' : 'busy'})`}
                onClick={(e) => { e.stopPropagation(); onMessage(); }} data-testid="cm-msg">
                <Icon n="chat" s={16} /><i className={`cm-sd${f.available ? '' : ' is-bz'}`} />
              </button>
            )}
            {digits === '' ? (
              <>
                <button type="button" className="cm-ic cm-wa" disabled title="Phone number not shared" aria-label="WhatsApp: not shared" onClick={(e) => e.stopPropagation()}><Icon n="wa" s={16} /></button>
                <button type="button" className="cm-ic" disabled title="Phone number not shared" aria-label="Call: not shared" onClick={(e) => e.stopPropagation()}><Icon n="call" s={16} /></button>
              </>
            ) : (
              <>
                <a className="cm-ic cm-wa" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${f.name}`} onClick={(e) => e.stopPropagation()} data-testid="cm-wa"><Icon n="wa" s={16} /></a>
                <a className="cm-ic" href={`tel:${f.contact?.phone ?? ''}`} aria-label={`Call ${f.name}`} onClick={(e) => e.stopPropagation()} data-testid="cm-call"><Icon n="call" s={16} /></a>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/* ── the portfolio sheet ── */

function Sheet({ f, view, onView, onClose, onHire, onMessage, onZoom, onReview, onEdit }: {
  f: Shown; view: 'both' | 'desktop' | 'mobile'; onView: (v: 'both' | 'desktop' | 'mobile') => void; onClose: () => void; onHire: () => void; onMessage: () => void;
  onZoom: (i: number) => void; onReview: () => void; onEdit: () => void;
}): React.ReactElement {
  const [up, setUp] = useState(false);
  useEsc(onClose);
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setUp(true)));
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { cancelAnimationFrame(raf); document.body.style.overflow = was; };
  }, []);
  const wrap = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const w = wrap.current, d = desk.current;
    if (w === null || d === null) return undefined;
    // The design's fit: the page is drawn at a desktop width and scaled down to the space.
    const fit = (): void => {
      const aw = w.clientWidth, ah = w.clientHeight;
      if (aw === 0 || ah === 0) return;
      const W = aw >= 1000 ? Math.min(aw, 1280) : 1000, s = Math.min(1, aw / W);
      d.style.width = `${W}px`; d.style.height = `${ah / s}px`; d.style.transform = `scale(${s})`; d.style.left = `${Math.max(0, (aw - W * s) / 2)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(w);
    return () => ro.disconnect();
  }, [view]);
  const cat = catOf(f.category);
  const handle = f.instagram ?? f.name.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const page = <Resume f={f} onZoom={onZoom} onHire={onHire} onMessage={onMessage} onReview={onReview} onEdit={onEdit} />;
  return (
    <div className={`cm-sh${up ? ' is-open' : ''}`} data-testid="cm-sheet" data-portfolio={f.id}>
      <div className="cm-bk" onClick={onClose} />
      <div className="cm-pn" role="dialog" aria-modal="true" aria-label={`${f.name} portfolio`}>
        <button data-w-view type="button" className="cm-grab" onClick={onClose} aria-label="Close portfolio" />
        <div className="cm-hd">
          <div className="cm-hw">
            <span className="cm-av" style={avatar(f)}>{initials(f.name)}</span>
            <div style={{ minWidth: 0 }}><h2>{f.name}</h2><p>{cat.label}{f.city === null ? '' : ` · ${f.city}`}{f.isSample ? ' · Sample portfolio' : ''}</p></div>
          </div>
          <div className="cm-seg" role="group" aria-label="Preview size">
            {([['both', 'both', 'Both'], ['desktop', 'desk', 'Desktop'], ['mobile', 'phone', 'Mobile']] as const).map(([v, icon, label]) => (
              <button data-w-view key={v} type="button" className={view === v ? 'is-on' : ''} aria-pressed={view === v} onClick={() => onView(v)} data-testid="cm-view-mode" data-v={v}><Icon n={icon} />{label}</button>
            ))}
          </div>
          {f.mine ? <button type="button" className="mtm__btn is-pri" style={{ height: 40 }} onClick={onEdit} data-testid="cm-sheet-edit">Edit portfolio</button>
            : <button type="button" className="mtm__btn is-pri" style={{ height: 40 }} onClick={onHire} data-testid="cm-hire">Hire {first(f.name)}</button>}
          <button data-w-view type="button" className="cm-x" onClick={onClose} aria-label="Close portfolio" data-testid="cm-close"><Icon n="x" s={18} /></button>
        </div>
        <div className="cm-stg">
          {view === 'mobile' ? null : (
            <div className="cm-dw" ref={wrap}>
              <div className="cm-dsk" ref={desk}>
                <div className="cm-chr"><i /><i /><i /><span className="cm-url"><Icon n="lock" s={12} />costumeai.studio/@{handle}</span></div>
                <div className="cm-scr">{page}</div>
              </div>
            </div>
          )}
          {view === 'desktop' ? null : (
            <div className="cm-phw">
              <div className="cm-ph"><span className="cm-notch" /><div className="cm-scr">{page}</div></div>
              <div className="cm-lbl">Mobile · 390 px</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Resume({ f, onZoom, onHire, onMessage, onReview, onEdit }: { f: Shown; onZoom: (i: number) => void; onHire: () => void; onMessage: () => void; onReview: () => void; onEdit: () => void }): React.ReactElement {
  const H = ({ children }: { children: React.ReactNode }) => <h4 className="rs-h">{children}</h4>;
  const It = ({ a, b, c }: { a: string; b: string; c?: string | null }) => <div className="rs-it"><b>{a}</b>{b === '' ? null : <i>{b}</i>}{c === undefined || c === null || c === '' ? null : <p>{c}</p>}</div>;
  const video = (id: string | null, title: string, cls: string, hint: string): React.ReactElement | null => {
    if (id === null) {
      return f.mine ? (
        <section className={`rs-vd ${cls}`}><H>{title}</H>
          <div className="rs-vp"><span className="rs-pl"><Icon n="play" s={22} fill="currentColor" /></span><b>Add a YouTube video</b><span>{hint}</span></div>
          <div className="rs-vi"><button type="button" className="pf-b is-pri" onClick={onEdit}>Add in Edit portfolio</button></div>
        </section>
      ) : null;
    }
    return (
      <section className={`rs-vd ${cls}`}><H>{title}</H>
        <div className="rs-vf"><iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={`${f.name}: ${title}`} allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>
        <div className="rs-vl"><a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer"><W s="community.portfolio">Open on YouTube</W></a></div>
      </section>
    );
  };
  const services = f.services.length > 0 ? f.services : f.rateText === null ? [] : [{ label: 'Rate', value: `${f.rateText} ${f.ratePer ?? ''}`.trim() }];
  const chips = [...new Set([...f.jobs.map((j) => j.title), ...f.tags])];
  const track = useRef<HTMLDivElement>(null);
  return (
    <div className="rs" style={{ '--h': hueOf(f.id) } as React.CSSProperties} data-testid="cm-resume">
      <div className="rs-pg">
        <div className="rs-c">
          <div className="rs-hi">
            <div className="rs-top"><span className="rs-hit"><W s="community.portfolio">hi!</W></span></div>
            {f.portraitUrl !== null ? <div className="rs-ph is-img" style={bg(f.portraitUrl)} role="img" aria-label={`${f.name}, portrait`} />
              : f.mine ? <button type="button" className="rs-ph" onClick={onEdit}><Icon n="user" s={34} /><b>Add your photo</b><span>Portrait placeholder</span></button>
                : <div className="rs-ph is-none"><Icon n="user" s={34} /><span>No portrait yet</span></div>}
          </div>
          <section className="rs-pf"><H><W s="community.portfolio">Profile</W></H>
            <div className="rs-nm">{f.name.toUpperCase()}</div><div className="rs-rl">{f.role}</div>
            {f.bio === null ? null : <p>{f.bio}</p>}
            <dl className="rs-ct">
              <div><dt><W s="community.portfolio">Phone</W></dt><dd>{f.contact?.phone ?? 'Shared on request'}</dd></div>
              <div><dt><W s="community.portfolio">Email</W></dt><dd>{f.contact?.email ?? 'Shared on request'}</dd></div>
              <div><dt><W s="community.portfolio">Address</W></dt><dd>{f.city ?? '—'}</dd></div>
              <div><dt><W s="community.portfolio">Web</W></dt><dd>{f.instagram === null ? '—' : `instagram.com/${f.instagram}`}</dd></div>
            </dl>
          </section>
          {video(f.showreelId, 'Showreel', 'rs-va', 'Showreel, process film or a scene breakdown')}
        </div>
        <div className="rs-c">
          {f.jobs.length === 0 ? null : <section className="rs-jobs"><H><W s="community.portfolio">Jobs</W></H>{f.jobs.map((j, i) => <It key={i} a={j.title} b={j.detail} c={j.note} />)}</section>}
          {f.education.length === 0 ? null : <section className="rs-y rs-edu"><H><W s="community.portfolio">Education</W></H>{f.education.map((e, i) => <It key={i} a={e.title} b={e.detail} />)}</section>}
          {services.length === 0 ? null : <section className="rs-svc"><H><W s="community.portfolio">Services and rates</W></H>{services.map((s, i) => <div key={i} className="rs-kv"><span>{s.label}</span><b>{s.value}</b></div>)}</section>}
          <section className="rs-avs"><H><W s="community.portfolio">Availability</W></H>
            <div className={`rs-live${f.available ? '' : ' is-off'}`}>{f.available ? 'Open to new projects' : 'Busy at the moment'}</div>
            {f.replyTime === null ? null : <div className="rs-kv"><span><W s="community.portfolio">Replies in</W></span><b>{f.replyTime}</b></div>}
            {f.nextFree === null ? null : <div className="rs-kv"><span><W s="community.portfolio">Next free slot</W></span><b>{day(f.nextFree)}</b></div>}
            {f.languages === null ? null : <div className="rs-kv"><span><W s="community.portfolio">Languages</W></span><b>{f.languages}</b></div>}
          </section>
        </div>
        <div className="rs-c">
          {f.awards.length === 0 ? null : <section className="rs-aw"><H><W s="community.portfolio">Awards</W></H>{f.awards.map((a, i) => <It key={i} a={a.title} b={a.detail} />)}</section>}
          {f.skills.length === 0 ? null : (
            <section className="rs-y rs-skl"><H><W s="community.portfolio">Skills</W></H>
              <p className="rs-own">As {first(f.name)} rates them</p>
              {f.skills.map((s, i) => <div key={i} className="rs-sk1"><span>{s.name}</span><div className="rs-sb" style={{ width: `${s.level}%` }} /></div>)}
            </section>
          )}
          {f.testimonials.length === 0 ? null : <section className="rs-rf"><H><W s="community.portfolio">Reference</W></H>{f.testimonials.map((t, i) => <It key={i} a={t.name} b={t.role} c={t.quote} />)}</section>}
          {f.reviews.length === 0 && !f.canReview ? null : (
            <section className="rs-rv" data-testid="cm-reviews-section"><H><W s="community.portfolio">Reviews from studios</W></H>
              {f.reviews.map((r, i) => <div key={i} className="rs-it"><b>{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)} · {r.name}</b><i>{day(r.at)}</i>{r.body === null ? null : <p>{r.body}</p>}</div>)}
              {f.canReview ? <button type="button" className="pf-b" onClick={onReview} data-testid="cm-review-open">{f.reviews.some((r) => r.yours) ? 'Change your review' : 'Write a review'}</button> : null}
            </section>
          )}
          {chips.length === 0 ? null : <section className="rs-cl"><H><W s="community.portfolio">Worked with</W></H><div className="rs-chips">{chips.map((c) => <span key={c}>{c}</span>)}</div></section>}
          {video(f.behindId, 'Behind the work', 'rs-vb', 'A time-lapse or making-of film')}
        </div>
        {f.works.length === 0 ? (f.mine ? <section className="rs-t5"><H><W s="community.portfolio">Best five works</W></H><p className="rs-sb2">Add your strongest pieces in Edit portfolio.</p></section> : null) : (
          <section className="rs-t5"><H><W s="community.portfolio">Best five works</W></H>
            <p className="rs-sb2"><W s="community.portfolio">Click any image to open it larger.</W></p>
            <div className="rs-wg">
              {f.works.slice(0, 5).map((w, k) => (
                <div key={w.id} className="rs-w">
                  <span className="rs-wn">0{k + 1}</span>
                  <div className="rs-wi" role="button" tabIndex={0} aria-label={`Open ${w.title}`} style={bg(w.url)} onClick={() => onZoom(k)}
                    onKeyDown={(e) => { if (e.key === 'Enter') onZoom(k); }} data-testid="cm-work" data-work={w.id} />
                  <div className="rs-wt"><b>{w.title}</b>{w.tag === null ? null : <i>{w.tag}</i>}</div>
                </div>
              ))}
            </div>
          </section>
        )}
        {f.works.length === 0 ? null : (
          <section className="rs-gal">
            <div className="rs-gh"><h4 className="rs-h"><W s="community.portfolio">Selected work</W></h4>
              <span className="rs-gn">
                <button type="button" aria-label="Previous" onClick={() => track.current?.scrollBy({ left: -(track.current.clientWidth * 0.7), behavior: 'smooth' })}><Icon n="arrL" /></button>
                <button type="button" aria-label="Next" onClick={() => track.current?.scrollBy({ left: track.current.clientWidth * 0.7, behavior: 'smooth' })}><Icon n="arrR" /></button>
              </span>
            </div>
            <div className="rs-trk" ref={track}>
              {f.works.map((w, k) => (
                <div key={w.id} className="rs-sl">
                  <div className="rs-im" role="button" tabIndex={0} aria-label={`Open ${w.title}`} style={bg(w.url)} onClick={() => onZoom(k)} onKeyDown={(e) => { if (e.key === 'Enter') onZoom(k); }} />
                  <b>{w.title}</b>{w.tag === null ? null : <span>{w.tag}</span>}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      {f.mine ? null : (
        <div className="pf-dock">
          <button type="button" className="pf-b is-pri" onClick={onHire}><W s="community.portfolio">Hire</W> <Icon n="arrUR" s={15} /></button>
          <button type="button" className="pf-b" onClick={onMessage}><Icon n="chat" s={15} /><W s="community.portfolio">Message</W></button>
        </div>
      )}
    </div>
  );
}

function Zoom({ f, i, onStep, onClose }: { f: Shown; i: number; onStep: (i: number) => void; onClose: () => void }): React.ReactElement | null {
  useEsc(onClose);
  const n = f.works.length;
  const w = f.works[i];
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'ArrowLeft') onStep((i - 1 + n) % n); if (e.key === 'ArrowRight') onStep((i + 1) % n); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [i, n, onStep]);
  if (w === undefined) return null;
  return (
    <div className="cm-zoom" onClick={onClose} role="dialog" aria-modal="true" aria-label={w.title} data-testid="cm-zoom">
      <button type="button" className="cm-zx" onClick={onClose} aria-label="Close"><Icon n="x" s={20} /></button>
      <div className="cm-zs">
        <button type="button" className="cm-zn" aria-label="Previous" onClick={(e) => { e.stopPropagation(); onStep((i - 1 + n) % n); }}><Icon n="arrL" s={22} /></button>
        <div className="cm-zi" style={bg(w.url)} role="img" aria-label={w.title} onClick={(e) => e.stopPropagation()} />
        <button type="button" className="cm-zn" aria-label="Next" onClick={(e) => { e.stopPropagation(); onStep((i + 1) % n); }}><Icon n="arrR" s={22} /></button>
      </div>
      <p><b>{w.title}</b><span>{w.tag === null ? '' : `${w.tag} · `}{f.name} · {i + 1} / {n}</span></p>
      <div className="cm-zt">{f.works.map((x, k) => <button key={x.id} type="button" className={k === i ? 'is-on' : ''} style={bg(x.url)} aria-label={`Open ${x.title}`} onClick={(e) => { e.stopPropagation(); onStep(k); }} />)}</div>
    </div>
  );
}

/* ── hire, message, review ── */

function Overlay({ label, onClose, children, wide = false, testid }: { label: string; onClose: () => void; children: React.ReactNode; wide?: boolean; testid: string }): React.ReactElement {
  useEsc(onClose);
  return (
    <div className="cm-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`cm-md${wide ? ' cm-wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} data-testid={testid}>{children}</div>
    </div>
  );
}

const inDays = (n: number): string => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function HireModal({ f, mode, onClose, onSent }: { f: Shown; mode: 'hire' | 'message'; onClose: () => void; onSent: () => Promise<void> }): React.ReactElement {
  const msg = mode === 'message';
  const [v, setV] = useState({ production: '', scene: '', neededFrom: inDays(7), deadline: inDays(28), budget: BUDGETS[0] as string, scope: SCOPES[0] as string, message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  useEffect(() => { firstField.current?.focus(); }, []);
  const name = first(f.name);
  return (
    <Overlay label={`${msg ? 'Message' : 'Hire'} ${name}`} onClose={onClose} testid="cm-hire-modal">
      <h3>{msg ? 'Message' : 'Hire'} {name}</h3>
      <p className="sb">{f.name} · {f.role}{f.replyTime === null ? '' : ` · replies in ${f.replyTime}`}</p>
      {f.mine ? <p className="prj__note">This is your own portfolio.</p> : null}
      <div className="cm-f">
        {msg ? null : (
          <>
            <label>Production<input ref={(el) => { firstField.current = el; }} value={v.production} maxLength={120} placeholder="e.g. A feature film" onChange={(e) => setV({ ...v, production: e.target.value })} data-testid="cm-hire-production" /></label>
            <label>Scene or character<input value={v.scene} maxLength={120} placeholder="e.g. The lead, Act II" onChange={(e) => setV({ ...v, scene: e.target.value })} /></label>
            <label>Needed from<input type="date" value={v.neededFrom} onChange={(e) => setV({ ...v, neededFrom: e.target.value })} /></label>
            <label>Deadline<input type="date" value={v.deadline} onChange={(e) => setV({ ...v, deadline: e.target.value })} /></label>
            <label>Budget<select value={v.budget} onChange={(e) => setV({ ...v, budget: e.target.value })}>{BUDGETS.map((b) => <option key={b}>{b}</option>)}</select></label>
            <label>Scope<select value={v.scope} onChange={(e) => setV({ ...v, scope: e.target.value })}>{SCOPES.map((s) => <option key={s}>{s}</option>)}</select></label>
          </>
        )}
        <label className="is-w">Message<textarea ref={(el) => { if (msg) firstField.current = el; }} value={v.message} maxLength={2000} placeholder={`Tell ${name} about the look, era and any references you have.`}
          onChange={(e) => setV({ ...v, message: e.target.value })} data-testid="cm-hire-message" /></label>
      </div>
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="cm-act">
        <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
        <button type="button" className="mtm__btn is-pri" disabled={busy || f.mine} data-testid="cm-hire-send" onClick={() => {
          if (!msg && v.production.trim() === '') { setError('Please add the production name.'); return; }
          if (msg && v.message.trim() === '') { setError('Write a short message first.'); return; }
          setBusy(true);
          void api<{ mailed: boolean }>('POST', `community/portfolios/${f.id}/requests`, msg ? { kind: 'message', message: v.message } : { kind: 'hire', ...v }).then(async (r) => {
            setBusy(false);
            if (!r.ok) { setError(r.error); return; }
            toast(`${msg ? 'Message' : 'Request'} sent to ${name}${r.value.mailed ? '' : ' (kept here; no email went out)'}`);
            await onSent();
          });
        }}><Icon n="send" s={14} /> Send {msg ? 'message' : 'request'}</button>
      </div>
    </Overlay>
  );
}

function ReviewModal({ f, onClose, onSent }: { f: Shown; onClose: () => void; onSent: () => Promise<void> }): React.ReactElement {
  const yours = f.reviews.find((r) => r.yours);
  const [stars, setStars] = useState(yours?.stars ?? 0);
  const [text, setText] = useState(yours?.body ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <Overlay label={`Review ${first(f.name)}`} onClose={onClose} testid="cm-review-modal">
      <h3>Review {first(f.name)}</h3>
      <p className="sb">Your studio hired {first(f.name)}. Your review is shown on the portfolio with your name.</p>
      <div className="cm-stars" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} className={n <= stars ? 'is-on' : ''} onClick={() => setStars(n)} data-testid="cm-review-star" data-n={n}>★</button>
        ))}
      </div>
      <div className="cm-f"><label className="is-w">Review<textarea value={text} maxLength={1000} placeholder="What was it like to work together?" onChange={(e) => setText(e.target.value)} /></label></div>
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="cm-act">
        <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
        <button type="button" className="mtm__btn is-pri" data-testid="cm-review-send" onClick={() => {
          if (stars === 0) { setError('Give one to five stars.'); return; }
          void api('POST', `community/portfolios/${f.id}/reviews`, { stars, body: text }).then(async (r) => {
            if (!r.ok) { setError(r.error); return; }
            toast('Review saved');
            await onSent();
          });
        }}>Save review</button>
      </div>
    </Overlay>
  );
}

function SentRequests({ sent }: { sent: Req[] }): React.ReactElement {
  return (
    <details className="cm-sent" data-testid="cm-sent">
      <summary><W s="community.sent">Requests you sent</W> <b>{sent.length}</b></summary>
      <ul>{sent.map((r) => (
        <li key={r.id} data-request={r.id}><b>{r.kind === 'hire' ? `Hire · ${r.production ?? ''}` : 'Message'}</b> to {r.to} · {day(r.at)}
          <span className={`cm-st2 is-${r.status}`}>{r.status === 'new' ? 'Sent' : r.status === 'accepted' ? 'Accepted' : 'Declined'}</span></li>
      ))}</ul>
    </details>
  );
}

/* ── a freelancer's own ── */

function OwnPortfolio({ mine, requests, onEdit, onPreview, reload }: { mine: Mine | null; requests: Req[]; onEdit: () => void; onPreview: () => void; reload: () => Promise<void> }): React.ReactElement {
  const p = mine?.portfolio ?? null;
  const [busy, setBusy] = useState(false);
  const fresh = requests.filter((r) => r.status === 'new').length;
  const publish = async (on: boolean): Promise<void> => {
    setBusy(true);
    const r = await api(on ? 'POST' : 'DELETE', 'community/mine/publish');
    setBusy(false);
    if (!r.ok) { toast(r.error); return; }
    toast(on ? 'Published. Every studio can see your portfolio.' : 'Withdrawn. Studios no longer see your portfolio.');
    await reload();
  };
  return (
    <section className="cm-own" data-testid="cm-own" data-state={p === null ? 'none' : mine?.published === null ? 'draft' : 'published'}>
      <div className="cm-own__head">
        <div>
          <div className="ml-eye">Your portfolio</div>
          <h3>{p === null ? 'Show studios your work' : p.name}</h3>
          <p>{p === null ? 'Fill in your portfolio once: your work, your rates and how to reach you. Studios browse it here, save it and send you hire requests.'
            : mine?.published === null ? 'Not published yet. Only you can see it.' : 'Published. Every studio can see it; changes you save reach them straight away.'}</p>
        </div>
        <div className="cm-own__acts">
          <button type="button" className="mtm__btn is-pri" onClick={onEdit} data-testid="cm-own-edit">{p === null ? 'Create your portfolio' : 'Edit portfolio'}</button>
          {p === null ? null : <button type="button" className="mtm__btn" onClick={onPreview} data-testid="cm-own-preview">Preview</button>}
          {p === null ? null : mine?.published === null
            ? <button type="button" className="mtm__btn" disabled={busy} onClick={() => { void publish(true); }} data-testid="cm-own-publish">Publish to every studio</button>
            : <button type="button" className="mtm__btn" disabled={busy} onClick={() => { void publish(false); }} data-testid="cm-own-withdraw">Withdraw</button>}
        </div>
      </div>
      {requests.length === 0 ? null : (
        <div className="cm-reqs" data-testid="cm-requests">
          <h4>Requests to you {fresh === 0 ? null : <b>{fresh} new</b>}</h4>
          {requests.map((r) => <RequestRow key={r.id} r={r} reload={reload} />)}
        </div>
      )}
    </section>
  );
}

function RequestRow({ r, reload }: { r: Req; reload: () => Promise<void> }): React.ReactElement {
  const answer = async (status: 'accepted' | 'declined'): Promise<void> => {
    const res = await api('POST', `community/requests/${r.id}/status`, { status });
    if (!res.ok) { toast(res.error); return; }
    toast(status === 'accepted' ? `Accepted. ${r.from} can now review you.` : 'Declined');
    await reload();
  };
  return (
    <div className="cm-req" data-testid="cm-request" data-request={r.id} data-status={r.status}>
      <div>
        <b>{r.kind === 'hire' ? `Hire · ${r.production ?? ''}` : 'Message'}</b> from {r.from} · {day(r.at)}
        {r.kind === 'hire' ? <small>{[r.scene, r.neededFrom === null ? null : `from ${day(r.neededFrom)}`, r.deadline === null ? null : `due ${day(r.deadline)}`, r.budget, r.scope].filter((x): x is string => x !== null && x !== '').join(' · ')}</small> : null}
        {r.message === null ? null : <p>{r.message}</p>}
      </div>
      {r.status !== 'new' ? <span className={`cm-st2 is-${r.status}`}>{r.status === 'accepted' ? 'Accepted' : 'Declined'}</span> : r.kind === 'hire' ? (
        <span className="cm-req__acts">
          <button type="button" className="mtm__btn is-pri" onClick={() => { void answer('accepted'); }} data-testid="cm-request-accept">Accept</button>
          <button type="button" className="mtm__btn" onClick={() => { void answer('declined'); }} data-testid="cm-request-decline">Decline</button>
        </span>
      ) : <span className="cm-st2">Reply by email</span>}
    </div>
  );
}

/* The editor's rows carry an identity minted here, never stored, so a row typed into keeps its focus (CLAUDE.md, identity). */
let rowSeq = 0;
const rid = (): string => { rowSeq += 1; return `r${rowSeq}`; };
type Row<T> = T & { rid: string };
const withIds = <T extends object>(xs: T[]): Row<T>[] => xs.map((x) => ({ ...x, rid: rid() }));
const strip = <T extends object>(xs: Row<T>[]): T[] => xs.map(({ rid: _drop, ...x }) => x as unknown as T);

interface Draft {
  name: string; role: string; category: Category; city: string; caption: string; bio: string; years: string; rateText: string; ratePer: string; instagram: string;
  tags: string; tools: string; skills: Row<{ name: string; level: number }>[]; jobs: Row<{ title: string; detail: string; note: string }>[];
  education: Row<{ title: string; detail: string }>[]; awards: Row<{ title: string; detail: string }>[]; testimonials: Row<{ name: string; role: string; quote: string }>[];
  services: Row<{ label: string; value: string }>[]; available: boolean; replyTime: string; nextFree: string; languages: string; phone: string; email: string;
  showContact: boolean; showreel: string; behind: string;
}

function draftOf(m: Mine): Draft {
  const p = m.portfolio;
  return {
    name: p?.name ?? '', role: p?.role ?? '', category: p?.category ?? 'illustration', city: p?.city ?? '', caption: p?.caption ?? '', bio: p?.bio ?? '',
    years: p?.years === null || p?.years === undefined ? '' : String(p.years), rateText: p?.rateText ?? '', ratePer: p?.ratePer ?? '', instagram: p?.instagram ?? '',
    tags: (p?.tags ?? []).join(', '), tools: (p?.tools ?? []).join(', '), skills: withIds(p?.skills ?? []), jobs: withIds(p?.jobs ?? []),
    education: withIds(p?.education ?? []), awards: withIds(p?.awards ?? []), testimonials: withIds(p?.testimonials ?? []), services: withIds(p?.services ?? []),
    available: p?.available ?? true, replyTime: p?.replyTime ?? '', nextFree: p?.nextFree ?? '', languages: p?.languages ?? '', phone: p?.phone ?? '', email: p?.email ?? '',
    showContact: p?.showContact ?? false, showreel: p?.showreelId === null || p?.showreelId === undefined ? '' : `https://youtu.be/${p.showreelId}`,
    behind: p?.behindId === null || p?.behindId === undefined ? '' : `https://youtu.be/${p.behindId}`,
  };
}

function Rows<T extends Record<string, string | number>>({ label, rows, onRows, fields, blank, max, testid }: {
  label: string; rows: Row<T>[]; onRows: (rows: Row<T>[]) => void; fields: readonly { key: keyof T & string; label: string; kind?: 'level' | 'long' }[]; blank: T; max: number; testid: string;
}): React.ReactElement {
  return (
    <fieldset className="cm-rows" data-testid={testid}>
      <legend>{label}</legend>
      {rows.map((r) => (
        <div key={r.rid} className="cm-row">
          {fields.map((f) => f.kind === 'level' ? (
            <label key={f.key} className="cm-lvl">{f.label} <b>{r[f.key]}</b>
              <input type="range" min={1} max={100} value={Number(r[f.key])} onChange={(e) => onRows(rows.map((x) => (x.rid === r.rid ? { ...x, [f.key]: Number(e.target.value) } : x)))} />
            </label>
          ) : (
            <label key={f.key} className={f.kind === 'long' ? 'is-long' : ''}>{f.label}
              <input value={String(r[f.key])} onChange={(e) => onRows(rows.map((x) => (x.rid === r.rid ? { ...x, [f.key]: e.target.value } : x)))} />
            </label>
          ))}
          <button type="button" className="cm-row__x" aria-label={`Remove from ${label.toLowerCase()}`} onClick={() => onRows(rows.filter((x) => x.rid !== r.rid))}><Icon n="x" s={14} /></button>
        </div>
      ))}
      {rows.length >= max ? null : <button type="button" className="mtm__btn" onClick={() => onRows([...rows, { ...blank, rid: rid() }])} data-testid={`${testid}-add`}>+ Add</button>}
    </fieldset>
  );
}

function Editor({ mine, onClose, reload }: { mine: Mine; onClose: () => void; reload: () => Promise<void> }): React.ReactElement {
  const [d, setD] = useState<Draft>(() => draftOf(mine));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [work, setWork] = useState({ title: '', tag: '' });
  const set = (patch: Partial<Draft>): void => setD((x) => ({ ...x, ...patch }));
  const saved = mine.portfolio !== null;
  const save = async (): Promise<boolean> => {
    setBusy(true);
    const r = await api('PUT', 'community/mine', {
      ...d, skills: strip(d.skills), jobs: strip(d.jobs), education: strip(d.education), awards: strip(d.awards), testimonials: strip(d.testimonials), services: strip(d.services),
    });
    setBusy(false);
    if (!r.ok) { setError(r.error); return false; }
    setError(null);
    await reload();
    return true;
  };
  const upload = async (file: File, then: (fileId: string) => Promise<{ ok: boolean; error?: string }>): Promise<void> => {
    setBusy(true);
    const up = await uploadFile(file, { kind: 'picture' });
    if (!up.ok) { setBusy(false); toast(`${file.name} was not uploaded: ${up.error}`); return; }
    const r = await then(up.file.id);
    setBusy(false);
    if (!r.ok) { toast(r.error ?? 'Not saved'); return; }
    await reload();
  };
  const moveWork = async (id: string, by: number): Promise<void> => {
    const ids = mine.works.map((w) => w.id);
    const i = ids.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j] ?? '', ids[i] ?? ''];
    const r = await api('PUT', 'community/mine/works-order', { ids });
    if (!r.ok) toast(r.error); else await reload();
  };
  const input = (key: keyof Draft, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <label className={wide ? 'is-w' : ''}>{label}<input value={String(d[key])} onChange={(e) => set({ [key]: e.target.value } as Partial<Draft>)} data-testid={`cm-ed-${key}`} {...props} /></label>
  );
  return (
    <Overlay label="Your portfolio" onClose={onClose} wide testid="cm-editor">
      <h3>Your portfolio</h3>
      <p className="sb">Studios see this once you publish it. Years, rates and skill levels are shown as your own words.</p>
      <div className="cm-f">
        {input('name', 'Name', { maxLength: 120 })}
        {input('role', 'What you do', { maxLength: 80, placeholder: 'e.g. Costume Illustrator' })}
        <label>Craft<select value={d.category} onChange={(e) => set({ category: e.target.value as Category })} data-testid="cm-ed-category">{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        {input('city', 'City', { maxLength: 80, placeholder: 'e.g. Mumbai, IN' })}
        {input('caption', 'One line about your work', { maxLength: 160 }, true)}
        <label className="is-w">About you<textarea value={d.bio} maxLength={1200} onChange={(e) => set({ bio: e.target.value })} data-testid="cm-ed-bio" /></label>
        {input('years', 'Years of experience', { inputMode: 'numeric', maxLength: 2 })}
        {input('instagram', 'Instagram handle', { maxLength: 31, placeholder: '@yourname' })}
        {input('rateText', 'Rate', { maxLength: 40, placeholder: 'e.g. ₹3,500' })}
        {input('ratePer', 'Per', { maxLength: 40, placeholder: 'e.g. / design' })}
        {input('tags', 'Tags, separated by commas', { placeholder: 'Period drama, Croquis' }, true)}
        {input('tools', 'Tools, separated by commas', { placeholder: 'Gouache, Procreate' }, true)}
      </div>
      <Rows label="Skills (as you rate them)" rows={d.skills} onRows={(skills) => set({ skills })} fields={[{ key: 'name', label: 'Skill' }, { key: 'level', label: 'Level', kind: 'level' }]} blank={{ name: '', level: 70 }} max={8} testid="cm-ed-skills" />
      <Rows label="Jobs" rows={d.jobs} onRows={(jobs) => set({ jobs })} fields={[{ key: 'title', label: 'Production' }, { key: 'detail', label: 'Kind and year' }, { key: 'note', label: 'What you did', kind: 'long' }]} blank={{ title: '', detail: '', note: '' }} max={8} testid="cm-ed-jobs" />
      <Rows label="Education" rows={d.education} onRows={(education) => set({ education })} fields={[{ key: 'title', label: 'School or course' }, { key: 'detail', label: 'Kind and years' }]} blank={{ title: '', detail: '' }} max={6} testid="cm-ed-education" />
      <Rows label="Awards" rows={d.awards} onRows={(awards) => set({ awards })} fields={[{ key: 'title', label: 'Award' }, { key: 'detail', label: 'Who gave it, and when' }]} blank={{ title: '', detail: '' }} max={6} testid="cm-ed-awards" />
      <Rows label="References" rows={d.testimonials} onRows={(testimonials) => set({ testimonials })} fields={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Their role' }, { key: 'quote', label: 'What they said', kind: 'long' }]} blank={{ name: '', role: '', quote: '' }} max={4} testid="cm-ed-references" />
      <Rows label="Services and rates" rows={d.services} onRows={(services) => set({ services })} fields={[{ key: 'label', label: 'Service' }, { key: 'value', label: 'Rate or terms' }]} blank={{ label: '', value: '' }} max={8} testid="cm-ed-services" />
      <div className="cm-f">
        <label className="cm-chk"><input type="checkbox" checked={d.available} onChange={(e) => set({ available: e.target.checked })} data-testid="cm-ed-available" /> Open to new projects</label>
        {input('replyTime', 'Usually replies in', { maxLength: 40, placeholder: 'e.g. about 2 hrs' })}
        <label>Next free slot<input type="date" value={d.nextFree} onChange={(e) => set({ nextFree: e.target.value })} /></label>
        {input('languages', 'Languages', { maxLength: 120, placeholder: 'English, Hindi' })}
        {input('phone', 'Phone or WhatsApp', { maxLength: 40 })}
        {input('email', 'Email for studios', { maxLength: 200, type: 'email' })}
        <label className="cm-chk is-w"><input type="checkbox" checked={d.showContact} onChange={(e) => set({ showContact: e.target.checked })} data-testid="cm-ed-showContact" /> Show my phone and email to studios (otherwise they reach you through a request)</label>
        {input('showreel', 'Showreel (YouTube link)', { placeholder: 'https://youtu.be/…' })}
        {input('behind', 'Behind the work (YouTube link)', { placeholder: 'https://youtu.be/…' })}
      </div>
      {error === null ? null : <p className="prj__note" role="alert" data-testid="cm-ed-error">{error}</p>}
      <div className="cm-act">
        <button type="button" className="mtm__btn" onClick={onClose}>Close</button>
        <button type="button" className="mtm__btn is-pri" disabled={busy} onClick={() => { void save().then((ok) => { if (ok) toast('Portfolio saved'); }); }} data-testid="cm-ed-save">Save</button>
      </div>

      <h4 className="cm-ed__h">Portrait</h4>
      {!saved ? <p className="sb">Save your details first, then add your portrait and your work.</p> : (
        <div className="cm-ed__portrait">
          {mine.portfolio?.portraitUrl ? <span className="cm-ed__thumb" style={bg(mine.portfolio.portraitUrl)} role="img" aria-label="Your portrait" /> : <span className="cm-ed__thumb is-none"><Icon n="user" s={26} /></span>}
          <label className="mtm__btn">Choose a picture<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (file !== undefined) void upload(file, async (fileId) => api('PUT', 'community/mine/portrait', { fileId }));
          }} data-testid="cm-ed-portrait" /></label>
          {mine.portfolio?.portraitFileId ? <button type="button" className="mtm__btn" onClick={() => { void api('PUT', 'community/mine/portrait', { fileId: null }).then(() => reload()); }}>Remove</button> : null}
        </div>
      )}
      <h4 className="cm-ed__h">Your work <small>{mine.works.length} of 12 · the first three are your card’s pictures</small></h4>
      {!saved ? null : (
        <>
          <ul className="cm-ed__works" data-testid="cm-ed-works">
            {mine.works.map((w, i) => (
              <li key={w.id} data-work={w.id}>
                <span className="cm-ed__thumb" style={bg(w.url)} role="img" aria-label={w.title} />
                <span><b>{w.title}</b>{w.tag === null ? null : <small>{w.tag}</small>}</span>
                <button type="button" className="mtm__btn" disabled={i === 0} aria-label={`Move ${w.title} earlier`} onClick={() => { void moveWork(w.id, -1); }}>↑</button>
                <button type="button" className="mtm__btn" disabled={i === mine.works.length - 1} aria-label={`Move ${w.title} later`} onClick={() => { void moveWork(w.id, 1); }}>↓</button>
                <button type="button" className="mtm__btn" aria-label={`Remove ${w.title}`} onClick={() => { void api('DELETE', `community/mine/works/${w.id}`).then(() => reload()); }}>Remove</button>
              </li>
            ))}
          </ul>
          {mine.works.length >= 12 ? null : (
            <div className="cm-f">
              <label>Title<input value={work.title} maxLength={120} placeholder="e.g. Ball gown, colour key" onChange={(e) => setWork({ ...work, title: e.target.value })} data-testid="cm-ed-work-title" /></label>
              <label>Tag<input value={work.tag} maxLength={40} placeholder="e.g. Croquis" onChange={(e) => setWork({ ...work, tag: e.target.value })} /></label>
              <label className="mtm__btn is-w">Add a picture<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
                const file = e.target.files?.[0]; e.target.value = '';
                if (file === undefined) return;
                if (work.title.trim() === '') { toast('Give the work a title first'); return; }
                void upload(file, async (fileId) => {
                  const r = await api('POST', 'community/mine/works', { fileId, title: work.title, tag: work.tag });
                  if (r.ok) setWork({ title: '', tag: '' });
                  return r;
                });
              }} data-testid="cm-ed-work-file" /></label>
            </div>
          )}
        </>
      )}
    </Overlay>
  );
}
