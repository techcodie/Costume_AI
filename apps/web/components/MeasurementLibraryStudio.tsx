'use client';

/**
 * THE MEASUREMENT LIBRARY, AS THE TEACHER DREW IT (27 November 2026).
 *
 * Every character of the production, every actor and client, as a size card:
 * the figure with its chest, waist and hips, the size read off the studio's
 * chart, four headline measurements and how many of the thirty-four are
 * taken. A card opens the full page. Its top is a folder (29 November 2026):
 * a Profile tab — the size with its IND, EU, UK and US names, contacts, height
 * and actions beside a guide figure — and three measuring tabs, Front & back,
 * Tops and Bottoms, each a short coded list drawn on guide photographs. Below
 * it: project sets, guidance by garment, where each measurement sits on the
 * Indian chart, the chart itself (editable) and its EU/UK/US table, a training
 * video, project measurement sets, and the measurements in four groups with
 * notes. A person's reference pictures, arranged, follow.
 *
 * ON THE SERVER (0142, /api/measurement-library). A person's own measurements
 * are the rows the rest of the app reads, saved whole a moment after a change
 * through the existing measurement routes, keeping what this page does not
 * show (body type, shoe size, sizes as written). A client's are kept on an
 * actor record, made the first time the client is measured. A set's are its
 * own. Nothing here is a number nobody measured: a size shows only when the
 * measurements put the person on the chart, and the generic chart says it is
 * generic until the studio saves its own.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  CARD_PALETTES, FIELD_GROUPS, FOLDER_TABS, LIBRARY_GROUPS, PHOTO_SRC, SIZE_UNIVERSE, VIEWS, conversion, genericCharts, measuredCount, measurementCodes,
  nominalScale, recommend, shown, youtubeId, zoneScale, type ChartRow, type FolderTab, type Gender, type GroupName, type Mark, type MeasureKey, type Measures,
} from '../lib/measurement-library';
import { References, type PersonRow } from './DesignerCreate';
import { W, useWordOf } from './site/Words';
import { TOAST_EVENT } from './Toast';

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };

type Kind = 'character' | 'performer' | 'client';
interface Profile { role: string | null; gender: Gender | null; groups: string[]; phone: string | null; city: string | null; groupNotes: Partial<Record<GroupName, string>> }
type Measurements = Measures & { notes?: string | null; bodyType?: string | null; shoeSize?: string | null; preferredUnit?: string };
interface Person { kind: Kind; id: string; name: string; performerId?: string | null; measurements: Measurements | null; measuredAt: string | null; profile: Profile; setCount: number }
interface MSet { id: string; projectLabel: string; movie: string | null; scene: string | null; measurements: Measures; groupNotes: Partial<Record<GroupName, string>>; note: string | null; measuredOn: string | null }
interface Library { projectTitle: string | null; people: Person[]; charts: Partial<Record<Gender, ChartRow[]>>; trainingVideoId: string | null }

const KEY_ORDER: readonly MeasureKey[] = FIELD_GROUPS.flatMap((g) => g.fields.map((f) => f.key));
/** What the measurement routes always read: every base number, so a save sends them all. */
const ALWAYS_SENT = ['heightCm', 'weightKg', 'chestCm', 'waistCm', 'hipsCm', 'shoulderWidthCm', 'sleeveLengthCm', 'inseamCm', 'neckCm', 'armLengthCm', 'thighCm'] as const;
const kindLabel: Record<Kind, string> = { character: 'Character', performer: 'Actor', client: 'Client' };
const keyOf = (p: { kind: Kind; id: string }): string => `${p.kind}:${p.id}`;
const day = (iso: string | null): string => (iso === null ? '' : new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
const palette = (i: number): React.CSSProperties => {
  const p = CARD_PALETTES[i % CARD_PALETTES.length] ?? CARD_PALETTES[0] ?? ['#ffe9a8', '#f7c96b', '#5a3d00'];
  return { '--a': p[0], '--b': p[1], '--k': p[2] } as React.CSSProperties;
};

async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) {
      const a = answer as { error?: string; detail?: string[] };
      return { ok: false, error: a.detail !== undefined && a.detail.length > 0 ? a.detail.join('; ') : a.error ?? `The studio answered ${r.status}.` };
    }
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}

/** Saves the newest value a moment after the last change; a change during a save is sent after it. */
function useSaver<T>(send: (v: T) => Promise<string | null>): { state: 'saved' | 'saving' | 'error'; error: string | null; schedule: (v: T) => void; flush: () => Promise<void> } {
  const [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<{ v: T } | null>(null);
  const timer = useRef<number | null>(null);
  const flight = useRef<Promise<void> | null>(null);
  const sendRef = useRef(send);
  sendRef.current = send;
  const flush = useCallback(async (): Promise<void> => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    if (flight.current !== null) await flight.current;
    const next = latest.current;
    if (next === null) return;
    latest.current = null;
    setState('saving');
    const run = (async () => {
      const problem = await sendRef.current(next.v);
      if (problem !== null) { setState('error'); setError(problem); return; }
      setError(null);
      setState(latest.current === null ? 'saved' : 'saving');
    })();
    flight.current = run;
    await run;
    flight.current = null;
    if (latest.current !== null && timer.current === null) await flush();
  }, []);
  const schedule = useCallback((v: T) => {
    latest.current = { v };
    setState('saving');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; void flush(); }, 600);
  }, [flush]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return { state, error, schedule, flush };
}

export function MeasurementLibraryStudio(): React.ReactElement {
  const [lib, setLib] = useState<Library | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Library>('GET', 'measurement-library');
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null);
    setLib(r.value);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const people = lib?.people ?? [];
  const generic = useMemo(() => genericCharts(), []);
  const chartFor = useCallback((g: Gender): ChartRow[] => (lib?.charts[g] ?? generic[g].rows), [lib, generic]);
  const open = people.find((p) => keyOf(p) === openKey) ?? null;
  const projectTitle = lib?.projectTitle ?? 'This production';

  return (
    <div className="mtm" data-testid="ml-studio">
      {failed === null ? null : <p className="prj__note" role="alert" data-testid="ml-unavailable">The library could not be read: {failed}</p>}
      {lib === null ? (failed === null ? <p className="mtm__muted" aria-live="polite">Reading the library…</p> : null) : open === null ? (
        <LibraryList people={people} projectTitle={projectTitle} chartFor={chartFor} q={q} onQ={setQ} filter={filter} onFilter={setFilter}
          onOpen={(p) => { setOpenKey(keyOf(p)); window.scrollTo(0, 0); }} onAdd={() => setAdding(true)} />
      ) : (
        <PersonPage key={keyOf(open)} person={open} projectTitle={projectTitle} lib={lib} chartFor={chartFor} generic={generic}
          onBack={async () => { setOpenKey(null); await load(); window.scrollTo(0, 0); }} reload={load}
          onRemoved={async () => { setOpenKey(null); await load(); toast(`${open.name} removed`); }} />
      )}
      {adding ? (
        <AddPerson onClose={() => setAdding(false)} onAdded={async (key, name) => { setAdding(false); await load(); setOpenKey(key); window.scrollTo(0, 0); toast(`${name} added. Start measuring.`); }} />
      ) : null}
    </div>
  );
}

/* ── the figure ── */

function Figure({ gender, m, ink }: { gender: Gender | null; m: Measures; ink: string }): React.ReactElement {
  const f = gender === 'female';
  const body = f ? 'M72 72Q100 62 128 72L122 112 112 140 132 175 128 250 106 250 100 190 94 250 72 250 68 175 88 140 78 112Z' : 'M62 72Q100 60 138 72L132 140 124 160 120 250 104 250 100 175 96 250 80 250 76 160 68 140Z';
  const arms = f ? 'M72 74L58 150M128 74L142 150' : 'M62 76L48 156M138 76L152 156';
  const lines: [MeasureKey, number][] = [['chestCm', f ? 94 : 92], ['waistCm', 142], ['hipsCm', f ? 176 : 164]];
  const any = lines.some(([k]) => (m[k] ?? 0) > 0);
  return (
    <svg className="ml-fig" viewBox="-8 0 236 262" aria-hidden="true" focusable="false">
      <g fill="rgba(255,255,255,.62)" stroke={ink} strokeOpacity=".35" strokeWidth="1.4"><circle cx="100" cy="36" r="17" /><path d={body} /></g>
      <g fill="none" stroke="rgba(255,255,255,.62)" strokeWidth="9" strokeLinecap="round"><path d={arms} /></g>
      {lines.map(([k, y]) => {
        const v = m[k];
        return v != null && v > 0 ? (
          <g key={k}>
            <line x1="22" x2="178" y1={y} y2={y} stroke={ink} strokeOpacity=".55" strokeDasharray="3 3" />
            <circle cx="22" cy={y} r="3" fill={ink} />
            <text x="184" y={y + 4} fill={ink} fontSize="11" fontFamily="var(--font-mono)" fontWeight="500">{v}</text>
          </g>
        ) : null;
      })}
      {any ? null : <text x="105" y="140" textAnchor="middle" fill={ink} fillOpacity=".7" fontSize="11" fontFamily="var(--font-mono)">NOT MEASURED</text>}
    </svg>
  );
}

