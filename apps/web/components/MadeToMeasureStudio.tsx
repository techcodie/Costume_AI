'use client';

/**
 * MADE TO MEASURE, AS THE TEACHER DREW IT (26 November 2026).
 *
 * The Made to Measure Board: the studio's personal clients as cards — photo
 * or initials, name, gender and role, a small note, the six things taken so
 * far and the measuring progress — and "+ Add client". A card opens the
 * client: the seven steps (Top, Bottom, References, Timeline, Budget, Design
 * brief, Review) beside a body outline whose lines light as each measurement
 * is taken, and the client's summary.
 *
 * ON THE SERVER (0141). A client is a personal client: its name and note are
 * kept there (/api/personal-clients); what the steps take is its profile
 * (/api/made-to-measure), saved WHOLE a moment after each change, so a save
 * never clears what it did not show and the newest save is the state. The
 * screen says whether everything is saved. Measurements are centimetres on
 * the server and shown in the client's unit; one not taken is empty, never a
 * default. References are the studio's pictures; one chosen from a reference
 * board is that same picture.
 *
 * Every row is keyed on an id or a fixed key, never on what is typed in it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { uploadFile } from '../lib/files';
import {
  CARD_COLOURS, COST_LINES, FITS, MEAS, MILESTONES, STEPS,
  cardRows, costTotal, emptyProfile, fromUnit, garmentChoices, garmentsOf, headline, inr, pastel, planBack, progress,
  relative, shortDay, sheetText, stepDone, stepLine, toUnit,
  type Client, type Fit, type MeasureDef, type Part, type Profile, type StepId, type Unit,
} from '../lib/made-to-measure';
import { ServerImage } from './ServerMedia';
import { W } from './site/Words';
import { TOAST_EVENT } from './Toast';

const MAX_REFS = 12;
const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const initials2 = (name: string): string => (name.trim() === '' ? '?' : name.trim().slice(0, 2).toUpperCase());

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

/** A profile as the server takes it: words left empty are sent as nothing. */
function wire(p: Profile): Profile {
  const blank = (s: string | null): string | null => (s === null || s.trim() === '' ? null : s.trim());
  return { ...p, role: blank(p.role), design: { fit: p.design.fit, fabric: blank(p.design.fabric), colour: blank(p.design.colour), scene: blank(p.design.scene), notes: blank(p.design.notes) } };
}

const colours = (i: number): React.CSSProperties => {
  const c = CARD_COLOURS[i % CARD_COLOURS.length] ?? CARD_COLOURS[0] ?? ['#ffec82', '#e9c93a'];
  return { '--c': c[0], '--c2': c[1] } as React.CSSProperties;
};

/* ── the studio ── */

export function MadeToMeasureStudio(): React.ReactElement {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState | null>(null);
  // The open client's step, kept here so the screen can be read afresh after an edit without losing your place.
  const [step, setStep] = useState(0);
  // Bumped when Edit profile saves: the open client is drawn again from what was saved, never from its copy from before.
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    const r = await api<{ clients: Client[] }>('GET', 'made-to-measure');
    if (!r.ok) { setFailed(r.error); return; }
    setFailed(null);
    setClients(r.value.clients);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const index = (id: string): number => Math.max(0, (clients ?? []).findIndex((c) => c.id === id));
  const open = clients?.find((c) => c.id === openId) ?? null;

  return (
    <div className="mtm" data-testid="mtm-studio">
      {failed === null ? null : <p className="prj__note" role="alert" data-testid="mtm-unavailable">The clients could not be read: {failed}</p>}
      {clients === null ? (failed === null ? <p className="mtm__muted" aria-live="polite">Reading the clients…</p> : null) : open === null ? (
        <Board clients={clients} onOpen={(id) => { setOpenId(id); setStep(0); window.scrollTo(0, 0); }}
          onAdd={() => setModal({ name: '', role: '', note: '', gender: null, unit: 'cm', photoFileId: null, colour: clients.length })} />
      ) : (
        <ClientView key={`${open.id}:${version}`} client={open} colour={index(open.id)} step={step} onStep={setStep}
          onBack={async () => { setOpenId(null); await load(); window.scrollTo(0, 0); }}
          onEdit={(p) => setModal({ id: open.id, name: open.name, role: p.role ?? '', note: open.note ?? '', gender: p.gender, unit: p.unit, photoFileId: p.photoFileId, colour: index(open.id), profile: p })}
          onChanged={(c) => setClients((cs) => (cs ?? []).map((x) => (x.id === c.id ? c : x)))} />
      )}
      {modal === null ? null : (
        <ClientModal state={modal} onClose={() => setModal(null)}
          onSaved={async () => { setModal(null); await load(); setVersion((v) => v + 1); toast('Saved'); }}
          onRemoved={async () => { setModal(null); setOpenId(null); await load(); toast('Client removed'); }} />
      )}
    </div>
  );
}

/* ── the board ── */

function Board({ clients, onOpen, onAdd }: { clients: Client[]; onOpen: (id: string) => void; onAdd: () => void }): React.ReactElement {
  return (
    <>
      <div className="mtm__bar">
        <b><W s="made-to-measure.bar">Made to measure</W></b>
        <span><W s="made-to-measure.bar">Pick a client to take measurements, or add a new one.</W></span>
        <button data-w-view type="button" className="mtm__btn is-pri" onClick={onAdd} data-testid="mtm-add"><W s="made-to-measure.bar">+ Add client</W></button>
      </div>
      <section className="mtm__panel" aria-labelledby="mtm-board-title" data-testid="mtm-board">
        <h2 className="mtm__panel-title" id="mtm-board-title"><W s="made-to-measure.board">Made to Measure Board</W></h2>
        <p className="mtm__sub"><W s="made-to-measure.board">Client profiles with measurements, references, timeline and budget.</W></p>
        <ul className="mtm__cards">
          {clients.map((c, i) => {
            const p = c.profile ?? emptyProfile();
            const n = progress(p, c.refCount);
            const tag = [p.gender, p.role ?? 'Client'].filter((x): x is string => x !== null && x !== '').join(' · ');
            return (
              <li key={c.id}>
                <button data-w-view type="button" className="mtm__pc" style={colours(i)} onClick={() => onOpen(c.id)} data-testid="mtm-card" data-client={c.id}
                  aria-label={`Open ${c.name}: ${n} of 6 done`}>
                  <span className="mtm__ph">
                    {p.photoFileId === null ? <span className="mtm__ini" aria-hidden="true">{initials2(c.name)}</span> : <ServerImage fileId={p.photoFileId} alt="" quiet />}
                    <span className="mtm__go" aria-hidden="true">→</span>
                  </span>
                  <span className="mtm__bd">
                    <span className="mtm__pc-name">{c.name}</span>
                    <span className="mtm__tag">{tag}</span>
                    <span className="mtm__nt">{c.note ?? 'No notes yet.'}</span>
                    {cardRows(p, c.refCount).map((r, j) => (
                      <span key={r.label} className={`mtm__row${r.done ? '' : ' is-off'}`} data-testid="mtm-card-row" data-row={r.label}>
                        <span className="mtm__n">0{j + 1}</span><span className="mtm__t">{r.label}</span><span className="mtm__r">{r.value === '' ? '—' : r.value}</span>
                      </span>
                    ))}
                    <span className="mtm__prog"><span>MEASURING PROGRESS</span><span data-testid="mtm-card-progress">{n} / 6</span></span>
                  </span>
                </button>
              </li>
            );
          })}
          <li>
            <button data-w-view type="button" className="mtm__add" onClick={onAdd} data-testid="mtm-add-tile">
              <span><span className="mtm__plus" aria-hidden="true">+</span><b><W s="made-to-measure.board">Add client</W></b><span className="mtm__add-line" style={{ display: 'block' }}><W s="made-to-measure.board">Name, photo, gender and a small note</W></span></span>
            </button>
          </li>
        </ul>
      </section>
    </>
  );
}

