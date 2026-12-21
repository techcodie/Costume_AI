'use client';

/**
 * The remaining sections' interactive parts (prototype parity, Prompt 11):
 * Content Studio's saved scripts and its reader frame, project and house
 * cards, and the dashboard tiles.
 *
 * Every figure is the parser's or a count of rows. Content Studio writes
 * nothing with a model: a logline is typed by a person.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { approx, money } from '../lib/money';
import type { Scene } from '../lib/api';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { FluentIcon } from './FluentIcon';
import { initials } from './Monogram';
import { SectionHead } from './SectionHead';
import { ScriptBook } from './ScriptBook';
import { TOAST_EVENT } from './Toast';
import { hrefFor } from '../lib/entities';
import { Tally } from './Tally';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
async function getJson<T>(url: string): Promise<T | null> {
  const r = await fetch(url).catch(() => null);
  return r === null || !r.ok ? null : (await r.json()) as T;
}

/* ── Content Studio ─────────────────────────────────────────────────────── */

export interface StudioScript {
  id: string; filename: string | null; pageCount: number | null; sceneCount: number | null; createdAt: string; projectId: string; projectTitle: string;
  contentType: string | null; contentLabel: string | null; genre: string[]; logline: string | null; loglineAt: string | null; loglineBy: string | null;
}