function Flag({ w = 20 }: { w?: number }): React.ReactElement {
  return (
    <svg className="ml-flag" width={w} height={Math.round(w * 0.68)} viewBox="0 0 30 20" aria-hidden="true" focusable="false">
      <rect width="30" height="20" rx="3" fill="#fff" /><path d="M0 3a3 3 0 013-3h24a3 3 0 013 3v4H0z" fill="#ff9933" />
      <path d="M0 13h30v4a3 3 0 01-3 3H3a3 3 0 01-3-3z" fill="#138808" /><circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" strokeWidth="1" />
    </svg>
  );
}

const PEN = (
  <svg className="ml-pen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" />
  </svg>
);

/* ── the folder card (the teacher's design, 29 November 2026) ── */

type HeroTab = 'profile' | FolderTab;
const HERO_TABS: readonly (readonly [HeroTab, string])[] = [['profile', 'Profile'], ['fb', FOLDER_TABS.fb.name], ['tops', FOLDER_TABS.tops.name], ['bottoms', FOLDER_TABS.bottoms.name]];
const CODES = measurementCodes();
const codeOf = (k: MeasureKey): string => (CODES.byKey[k] ?? []).join(' · ');
const INK = '#26231f';
const RED = '#9c2a2a';
const MONO = "'Courier Prime','Courier New',monospace";

const WA = (
  <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="#25D366" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2z" /><path fill="#fff" d="M8.6 7.3c-.2 0-.5.1-.7.4-.3.4-.9 1-.9 2.3s.9 2.6 1 2.7c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5l.4-.5c.1-.1.2-.3.2-.4.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4z" />
  </svg>
);
const ICON_DOWN = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>;
const ICON_SHARE = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></svg>;
const ICON_PLUS = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" /></svg>;

