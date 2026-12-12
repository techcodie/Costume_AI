'use client';

/**
 * THE TEACHER'S NOTEPAD, AS HE DREW IT ON 4 DECEMBER 2026 (his top bar ▸
 * Notepad: "Dictate or write, tag anything from your studio, and get bullets
 * or a document back"), on the notes API (0153, 0161; routes/notes.ts).
 *
 * His layout: the composer (the note, its tags, "Tag from studio", the form,
 * the microphone, "Save only" and send); his live preview while you write;
 * the notes as cards, each with its Input and Output; and the side document,
 * opened from a card, with Copy, Download and Delete.
 *
 * What differs from his file, and why:
 *   - the Output is the note's own words in the chosen form, worked out by
 *     rules (lib/notepad.ts). His file asks a model to write it; nothing here
 *     does, so his Table and Summary (which need one) are not offered;
 *   - the tags are this studio's productions, characters and mood boards, read
 *     from the API; his popover listed sample data;
 *   - dictation is the browser's own speech recognition, where the browser has
 *     one; where it has none, the microphone says so and does nothing;
 *   - his "Attach a file" (0201): a picture, a document or a recording,
 *     uploaded the studio's way and kept on the note; the files are listed in
 *     the side document, opened from there, and the cards say how many;
 *   - kept from the notepad before it: search, a production, mine or team,
 *     pinned first, sharing with the team, and printing.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { StudioIcon } from '../studio/StudioIcon';
import { fileUrl, uploadFile, type FileKind } from '../../lib/files';
import {
  NOTE_FORMATS, formatNote, noteFileName, noteMarkdown, noteTitle,
  type NoteBlock, type NoteFormat,
} from '../../lib/notepad';

export type TagKind = 'project' | 'character' | 'moodboard';
export interface NoteTag { kind: TagKind; id: string; name: string; sub: string | null }
/** A file on a note (0201): the studio's file, by its id. */
export interface NoteFile { id: string; name: string; kind: string; contentType: string; byteSize: number }
export interface Note {
  id: string; title: string | null; body: string; projectId: string | null; projectTitle: string | null;
  pinned: boolean; shared: boolean; format: NoteFormat; tags: NoteTag[]; files: NoteFile[]; mine: boolean; author: string; createdAt: string; updatedAt: string;
}
type Taggable = Record<TagKind, { id: string; name: string; sub: string | null }[]>;

const KIND_LABEL: Record<TagKind, string> = { project: 'Production', character: 'Character', moodboard: 'Mood board' };
const CATS: { kind: TagKind; label: string }[] = [{ kind: 'project', label: 'Productions' }, { kind: 'character', label: 'Characters' }, { kind: 'moodboard', label: 'Mood boards' }];

