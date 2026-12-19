'use client';

/**
 * THE MEASUREMENT GUIDE TAB (preview25 `tpGuide`, design line 16365; Update 3,
 * Prompt 3b): a guide per character, per garment type, sent to the workshop.
 *
 * ── A VALUE IS KEPT AS TYPED ──
 *
 * With the unit the person used ("33 in", "84 cm"); nothing is converted on the
 * way in. Where the performer's size chart has the point, the value is filled
 * in from it, in the performer's own unit, and it SAYS so — in the field's
 * accessible name ("Chest, from the size chart") and on the line the workshop
 * receives. Typing over it makes it typed. A point the chart does not hold is
 * left empty; nothing is estimated from another point.
 *
 * The chart fills a garment once it has been OPENED, as the design fills the
 * garment on screen, and only garments holding a value are sent. Filling every
 * garment type that shares a point would send the workshop a Shirt, a Hoodie
 * and a Tuxedo nobody asked for, because they all have a Chest.
 *
 * ── THE SCENE IS A DERIVED KEY ──
 *
 * The scene select lists the Working-on production's breakdown and stores the
 * scene's derived key, never a row id. "All scenes" stores none.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { dayText } from '../lib/tailor-requests';
import { breakdownNumbersScenes, sceneLabel, type TailorBreakdown } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { hrefFor } from '../lib/entities';

interface GarmentType { id: string | null; name: string; points: string[]; builtin: boolean }
interface Prefill { characterId: string; performer: string | null; unit: 'cm' | 'in' | null; values: Record<string, string> }
interface SentGuide { id: string; sceneKey: string | null; shot: string | null; requestId: string; sentAt: string; characters: string[] }
interface Cell { value: string; source: 'typed' | 'size_chart' }
interface CharacterDraft { garment: string; opened: string[]; values: Record<string, Record<string, Cell>>; image: File | null }

type Phase = 'loading' | 'ready' | 'failed';

function AddGarmentType({ onAdded }: { onAdded: (types: GarmentType[]) => void }): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [points, setPoints] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const list = points.split(',').map((p) => p.trim()).filter((p) => p !== '');
    if (name.trim() === '' || list.length === 0) { setError('Give the product a name and at least one point.'); return; }
    const r = await fetch('/api/garment-measure-types', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.trim(), points: list }),
    });
    const body = await r.json().catch(() => ({})) as { types?: GarmentType[]; error?: string };
    if (!r.ok) { setError(body.error ?? `Not saved (${r.status}).`); return; }
    setName(''); setPoints(''); setError(null);
    dialog.current?.close();
    onAdded(body.types ?? []);
  };
  return (
    <>
      <button type="button" className="tgd__garment is-add" data-testid="guide-add-type" onClick={() => dialog.current?.showModal()}>
        + Add your product
      </button>
      <dialog ref={dialog} className="tsend__dialog" data-testid="guide-type-dialog">
        <form onSubmit={(e) => { void save(e); }} className="tsend__form">
          <h4 className="tsend__dialog-title">Add your product</h4>
          <p className="tsend__lede">A garment type with its own measurement points, kept for your whole organisation.</p>
          <label className="tsend__field"><span className="tsend__label">Product</span>
            <input className="phx__input" value={name} maxLength={40} placeholder="e.g. Sherwani" data-testid="guide-type-name"
              onChange={(e) => setName(e.target.value)} /></label>
          <label className="tsend__field"><span className="tsend__label">Points</span>
            <input className="phx__input" value={points} placeholder="Chest, Waist, Shoulder, Sleeve, Length" data-testid="guide-type-points"
              onChange={(e) => setPoints(e.target.value)} /></label>
          {error === null ? null : <p className="tsend__error" role="alert">{error}</p>}
          <div className="tsend__foot">
            <button type="button" className="button button--ghost" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="button" data-testid="guide-type-save">Add</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function TailorMeasurementGuide({ vendorId, vendorName, projectTitle }: {
  vendorId: string; vendorName: string; projectTitle: string | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [breakdown, setBreakdown] = useState<TailorBreakdown | null>(null);
  const [types, setTypes] = useState<GarmentType[]>([]);
  const [sent, setSent] = useState<SentGuide[] | null>(null);
  const [sceneKey, setSceneKey] = useState('');
  const [shot, setShot] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, CharacterDraft>>({});
  const [prefill, setPrefill] = useState<Record<string, Prefill>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ requestId: string; count: number } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const loadSent = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/measurement-guides`).catch(() => null);
    if (r !== null && r.ok) setSent(((await r.json()) as { guides: SentGuide[] }).guides);
  }, [vendorId]);

  useEffect(() => {
    void (async () => {
      const [b, t] = await Promise.all([
        fetch('/api/tailor-breakdown').catch(() => null),
        fetch('/api/garment-measure-types').catch(() => null),
      ]);
      if (b === null || !b.ok || t === null || !t.ok) { setPhase('failed'); return; }
      setBreakdown(await b.json() as TailorBreakdown);
      setTypes(((await t.json()) as { types: GarmentType[] }).types);
      setPhase('ready');
      await loadSent();
    })();
  }, [loadSent]);

  const pointsOf = useCallback((garment: string): string[] => types.find((t) => t.name === garment)?.points ?? [], [types]);
  const firstType = types[0]?.name ?? 'Trouser';
  const scene = breakdown?.scenes.find((s) => s.key === sceneKey);
  const characters = useMemo(() => {
    const all = breakdown?.characters ?? [];
    return scene === undefined ? all : all.filter((c) => scene.characterIds.includes(c.id));
  }, [breakdown, scene]);
  const nameOf = (id: string): string => breakdown?.characters.find((c) => c.id === id)?.name ?? 'A character';

  /** The size chart's value for a point, as the performer keeps it: "36.0 in". */
  const chartValue = (characterId: string, point: string): string | null => {
    const p = prefill[characterId];
    if (p === undefined || p.unit === null) return null;
    const v = p.values[point];
    return v === undefined ? null : `${v} ${p.unit}`;
  };

  const toggle = async (id: string): Promise<void> => {
    setDone(null);
    if (chosen.includes(id)) { setChosen((c) => c.filter((x) => x !== id)); return; }
    setChosen((c) => [...c, id]);
    setDrafts((d) => (d[id] === undefined ? { ...d, [id]: { garment: firstType, opened: [firstType], values: {}, image: null } } : d));
    if (prefill[id] === undefined) {
      const r = await fetch(`/api/measurement-prefill?characterIds=${id}`).catch(() => null);
      if (r !== null && r.ok) {
        const found = ((await r.json()) as { characters: Prefill[] }).characters.find((x) => x.characterId === id);
        if (found !== undefined) setPrefill((p) => ({ ...p, [id]: found }));
      }
    }
  };

  /** What a cell shows: what was typed, else the chart's value on an opened garment, else nothing. */
  const cellOf = (characterId: string, garment: string, point: string): Cell | null => {
    const draft = drafts[characterId];
    const typed = draft?.values[garment]?.[point];
    if (typed !== undefined) return typed.value === '' ? null : typed;
    if (draft === undefined || !draft.opened.includes(garment)) return null;
    const chart = chartValue(characterId, point);
    return chart === null ? null : { value: chart, source: 'size_chart' };
  };

  const type = (characterId: string, garment: string, point: string, value: string): void => {
    setDrafts((d) => {
      const cur = d[characterId] ?? { garment, opened: [garment], values: {}, image: null };
      return { ...d, [characterId]: { ...cur, values: { ...cur.values, [garment]: { ...(cur.values[garment] ?? {}), [point]: { value, source: 'typed' } } } } };
    });
  };

  /** Garment types with at least one value for this character — typed or from the chart. */
  const measured = (characterId: string): string[] => types.map((t) => t.name)
    .filter((g) => pointsOf(g).some((p) => cellOf(characterId, g, p) !== null));

  const send = async (): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      const payload = [];
      for (const id of chosen) {
        const values = [];
        for (const g of types.map((t) => t.name)) {
          for (const p of pointsOf(g)) {
            const cell = cellOf(id, g, p);
            if (cell !== null && cell.value.trim() !== '') values.push({ garment: g, point: p, value: cell.value.trim(), source: cell.source });
          }
        }
        let image: { sha256: string; mediaType: string } | undefined;
        const file = drafts[id]?.image ?? null;
        if (file !== null) {
          const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
          if ('error' in up) { setError(`${nameOf(id)}: ${up.error}`); return; }
          image = up;
        }
        payload.push({ characterId: id, values, ...(image === undefined ? {} : { image }) });
      }
      const made = await fetch(`/api/tailors/${vendorId}/measurement-guides`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sceneKey: sceneKey === '' ? null : sceneKey, shot: shot.trim() === '' ? null : shot.trim(), characters: payload }),
      });
      const madeBody = await made.json().catch(() => ({})) as { guideId?: string; error?: string };
      if (!made.ok || madeBody.guideId === undefined) { setError(madeBody.error ?? `The guide was not saved (${made.status}).`); return; }
      const r = await fetch(`/api/measurement-guides/${madeBody.guideId}/send`, { method: 'POST' });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `The guide was saved and not sent (${r.status}). Try sending again.`); return; }
      setDone({ requestId: body.requestId, count: chosen.length });
      setChosen([]); setDrafts({}); setShot('');
      await loadSent();
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="guide-failed"><p className="tsend__error" role="alert">The breakdown or the garment types could not be read. This is a failed request, not an empty production.</p></section>;
  }
  return (
    <>
      <section className="tsend" data-testid="guide" data-phase={phase}>
        <div className="tsend__head">
          <div>
            <h3 className="tsend__title">Measurement guide → {vendorName}</h3>
            <p className="tsend__lede">Pick the scene, shot and characters, then fill the measurements per garment. Values from the cast&rsquo;s size chart fill in automatically and say so.</p>
          </div>
        </div>
        <div className="tsend__grid is-three">
          <div className="tsend__field"><span className="tsend__label">Project</span>
            <span className="tsend__readonly" data-testid="guide-project">{projectTitle ?? 'This production'}</span></div>
          <label className="tsend__field"><span className="tsend__label">Scene</span>
            <select className="phx__input" value={sceneKey} data-testid="guide-scene" onChange={(e) => { setSceneKey(e.target.value); setChosen([]); }}>
              <option value="">All scenes</option>
              {(breakdown?.scenes ?? []).map((s) => <option key={s.key} value={s.key}>{sceneLabel(s, breakdownNumbersScenes(breakdown))}</option>)}
            </select></label>
          <label className="tsend__field"><span className="tsend__label">Shot</span>
            <input className="phx__input" value={shot} maxLength={80} placeholder="e.g. Shot 12A — wide" data-testid="guide-shot"
              onChange={(e) => setShot(e.target.value)} /></label>
        </div>
        <span className="tsend__label">Characters</span>
        {characters.length === 0 ? (
          <p className="tsend__empty" data-testid="guide-no-characters">
            {breakdown?.script === null ? 'This production has no script yet, so it has no characters to measure.' : 'No characters in this scene.'}
          </p>
        ) : (
          <div className="tsend__chips" role="group" aria-label="Characters">
            {characters.map((c) => (
              <button key={c.id} type="button" className={`tsend__chip${chosen.includes(c.id) ? ' is-on' : ''}`} aria-pressed={chosen.includes(c.id)}
                disabled={!hydrated} data-testid="guide-character" data-character={c.id} onClick={() => { void toggle(c.id); }}>
                {c.name}{c.performer === null ? null : <small className="tgd__performer"> · {c.performer}</small>}
              </button>
            ))}
          </div>
        )}
        <div className="tgd__cards">
          {chosen.map((id) => {
            const d = drafts[id] ?? { garment: firstType, opened: [firstType], values: {}, image: null };
            const filled = measured(id);
            const performer = breakdown?.characters.find((c) => c.id === id)?.performer ?? null;
            return (
              <article key={id} className="tgd__card" data-testid="guide-card" data-character={id}>
                <h4 className="tgd__name">{nameOf(id)}</h4>
                <p className="tgd__meta">{performer ?? 'No performer linked'} · {filled.length} garment{filled.length === 1 ? '' : 's'} measured</p>
                <div className="tgd__garments" role="group" aria-label={`Garment types for ${nameOf(id)}`}>
                  {types.map((t) => (
                    <button key={t.name} type="button" className={`tgd__garment${d.garment === t.name ? ' is-on' : ''}${filled.includes(t.name) && d.garment !== t.name ? ' is-done' : ''}`}
                      aria-pressed={d.garment === t.name} data-testid="guide-garment" data-garment={t.name}
                      onClick={() => setDrafts((all) => ({ ...all, [id]: { ...d, garment: t.name, opened: d.opened.includes(t.name) ? d.opened : [...d.opened, t.name] } }))}>
                      {t.name}{filled.includes(t.name) ? ' ✓' : ''}
                    </button>
                  ))}
                  <AddGarmentType onAdded={(next) => setTypes(next)} />
                </div>
                <div className="tgd__points">
                  {pointsOf(d.garment).map((p) => {
                    const cell = cellOf(id, d.garment, p);
                    const fromChart = cell?.source === 'size_chart';
                    return (
                      <label key={p} className="tgd__point">
                        <span>{p}{fromChart ? <small className="tgd__chart"> chart</small> : null}</span>
                        <input value={cell?.value ?? ''} maxLength={20} placeholder="e.g. 33 in" data-testid="guide-value" data-point={p}
                          aria-label={fromChart ? `${p}, from the size chart` : p}
                          className={fromChart ? 'is-chart' : undefined}
                          onChange={(e) => type(id, d.garment, p, e.target.value)} />
                      </label>
                    );
                  })}
                </div>
                <div className="tgd__image">
                  <label className="button button--ghost button--sm">
                    Upload image
                    <input type="file" className="visually-hidden" accept={IMAGE_TYPES.join(',')} data-testid="guide-image"
                      onChange={(e) => { const f = e.target.files?.[0] ?? null; setDrafts((all) => ({ ...all, [id]: { ...d, image: f } })); }} />
                  </label>
                  <span className="tsend__hint">{d.image === null ? 'Image of the chart, a reference fit or a fitting photo.' : d.image.name}</span>
                </div>
              </article>
            );
          })}
        </div>
        {error === null ? null : <p className="tsend__error" role="alert" data-testid="guide-error">{error}</p>}
        {done === null ? null : (
          <p className="tsend__done" role="status" data-testid="guide-sent">
            Sent {done.count} measurement guide{done.count === 1 ? '' : 's'}. <Link href={hrefFor('tailor-request', done.requestId)}>Open the request</Link>
          </p>
        )}
        {chosen.length === 0 ? null : (
          <div className="tsend__foot">
            <button type="button" className="button" disabled={busy || !hydrated} data-testid="guide-send" onClick={() => { void send(); }}>
              {busy ? 'Sending…' : `Send ${chosen.length} measurement guide${chosen.length === 1 ? '' : 's'} to ${vendorName} →`}
            </button>
          </div>
        )}
      </section>
      {sent === null || sent.length === 0 ? null : (
        <section className="tsend" data-testid="guide-sent-list">
          <h3 className="tsend__title">Sent guides</h3>
          <ul className="tsend__log">
            {sent.map((g) => {
              const s = breakdown?.scenes.find((x) => x.key === g.sceneKey);
              const where = g.sceneKey === null ? 'All scenes' : s === undefined ? 'A scene no longer in the breakdown' : sceneLabel(s, breakdownNumbersScenes(breakdown));
              return (
                <li key={g.id} data-testid="guide-sent-row">
                  <Link href={hrefFor('tailor-request', g.requestId)}><b>{where}{g.shot === null ? '' : ` · ${g.shot}`}</b></Link>
                  <span>{g.characters.join(', ')}</span>
                  <span className="tsend__hint">{dayText(g.sentAt)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