/* ── adding and editing a client ── */

interface ModalState {
  id?: string; name: string; role: string; note: string; gender: Profile['gender']; unit: Unit; photoFileId: string | null; colour: number;
  /** The client's whole profile when editing, so a save keeps every step's work. */
  profile?: Profile;
}

function ClientModal({ state, onClose, onSaved, onRemoved }: {
  state: ModalState; onClose: () => void; onSaved: (id: string | null) => Promise<void>; onRemoved: () => Promise<void>;
}): React.ReactElement {
  const [m, setM] = useState<ModalState>(state);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (): Promise<void> => {
    if (m.name.trim() === '') { setError('Please enter a name'); nameRef.current?.focus(); return; }
    setBusy(true);
    const note = m.note.trim() === '' ? null : m.note.trim();
    let id = m.id ?? null;
    if (id === null) {
      const r = await api<{ item: { id: string } }>('POST', 'personal-clients', { name: m.name.trim(), ...(note === null ? {} : { note }) });
      if (!r.ok) { setBusy(false); setError(r.error); return; }
      id = r.value.item.id;
    } else {
      const r = await api('PATCH', `personal-clients/${id}`, { name: m.name.trim(), note });
      if (!r.ok) { setBusy(false); setError(r.error); return; }
    }
    const base = m.profile ?? emptyProfile();
    const r = await api('PUT', `made-to-measure/${id}`, wire({ ...base, gender: m.gender, role: m.role, unit: m.unit, photoFileId: m.photoFileId }));
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    await onSaved(id);
  };

  return (
    <div className="mtm__ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mtm__md" role="dialog" aria-modal="true" aria-labelledby="mtm-modal-title" data-testid="mtm-client-modal">
        <h3 className="mtm__md-title" id="mtm-modal-title">{m.id === undefined ? 'Add client' : 'Edit client'}</h3>
        <p className="mtm__sub"><W s="made-to-measure.client">Name, photo, gender and a small note for the profile card.</W></p>
        <div className="mtm__pup">
          <span className="mtm__avatar is-big" style={colours(m.colour)} aria-hidden="true">
            {m.photoFileId === null ? initials2(m.name) : <ServerImage fileId={m.photoFileId} alt="" quiet />}
          </span>
          <div>
            <label className="mtm__btn">
              <W s="made-to-measure.client">Upload photo</W>
              <input type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" data-testid="mtm-client-photo" onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f === undefined) return;
                setBusy(true);
                void uploadFile(f, { kind: 'picture' }).then((up) => {
                  setBusy(false);
                  if (!up.ok) setError(`The photo was not uploaded: ${up.error}`); else { setError(null); setM((x) => ({ ...x, photoFileId: up.file.id })); }
                });
              }} />
            </label>
            {m.photoFileId === null ? null : <> <button type="button" className="mtm__btn is-ghost" onClick={() => setM({ ...m, photoFileId: null })}><W s="made-to-measure.client">Remove</W></button></>}
          </div>
        </div>
        <label className="mtm__f" htmlFor="mtm-name">Client name</label>
        <input id="mtm-name" ref={nameRef} className="mtm__in" value={m.name} maxLength={40} placeholder="e.g. VESNA" onChange={(e) => setM({ ...m, name: e.target.value })} data-testid="mtm-client-name" />
        <span className="mtm__f" id="mtm-gender">Gender</span>
        <div className="mtm__seg" role="group" aria-labelledby="mtm-gender">
          {(['female', 'male'] as const).map((g) => (
            <button key={g} type="button" className={m.gender === g ? 'is-on' : ''} aria-pressed={m.gender === g}
              onClick={() => setM({ ...m, gender: m.gender === g ? null : g })} data-testid={`mtm-gender-${g}`}>{g === 'female' ? 'Female' : 'Male'}</button>
          ))}
        </div>
        <label className="mtm__f" htmlFor="mtm-role">Role or character</label>
        <input id="mtm-role" className="mtm__in" value={m.role} maxLength={50} placeholder="e.g. Lead · Film" onChange={(e) => setM({ ...m, role: e.target.value })} data-testid="mtm-client-role" />
        <label className="mtm__f" htmlFor="mtm-note">Small detail</label>
        <textarea id="mtm-note" className="mtm__in" style={{ minHeight: 70 }} maxLength={160} placeholder="Build, preferences, anything useful" value={m.note}
          onChange={(e) => setM({ ...m, note: e.target.value })} data-testid="mtm-client-note" />
        <span className="mtm__f" id="mtm-measure-in">Measure in</span>
        <div className="mtm__seg" role="group" aria-labelledby="mtm-measure-in">
          {(['cm', 'in'] as const).map((u) => (
            <button key={u} type="button" className={m.unit === u ? 'is-on' : ''} aria-pressed={m.unit === u} onClick={() => setM({ ...m, unit: u })} data-testid={`mtm-client-unit-${u}`}>{u === 'cm' ? 'cm' : 'inches'}</button>
          ))}
        </div>
        {error === null ? null : <p className="prj__note" role="alert" data-testid="mtm-client-error">{error}</p>}
        <div className="mtm__mfoot" style={{ marginTop: 22 }}>
          <div>{m.id === undefined ? null : (
            <button type="button" className="mtm__btn is-ghost is-danger" disabled={busy} data-testid="mtm-client-remove" onClick={() => {
              if (!armed) { setArmed(true); return; }
              setBusy(true);
              void api('DELETE', `personal-clients/${m.id}`).then(async (r) => { setBusy(false); if (!r.ok) setError(r.error); else await onRemoved(); });
            }}>{armed ? 'Click again to confirm' : 'Remove client'}</button>
          )}</div>
          <div className="mtm__sp" />
          <button data-w-view type="button" className="mtm__btn" onClick={onClose}><W s="made-to-measure.client">Cancel</W></button>
          <button type="button" className="mtm__btn is-pri" disabled={busy} onClick={() => { void save(); }} data-testid="mtm-client-save">{m.id === undefined ? 'Add client' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

/* ── one client ── */

type SaveState = 'saved' | 'saving' | 'error';

/**
 * THE PROFILE SAVES ITSELF, WHOLE, A MOMENT AFTER EACH CHANGE. A change while a
 * save is on its way is not lost: the save that follows sends the newest whole
 * profile. Leaving the client sends anything waiting at once.
 */
function useAutosave(clientId: string, onSaved: (p: Profile) => void): { state: SaveState; error: string | null; schedule: (p: Profile) => void; flush: () => Promise<void> } {
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<Profile | null>(null);
  const timer = useRef<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const send = useCallback(async (): Promise<void> => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    if (inFlight.current !== null) { await inFlight.current; }
    const p = latest.current;
    if (p === null) return;
    latest.current = null;
    setState('saving');
    const run = (async () => {
      const r = await api<{ profile: Profile }>('PUT', `made-to-measure/${clientId}`, wire(p));
      if (!r.ok) { setState('error'); setError(r.error); latest.current = latest.current ?? p; return; }
      setError(null);
      onSaved(p);
      setState(latest.current === null ? 'saved' : 'saving');
    })();
    inFlight.current = run;
    await run;
    inFlight.current = null;
    if (latest.current !== null && timer.current === null) await send();
  }, [clientId, onSaved]);
  const schedule = useCallback((p: Profile) => {
    latest.current = p;
    setState('saving');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; void send(); }, 500);
  }, [send]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  return { state, error, schedule, flush: send };
}

