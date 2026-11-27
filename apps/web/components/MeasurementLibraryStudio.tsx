'use client';

/**
 * THE MEASUREMENT LIBRARY, AS THE TEACHER DREW IT (27 November 2026).
 *
 * Every character of the production, every actor and client, as a size card:
 * the figure with its chest, waist and hips, the size read off the studio's
 * chart, four headline measurements and how many of the twenty-nine are
 * taken. A card opens the full page — the size with its IND, EU, UK and US
 * names, contacts, guidance by garment, where each measurement sits on the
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
  CARD_PALETTES, FIELD_GROUPS, LIBRARY_GROUPS, SIZE_UNIVERSE, genericCharts, measuredCount, nominalScale, recommend, shown,
  youtubeId, zoneScale, type ChartRow, type Gender, type GroupName, type MeasureKey, type Measures,
} from '../lib/measurement-library';
import { References, type PersonRow } from './DesignerCreate';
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
        <PersonPage key={keyOf(open)} person={open} index={people.indexOf(open)} projectTitle={projectTitle} lib={lib} chartFor={chartFor} generic={generic}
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

function Figure({ gender, m, ink, big = false }: { gender: Gender | null; m: Measures; ink: string; big?: boolean }): React.ReactElement {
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
            <text x="184" y={y + 4} fill={ink} fontSize={big ? 12 : 11} fontFamily="var(--font-mono)" fontWeight="500">{v}</text>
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

/* ── the list ── */

function LibraryList({ people, projectTitle, chartFor, q, onQ, filter, onFilter, onOpen, onAdd }: {
  people: Person[]; projectTitle: string; chartFor: (g: Gender) => ChartRow[]; q: string; onQ: (v: string) => void; filter: string; onFilter: (v: string) => void;
  onOpen: (p: Person) => void; onAdd: () => void;
}): React.ReactElement {
  const measured = people.filter((p) => measuredCount(p.measurements ?? {}, p.profile.gender)[0] >= 6).length;
  const kinds: [string, Kind][] = [['Characters', 'character'], ['Actors', 'performer'], ['Clients', 'client']];
  const filters = ['All', ...kinds.map(([l]) => l), ...LIBRARY_GROUPS, 'Needs measuring'];
  const needle = q.trim().toLowerCase();
  const shownPeople = people.filter((p) => {
    const kind = kinds.find(([l]) => l === filter)?.[1];
    if (kind !== undefined && p.kind !== kind) return false;
    if (filter === 'Needs measuring' && measuredCount(p.measurements ?? {}, p.profile.gender)[0] >= 6) return false;
    if (LIBRARY_GROUPS.includes(filter) && !p.profile.groups.includes(filter)) return false;
    return needle === '' || [p.name, p.profile.role ?? '', p.profile.groups.join(' '), p.profile.city ?? '', kindLabel[p.kind]].join(' ').toLowerCase().includes(needle);
  });
  return (
    <>
      <div className="ml-intro">
        <div>
          <div className="ml-eye">{projectTitle}</div>
          <h2>Every character, <i>perfectly sized</i></h2>
          <p>One profile per character with measurements, size guidance and fit notes. Open a card for the full page.</p>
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
            <button key={f} type="button" className={`ml-ch${filter === f ? ' is-on' : ''}`} aria-pressed={filter === f} onClick={() => onFilter(f)} data-testid="ml-filter" data-filter={f}>{f}</button>
          ))}
        </div>
        <button type="button" className="mtm__btn is-pri" style={{ height: 44 }} onClick={onAdd} data-testid="ml-add">+ Add character</button>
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
            <article key={keyOf(p)} className="ml-card" style={palette(people.indexOf(p))} tabIndex={0} aria-label={`${p.name} measurement profile`}
              onClick={() => onOpen(p)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(p); }} data-testid="ml-card" data-person={keyOf(p)}>
              <div className="ml-top">
                <span className="ml-ghost" aria-hidden="true">{p.name.slice(0, 1)}</span>
                <Figure gender={g} m={m} ink={pal[2]} />
                <span className="ml-tag">{p.profile.groups[0] ?? kindLabel[p.kind]}</span>
                {size !== undefined ? <span className="ml-sz" data-testid="ml-card-size"><i>Size</i>{size[0]}<small>IND {size[4]}</small></span>
                  : <span className="ml-sz is-off" data-testid="ml-card-size"><i>Size</i>—<small>{g === null ? 'set Women or Men' : 'to measure'}</small></span>}
              </div>
              <div className="ml-bd">
                <h3>{p.name}</h3>
                <p className="ml-pr">{sub}</p>
                <div className="ml-st">{stat('heightCm', 'Height')}{stat('chestCm', g === 'female' ? 'Bust' : 'Chest')}{stat('waistCm', 'Waist')}{stat('hipsCm', 'Hips')}</div>
                <div className="ml-pg"><i style={{ width: `${of === 0 ? 0 : Math.round((done / of) * 100)}%` }} /></div>
                <div className="ml-pgl">
                  <span data-testid="ml-card-measured">{done} of {of} measured{p.setCount > 0 ? ` · ${p.setCount} set${p.setCount > 1 ? 's' : ''}` : ''}</span>
                  <span>{p.measuredAt === null ? 'Never measured' : `Last ${day(p.measuredAt)}`}</span>
                </div>
                <button type="button" className="ml-go" aria-label={`Open ${p.name} full profile`} onClick={(e) => { e.stopPropagation(); onOpen(p); }}>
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

