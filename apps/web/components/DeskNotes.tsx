'use client';

/**
 * THE DESK'S NOTEPAD (Update 3, Prompt 4b; preview25 `notesHTML`, design line
 * 16481): notes on the left; on the right the title, four tags — production,
 * scene, character, who it is assigned to — the page, voice typing, and Lock &
 * generate PDF.
 *
 * A note saves as it is typed ("Saved" means the last edit is saved —
 * lib/use-edit-autosave.ts). A locked note is a document: it cannot be changed
 * or deleted until it is unlocked, and its PDF is a print route.
 *
 * ── VOICE TYPING, SAID AS IT IS ──
 *
 * The browser's own speech recognition, only where the browser has one. In
 * Chrome that recognition is Google's service, so the page says so; this app
 * receives the text the browser hands it and nothing else.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { deskJson, type Note, type Production, type ProductionBreakdown, type TeamMember } from '../lib/desk';
import { headingLabel } from '../lib/heading-correction';
import { dayText } from '../lib/tailor-requests';
import { useEditAutosave } from '../lib/use-edit-autosave';

type Phase = 'loading' | 'ready' | 'failed';
interface Draft { title: string; body: string; projectId: string; sceneKey: string; characterId: string; assigneeId: string }

const draftOf = (n: Note): Draft => ({
  title: n.title ?? '', body: n.body ?? '', projectId: n.projectId ?? '', sceneKey: n.sceneKey ?? '',
  characterId: n.characterId ?? '', assigneeId: n.assigneeId ?? '',
});

/* The Web Speech API, where a browser has it. Typed narrowly: only what this page calls. */
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void;
}
type RecognitionCtor = new () => Recognition;
function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function Editor({ note, productions, team, onChanged, onDeleted }: {
  note: Note; productions: Production[]; team: TeamMember[]; onChanged: (n: Note) => void; onDeleted: () => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<Draft>(draftOf(note));
  const latest = useRef<Draft>(draftOf(note));
  const [breakdown, setBreakdown] = useState<ProductionBreakdown | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [canDictate, setCanDictate] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const locked = note.lockedAt !== null;
  useEffect(() => { setCanDictate(recognitionCtor() !== null); }, []);
  useEffect(() => () => { rec.current?.stop(); }, []);

  useEffect(() => {
    setBreakdown(null);
    if (draft.projectId === '') return;
    void deskJson<ProductionBreakdown>(`/productions/${draft.projectId}/breakdown`).then((r) => setBreakdown(r.ok ? r.body : null));
  }, [draft.projectId]);

  const save = useCallback(async (): Promise<void> => {
    const d = latest.current;
    const r = await deskJson<{ note: Note }>(`/notes/${note.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: d.title, body: d.body, projectId: d.projectId === '' ? null : d.projectId,
        sceneKey: d.sceneKey === '' ? null : d.sceneKey, characterId: d.characterId === '' ? null : d.characterId,
        assigneeId: d.assigneeId === '' ? null : d.assigneeId,
      }),
    });
    if (!r.ok) { setSaveError(r.error); throw new Error('refused'); }
    setSaveError(null);
    onChanged(r.body.note);
  }, [note.id, onChanged]);
  const { label, edited, flush, saveNow } = useEditAutosave(save);

  const change = (patch: Partial<Draft>, now = false): void => {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    edited();
    if (now) flush();
  };

  const toggleMic = (): void => {
    if (rec.current !== null) { rec.current.stop(); rec.current = null; setListening(false); return; }
    const Ctor = recognitionCtor();
    if (Ctor === null) return;
    const r = new Ctor();
    r.lang = 'en-IN'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => {
      const said = Array.from(e.results).slice(e.resultIndex).map((x) => x[0]?.transcript ?? '').join(' ').trim();
      if (said !== '') change({ body: `${latest.current.body} ${said}`.trim() });
    };
    r.onend = () => { rec.current = null; setListening(false); };
    try { r.start(); rec.current = r; setListening(true); } catch { setError('The microphone is not available.'); }
  };

  const act = async (action: 'lock' | 'unlock'): Promise<void> => {
    setError(null);
    // The last edit is saved BEFORE the lock: an edit landing after it would be refused, and lost.
    if (action === 'lock') {
      try { await saveNow(); } catch { return; }
    }
    const r = await deskJson<{ note: Note }>(`/notes/${note.id}/${action}`, { method: 'POST' });
    if (!r.ok) { setError(r.error); return; }
    onChanged(r.body.note);
    if (action === 'lock') window.open(`/tailor/notes/${note.id}/print`, '_blank', 'noopener');
  };
  const remove = async (): Promise<void> => {
    const r = await deskJson(`/notes/${note.id}`, { method: 'DELETE' });
    if (!r.ok) { setError(r.error); return; }
    onDeleted();
  };

  const scenes = breakdown?.scenes ?? [];
  const scene = scenes.find((s) => s.key === draft.sceneKey);
  const people = (breakdown?.characters ?? []).filter((c) => scene === undefined || scene.characterIds.includes(c.id));
  return (
    <div className="tsend desk__note-ed" data-testid="desk-note-editor" data-note={note.id}>
      <input className="desk__note-title" value={draft.title} disabled={locked} maxLength={200} placeholder="Note title" aria-label="Note title"
        data-testid="desk-note-title" onChange={(e) => change({ title: e.target.value })} onBlur={flush} />
      <div className="desk__note-tags">
        <select className="phx__input" value={draft.projectId} disabled={locked} aria-label="Production" data-testid="desk-note-project"
          onChange={(e) => change({ projectId: e.target.value, sceneKey: '', characterId: '' }, true)}>
          <option value="">Project…</option>
          {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <select className="phx__input" value={draft.sceneKey} disabled={locked || breakdown === null} aria-label="Scene" data-testid="desk-note-scene"
          onChange={(e) => change({ sceneKey: e.target.value, characterId: '' }, true)}>
          <option value="">Scene…</option>
          {scenes.map((s) => <option key={s.key} value={s.key}>{s.number} — {headingLabel(s)}</option>)}
        </select>
        <select className="phx__input" value={draft.characterId} disabled={locked || breakdown === null} aria-label="Character" data-testid="desk-note-character"
          onChange={(e) => change({ characterId: e.target.value }, true)}>
          <option value="">Character…</option>
          {people.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="phx__input" value={draft.assigneeId} disabled={locked} aria-label="Assign to" data-testid="desk-note-assignee"
          onChange={(e) => change({ assigneeId: e.target.value }, true)}>
          <option value="">Assign to…</option>
          {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      <div className="desk__note-pad">
        <textarea className="phx__input" value={draft.body} disabled={locked} rows={12} maxLength={20000} placeholder="Write or dictate your note…"
          aria-label="Note" data-testid="desk-note-body" onChange={(e) => change({ body: e.target.value })} onBlur={flush} />
        {locked || !canDictate ? null : (
          <button type="button" className={`desk__mic${listening ? ' is-on' : ''}`} aria-pressed={listening} data-testid="desk-note-mic"
            onClick={toggleMic}>{listening ? 'Stop' : 'Voice typing'}</button>
        )}
      </div>
      <p className="tsend__hint" data-testid="desk-note-voice-line">
        {canDictate ? 'Voice typing is your browser’s: in Chrome, speech is recognised by Google, and this app receives only the text.'
          : 'Voice typing needs a browser with speech recognition, such as Chrome.'}
      </p>
      {saveError === null ? null : <p className="tsend__error" role="alert">{saveError}</p>}
      {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-note-error">{error}</p>}
      <div className="tsend__foot desk__note-foot">
        {locked ? (
          <>
            <span className="tsend__badge is-ok" data-testid="desk-note-locked">Locked {dayText(note.lockedAt) ?? ''}</span>
            <button type="button" className="button button--ghost" data-testid="desk-note-unlock" onClick={() => { void act('unlock'); }}>Unlock</button>
            <Link className="button" href={`/tailor/notes/${note.id}/print`} target="_blank" data-testid="desk-note-pdf">PDF</Link>
          </>
        ) : (
          <>
            <span className="tsend__hint" aria-live="polite" data-testid="desk-note-save-state">{label}</span>
            <button type="button" className="button button--ghost" data-testid="desk-note-delete" onClick={() => { void remove(); }}>Delete</button>
            <button type="button" className="button" data-testid="desk-note-lock" onClick={() => { void act('lock'); }}>Lock &amp; generate PDF</button>
          </>
        )}
      </div>
    </div>
  );
}

/** The note to open when none is asked for: the last one written, by its own timestamp — never by where the list put it. */
function newest(notes: readonly Note[]): string | null {
  let best: Note | null = null;
  for (const n of notes) {
    const t = n.updatedAt ?? n.createdAt ?? '';
    const b = best === null ? null : best.updatedAt ?? best.createdAt ?? '';
    if (b === null || t > b || (t === b && best !== null && n.id > best.id)) best = n;
  }
  return best?.id ?? null;
}

export function DeskNotes({ initialNote }: {
  /** `?note=<id>` — a note opened from the Team tab. */
  initialNote: string | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [notes, setNotes] = useState<Note[]>([]);
  const [current, setCurrent] = useState<string | null>(initialNote);
  const [productions, setProductions] = useState<Production[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [n, p, t] = await Promise.all([
      deskJson<{ notes: Note[] }>('/notes'), deskJson<{ productions: Production[] }>('/productions'), deskJson<{ items: TeamMember[] }>('/team'),
    ]);
    if (!n.ok || !p.ok || !t.ok) { setPhase('failed'); return; }
    setNotes(n.body.notes);
    setCurrent((c) => (c !== null && n.body.notes.some((x) => x.id === c) ? c : newest(n.body.notes)));
    setProductions(p.body.productions);
    setTeam(t.body.items);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async (): Promise<void> => {
    setError(null);
    const r = await deskJson<{ note: Note }>('/notes', { method: 'POST', body: '{}' });
    if (!r.ok) { setError(r.error); return; }
    setNotes((list) => [r.body.note, ...list]);
    setCurrent(r.body.note.id);
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-notes-failed"><p className="tsend__error" role="alert">Your notes could not be read. This is a failed request, not an empty notepad.</p></section>;
  }
  const note = notes.find((n) => n.id === current);
  return (
    <div className="desk__notes" data-testid="desk-notes" data-phase={phase}>
      <section className="tsend desk__notes-list">
        <div className="tsend__head">
          <h3 className="tsend__title">Notes</h3>
          <button type="button" className="button button--sm" data-testid="desk-note-new" onClick={() => { void create(); }}>+ New</button>
        </div>
        {phase === 'ready' && notes.length === 0 ? <p className="tsend__hint">No notes yet.</p> : null}
        <ul className="desk__note-items">
          {notes.map((n) => (
            <li key={n.id}>
              <button type="button" className={`desk__note-item${note?.id === n.id ? ' is-on' : ''}`} data-testid="desk-note-item" data-note={n.id}
                onClick={() => setCurrent(n.id)}>
                <b>{n.title ?? 'Untitled'}{n.lockedAt === null ? '' : ' · locked'}</b>
                <small>{n.assignee ?? 'Unassigned'} · {dayText(n.updatedAt) ?? ''}</small>
              </button>
            </li>
          ))}
        </ul>
        {error === null ? null : <p className="tsend__error" role="alert">{error}</p>}
      </section>
      {note === undefined ? (
        <section className="tsend desk__note-ed">
          <p className="tsend__empty">{phase === 'loading' ? 'Reading your notes…' : notes.length === 0 ? 'Create your first note.' : 'Choose a note.'}</p>
        </section>
      ) : (
        <Editor key={note.id} note={note} productions={productions} team={team}
          onChanged={(n) => setNotes((list) => list.map((x) => (x.id === n.id ? n : x)))}
          onDeleted={() => {
            const rest = notes.filter((x) => x.id !== note.id);
            setNotes(rest);
            setCurrent(newest(rest));
          }} />
      )}
    </div>
  );
}