function ClientView({ client, colour, step, onStep: setStep, onBack, onEdit, onChanged }: {
  client: Client; colour: number; step: number; onStep: (i: number) => void; onBack: () => Promise<void>; onEdit: (p: Profile) => void; onChanged: (c: Client) => void;
}): React.ReactElement {
  const [profile, setProfile] = useState<Profile>(client.profile ?? emptyProfile());
  const [refCount, setRefCount] = useState(client.refCount);
  const [active, setActive] = useState<string | null>(null);
  const onSaved = useCallback((p: Profile) => onChanged({ ...client, refCount, profile: p }), [client, refCount, onChanged]);
  const saver = useAutosave(client.id, onSaved);
  const change = (p: Profile): void => { setProfile(p); saver.schedule(p); };
  const goto = (i: number): void => { setStep(i); setActive(null); window.scrollTo(0, 0); };
  const id = STEPS[step]?.id ?? 'top';
  const tag = [profile.gender === null ? '' : profile.gender[0]?.toUpperCase() + profile.gender.slice(1), profile.role ?? 'Client'].filter((x) => x !== '').join(' · ');

  return (
    <div data-testid="mtm-client" data-client={client.id}>
      <div className="mtm__crumb">
        <button data-w-view type="button" className="mtm__btn" data-testid="mtm-back" onClick={() => { void saver.flush().then(onBack); }}><W s="made-to-measure.open">← All clients</W></button>
        <span className="mtm__avatar" style={colours(colour)} aria-hidden="true">
          {profile.photoFileId === null ? initials2(client.name) : <ServerImage fileId={profile.photoFileId} alt="" quiet />}
        </span>
        <div><div className="mtm__nm">{client.name}</div><div className="mtm__rl">{tag}</div></div>
        <div className="mtm__sp" />
        <span className={`mtm__saved${saver.state === 'error' ? ' is-bad' : ''}`} role="status" data-testid="mtm-saved" data-state={saver.state}>
          {saver.state === 'saving' ? 'Saving…' : saver.state === 'error' ? `Not saved: ${saver.error ?? ''}` : 'All changes saved'}
        </span>
        <div className="mtm__seg" role="group" aria-label="Units">
          {(['cm', 'in'] as const).map((u) => (
            <button key={u} type="button" className={profile.unit === u ? 'is-on' : ''} aria-pressed={profile.unit === u}
              onClick={() => change({ ...profile, unit: u })} data-testid="mtm-unit" data-unit={u}>{u === 'cm' ? 'cm' : 'inches'}</button>
          ))}
        </div>
        <button data-w-view type="button" className="mtm__btn" data-testid="mtm-edit" onClick={() => { void saver.flush().then(() => onEdit(profile)); }}><W s="made-to-measure.open">Edit profile</W></button>
      </div>

      <nav className="mtm__stepper" aria-label="Steps" data-testid="mtm-stepper">
        {STEPS.map((s, i) => {
          const done = stepDone(profile, refCount, s.id);
          return (
            <button data-w-view key={s.id} type="button" className={`mtm__st${done ? ' is-done' : ''}${i === step ? ' is-act' : ''}${i <= step ? ' is-past' : ''}`}
              aria-current={i === step ? 'step' : undefined} onClick={() => goto(i)} data-testid="mtm-step" data-step={s.id} data-done={done}>
              <span className="mtm__dot" aria-hidden="true">{done ? '✓' : i + 1}</span>
              <span className="mtm__lb">{s.label}</span>
              <span className="mtm__sb">{stepLine(profile, refCount, s.id)}</span>
            </button>
          );
        })}
      </nav>

      <div className="mtm__grid">
        <section className="mtm__box" aria-label={STEPS[step]?.label ?? 'Step'} data-testid="mtm-step-body" data-step={id}>
          {id === 'top' || id === 'bottom' ? <MeasureStep part={id} profile={profile} onChange={change} onFocusLine={setActive} />
            : id === 'refs' ? <RefsStep client={client} onCount={(n) => { setRefCount(n); onChanged({ ...client, refCount: n, profile }); }} />
              : id === 'time' ? <TimeStep profile={profile} onChange={change} />
                : id === 'budget' ? <BudgetStep profile={profile} onChange={change} />
                  : id === 'design' ? <DesignStep profile={profile} onChange={change} goto={goto} />
                    : <ReviewStep client={client} profile={profile} refCount={refCount} goto={goto} />}
          <div className="mtm__nav">
            <button data-w-view type="button" className="mtm__btn" disabled={step === 0} onClick={() => goto(step - 1)} data-testid="mtm-prev"><W s="made-to-measure.open">← Back</W></button>
            {step === STEPS.length - 1 ? (
              <button type="button" className="mtm__btn is-red" data-testid="mtm-finish" onClick={() => { void saver.flush().then(async () => { toast(`Saved to ${client.name}`); await onBack(); }); }}>
                <W s="made-to-measure.open">Save &amp; back to clients</W>
              </button>
            ) : (
              <button data-w-view type="button" className="mtm__btn is-pri" onClick={() => goto(step + 1)} data-testid="mtm-next">Next: {STEPS[step + 1]?.label} →</button>
            )}
          </div>
        </section>
        <aside className="mtm__side" aria-label="Summary" data-testid="mtm-side"><Side profile={profile} active={active} /></aside>
      </div>
    </div>
  );
}