function PersonPage({ person, index, projectTitle, lib, chartFor, generic, onBack, reload, onRemoved }: {
  person: Person; index: number; projectTitle: string; lib: Library; chartFor: (g: Gender) => ChartRow[]; generic: ReturnType<typeof genericCharts>;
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
  const pal = CARD_PALETTES[index % CARD_PALETTES.length] ?? CARD_PALETTES[0] ?? ['', '', '#5a3d00'];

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

  return (
    <section className="ml-pg2" data-testid="ml-page" data-person={keyOf(person)}>
      <div className="ml-hero" style={palette(index)}>
        <div className="ml-hl">
          <button type="button" className="ml-back" onClick={() => { void flushAll().then(onBack); }} data-testid="ml-back">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>All characters
          </button>
          <div className="ml-tags">
            {profile.groups.map((g) => <span key={g}>{g}</span>)}
            {current === null ? null : <span className="is-set">{setLabel(current)}</span>}
          </div>
          <h2>{person.name}</h2>
          <p className="ml-sub">{sub}</p>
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
            <button type="button" className="ml-link" onClick={() => setUniverse('IND')} data-testid="ml-understand">Understand sizes</button>
          </div>
          <div className="ml-ct">
            <label className="ml-ed">
              <span className="is-wa" title="WhatsApp number" aria-hidden="true">
                <svg width="19" height="19" viewBox="0 0 24 24"><path fill="#25D366" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2z" /><path fill="#fff" d="M8.6 7.3c-.2 0-.5.1-.7.4-.3.4-.9 1-.9 2.3s.9 2.6 1 2.7c.1.2 1.8 2.9 4.5 3.9 2.2.9 2.7.7 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3l-1.7-.8c-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.4-1.8-.2-.2 0-.4.1-.5l.4-.5c.1-.1.2-.3.2-.4.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4z" /></svg>
              </span>
              <input value={profile.phone ?? ''} maxLength={40} placeholder="WhatsApp number" aria-label="WhatsApp number" onChange={(e) => changeProfile({ phone: e.target.value })} data-testid="ml-phone" />{PEN}
            </label>
            <label className="ml-ed"><span>City</span><input value={profile.city ?? ''} maxLength={80} placeholder="Add city" aria-label="City" onChange={(e) => changeProfile({ city: e.target.value })} data-testid="ml-city" />{PEN}</label>
            <span className="ml-gsw" role="group" aria-label="Size chart">
              {(['female', 'male'] as const).map((g) => (
                <button key={g} type="button" className={gender === g ? 'is-on' : ''} aria-pressed={gender === g} onClick={() => changeProfile({ gender: g })} data-testid="ml-gender" data-gender={g}>{g === 'female' ? 'Women' : 'Men'}</button>
              ))}
            </span>
          </div>
          <div className="ml-hs">
            <div><b data-testid="ml-done">{done}/{of}</b><span>Measured</span></div>
            <div><b>{current === null ? (measuredAt === null ? 'Never' : day(measuredAt)) : current.measuredOn === null ? 'Never' : day(current.measuredOn)}</b><span>Last updated</span></div>
            <div>
              <label className="ml-ed ml-hh">
                <NumberIn value={m.heightCm ?? null} unit={unit} kg={false} onValue={(v) => changeMeasure('heightCm', v)} label="Height" testid="ml-height" /><em>{unit}</em>{PEN}
              </label>
              <span>Height</span>
            </div>
          </div>
          <div className="ml-acts">
            {sheetTarget === null ? <button type="button" className="mtm__btn" disabled title="Measure first">Export PDF</button>
              : <a className="mtm__btn" href={`/designer/measurements/sheet?${sheetTarget}`} target="_blank" rel="noopener noreferrer" data-testid="ml-export">Export PDF</a>}
            <select aria-label="Share with tailor" value="" data-testid="ml-share" disabled={shareTarget === null} onChange={(e) => {
              const vendor = e.target.value;
              if (vendor === '' || shareTarget === null) return;
              void flushAll().then(async () => {
                const r = await api<{ alreadyShared: boolean }>('POST', `tailors/${vendor}/documents/measurement-sheet`, shareTarget);
                const name = vendors.find((v) => v.id === vendor)?.name ?? 'the workshop';
                toast(!r.ok ? r.error : r.value.alreadyShared ? `Already on ${name}’s Measurement Guide` : `Shared with ${name}. They will see the size profile only.`);
              });
            }}>
              <option value="">Share with tailor…</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <button type="button" className="mtm__btn" onClick={() => setNewSet(true)} data-testid="ml-new-set">+ New measurement set</button>
          </div>
        </div>
        <div className="ml-hr"><Figure gender={gender} m={m} ink={pal[2]} big /></div>
      </div>

      <div className="ml-ptabs">
        <span className="ml-ptl">Project size charts</span>
        <div className="ml-sets" role="group" aria-label="Measurement sets">
          <button type="button" className={setId === 'base' ? 'is-on' : ''} aria-pressed={setId === 'base'} onClick={() => { setSetId('base'); setArmedSet(false); }} data-testid="ml-set" data-set="base">Default</button>
          {sets.map((s) => (
            <button key={s.id} type="button" className={setId === s.id ? 'is-on' : ''} aria-pressed={setId === s.id} onClick={() => { setSetId(s.id); setArmedSet(false); }} data-testid="ml-set" data-set={s.id}>{setLabel(s)}</button>
          ))}
          <button type="button" className="is-add" onClick={() => setNewSet(true)}>+ New project set</button>
        </div>
      </div>

      <div className="ml-cols">
        <div className="ml-gd">
          <TrainingVideo id={lib.trainingVideoId} reload={reload} />
          {rec === null || rows === null || gender === null ? (
            <p className="ml-hint" data-testid="ml-no-guide">Choose Women or Men above to read the size chart and see the guidance by garment.</p>
          ) : (
            <>
              <h4 className="ml-h is-first">By garment</h4>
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
            <h3>Measurements</h3>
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
                {g.fields.filter((f) => f.womenOnly !== true || gender === 'female').map((f) => (
                  <label key={f.key}>
                    <span>{f.key === 'chestCm' && gender === 'female' ? 'Bust' : f.label}</span>
                    <div>
                      <NumberIn value={m[f.key] ?? null} unit={unit} kg={f.unit === 'kg'} onValue={(v) => changeMeasure(f.key, v)} label={f.label} testid={`ml-in-${f.key}`} />
                      <em>{f.unit === 'kg' ? 'kg' : unit}</em>{PEN}
                    </div>
                  </label>
                ))}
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
        <NewSet onClose={() => setNewSet(false)} onSave={async (body) => {
          await flushAll();
          const r = await api<{ id: string }>('POST', `measurement-library/${person.kind}/${person.id}/sets`, body);
          if (!r.ok) return r.error;
          setNewSet(false);
          await loadSets();
          setSetId(r.value.id);
          toast('Set created. Edits now go to this set.');
          return null;
        }} />
      ) : null}
      {universe === null ? null : <SizeUniverse tab={universe} onTab={setUniverse} gender={gender ?? 'female'} rows={chartFor(gender ?? 'female')} onClose={() => setUniverse(null)} />}
    </section>
  );
}

/** A measurement field that lets you type: the text is kept while the field has focus, the stored value shown once it does not. */
function NumberIn({ value, unit, kg, onValue, label, testid }: { value: number | null; unit: 'cm' | 'in'; kg: boolean; onValue: (cm: number | null) => void; label: string; testid: string }): React.ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const display = value === null || !(value > 0) ? '' : String(kg ? value : shown(value, unit));
  return (
    <input className="ml-in" type="number" inputMode="decimal" step={0.5} min={0} placeholder="0" aria-label={label} value={draft ?? display} data-testid={testid}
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
          <button type="button" className="mtm__btn" onClick={onUniverse}>Understand sizes</button>
          <button type="button" className={`mtm__btn${edit ? ' is-pri' : ''}`} onClick={() => { if (edit) void saver.flush().then(reload); setEdit(!edit); }} data-testid="ml-chart-edit">{PEN}{edit ? ' Done editing' : ' Edit chart'}</button>
          {edit || saved ? <button type="button" className="mtm__btn" data-testid="ml-chart-reset" onClick={() => {
            void api('DELETE', `size-charts/${gender}`).then(async (r) => { if (!r.ok) { toast(r.error); return; } setEdit(false); setDraft(generic); await reload(); toast('Chart reset to the default values'); });
          }}>Reset</button> : null}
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
      <h4 className="ml-h">Same sizes in EU, UK and US</h4>
      <p className="ml-hint" style={{ margin: '-6px 0 10px' }}>Fill in the Indian measurements and these follow automatically.</p>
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
        <div><div className="ml-eye">Training video</div><h4>How to take and read size measurements</h4></div>
        {id === null ? null : (
          <div className="ml-va">
            <a className="mtm__btn" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Open on YouTube</a>
            <button type="button" className="mtm__btn" onClick={() => { void save(null); }}>Change</button>
          </div>
        )}
      </div>
      {id !== null ? (
        <div className="ml-vf"><iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title="Size training video" allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div>
      ) : (
        <div className="ml-vp">
          <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="12" fill="#ff0000" /><path d="M17 13l15 9-15 9z" fill="#fff" /></svg>
          <div>
            <b>Add a YouTube training video</b><span>Paste a link that shows your team how to measure and read sizes.</span>
            <div className="ml-vi">
              <input value={link} placeholder="https://youtu.be/…" aria-label="YouTube link" onChange={(e) => setLink(e.target.value)} data-testid="ml-video-link" />
              <button type="button" className="mtm__btn is-pri" data-testid="ml-video-save" onClick={() => {
                const v = youtubeId(link);
                if (v === '') { toast('Paste a YouTube link'); return; }
                void save(v);
              }}>Save</button>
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
        <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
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
        }}>Add character</button>
      </div>
    </Modal>
  );
}

