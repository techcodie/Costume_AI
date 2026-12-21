'use client';

/**
 * WRITE YOUR OWN SCENES — ONE SCENE (0154): its heading and its lines, in
 * screenplay form, saved as you write.
 *
 * Every line carries an id minted when it is added, and that id is its React
 * key — never the text, which changes on every keystroke (CLAUDE.md, a list
 * keyed by its own mutable content). The whole scene is saved together a
 * moment after the last change, and a save in flight never overwrites what
 * was typed after it: the newest edit is always the one sent next.
 *
 * What the scene will look like in the file — and anything the parser would
 * misread — is read from the API after each save, so the page shows the code
 * a send runs rather than a second opinion of its own.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ELEMENT_KINDS, EXTENSIONS, INT_EXT, KIND_LABEL, newElement,
  type ElementKind, type FountainPreview, type IntExt, type WrittenElement, type WrittenScene,
} from '../../lib/written-scenes';

type Save = 'saved' | 'dirty' | 'saving' | 'error';
const WAIT_MS = 700;

interface Draft { intExt: IntExt | null; location: string; timeOfDay: string; elements: WrittenElement[] }

const headingWhole = (d: Draft): boolean => d.intExt !== null && d.location.trim() !== '';
const headingStarted = (d: Draft): boolean => d.intExt !== null || d.location.trim() !== '' || d.timeOfDay.trim() !== '';

export function SceneEditor({ scene, place, prev, next, archived }: {
  scene: WrittenScene;
  /** "3 of 7" — where it sits in the writer's order, for reading only. */
  place: string;
  prev: string | null;
  next: string | null;
  archived: boolean;
}): React.ReactElement {
  const [draft, setDraft] = useState<Draft>({
    intExt: scene.intExt, location: scene.location ?? '', timeOfDay: scene.timeOfDay ?? '', elements: scene.elements,
  });
  const [heading, setHeading] = useState<string | null>(scene.heading);
  const [save, setSave] = useState<Save>('saved');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FountainPreview | null>(null);
  /* The version typed, and the version last saved: a save only reports "saved" for the version it carried. */
  const version = useRef(0);
  const timer = useRef<number | null>(null);
  const inFlight = useRef(false);
  const latest = useRef(draft);
  latest.current = draft;

  const readPreview = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch(`/api/written-scenes/fountain?ids=${scene.id}`, { cache: 'no-store' });
      if (r.ok) setPreview(await r.json() as FountainPreview);
    } catch { /* the preview is a convenience; the save status says what matters */ }
  }, [scene.id]);
  useEffect(() => { void readPreview(); }, [readPreview]);

  const flush = useCallback(async (): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    const carried = version.current;
    const d = latest.current;
    setSave('saving');
    try {
      const r = await fetch(`/api/written-scene/${scene.id}`, {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          // A heading is kept once it is whole (INT or EXT, and the place); half of one is held back, not refused.
          ...(headingWhole(d) ? { intExt: d.intExt, location: d.location, timeOfDay: d.timeOfDay } : { intExt: null, location: null, timeOfDay: null }),
          // A line added and not yet written is not sent; it stays on the page until it has words.
          elements: d.elements.filter((e) => e.text.trim() !== '')
            .map((e) => ({ id: e.id, kind: e.kind, text: e.text, extension: e.kind === 'character' ? e.extension : null })),
        }),
      });
      const b = await r.json().catch(() => null) as { error?: string; heading?: string | null } | null;
      if (!r.ok) { setSave('error'); setError(b?.error ?? `The studio answered ${r.status}.`); return; }
      setHeading(b?.heading ?? null);
      setError(null);
      if (version.current === carried) { setSave('saved'); void readPreview(); }
    } catch {
      setSave('error'); setError('The studio could not be reached. Your changes are still here; they save when it answers.');
    } finally {
      inFlight.current = false;
      // Typed while this save was on its way: send the newest now.
      if (version.current !== carried) void flush();
    }
  }, [scene.id, readPreview]);

  const change = (next: Draft): void => {
    setDraft(next);
    latest.current = next;
    version.current += 1;
    setSave('dirty');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = null; void flush(); }, WAIT_MS);
  };
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

  const setEl = (id: string, patch: Partial<WrittenElement>): void =>
    change({ ...draft, elements: draft.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  const moveEl = (id: string, by: -1 | 1): void => {
    const i = draft.elements.findIndex((e) => e.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= draft.elements.length) return;
    const els = [...draft.elements];
    const [m] = els.splice(i, 1);
    if (m === undefined) return;
    els.splice(j, 0, m);
    change({ ...draft, elements: els });
  };
  const addEl = (kind: ElementKind): void => {
    const el = newElement(kind);
    change({ ...draft, elements: [...draft.elements, el] });
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-element="${el.id}"] [data-testid="ws-el-text"]`)?.focus(), 0);
  };

  const problems = preview?.problems.filter((p) => p.sceneId === scene.id) ?? [];
  return (
    <div className="pc-two" data-testid="ws-editor" data-scene={scene.id}>
      <div>
        <div className="pc-row" style={{ marginBottom: 12 }}>
          <Link href="/write-scenes" className="pc-btn pc-a" data-testid="ws-back">← All scenes</Link>
          <span className="pc-mono pc-mut" style={{ fontSize: 12 }}>{place}</span>
          <span className="pc-sp" />
          {prev === null ? null : <Link href={`/write-scenes/${prev}`} className="pc-a" data-testid="ws-prev">← Previous</Link>}
          {next === null ? null : <Link href={`/write-scenes/${next}`} className="pc-a" data-testid="ws-next">Next →</Link>}
        </div>

        <div className="pc-card">
          <div className="pc-lab" style={{ marginBottom: 10 }}>Heading</div>
          <div className="pc-row" style={{ alignItems: 'flex-end' }}>
            <div className="pc-fld" style={{ width: 130, marginBottom: 0 }}>
              <label htmlFor="ws-int-ext">Inside or out</label>
              <select id="ws-int-ext" value={draft.intExt ?? ''} disabled={archived} data-testid="ws-int-ext"
                onChange={(e) => change({ ...draft, intExt: e.target.value === '' ? null : e.target.value as IntExt })}>
                <option value="">—</option>
                {INT_EXT.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="pc-fld" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
              <label htmlFor="ws-location">Place</label>
              <input id="ws-location" value={draft.location} placeholder="War room" maxLength={120} disabled={archived} data-testid="ws-location"
                onChange={(e) => change({ ...draft, location: e.target.value })} />
            </div>
            <div className="pc-fld" style={{ width: 160, marginBottom: 0 }}>
              <label htmlFor="ws-time">Time of day</label>
              <input id="ws-time" value={draft.timeOfDay} placeholder="Night" maxLength={40} disabled={archived} data-testid="ws-time"
                onChange={(e) => change({ ...draft, timeOfDay: e.target.value })} />
            </div>
          </div>
          <div className="pc-mono" style={{ textAlign: 'left', marginTop: 10, fontSize: 13 }} data-testid="ws-heading">{heading ?? <span className="pc-mut">No heading yet — choose INT or EXT and write the place.</span>}</div>
          {headingStarted(draft) && !headingWhole(draft)
            ? <p className="pc-mut" style={{ fontSize: 12, margin: '6px 0 0' }} data-testid="ws-heading-hint">The heading is kept once INT or EXT and the place are both set.</p> : null}
        </div>

        <ol style={{ listStyle: 'none', padding: 0, margin: '14px 0 0', display: 'grid', gap: 8 }} data-testid="ws-elements">
          {draft.elements.map((e, i) => (
            <li key={e.id} className="pc-card" style={{ padding: '12px 14px' }} data-testid="ws-element" data-element={e.id} data-kind={e.kind}>
              <div className="pc-row" style={{ alignItems: 'flex-start', gap: 10 }}>
                <div className="pc-fld" style={{ width: 150, marginBottom: 0 }}>
                  <label htmlFor={`ws-kind-${e.id}`}>Line</label>
                  <select id={`ws-kind-${e.id}`} value={e.kind} disabled={archived} data-testid="ws-el-kind"
                    onChange={(ev) => setEl(e.id, { kind: ev.target.value as ElementKind, extension: ev.target.value === 'character' ? e.extension : null })}>
                    {ELEMENT_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k].label}</option>)}
                  </select>
                </div>
                <div className="pc-fld" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
                  <label htmlFor={`ws-text-${e.id}`}>{KIND_LABEL[e.kind].hint}</label>
                  {e.kind === 'action' || e.kind === 'dialogue' ? (
                    <textarea id={`ws-text-${e.id}`} value={e.text} rows={e.kind === 'action' ? 3 : 2} disabled={archived} data-testid="ws-el-text"
                      onChange={(ev) => setEl(e.id, { text: ev.target.value })} />
                  ) : (
                    <input id={`ws-text-${e.id}`} value={e.text} maxLength={e.kind === 'parenthetical' ? 200 : 80} disabled={archived} data-testid="ws-el-text"
                      style={e.kind === 'character' || e.kind === 'transition' ? { textTransform: 'uppercase' } : undefined}
                      onChange={(ev) => setEl(e.id, { text: ev.target.value })} />
                  )}
                </div>
                {e.kind === 'character' ? (
                  <div className="pc-fld" style={{ width: 110, marginBottom: 0 }}>
                    <label htmlFor={`ws-ext-${e.id}`}>Extension</label>
                    <select id={`ws-ext-${e.id}`} value={e.extension ?? ''} disabled={archived} data-testid="ws-el-extension"
                      onChange={(ev) => setEl(e.id, { extension: ev.target.value === '' ? null : ev.target.value })}>
                      <option value="">—</option>
                      {EXTENSIONS.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </div>
                ) : null}
                <div className="pc-row" style={{ gap: 4, paddingTop: 18 }}>
                  <button type="button" className="pc-ghost" onClick={() => moveEl(e.id, -1)} disabled={archived || i === 0} aria-label="Move this line up" data-testid="ws-el-up">↑</button>
                  <button type="button" className="pc-ghost" onClick={() => moveEl(e.id, 1)} disabled={archived || i === draft.elements.length - 1} aria-label="Move this line down" data-testid="ws-el-down">↓</button>
                  <button type="button" className="pc-ghost" onClick={() => change({ ...draft, elements: draft.elements.filter((x) => x.id !== e.id) })} disabled={archived} aria-label="Remove this line" data-testid="ws-el-remove">✕</button>
                </div>
              </div>
            </li>
          ))}
        </ol>

        <div className="pc-row" style={{ marginTop: 12, gap: 8 }}>
          <span className="pc-lab">Add</span>
          {ELEMENT_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => addEl(k)} disabled={archived} data-testid="ws-add" data-kind={k}>+ {KIND_LABEL[k].label}</button>
          ))}
        </div>
      </div>

      <div>
        <div className="pc-card" data-testid="ws-save" data-state={save}>
          <div className="pc-lab">This scene</div>
          <p role="status" style={{ fontSize: 13, margin: '6px 0 0' }} data-testid="ws-save-status">
            {archived ? 'This production is archived — read-only.'
              : save === 'saved' ? 'Saved.' : save === 'saving' ? 'Saving…' : save === 'dirty' ? 'Changes not saved yet…' : `Not saved: ${error ?? ''}`}
          </p>
          {problems.length === 0 ? null : (
            <ul style={{ fontSize: 13, paddingLeft: 18, margin: '10px 0 0' }} data-testid="ws-scene-problems">
              {problems.map((p) => <li key={`${p.elementId ?? ''}:${p.message}`} data-testid="ws-problem" data-element={p.elementId ?? ''}>{p.message}</li>)}
            </ul>
          )}
        </div>
        <div className="pc-card" style={{ marginTop: 14 }}>
          <div className="pc-lab">In the file</div>
          {preview === null ? <p className="pc-mut" role="status" style={{ fontSize: 13 }}>Writing the file…</p>
            : <pre className="pc-mono" tabIndex={0} style={{ textAlign: 'left', whiteSpace: 'pre-wrap', fontSize: 11.5, maxHeight: 420, overflow: 'auto', margin: '10px 0 0' }} data-testid="ws-scene-fountain">{preview.text}</pre>}
          <p className="pc-mut" style={{ fontSize: 12, margin: '10px 0 0' }}>This is what Scene Studio receives when you send. The parser reads it and finds the scenes and characters.</p>
        </div>
      </div>
    </div>
  );
}
