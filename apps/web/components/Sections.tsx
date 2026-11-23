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
import { useCallback, useEffect, useState } from 'react';

import { money } from '../lib/money';
import type { Scene } from '../lib/api';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { Monogram } from './Monogram';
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
  return (
    <div className="dhome__stack" data-testid="content-studio">
      <section className="tprof__panel" data-testid="content-studio-add">
        <h3 className="tprof__panel-title">Add a script</h3>
        <p className="tprof__muted">Upload a screenplay through Scene Studio: the parser reads its scenes, numbers, pages and speaking cast. Nothing here writes a script for you.</p>
        <Link className="button button--primary button--sm" href="/scene" data-testid="content-studio-upload">Upload in Scene Studio</Link>
      </section>
      <h3 className="tprof__panel-title">Saved scripts <span className="tprof__pill" data-testid="content-studio-count">{scripts?.length ?? 0}</span></h3>
      {scripts === null ? <p className="tprof__muted" aria-busy="true">Loading…</p> : scripts.length === 0 ? <p className="tlib__empty" data-testid="content-studio-empty">No scripts yet.</p> : (
        <ul className="dbrand__grid">
          {scripts.map((s) => (
            <li key={s.id} className="dbrand__card" data-testid="studio-script" data-script={s.id}>
              {s.contentLabel === null ? null : <span className="tprof__pill">{s.contentLabel}</span>}
              <strong>{s.projectTitle}</strong>
              <span className="tprof__muted">{s.filename ?? 'Untitled file'}</span>
              {editing === s.id ? (
                <div className="tlib__form-row">
                  <input className="phx__input" maxLength={300} value={text} aria-label="Logline" data-testid={`logline-input-${s.id}`} onChange={(e) => setText(e.target.value)} />
                  <button type="button" className="button button--ghost button--sm" data-testid={`logline-save-${s.id}`} onClick={() => { void save(s.id); }}>Save</button>
                </div>
              ) : <p data-testid={`logline-${s.id}`}>{s.logline ?? <span className="tprof__muted">No logline yet.</span>}</p>}
              <span className="tprof__muted" data-testid={`studio-figures-${s.id}`}>
                {s.genre.length === 0 ? '' : `${s.genre.join(', ')} · `}{s.sceneCount ?? '—'} scenes · {s.pageCount ?? '—'} pages · {s.createdAt.slice(0, 10)}
              </span>
              <div className="tlib__actions">
                <Link className="button button--ghost button--sm" href={hrefFor('script', s.id)} data-testid={`studio-read-${s.id}`}>Read</Link>
                {s.projectId === currentProjectId ? <Link className="button button--ghost button--sm" href="/scene">Open in Scene Studio</Link> : null}
                <button type="button" className="button button--ghost button--sm" data-testid={`logline-edit-${s.id}`} onClick={() => { setEditing(s.id); setText(s.logline ?? ''); }}>Edit logline</button>
              </div>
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
        <span className="tprof__muted" data-testid="script-reader-pages">{script.pageCount ?? '—'} pages, as the parser read them</span>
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
            {script.pageCount === null ? null : <span className="book__cover-pages">{script.pageCount} pages, as the parser read them</span>}
          </div>
        )}
      />
    </div>
  );
}

/* ── projects and houses ────────────────────────────────────────────────── */

const STATUS_LABEL: Record<string, string> = { development: 'Development', pre_production: 'Pre-production', shooting: 'Shooting', post: 'Post', wrapped: 'Wrapped' };
interface ProjectCard { id: string; title: string; status: string; director: string | null; contentLabel: string | null; houseName: string | null; scenes: number | null; coverUrl: string | null; progress: { done: number; of: number } | null }

export function ProjectCards({ projects, currentProjectId }: { projects: ProjectCard[]; currentProjectId: string }): React.ReactElement {
  const [rows, setRows] = useState(projects);
  const setStatus = async (id: string, status: string): Promise<void> => {
    const r = await fetch(`/api/project-status/${id}/status`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
    if (r.ok) setRows((rs) => rs.map((p) => (p.id === id ? { ...p, status } : p)));
  };
  const setCover = async (id: string, file: File): Promise<void> => {
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { toast(up.error); return; }
    const r = await fetch(`/api/project-status/${id}/cover`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up) });
    if (r.ok) { const { coverUrl } = (await r.json()) as { coverUrl: string }; setRows((rs) => rs.map((p) => (p.id === id ? { ...p, coverUrl } : p))); }
  };
  return (
    <ul className="cstud__cards cstud__cards--projects" data-testid="project-cards">
      {rows.map((p) => (
        <li key={p.id} className="cstud__card" data-testid="project-card" data-project={p.id}>
          <div className="cstud__cover">{p.coverUrl === null ? <span className="cstud__type-cover">{p.title}</span> : <img src={p.coverUrl} alt="" />}</div>
          <select className="pid__select" aria-label={`Status of ${p.title}`} value={p.status} data-testid={`project-status-${p.id}`} onChange={(e) => { void setStatus(p.id, e.target.value); }}>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <strong>{p.title}</strong>
          <span className="tprof__muted">{[p.houseName, p.contentLabel, p.scenes === null ? null : `${p.scenes} scenes`].filter((x) => x !== null).join(' · ')}</span>
          {p.director === null ? null : <span className="tprof__muted">Director: {p.director}</span>}
          <span className="tprof__muted" data-testid={`project-progress-${p.id}`}>{p.progress === null ? 'Progress: no single script to measure' : `Stages ${p.progress.done} of ${p.progress.of}`}</span>
          <div className="tlib__actions">
            <label className="button button--ghost button--sm">Cover<input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void setCover(p.id, f); }} /></label>
            <Link className="button button--ghost button--sm" href={hrefFor('production', p.id)} data-testid="project-card-profile">Profile</Link>
            {p.id === currentProjectId ? <Link className="button button--primary button--sm" href="/scene">Open Studio</Link> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

interface HouseCard { id: string; name: string; city: string | null; foundedYear: number | null; productions: number; wrapped: number; projects: { id: string; title: string; status: string }[] }

export function HouseCards({ houses }: { houses: HouseCard[] }): React.ReactElement {
  const [rows, setRows] = useState(houses);
  const [edit, setEdit] = useState<{ id: string; city: string; year: string } | null>(null);
  const save = async (): Promise<void> => {
    if (edit === null) return;
    const r = await fetch(`/api/house-place/${edit.id}/place`, { method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ city: edit.city, foundedYear: edit.year === '' ? null : Number(edit.year) }) });
    if (r.ok) { setRows((rs) => rs.map((h) => (h.id === edit.id ? { ...h, city: edit.city || null, foundedYear: edit.year === '' ? null : Number(edit.year) } : h))); setEdit(null); }
    else toast('Not saved');
  };
  return (
    <ul className="cstud__cards" data-testid="house-cards">
      {rows.map((h) => (
        <li key={h.id} className="cstud__card" data-testid="house-card" data-house={h.id}>
          <div className="tlib__heading"><Monogram name={h.name} /> <strong><Link href={hrefFor('house', h.id)} data-testid="house-card-profile">{h.name}</Link></strong></div>
          <span className="tprof__muted">{[h.city, h.foundedYear === null ? null : `est. ${h.foundedYear}`].filter((x) => x !== null).join(' · ') || 'City and year not recorded'}</span>
          <span data-testid={`house-stats-${h.id}`}>{h.productions} production{h.productions === 1 ? '' : 's'} · {h.wrapped} wrapped</span>
          {h.projects.length === 0 ? null : <ul className="tprof__muted">{h.projects.map((p) => <li key={p.id}><Link href={hrefFor('production', p.id)} data-testid="house-card-project" data-project={p.id}>{p.title}</Link></li>)}</ul>}
          {edit?.id === h.id ? (
            <div className="tlib__form-row">
              <input className="phx__input" placeholder="City" aria-label="City" value={edit.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
              <input className="phx__input" placeholder="Founded" aria-label="Founded year" inputMode="numeric" value={edit.year} onChange={(e) => setEdit({ ...edit, year: e.target.value })} />
              <button type="button" className="button button--ghost button--sm" onClick={() => { void save(); }}>Save</button>
            </div>
          ) : <button type="button" className="button button--ghost button--sm" onClick={() => setEdit({ id: h.id, city: h.city ?? '', year: h.foundedYear === null ? '' : String(h.foundedYear) })}>Edit city and year</button>}
        </li>
      ))}
    </ul>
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