/* ── a number typed in a field that keeps what is being typed ── */

/**
 * A NUMBER FIELD THAT LETS YOU TYPE. A field bound straight to a number turns
 * "96." into "96" as you type it, so the decimal point can never be entered.
 * This keeps the text being typed while the field has focus, and shows the
 * stored value again once it does not.
 */
function NumberField({ value, onValue, ...rest }: { value: number | null; onValue: (v: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>): React.ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input {...rest} type="number" inputMode="decimal" value={draft ?? (value === null ? '' : String(value))}
      onFocus={(e) => { setDraft(value === null ? '' : String(value)); rest.onFocus?.(e); }}
      onBlur={(e) => { setDraft(null); rest.onBlur?.(e); }}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseFloat(e.target.value);
        onValue(e.target.value.trim() === '' || Number.isNaN(n) ? null : n);
      }} />
  );
}

/* ── Top and Bottom ── */

function MeasureStep({ part, profile, onChange, onFocusLine }: { part: Part; profile: Profile; onChange: (p: Profile) => void; onFocusLine: (l: string | null) => void }): React.ReactElement {
  const [own, setOwn] = useState('');
  const chosen = profile.garments[part];
  const custom = profile.custom[part];
  const setGarments = (garments: string[], customList = custom): void => onChange({ ...profile, garments: { ...profile.garments, [part]: garments }, custom: { ...profile.custom, [part]: customList } });
  const add = (): void => {
    const v = own.trim();
    if (v === '') return;
    const exists = garmentChoices(profile, part).find((g) => g.toLowerCase() === v.toLowerCase());
    const use = exists ?? v;
    setGarments(chosen.includes(use) ? chosen : [...chosen, use], exists === undefined ? [...custom, v] : custom);
    setOwn('');
  };
  const setMeasure = (k: string, cm: number | null): void => onChange({
    ...profile, measurements: { ...profile.measurements, [part]: { ...profile.measurements[part], [k]: cm === null ? null : Math.round(cm * 10) / 10 } },
  });
  const core = MEAS[part].filter((d) => d.core);
  const extra = MEAS[part].filter((d) => !d.core);
  return (
    <>
      <h2 className="mtm__h2">{part === 'top' ? 'Top' : 'Bottom'}</h2>
      <p className="mtm__lead">{part === 'top' ? <W s="made-to-measure.top">Choose the garment first, then take shoulders, chest, waist and sleeves.</W> : <W s="made-to-measure.bottom">Choose the garment first, then take the waist. Add the rest if the garment needs them.</W>}</p>
      <div className="mtm__gblock">
        <p className="mtm__gh">{part === 'top' ? <W s="made-to-measure.top">What are we making for the top?</W> : <W s="made-to-measure.bottom">What are we making for the bottom?</W>}<span><W s="made-to-measure.garments">Pick one or more</W>{profile.gender === null ? '' : ` · suggestions for ${profile.gender}`}</span></p>
        <div className="mtm__chips">
          {garmentChoices(profile, part).map((g) => {
            const on = chosen.includes(g);
            const button = (
              <button key={g} type="button" className={`mtm__gt${on ? ' is-on' : ''}`} style={pastel(g) as React.CSSProperties} aria-pressed={on}
                onClick={() => setGarments(on ? chosen.filter((x) => x !== g) : [...chosen, g])} data-testid="mtm-garment" data-part={part} data-garment={g}>{g}</button>
            );
            return custom.includes(g) ? (
              <span key={g} className="mtm__gw">{button}
                <button type="button" className="mtm__gx" aria-label={`Remove ${g}`} data-testid="mtm-garment-remove" data-garment={g}
                  onClick={() => setGarments(chosen.filter((x) => x !== g), custom.filter((x) => x !== g))}>×</button>
              </span>
            ) : button;
          })}
        </div>
        <div className="mtm__gadd">
          <input className="mtm__in" maxLength={30} placeholder="Add your own, e.g. Poncho" aria-label={`Add your own ${part} garment`} value={own}
            onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} data-testid="mtm-garment-own" data-part={part} />
          <button type="button" className="mtm__btn" onClick={add} data-testid="mtm-garment-add" data-part={part}><W s="made-to-measure.garments">+ Add</W></button>
        </div>
      </div>
      <h3 className="mtm__mgroup"><W s="made-to-measure.measures">Measurements</W></h3>
      {core.map((d) => <MeasureRow key={d.k} part={part} d={d} unit={profile.unit} value={profile.measurements[part][d.k] ?? null} onValue={(cm) => setMeasure(d.k, cm)} onFocusLine={onFocusLine} />)}
      {extra.length === 0 ? null : <h3 className="mtm__mgroup"><W s="made-to-measure.measures">Optional extras</W></h3>}
      {extra.map((d) => <MeasureRow key={d.k} part={part} d={d} unit={profile.unit} value={profile.measurements[part][d.k] ?? null} onValue={(cm) => setMeasure(d.k, cm)} onFocusLine={onFocusLine} />)}
    </>
  );
}

function MeasureRow({ part, d, unit, value, onValue, onFocusLine }: {
  part: Part; d: MeasureDef; unit: Unit; value: number | null; onValue: (cm: number | null) => void; onFocusLine: (l: string | null) => void;
}): React.ReactElement {
  const line = `${part}-${d.k}`;
  const inRange = (cm: number): number => Math.min(299.9, Math.max(0.1, cm));
  return (
    <div className="mtm__mrow" onFocus={() => onFocusLine(line)} data-testid="mtm-measure" data-part={part} data-k={d.k}>
      <div className="mtm__mtop">
        <div>
          <div className="mtm__ml" id={`mtm-ml-${line}`}>{d.label}{d.core ? null : <em>optional</em>}</div>
          <div className="mtm__mh">{d.hint}</div>
        </div>
        <div className="mtm__mnum">
          <button type="button" className="mtm__nudge" aria-label={`Decrease ${d.label}`} onClick={() => onValue(inRange((value ?? d.def) - 0.5))} data-testid="mtm-measure-dec">−</button>
          <NumberField value={value === null ? null : toUnit(value, unit)} step={0.1} min={0} placeholder="—" aria-labelledby={`mtm-ml-${line}`}
            onValue={(v) => onValue(v === null ? null : inRange(fromUnit(v, unit)))} data-testid="mtm-measure-input" />
          <span className="mtm__unit">{unit}</span>
          <button type="button" className="mtm__nudge" aria-label={`Increase ${d.label}`} onClick={() => onValue(inRange((value ?? d.def) + 0.5))} data-testid="mtm-measure-inc">+</button>
        </div>
      </div>
      <input type="range" className={`mtm__range${value === null ? ' is-untouched' : ''}`} min={d.min} max={d.max} step={0.5} value={value ?? d.def}
        aria-label={`${d.label} slider`} onChange={(e) => onValue(parseFloat(e.target.value))} data-testid="mtm-measure-range" />
      <div className="mtm__mscale">
        <span>{toUnit(d.min, unit)}</span>
        <span className={`mtm__chip${value === null ? '' : ' is-ok'}`} data-testid="mtm-measure-state">{value === null ? 'Not taken' : 'Taken'}</span>
        <span>{toUnit(d.max, unit)}</span>
      </div>
    </div>
  );
}