/* His own icons for this page (his `IC` map): the arrow, the copy, the download, the bin and the open-out. */
const IC: Record<string, string[]> = {
  arr: ['M5 12h14', 'M13 6l6 6-6 6'], copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'], dl: ['M12 3v12', 'M7 11l5 5 5-5', 'M5 21h14'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'], open: ['M15 3h6v6', 'M10 14L21 3', 'M19 14v6H4V5h6'], x: ['M6 6l12 12', 'M18 6L6 18'],
};
function Glyph({ n, s = 14, w = 2 }: { n: string; s?: number; w?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(IC[n] ?? []).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** The note in its form, drawn as elements: never HTML, so nothing typed can become markup. */
function Blocks({ blocks, testid }: { blocks: NoteBlock[]; testid?: string }): React.ReactElement {
  if (blocks.length === 0) return <p className="sv-mut" data-testid={testid}>Nothing written yet.</p>;
  return (
    <div className="sv-md" data-testid={testid}>
      {blocks.map((b, i) => {
        const key = `${b.kind}-${i}`;
        if (b.kind === 'title') return <h2 key={key}>{b.text}</h2>;
        if (b.kind === 'para') return <p key={key}>{b.text}</p>;
        // Drawn, never edited in place: a position is this list's whole identity, and it is rebuilt on every change.
        if (b.kind === 'list') return <ul key={key}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>;
        return <ul key={key} className="sv-ck">{b.items.map((t, j) => <li key={j}><i className="sv-bx" aria-hidden="true" />{t}</li>)}</ul>;
      })}
    </div>
  );
}

/* ── the browser's dictation, where it has one ──────────────────────────── */
interface Recognition {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; stop(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
type RecognitionCtor = new () => Recognition;
function speechRecognition(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type Said = { bad: boolean; text: string } | null;

export function NotepadStudio({ initial, productions, startNew, open }: {
  initial: Note[]; productions: { id: string; title: string }[] | null; startNew: boolean; open: string;
}): React.ReactElement {
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>(initial);
  const [filters, setFilters] = useState({ q: '', production: '', scope: 'all' });
  const [listSaid, setListSaid] = useState<Said>(null);

  /* composer */
  const [text, setText] = useState('');
  const [format, setFormat] = useState<NoteFormat>('bullets');
  const [tags, setTags] = useState<NoteTag[]>([]);
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  /* "Tag from studio" */
  const [pop, setPop] = useState(false);
  const [cat, setCat] = useState<TagKind>('project');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Taggable | null>(null);
  const [findSaid, setFindSaid] = useState<string | null>(null);

  /* dictation */
  const [canDictate, setCanDictate] = useState(false);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const rec = useRef<Recognition | null>(null);

  /* the side document */
  const [openId, setOpenId] = useState<string | null>(open === '' ? null : open);
  const [tab, setTab] = useState<'in' | 'out'>('out');
  const [cardTab, setCardTab] = useState<Record<string, 'in' | 'out'>>({});

  useEffect(() => { setCanDictate(speechRecognition() !== null); }, []);
  useEffect(() => { if (startNew) area.current?.focus(); }, [startNew]);

  /* The list, asked of the API whenever a filter changes. */
  const refetch = useCallback(async (f = filters): Promise<void> => {
    const qs = new URLSearchParams();
    if (f.q.trim() !== '') qs.set('q', f.q.trim());
    if (f.production !== '') qs.set('production', f.production);
    if (f.scope !== 'all') qs.set('scope', f.scope);
    const query = qs.toString();
    const r = await fetch(`/api/notes${query === '' ? '' : `?${query}`}`, { cache: 'no-store' }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { notes?: Note[]; error?: string } | null;
    if (r === null || !r.ok || body?.notes === undefined) { setListSaid({ bad: true, text: `The notes could not be read: ${body?.error ?? 'the studio could not be reached'}.` }); return; }
    setListSaid(null);
    setNotes(body.notes);
  }, [filters]);
  const setFilter = (patch: Partial<typeof filters>): void => {
    const next = { ...filters, ...patch };
    setFilters(next);
    void refetch(next);
  };

  /* What can be tagged, searched as the person types. */
  useEffect(() => {
    if (!pop) return undefined;
    const t = setTimeout(() => {
      void (async () => {
        const r = await fetch(`/api/notes/taggable${q.trim() === '' ? '' : `?q=${encodeURIComponent(q.trim())}`}`, { cache: 'no-store' }).catch(() => null);
        const body = r === null ? null : await r.json().catch(() => null) as (Taggable & { error?: string }) | null;
        if (r === null || !r.ok || body === null) { setFindSaid(body?.error ?? 'The studio could not be reached.'); return; }
        setFindSaid(null);
        setFound({ project: body.project ?? [], character: body.character ?? [], moodboard: body.moodboard ?? [] });
      })();
    }, 180);
    return () => clearTimeout(t);
  }, [pop, q]);

  const toggleTag = (kind: TagKind, item: { id: string; name: string; sub: string | null }): void => {
    setTags((now) => (now.some((t) => t.kind === kind && t.id === item.id)
      ? now.filter((t) => !(t.kind === kind && t.id === item.id))
      : [...now, { kind, id: item.id, name: item.name, sub: item.sub }]));
  };

  /* Dictation: what is heard is added to the note; what is still being heard shows in the preview. */
  const stopDictating = (): void => { rec.current?.stop(); };
  const toggleMic = (): void => {
    if (listening) { stopDictating(); return; }
    const Ctor = speechRecognition();
    if (Ctor === null) return;
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = true;
    r.lang = 'en-IN';
    r.onresult = (e) => {
      let heard = '';
      let pending = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const res = e.results[i];
        if (res === undefined) continue;
        if (res.isFinal) heard += res[0].transcript;
        else pending += res[0].transcript;
      }
      if (heard.trim() !== '') setText((t) => `${t}${t !== '' && !/\s$/.test(t) ? ' ' : ''}${heard.trim()}`);
      setPartial(pending.trim());
    };
    r.onerror = (e) => { setSaid({ bad: true, text: e.error === 'not-allowed' ? 'The microphone was not allowed. Allow it in the browser to dictate.' : `Dictation stopped: ${e.error}.` }); };
    r.onend = () => { setListening(false); setPartial(''); rec.current = null; };
    rec.current = r;
    setSaid(null);
    setListening(true);
    r.start();
  };

  /* Saving a new note: "send" opens it in the side document; "Save only" keeps it as a card. */
  const create = async (mode: 'send' | 'save'): Promise<void> => {
    if (text.trim() === '' && tags.length === 0) { setSaid({ bad: true, text: 'Write or dictate something first.' }); return; }
    if (listening) stopDictating();
    setBusy(true);
    const firstProduction = tags.find((t) => t.kind === 'project')?.id ?? null;
    const payload = {
      body: text, format, tags: tags.map((t) => ({ kind: t.kind, id: t.id })), projectId: firstProduction,
      // A note of tags alone is titled by its first tag: the API keeps a note that says something.
      ...(text.trim() === '' ? { title: tags[0]?.name ?? null } : {}),
    };
    const r = await fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { note?: Note; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || body?.note === undefined) { setSaid({ bad: true, text: `Not saved: ${body?.error ?? 'the studio could not be reached'}.` }); return; }
    const made = body.note;
    setText('');
    setTags([]);
    setPartial('');
    setPop(false);
    setSaid({ bad: false, text: 'Saved.' });
    await refetch();
    if (mode === 'send') { setOpenId(made.id); setTab('out'); router.replace(`/notes?note=${made.id}`, { scroll: false }); }
  };

  const openNote = (id: string, which: 'in' | 'out' = 'out'): void => {
    setOpenId(id);
    setTab(which);
    router.replace(`/notes?note=${id}`, { scroll: false });
  };
  const closeNote = (): void => { setOpenId(null); router.replace('/notes', { scroll: false }); };

  const opened = useMemo(() => notes.find((n) => n.id === openId) ?? null, [notes, openId]);
  const composing = text.trim() !== '' || partial !== '' || tags.length > 0;
  const formatLabel = NOTE_FORMATS.find((f) => f.key === format)?.label ?? '';

  return (
    <div className="sv-abp sv-sup sv-npp sv-own" data-testid="notes-board">
      <div className="sv-sp-head">
        <span className="sv-sp-logo"><StudioIcon n="notepad" s={12} sw={2} /></span>
        <h1 className="sv-sp-title">Notepad</h1>
        <span className="sv-ms-sub">Dictate or write, tag anything from your studio, and get bullets or a document back</span>
        <Link className="sv-x sv-sp-x sv-a" href="/studio/my-space" data-testid="notes-close">✕ Close</Link>
      </div>
      <div className="sv-np-b">
        {/* ── the composer ── */}
        <div className="sv-np-c" data-testid="notepad-composer">
          <textarea ref={area} rows={2} value={text} placeholder="Dictate or write a note, and tag what it is about…" aria-label="Your note"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void create('send'); } }}
            data-testid="notepad-text" />
          {tags.length > 0 ? (
            <div className="sv-np-tg" data-testid="notepad-tags">
              {tags.map((t) => (
                <span key={`${t.kind}:${t.id}`} className="sv-npc" data-testid="notepad-chip" data-kind={t.kind} data-id={t.id}>
                  <i className="sv-npk">{KIND_LABEL[t.kind]}</i>{t.name}
                  <button type="button" aria-label={`Remove ${t.name}`} onClick={() => toggleTag(t.kind, t)}><Glyph n="x" s={11} w={2.4} /></button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="sv-np-bar">
            <div className="sv-np-l">
              <span className="sv-np-pw">
                <button type="button" className="sv-npb" aria-expanded={pop} onClick={() => setPop((v) => !v)} data-testid="notepad-tag-btn">
                  <StudioIcon n="tag" s={14} /> Tag from studio
                </button>
                {pop ? (
                  <div className="sv-np-pop" data-testid="notepad-pop">
                    <div className="sv-npp-t">
                      {CATS.map((c) => (
                        <button type="button" key={c.kind} className={q.trim() === '' && cat === c.kind ? 'sv-on' : undefined} onClick={() => { setCat(c.kind); setQ(''); }} data-testid="notepad-cat" data-kind={c.kind}>{c.label}</button>
                      ))}
                    </div>
                    <input className="sv-npp-q" placeholder="Search your studio…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your studio" data-testid="notepad-find" />
                    <div className="sv-npp-l">
                      {findSaid !== null ? <div className="sv-npp-e">{findSaid}</div> : found === null ? <div className="sv-npp-e">Looking…</div> : (() => {
                        const kinds: TagKind[] = q.trim() === '' ? [cat] : ['project', 'character', 'moodboard'];
                        const items = kinds.flatMap((k) => found[k].map((i) => ({ ...i, kind: k })));
                        if (items.length === 0) return <div className="sv-npp-e">Nothing matches.</div>;
                        return items.map((i) => {
                          const on = tags.some((t) => t.kind === i.kind && t.id === i.id);
                          return (
                            <button type="button" key={`${i.kind}:${i.id}`} className={on ? 'sv-on' : undefined} aria-pressed={on}
                              onClick={() => toggleTag(i.kind, i)} data-testid="notepad-tag-option" data-kind={i.kind} data-id={i.id}>
                              <span className="sv-npp-ck">{on ? <StudioIcon n="check" s={12} sw={3} /> : null}</span>
                              <span><b>{i.name}</b><small>{i.sub === null ? KIND_LABEL[i.kind] : `${KIND_LABEL[i.kind]} · ${i.sub}`}</small></span>
                            </button>
                          );
                        });
                      })()}
                    </div>
                  </div>
                ) : null}
              </span>
              <span className="sv-np-fm" role="radiogroup" aria-label="Show the note as">
                {NOTE_FORMATS.map((f) => (
                  <button type="button" key={f.key} role="radio" aria-checked={format === f.key} className={format === f.key ? 'sv-on' : undefined}
                    onClick={() => setFormat(f.key)} data-testid="notepad-format" data-format={f.key}>{f.label}</button>
                ))}
              </span>
            </div>
            <div className="sv-np-r">
              <button type="button" className={`sv-npb sv-mic${listening ? ' sv-on' : ''}`} onClick={toggleMic} disabled={!canDictate}
                aria-pressed={listening} aria-label={canDictate ? (listening ? 'Stop dictating' : 'Dictate') : 'Dictation is not available in this browser'}
                title={canDictate ? (listening ? 'Stop dictating' : 'Dictate') : 'Dictation is not available in this browser'} data-testid="notepad-mic" data-listening={listening ? 'yes' : 'no'}>
                <StudioIcon n="mic" s={16} />
              </button>
              <button type="button" className="sv-npb sv-ghost" onClick={() => { void create('save'); }} disabled={busy} data-testid="notepad-save-only">Save only</button>
              <button type="button" className="sv-npb sv-go" onClick={() => { void create('send'); }} disabled={busy} aria-label="Save and open" data-testid="notepad-send">
                <Glyph n="arr" s={17} w={2.2} />
              </button>
            </div>
          </div>
          <p role="status" aria-live="polite" className={said?.bad ? 'sv-np-said sv-bad' : 'sv-np-said'} data-testid="notepad-said">{said?.text ?? ''}</p>
        </div>

        {/* ── the notes ── */}
        <div className="sv-np-gh"><b>Your notes and documents</b><span data-testid="notes-count">{notes.length} saved</span></div>
        <div className="sv-np-filters" data-testid="notes-list">
          <input type="search" placeholder="Search your notes" aria-label="Search your notes" value={filters.q}
            onChange={(e) => setFilter({ q: e.target.value })} data-testid="notes-search" />
          {productions === null ? null : (
            <select aria-label="Production" value={filters.production} onChange={(e) => setFilter({ production: e.target.value })} data-testid="notes-filter-production">
              <option value="">Every production</option>
              <option value="none">No production</option>
              {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          )}
          <select aria-label="Whose notes" value={filters.scope} onChange={(e) => setFilter({ scope: e.target.value })} data-testid="notes-scope">
            <option value="all">Mine and shared</option>
            <option value="mine">Only mine</option>
            <option value="team">Shared with the team</option>
          </select>
        </div>
        {listSaid === null ? null : <p className="sv-np-said sv-bad" role="alert" data-testid="notes-list-unread">{listSaid.text}</p>}
        <div className="sv-np-grid" data-testid="notes-rows">
          {composing ? (
            <article className="sv-npn sv-live" data-testid="notepad-preview">
              <div className="sv-npn-h"><span className="sv-npn-k"><i className="sv-dot" />Live preview</span></div>
              <h3>{noteTitle(null, text) === 'Untitled note' && tags[0] !== undefined ? tags[0].name : noteTitle(null, text)}</h3>
              <div className="sv-npn-b">
                {text.trim() !== '' || partial !== '' ? <p>{text}{partial === '' ? null : <> <em data-testid="notepad-partial">{partial}</em></>}</p> : <p className="sv-mut">Add a line to say what you want from this.</p>}
              </div>
              {tags.length > 0 ? <div className="sv-npn-c">{tags.map((t) => <span key={`${t.kind}:${t.id}`} className="sv-npc"><i className="sv-npk">{KIND_LABEL[t.kind]}</i>{t.name}</span>)}</div> : null}
              <div className="sv-npn-f"><span>{formatLabel} on save</span></div>
            </article>
          ) : (
            <button type="button" className="sv-npn sv-new" onClick={() => area.current?.focus()} data-testid="notes-new">
              <span className="sv-npn-mic"><StudioIcon n="mic" s={18} /></span>
              <small>NEW</small><b>New note</b>
              <span>Dictate or write. Tag your productions, characters and mood boards, then choose how to see it.</span>
            </button>
          )}
          {notes.length === 0 && !composing ? <p className="sv-np-none" data-testid="notes-none">Nothing here yet.</p> : null}
          {notes.map((n) => {
            const t = cardTab[n.id] ?? 'out';
            const fmt = NOTE_FORMATS.find((f) => f.key === n.format)?.short ?? 'Note';
            return (
              <article key={n.id} className="sv-npn" data-testid="note-row" data-note={n.id} onClick={() => openNote(n.id, t)}>
                <div className="sv-npn-h">
                  <span className="sv-npn-k">{fmt} · {new Date(n.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{n.pinned ? ' · Pinned' : ''}{n.mine ? '' : ` · ${n.author}`}</span>
                  <span className="sv-npn-t" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className={t === 'in' ? 'sv-on' : undefined} onClick={() => setCardTab((c) => ({ ...c, [n.id]: 'in' }))}>Input</button>
                    <button type="button" className={t === 'out' ? 'sv-on' : undefined} onClick={() => setCardTab((c) => ({ ...c, [n.id]: 'out' }))}>Output</button>
                  </span>
                </div>
                <h3>{noteTitle(n.title, n.body)}</h3>
                <div className="sv-npn-b">{t === 'in' ? <p>{n.body === '' ? '(no text)' : n.body}</p> : <Blocks blocks={formatNote(n.format, n.title, n.body)} />}</div>
                {n.tags.length > 0 ? <div className="sv-npn-c">{n.tags.map((g) => <span key={`${g.kind}:${g.id}`} className="sv-npc"><i className="sv-npk">{KIND_LABEL[g.kind]}</i>{g.name}</span>)}</div> : null}
                <div className="sv-npn-f">
                  {n.files.length === 0 ? null : <span data-testid="note-files-count">{n.files.length === 1 ? '1 file' : `${n.files.length} files`}</span>}
                  <button type="button" className="sv-npn-o" onClick={(e) => { e.stopPropagation(); openNote(n.id, t); }} aria-label={`Open ${noteTitle(n.title, n.body)}`} data-testid="note-open">
                    <Glyph n="open" /> Open
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
      {opened === null ? null : (
        <SideDocument key={opened.id} note={opened} productions={productions} tab={tab} setTab={setTab}
          onClose={closeNote}
          onSaved={(n) => { setNotes((all) => all.map((x) => (x.id === n.id ? n : x))); void refetch(); }}
          onDeleted={(id) => { setNotes((all) => all.filter((x) => x.id !== id)); closeNote(); }} />
      )}
    </div>
  );
}

/** The side document: the note in full, its form, and what can be done with it. */
function SideDocument({ note, productions, tab, setTab, onClose, onSaved, onDeleted }: {
  note: Note; productions: { id: string; title: string }[] | null; tab: 'in' | 'out'; setTab: (t: 'in' | 'out') => void;
  onClose: () => void; onSaved: (n: Note) => void; onDeleted: (id: string) => void;
}): React.ReactElement {
  const [draft, setDraft] = useState({
    title: note.title ?? '', body: note.body, projectId: note.projectId ?? '', pinned: note.pinned, shared: note.shared, format: note.format, tags: note.tags,
  });
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  const readOnly = !note.mine;
  const blocks = formatNote(draft.format, draft.title === '' ? null : draft.title, draft.body);

  const save = async (): Promise<void> => {
    setBusy(true);
    const payload = {
      title: draft.title, body: draft.body, projectId: draft.projectId === '' ? null : draft.projectId,
      pinned: draft.pinned, shared: draft.shared, format: draft.format, tags: draft.tags.map((t) => ({ kind: t.kind, id: t.id })),
    };
    const r = await fetch(`/api/notes/${note.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => null);
    const body = r === null ? null : await r.json().catch(() => null) as { note?: Note; error?: string } | null;
    setBusy(false);
    if (r === null || !r.ok || body?.note === undefined) { setSaid({ bad: true, text: `Not saved: ${body?.error ?? 'the studio could not be reached'}.` }); return; }
    setSaid({ bad: false, text: 'Saved.' });
    onSaved(body.note);
  };
  const remove = async (): Promise<void> => {
    if (!window.confirm('Remove this note? It cannot be brought back.')) return;
    const r = await fetch(`/api/notes/${note.id}`, { method: 'DELETE' }).catch(() => null);
    if (r === null || !r.ok) { setSaid({ bad: true, text: 'The note was not removed. Try again.' }); return; }
    onDeleted(note.id);
  };
  const copy = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(noteMarkdown(blocks)); setSaid({ bad: false, text: 'Copied.' }); }
    catch { setSaid({ bad: true, text: 'Copying is not available here; select the text instead.' }); }
  };
  const download = (): void => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`${noteMarkdown(blocks)}\n`], { type: 'text/markdown' }));
    a.download = noteFileName(noteTitle(draft.title === '' ? null : draft.title, draft.body));
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  return (
    <aside className="sv-np-dr sv-on" aria-label="The note" data-testid="note-editor" data-note={note.id}>
      <div className="sv-npd-h">
        <input className="sv-npd-ti" value={draft.title} placeholder={noteTitle(null, draft.body)} readOnly={readOnly} aria-label="Title"
          onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} data-testid="note-title" />
        <span className="sv-npn-t">
          <button type="button" className={tab === 'in' ? 'sv-on' : undefined} onClick={() => setTab('in')} data-testid="note-tab-in">Input</button>
          <button type="button" className={tab === 'out' ? 'sv-on' : undefined} onClick={() => setTab('out')} data-testid="note-tab-out">Output</button>
        </span>
        <button type="button" className="sv-npb" onClick={onClose} aria-label="Close the note" data-testid="note-close"><Glyph n="x" s={15} /></button>
      </div>
      <div className="sv-npd-b">
        {readOnly ? <p className="sv-mut" data-testid="note-readonly">Shared by {note.author}. Only they change it.</p> : null}
        {tab === 'in' ? (
          <>
            <label className="sv-npd-l" htmlFor="note-body">Your note</label>
            <textarea id="note-body" rows={8} value={draft.body} readOnly={readOnly}
              onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))} data-testid="note-body" />
            {draft.tags.length > 0 ? (
              <>
                <label className="sv-npd-l">Tagged from the studio</label>
                <div className="sv-npn-c" data-testid="note-tags">
                  {draft.tags.map((t) => (
                    <span key={`${t.kind}:${t.id}`} className="sv-npc"><i className="sv-npk">{KIND_LABEL[t.kind]}</i>{t.name}
                      {readOnly ? null : <button type="button" aria-label={`Remove ${t.name}`} onClick={() => setDraft((d) => ({ ...d, tags: d.tags.filter((x) => !(x.kind === t.kind && x.id === t.id)) }))}><Glyph n="x" s={11} w={2.4} /></button>}
                    </span>
                  ))}
                </div>
              </>
            ) : null}
            <NoteFiles note={note} readOnly={readOnly} onChanged={onSaved} />
            <div className="sv-npd-r">
              <label>Show it as{' '}
                <select value={draft.format} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, format: e.target.value as NoteFormat }))} data-testid="note-format">
                  {NOTE_FORMATS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
              </label>
              {productions === null ? null : (
                <label>Filed under{' '}
                  <select value={draft.projectId} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, projectId: e.target.value }))} data-testid="note-production">
                    <option value="">No production</option>
                    {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="sv-npd-r">
              <label><input type="checkbox" checked={draft.pinned} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, pinned: e.target.checked }))} data-testid="note-pinned" /> Pinned first</label>
              <label><input type="checkbox" checked={draft.shared} disabled={readOnly} onChange={(e) => setDraft((d) => ({ ...d, shared: e.target.checked }))} data-testid="note-shared" /> Shared with the team</label>
            </div>
          </>
        ) : (
          <Blocks blocks={blocks} testid="note-output" />
        )}
        <p role="status" aria-live="polite" className={said?.bad ? 'sv-np-said sv-bad' : 'sv-np-said'} data-testid={said?.bad ? 'note-problem' : 'note-saved'}>{said?.text ?? ''}</p>
      </div>
      <div className="sv-npd-f">
        <button type="button" className="sv-npb" onClick={() => { void copy(); }} data-testid="note-copy"><Glyph n="copy" /> Copy</button>
        <button type="button" className="sv-npb" onClick={download} data-testid="note-download"><Glyph n="dl" /> Download</button>
        <Link className="sv-npb sv-a" href={`/notes/${note.id}/print`} data-testid="note-print">Print</Link>
        <span style={{ flex: 1 }} />
        {readOnly ? null : (
          <>
            <button type="button" className="sv-npb sv-dk" onClick={() => { void save(); }} disabled={busy} data-testid="note-save">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" className="sv-npb sv-rd" onClick={() => { void remove(); }} data-testid="note-delete"><Glyph n="trash" /> Delete</button>
          </>
        )}
      </div>
    </aside>
  );
}

/** What kind of the studio's file a chosen file is uploaded as (routes/files.ts checks its contents). */
function kindOf(f: File): FileKind {
  if (f.type.startsWith('image/')) return 'picture';
  if (f.type.startsWith('audio/')) return 'audio';
  if (f.type.startsWith('video/')) return 'video';
  return 'document';
}

/** What the studio's upload accepts (routes/files.ts FILE_RULES), so the picker offers only those. */
const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx,audio/mpeg,audio/mp4,audio/wav,audio/ogg,video/mp4,video/webm,video/quicktime';

const FILE_KIND: Record<string, string> = { picture: 'Picture', document: 'Document', audio: 'Recording', video: 'Video' };

function sizeOf(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * His "Attach a file" (0201). The author uploads and attaches; anybody who can
 * read the note opens its files; only the author takes one off. Taking one off
 * leaves the file in the studio — it is the note's link that goes.
 */
function NoteFiles({ note, readOnly, onChanged }: { note: Note; readOnly: boolean; onChanged: (n: Note) => void }): React.ReactElement | null {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const answer = async (r: Response | null, done: string): Promise<void> => {
    const body = r === null ? null : await r.json().catch(() => null) as { note?: Note; error?: string } | null;
    if (r === null || !r.ok || body?.note === undefined) { setSaid({ bad: true, text: body?.error ?? 'The studio could not be reached. Try again.' }); return; }
    setSaid({ bad: false, text: done });
    onChanged(body.note);
  };
  const attach = async (f: File | null): Promise<void> => {
    if (f === null) return;
    setBusy(true);
    setSaid({ bad: false, text: `Uploading ${f.name}…` });
    try {
      const up = await uploadFile(f, { kind: kindOf(f), projectId: null });
      if (!up.ok) { setSaid({ bad: true, text: up.error }); return; }
      const r = await fetch(`/api/notes/${note.id}/files`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fileId: up.file.id }) }).catch(() => null);
      await answer(r, `${f.name} attached.`);
    } finally {
      setBusy(false);
      if (input.current !== null) input.current.value = '';
    }
  };
  const open = async (f: NoteFile): Promise<void> => {
    // The window opens on the click, so the browser does not take it for a pop-up; the address follows.
    const w = window.open('', '_blank');
    const got = await fileUrl(f.id, { fresh: true });
    if ('url' in got) {
      if (w === null) window.location.href = got.url;
      else { w.opener = null; w.location.href = got.url; }
    } else {
      w?.close();
      setSaid({ bad: true, text: `${f.name} could not be opened: ${got.error}` });
    }
  };
  const remove = async (f: NoteFile): Promise<void> => {
    setBusy(true);
    try {
      const r = await fetch(`/api/notes/${note.id}/files/${f.id}`, { method: 'DELETE' }).catch(() => null);
      await answer(r, `${f.name} taken off the note.`);
    } finally {
      setBusy(false);
    }
  };
  if (readOnly && note.files.length === 0) return null;
  return (
    <>
      <label className="sv-npd-l">Files</label>
      <div className="sv-npn-c" data-testid="note-files">
        {note.files.map((f) => (
          <span key={f.id} className="sv-npc" data-testid="note-file" data-file={f.id}>
            <i className="sv-npk">{FILE_KIND[f.kind] ?? 'File'}</i>
            <button type="button" onClick={() => { void open(f); }} aria-label={`Open ${f.name}, ${sizeOf(f.byteSize)}`} data-testid="note-file-open">{f.name}</button>
            {readOnly ? null : (
              <button type="button" disabled={busy} aria-label={`Take ${f.name} off the note`} onClick={() => { void remove(f); }} data-testid="note-file-remove">
                <Glyph n="x" s={11} w={2.4} />
              </button>
            )}
          </span>
        ))}
        {readOnly ? null : (
          <>
            <input ref={input} type="file" hidden accept={ACCEPT} onChange={(e) => { void attach(e.target.files?.item(0) ?? null); }} data-testid="note-file-input" />
            <button type="button" className="sv-npb" disabled={busy || note.files.length >= 10} onClick={() => input.current?.click()} data-testid="note-attach">
              {busy ? 'Working…' : note.files.length >= 10 ? 'Ten files is the most' : 'Attach a file'}
            </button>
          </>
        )}
      </div>
      {said === null ? null : <p role="status" aria-live="polite" className={said.bad ? 'sv-np-said sv-bad' : 'sv-np-said'} data-testid="note-files-said">{said.text}</p>}
    </>
  );
}
