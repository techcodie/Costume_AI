'use client';

/**
 * THE MOODBOARD TAB (preview25 `tpMood`, design line 16198; Update 3, Prompt
 * 3b): pick styles from this production's moodboards and its rendered looks,
 * lock them, caption each with its scene and character, and send.
 *
 * NOTHING IS COPIED. A pick is a reference to the image row it came from — a
 * moodboard image or a rendered look — so the workshop sees the same picture
 * your team does, and the request says which scene and character it is for.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { dayText, type RequestCard } from '../lib/tailor-requests';
import { breakdownNumbersScenes, sceneLabel, type TailorBreakdown } from '../lib/tailors';
import { hrefFor } from '../lib/entities';

interface Pick { source: 'moodboard' | 'look'; id: string; url: string; title: string }
interface Caption { sceneKey: string; characterId: string; caption: string }
type Phase = 'loading' | 'ready' | 'failed';
type Filter = 'All' | 'Moodboard' | 'Project looks';

const keyOf = (p: { source: string; id: string }): string => `${p.source}:${p.id}`;

export function TailorMoodboardSend({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [breakdown, setBreakdown] = useState<TailorBreakdown | null>(null);
  const [sent, setSent] = useState<RequestCard[]>([]);
  const [filter, setFilter] = useState<Filter>('All');
  const [chosen, setChosen] = useState<string[]>([]);
  const [locked, setLocked] = useState(false);
  const [captions, setCaptions] = useState<Record<string, Caption>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const loadSent = useCallback(async () => {
    const s = await fetch(`/api/project-tailor-requests?vendorId=${vendorId}&kind=moodboard`).catch(() => null);
    if (s !== null && s.ok) setSent(((await s.json()) as { requests: RequestCard[] }).requests);
  }, [vendorId]);

  useEffect(() => {
    void (async () => {
      const [m, b] = await Promise.all([fetch('/api/mood-picks').catch(() => null), fetch('/api/tailor-breakdown').catch(() => null)]);
      if (m === null || !m.ok || b === null || !b.ok) { setPhase('failed'); return; }
      const body = await m.json() as { moodboard: { id: string; url: string; title: string }[]; looks: { id: string; title: string }[] };
      setPicks([
        ...body.moodboard.map((x): Pick => ({ source: 'moodboard', id: x.id, url: x.url, title: x.title })),
        ...body.looks.map((x): Pick => ({ source: 'look', id: x.id, url: `/api/images/${x.id}`, title: x.title })),
      ]);
      setBreakdown(await b.json() as TailorBreakdown);
      setPhase('ready');
      await loadSent();
    })();
  }, [loadSent]);

  const shown = useMemo(() => picks.filter((p) => filter === 'All'
    || (filter === 'Moodboard' ? p.source === 'moodboard' : p.source === 'look')), [picks, filter]);
  const selected = picks.filter((p) => chosen.includes(keyOf(p)));
  const captionOf = (k: string): Caption => captions[k] ?? { sceneKey: '', characterId: '', caption: '' };
  const setCaption = (k: string, patch: Partial<Caption>): void => setCaptions((c) => ({ ...c, [k]: { ...captionOf(k), ...patch } }));

  const send = async (): Promise<void> => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/moodboard-sends`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          picks: selected.map((p) => {
            const c = captionOf(keyOf(p));
            return {
              source: p.source, id: p.id,
              ...(c.sceneKey === '' ? {} : { sceneKey: c.sceneKey }),
              ...(c.characterId === '' ? {} : { characterId: c.characterId }),
              ...(c.caption.trim() === '' ? {} : { caption: c.caption.trim() }),
            };
          }),
        }),
      });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok || body.requestId === undefined) { setError(body.error ?? `Not sent (${r.status}).`); return; }
      setDone(body.requestId);
      setChosen([]); setCaptions({}); setLocked(false);
      await loadSent();
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="mood-failed"><p className="tsend__error" role="alert">The moodboards or the breakdown could not be read. This is a failed request, not an empty moodboard.</p></section>;
  }

  if (locked) {
    return (
      <section className="tsend" data-testid="mood-locked">
        <div className="tsend__head">
          <div>
            <h3 className="tsend__title">Caption the locked styles</h3>
            <p className="tsend__lede">{selected.length} style{selected.length === 1 ? '' : 's'} locked for {vendorName} — tag the scene and character on each.</p>
          </div>
          <div className="tsend__actions">
            <button type="button" className="button button--ghost" data-testid="mood-change" onClick={() => setLocked(false)}>← Change selection</button>
          </div>
        </div>
        <div className="tmood__locked">
          {selected.map((p) => {
            const k = keyOf(p);
            const c = captionOf(k);
            const scene = breakdown?.scenes.find((s) => s.key === c.sceneKey);
            const people = scene === undefined ? (breakdown?.characters ?? []) : (breakdown?.characters ?? []).filter((x) => scene.characterIds.includes(x.id));
            return (
              <article key={k} className="tmood__card" data-testid="mood-caption-card" data-pick={k}>
                <div className="tmood__img" style={{ backgroundImage: `url("${p.url}")` }} role="img" aria-label={p.title} />
                <h4 className="tmood__title">{p.title}</h4>
                <div className="tmood__caps">
                  <select className="phx__input" value={c.sceneKey} aria-label={`Scene for ${p.title}`} data-testid="mood-scene"
                    onChange={(e) => setCaption(k, { sceneKey: e.target.value, characterId: '' })}>
                    <option value="">Scene…</option>
                    {(breakdown?.scenes ?? []).map((s) => <option key={s.key} value={s.key}>{sceneLabel(s, breakdownNumbersScenes(breakdown))}</option>)}
                  </select>
                  <select className="phx__input" value={c.characterId} aria-label={`Character for ${p.title}`} data-testid="mood-character"
                    onChange={(e) => setCaption(k, { characterId: e.target.value })}>
                    <option value="">Character…</option>
                    {people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <input className="phx__input tmood__note" value={c.caption} maxLength={200} placeholder="Caption / note"
                    aria-label={`Caption for ${p.title}`} data-testid="mood-caption" onChange={(e) => setCaption(k, { caption: e.target.value })} />
                </div>
              </article>
            );
          })}
        </div>
        {error === null ? null : <p className="tsend__error" role="alert" data-testid="mood-error">{error}</p>}
        <div className="tsend__foot">
          <button type="button" className="button" disabled={busy || selected.length === 0} data-testid="mood-send" onClick={() => { void send(); }}>
            {busy ? 'Sending…' : `Send moodboard to ${vendorName} →`}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="tsend" data-testid="mood" data-phase={phase}>
      <div className="tsend__head">
        <div>
          <h3 className="tsend__title">Send moodboard to {vendorName}</h3>
          <p className="tsend__lede">Your moodboard opens here — pick the styles (four or five works well), then lock them.</p>
        </div>
        <div className="tsend__actions">
          <button type="button" className="button" disabled={chosen.length === 0 || !hydrated} data-testid="mood-lock" onClick={() => { setDone(null); setLocked(true); }}>
            Lock {chosen.length} style{chosen.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
      <div className="tsend__chips" role="group" aria-label="Show">
        {(['All', 'Moodboard', 'Project looks'] as const).map((f) => (
          <button key={f} type="button" className={`tsend__chip${filter === f ? ' is-on' : ''}`} aria-pressed={filter === f}
            data-testid="mood-filter" data-filter={f} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>
      {done === null ? null : (
        <p className="tsend__done" role="status" data-testid="mood-sent">Sent. <Link href={hrefFor('tailor-request', done)}>Open the request</Link></p>
      )}
      {phase === 'ready' && picks.length === 0 ? (
        <p className="tsend__empty" data-testid="mood-empty">
          Nothing to pick yet. Add images to this production&rsquo;s moodboards, or render looks in the Costume Workspace.
        </p>
      ) : (
        <div className="tmood__masonry" data-testid="mood-picks">
          {shown.map((p) => {
            const k = keyOf(p);
            const on = chosen.includes(k);
            return (
              <button key={k} type="button" className={`tmood__pin${on ? ' is-picked' : ''}`} aria-pressed={on} disabled={!hydrated}
                data-testid="mood-pick" data-pick={k}
                onClick={() => setChosen((c) => (on ? c.filter((x) => x !== k) : [...c, k]))}>
                <img src={p.url} alt="" />
                <span className="tmood__cap"><span>{p.title}</span><b aria-hidden="true">{on ? '✓' : ''}</b></span>
              </button>
            );
          })}
        </div>
      )}
      {sent.length === 0 ? null : (
        <p className="tsend__hint" data-testid="mood-sent-dates">
          Sent: {sent.map((r) => {
            const n = (r.itemCounts['moodboard_image'] ?? 0) + (r.itemCounts['costume_image'] ?? 0);
            return `${dayText(r.createdAt) ?? ''} · ${n} style${n === 1 ? '' : 's'}`;
          }).join(' · ')}
        </p>
      )}
    </section>
  );
}