/* ── References ── */

interface Ref { id: string; fileId: string; caption: string | null }
interface BoardItem { id: string; fileId: string | null; caption: string | null; clientId: string | null }
interface OldRef { id: string; title: string; imageUrl: string | null }

function RefsStep({ client, onCount }: { client: Client; onCount: (n: number) => void }): React.ReactElement {
  const [refs, setRefs] = useState<Ref[] | null>(null);
  const [old, setOld] = useState<OldRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [picker, setPicker] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  // The count goes up to the stepper and the board; held in a ref so a new callback each render does not reload.
  const countRef = useRef(onCount);
  countRef.current = onCount;
  const load = useCallback(async () => {
    const r = await api<{ refs: Ref[] }>('GET', `made-to-measure/${client.id}/refs`);
    if (!r.ok) { toast(`The references could not be read: ${r.error}`); setRefs([]); return; }
    setRefs(r.value.refs);
    countRef.current(r.value.refs.length);
  }, [client.id]);
  useEffect(() => { void load(); }, [load]);
  // What the page before this one kept for the client: shown, so nothing saved there is out of sight.
  useEffect(() => {
    void api<{ items?: OldRef[] }>('GET', `personal-clients/${client.id}/references`).then((r) => { if (r.ok) setOld(r.value.items ?? []); });
  }, [client.id]);

  const addFiles = async (files: FileList | File[]): Promise<void> => {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    const room = MAX_REFS - (refs?.length ?? 0);
    if (room <= 0) { toast(`Limit of ${MAX_REFS} images reached`); return; }
    setBusy(true);
    for (const f of list.slice(0, room)) {
      const up = await uploadFile(f, { kind: 'picture' });
      if (!up.ok) { toast(`${f.name} was not uploaded: ${up.error}`); continue; }
      const r = await api('POST', `made-to-measure/${client.id}/refs`, { fileId: up.file.id });
      if (!r.ok) toast(r.error);
    }
    setBusy(false);
    await load();
  };

  return (
    <>
      <h2 className="mtm__h2"><W s="made-to-measure.refs">Reference images</W></h2>
      <p className="mtm__lead"><W s="made-to-measure.refs">Inspirations, silhouettes, fabric swatches. Upload your own or pull from your moodboards. Tap an image to preview it.</W></p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <button data-w-view type="button" className="mtm__btn is-pri" onClick={() => setPicker(true)} data-testid="mtm-from-boards"><W s="made-to-measure.refs">+ From moodboards</W></button>
      </div>
      <label className={`mtm__drop${over ? ' is-over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles(e.dataTransfer.files); }}>
        <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="visually-hidden" disabled={busy} data-testid="mtm-ref-upload"
          onChange={(e) => { const fs = e.target.files; if (fs !== null) void addFiles([...fs]); e.target.value = ''; }} />
        <b>{busy ? 'Uploading…' : <W s="made-to-measure.refs">Drop images here or tap to upload</W>}</b>JPG or PNG, up to 12 images
      </label>
      {refs === null ? <p className="mtm__muted" aria-live="polite">Reading the references…</p> : (
        <ul className="mtm__refs">
          {refs.map((r, i) => (
            <li key={r.id} className="mtm__ref" data-testid="mtm-ref" data-ref={r.id} data-file={r.fileId}>
              <button type="button" className="mtm__ref-im" aria-label={`Preview image ${i + 1}`} onClick={() => setLightbox(i)} data-testid="mtm-ref-open">
                <ServerImage fileId={r.fileId} alt={r.caption ?? `Reference image ${i + 1}`} />
              </button>
              <button type="button" className="mtm__x" aria-label="Remove" data-testid="mtm-ref-remove" onClick={() => {
                void api('DELETE', `made-to-measure/refs/${r.id}`).then(async (x) => { if (!x.ok) toast(x.error); await load(); });
              }}>×</button>
              <CaptionField refId={r.id} caption={r.caption} onSaved={(c) => setRefs((rs) => (rs ?? []).map((x) => (x.id === r.id ? { ...x, caption: c } : x)))} />
            </li>
          ))}
        </ul>
      )}
      {old.length === 0 ? null : (
        <div className="mtm__old" data-testid="mtm-old-refs">
          <h3 className="mtm__mgroup"><W s="made-to-measure.refs">Kept before this page changed</W></h3>
          <ul className="mtm__refs">
            {old.map((o) => (
              <li key={o.id} className="mtm__ref">
                {o.imageUrl === null ? <span className="mtm__muted">{o.title}</span> : (
                  // eslint-disable-next-line @next/next/no-img-element -- a presigned URL from our own storage
                  <img src={o.imageUrl} alt={o.title} style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }} />
                )}
                <input value={o.title} readOnly aria-label="Its title" />
              </li>
            ))}
          </ul>
        </div>
      )}
      {picker ? <Picker client={client} refs={refs ?? []} onClose={() => { setPicker(false); void load(); }} onChanged={load} /> : null}
      {lightbox === null || refs === null || refs.length === 0 ? null : (
        <Lightbox count={refs.length} index={Math.min(lightbox, refs.length - 1)} onIndex={setLightbox} onClose={() => setLightbox(null)}
          media={(i) => <ServerImage fileId={refs[i]?.fileId ?? ''} alt={refs[i]?.caption ?? 'Reference image'} />}
          info={(i) => (
            <>
              <h4><W s="made-to-measure.preview">Reference</W></h4>
              <div className="mtm__lb-cap">{refs[i]?.caption ?? 'No caption'}</div>
              <p className="mtm__sub" style={{ marginTop: 8 }}><W s="made-to-measure.preview">Edit the caption in the References step.</W></p>
            </>
          )} />
      )}
    </>
  );
}

function CaptionField({ refId, caption, onSaved }: { refId: string; caption: string | null; onSaved: (c: string | null) => void }): React.ReactElement {
  const [text, setText] = useState(caption ?? '');
  const saved = useRef(caption ?? '');
  const commit = (): void => {
    if (text === saved.current) return;
    saved.current = text;
    void api<{ caption: string | null }>('PATCH', `made-to-measure/refs/${refId}`, { caption: text }).then((r) => { if (!r.ok) toast(r.error); else onSaved(r.value.caption); });
  };
  return <input value={text} placeholder="Caption" aria-label="Caption" maxLength={120} onChange={(e) => setText(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} data-testid="mtm-ref-caption" />;
}

function Picker({ client, refs, onClose, onChanged }: { client: Client; refs: Ref[]; onClose: () => void; onChanged: () => Promise<void> }): React.ReactElement {
  const [items, setItems] = useState<(BoardItem & { board: string })[] | null>(null);
  const [tab, setTab] = useState<'tagged' | 'all'>('tagged');
  useEffect(() => {
    void api<{ boards: { name: string; items: BoardItem[] }[] }>('GET', 'reference-boards').then((r) => {
      setItems(r.ok ? r.value.boards.flatMap((b) => b.items.filter((i) => i.fileId !== null).map((i) => ({ ...i, board: b.name }))) : []);
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const all = items ?? [];
  const tagged = all.filter((i) => i.clientId === client.id);
  const list = tab === 'tagged' ? tagged : all;
  const toggle = async (it: BoardItem): Promise<void> => {
    const have = refs.find((r) => r.fileId === it.fileId);
    const r = have === undefined
      ? await api('POST', `made-to-measure/${client.id}/refs`, { fileId: it.fileId, caption: it.caption ?? '' })
      : await api('DELETE', `made-to-measure/refs/${have.id}`);
    if (!r.ok) toast(r.error);
    await onChanged();
  };
  return (
    <div className="mtm__ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mtm__md is-wide" role="dialog" aria-modal="true" aria-labelledby="mtm-picker-title" data-testid="mtm-picker">
        <h3 className="mtm__md-title" id="mtm-picker-title"><W s="made-to-measure.picker">Add from moodboards</W></h3>
        <p className="mtm__sub">Tap images to add or remove them as references for {client.name}.</p>
        <div className="mtm__tabs" role="group" aria-label="Which pictures">
          <button data-w-view type="button" className={`mtm__fp${tab === 'tagged' ? ' is-on' : ''}`} aria-pressed={tab === 'tagged'} onClick={() => setTab('tagged')} data-testid="mtm-picker-tab" data-tab="tagged">Tagged to {client.name} ({tagged.length})</button>
          <button data-w-view type="button" className={`mtm__fp${tab === 'all' ? ' is-on' : ''}`} aria-pressed={tab === 'all'} onClick={() => setTab('all')} data-testid="mtm-picker-tab" data-tab="all">All boards ({all.length})</button>
        </div>
        {items === null ? <p className="mtm__muted" aria-live="polite">Reading the boards…</p> : list.length === 0 ? (
          <p className="mtm__muted" data-testid="mtm-picker-empty">Nothing here yet. Tag board images to this character, or switch to All boards.</p>
        ) : (
          <div className="mtm__pk">
            {list.map((it) => {
              const on = refs.some((r) => r.fileId === it.fileId);
              return (
                <button key={it.id} type="button" className={on ? 'is-in' : ''} aria-pressed={on} aria-label={it.caption ?? it.board}
                  onClick={() => { void toggle(it); }} data-testid="mtm-picker-item" data-item={it.id}>
                  <ServerImage fileId={it.fileId ?? ''} alt="" quiet />
                  {on ? <b aria-hidden="true">✓</b> : null}
                </button>
              );
            })}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button data-w-view type="button" className="mtm__btn is-pri" onClick={onClose} data-testid="mtm-picker-done"><W s="made-to-measure.picker">Done</W></button>
        </div>
      </div>
    </div>
  );
}

/** The design's lightbox: the picture, its place in the set, and a panel about it; arrows and Escape work. */
export function Lightbox({ count, index, onIndex, onClose, media, info }: {
  count: number; index: number; onIndex: (i: number) => void; onClose: () => void; media: (i: number) => React.ReactNode; info: (i: number) => React.ReactNode;
}): React.ReactElement {
  const move = useCallback((d: number) => onIndex((index + d + count) % count), [index, count, onIndex]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName.toLowerCase() ?? '';
      if (e.key === 'Escape') onClose();
      else if (tag !== 'input' && tag !== 'textarea' && tag !== 'select' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) move(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move, onClose]);
  return (
    <div className="mtm__lbox" role="dialog" aria-modal="true" aria-label="Preview" data-testid="mtm-lightbox">
      <button type="button" className="mtm__lbx" aria-label="Close" onClick={onClose} data-testid="mtm-lightbox-close">×</button>
      <button type="button" className="mtm__lbn" aria-label="Previous" onClick={() => move(-1)}>‹</button>
      <div className="mtm__lbc">
        <div className="mtm__lbimg"><div>{media(index)}<div className="mtm__lbcount" data-testid="mtm-lightbox-count">{index + 1} / {count}</div></div></div>
        <div className="mtm__lbi">{info(index)}</div>
      </div>
      <button type="button" className="mtm__lbn" aria-label="Next" onClick={() => move(1)} data-testid="mtm-lightbox-next">›</button>
    </div>
  );
}

/* ── Timeline ── */

function TimeStep({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }): React.ReactElement {
  return (
    <>
      <h2 className="mtm__h2">Timeline</h2>
      <p className="mtm__lead"><W s="made-to-measure.time">Set the delivery date and plan backwards, or fill each milestone yourself.</W></p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <button type="button" className="mtm__btn" onClick={() => { onChange({ ...profile, timeline: planBack(profile) }); toast('Milestones planned'); }} data-testid="mtm-plan"><W s="made-to-measure.time">Plan backwards from delivery</W></button>
        <span className="mtm__sub" style={{ margin: 0 }}>Uses 30 days if no delivery date is set.</span>
      </div>
      <ol className="mtm__tl">
        {MILESTONES.map((m) => {
          const v = profile.timeline[m.k];
          return (
            <li key={m.k} className={`mtm__ms${v === null ? '' : ' is-has'}${m.k === 'deliver' ? ' is-fin' : ''}`} data-testid="mtm-milestone" data-k={m.k}>
              <div><div className="mtm__ms-n" id={`mtm-ms-${m.k}`}>{m.label}</div><div className="mtm__ms-rel">{v === null ? 'No date yet' : relative(v)}</div></div>
              <input type="date" value={v ?? ''} aria-labelledby={`mtm-ms-${m.k}`}
                onChange={(e) => onChange({ ...profile, timeline: { ...profile.timeline, [m.k]: e.target.value === '' ? null : e.target.value } })} data-testid="mtm-milestone-date" />
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* ── Budget ── */

function BudgetStep({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }): React.ReactElement {
  const b = profile.budget;
  const total = costTotal(profile);
  const advance = Math.round((total * b.advancePct) / 100);
  const cap = b.cap ?? 0;
  const setItem = (k: string, v: number | null): void => onChange({ ...profile, budget: { ...b, items: { ...b.items, [k]: v === null ? null : Math.max(0, v) } } });
  return (
    <>
      <h2 className="mtm__h2">Budget</h2>
      <p className="mtm__lead"><W s="made-to-measure.budget">Estimate the cost for this client. Amounts are in rupees.</W></p>
      <label className="mtm__f" htmlFor="mtm-cap">Client budget cap (optional)</label>
      <div className="mtm__cur" style={{ maxWidth: 220 }}>
        <NumberField id="mtm-cap" min={0} placeholder="0" value={b.cap} onValue={(v) => onChange({ ...profile, budget: { ...b, cap: v === null ? null : Math.max(0, v) } })} data-testid="mtm-cap" />
      </div>
      <h3 className="mtm__mgroup"><W s="made-to-measure.budget">Cost breakdown</W></h3>
      {COST_LINES.map((l) => (
        <div key={l.k} className="mtm__bi">
          <label className="mtm__bi-l" htmlFor={`mtm-cost-${l.k}`}>{l.label}</label>
          <div className="mtm__cur"><NumberField id={`mtm-cost-${l.k}`} min={0} placeholder="0" value={b.items[l.k]} onValue={(v) => setItem(l.k, v)} data-testid="mtm-cost" data-k={l.k} /></div>
        </div>
      ))}
      <label className="mtm__f" htmlFor="mtm-adv">Advance to collect (%)</label>
      <div className="mtm__two">
        <NumberField id="mtm-adv" className="mtm__in" min={0} max={100} value={b.advancePct}
          onValue={(v) => onChange({ ...profile, budget: { ...b, advancePct: v === null ? 0 : Math.min(100, Math.max(0, Math.round(v))) } })} data-testid="mtm-advance" />
        <span />
      </div>
      <div className="mtm__tot">
        <div><small>Total</small><b data-testid="mtm-total">₹{inr(total)}</b></div>
        <div><small>Advance</small><b data-testid="mtm-advance-amount">₹{inr(advance)}</b></div>
        <div><small>Balance</small><b data-testid="mtm-balance">₹{inr(total - advance)}</b></div>
      </div>
      <div className={`mtm__flag${cap > 0 && total > 0 ? (total > cap ? ' is-bad' : ' is-good') : ''}`} data-testid="mtm-flag">
        {cap > 0 && total > 0 ? (total > cap ? `₹${inr(total - cap)} over the client cap` : `₹${inr(cap - total)} within the client cap`) : ''}
      </div>
    </>
  );
}

/* ── Design brief ── */

function DesignStep({ profile, onChange, goto }: { profile: Profile; onChange: (p: Profile) => void; goto: (i: number) => void }): React.ReactElement {
  const d = profile.design;
  const g = garmentsOf(profile);
  const set = (patch: Partial<Profile['design']>): void => onChange({ ...profile, design: { ...d, ...patch } });
  return (
    <>
      <h2 className="mtm__h2">Design brief</h2>
      <p className="mtm__lead"><W s="made-to-measure.design">What the look is about. Garments are picked in the Top and Bottom steps.</W></p>
      <p className="mtm__gh"><W s="made-to-measure.design">Garments</W></p>
      <div className="mtm__chips">
        {g.length > 0 ? g.map((v) => <span key={v} className="mtm__tg is-big" style={pastel(v) as React.CSSProperties}>{v}</span>) : <span className="mtm__muted">None picked yet.</span>}
        <button data-w-view type="button" className="mtm__btn is-sm" onClick={() => goto(0)} data-testid="mtm-goto" data-step="top"><W s="made-to-measure.design">Choose top</W></button>
        <button data-w-view type="button" className="mtm__btn is-sm" onClick={() => goto(1)} data-testid="mtm-goto" data-step="bottom"><W s="made-to-measure.design">Choose bottom</W></button>
      </div>
      <span className="mtm__f" id="mtm-fit">Fit</span>
      <div className="mtm__chips" role="group" aria-labelledby="mtm-fit">
        {FITS.map((f) => (
          <button key={f.k} type="button" className={`mtm__gt${d.fit === f.k ? ' is-on' : ''}`} style={pastel(f.label) as React.CSSProperties} aria-pressed={d.fit === f.k}
            onClick={() => set({ fit: d.fit === f.k ? null : f.k as Fit })} data-testid="mtm-fit" data-fit={f.k}>{f.label}</button>
        ))}
      </div>
      <div className="mtm__two">
        <div><label className="mtm__f" htmlFor="mtm-fabric">Fabric</label>
          <input id="mtm-fabric" className="mtm__in" maxLength={120} value={d.fabric ?? ''} placeholder="e.g. Linen, wool blend" onChange={(e) => set({ fabric: e.target.value })} data-testid="mtm-fabric" /></div>
        <div><label className="mtm__f" htmlFor="mtm-colour">Colour</label>
          <input id="mtm-colour" className="mtm__in" maxLength={120} value={d.colour ?? ''} placeholder="e.g. Ochre, charcoal" onChange={(e) => set({ colour: e.target.value })} data-testid="mtm-colour" /></div>
      </div>
      <label className="mtm__f" htmlFor="mtm-scene">Scene or occasion</label>
      <input id="mtm-scene" className="mtm__in" maxLength={200} value={d.scene ?? ''} placeholder="e.g. Scene 14, courtroom" onChange={(e) => set({ scene: e.target.value })} data-testid="mtm-scene" />
      <label className="mtm__f" htmlFor="mtm-notes">Design notes</label>
      <textarea id="mtm-notes" className="mtm__in" maxLength={2000} value={d.notes ?? ''} placeholder="Collar, lapel, pockets, lining, special requests" onChange={(e) => set({ notes: e.target.value })} data-testid="mtm-notes" />
    </>
  );
}

/* ── Review ── */

const PEN = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
  </svg>
);

function ReviewStep({ client, profile, refCount, goto }: { client: Client; profile: Profile; refCount: number; goto: (i: number) => void }): React.ReactElement {
  const [refs, setRefs] = useState<Ref[]>([]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  useEffect(() => { void api<{ refs: Ref[] }>('GET', `made-to-measure/${client.id}/refs`).then((r) => { if (r.ok) setRefs(r.value.refs); }); }, [client.id]);
  const d = profile.design;
  const g = garmentsOf(profile);
  const u = profile.unit;
  const brief = [FITS.find((f) => f.k === d.fit)?.label ?? null, d.fabric, d.colour, d.scene].filter((x): x is string => x !== null && x !== '').join('  ·  ');
  const edit = (i: number, label: string): React.ReactElement => (
    <button data-w-view type="button" className="mtm__ed" aria-label={`Edit ${label}`} title={`Edit ${label}`} onClick={() => goto(i)} data-testid="mtm-edit-step" data-step={STEPS[i]?.id}>{PEN}</button>
  );
  const kvs = (part: Part): React.ReactElement[] => MEAS[part].map((m) => {
    const v = profile.measurements[part][m.k] ?? null;
    return <div key={m.k} className={`mtm__kv${v === null ? ' is-nil' : ''}`}><span>{m.label}</span><span>{v === null ? '—' : `${toUnit(v, u)} ${u}`}</span></div>;
  });
  return (
    <>
      <div className="mtm__rvh">
        <div className="mtm__eyebrow">Design brief · {client.name}{profile.gender === null ? '' : ` · ${profile.gender}`}{edit(5, 'design brief')}</div>
        <h2 className="mtm__rvt" data-testid="mtm-review-headline">{headline(profile)}</h2>
        <div className="mtm__chips">
          {g.length > 0 ? g.map((v) => <span key={v} className="mtm__tg is-big" style={pastel(v) as React.CSSProperties}>{v}</span>)
            : <span className="mtm__muted">No garment chosen yet. Pick one in the Top or Bottom step.</span>}
        </div>
        {brief === '' ? null : <div className="mtm__rvsub">{brief}</div>}
        {d.notes === null || d.notes === '' ? null : <div className="mtm__rvn">“{d.notes}”</div>}
      </div>
      <div className="mtm__rvg">
        {(['top', 'bottom'] as const).map((part, i) => (
          <div key={part} className="mtm__rs">
            <div className="mtm__rsh"><h4>{part === 'top' ? 'Top' : 'Bottom'}</h4>{edit(i, `${part} measurements`)}</div>
            <div className={`mtm__kv${profile.garments[part].length > 0 ? '' : ' is-nil'}`}><span>Garment</span><span>{profile.garments[part].join(', ') || '—'}</span></div>
            {kvs(part)}
          </div>
        ))}
      </div>
      <div className="mtm__rs">
        <div className="mtm__rsh"><h4>Reference images · {refCount}</h4>{edit(2, 'references')}</div>
        {refs.length === 0 ? <div className="mtm__muted">No reference images yet.</div> : (
          <div className="mtm__rgrid">
            {refs.map((r, i) => (
              <button key={r.id} type="button" className="mtm__rg" aria-label={`Preview image ${i + 1}`} onClick={() => setLightbox(i)}>
                <ServerImage fileId={r.fileId} alt="" quiet />{r.caption === null ? null : <span>{r.caption}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mtm__rvg">
        <div className="mtm__rs">
          <div className="mtm__rsh"><h4>Timeline</h4>{edit(3, 'timeline')}</div>
          {MILESTONES.map((m) => {
            const v = profile.timeline[m.k];
            return <div key={m.k} className={`mtm__kv${v === null ? ' is-nil' : ''}`}><span>{m.label}</span><span>{v === null ? '—' : `${shortDay(v)} · ${relative(v)}`}</span></div>;
          })}
        </div>
        <div className="mtm__rs">
          <div className="mtm__rsh"><h4>Budget</h4>{edit(4, 'budget')}</div>
          {COST_LINES.map((l) => <div key={l.k} className="mtm__kv"><span>{l.label}</span><span>₹{inr(profile.budget.items[l.k])}</span></div>)}
          <div className="mtm__kv is-sum"><span>Total</span><span data-testid="mtm-review-total">₹{inr(costTotal(profile))}</span></div>
          {(profile.budget.cap ?? 0) > 0 ? <div className="mtm__kv"><span>Client cap</span><span>₹{inr(profile.budget.cap)}</span></div> : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="mtm__btn" data-testid="mtm-copy" onClick={() => {
          const text = sheetText(client.name, profile, refCount);
          void navigator.clipboard.writeText(text).then(() => toast('Measurement sheet copied'), () => toast('Copy was blocked here'));
        }}><W s="made-to-measure.review">Copy measurement sheet</W></button>
      </div>
      {lightbox === null || refs.length === 0 ? null : (
        <Lightbox count={refs.length} index={Math.min(lightbox, refs.length - 1)} onIndex={setLightbox} onClose={() => setLightbox(null)}
          media={(i) => <ServerImage fileId={refs[i]?.fileId ?? ''} alt={refs[i]?.caption ?? 'Reference image'} />}
          info={(i) => <><h4><W s="made-to-measure.preview">Reference</W></h4><div className="mtm__lb-cap">{refs[i]?.caption ?? 'No caption'}</div><p className="mtm__sub" style={{ marginTop: 8 }}><W s="made-to-measure.preview">Edit the caption in the References step.</W></p></>} />
      )}
    </>
  );
}

/* ── the summary beside the steps ── */

/** The body outline, and where each measurement is taken on it. */
const LINES: readonly [string, string][] = [
  ['top-neck', 'M69 55H91'], ['top-shoulder', 'M44 69H116'], ['top-chest', 'M54 98H106'], ['top-waist', 'M57 135H103'],
  ['top-toplen', 'M72 58V178'], ['top-sleeve', 'M44 71L30 150'],
  ['bottom-waist', 'M57 142H103'], ['bottom-hip', 'M55 170H105'], ['bottom-rise', 'M92 142V192'],
  ['bottom-thigh', 'M58 216H79'], ['bottom-inseam', 'M80 192V308'], ['bottom-outseam', 'M104 188L98 308'],
];

function Side({ profile, active }: { profile: Profile; active: string | null }): React.ReactElement {
  const u = profile.unit;
  const g = garmentsOf(profile);
  const taken = useMemo(() => new Set(LINES.map(([k]) => k).filter((k) => {
    const [part, m] = k.split('-') as [Part, string];
    return profile.measurements[part][m] != null;
  })), [profile]);
  return (
    <div className="mtm__box">
      <svg className="mtm__fig" viewBox="0 0 160 320" role="img" aria-label="Body outline with measurement lines">
        <circle className="mtm__body" cx="80" cy="28" r="16" /><path className="mtm__body" d="M72 44V57M88 44V57" />
        <path className="mtm__body" d="M52 68Q80 58 108 68L104 140Q100 168 104 186H56Q60 168 56 140Z" />
        <path className="mtm__body" d="M52 68L36 76L28 150L38 154L46 90Z" /><path className="mtm__body" d="M108 68L124 76L132 150L122 154L114 90Z" />
        <path className="mtm__body" d="M56 186H80L78 310H62Z" /><path className="mtm__body" d="M80 186H104L98 310H82Z" />
        {LINES.map(([k, d]) => <path key={k} className={`mtm__ln${taken.has(k) ? ' is-has' : ''}${active === k ? ' is-on' : ''}`} d={d} data-line={k} data-taken={taken.has(k)} />)}
      </svg>
      {g.length === 0 ? null : <><h4 className="mtm__h4">Making</h4><div className="mtm__chips">{g.map((v) => <span key={v} className="mtm__tg" style={pastel(v) as React.CSSProperties}>{v}</span>)}</div></>}
      {(['top', 'bottom'] as const).map((part) => (
        <div key={part}>
          <h4 className="mtm__h4">{part === 'top' ? 'Top' : 'Bottom'}</h4>
          <dl className="mtm__sum">
            {MEAS[part].map((m) => {
              const v = profile.measurements[part][m.k] ?? null;
              return <div key={m.k} className={v === null ? 'is-nil' : ''} data-testid="mtm-side-row" data-part={part} data-k={m.k}><dt>{m.label}</dt><dd>{v === null ? '—' : `${toUnit(v, u)} ${u}`}</dd></div>;
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}