/** The folder's tabs: Profile, then the three measuring tabs. Arrow keys move between them. */
function FolderTabs({ tab, onTab, testid }: { tab: HeroTab; onTab: (t: HeroTab) => void; testid: string }): React.ReactElement {
  const refs = useRef<Partial<Record<HeroTab, HTMLButtonElement | null>>>({});
  const move = (from: HeroTab, by: number): void => {
    const ids = HERO_TABS.map(([t]) => t);
    const next = ids[(ids.indexOf(from) + by + ids.length) % ids.length] ?? from;
    onTab(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="ml-tabs" role="tablist" aria-label="Measurement folder">
      {HERO_TABS.map(([t, name]) => (
        <button data-w-view key={t} ref={(el) => { refs.current[t] = el; }} type="button" role="tab" className={`ml-tab${tab === t ? ' is-on' : ''}`} aria-selected={tab === t} tabIndex={tab === t ? 0 : -1}
          onClick={() => onTab(t)} onKeyDown={(e) => {
            if (e.key === 'ArrowRight') { e.preventDefault(); move(t, 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); move(t, -1); }
          }} data-testid={testid} data-tab={t}><span>{name}</span></button>
      ))}
    </div>
  );
}

/** The profile's figure: the guide photograph with bust (or chest), waist and hips called out — a dash where nothing is measured. */
function ProfileFigure({ gender, m, unit }: { gender: Gender | null; m: Measures; unit: 'cm' | 'in' }): React.ReactElement {
  const fs = 48;
  const rows: [MeasureKey, string, number, number][] = [['chestCm', gender === 'male' ? 'Chest' : 'Bust', 322, 700], ['waistCm', 'Waist', 352, 870], ['hipsCm', 'Hips', 283, 1110]];
  const value = (k: MeasureKey): string | null => { const v = m[k]; return v != null && v > 0 ? `${shown(v, unit)} ${unit}` : null; };
  return (
    <svg className="ml-psv" viewBox="100 40 1300 1170" preserveAspectRatio="xMidYMax meet" fontFamily={MONO} fontWeight="700" role="img"
      aria-label={`Guide figure. ${rows.map(([k, name]) => `${name} ${value(k) ?? 'not measured'}`).join(', ')}.`} data-testid="ml-figure">
      <image href={PHOTO_SRC.front} x="0" y="0" width="1024" height="1536" />
      {rows.map(([k, name, x, y]) => {
        const val = value(k) ?? '—';
        const w = (name.length + 2 + val.length) * fs * 0.62 + fs * 1.3;
        const x0 = 940;
        const h = fs * 1.7;
        return (
          <g key={k} data-testid="ml-callout" data-k={k}>
            <line x1={x} y1={y} x2={x0} y2={y} stroke={INK} strokeWidth="3" strokeDasharray="13 9" />
            <circle cx={x} cy={y} r="10" fill="#fff" stroke={INK} strokeWidth="3" />
            <rect x={x0} y={y - h / 2} width={w} height={h} rx={h / 2} fill="#fbf8f2" stroke={INK} strokeWidth="3" />
            <text x={x0 + fs * 0.65} y={y} dominantBaseline="central" fontSize={fs}><tspan fill={RED}>{name}</tspan><tspan fill="#1d1b18" dx={fs * 0.6}>{val}</tspan></text>
          </g>
        );
      })}
      <text x="1380" y="100" textAnchor="end" fontSize="30" fontWeight="400" fill="#6c665e">Guide figure</text>
    </svg>
  );
}

/** One annotation's label: a rounded card, its code in red before the first line. */
function MarkLabel({ text, at, side, fs, code }: { text: string; at: readonly [number, number]; side: 'l' | 'r'; fs: number; code: string }): React.ReactElement {
  const parts = text.split('|');
  const lines = parts.map((l, i) => (i === 0 && code !== '' ? `${code} ${l}` : l));
  const w = Math.max(...lines.map((l) => l.length)) * fs * 0.62 + fs * 1.2;
  const h = lines.length * fs * 1.22 + fs * 0.5;
  const [x, y] = at;
  const x0 = side === 'r' ? x : x - w;
  return (
    <g>
      <rect x={x0} y={y - h / 2} width={w} height={h} rx={lines.length > 1 ? fs * 0.55 : fs * 0.6} fill="#fbf8f2" stroke={INK} strokeWidth="3.2" />
      {lines.map((l, i) => (
        <text key={`${i}:${l}`} x={x0 + w / 2} y={y - (lines.length - 1) * fs * 0.61 + i * fs * 1.22} textAnchor="middle" dominantBaseline="central" fontSize={fs} fill="#1d1b18" xmlSpace="preserve">
          {i === 0 && code !== '' ? <><tspan fill={RED}>{code}</tspan>{` ${parts[0] ?? ''}`}</> : l}
        </text>
      ))}
    </g>
  );
}

/** A guide photograph with its measurements drawn on: dashed tape lines, a leader to each label, and the label's code. */
function AnnotatedView({ id, gender, tab }: { id: keyof typeof VIEWS; gender: Gender | null; tab: FolderTab }): React.ReactElement {
  const view = VIEWS[id];
  const fs = view.fontSize;
  const marks = view.marks.filter((a) => !(gender !== 'female' && a.label === 'Under bust|round'));
  const named = (a: Mark): string => (gender === 'male' && a.label === 'Bust|round' ? 'Chest|round' : a.label);
  const code = (a: Mark): string => CODES.byTab[tab][a.label.replace('|', ' ')] ?? '';
  const pts = (a: Mark): string => a.points.map((q) => q.join(',')).join(' ');
  const leaderTo = (a: Mark): readonly [number, number] => a.points[a.leader] ?? a.at;
  return (
    <svg className="ml-sv2" viewBox={view.viewBox.join(' ')} preserveAspectRatio="xMidYMid meet" fontFamily={MONO} fontWeight="700" role="img"
      aria-label={`Guide photograph marked with ${marks.map((a) => `${code(a)} ${named(a).replace('|', ' ')}`.trim()).join(', ')}`} data-testid="ml-view" data-view={id}>
      <image href={PHOTO_SRC[view.photo]} x="0" y="0" width="1024" height="1536" />
      {marks.map((a) => (
        <g key={`t:${a.label}`}>
          <polyline points={pts(a)} fill="none" stroke="rgba(30,25,20,.3)" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={pts(a)} fill="none" stroke="#fff" strokeWidth="6.5" strokeDasharray="15 12" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      {marks.map((a) => { const to = leaderTo(a); return <line key={`l:${a.label}`} x1={a.at[0]} y1={a.at[1]} x2={to[0]} y2={to[1]} stroke={INK} strokeWidth="3.2" />; })}
      {marks.map((a) => {
        const ends = [a.points[0], a.points[a.points.length - 1], leaderTo(a)].filter((q): q is readonly [number, number] => q !== undefined);
        return <g key={`d:${a.label}`}>{ends.map((q, i) => <circle key={`${i}:${q.join(',')}`} cx={q[0]} cy={q[1]} r={fs * 0.2} fill="#fff" stroke={INK} strokeWidth="3" />)}</g>;
      })}
      {marks.map((a) => <MarkLabel key={`n:${a.label}`} text={named(a)} at={a.at} side={a.side} fs={fs} code={code(a)} />)}
    </svg>
  );
}

/** A measuring tab: its few measurements with their codes, the other unit beside each, and the photographs they are taken on. */
function MeasurePane({ tab, title, who, updated, gender, m, unit, onUnit, onValue, foot, testid }: {
  tab: FolderTab; title: string; who: string; updated: string; gender: Gender | null; m: Measures; unit: 'cm' | 'in'; onUnit: (u: 'cm' | 'in') => void;
  onValue: (k: MeasureKey, v: number | null) => void; foot: React.ReactNode; testid: string;
}): React.ReactElement {
  const fields = FOLDER_TABS[tab].fields.filter((f) => f.womenOnly !== true || gender === 'female');
  const fig = (cap: string | null, id: keyof typeof VIEWS, wide = false): React.ReactElement => (
    <figure key={id} className={`ml-vw${wide ? ' is-wide' : ''}`}>{cap === null ? null : <figcaption>{cap}</figcaption>}<AnnotatedView id={id} gender={gender} tab={tab} /></figure>
  );
  return (
    <div className={`ml-mg ml-mg-${tab}`} data-testid={`${testid}-pane`} data-tab={tab}>
      <div className="ml-mf">
        <h2>{title}</h2>
        <p className="ml-ms1">{who} <i>| Size updated {updated}</i></p>
        <div className="ml-iu"><b>Input unit:</b>
          <span className="ml-un2" role="group" aria-label="Input unit">
            {(['cm', 'in'] as const).map((u) => <button key={u} type="button" className={unit === u ? 'is-on' : ''} aria-pressed={unit === u} onClick={() => onUnit(u)} data-testid={`${testid}-unit`} data-unit={u}>{u}</button>)}
          </span>
        </div>
        <div className="ml-rows">
          {fields.map((f, i) => {
            const label = f.key === 'chestCm' && gender === 'male' ? 'Chest round' : f.label;
            const code = CODES.byTab[tab][f.label] ?? '';
            const conv = conversion(m[f.key], unit, i === 0);
            return (
              <label key={f.key} className="ml-r" data-testid={`${testid}-row`} data-k={f.key}>
                <span><b className="ml-cd">{code}</b>{label}</span>
                <div className="ml-pill">
                  <NumberIn value={m[f.key] ?? null} unit={unit} kg={false} onValue={(v) => onValue(f.key, v)} label={`${code} ${label}`} testid={`${testid}-${f.key}`} placeholder="—" className="ml-fin" /><em>{unit}</em>
                </div>
                <small className="ml-cv" data-testid={`${testid}-cv`} data-k={f.key}>{conv.startsWith('Example: ') ? <><i>Example</i><span className="ml-ex">{conv.slice('Example: '.length)}</span></> : conv}</small>
              </label>
            );
          })}
        </div>
        <p className="ml-sav">{foot}</p>
      </div>
      <div className="ml-vs">
        {tab === 'fb' ? <>{fig('Front view', 'fbFront')}{fig('Back view', 'fbBack')}</> : tab === 'tops' ? fig(null, 'tops', true) : <>{fig('Lower body', 'lower')}{fig('Full-length view', 'full')}</>}
      </div>
    </div>
  );
}

/* ── the list ── */

function LibraryList({ people, projectTitle, chartFor, q, onQ, filter, onFilter, onOpen, onAdd }: {
  people: Person[]; projectTitle: string; chartFor: (g: Gender) => ChartRow[]; q: string; onQ: (v: string) => void; filter: string; onFilter: (v: string) => void;
  onOpen: (p: Person) => void; onAdd: () => void;
}): React.ReactElement {
  const measured = people.filter((p) => measuredCount(p.measurements ?? {}, p.profile.gender)[0] >= 6).length;
  const filters = ['All', ...LIBRARY_GROUPS, 'Needs measuring'];
  const needle = q.trim().toLowerCase();
  const shownPeople = people.filter((p) => {
    if (filter === 'Needs measuring' && measuredCount(p.measurements ?? {}, p.profile.gender)[0] >= 6) return false;
    if (LIBRARY_GROUPS.includes(filter) && !p.profile.groups.includes(filter)) return false;
    return needle === '' || [p.name, p.profile.role ?? '', p.profile.groups.join(' '), p.profile.city ?? '', kindLabel[p.kind]].join(' ').toLowerCase().includes(needle);
  });
  return (
    <>
      <div className="ml-intro">
        <div>
          <div className="ml-eye">{projectTitle}</div>
          <h2><W s="measurements.intro">Every character,</W> <i><W s="measurements.intro">perfectly sized</W></i></h2>
          <p><W s="measurements.intro">One profile per character with measurements, size guidance and fit notes. Open a card for the full page.</W></p>
        </div>
        <div className="ml-sum" data-testid="ml-summary">
          <div><b>{people.length}</b><span>Characters</span></div>
          <div><b>{measured}</b><span>Measured</span></div>
          <div><b>{people.length - measured}</b><span>To measure</span></div>
        </div>
      </div>
      <div className="ml-bar">
        <label className="ml-sr">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" aria-label="Search characters" placeholder="Search characters" value={q} onChange={(e) => onQ(e.target.value)} data-testid="ml-search" />
        </label>
        <div className="ml-chips" role="group" aria-label="Filter">
          {filters.map((f) => (
            <button data-w-view key={f} type="button" className={`ml-ch${filter === f ? ' is-on' : ''}`} aria-pressed={filter === f} onClick={() => onFilter(f)} data-testid="ml-filter" data-filter={f}>{f}</button>
          ))}
        </div>
        <button data-w-view type="button" className="mtm__btn is-pri" style={{ height: 44 }} onClick={onAdd} data-testid="ml-add"><W s="measurements.list">+ Add character</W></button>
      </div>
      <div className="ml-grid">
        {shownPeople.length === 0 ? <div className="ml-empty" data-testid="ml-empty"><b>No characters match</b>Try another filter.</div> : shownPeople.map((p) => {
          const m = p.measurements ?? {};
          const g = p.profile.gender;
          const rows = g === null ? null : chartFor(g);
          const rec = rows === null || g === null ? null : recommend(rows, m, g);
          const size = rec !== null && rows !== null && rec.primary > -1 ? rows[rec.primary] : undefined;
          const [done, of] = measuredCount(m, g);
          const pal = CARD_PALETTES[people.indexOf(p) % CARD_PALETTES.length] ?? CARD_PALETTES[0] ?? ['', '', '#5a3d00'];
          const stat = (k: MeasureKey, l: string) => <div><b>{(m[k] ?? 0) > 0 ? m[k] : '—'}</b><small>{l}</small></div>;
          const sub = [p.kind === 'character' ? projectTitle : kindLabel[p.kind], p.profile.role, g === 'female' ? 'Women' : g === 'male' ? 'Men' : null, p.profile.city].filter((x): x is string => x !== null && x !== '').join(' · ');
          return (
            <article data-w-view key={keyOf(p)} className="ml-card" style={palette(people.indexOf(p))} tabIndex={0} aria-label={`${p.name} measurement profile`}
              onClick={() => onOpen(p)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p); }} data-testid="ml-card" data-person={keyOf(p)}>
              <div className="ml-top">
                <span className="ml-ghost" aria-hidden="true">{p.name.slice(0, 1)}</span>
                <Figure gender={g} m={m} ink={pal[2]} />
                <span className="ml-tag">{p.profile.groups[0] ?? kindLabel[p.kind]}</span>
                {size !== undefined ? <span className="ml-sz" data-testid="ml-card-size"><i>Size</i>{size[0]}<small>IND {size[4]}</small></span>
                  : <span className="ml-sz is-off" data-testid="ml-card-size"><i>Size</i>—<small>{g === null && measuredCount(m, g)[0] > 0 ? 'set Women or Men' : 'to measure'}</small></span>}
              </div>
              <div className="ml-bd">
                <h3 title={p.name}>{p.name}</h3>
                <p className="ml-pr" title={sub}>{sub}</p>
                <div className="ml-st">{stat('heightCm', 'Height')}{stat('chestCm', g === 'female' ? 'Bust' : 'Chest')}{stat('waistCm', 'Waist')}{stat('hipsCm', 'Hips')}</div>
                <div className="ml-pg"><i style={{ width: `${of === 0 ? 0 : Math.round((done / of) * 100)}%` }} /></div>
                <div className="ml-pgl">
                  <span data-testid="ml-card-measured">{done} of {of} measured{p.setCount > 0 ? ` · ${p.setCount} set${p.setCount > 1 ? 's' : ''}` : ''}</span>
                  <span>{p.measuredAt === null ? 'Never measured' : `Last ${day(p.measuredAt)}`}</span>
                </div>
                <button data-w-view type="button" className="ml-go" aria-label={`Open ${p.name} full profile`} onClick={(e) => { e.stopPropagation(); onOpen(p); }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" /></svg>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

/* ── one person's page ── */

function PersonPage({ person, projectTitle, lib, chartFor, generic, onBack, reload, onRemoved }: {
  person: Person; projectTitle: string; lib: Library; chartFor: (g: Gender) => ChartRow[]; generic: ReturnType<typeof genericCharts>;
  onBack: () => Promise<void>; reload: () => Promise<void>; onRemoved: () => Promise<void>;
}): React.ReactElement {
  const [profile, setProfile] = useState<Profile>(person.profile);
  const [own, setOwn] = useState<Measurements>(person.measurements ?? {});
  const [performerId, setPerformerId] = useState<string | null>(person.performerId ?? null);
  const [measuredAt, setMeasuredAt] = useState<string | null>(person.measuredAt);
  const [sets, setSets] = useState<MSet[]>([]);
  const [setId, setSetId] = useState<string>('base');
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [newSet, setNewSet] = useState(false);
  const [universe, setUniverse] = useState<'IND' | 'EU' | 'UK' | 'US' | null>(null);
  const [armedSet, setArmedSet] = useState(false);
  const [armedRemove, setArmedRemove] = useState(false);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [tab, setTab] = useState<HeroTab>('profile');

  const loadSets = useCallback(async () => {
    const r = await api<{ sets: MSet[] }>('GET', `measurement-library/${person.kind}/${person.id}/sets`);
    if (r.ok) setSets(r.value.sets);
  }, [person.kind, person.id]);
  useEffect(() => { void loadSets(); }, [loadSets]);
  useEffect(() => {
    void api<{ vendors?: { id: string; name: string; retiredAt: string | null }[] }>('GET', 'vendors').then((r) => {
      if (r.ok) setVendors((r.value.vendors ?? []).filter((v) => v.retiredAt === null));
    });
  }, []);

  const current = setId === 'base' ? null : sets.find((s) => s.id === setId) ?? null;
  const m: Measures = current === null ? own : current.measurements;
  const gender = profile.gender;
  const rows = gender === null ? null : chartFor(gender);
  const rec = rows === null || gender === null ? null : recommend(rows, m, gender);
  const size = rec !== null && rows !== null && rec.primary > -1 ? rows[rec.primary] : undefined;
  const [done, of] = measuredCount(m, gender);
  const groupNotes = current === null ? profile.groupNotes : current.groupNotes;
  const note = current === null ? own.notes ?? '' : current.note ?? '';

  /* ── saving ── */
  const profileSaver = useSaver<Profile>(async (p) => {
    const r = await api('PUT', `measurement-library/${person.kind}/${person.id}/profile`, p);
    return r.ok ? null : r.error;
  });
  const ownSaver = useSaver<Measurements>(async (v) => {
    let target: string | null = person.kind === 'character' ? `characters/${person.id}/measurements` : person.kind === 'performer' ? `performers/${person.id}/measurements` : null;
    if (person.kind === 'client') {
      let pid = performerId;
      if (pid === null) {
        const made = await api<{ performerId: string }>('POST', `measurement-library/client/${person.id}/actor`);
        if (!made.ok) return made.error;
        pid = made.value.performerId;
        setPerformerId(pid);
      }
      target = `performers/${pid}/measurements`;
    }
    const body: Record<string, unknown> = { bodyType: v.bodyType ?? null, shoeSize: v.shoeSize ?? null, preferredUnit: v.preferredUnit ?? 'cm', notes: v.notes ?? null };
    for (const k of ALWAYS_SENT) body[k] = v[k] ?? null;
    for (const k of KEY_ORDER) if (!(ALWAYS_SENT as readonly string[]).includes(k)) body[k] = v[k] ?? null;
    const r = await api<{ measurements?: { updatedAt?: string }; performer?: { savedSizes?: { updatedAt?: string } | null } }>('PUT', target ?? '', body);
    if (r.ok) setMeasuredAt(r.value.measurements?.updatedAt ?? r.value.performer?.savedSizes?.updatedAt ?? new Date().toISOString());
    return r.ok ? null : r.error;
  });
  const setSaver = useSaver<{ id: string; body: Record<string, unknown> }>(async ({ id, body }) => {
    const r = await api('PATCH', `measurement-sets/${id}`, body);
    return r.ok ? null : r.error;
  });
  const saving = [profileSaver, ownSaver, setSaver];
  const state = saving.some((s) => s.state === 'error') ? 'error' : saving.some((s) => s.state === 'saving') ? 'saving' : 'saved';
  const errorText = saving.map((s) => s.error).find((e) => e !== null) ?? '';

  const changeProfile = (patch: Partial<Profile>): void => { const next = { ...profile, ...patch }; setProfile(next); profileSaver.schedule(next); };
  const changeMeasure = (k: MeasureKey, v: number | null): void => {
    if (current === null) {
      const next = { ...own, [k]: v };
      setOwn(next); ownSaver.schedule(next);
    } else {
      const measurements = { ...current.measurements, [k]: v };
      const next = { ...current, measurements };
      setSets((ss) => ss.map((s) => (s.id === current.id ? next : s)));
      setSaver.schedule({ id: current.id, body: { measurements } });
    }
  };
  const changeGroupNote = (g: GroupName, text: string): void => {
    if (current === null) changeProfile({ groupNotes: { ...profile.groupNotes, [g]: text } });
    else {
      const notes = { ...current.groupNotes, [g]: text };
      setSets((ss) => ss.map((s) => (s.id === current.id ? { ...s, groupNotes: notes } : s)));
      setSaver.schedule({ id: current.id, body: { groupNotes: notes } });
    }
  };
  const changeNote = (text: string): void => {
    if (current === null) { const next = { ...own, notes: text }; setOwn(next); ownSaver.schedule(next); } else {
      setSets((ss) => ss.map((s) => (s.id === current.id ? { ...s, note: text } : s)));
      setSaver.schedule({ id: current.id, body: { note: text } });
    }
  };
  const flushAll = async (): Promise<void> => { await Promise.all(saving.map((s) => s.flush())); };

  const sheetTarget = person.kind === 'character' ? `character=${person.id}` : person.kind === 'performer' ? `performer=${person.id}` : performerId === null ? null : `performer=${performerId}`;
  const shareTarget = person.kind === 'character' ? { character: person.id } : person.kind === 'performer' ? { performer: person.id } : performerId === null ? null : { performer: performerId };
  const setLabel = (s: MSet): string => [s.projectLabel, s.scene ?? s.movie].filter((x): x is string => x !== null && x !== '').join(' · ') || 'Untitled set';
  const sub = [person.kind === 'character' ? projectTitle : kindLabel[person.kind], profile.role, gender === 'female' ? 'Women' : gender === 'male' ? 'Men' : null].filter((x): x is string => x !== null && x !== '').join(' · ');
  const refPerson: PersonRow = { key: keyOf(person), kind: person.kind, id: person.id, name: person.name, performerId };
  const updated = current === null ? (measuredAt === null ? 'Never' : day(measuredAt)) : current.measuredOn === null ? 'Never' : day(current.measuredOn);
  const who = `${person.name} · ${person.kind === 'character' ? projectTitle : kindLabel[person.kind]}`;

  return (
    <section className="ml-pg2" data-testid="ml-page" data-person={keyOf(person)}>
      <div className="ml-ft" data-testid="ml-folder" data-tab={tab}>
        <FolderTabs tab={tab} onTab={setTab} testid="ml-tab" />
        <div className="ml-fc" role="tabpanel" aria-label={tab === 'profile' ? 'Profile' : FOLDER_TABS[tab].name}>
          {tab === 'profile' ? (
            <div className="ml-pf">
              <div className="ml-pl">
                <div className="ml-nm"><h2>{person.name}</h2><i className="ml-sep" aria-hidden="true" /><b data-testid="ml-updated">Size updated {updated}</b></div>
                <p className="ml-pm">{sub}</p>
                <div className="ml-pt">
                  <button data-w-view type="button" className="ml-bk" onClick={() => { void flushAll().then(onBack); }} data-testid="ml-back"><W s="measurements.person">‹ All characters</W></button>
                  {profile.groups.map((g) => <span key={g}>{g}</span>)}
                  {current === null ? null : <span className="is-set">{setLabel(current)}</span>}
                  <span className="ml-gsw" role="group" aria-label="Size chart">
                    {(['female', 'male'] as const).map((g) => (
                      <button key={g} type="button" className={gender === g ? 'is-on' : ''} aria-pressed={gender === g} onClick={() => changeProfile({ gender: g })} data-testid="ml-gender" data-gender={g}>{g === 'female' ? 'Women' : 'Men'}</button>
                    ))}
                  </span>
                </div>
                <hr className="ml-hr2" />
                <div className="ml-cs"><h4><W s="measurements.person">Clothing size</W></h4><button data-w-view type="button" className="ml-link" onClick={() => setUniverse('IND')} data-testid="ml-understand"><W s="measurements.person">Understand sizes</W></button></div>
                <div className="ml-szrow" data-testid="ml-size" data-size={size?.[0] ?? ''}>
                  <div className="ml-szbig"><small>Size</small>{size?.[0] ?? '—'}</div>
                  {size !== undefined ? (
                    <div className="ml-conv">
                      <div className="is-in"><span><Flag w={13} />IND</span><b>{size[4]}</b></div>
                      <div><span>EU</span><b>{size[1]}</b></div>
                      <div><span>UK</span><b>{size[2]}</b></div>
                      <div><span>US</span><b>{size[3]}</b></div>
                    </div>
                  ) : <p className="ml-nos">{gender === null ? 'Choose Women or Men to read the size chart.' : 'Add chest, waist and hips to see the size.'}</p>}
                </div>
                <div className="ml-ct2">
                  <div><h4>WhatsApp</h4>
                    <label className="ml-pill2">{WA}<input value={profile.phone ?? ''} maxLength={40} placeholder="Add number" aria-label="WhatsApp number" onChange={(e) => changeProfile({ phone: e.target.value })} data-testid="ml-phone" /></label>
                  </div>
                  <i className="ml-sep" aria-hidden="true" />
                  <div><h4>City</h4>
                    <label className="ml-pill2"><input value={profile.city ?? ''} maxLength={80} placeholder="Add city" aria-label="City" onChange={(e) => changeProfile({ city: e.target.value })} data-testid="ml-city" /></label>
                  </div>
                </div>
                <div className="ml-st2">
                  <div><h4>Measurements</h4><b data-testid="ml-done">{done} / {of}</b></div>
                  <i className="ml-sep" aria-hidden="true" />
                  <div><h4>Height</h4>
                    <label className="ml-hh2"><NumberIn value={m.heightCm ?? null} unit={unit} kg={false} onValue={(v) => changeMeasure('heightCm', v)} label="Height" testid="ml-height" placeholder="—" className="ml-fin" /><em>{unit}</em></label>
                  </div>
                </div>
                <div className="ml-ac">
                  {sheetTarget === null ? <button type="button" className="ml-bt" disabled title="Measure first">{ICON_DOWN}<W s="measurements.person">Export PDF</W></button>
                    : <a className="ml-bt" href={`/designer/measurements/sheet?${sheetTarget}`} target="_blank" rel="noopener noreferrer" data-testid="ml-export">{ICON_DOWN}<W s="measurements.person">Export PDF</W></a>}
                  <span className="ml-shw">{ICON_SHARE}
                    <select aria-label="Share with tailor" value="" data-testid="ml-share" disabled={shareTarget === null} onChange={(e) => {
                      const vendor = e.target.value;
                      if (vendor === '' || shareTarget === null) return;
                      void flushAll().then(async () => {
                        const r = await api<{ alreadyShared: boolean }>('POST', `tailors/${vendor}/documents/measurement-sheet`, shareTarget);
                        const name = vendors.find((v) => v.id === vendor)?.name ?? 'the workshop';
                        toast(!r.ok ? r.error : r.value.alreadyShared ? `Already on ${name}’s Measurement Guide` : `Shared with ${name}. They will see the size profile only.`);
                      });
                    }}>
                      <option value="">Share with tailor</option>
                      {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </span>
                  <button data-w-view type="button" className="ml-bt is-red" onClick={() => setNewSet(true)} data-testid="ml-new-set">{ICON_PLUS}<W s="measurements.person">New measurement set</W></button>
                </div>
              </div>
              <div className="ml-pr2"><ProfileFigure gender={gender} m={m} unit={unit} /></div>
            </div>
          ) : (
            <MeasurePane tab={tab} title={current === null ? 'Default measurements' : setLabel(current)} who={who} updated={updated} gender={gender} m={m} unit={unit} onUnit={setUnit}
              onValue={changeMeasure} testid="ml-m"
              foot={<>{state === 'error' ? <b>Not saved: {errorText}.</b> : state === 'saving' ? 'Saving…' : 'Changes save automatically.'} Kept in centimetres.</>} />
          )}
        </div>
      </div>

      <div className="ml-ptabs">
        <span className="ml-ptl"><W s="measurements.sets">Project size charts</W></span>
        <div className="ml-sets" role="group" aria-label="Measurement sets">
          <button data-w-view type="button" className={setId === 'base' ? 'is-on' : ''} aria-pressed={setId === 'base'} onClick={() => { setSetId('base'); setArmedSet(false); }} data-testid="ml-set" data-set="base"><W s="measurements.sets">Default</W></button>
          {sets.map((s) => (
            <button data-w-view key={s.id} type="button" className={setId === s.id ? 'is-on' : ''} aria-pressed={setId === s.id} onClick={() => { setSetId(s.id); setArmedSet(false); }} data-testid="ml-set" data-set={s.id}>{setLabel(s)}</button>
          ))}
          <button data-w-view type="button" className="is-add" onClick={() => setNewSet(true)}><W s="measurements.sets">+ New project set</W></button>
        </div>
      </div>

      <div className="ml-cols">
        <div className="ml-gd">
          <TrainingVideo id={lib.trainingVideoId} reload={reload} />
          {rec === null || rows === null || gender === null ? (
            <p className="ml-hint" data-testid="ml-no-guide">Choose Women or Men above to read the size chart and see the guidance by garment.</p>
          ) : (
            <>
              <h4 className="ml-h is-first"><W s="measurements.guide">By garment</W></h4>
              {rec.drop === null ? null : <p className="ml-drop">Chest to waist drop is <b>{rec.drop} cm</b>.</p>}
              <div className="ml-gar" data-testid="ml-garments">
                {rec.items.map((i) => <div key={i.k} className="ml-g"><span>{i.k}</span><b>{i.size}</b><small>{i.sub}</small><p>{i.note}</p></div>)}
              </div>
              <h4 className="ml-h">Where {person.name.split(' ')[0]} sits on the Indian size chart</h4>
              <Zone rows={rows} col={5} v={m.chestCm} label={gender === 'male' ? 'Chest' : 'Bust'} />
              <Zone rows={rows} col={7} v={m.waistCm} label="Waist" />
              <Zone rows={rows} col={9} v={m.hipsCm} label="Hips" />
              <div className="ml-scg">
                {([[gender === 'male' ? 'neckCm' : 'underBustCm', 11, gender === 'male' ? 'Neck' : 'Under bust'], ['shoulderWidthCm', 12, 'Shoulder'], ['armholeCm', 20, 'Armhole'], ['sleeveLengthCm', 13, 'Sleeve length'],
                  ['bodyLengthCm', 16, 'Full body length'], ['inseamCm', 14, 'Inseam'], ['trouserLengthCm', 15, 'Full trouser length'], ['thighCm', 17, 'Upper thigh'], ['lowerThighCm', 18, 'Lower thigh'], ['ankleCm', 19, 'Round ankle']] as [MeasureKey, number, string][])
                  .map(([k, col, label]) => <Nominal key={k} rows={rows} col={col} v={m[k]} label={label} />)}
              </div>
              <ChartTable gender={gender} rows={rows} saved={lib.charts[gender] !== undefined} primary={rec.primary} generic={generic[gender].rows} reload={reload} onUniverse={() => setUniverse('IND')} />
            </>
          )}
        </div>

        <div className="ml-ms">
          <div className="ml-mh">
            <h3><W s="measurements.fields">Measurements</W></h3>
            <div className="ml-un" role="group" aria-label="Unit">
              {(['cm', 'in'] as const).map((u) => <button key={u} type="button" className={unit === u ? 'is-on' : ''} aria-pressed={unit === u} onClick={() => setUnit(u)} data-testid="ml-unit" data-unit={u}>{u}</button>)}
            </div>
          </div>
          {current === null ? <p className="ml-sv">Master measurements. Changes save automatically.</p> : (
            <p className="ml-sv">Measuring for <b>{setLabel(current)}</b>.{' '}
              <button type="button" className="ml-lk" data-testid="ml-set-delete" onClick={() => {
                if (!armedSet) { setArmedSet(true); return; }
                void api('DELETE', `measurement-sets/${current.id}`).then(async (r) => {
                  if (!r.ok) { toast(r.error); return; }
                  setSetId('base'); setArmedSet(false); await loadSets(); toast('Set deleted');
                });
              }}>{armedSet ? 'Click again to delete' : 'Delete this set'}</button>
            </p>
          )}
          <p className={`ml-saved${state === 'error' ? ' is-bad' : ''}`} role="status" data-testid="ml-saved" data-state={state}>
            {state === 'saving' ? 'Saving…' : state === 'error' ? `Not saved: ${errorText}` : 'All changes saved'}
          </p>
          {FIELD_GROUPS.map((g) => (
            <div key={g.name} className="ml-fg" style={{ '--g': g.colour } as React.CSSProperties}>
              <h4 className="ml-h"><i aria-hidden="true" />{g.name}</h4>
              <div className="ml-in2">
                {g.fields.filter((f) => f.womenOnly !== true || gender === 'female').map((f) => {
                  const label = f.key === 'chestCm' && gender === 'female' ? 'Bust' : f.label;
                  return (
                    <label key={f.key}>
                      <span><b className="ml-cd">{codeOf(f.key)}</b>{label}</span>
                      <div>
                        <NumberIn value={m[f.key] ?? null} unit={unit} kg={f.unit === 'kg'} onValue={(v) => changeMeasure(f.key, v)} label={`${codeOf(f.key)} ${label}`} testid={`ml-in-${f.key}`} />
                        <em>{f.unit === 'kg' ? 'kg' : unit}</em>{PEN}
                      </div>
                    </label>
                  );
                })}
              </div>
              <textarea className="ml-gn" value={groupNotes[g.name] ?? ''} maxLength={1000} placeholder={`Notes for ${g.name.toLowerCase()} (fit, posture, alterations)…`}
                aria-label={`Notes for ${g.name.toLowerCase()}`} onChange={(e) => changeGroupNote(g.name, e.target.value)} data-testid="ml-group-note" data-group={g.name} />
            </div>
          ))}
          <h4 className="ml-h">General fit notes</h4>
          <textarea className="ml-gn" style={{ '--g': '#667489' } as React.CSSProperties} value={note} maxLength={2000} placeholder="Posture, preferred fit, alterations from previous fittings…"
            aria-label="General fit notes" onChange={(e) => changeNote(e.target.value)} data-testid="ml-note" />
          {person.kind === 'performer' ? (
            <div className="ml-rm">
              <button type="button" data-testid="ml-remove" onClick={() => {
                if (!armedRemove) { setArmedRemove(true); return; }
                void api('DELETE', `performers/${person.id}`).then(async (r) => { if (!r.ok) toast(r.error); else await onRemoved(); });
              }}>{armedRemove ? 'Click again to remove' : 'Remove character'}</button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="ml-refs"><References person={refPerson} /></div>

      {newSet ? (
        <NewSet who={who} updated={updated} gender={gender} from={m} unit={unit} onClose={() => setNewSet(false)} onSave={async ({ measurements, ...names }) => {
          await flushAll();
          const r = await api<{ id: string }>('POST', `measurement-library/${person.kind}/${person.id}/sets`, { ...names, from: 'blank' });
          if (!r.ok) return r.error;
          const kept = Object.keys(measurements).length === 0 ? null : await api('PATCH', `measurement-sets/${r.value.id}`, { measurements });
          setNewSet(false);
          await loadSets();
          setSetId(r.value.id);
          setTab('profile');
          window.scrollTo(0, 0);
          const label = [names.projectLabel, names.scene || names.movie].filter((x) => x !== '').join(' · ');
          toast(kept !== null && !kept.ok ? `Set ${label} made, but its measurements were not saved: ${kept.error}` : `Measurement set saved for ${label}. Edits now go to this set.`);
          return null;
        }} />
      ) : null}
      {universe === null ? null : <SizeUniverse tab={universe} onTab={setUniverse} gender={gender ?? 'female'} rows={chartFor(gender ?? 'female')} onClose={() => setUniverse(null)} />}
    </section>
  );
}

/** A measurement field that lets you type: the text is kept while the field has focus, the stored value shown once it does not. */
function NumberIn({ value, unit, kg, onValue, label, testid, placeholder = '0', className = 'ml-in' }: {
  value: number | null; unit: 'cm' | 'in'; kg: boolean; onValue: (cm: number | null) => void; label: string; testid: string; placeholder?: string; className?: string;
}): React.ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const display = value === null || !(value > 0) ? '' : String(kg ? value : shown(value, unit));
  return (
    <input className={className} type="number" inputMode="decimal" step={0.5} min={0} placeholder={placeholder} aria-label={label} value={draft ?? display} data-testid={testid}
      onFocus={() => setDraft(display)} onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseFloat(e.target.value);
        onValue(e.target.value.trim() === '' || Number.isNaN(n) || n <= 0 ? null : Math.round((kg || unit === 'cm' ? n : n * 2.54) * 10) / 10);
      }} />
  );
}

function Zone({ rows, col, v, label }: { rows: ChartRow[]; col: number; v: number | null | undefined; label: string }): React.ReactElement {
  const s = zoneScale(rows, col, v);
  return (
    <div className="ml-sc" data-testid="ml-scale" data-label={label}>
      <div className="ml-scl"><b>{label}</b><span>{v != null && v > 0 ? `${v} cm` : 'Not measured'}</span></div>
      <div className="ml-zn">
        {s.zones.map((z) => <span key={z.label} className={z.on ? 'is-on' : ''} style={{ width: `${z.width}%` }}>{z.label}</span>)}
        {s.pin === null ? null : <i className="ml-pin" style={{ left: `${s.pin}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}

function Nominal({ rows, col, v, label }: { rows: ChartRow[]; col: number; v: number | null | undefined; label: string }): React.ReactElement {
  const s = nominalScale(rows, col, v);
  return (
    <div className="ml-sc">
      <div className="ml-scl"><b>{label}</b><span>{v != null && v > 0 ? `${v} cm` : 'Not measured'}</span></div>
      <div className="ml-zn is-eq">
        {s.zones.map((z) => <span key={z.label} className={z.on ? 'is-on' : ''}>{z.label}</span>)}
        {s.pin === null ? null : <i className="ml-pin" style={{ left: `${s.pin}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}

function ChartTable({ gender, rows, saved, primary, generic, reload, onUniverse }: {
  gender: Gender; rows: ChartRow[]; saved: boolean; primary: number; generic: ChartRow[]; reload: () => Promise<void>; onUniverse: () => void;
}): React.ReactElement {
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<ChartRow[]>(rows);
  useEffect(() => { if (!edit) setDraft(rows); }, [rows, edit]);
  const saver = useSaver<ChartRow[]>(async (next) => { const r = await api('PUT', `size-charts/${gender}`, { rows: next }); return r.ok ? null : r.error; });
  const cell = (r: number, c: number): React.ReactElement => (
    <input className="ml-cin" aria-label={`Row ${r + 1}, column ${c + 1}`} value={String(draft[r]?.[c] ?? '')} data-testid="ml-chart-cell" data-r={r} data-c={c} onChange={(e) => {
      const next = draft.map((row, i) => (i === r ? (row.map((x, j) => (j === c ? (c >= 5 ? Number(e.target.value) || 0 : e.target.value) : x)) as ChartRow) : row));
      setDraft(next); saver.schedule(next);
    }} />
  );
  const rng = (r: number, c: number): React.ReactNode => (edit ? <>{cell(r, c)}<span className="ml-dash">–</span>{cell(r, c + 1)}</> : `${draft[r]?.[c]}–${draft[r]?.[c + 1]}`);
  const one = (r: number, c: number): React.ReactNode => (edit ? cell(r, c) : draft[r]?.[c]);
  const male = gender === 'male';
  const head = ['Size', 'IND', male ? 'Chest' : 'Bust', 'Waist', 'Hips', male ? 'Neck' : 'Under bust', 'Shoulder', 'Armhole', 'Sleeve', 'Inseam', 'Trouser length', 'Body length', 'Upper thigh', 'Lower thigh', 'Round ankle'];
  return (
    <>
      <div className="ml-th">
        <h4 className="ml-h"><Flag w={18} /> Indian size chart · {male ? 'menswear' : 'womenswear'} · cm</h4>
        <div className="ml-tha">
          <button data-w-view type="button" className="mtm__btn" onClick={onUniverse}><W s="measurements.chart">Understand sizes</W></button>
          <button type="button" className={`mtm__btn${edit ? ' is-pri' : ''}`} onClick={() => { if (edit) void saver.flush().then(reload); setEdit(!edit); }} data-testid="ml-chart-edit">{PEN}{edit ? ' Done editing' : ' Edit chart'}</button>
          {edit || saved ? <button type="button" className="mtm__btn" data-testid="ml-chart-reset" onClick={() => {
            void api('DELETE', `size-charts/${gender}`).then(async (r) => { if (!r.ok) { toast(r.error); return; } setEdit(false); setDraft(generic); await reload(); toast('Chart reset to the default values'); });
          }}><W s="measurements.chart">Reset</W></button> : null}
        </div>
      </div>
      <div className="ml-tb">
        <table data-testid="ml-chart">
          <thead><tr>{head.map((x) => <th key={x}>{x}</th>)}</tr></thead>
          <tbody>
            {draft.map((x, i) => (
              <tr key={`${x[0]}-${i}`} className={i === primary ? 'is-on' : ''} data-testid="ml-chart-row" data-size={x[0]}>
                <td><b>{edit ? cell(i, 0) : x[0]}</b></td><td>{one(i, 4)}</td><td>{rng(i, 5)}</td><td>{rng(i, 7)}</td><td>{rng(i, 9)}</td>
                <td>{one(i, 11)}</td><td>{one(i, 12)}</td><td>{one(i, 20)}</td><td>{one(i, 13)}</td><td>{one(i, 14)}</td><td>{one(i, 15)}</td>
                <td>{one(i, 16)}</td><td>{one(i, 17)}</td><td>{one(i, 18)}</td><td>{one(i, 19)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4 className="ml-h"><W s="measurements.chart">Same sizes in EU, UK and US</W></h4>
      <p className="ml-hint" style={{ margin: '-6px 0 10px' }}><W s="measurements.chart">Fill in the Indian measurements and these follow automatically.</W></p>
      <div className="ml-tb">
        <table className="is-narrow">
          <thead><tr><th>IND size</th><th>IND no.</th><th>EU</th><th>UK</th><th>US</th></tr></thead>
          <tbody>{draft.map((x, i) => <tr key={`${x[0]}-${i}`} className={i === primary ? 'is-on' : ''}><td><b>{x[0]}</b></td><td>{x[4]}</td><td>{one(i, 1)}</td><td>{one(i, 2)}</td><td>{one(i, 3)}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="ml-hint" data-testid="ml-chart-note">{saved ? 'This is your studio’s own chart. Every recommendation above follows it.' : 'Chart values are generic and editable. Set them to your own tailor’s or brand’s chart and every recommendation updates.'}</p>
    </>
  );
}

function TrainingVideo({ id, reload }: { id: string | null; reload: () => Promise<void> }): React.ReactElement {
  const [link, setLink] = useState('');
  const save = async (value: string | null): Promise<void> => {
    const r = await api('PUT', 'measurement-library/video', { youtubeId: value });
    if (!r.ok) { toast(r.error); return; }
    setLink(''); await reload();
  };
  return (
    <div className="ml-vid" data-testid="ml-video">
      <div className="ml-vh">
        <div><div className="ml-eye"><W s="measurements.video">Training video</W></div><h4><W s="measurements.video">How to take and read size measurements</W></h4></div>
        {id === null ? null : (
          <div className="ml-va">
            <a className="mtm__btn" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer"><W s="measurements.video">Open on YouTube</W></a>
            <button type="button" className="mtm__btn" onClick={() => { void save(null); }}><W s="measurements.video">Change</W></button>
          </div>
        )}
      </div>
      {id !== null ? (
        <div className="ml-vf"><iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title="Size training video" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div>
      ) : (
        <div className="ml-vp">
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="12" fill="#ff0000" /><path d="M17 13l15 9-15 9z" fill="#fff" /></svg>
          <div>
            <b><W s="measurements.video">Add a YouTube training video</W></b><span><W s="measurements.video">Paste a link that shows your team how to measure and read sizes.</W></span>
            <div className="ml-vi">
              <input value={link} placeholder="https://youtu.be/…" aria-label="YouTube link" onChange={(e) => setLink(e.target.value)} data-testid="ml-video-link" />
              <button type="button" className="mtm__btn is-pri" data-testid="ml-video-save" onClick={() => {
                const v = youtubeId(link);
                if (v === '') { toast('Paste a YouTube link'); return; }
                void save(v);
              }}><W s="measurements.video">Save</W></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Modal({ title, sub, onClose, children, testid, wide = false }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; testid: string; wide?: boolean }): React.ReactElement {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="cm-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`cm-md${wide ? ' ml-sumd' : ''}`} role="dialog" aria-modal="true" aria-label={title} data-testid={testid}>
        {wide ? null : <><h3>{title}</h3>{sub === undefined ? null : <p className="sb">{sub}</p>}</>}
        {children}
      </div>
    </div>
  );
}

function AddPerson({ onClose, onAdded }: { onClose: () => void; onAdded: (key: string, name: string) => Promise<void> }): React.ReactElement {
  const [m, setM] = useState({ name: '', role: '', phone: '', city: '', gender: 'female' as Gender, groups: ['Supporting cast'] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  return (
    <Modal title="Add character" sub="Creates an empty size profile, ready to measure." onClose={onClose} testid="ml-add-modal">
      <div className="cm-f">
        <label>Name<input ref={nameRef} value={m.name} maxLength={200} placeholder="e.g. Rani" onChange={(e) => setM({ ...m, name: e.target.value })} data-testid="ml-add-name" /></label>
        <label>Role<input value={m.role} maxLength={60} placeholder="Lead, Supporting, Day player" onChange={(e) => setM({ ...m, role: e.target.value })} data-testid="ml-add-role" /></label>
        <label>Phone<input value={m.phone} maxLength={40} placeholder="+91" onChange={(e) => setM({ ...m, phone: e.target.value })} /></label>
        <label>City<input value={m.city} maxLength={80} placeholder="Mumbai" onChange={(e) => setM({ ...m, city: e.target.value })} /></label>
        <span className="cm-lbl is-w">Gender
          <span className="ml-gsw">
            {(['female', 'male'] as const).map((g) => <button key={g} type="button" className={m.gender === g ? 'is-on' : ''} aria-pressed={m.gender === g} onClick={() => setM({ ...m, gender: g })} data-testid="ml-add-gender" data-gender={g}>{g === 'female' ? 'Women' : 'Men'}</button>)}
          </span>
        </span>
        <span className="cm-lbl is-w">Groups
          <span className="ml-gsw is-wrap">
            {LIBRARY_GROUPS.map((g) => {
              const on = m.groups.includes(g);
              return <button key={g} type="button" className={on ? 'is-on' : ''} aria-pressed={on} onClick={() => setM({ ...m, groups: on ? m.groups.filter((x) => x !== g) : [...m.groups, g] })} data-testid="ml-add-group" data-group={g}>{g}</button>;
            })}
          </span>
        </span>
      </div>
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="cm-act">
        <button data-w-view type="button" className="mtm__btn" onClick={onClose}><W s="measurements.add">Cancel</W></button>
        <button type="button" className="mtm__btn is-pri" disabled={busy} data-testid="ml-add-save" onClick={() => {
          if (m.name.trim() === '') { setError('Please enter a name'); nameRef.current?.focus(); return; }
          setBusy(true);
          void (async () => {
            const made = await api<{ kind: Kind; id: string }>('POST', 'measurement-library/people', { name: m.name.trim() });
            if (!made.ok) { setBusy(false); setError(made.error); return; }
            const prof = await api('PUT', `measurement-library/performer/${made.value.id}/profile`, { role: m.role, gender: m.gender, groups: m.groups.length > 0 ? m.groups : ['Supporting cast'], phone: m.phone, city: m.city, groupNotes: {} });
            setBusy(false);
            if (!prof.ok) { setError(prof.error); return; }
            await onAdded(`performer:${made.value.id}`, m.name.trim());
          })();
        }}><W s="measurements.add">Add character</W></button>
      </div>
    </Modal>
  );
}

/** Only the library's own measurements, and only those taken: what a set is saved with. */
const taken = (m: Measures): Measures => Object.fromEntries(KEY_ORDER.flatMap((k) => { const v = m[k]; return v != null && v > 0 ? [[k, v]] : []; }));

/**
 * A new project set, as the same folder: name it on Profile (project, movie,
 * scene; start from a copy of what is open or a fresh form), take its
 * measurements on the three measuring tabs, and save. Nothing is written until
 * Save; a set needs its project's name.
 */
function NewSet({ who, updated, gender, from, unit: startUnit, onClose, onSave }: {
  who: string; updated: string; gender: Gender | null; from: Measures; unit: 'cm' | 'in'; onClose: () => void;
  onSave: (body: { projectLabel: string; movie: string; scene: string; measurements: Measures }) => Promise<string | null>;
}): React.ReactElement {
  const [tab, setTab] = useState<HeroTab>('profile');
  const [s, setS] = useState({ projectLabel: '', movie: '', scene: '', from: 'copy' as 'copy' | 'blank' });
  const [m, setM] = useState<Measures>(() => taken(from));
  const [unit, setUnit] = useState<'cm' | 'in'>(startUnit);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const word = useWordOf();
  const projectRef = useRef<HTMLInputElement>(null);
  useEffect(() => { projectRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const named = [s.projectLabel, s.movie, s.scene].map((x) => x.trim()).filter((x) => x !== '').join(' · ');
  /** True, and back on Profile with the name field focused, when the project has no name yet. */
  const unnamed = (): boolean => {
    if (s.projectLabel.trim() !== '') return false;
    setTab('profile');
    setError('Give the project a name');
    window.setTimeout(() => projectRef.current?.focus(), 0);
    return true;
  };
  const field = (k: 'projectLabel' | 'movie' | 'scene', label: string, placeholder: string): React.ReactElement => (
    <label className="ml-r">
      <span>{label}</span>
      <div className="ml-pill is-wide">
        <input ref={k === 'projectLabel' ? projectRef : undefined} value={s[k]} maxLength={120} placeholder={placeholder} aria-label={label}
          onChange={(e) => { setS({ ...s, [k]: e.target.value }); if (k === 'projectLabel') setError(null); }} data-testid={`ml-set-${k === 'projectLabel' ? 'project' : k}`} />
      </div>
    </label>
  );
  return (
    <div className="ml-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ml-ft ml-ftm" role="dialog" aria-modal="true" aria-label={word('measurements.set', 'New measurement set')} data-testid="ml-set-modal" data-tab={tab}>
        <FolderTabs tab={tab} onTab={setTab} testid="ml-set-tab" />
        <div className="ml-fc" role="tabpanel" aria-label={tab === 'profile' ? 'Profile' : FOLDER_TABS[tab].name}>
          <button data-w-view type="button" className="ml-x2" aria-label="Close" onClick={onClose}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19" /></svg>
          </button>
          {tab === 'profile' ? (
            <div className="ml-mg ml-mg-nd">
              <div className="ml-mf">
                <h2><W s="measurements.set">New measurement set</W></h2>
                <p className="ml-ms1">{who} <i>| Size updated {updated}</i></p>
                <p className="ml-en"><W s="measurements.set">Name the project, movie and scene this set is for.</W></p>
                <div className="ml-rows">
                  {field('projectLabel', 'Project name', 'e.g. Project 1')}
                  {field('movie', 'Movie name', 'Movie or episode')}
                  {field('scene', 'Scene name', 'e.g. Scene 14, ballroom')}
                </div>
                <div className="ml-from"><b>Start from</b>
                  <div role="group" aria-label="Start from">
                    <button type="button" className={s.from === 'copy' ? 'is-on' : ''} aria-pressed={s.from === 'copy'} onClick={() => { setS({ ...s, from: 'copy' }); setM(taken(from)); }} data-testid="ml-set-from" data-from="copy">Copy current measurements</button>
                    <button type="button" className={s.from === 'blank' ? 'is-on' : ''} aria-pressed={s.from === 'blank'} onClick={() => { setS({ ...s, from: 'blank' }); setM({}); }} data-testid="ml-set-from" data-from="blank">New sizes (fresh form)</button>
                  </div>
                </div>
                {error === null ? null : <p className="prj__note" role="alert" data-testid="ml-set-error">{error}</p>}
                <button type="button" className="ml-bt is-red is-go" onClick={() => { if (!unnamed()) setTab('fb'); }} data-testid="ml-set-go"><W s="measurements.set">Start measuring →</W></button>
              </div>
              <div className="ml-pr2"><ProfileFigure gender={gender} m={m} unit={unit} /></div>
            </div>
          ) : (
            <MeasurePane tab={tab} title={word('measurements.set', 'New measurement set')} who={who} updated={updated} gender={gender} m={m} unit={unit} onUnit={setUnit}
              onValue={(k, v) => setM((prev) => ({ ...prev, [k]: v }))} foot="Kept in centimetres." testid="ml-nd" />
          )}
          <div className="ml-ndf2">
            <span data-testid="ml-set-label">{s.projectLabel.trim() === '' ? 'Project name needed to save' : named}</span>
            <div>
              <button data-w-view type="button" className="ml-bt" onClick={onClose}><W s="measurements.set">Cancel</W></button>
              <button type="button" className="ml-bt is-red" disabled={busy} data-testid="ml-set-save" onClick={() => {
                if (unnamed()) return;
                setBusy(true);
                void onSave({ projectLabel: s.projectLabel.trim(), movie: s.movie.trim(), scene: s.scene.trim(), measurements: taken(m) })
                  .then((problem) => { setBusy(false); if (problem !== null) { setTab('profile'); setError(problem); } });
              }}><W s="measurements.set">Save measurement set</W></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SizeUniverse({ tab, onTab, gender, rows, onClose }: { tab: 'IND' | 'EU' | 'UK' | 'US'; onTab: (t: 'IND' | 'EU' | 'UK' | 'US') => void; gender: Gender; rows: ChartRow[]; onClose: () => void }): React.ReactElement {
  const d = SIZE_UNIVERSE[tab];
  const col: Record<'IND' | 'EU' | 'UK' | 'US', number> = { IND: 4, EU: 1, UK: 2, US: 3 };
  const word = useWordOf();
  return (
    <Modal title={word('measurements.universe', 'How sizes work around the world')} onClose={onClose} testid="ml-universe" wide>
      <div className="ml-suh">
        <div><div className="ml-eye"><W s="measurements.universe">Size universe</W></div><h3><W s="measurements.universe">How sizes work around the world</W></h3></div>
        <button data-w-view type="button" className="ml-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <p className="ml-sup"><W s="measurements.universe">One body, four ways of naming it. The same size M is called a different number in each system.</W></p>
      <div className="ml-sut" role="group" aria-label="Size system">
        {(['IND', 'EU', 'UK', 'US'] as const).map((k) => <button data-w-view key={k} type="button" className={tab === k ? 'is-on' : ''} aria-pressed={tab === k} onClick={() => onTab(k)} data-testid="ml-universe-tab" data-tab={k}>{k === 'IND' ? <><Flag w={16} /> </> : null}{k}</button>)}
      </div>
      <div className="ml-sub2"><h4>{d[0]}</h4><p>{d[1]}</p><p className="is-m">{d[2]}</p></div>
      <h4 className="ml-h">{gender === 'male' ? 'Menswear' : 'Womenswear'} conversion · {gender === 'male' ? 'chest' : 'bust'} in cm and inches</h4>
      <div className="ml-tb">
        <table className="is-narrow">
          <thead><tr><th>Size</th>{(['IND', 'EU', 'UK', 'US'] as const).map((k) => <th key={k} className={tab === k ? 'is-hl' : ''}>{k}</th>)}<th>{gender === 'male' ? 'Chest' : 'Bust'} cm</th><th>in</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r[0]}-${i}`}><td><b>{r[0]}</b></td>
                {(['IND', 'EU', 'UK', 'US'] as const).map((k) => <td key={k} className={tab === k ? 'is-hl' : ''}>{r[col[k]]}</td>)}
                <td>{r[5]}–{r[6]}</td><td>{(Number(r[5]) / 2.54).toFixed(1)}–{(Number(r[6]) / 2.54).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ml-tips">
        <div><b><W s="measurements.tips">Measure, do not guess</W></b><span><W s="measurements.tips">Tape snug, not tight, over the thinnest layer of clothing.</W></span></div>
        <div><b><W s="measurements.tips">Between sizes</W></b><span><W s="measurements.tips">Fit to the largest zone and let the workroom take in.</W></span></div>
        <div><b><W s="measurements.tips">Always use cm</W></b><span><W s="measurements.tips">Labels change by brand. Centimetres never do.</W></span></div>
      </div>
    </Modal>
  );
}