export function ContentStudio({ currentProjectId }: { currentProjectId: string }): React.ReactElement {
  const [scripts, setScripts] = useState<StudioScript[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState('');
  const load = useCallback(async () => { const b = await getJson<{ scripts: StudioScript[] }>('/api/content-studio/scripts'); setScripts(b?.scripts ?? []); }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async (id: string): Promise<void> => {
    const r = await fetch(`/api/script-logline/${id}/logline`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ logline: text }) });
    if (r.ok) { setEditing(null); toast('Logline saved'); await load(); }
  };
  /* preview36's type pill colours, by the production's content type. */
  const tone = (t: string | null): string => (t === 'feature' ? 'film' : t === 'series' || t === 'web_series' || t === 'ott' ? 'series' : t === 'music_video' ? 'song' : t === 'ad_film' ? 'serial' : 'plain');
  return (
    <div className="dhome__stack cstud" data-testid="content-studio">
      {/* preview36's section head (its "AI Script Generation" pill is not copied: no script is written here, D1), without
          its title: the head line above already says Content Studio (named once, the client, 20 December). */}
      <SectionHead testid="content-studio-head"
        line="Your scripts, read as an e-book — then opened in Scene Studio, scene by scene." />
      {/* Where preview36 draws its Script Generator (parked, D1): the honest way a script comes in. */}
      <section className="cstud__box" data-testid="content-studio-add">
        <h3 className="cstud__box-title"><span className="cstud__box-icon" aria-hidden="true"><FluentIcon name="scroll" size={20} /></span>Add a script</h3>
        <p className="cstud__box-line">Upload a screenplay through Scene Studio: the parser reads its scenes, numbers, pages and speaking cast. Nothing here writes a script for you.</p>
        <Link className="button button--primary button--sm" href="/scene" data-testid="content-studio-upload">Upload in Scene Studio →</Link>
      </section>
      <h3 className="dhome__title">Saved Scripts <span className="tprof__pill" data-testid="content-studio-count">{scripts?.length ?? 0}</span></h3>
      {scripts === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : scripts.length === 0 ? <p className="tlib__empty" data-testid="content-studio-empty">No scripts yet.</p> : (
        <ul className="cstud__saved">
          {scripts.map((s) => (
            <li key={s.id} className="cstud__script" data-testid="studio-script" data-script={s.id}>
              {s.contentLabel === null ? null : <span className={`cstud__pill is-${tone(s.contentType)}`}>{s.contentLabel}</span>}
              <h4 className="cstud__script-title">{s.projectTitle}</h4>
              {editing === s.id ? (
                <div className="tlib__form-row">
                  <input className="phx__input" maxLength={300} value={text} aria-label="Logline" data-testid={`logline-input-${s.id}`} onChange={(e) => setText(e.target.value)} />
                  <button type="button" className="button button--ghost button--sm" data-testid={`logline-save-${s.id}`} onClick={() => { void save(s.id); }}>Save</button>
                </div>
              ) : <p className="cstud__tagline" data-testid={`logline-${s.id}`}>{s.logline ?? <span className="tprof__muted">No logline yet.</span>}</p>}
              <p className="cstud__meta" data-testid={`studio-figures-${s.id}`}>
                {s.genre.length === 0 ? null : <span>{s.genre.join(', ')}</span>}
                <span><b>{s.sceneCount ?? '—'}</b> scenes</span>
                <span><b>{s.pageCount ?? '—'}</b> pages</span>
              </p>
              <div className="cstud__actions">
                <Link className="cstud__act is-primary" href={hrefFor('script', s.id)} data-testid={`studio-read-${s.id}`}>Read</Link>
                {s.projectId === currentProjectId ? <Link className="cstud__act" href="/scene">→ To Scene Studio</Link> : null}
                <button type="button" className="cstud__act" data-testid={`logline-edit-${s.id}`} onClick={() => { setEditing(s.id); setText(s.logline ?? ''); }}>✎ Edit logline</button>
              </div>
              <small className="cstud__foot">{s.filename ?? 'Untitled file'} · added {s.createdAt.slice(0, 10)}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ScriptReader({ script, scenes, houseName, current }: { script: StudioScript; scenes: Scene[]; houseName: string | null; current: boolean }): React.ReactElement {
  return (
    <div className="dhome__stack" data-testid="script-reader">
      <header className="cstud__letterhead">
        <span className="tprof__muted">{houseName ?? 'No production house set'}</span>
        <strong>{script.projectTitle}</strong>
        <span className="tprof__muted" data-testid="script-reader-pages">{script.pageCount ?? '—'} {script.pageCount === 1 ? 'page' : 'pages'}, as the parser read them</span>
      </header>
      <div className="tlib__actions no-print">
        <button type="button" className="button button--ghost button--sm" onClick={() => window.print()}>Download A4 PDF</button>
        {current ? <Link className="button button--ghost button--sm" href="/scene" data-testid="script-reader-scene">Send to Scene Studio</Link>
          : <span className="tprof__muted">Switch to {script.projectTitle} to open it in Scene Studio.</span>}
      </div>
      {/* Printable: "Download A4 PDF" prints every page, one to a sheet, after
          this letterhead as the cover — never the screen it was pressed on. */}
      <ScriptBook
        scenes={scenes}
        printable
        printCover={(
          <div className="book__cover">
            {houseName === null ? null : <span className="book__cover-house">{houseName}</span>}
            <strong className="book__cover-title">{script.projectTitle}</strong>
            {script.pageCount === null ? null : <span className="book__cover-pages">{script.pageCount} {script.pageCount === 1 ? 'page' : 'pages'}, as the parser read them</span>}
          </div>
        )}
      />
    </div>
  );
}

/* ── projects and houses ────────────────────────────────────────────────── */

const STATUS_LABEL: Record<string, string> = { development: 'Development', pre_production: 'Pre-production', shooting: 'Shooting', post: 'Post', wrapped: 'Wrapped' };

/**
 * A production's status and cover, set from Projects' "Manage productions"
 * (the designer's pages as preview36, 24 November 2026: preview36's project
 * cards carry neither, so they moved from the old cards into the manage
 * table). The page reads itself again after a change, so the cards above show
 * the new status and cover.
 */
export function ProductionControls({ id, title, status }: { id: string; title: string; status: string | null }): React.ReactElement {
  const router = useRouter();
  const [value, setValue] = useState(status ?? '');
  const [busy, setBusy] = useState(false);
  const setStatus = async (next: string): Promise<void> => {
    const r = await fetch(`/api/project-status/${id}/status`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: next }) });
    if (r.ok) { setValue(next); router.refresh(); } else toast('The status was not saved.');
  };
  const setCover = async (file: File): Promise<void> => {
    setBusy(true);
    try {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { toast(up.error); return; }
      const r = await fetch(`/api/project-status/${id}/cover`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up) });
      if (r.ok) router.refresh(); else toast('The cover was not saved.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="prj__controls">
      <select className="pid__select" aria-label={`Status of ${title}`} value={value} data-testid={`project-status-${id}`} onChange={(e) => { void setStatus(e.target.value); }}>
        {value === '' ? <option value="">Not set</option> : null}
        {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <label className="button button--ghost button--sm" aria-disabled={busy}>
        Cover<span className="visually-hidden"> for {title}</span>
        <input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" disabled={busy} data-testid={`project-cover-${id}`}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void setCover(f); }} />
      </label>
    </span>
  );
}

/**
 * preview36's "Open studio" (`openProjectInStudio`): this production becomes
 * the one you are in, and Scene Studio opens on it. The production you are
 * already in simply opens.
 */
export function OpenStudio({ projectId, current }: { projectId: string; current: boolean }): React.ReactElement {
  const [busy, setBusy] = useState(false);
  if (current) return <Link className="button button--sm" href="/scene" data-testid="project-open-studio" data-project={projectId}>Open studio</Link>;
  const open = async (): Promise<void> => {
    setBusy(true);
    const r = await fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    if (r !== null && r.ok) { window.location.assign('/scene'); return; }
    setBusy(false);
    toast('The production could not be opened. Try again.');
  };
  return (
    <button type="button" className="button button--sm" disabled={busy} onClick={() => { void open(); }} data-testid="project-open-studio" data-project={projectId}>
      {busy ? 'Opening…' : 'Open studio'}
    </button>
  );
}

/**
 * A house in the directory, as the page's loader joins it: the houses overview, and — by
 * production id — each production's format, scenes and characters (the projects overview)
 * and its allocated budget (the budget overview). A figure whose read failed is null and
 * shows as "—"; nothing here is counted on the client from rows it did not read.
 */
export interface HouseCard {
  id: string; name: string; city: string | null; foundedYear: number | null; productions: number; wrapped: number;
  projects: { id: string; title: string; status: string; contentLabel?: string | null; scenes?: number | null }[];
  characters?: number | null;
  /** Summed over the productions with a script read; null when none has one, or the read failed. */
  scenes?: number | null;
  /** Each production's allocated budget, summed per currency; [] when none is allocated; null when unread. */
  budget?: { currency: string; minor: number }[] | null;
}

/** Focus the directory's own "Add a production house" field (ProductionHouses), wherever the page has put it. */
function focusAddHouse(): void {
  const field = document.getElementById('phx-new');
  if (field instanceof HTMLInputElement) {
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  }
}

/**
 * THE DIRECTORY, AS PREVIEW36 DRAWS IT (`sec-houses`, its final `houseCard` at design 18049–18058):
 * the section head with a search and "＋ Add production house", three cards a row — Details in
 * the corner, the logo, the name with its city and year, four figures (Projects, Characters,
 * Scenes, Budget), up to two productions with their format and scenes, the formats, and Profile
 * and Open project — then a dashed card to add one. preview36's "Verified" badge is invented and
 * is not drawn. The search filters the cards on name, city and format; nothing is fetched.
 */
export function HouseCards({ houses }: { houses: HouseCard[] }): React.ReactElement {
  const [rows, setRows] = useState(houses);
  const [edit, setEdit] = useState<{ id: string; city: string; year: string } | null>(null);
  const [q, setQ] = useState('');
  const save = async (): Promise<void> => {
    if (edit === null) return;
    const r = await fetch(`/api/house-place/${edit.id}/place`, { method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ city: edit.city, foundedYear: edit.year === '' ? null : Number(edit.year) }) });
    if (r.ok) { setRows((rs) => rs.map((h) => (h.id === edit.id ? { ...h, city: edit.city || null, foundedYear: edit.year === '' ? null : Number(edit.year) } : h))); setEdit(null); }
    else toast('Not saved');
  };
  const formatsOf = (h: HouseCard): string[] => [...new Set(h.projects.map((p) => p.contentLabel).filter((x): x is string => typeof x === 'string' && x !== ''))];
  const needle = q.trim().toLowerCase();
  const shown = needle === '' ? rows
    : rows.filter((h) => [h.name, h.city ?? '', ...formatsOf(h)].some((t) => t.toLowerCase().includes(needle)));
  const figure = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : String(n));
  return (
    <div className="pvr-houses">
      <SectionHead
        title="Production House Directory"
        line="Studios and producers you work with. Add them once here — then link them to any project."
        aside={(
          <>
            <input className="pvr-search" type="search" placeholder="Search name, city, format…" aria-label="Search production houses"
              value={q} onChange={(e) => setQ(e.target.value)} data-testid="house-search" />
            <button type="button" className="button button--primary button--sm" onClick={focusAddHouse} data-testid="house-add">＋ Add production house</button>
          </>
        )}
        testid="houses-head"
      />
      <ul className="pvr-house__grid" data-testid="house-cards">
        {shown.map((h) => {
          const formats = formatsOf(h);
          const budget = h.budget === undefined || h.budget === null ? '—'
            : h.budget.length === 0 ? '—' : h.budget.map((b) => approx(b.minor, b.currency)).join(' · ');
          return (
            <li key={h.id} className="pvr-house" data-testid="house-card" data-house={h.id}>
              <Link className="pvr-house__corner" href={hrefFor('house', h.id)} title="More details"><small>Details</small> ↗</Link>
              <div className="pvr-house__top">
                <span className="pvr-house__logo" aria-hidden="true">{initials(h.name)}</span>
                <div className="pvr-house__who">
                  <h3 className="pvr-house__name"><Link href={hrefFor('house', h.id)} data-testid="house-card-profile">{h.name}</Link></h3>
                  <p className="pvr-house__place">
                    <span aria-hidden="true">📍 </span>
                    {[h.city, h.foundedYear === null ? null : `Est. ${h.foundedYear}`].filter((x) => x !== null).join(' · ') || 'City and year not recorded'}
                  </p>
                  {edit?.id === h.id ? (
                    <div className="tlib__form-row">
                      <input className="phx__input" placeholder="City" aria-label="City" value={edit.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
                      <input className="phx__input" placeholder="Founded" aria-label="Founded year" inputMode="numeric" value={edit.year} onChange={(e) => setEdit({ ...edit, year: e.target.value })} />
                      <button type="button" className="button button--ghost button--sm" onClick={() => { void save(); }}>Save</button>
                    </div>
                  ) : (
                    <button type="button" className="pvr-house__edit" onClick={() => setEdit({ id: h.id, city: h.city ?? '', year: h.foundedYear === null ? '' : String(h.foundedYear) })}>Edit city and year</button>
                  )}
                </div>
              </div>
              <div className="pvr-house__stats" data-testid={`house-figures-${h.id}`}>
                <span className="pvr-house__stat" data-stat="projects"><i aria-hidden="true">🎬</i><b>{h.productions}</b><small>Projects</small></span>
                <span className="pvr-house__stat" data-stat="characters"><i aria-hidden="true">🎭</i><b>{figure(h.characters)}</b><small>Characters</small></span>
                <span className="pvr-house__stat" data-stat="scenes"><i aria-hidden="true">🎞</i><b>{figure(h.scenes)}</b><small>Scenes</small></span>
                <span className="pvr-house__stat" data-stat="budget"><i aria-hidden="true">💰</i><b>{budget}</b><small>Budget</small></span>
              </div>
              <div className="pvr-house__projects">
                {h.projects.length === 0 ? <em>No projects with you yet.</em> : h.projects.slice(0, 2).map((p) => (
                  <Link key={p.id} className="pvr-house__project" href={hrefFor('production', p.id)} data-testid="house-card-project" data-project={p.id}>
                    <b>{p.title}</b>
                    <span>{[p.contentLabel ?? null, p.scenes === undefined || p.scenes === null ? 'No script read yet' : `${p.scenes} scene${p.scenes === 1 ? '' : 's'}`].filter((x) => x !== null).join(' · ')}</span>
                  </Link>
                ))}
                <span className="pvr-house__count" data-testid={`house-stats-${h.id}`}>{h.productions} production{h.productions === 1 ? '' : 's'} · {h.wrapped} wrapped</span>
              </div>
              {formats.length === 0 ? null : (
                <div className="pvr-house__formats">{formats.map((f) => <span key={f}>{f}</span>)}</div>
              )}
              <div className="pvr-house__acts">
                <Link className="button button--secondary pvr-house__btn" href={hrefFor('house', h.id)}>Profile <span className="pvr-house__go" aria-hidden="true">→</span></Link>
                <Link className="button button--primary pvr-house__btn" href={hrefFor('house', h.id, { query: { tab: 'projects' } })} data-testid="house-card-projects">
                  Open project <span className="pvr-house__go" aria-hidden="true">→</span>
                </Link>
              </div>
            </li>
          );
        })}
        {needle === '' ? (
          <li>
            <button type="button" className="pvr-house__add" onClick={focusAddHouse} data-testid="house-add-card">
              ＋ Add production house
              <small>A name is enough — add the city and a full profile any time.</small>
            </button>
          </li>
        ) : null}
      </ul>
      {needle !== '' && shown.length === 0 ? <p className="tprof__muted" data-testid="house-search-none">No house matches “{q.trim()}”.</p> : null}
    </div>
  );
}

/* ── dashboard tiles ────────────────────────────────────────────────────── */

export function DashboardTiles(): React.ReactElement | null {
  const [t, setT] = useState<{ activeProductions: number; scenesParsed: number; vendors: number; spendThisMonth: { currency: string; totalMinor: number }[] } | null>(null);
  useEffect(() => { void getJson<NonNullable<typeof t>>('/api/dashboard-tiles').then(setT); }, []);
  if (t === null) return null;
  return (
    <div className="dhome__tiles" data-testid="dashboard-tiles">
      <div className="dhome__tile"><span className="dhome__label">Active productions</span><strong data-testid="tile-active"><Tally value={t.activeProductions} /></strong><small>not wrapped</small></div>
      <div className="dhome__tile"><span className="dhome__label">Scenes parsed</span><strong data-testid="tile-scenes"><Tally value={t.scenesParsed} /></strong><small>from each production’s script</small></div>
      <div className="dhome__tile"><span className="dhome__label">Vendors</span><strong data-testid="tile-vendors"><Tally value={t.vendors} /></strong><small>in the Tailor Network</small></div>
      <div className="dhome__tile"><span className="dhome__label">Spend this month</span><strong data-testid="tile-spend">{t.spendThisMonth.length === 0 ? 'None recorded' : <Tally value={t.spendThisMonth.map((s) => money(s.totalMinor, s.currency)).join(' · ')} />}</strong><small>current invoices only</small></div>
    </div>
  );
}
