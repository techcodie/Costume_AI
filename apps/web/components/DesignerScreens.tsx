'use client';

/**
 * Designer Home's interactive screens that are more than a plain library:
 * AI Research (preview36's `dw-research`), Clients (6035–6104) and Brands
 * (6140–6211).
 *
 * AI RESEARCH, as preview36 draws it (the designer's pages as preview36,
 * 23–24 November 2026): "Private AI Research", then the Costume AI Research
 * box — here the working research itself, the same panel the Menu bar's pill
 * opens (components/ResearchPanel.tsx), so the two cannot drift apart; a
 * question asked from Designer House's Overview bar arrives as `?q=` and is
 * asked as the panel opens — then "Recent Research": your research notes.
 * The quick note that sat on the Overview is the first row of that list, so
 * a note is written where the notes are; "Add details" opens the rest of a
 * note. Notes are private to their author (the API enforces it).
 */
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';

import { ago } from '../lib/designer-overview';
import { hrefFor } from '../lib/entities';
import { money } from '../lib/money';
import { addedBy } from '../lib/tailors';
import { ConfirmAction } from './ConfirmAction';
import { FluentIcon } from './FluentIcon';
import { LibraryGrid } from './LibraryGrid';
import { LineArt } from './LineArt';
import { Monogram, initials } from './Monogram';
import { ResearchPanel } from './ResearchPanel';
import { TitleHead } from './TitleHead';
import { TOAST_EVENT } from './Toast';

/* ── research notes ─────────────────────────────────────────────────────── */

interface Note {
  id: string; title: string; body: string | null; sources: string[]; tags: string[]; projectId: string | null;
  createdAt: string; createdBy: string;
}

const hostOf = (s: string): string => { try { return new URL(s).hostname; } catch { return s; } };

