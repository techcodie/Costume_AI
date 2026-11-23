'use client';

/**
 * THE MEASUREMENT GLOSSARY TAB (preview25 `tpMGlossary`, design line 16187;
 * Update 3, Prompt 3b): how every measurement is taken, built here or shown as
 * an uploaded chart, then logged and sent to the workshop.
 *
 * The rows ARE the organisation's `pom_definitions` — the same library the
 * Sizes & Measurements pages read — edited in place: the name, how it is
 * taken, and where on the body ("Taken at", the library's `body_region`). The
 * figure draws each row where it is taken, with the number the table shows,
 * and the send snapshots that order, so the number a workshop reads beside
 * "Chest" is the number on the figure it was sent (GlossaryFigure.tsx).
 *
 * A row nobody described says so; nothing writes a plausible sentence for it.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { BODY_REGIONS_HEAD_TO_TOE, REGION_LABELS, type BodyRegion } from '../lib/api';
import { dayText, type RequestCard } from '../lib/tailor-requests';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { useEditAutosave } from '../lib/use-edit-autosave';
import { ConfirmAction } from './ConfirmAction';
import { GlossaryFigure, unsetLabel, type FigureRow } from './GlossaryFigure';
import { hrefFor } from '../lib/entities';

interface Pom { id: string; name: string; code: string; description: string | null; bodyRegion: BodyRegion | null }
interface Chart { id: string; url: string; mediaType: string; createdBy: string; createdAt: string }
type Phase = 'loading' | 'ready' | 'failed';

const asRegion = (v: string): BodyRegion | null => (BODY_REGIONS_HEAD_TO_TOE as readonly string[]).includes(v) ? v as BodyRegion : null;

/** "Taken at": the library's regions, head to toe, and "not set" saying what the figure does with the name. */
function TakenAt({ value, name, onChange, testid, label }: {
  value: BodyRegion | null; name: string; onChange: (r: BodyRegion | null) => void; testid: string; label: string;
}): React.ReactElement {
  return (
    <select className="tgl__input tgl__where" value={value ?? ''} aria-label={label} data-testid={testid}
      onChange={(e) => onChange(asRegion(e.target.value))}>
      <option value="">{unsetLabel(name)}</option>
      {BODY_REGIONS_HEAD_TO_TOE.map((r) => <option key={r} value={r}>{REGION_LABELS[r]}</option>)}
    </select>
  );
}

