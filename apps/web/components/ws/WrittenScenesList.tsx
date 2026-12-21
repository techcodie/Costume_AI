'use client';

/**
 * WRITE YOUR OWN SCENES — THE LIST (0154): a production's written scenes in
 * their order, each opening its editor, and "Send to Scene Studio".
 *
 * The order is changed by identity: moving a scene sends the whole list of
 * ids, and the server refuses a list that is not every scene once. A send is
 * the API's: it compiles the chosen scenes into a Fountain file, hands it to
 * the parser as a new draft, and the page shows what the parser made of it —
 * never a count of its own. Problems the parser would misread are listed by
 * scene, each linking to that scene's editor.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { firstWords, type FountainPreview, type WrittenScene, type WrittenScenesRead, type WrittenSend } from '../../lib/written-scenes';

type SendResult =
  | { kind: 'sent'; scriptId: string; filename: string; scenes: number; characters: number }
  | { kind: 'unchanged'; scriptId: string; filename: string | null }
  | { kind: 'refused'; message: string };

const when = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

async function errorOf(r: Response): Promise<string> {
  const b = await r.json().catch(() => null) as { error?: string } | null;
  return b?.error ?? `The studio answered ${r.status}.`;
}

export function WrittenScenesList({ initial }: { initial: WrittenScenesRead }): React.ReactElement {
  const [scenes, setScenes] = useState<WrittenScene[]>(initial.scenes);
  const [sends, setSends] = useState<WrittenSend[]>(initial.sends);
  /* The scenes left out of the send, by id. Everything is in it unless taken out. */
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [preview, setPreview] = useState<FountainPreview | 'loading' | 'failed'>('loading');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const archived = initial.production.archived;

  const chosen = useMemo(() => scenes.filter((s) => !left.has(s.id)).map((s) => s.id), [scenes, left]);
  const query = chosen.length === scenes.length ? '' : `?ids=${chosen.join(',')}`;
  /* The chosen scenes IN THEIR ORDER: a move changes the file without changing which scenes are in it. */
  const order = chosen.join(',');

  const readPreview = useCallback(async (): Promise<void> => {
    if (order === '') { setPreview({ text: '', filename: '', scenes: 0, problems: [] }); return; }
    setPreview('loading');
    try {
      const r = await fetch(`/api/written-scenes/fountain${query}`, { cache: 'no-store' });
      setPreview(r.ok ? await r.json() as FountainPreview : 'failed');
    } catch { setPreview('failed'); }
  }, [order, query]);
  useEffect(() => { void readPreview(); }, [readPreview]);

  const add = async (body: Record<string, string>): Promise<WrittenScene | null> => {
    setNote(null);
    const r = await fetch('/api/written-scenes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setNote(await errorOf(r)); return null; }
    return await r.json() as WrittenScene;
  };
  const newScene = async (): Promise<void> => {
    const last = scenes[scenes.length - 1];
    const s = await add(last === undefined ? {} : { after: last.id });
    if (s !== null) window.location.assign(`/write-scenes/${s.id}`);
  };
  const duplicate = async (id: string): Promise<void> => {
    const s = await add({ copyOf: id });
    if (s === null) return;
    setScenes((cur) => { const i = cur.findIndex((x) => x.id === id); const next = [...cur]; next.splice(i + 1, 0, s); return next; });
  };
  const remove = async (s: WrittenScene): Promise<void> => {
    if (!window.confirm(`Remove ${s.heading ?? 'this scene'}? Its lines go with it.`)) return;
    setNote(null);
    const r = await fetch(`/api/written-scene/${s.id}`, { method: 'DELETE' });
    if (!r.ok) { setNote(await errorOf(r)); return; }
    setScenes((cur) => cur.filter((x) => x.id !== s.id));
  };
  /* Moves by identity: the new order of every id, which the server checks is every scene once. */
  const move = async (id: string, by: -1 | 1): Promise<void> => {
    const i = scenes.findIndex((s) => s.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= scenes.length) return;
    const next = [...scenes];
    const [moved] = next.splice(i, 1);
    if (moved === undefined) return;
    next.splice(j, 0, moved);
    setNote(null);
    const r = await fetch('/api/written-scenes/order', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: next.map((s) => s.id) }) });
    if (!r.ok) { setNote(await errorOf(r)); return; }
    setScenes(next);
  };
  const send = async (): Promise<void> => {
    setBusy(true); setResult(null);
    try {
      const r = await fetch('/api/written-scenes/send', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(chosen.length === scenes.length ? {} : { ids: chosen }),
      });
      const b = await r.json().catch(() => null) as {
        error?: string; unchanged?: boolean; scriptId?: string; filename?: string | null; parsed?: { scenes: number; characters: number }; sends?: WrittenSend[];
      } | null;
      if (!r.ok || b === null || b.scriptId === undefined) {
        setResult({ kind: 'refused', message: b?.error ?? `The studio answered ${r.status}.` });
        if (r.status === 400) void readPreview();
        return;
      }
      if (b.sends !== undefined) setSends(b.sends);
      setResult(b.unchanged === true
        ? { kind: 'unchanged', scriptId: b.scriptId, filename: b.filename ?? null }
        : { kind: 'sent', scriptId: b.scriptId, filename: b.filename ?? '', scenes: b.parsed?.scenes ?? 0, characters: b.parsed?.characters ?? 0 });
    } catch {
      setResult({ kind: 'refused', message: 'The studio could not be reached. Nothing was sent.' });
    } finally { setBusy(false); }
  };

  const problems = typeof preview === 'object' ? preview.problems : [];
  return (
    <div className="pc-two" data-testid="ws-list">
      <div>
        <div className="pc-row" style={{ marginBottom: 12 }}>
          <span className="pc-lab">Your scenes</span>
          <span className="pc-tg" data-testid="ws-count">{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} written</span>
          <span className="pc-sp" />
          <button type="button" className="pc-pri" onClick={() => { void newScene(); }} disabled={archived} data-testid="ws-new">+ New scene</button>
        </div>
        {note === null ? null : <p role="alert" className="pc-mut" data-testid="ws-note">{note}</p>}
        {scenes.length === 0 ? (
          <div className="pc-card" data-testid="ws-empty">
            <div className="pc-lab">Nothing written yet</div>
            <p style={{ margin: '8px 0 0', fontSize: 14 }}>Write a scene here — a heading, then action, a character&rsquo;s name and their dialogue. When it is ready, send it to Scene Studio: the parser reads it like any script, and its scenes and characters appear there.</p>
          </div>
        ) : (
          <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
            {scenes.map((s, i) => (
              <li key={s.id} className="pc-card" style={{ padding: '14px 16px' }} data-testid="ws-scene" data-scene={s.id}>
                <div className="pc-row" style={{ alignItems: 'flex-start' }}>
                  <label className="pc-row" style={{ gap: 6, fontSize: 12 }} title="Include this scene in the send">
                    <input type="checkbox" checked={!left.has(s.id)} disabled={archived}
                      onChange={(e) => setLeft((cur) => { const n = new Set(cur); if (e.target.checked) n.delete(s.id); else n.add(s.id); return n; })}
                      data-testid="ws-include" aria-label={`Include ${s.heading ?? 'this scene'} in the send`} />
                  </label>
                  {/* At least 14rem for the heading: with no floor it shrank to a word a line on a phone, beside the
                      buttons, and the row never wrapped. Now the buttons take the next line instead. */}
                  <div style={{ flex: '1 1 14rem', minWidth: 0 }}>
                    <div className="pc-mono pc-mut" style={{ fontSize: 11, textAlign: 'left' }}>{i + 1} in your order</div>
                    <Link href={`/write-scenes/${s.id}`} className="pc-a" data-testid="ws-open" style={{ fontWeight: 600 }}>
                      {s.heading ?? <span className="pc-mut">No heading yet</span>}
                    </Link>
                    <div className="pc-mut" style={{ fontSize: 13, marginTop: 4 }} data-testid="ws-first-words">{firstWords(s)}</div>
                  </div>
                  <div className="pc-row" style={{ gap: 6 }}>
                    <button type="button" className="pc-ghost" onClick={() => { void move(s.id, -1); }} disabled={archived || i === 0} aria-label="Move up" data-testid="ws-up">↑</button>
                    <button type="button" className="pc-ghost" onClick={() => { void move(s.id, 1); }} disabled={archived || i === scenes.length - 1} aria-label="Move down" data-testid="ws-down">↓</button>
                    <button type="button" className="pc-ghost" onClick={() => { void duplicate(s.id); }} disabled={archived} data-testid="ws-duplicate">Duplicate</button>
                    <button type="button" className="pc-ghost" onClick={() => { void remove(s); }} disabled={archived} data-testid="ws-remove">Remove</button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div>
        <div className="pc-card" data-testid="ws-send">
          <div className="pc-lab">Send to Scene Studio</div>
          <p className="pc-mut" style={{ fontSize: 13, margin: '6px 0 12px' }}>
            {chosen.length} of {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} go as a new draft. The parser reads it like an uploaded script: it counts the scenes and finds the characters. Nothing already in Scene Studio is changed.
          </p>
          {problems.length === 0 ? null : (
            <ul className="pc-mut" style={{ fontSize: 13, paddingLeft: 18, margin: '0 0 12px' }} data-testid="ws-problems">
              {problems.map((p) => (
                <li key={`${p.sceneId}:${p.elementId ?? ''}:${p.message}`} data-testid="ws-problem" data-scene={p.sceneId}>
                  {p.sceneId === '' ? p.message : <Link href={`/write-scenes/${p.sceneId}`} className="pc-a" style={{ textDecoration: 'underline' }}>{p.message}</Link>}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="pc-pri" style={{ width: '100%' }} onClick={() => { void send(); }}
            disabled={archived || busy || chosen.length === 0 || problems.length > 0 || preview === 'loading'} data-testid="ws-send-button">
            {busy ? 'Sending…' : 'Send to Scene Studio'}
          </button>
          {result === null ? null : result.kind === 'refused' ? (
            <p role="alert" style={{ fontSize: 13, margin: '10px 0 0' }} data-testid="ws-send-result" data-result="refused">{result.message}</p>
          ) : (
            <p role="status" style={{ fontSize: 13, margin: '10px 0 0' }} data-testid="ws-send-result" data-result={result.kind} data-script={result.scriptId}>
              {result.kind === 'sent'
                ? <>Sent as draft <b>{result.filename}</b>: the parser read {result.scenes} {result.scenes === 1 ? 'scene' : 'scenes'} and {result.characters} {result.characters === 1 ? 'character' : 'characters'}. </>
                : <>Nothing changed since draft <b>{result.filename ?? 'already sent'}</b> — it is already in Scene Studio. </>}
              <Link href={`/scene?script=${result.scriptId}`} className="pc-a" style={{ textDecoration: 'underline' }} data-testid="ws-open-draft">Open in Scene Studio →</Link>
            </p>
          )}
        </div>

        <div className="pc-card" style={{ marginTop: 14 }} data-testid="ws-preview">
          <div className="pc-row"><span className="pc-lab">The file it sends</span><span className="pc-sp" />{typeof preview === 'object' && preview.filename !== '' ? <span className="pc-mono pc-mut" style={{ fontSize: 11 }}>{preview.filename}</span> : null}</div>
          {preview === 'loading' ? <p className="pc-mut" role="status" style={{ fontSize: 13 }}>Writing the file…</p>
            : preview === 'failed' ? <p role="alert" style={{ fontSize: 13 }} data-testid="ws-preview-failed">The file could not be read just now.</p>
              : preview.text === '' ? <p className="pc-mut" style={{ fontSize: 13 }}>Choose a scene to send.</p>
                : <pre className="pc-mono" tabIndex={0} style={{ textAlign: 'left', whiteSpace: 'pre-wrap', fontSize: 11.5, maxHeight: 360, overflow: 'auto', margin: '10px 0 0' }} data-testid="ws-fountain">{preview.text}</pre>}
        </div>

        <div className="pc-card" style={{ marginTop: 14 }} data-testid="ws-sends">
          <div className="pc-lab">Sent before</div>
          {sends.length === 0 ? <p className="pc-mut" style={{ fontSize: 13, margin: '8px 0 0' }} data-testid="ws-no-sends">Nothing sent yet.</p> : (
            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'grid', gap: 8 }}>
              {sends.map((s) => (
                <li key={s.id} style={{ fontSize: 13 }} data-testid="ws-sent" data-script={s.scriptId ?? ''}>
                  <b>{s.filename}</b>
                  <div className="pc-mut" style={{ fontSize: 12 }}>
                    {when(s.at)}{s.by === null ? '' : ` · ${s.by}`} · {s.scenesSent} {s.scenesSent === 1 ? 'scene' : 'scenes'} sent
                    {s.draft === null ? ' · the draft has since been deleted'
                      : <> · the parser read {s.draft.scenes ?? '—'} · <Link href={`/scene?script=${s.scriptId ?? ''}`} className="pc-a" style={{ textDecoration: 'underline' }}>open</Link></>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