export function ResearchNotes({ projects, persona = null, question = null }: {
  projects: readonly { id: string; title: string }[];
  /** The account's role, so the research panel's tag tray offers only pages this person can open. */
  persona?: string | null;
  /** A question sent from the Overview's "Ask Costume AI" bar (`?q=`), asked as the panel opens. */
  question?: string | null;
}): React.ReactElement {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  const detailsId = useId();
  const [form, setForm] = useState({ title: '', body: '', sources: '', tags: '', projectId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch('/api/research-notes').catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setNotes(((await r.json()) as { items: Note[] }).items);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (form.title.trim() === '') { setError('Write the note first.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/research-notes', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim().slice(0, 200), body: form.body.trim() || null,
          sources: form.sources.split(/\s+/).map((x) => x.trim()).filter((x) => x !== ''),
          tags: form.tags.split(',').map((t) => t.trim()).filter((t) => t !== ''),
          projectId: form.projectId === '' ? null : form.projectId,
        }),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
      setForm({ title: '', body: '', sources: '', tags: '', projectId: '' }); setError(null); setMore(false);
      window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: 'Note saved to Research' }));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const shown = (notes ?? []).filter((n) => {
    const q = query.trim().toLowerCase();
    return q === '' || [n.title, n.body ?? '', ...n.tags, ...n.sources].join(' ').toLowerCase().includes(q);
  });
  const projectTitle = (id: string | null): string | null => (id === null ? null : projects.find((p) => p.id === id)?.title ?? null);
  const now = new Date();

  return (
    <div className="dhr" data-testid="research">
      <header className="dhr__head">
        <h3 className="dhr__title">Private AI Research</h3>
        <p className="dhr__line">Ask anything costume, history, fashion-related. Your questions and notes stay private to you.</p>
      </header>

      <div className="dhr__box" data-testid="research-box">
        <ResearchPanel mode="page" persona={persona} initialQuestion={question ?? undefined} />
      </div>

      <section className="dhr__recent" aria-labelledby={`${detailsId}-recent`}>
        <div className="dhr__recent-head">
          <h3 className="dhome__title" id={`${detailsId}-recent`}>Recent Research {notes === null ? null : <span className="tprof__pill">{shown.length}</span>}</h3>
          <input type="search" className="phx__input dhr__search" placeholder="Search notes…" aria-label="Search notes"
            value={query} data-testid="research-note-search" onChange={(e) => setQuery(e.target.value)} />
        </div>

        <form className="dhr__quick" onSubmit={(e) => { void save(e); }} data-testid="research-form">
          <label className="visually-hidden" htmlFor={`${detailsId}-title`}>Add a research note</label>
          <input id={`${detailsId}-title`} className="phx__input dhr__quick-title" placeholder="Jot a research note — private to you" value={form.title}
            maxLength={200} data-testid="research-note-title" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          <button type="button" className="button button--ghost button--sm" aria-expanded={more} aria-controls={`${detailsId}-more`}
            data-testid="research-note-more" onClick={() => setMore((m) => !m)}>{more ? 'Fewer details' : 'Add details'}</button>
          <button type="submit" className="button button--sm" disabled={busy} data-testid="research-note-save">Save note</button>
          <div className="dhr__more" id={`${detailsId}-more`} hidden={!more}>
            <textarea className="phx__input" rows={3} placeholder="What you found" value={form.body} maxLength={20000}
              aria-label="Note" data-testid="research-note-body" onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
            <input className="phx__input" placeholder="Sources — https:// links, separated by spaces" value={form.sources}
              aria-label="Sources" data-testid="research-note-sources" onChange={(e) => setForm((f) => ({ ...f, sources: e.target.value }))} />
            <div className="dhr__more-row">
              <input className="phx__input" placeholder="Tags, comma-separated" value={form.tags} aria-label="Tags"
                data-testid="research-note-tags" onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))} />
              <select className="pid__select" value={form.projectId} aria-label="Tag to production"
                onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}>
                <option value="">Not tagged to a production</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </div>
          </div>
        </form>
        {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
        {failed ? <p className="tprof__error" role="alert">Your notes could not be read.</p> : null}
        {notes !== null && notes.length === 0 ? (
          <div className="libgrid__empty" data-testid="research-empty"><LineArt name="document" /><p>Notes you keep while researching a period, a craft or a place go here.</p></div>
        ) : null}

        <ul className="dhr__list">
          {shown.map((n) => {
            const where = projectTitle(n.projectId);
            const line = [
              n.sources.length === 0 ? null : `${n.sources.length} source${n.sources.length === 1 ? '' : 's'}`,
              where === null ? null : `saved to “${where}”`,
              ...n.tags,
            ].filter((x): x is string => x !== null);
            return (
              <li key={n.id} className="dhr__row" data-testid="research-note" data-note={n.id}>
                <span className="dhr__row-icon" aria-hidden="true"><FluentIcon name="scroll" size={15} lazy /></span>
                <span className="dhr__row-what">
                  <b>{n.title}</b>
                  {line.length === 0 ? null : <small>{line.join(' · ')}</small>}
                  {n.body === null ? null : <span className="dhr__row-body">{n.body}</span>}
                  {n.sources.length === 0 ? null : (
                    <span className="dhr__row-links">{n.sources.map((x) => <a key={x} href={x} target="_blank" rel="noopener noreferrer">{hostOf(x)} ↗</a>)}</span>
                  )}
                </span>
                <span className="dhr__row-side">
                  <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}>{ago(n.createdAt, now)}</time>
                  <ConfirmAction label="Delete" confirmLabel="Delete note" consequence={`Delete “${n.title}”? It cannot be undone.`}
                    onConfirm={() => { void fetch(`/api/research-notes/${n.id}`, { method: 'DELETE' }).then(load); }}
                    testid={`research-delete-${n.id}`} className="button button--ghost button--small" />
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/* ── clients ────────────────────────────────────────────────────────────── */

interface House { id: string; name: string; retired: boolean; projectCount: number }
interface Project { id: string; title: string; productionHouseId: string | null }

/* What each client was billed this financial year (preview36 7632, "YTD revenue"), as the API sums it. */
interface BilledTotal { currency: string; totalMinor: number; bills: number }
interface Billed { financialYear: { from: string; to: string }; clients: { kind: 'house' | 'personal'; id: string; totals: BilledTotal[] }[] }

const longDay = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * The figure, only where there are bills to make it: sent and paid sales bills
 * issued this financial year (from 1 April), one amount per currency, never
 * added across. The API leaves out a client with none, so no zero is drawn.
 */
function BilledThisYear({ totals, from, testid }: { totals: BilledTotal[]; from: string; testid: string }): React.ReactElement {
  const bills = totals.reduce((n, t) => n + t.bills, 0);
  return (
    <span className="ledger-figure" data-testid={testid}>
      <span className="ledger-figure__label">Billed this financial year</span>
      <b className="ledger-figure__value">{totals.map((t) => money(t.totalMinor, t.currency)).join(' · ')}</b>
      <span className="ledger-figure__sub">{bills} bill{bills === 1 ? '' : 's'} since {longDay(from)}</span>
    </span>
  );
}

/**
 * CLIENTS, AS PREVIEW36 DRAWS `dw-clients` (design 7632–7660): "Clients" and its line with
 * "+ Add Client"; the two sub-tabs with their counts; each production house as a card — its
 * initials, its name, the productions linked to it, the "Production House" pill and, where
 * there are bills, what it was billed this financial year (preview36's "YTD revenue": here
 * it says what it is, billed, not received). "+ Add Client" opens the personal clients with
 * their form showing; a house is added on the directory.
 */
export function DesignerClients(): React.ReactElement {
  const [sub, setSub] = useState<'houses' | 'personal'>('houses');
  const [houses, setHouses] = useState<House[] | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [failed, setFailed] = useState(false);
  const [personalCount, setPersonalCount] = useState<number | null>(null);
  const [billed, setBilled] = useState<Billed | null>(null);
  /** Bumped by "+ Add Client": the personal list is drawn afresh with its add form open. */
  const [adds, setAdds] = useState(0);

  useEffect(() => {
    void Promise.all([fetch('/api/production-houses'), fetch('/api/projects'), fetch('/api/personal-clients')]).then(async ([h, p, c]) => {
      if (!h.ok || !p.ok) { setFailed(true); return; }
      setHouses(((await h.json()) as { houses: House[] }).houses.filter((x) => !x.retired));
      setProjects(((await p.json()) as { projects: Project[] }).projects);
      if (c.ok) setPersonalCount(((await c.json()) as { count: number }).count);
    }).catch(() => setFailed(true));
    // A figure that could not be read is not drawn; the rows stay as they are.
    void fetch('/api/sales-bills/by-client').then(async (r) => { if (r.ok) setBilled((await r.json()) as Billed); }).catch(() => undefined);
  }, []);
  const billedFor = (kind: 'house' | 'personal', id: string): BilledTotal[] | undefined =>
    billed?.clients.find((c) => c.kind === kind && c.id === id)?.totals;

  return (
    <div className="pvr-clients" data-testid="designer-clients">
      {/* No title: the page's head line already says Clients (named once, the client, 20 December). */}
      <TitleHead
        line="Production house relationships and your personal clientele."
        aside={<button type="button" className="button button--primary button--sm" data-testid="clients-add" onClick={() => { setSub('personal'); setAdds((n) => n + 1); }}>+ Add Client</button>}
        testid="clients-head"
      />
      <div className="pvr-clients__tabs" role="group" aria-label="Which clients">
        <button type="button" className={`pvr-clients__tab${sub === 'houses' ? ' is-on' : ''}`} aria-pressed={sub === 'houses'} data-testid="clients-sub-houses" onClick={() => { setSub('houses'); setAdds(0); }}>
          <i aria-hidden="true">🎬</i> Production Houses {houses === null ? null : <span className="pvr-clients__num">{houses.length}</span>}
        </button>
        <button type="button" className={`pvr-clients__tab${sub === 'personal' ? ' is-on' : ''}`} aria-pressed={sub === 'personal'} data-testid="clients-sub-personal" onClick={() => setSub('personal')}>
          <i aria-hidden="true">🔒</i> Personal Clients {personalCount === null ? null : <span className="pvr-clients__num">{personalCount}</span>}
        </button>
      </div>
      {sub === 'houses' ? (
        <div data-testid="clients-houses">
          {failed ? <p className="tprof__error" role="alert">The houses could not be read.</p> : null}
          {houses !== null && houses.length === 0 ? (
            <p className="tprof__muted" data-testid="clients-houses-empty">No production houses yet. <Link href="/houses">Add one on Production Houses.</Link></p>
          ) : null}
          <ul className="pvr-clients__grid">
            {(houses ?? []).map((h) => {
              const linked = projects.filter((p) => p.productionHouseId === h.id);
              const totals = billedFor('house', h.id);
              return (
                <li key={h.id} className="pvr-client" data-testid="clients-house" data-house={h.id}>
                  <span className="pvr-client__av" aria-hidden="true">{initials(h.name)}</span>
                  <span className="pvr-client__who">
                    <Link href={hrefFor('house', h.id)} className="pvr-client__name" data-testid={`clients-house-open-${h.id}`}>{h.name}</Link>
                    <small>{linked.length === 0 ? 'No productions linked' : linked.map((p) => p.title).join(', ')}</small>
                    <span className="pvr-client__pill">Production House</span>
                  </span>
                  {totals === undefined || billed === null ? null
                    : <BilledThisYear totals={totals} from={billed.financialYear.from} testid={`clients-billed-${h.id}`} />}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <section className="tprof__panel pvr-clients__personal">
          <LibraryGrid key={`personal-${adds}`} startAdding={adds > 0}
            listUrl="/api/personal-clients" itemBase="/api/personal-clients" noun="client" layout="list" monogram search
            testid="personal-clients" exportName="personal-clients.csv"
            empty={{ line: 'People you design for outside a production go here.', lineArt: 'garment' }}
            fields={[
              { key: 'name', label: 'Name', kind: 'text', required: true, max: 120 },
              { key: 'focus', label: 'Focus', kind: 'text', max: 120 },
              { key: 'city', label: 'City', kind: 'text', max: 120 },
              { key: 'email', label: 'Email', kind: 'text', max: 200 },
              { key: 'phone', label: 'Phone', kind: 'text', max: 60 },
              { key: 'note', label: 'Note', kind: 'textarea', max: 1000 },
            ]}
            metaKeys={['focus', 'city', 'email', 'phone']}
            // The per-row slot carries the billed figure (preview36's per-client money); LibraryGrid itself is unchanged.
            itemAction={(it) => {
              const totals = billedFor('personal', it.id);
              return totals === undefined || billed === null ? null
                : <BilledThisYear totals={totals} from={billed.financialYear.from} testid={`clients-billed-${it.id}`} />;
            }} />
        </section>
      )}
    </div>
  );
}

/* ── brands ─────────────────────────────────────────────────────────────── */

interface Brand {
  id: string; name: string; city: string | null; sinceYear: number | null; description: string | null; categories: string[];
  favourite: boolean; imageUrl: string | null; createdAt: string; createdBy: string;
}

export function BrandsBoard({ projects }: { projects: readonly { id: string; title: string }[] }): React.ReactElement {
  const [brands, setBrands] = useState<Brand[] | null>(null);
  const [links, setLinks] = useState<{ brandId: string; projectId: string; title: string }[]>([]);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState({ open: false, name: '', city: '', sinceYear: '', description: '', categories: '' });
  const [linking, setLinking] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [b, l] = await Promise.all([fetch('/api/brands').catch(() => null), fetch('/api/brand-productions').catch(() => null)]);
    if (b === null || !b.ok) { setFailed(true); return; }
    setBrands(((await b.json()) as { items: Brand[] }).items);
    if (l !== null && l.ok) setLinks(((await l.json()) as { links: typeof links }).links);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byBrand = useMemo(() => {
    const m = new Map<string, { projectId: string; title: string }[]>();
    for (const l of links) m.set(l.brandId, [...(m.get(l.brandId) ?? []), { projectId: l.projectId, title: l.title }]);
    return m;
  }, [links]);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (form.name.trim() === '') { setError('Give the brand a name.'); return; }
    const r = await fetch('/api/brands', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: form.name.trim(), city: form.city.trim() || null,
        sinceYear: form.sinceYear.trim() === '' ? null : Number(form.sinceYear),
        description: form.description.trim() || null,
        categories: form.categories.split(',').map((c) => c.trim()).filter((c) => c !== ''),
      }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
    setForm({ open: false, name: '', city: '', sinceYear: '', description: '', categories: '' }); setError(null);
    await load();
  };

  const toggle = async (b: Brand): Promise<void> => {
    await fetch(`/api/brands/${b.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ favourite: !b.favourite }) });
    await load();
  };
  const link = async (brandId: string): Promise<void> => {
    const projectId = linking[brandId];
    if (projectId === undefined || projectId === '') return;
    await fetch(`/api/brands/${brandId}/productions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }) });
    setLinking((m) => ({ ...m, [brandId]: '' }));
    await load();
  };

  return (
    <section className="tprof__panel" data-testid="brands">
      <div className="tprof__panel-head">
        <h3 className="tprof__panel-title">Favourite brands {brands === null ? null : <span className="tprof__pill">{brands.length}</span>}</h3>
        <button type="button" className="button button--sm" data-testid="brands-add" onClick={() => setForm((f) => ({ ...f, open: !f.open }))}>
          {form.open ? 'Close' : '+ Add Brand'}
        </button>
      </div>
      {form.open ? (
        <form className="libgrid__form" onSubmit={(e) => { void add(e); }} data-testid="brands-form">
          <label className="libgrid__field"><span className="phx__label">Name</span>
            <input className="phx__input" value={form.name} maxLength={120} data-testid="brands-name" onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">City (optional)</span>
            <input className="phx__input" value={form.city} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Since (optional)</span>
            <input className="phx__input" inputMode="numeric" value={form.sinceYear} data-testid="brands-since" onChange={(e) => setForm((f) => ({ ...f, sinceYear: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Categories, comma-separated</span>
            <input className="phx__input" value={form.categories} onChange={(e) => setForm((f) => ({ ...f, categories: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Description (optional)</span>
            <input className="phx__input" value={form.description} maxLength={1000} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></label>
          <button type="submit" className="button button--sm" data-testid="brands-save">Save brand</button>
        </form>
      ) : null}
      {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The brands could not be read. That is a failed request, not an empty list.</p> : null}
      {brands !== null && brands.length === 0 ? (
        <div className="libgrid__empty" data-testid="brands-empty"><LineArt name="garment" /><p>Labels and houses you return to for reference go here.</p></div>
      ) : null}
      <ul className="dbrand__grid">
        {(brands ?? []).map((b) => {
          const worked = byBrand.get(b.id) ?? [];
          return (
            <li key={b.id} className="dbrand__card" data-testid="brand" data-brand={b.id}>
              <div className="dbrand__head">
                {b.imageUrl === null ? <Monogram name={b.name} size="md" /> : <img src={b.imageUrl} alt={`${b.name} logo`} className="dbrand__logo" />}
                <div>
                  <h4 className="dbrand__name">{b.name}</h4>
                  <span className="tpat__meta">{[b.city, b.sinceYear === null ? null : `since ${b.sinceYear}`].filter((x) => x !== null).join(' · ')}</span>
                </div>
                <button type="button" className={`dbrand__fav${b.favourite ? ' is-on' : ''}`} aria-pressed={b.favourite}
                  aria-label={b.favourite ? `Remove ${b.name} from favourites` : `Mark ${b.name} as a favourite`}
                  data-testid={`brand-fav-${b.id}`} onClick={() => { void toggle(b); }}>★</button>
              </div>
              {b.description === null ? null : <p className="treq__spec">{b.description}</p>}
              {b.categories.length === 0 ? null : <div className="tlib__tags">{b.categories.map((c) => <span key={c}>{c}</span>)}</div>}
              <span className="tprof__mono" data-testid={`brand-worked-${b.id}`}>
                Worked with {worked.length} production{worked.length === 1 ? '' : 's'}{worked.length === 0 ? '' : `: ${worked.map((w) => w.title).join(', ')}`}
              </span>
              <div className="tprof__inline">
                <select className="pid__select" value={linking[b.id] ?? ''} aria-label={`Link ${b.name} to a production`}
                  data-testid={`brand-link-select-${b.id}`} onChange={(e) => setLinking((m) => ({ ...m, [b.id]: e.target.value }))}>
                  <option value="">Link a production…</option>
                  {projects.filter((p) => !worked.some((w) => w.projectId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
                <button type="button" className="button button--ghost button--small" data-testid={`brand-link-${b.id}`} onClick={() => { void link(b.id); }}>Link</button>
                <ConfirmAction label="Delete" confirmLabel="Delete brand" consequence={`Remove ${b.name}? It cannot be undone.`}
                  onConfirm={() => { void fetch(`/api/brands/${b.id}`, { method: 'DELETE' }).then(load); }}
                  testid={`brand-delete-${b.id}`} className="button button--ghost button--small" />
              </div>
              <span className="tprof__who">{addedBy(b.createdBy, b.createdAt)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