function NewSet({ onClose, onSave }: { onClose: () => void; onSave: (body: { projectLabel: string; movie: string; scene: string; from: 'copy' | 'blank' }) => Promise<string | null> }): React.ReactElement {
  const [s, setS] = useState({ projectLabel: '', movie: '', scene: '', from: 'copy' as 'copy' | 'blank' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="New measurement set" sub="Each project gets its own tab with its own measurements and size chart. The default set stays untouched." onClose={onClose} testid="ml-set-modal">
      <div className="cm-f">
        <label>Project<input value={s.projectLabel} maxLength={120} placeholder="e.g. Project 1" onChange={(e) => setS({ ...s, projectLabel: e.target.value })} data-testid="ml-set-project" /></label>
        <label>Movie<input value={s.movie} maxLength={120} placeholder="Movie or episode" onChange={(e) => setS({ ...s, movie: e.target.value })} /></label>
        <label className="is-w">Scene<input value={s.scene} maxLength={120} placeholder="e.g. Scene 14, ballroom" onChange={(e) => setS({ ...s, scene: e.target.value })} data-testid="ml-set-scene" /></label>
        <span className="cm-lbl is-w">Start from
          <span className="ml-gsw">
            <button type="button" className={s.from === 'copy' ? 'is-on' : ''} aria-pressed={s.from === 'copy'} onClick={() => setS({ ...s, from: 'copy' })} data-testid="ml-set-from" data-from="copy">Copy current measurements</button>
            <button type="button" className={s.from === 'blank' ? 'is-on' : ''} aria-pressed={s.from === 'blank'} onClick={() => setS({ ...s, from: 'blank' })} data-testid="ml-set-from" data-from="blank">New sizes (fresh form)</button>
          </span>
        </span>
      </div>
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="cm-act">
        <button type="button" className="mtm__btn" onClick={onClose}>Cancel</button>
        <button type="button" className="mtm__btn is-pri" disabled={busy} data-testid="ml-set-save" onClick={() => {
          if (s.projectLabel.trim() === '') { setError('Give the project a name'); return; }
          setBusy(true);
          void onSave(s).then((problem) => { setBusy(false); if (problem !== null) setError(problem); });
        }}>Create set</button>
      </div>
    </Modal>
  );
}

function SizeUniverse({ tab, onTab, gender, rows, onClose }: { tab: 'IND' | 'EU' | 'UK' | 'US'; onTab: (t: 'IND' | 'EU' | 'UK' | 'US') => void; gender: Gender; rows: ChartRow[]; onClose: () => void }): React.ReactElement {
  const d = SIZE_UNIVERSE[tab];
  const col: Record<'IND' | 'EU' | 'UK' | 'US', number> = { IND: 4, EU: 1, UK: 2, US: 3 };
  return (
    <Modal title="How sizes work around the world" onClose={onClose} testid="ml-universe" wide>
      <div className="ml-suh">
        <div><div className="ml-eye">Size universe</div><h3>How sizes work around the world</h3></div>
        <button type="button" className="ml-x" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <p className="ml-sup">One body, four ways of naming it. The same size M is called a different number in each system.</p>
      <div className="ml-sut" role="group" aria-label="Size system">
        {(['IND', 'EU', 'UK', 'US'] as const).map((k) => <button key={k} type="button" className={tab === k ? 'is-on' : ''} aria-pressed={tab === k} onClick={() => onTab(k)} data-testid="ml-universe-tab" data-tab={k}>{k === 'IND' ? <><Flag w={16} /> </> : null}{k}</button>)}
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
        <div><b>Measure, do not guess</b><span>Tape snug, not tight, over the thinnest layer of clothing.</span></div>
        <div><b>Between sizes</b><span>Fit to the largest zone and let the workroom take in.</span></div>
        <div><b>Always use cm</b><span>Labels change by brand. Centimetres never do.</span></div>
      </div>
    </Modal>
  );
}