/** One row, saved whole: name, description and region together, so a quick second edit cannot drop the first. */
function GlossaryRow({ pom, n, active, onActive, onPlace, onRemoved }: {
  pom: Pom; n: number; active: boolean;
  onActive: (id: string | null) => void;
  /** The name and region as typed, so the figure follows the row before the save comes back. */
  onPlace: (id: string, name: string, region: BodyRegion | null) => void;
  onRemoved: () => void;
}): React.ReactElement {
  const [name, setName] = useState(pom.name);
  const [how, setHow] = useState(pom.description ?? '');
  const [region, setRegion] = useState<BodyRegion | null>(pom.bodyRegion);
  const latest = useRef({ name: pom.name, how: pom.description ?? '', region: pom.bodyRegion });
  /* Two slots: a save coming back clears its own sentence, never a failed removal's. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async (): Promise<void> => {
    const d = latest.current;
    if (d.name.trim() === '') { setSaveError('A measurement needs a name.'); throw new Error('refused'); }
    const r = await fetch(`/api/pom-definitions/${pom.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: d.name.trim(), description: d.how.trim() === '' ? null : d.how.trim(), bodyRegion: d.region }),
    });
    if (!r.ok) {
      setSaveError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${r.status}).`);
      throw new Error('refused');
    }
    setSaveError(null);
  }, [pom.id]);
  const { label, edited, flush } = useEditAutosave(save);

  const edit = (patch: Partial<typeof latest.current>, now = false): void => {
    latest.current = { ...latest.current, ...patch };
    if (patch.name !== undefined) setName(patch.name);
    if (patch.how !== undefined) setHow(patch.how);
    if (patch.region !== undefined) setRegion(patch.region);
    onPlace(pom.id, latest.current.name, latest.current.region);
    edited();
    if (now) flush();
  };

  return (
    <tr className={`tgl__row${active ? ' is-active' : ''}`} data-testid="glossary-row" data-pom={pom.id}
      onMouseEnter={() => onActive(pom.id)} onMouseLeave={() => onActive(null)} onFocus={() => onActive(pom.id)} onBlur={() => onActive(null)}>
      <td><span className="tgl__n">{n}</span></td>
      <td className="tgl__what">
        <input className="tgl__input" value={name} maxLength={80} aria-label={`Measurement ${n}`} data-testid="glossary-name"
          onChange={(e) => edit({ name: e.target.value })} onBlur={flush} />
        <TakenAt value={region} name={name} label={`Where ${name === '' ? `measurement ${n}` : name} is taken`} testid="glossary-where"
          onChange={(r) => edit({ region: r }, true)} />
      </td>
      <td>
        <textarea className="tgl__input" value={how} maxLength={300} placeholder="No description recorded"
          aria-label={`How we measure ${name}`} data-testid="glossary-how" onChange={(e) => edit({ how: e.target.value })} onBlur={flush} />
        <span className="tsend__hint" aria-live="polite" data-testid="glossary-save-state">{label}</span>
        {saveError === null ? null : <p className="tsend__error" role="alert">{saveError}</p>}
        {error === null ? null : <p className="tsend__error" role="alert">{error}</p>}
      </td>
      <td>
        <ConfirmAction label={<><span aria-hidden="true">×</span><span className="visually-hidden">Remove {pom.name}</span></>}
          confirmLabel="Remove measurement"
          consequence={`Remove “${pom.name}” from your glossary? Specifications that use it keep it until they let it go.`}
          onConfirm={() => {
            void fetch(`/api/pom-definitions/${pom.id}`, { method: 'DELETE' }).then(async (r) => {
              if (r.ok) { onRemoved(); return; }
              setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not removed (${r.status}).`);
            });
          }}
          testid={`glossary-remove-${pom.id}`} className="tsend__rm" />
      </td>
    </tr>
  );
}

export function TailorGlossary({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [poms, setPoms] = useState<Pom[]>([]);
  const [chart, setChart] = useState<Chart | null>(null);
  const [sent, setSent] = useState<RequestCard[]>([]);
  const [newName, setNewName] = useState('');
  const [newHow, setNewHow] = useState('');
  const [newRegion, setNewRegion] = useState<BodyRegion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  /** The row being worked on, by its id: its mark is drawn strong on the figure, and the reverse. */
  const [active, setActive] = useState<string | null>(null);
  /** Names and regions as typed, by row id, ahead of the saves. */
  const [live, setLive] = useState<Record<string, { name: string; region: BodyRegion | null }>>({});
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const [p, c, s] = await Promise.all([
      fetch('/api/pom-definitions').catch(() => null),
      fetch('/api/measurement-charts/latest').catch(() => null),
      fetch(`/api/project-tailor-requests?vendorId=${vendorId}&kind=glossary`).catch(() => null),
    ]);
    if (p === null || !p.ok || c === null || !c.ok) { setPhase('failed'); return; }
    setPoms(((await p.json()) as { poms: Pom[] }).poms);
    setChart(((await c.json()) as { chart: Chart | null }).chart);
    if (s !== null && s.ok) setSent(((await s.json()) as { requests: RequestCard[] }).requests);
    setPhase('ready');
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (newName.trim() === '') { setError('Name the measurement.'); return; }
    const r = await fetch('/api/pom-definitions', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: newName.trim(), ...(newHow.trim() === '' ? {} : { description: newHow.trim() }), ...(newRegion === null ? {} : { bodyRegion: newRegion }),
      }),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not added (${r.status}).`); return; }
    setNewName(''); setNewHow(''); setNewRegion(null);
    await load();
  };

  const upload = async (file: File): Promise<void> => {
    setError(null);
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { setError(up.error); return; }
    const r = await fetch('/api/measurement-charts/latest', {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up),
    });
    if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not saved (${r.status}).`); return; }
    await load();
  };

  const send = async (): Promise<void> => {
    setBusy(true); setError(null); setDone(null);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/glossary-sends`, { method: 'POST' });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      setDone(body.requestId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const place = useCallback((id: string, name: string, region: BodyRegion | null) => {
    setLive((m) => ({ ...m, [id]: { name, region } }));
  }, []);
  // The figure's rows: the table's numbers, and each row's name and region as typed.
  const figureRows: FigureRow[] = poms.map((p, i) => {
    const typed = live[p.id];
    return { id: p.id, n: i + 1, name: typed?.name ?? p.name, bodyRegion: typed === undefined ? p.bodyRegion : typed.region };
  });

  if (phase === 'failed') {
    return <section className="tsend" data-testid="glossary-failed"><p className="tsend__error" role="alert">The glossary could not be read. This is a failed request, not an empty glossary.</p></section>;
  }
  return (
    <section className="tsend" data-testid="glossary" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Measurement glossary</h3>
          <p className="tsend__lede">How we take every measurement — build it here or upload your own chart, then log it and send it to {vendorName}.</p>
        </div>
        <div className="tsend__actions">
          <label className="button button--ghost">
            Upload chart image
            <input type="file" className="visually-hidden" accept={IMAGE_TYPES.join(',')} disabled={!hydrated} data-testid="glossary-chart-upload"
              onChange={(e) => { const f = e.target.files?.[0]; if (f !== undefined) void upload(f); }} />
          </label>
        </div>
      </div>
      <div className="tgl__layout">
        <div className="tgl__left">
          {chart === null ? <GlossaryFigure rows={figureRows} active={active} onActive={setActive} /> : (
            <>
              <img src={chart.url} alt="Your measurement chart" className="tgl__chart" data-testid="glossary-chart" />
              <p className="tsend__hint">Uploaded by {chart.createdBy} · {dayText(chart.createdAt)}</p>
              <button type="button" className="button button--ghost button--sm" data-testid="glossary-chart-remove"
                onClick={() => { void fetch('/api/measurement-charts/latest', { method: 'DELETE' }).then(load); }}>
                Remove image
              </button>
            </>
          )}
        </div>
        <div className="tgl__right">
          <div className="tsend__scroll">
            <table className="tsend__table tgl__table">
              <thead><tr><th>#</th><th>Measurement · taken at</th><th>How we measure</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
              <tbody>
                {poms.map((p, i) => (
                  <GlossaryRow key={p.id} pom={p} n={i + 1} active={active === p.id} onActive={setActive} onPlace={place}
                    onRemoved={() => { void load(); }} />
                ))}
                {phase === 'ready' && poms.length === 0 ? (
                  <tr><td colSpan={4} className="tsend__hint" data-testid="glossary-empty">No measurements yet — add the first below.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <form className="tgl__add" onSubmit={(e) => { void add(e); }} data-testid="glossary-add-form">
            <input className="phx__input" value={newName} maxLength={80} placeholder="+ Add measurement, e.g. Across back"
              aria-label="New measurement" data-testid="glossary-add-name" onChange={(e) => setNewName(e.target.value)} />
            <TakenAt value={newRegion} name={newName} label="Where the new measurement is taken" testid="glossary-add-where" onChange={setNewRegion} />
            <input className="phx__input" value={newHow} maxLength={300} placeholder="How we measure it"
              aria-label="How we measure the new measurement" data-testid="glossary-add-how" onChange={(e) => setNewHow(e.target.value)} />
            <button type="submit" className="button button--ghost" disabled={!hydrated} data-testid="glossary-add">Add measurement</button>
          </form>
          {error === null ? null : <p className="tsend__error" role="alert" data-testid="glossary-error">{error}</p>}
          <div className="tsend__foot">
            <button type="button" className="button" disabled={busy || !hydrated || poms.length === 0} data-testid="glossary-send"
              onClick={() => { void send(); }}>
              {busy ? 'Sending…' : `Log & send to ${vendorName} →`}
            </button>
          </div>
          {done === null ? null : (
            <p className="tsend__done" role="status" data-testid="glossary-sent">Sent. <Link href={hrefFor('tailor-request', done)}>Open the request</Link></p>
          )}
          {sent.length === 0 ? null : (
            <p className="tsend__hint" data-testid="glossary-sent-dates">
              Sent {sent.map((r) => dayText(r.createdAt)).join(' · ')}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
