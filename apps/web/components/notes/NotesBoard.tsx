'use client';

/**
 * THE NOTEPAD: the list on the left (search, a production, mine / team / all,
 * pinned first), the note on the right.
 *
 * Every list is the API's answer to the filters, never a filter of what was
 * loaded first — a note a colleague shared a moment ago is there on the next
 * search. Answers that arrive out of order are dropped (a sequence number),
 * so typing fast never leaves an older answer on screen.
 *
 * A note is saved by Save, not on every keystroke: an autosave racing the
 * next edit is how a change goes missing. Somebody else's shared note opens
 * read-only — sharing is for reading.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { dayTime } from '../../lib/consult';

export interface Note {
  id: string; title: string | null; body: string; projectId: string | null; projectTitle: string | null;
  pinned: boolean; shared: boolean; mine: boolean; author: string; createdAt: string; updatedAt: string;
}

type Draft = { title: string; body: string; projectId: string; pinned: boolean; shared: boolean };
const BLANK: Draft = { title: '', body: '', projectId: '', pinned: false, shared: false };
const draftOf = (n: Note): Draft => ({ title: n.title ?? '', body: n.body, projectId: n.projectId ?? '', pinned: n.pinned, shared: n.shared });
const firstLine = (n: Note): string => n.title ?? (n.body.trim().split('\n')[0]?.slice(0, 80) ?? '');

export function NotesBoard({ initial, productions, startNew, open }: {
  initial: Note[];
  /** The studio's live productions, for filing a note; null when they could not be read. */
  productions: { id: string; title: string }[] | null;
  startNew: boolean;
  open: string;
}): React.ReactElement {
  const [notes, setNotes] = useState<Note[]>(initial);
  const [q, setQ] = useState('');
  const [production, setProduction] = useState('');
  const [scope, setScope] = useState<'all' | 'mine' | 'team'>('all');
  const [listProblem, setListProblem] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | 'new' | null>(startNew ? 'new' : initial.some((n) => n.id === open) ? open : null);
  const [draft, setDraft] = useState<Draft>(() => {
    const n = initial.find((x) => x.id === open);
    return startNew || n === undefined ? BLANK : draftOf(n);
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const seq = useRef(0);
  const titleRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async (): Promise<Note[] | null> => {
    const mine = ++seq.current;
    const p = new URLSearchParams();
    if (q.trim() !== '') p.set('q', q.trim());
    // `production`, not `projectId`: the proxy stamps projectId with the session's production on every request.
    if (production !== '') p.set('production', production);
    if (scope !== 'all') p.set('scope', scope);
    const query = p.toString();
    const r = await fetch(`/api/notes${query === '' ? '' : `?${query}`}`, { cache: 'no-store' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { notes?: Note[]; error?: string } | null;
    if (mine !== seq.current) return null; // a later search has been asked; this answer is stale
    if (r === null || !r.ok || !Array.isArray(body?.notes)) { setListProblem(body?.error ?? 'Your notes could not be read just now.'); return null; }
    setListProblem(null);
    setNotes(body.notes);
    return body.notes;
  }, [q, production, scope]);

  // The filters ask the API; a search waits for a pause in typing.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const t = window.setTimeout(() => { void reload(); }, 250);
    return () => window.clearTimeout(t);
  }, [reload]);

  // The address says which note is open, so a reload or a shared link opens it again.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('new');
    if (selected === null || selected === 'new') url.searchParams.delete('note'); else url.searchParams.set('note', selected);
    if (selected === 'new') url.searchParams.set('new', '1');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.href);
  }, [selected]);

  useEffect(() => { if (selected === 'new') titleRef.current?.focus(); }, [selected]);

  const current = selected === null || selected === 'new' ? null : notes.find((n) => n.id === selected) ?? null;
  const readOnly = current !== null && !current.mine;

  const pick = (n: Note): void => { setSelected(n.id); setDraft(draftOf(n)); setStatus(null); setProblem(null); };
  const startOver = (): void => { setSelected('new'); setDraft(BLANK); setStatus(null); setProblem(null); };

  const save = async (): Promise<void> => {
    if (draft.title.trim() === '' && draft.body.trim() === '') { setProblem('Write a title or something in the note.'); return; }
    setBusy(true); setProblem(null); setStatus(null);
    const body = { title: draft.title.trim() === '' ? null : draft.title, body: draft.body, projectId: draft.projectId === '' ? null : draft.projectId, pinned: draft.pinned, shared: draft.shared };
    const r = await fetch(selected === 'new' || selected === null ? '/api/notes' : `/api/notes/${encodeURIComponent(selected)}`, {
      method: selected === 'new' || selected === null ? 'POST' : 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    }).catch(() => null);
    const answer = r === null ? null : await r.json().catch(() => null) as { note?: Note; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || answer?.note === undefined) { setProblem(answer?.error ?? 'The note could not be saved. Nothing was changed.'); return; }
    const saved = answer.note;
    setSelected(saved.id);
    setDraft(draftOf(saved));
    setStatus(`Saved ${dayTime(saved.updatedAt)}`);
    const list = await reload();
    // A note the filters now hide is still the one open; it is added back so the editor and the list agree.
    if (list !== null && !list.some((n) => n.id === saved.id)) setNotes([saved, ...list]);
  };

  const remove = async (): Promise<void> => {
    if (current === null || !window.confirm('Remove this note? It cannot be brought back.')) return;
    setBusy(true);
    const r = await fetch(`/api/notes/${encodeURIComponent(current.id)}`, { method: 'DELETE' }).catch(() => null);
    const answer = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok) { setProblem(answer?.error ?? 'The note could not be removed.'); return; }
    setSelected(null); setDraft(BLANK); setStatus(null);
    await reload();
  };

  return (
    <div className="pc-root pc-own" data-testid="notes-board">
      <div className="pc-wrap">
        <div className="pc-row" style={{ marginBottom: 6 }}>
          <div>
            <div className="pc-lab">Notepad</div>
            <h1 style={{ fontSize: 40, margin: '4px 0 2px' }}>Note<em>pad</em></h1>
            <p className="pc-mut" style={{ margin: 0 }}>Your own notes. Only you read them, unless you share one with the team.</p>
          </div>
          <span className="pc-sp" />
          <button type="button" className="pc-pri pc-btn" onClick={startOver} data-testid="notes-new">+ New note</button>
        </div>
        <div className="pc-two" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.6fr)', marginTop: 14 }}>
          <div className="pc-card" data-testid="notes-list">
            <input className="pc-s" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" aria-label="Search your notes"
              style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--pc-soft2)', borderRadius: 8, marginBottom: 8 }} data-testid="notes-search" />
            <div className="pc-row" style={{ gap: 6, marginBottom: 8 }}>
              <select value={production} onChange={(e) => setProduction(e.target.value)} aria-label="Production" data-testid="notes-filter-production"
                style={{ flex: 1, padding: '6px 8px', border: '1px solid var(--pc-soft2)', borderRadius: 8 }}>
                <option value="">Every production</option>
                <option value="none">No production</option>
                {(productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
              <div className="pc-pills" role="group" aria-label="Whose notes">
                {(['all', 'mine', 'team'] as const).map((s) => (
                  <button key={s} type="button" className={`pc-pill${scope === s ? ' pc-on' : ''}`} aria-pressed={scope === s} onClick={() => setScope(s)}
                    data-testid="notes-scope" data-scope={s}>{s === 'all' ? 'All' : s === 'mine' ? 'Mine' : 'Shared'}</button>
                ))}
              </div>
            </div>
            {listProblem === null ? null : <p className="pc-mut" role="alert" data-testid="notes-list-unread">{listProblem}</p>}
            {notes.length === 0 ? <p className="pc-mut" data-testid="notes-none">{q.trim() === '' && production === '' && scope === 'all' ? 'No notes yet.' : 'No note matches.'}</p> : (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} data-testid="notes-rows">
                {notes.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => pick(n)} aria-current={selected === n.id ? 'true' : undefined}
                      data-testid="note-row" data-note={n.id} data-pinned={String(n.pinned)} data-mine={String(n.mine)}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 6px', border: 0, borderTop: '1px solid var(--pc-soft2)',
                        background: selected === n.id ? 'var(--pc-soft2)' : 'transparent', cursor: 'pointer', borderRadius: 6 }}>
                      <b>{n.pinned ? '📌 ' : ''}{firstLine(n) || 'Untitled'}</b>
                      <span className="pc-mut pc-mono" style={{ display: 'block', fontSize: 11 }}>
                        {n.projectTitle ?? 'No production'} · {dayTime(n.updatedAt)}{n.mine ? (n.shared ? ' · shared' : '') : ` · ${n.author}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="pc-card" data-testid="note-editor" data-note={selected ?? ''}>
            {selected === null ? <p className="pc-mut" data-testid="note-none-open">Open a note, or start a new one.</p> : (
              <>
                {readOnly && current !== null ? (
                  <p className="pc-tg" data-testid="note-readonly">Shared by {current.author} — you can read it; only they can change it.</p>
                ) : null}
                <div className="pc-fld"><label htmlFor="note-title">Title</label>
                  <input id="note-title" ref={titleRef} value={draft.title} readOnly={readOnly} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                    placeholder="Untitled" data-testid="note-title" /></div>
                <div className="pc-fld"><label htmlFor="note-body">Note</label>
                  <textarea id="note-body" rows={12} value={draft.body} readOnly={readOnly} onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                    data-testid="note-body" style={{ fontFamily: 'inherit', lineHeight: 1.5 }} /></div>
                <div className="pc-f2">
                  <div className="pc-fld"><label htmlFor="note-production">Production</label>
                    <select id="note-production" value={draft.projectId} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, projectId: e.target.value }))} data-testid="note-production">
                      <option value="">No production</option>
                      {(productions ?? []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                      {/* A note filed under a production the list no longer offers (archived) keeps naming it. */}
                      {current !== null && current.projectId !== null && !(productions ?? []).some((p) => p.id === current.projectId)
                        ? <option value={current.projectId}>{current.projectTitle ?? 'An archived production'}</option> : null}
                    </select></div>
                  <div className="pc-fld"><span className="pc-lab" style={{ display: 'block', marginBottom: 8 }}>Keep</span>
                    <label style={{ display: 'inline-flex', gap: 6, marginRight: 14 }}>
                      <input type="checkbox" checked={draft.pinned} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, pinned: e.target.checked }))} data-testid="note-pinned" /> Pinned
                    </label>
                    <label style={{ display: 'inline-flex', gap: 6 }}>
                      <input type="checkbox" checked={draft.shared} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, shared: e.target.checked }))} data-testid="note-shared" /> Shared with the team
                    </label></div>
                </div>
                {problem === null ? null : <p className="pc-mut" role="alert" data-testid="note-problem">{problem}</p>}
                {status === null ? null : <p className="pc-mono pc-mut" role="status" style={{ fontSize: 12 }} data-testid="note-saved">{status}</p>}
                <div className="pc-row" style={{ gap: 8 }}>
                  {readOnly ? null : <button type="button" className="pc-pri pc-btn" disabled={busy} onClick={() => { void save(); }} data-testid="note-save">{busy ? 'Saving…' : 'Save'}</button>}
                  {current === null ? null : <Link className="pc-btn pc-a" href={`/notes/${current.id}/print`} data-testid="note-print">Print</Link>}
                  {current !== null && current.mine ? <button type="button" className="pc-ghost pc-btn" disabled={busy} onClick={() => { void remove(); }} data-testid="note-delete">Remove</button> : null}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
