'use client';

/**
 * WRITE YOUR OWN SCENES, as sir's prototype draws it: a notebook of scene sheets, written on ruled paper in the pen and
 * paper you choose, with what the sheet holds listed beside it.
 *
 * CHARACTERS AND PLACES ARE THE PARSER'S (POST …/written-scenes/analyse), so this panel and a send to Scene Studio
 * cannot disagree. Clothing words, the era and the guide's answers are word lookups (lib/costume-guide.ts), and the
 * screen says so: nothing here is written by a model.
 *
 * A sheet saves as it is typed. Each is saved under its own id, so changing sheet never drops what was typed.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { uploadFile, type FileKind } from '../../lib/files';
import { answerText, clothingWords, eraOf, guideAnswer, timesOf, type GuideAnswer, type GuidePart } from '../../lib/costume-guide';
import type { FountainPreview, WrittenScene, WrittenScenesRead, WrittenSend } from '../../lib/written-scenes';

type Sheet = Pick<WrittenScene, 'id' | 'title' | 'body' | 'notes'>;
type Tab = 'found' | 'ask' | 'export';
type Save = 'saved' | 'dirty' | 'saving' | 'error';
interface Found { places: string[]; characters: { name: string; scenes: number }[] }
type SendResult =
  | { kind: 'sent'; scriptId: string; scenes: number; characters: number }
  | { kind: 'unchanged'; scriptId: string }
  | { kind: 'refused'; message: string };
interface Look { font: number; size: number; ink: number; lines: 'ruled' | 'plain' | 'grid'; paper: 'cream' | 'white' | 'yellow' }

/* His handwriting styles, by what they look like: the face itself is the browser's where this app has none of its own. */
const FONTS = ['Neat cursive', 'Marker hand', 'Friendly print', 'Round and loose', 'Quick pen', 'Scribble', 'Screenplay typewriter', 'Plain'];
const INKS = ['Blue pen', 'Black', 'Red', 'Green'];
const LOOK: Look = { font: 0, size: 22, ink: 0, lines: 'ruled', paper: 'cream' };
const SAMPLE = `INT. COSTUME TRIAL ROOM - DAY

Meera, a young costume designer in a plain cotton kurta, pins a silk sherwani on a mannequin. Rain taps on the window.

MEERA
The wedding scene is in 1950s Lucknow. He cannot look like a modern groom.

ARJUN
Then what do I wear?

MEERA
Ivory sherwani, a zari dupatta on one shoulder, and old leather mojari.

EXT. LUCKNOW STREET - NIGHT

Arjun walks through the monsoon crowd in the sherwani, soaked. A police inspector in khaki watches him.

INSPECTOR
Stop right there.`;
const QUESTIONS: { label: string; parts: GuidePart[] | null }[] = [
  { label: 'Palette for this scene', parts: ['palette'] }, { label: 'Fabrics and accessories', parts: ['fabrics', 'accessories'] },
  { label: 'Continuity risks', parts: ['continuity'] }, { label: 'Garments for each look', parts: ['garments'] }, { label: 'Whole scene plan', parts: null },
];

const titleOf = (s: Sheet): string => s.title ?? (s.body.trim().split('\n')[0]?.slice(0, 24) || 'Untitled');
const wordsIn = (t: string): number => t.match(/\S+/g)?.length ?? 0;
const when = (iso: string): string => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const escapeHtml = (t: string): string => t.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
const json = (body: unknown): RequestInit => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function errorOf(r: Response): Promise<string> {
  const b = await r.json().catch(() => null) as { error?: string } | null;
  return b?.error ?? `The studio answered ${r.status}.`;
}

interface Recognition { lang: string; continuous: boolean; start: () => void; stop: () => void; onend: (() => void) | null; onerror: (() => void) | null; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null }

export function ScenePad({ initial, openId }: { initial: WrittenScenesRead; openId?: string }): React.ReactElement {
  const archived = initial.production.archived;
  const [sheets, setSheets] = useState<Sheet[]>(initial.scenes);
  const [cur, setCur] = useState<string | null>(openId ?? initial.scenes[0]?.id ?? null);
  const [look, setLook] = useState<Look>(LOOK);
  const [tab, setTab] = useState<Tab>('found');
  const [save, setSave] = useState<Save>('saved');
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState<Found>({ places: [], characters: [] });
  const [answers, setAnswers] = useState<{ id: string; a: GuideAnswer }[]>([]);
  const [own, setOwn] = useState('');
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [preview, setPreview] = useState<FountainPreview | null>(null);
  const [sends, setSends] = useState<WrittenSend[]>(initial.sends);
  const [result, setResult] = useState<SendResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const paper = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(sheets);
  latest.current = sheets;
  const dirty = useRef(new Set<string>());
  const saving = useRef<Promise<void> | null>(null);
  const timer = useRef<number | null>(null);
  const speech = useRef<Recognition | null>(null);

  useEffect(() => {
    try { const s = window.localStorage.getItem('wys-look'); if (s !== null) setLook({ ...LOOK, ...JSON.parse(s) as Partial<Look> }); } catch { /* the look is a preference; the default stands */ }
  }, []);
  const restyle = (patch: Partial<Look>): void => {
    setLook((l) => {
      const next = { ...l, ...patch };
      try { window.localStorage.setItem('wys-look', JSON.stringify(next)); } catch { /* kept for this visit only */ }
      return next;
    });
  };

  const flush = useCallback((): Promise<void> => {
    if (saving.current !== null) return saving.current;
    const run = async (): Promise<void> => {
      let failed = false;
      while (dirty.current.size > 0 && !failed) {
        const id = dirty.current.values().next().value as string;
        dirty.current.delete(id);
        const s = latest.current.find((x) => x.id === id);
        if (s === undefined) continue;
        setSave('saving');
        const r = await fetch(`/api/written-scene/${id}/sheet`, { method: 'PUT', ...json({ title: s.title ?? '', body: s.body, notes: s.notes ?? '' }) }).catch(() => null);
        if (r?.ok !== true) {
          failed = true;
          dirty.current.add(id);
          setSave('error');
          setNote(r === null ? 'The studio could not be reached. Your words are still here; they save when it answers.' : await errorOf(r));
        }
      }
      if (!failed) setSave('saved');
    };
    saving.current = run().finally(() => { saving.current = null; });
    return saving.current;
  }, []);
  const change = useCallback((id: string, patch: Partial<Sheet>): void => {
    setSheets((all) => { const next = all.map((s) => (s.id === id ? { ...s, ...patch } : s)); latest.current = next; return next; });
    dirty.current.add(id);
    setSave('dirty');
    setResult(null);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 600);
  }, [flush]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); speech.current?.stop(); }, []);

  const sheet = sheets.find((s) => s.id === cur) ?? null;
  const body = sheet?.body ?? '';

  useEffect(() => {
    let off = false;
    const t = window.setTimeout(() => {
      void fetch('/api/written-scenes/analyse', { method: 'POST', ...json({ text: body }) })
        .then((r) => (r.ok ? r.json() as Promise<Found> : null)).then((f) => { if (!off && f !== null) setFound(f); }).catch(() => undefined);
    }, 500);
    return () => { off = true; window.clearTimeout(t); };
  }, [body, cur]);

  const chosen = sheets.filter((s) => !left.has(s.id)).map((s) => s.id);
  const order = chosen.join(',');
  const readPreview = useCallback(async (): Promise<void> => {
    if (order === '') { setPreview({ text: '', filename: '', scenes: 0, problems: [] }); return; }
    const r = await fetch(`/api/written-scenes/fountain?ids=${order}`, { cache: 'no-store' }).catch(() => null);
    setPreview(r?.ok === true ? await r.json() as FountainPreview : null);
  }, [order]);
  useEffect(() => { if (tab === 'export' && save === 'saved') void readPreview(); }, [tab, save, readPreview]);

  const create = async (req: Record<string, string>, fill?: Partial<Sheet>): Promise<void> => {
    setNote(null);
    await flush();
    const r = await fetch('/api/written-scenes', { method: 'POST', ...json(req) }).catch(() => null);
    if (r?.ok !== true) { setNote(r === null ? 'The studio could not be reached.' : await errorOf(r)); return; }
    const s = await r.json() as WrittenScene;
    const at = req['after'] ?? req['copyOf'];
    setSheets((all) => { const i = all.findIndex((x) => x.id === at); const next = [...all]; next.splice(i < 0 ? next.length : i + 1, 0, s); latest.current = next; return next; });
    setCur(s.id);
    if (fill !== undefined) change(s.id, fill);
    window.setTimeout(() => paper.current?.focus(), 0);
  };
  const add = (fill?: Partial<Sheet>): void => { const last = sheets[sheets.length - 1]; void create(last === undefined ? {} : { after: last.id }, fill); };
  const remove = async (s: Sheet): Promise<void> => {
    if (!window.confirm(`Delete the sheet “${titleOf(s)}”? Its words go with it.`)) return;
    dirty.current.delete(s.id);
    await flush();
    const r = await fetch(`/api/written-scene/${s.id}`, { method: 'DELETE' }).catch(() => null);
    if (r?.ok !== true) { setNote(r === null ? 'The studio could not be reached.' : await errorOf(r)); return; }
    setSheets((all) => { const next = all.filter((x) => x.id !== s.id); latest.current = next; if (cur === s.id) setCur(next[0]?.id ?? null); return next; });
  };
  const move = async (id: string, by: -1 | 1): Promise<void> => {
    const i = sheets.findIndex((s) => s.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= sheets.length) return;
    const next = [...sheets];
    const [m] = next.splice(i, 1);
    if (m === undefined) return;
    next.splice(j, 0, m);
    const r = await fetch('/api/written-scenes/order', { method: 'PUT', ...json({ ids: next.map((s) => s.id) }) }).catch(() => null);
    if (r?.ok !== true) { setNote(r === null ? 'The studio could not be reached.' : await errorOf(r)); return; }
    latest.current = next;
    setSheets(next);
  };

  /* Typed through the browser's own editing command, so Undo takes it back. */
  const insert = (text: string): void => {
    const el = paper.current;
    if (el === null || archived) return;
    el.focus();
    const before = el.value.slice(0, el.selectionStart);
    document.execCommand('insertText', false, `${before === '' || before.endsWith('\n') ? '' : '\n'}${text}`);
  };
  const dictate = (): void => {
    if (listening) { speech.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (Speech === undefined) { setNote('Dictation is not available in this browser.'); return; }
    const r = new Speech();
    r.lang = 'en-IN';
    r.continuous = true;
    r.onresult = (e) => {
      let said = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) { const x = e.results[i]; if (x?.isFinal === true) said += x[0].transcript; }
      const text = said.replace(/\s*\bnew paragraph\b[.,]?\s*/gi, '\n\n').replace(/\s*\bnew line\b[.,]?\s*/gi, '\n');
      const el = paper.current;
      if (text.trim() === '' && !text.includes('\n')) return;
      if (el === null) return;
      el.focus();
      const before = el.value.slice(0, el.selectionStart);
      document.execCommand('insertText', false, `${before !== '' && !/\s$/.test(before) && !/^\s/.test(text) ? ' ' : ''}${text}`);
    };
    r.onerror = () => { setNote('Could not hear you. Check the microphone permission.'); };
    r.onend = () => { setListening(false); };
    speech.current = r;
    try { r.start(); setListening(true); } catch { setNote('Dictation could not start.'); }
  };

  /* A research reference is kept as a line in the sheet's notes; an attached file also goes to the studio's files. */
  const addNote = (line: string): void => {
    const s = latest.current.find((x) => x.id === cur);
    if (s !== undefined) change(s.id, { notes: [s.notes ?? '', line].filter((t) => t !== '').join('\n') });
  };
  const attach = async (file: File): Promise<void> => {
    const kind: FileKind = file.type.startsWith('image/') ? 'picture' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'document';
    setNote(`Attaching ${file.name}…`);
    const up = await uploadFile(file, { kind, projectId: initial.production.id });
    if (!up.ok) { setNote(up.error); return; }
    addNote(`Reference file: ${file.name}`);
    setNote(`Attached ${file.name}. It is in your files and named in this scene’s notes.`);
  };

  const ask = (question: string, parts: GuidePart[] | null, extra = ''): void => {
    const a = guideAnswer(question, `${body} ${extra}`, parts);
    setAnswers((all) => [{ id: crypto.randomUUID(), a }, ...all].slice(0, 6));
    setTab('ask');
  };
  const keep = (a: GuideAnswer): void => {
    if (sheet === null) return;
    change(sheet.id, { notes: [sheet.notes ?? '', answerText(a)].filter((t) => t !== '').join('\n\n') });
    setNote('Added to the scene’s notes.');
  };

  const pages = (): string => sheets.filter((s) => !left.has(s.id))
    .map((s) => `${titleOf(s).toUpperCase()}\n\n${s.body}${(s.notes ?? '') === '' ? '' : `\n\nCOSTUME NOTES\n${s.notes ?? ''}`}`).join('\n\n\n');
  const download = (name: string, type: string, text: string): void => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const html = (): string => `<!doctype html><meta charset="utf-8"><title>Written scenes</title><body style="font-family:'Courier Prime',Courier,monospace;white-space:pre-wrap;margin:40px">${escapeHtml(pages())}</body>`;
  const print = (): void => {
    const w = window.open('', '_blank');
    if (w === null) { setNote('Allow pop-ups to make the PDF.'); return; }
    w.document.write(html());
    w.document.close();
    w.print();
  };
  const send = async (): Promise<void> => {
    setBusy(true); setResult(null);
    await flush();
    const r = await fetch('/api/written-scenes/send', { method: 'POST', ...json(chosen.length === sheets.length ? {} : { ids: chosen }) }).catch(() => null);
    const b = r === null ? null : await r.json().catch(() => null) as { error?: string; unchanged?: boolean; scriptId?: string; parsed?: { scenes: number; characters: number }; sends?: WrittenSend[] } | null;
    setBusy(false);
    if (r?.ok !== true || b === null || b.scriptId === undefined) {
      setResult({ kind: 'refused', message: b?.error ?? (r === null ? 'The studio could not be reached. Nothing was sent.' : `The studio answered ${r.status}.`) });
      void readPreview();
      return;
    }
    if (b.sends !== undefined) setSends(b.sends);
    setResult(b.unchanged === true ? { kind: 'unchanged', scriptId: b.scriptId } : { kind: 'sent', scriptId: b.scriptId, scenes: b.parsed?.scenes ?? 0, characters: b.parsed?.characters ?? 0 });
  };

  const needs = clothingWords(body);
  const era = eraOf(body);
  const times = timesOf(found.places);
  const lineHeight = Math.round(look.size * 1.45);
  const chips = (items: React.ReactNode[], empty: string): React.ReactNode => (items.length === 0 ? <p className="nbk-empty">{empty}</p> : <div className="nbk-chips">{items}</div>);
  const box = (label: string, n: number, inner: React.ReactNode, help: string, open = false): React.ReactElement => (
    <details className="nbk-acc" open={open}><summary><span>{label}</span><em>{n}</em></summary><div className="nbk-ab">{inner}<p className="nbk-hp">{help}</p></div></details>
  );

  return (
    <div className="nbk" data-testid="ws-list">
      <div className="nbk-tb">
        <div className="nbk-tg">
          <select aria-label="Handwriting style" className="nbk-fsel" value={look.font} onChange={(e) => restyle({ font: Number(e.target.value) })}>
            {FONTS.map((f, i) => <option key={f} value={i}>{f}</option>)}
          </select>
          <div className="nbk-sz">
            <button type="button" aria-label="Smaller" onClick={() => restyle({ size: Math.max(14, look.size - 2) })}>−</button><b>{look.size}</b>
            <button type="button" aria-label="Larger" onClick={() => restyle({ size: Math.min(40, look.size + 2) })}>+</button>
          </div>
        </div>
        <div className="nbk-tg" role="group" aria-label="Ink colour">
          {INKS.map((k, i) => <button key={k} type="button" className={`nbk-ink nbk-ink-${i}${look.ink === i ? ' nbk-on' : ''}`} aria-label={k} aria-pressed={look.ink === i} onClick={() => restyle({ ink: i })} />)}
        </div>
        <div className="nbk-tg">
          <span className="nbk-pill">{(['ruled', 'plain', 'grid'] as const).map((l) => <button key={l} type="button" className={look.lines === l ? 'nbk-on' : ''} aria-pressed={look.lines === l} onClick={() => restyle({ lines: l })}>{l[0]?.toUpperCase()}{l.slice(1)}</button>)}</span>
          <span className="nbk-pill">{(['cream', 'white', 'yellow'] as const).map((p) => <button key={p} type="button" className={look.paper === p ? 'nbk-on' : ''} aria-pressed={look.paper === p} onClick={() => restyle({ paper: p })}>{p[0]?.toUpperCase()}{p.slice(1)}</button>)}</span>
        </div>
        <div className="nbk-tg">
          <button type="button" className="nbk-b" onClick={() => insert('INT. ')} disabled={sheet === null || archived}>INT.</button>
          <button type="button" className="nbk-b" onClick={() => insert('EXT. ')} disabled={sheet === null || archived}>EXT.</button>
          <button type="button" className="nbk-b" aria-label="Undo" onClick={() => { paper.current?.focus(); document.execCommand('undo'); }}>↶</button>
          <button type="button" className="nbk-b" aria-label="Redo" onClick={() => { paper.current?.focus(); document.execCommand('redo'); }}>↷</button>
        </div>
        <span className="nbk-sp" />
        <span className="nbk-sv" role="status" data-testid="ws-save" data-state={save}>
          {archived ? 'This production is archived — read-only.' : save === 'saved' ? 'Saved' : save === 'saving' ? 'Saving…' : save === 'dirty' ? 'Not saved yet…' : 'Not saved'}
        </span>
        <button type="button" className="nbk-pri" onClick={() => setTab('export')} data-testid="ws-tab-export">Save…</button>
      </div>
      {note === null ? null : <p className="nbk-note" role="alert">{note}</p>}

      <div className="nbk-bd">
        <div className="nbk-rail">
          <span className="nbk-lab">Scene sheets</span>
          {sheets.map((s, i) => (
            <div key={s.id} className={`nbk-sh${s.id === cur ? ' nbk-on' : ''}`} data-testid="ws-scene" data-scene={s.id}>
              <button type="button" className="nbk-open" aria-current={s.id === cur} onClick={() => setCur(s.id)}><b>{i + 1}</b><span>{titleOf(s)}</span></button>
              {archived || s.id !== cur ? null : (
                <div className="nbk-tools">
                  <button type="button" aria-label="Move this sheet up" disabled={i === 0} onClick={() => { void move(s.id, -1); }} data-testid="ws-up">↑</button>
                  <button type="button" aria-label="Move this sheet down" disabled={i === sheets.length - 1} onClick={() => { void move(s.id, 1); }} data-testid="ws-down">↓</button>
                  <button type="button" aria-label="Duplicate this sheet" onClick={() => { void create({ copyOf: s.id }); }} data-testid="ws-duplicate">⧉</button>
                  <button type="button" aria-label="Delete this sheet" onClick={() => { void remove(s); }} data-testid="ws-remove">×</button>
                </div>
              )}
            </div>
          ))}
          <button type="button" className="nbk-b" onClick={() => add()} disabled={archived} data-testid="ws-new">+ New sheet</button>
          <button type="button" className="nbk-b" onClick={() => add({ title: 'Trial room and street', body: SAMPLE })} disabled={archived} data-testid="ws-sample">Try a sample</button>
        </div>

        <div className="nbk-mid">
          <div className="nbk-stage">
            <div className={`nbk-pad nbk-${look.lines} nbk-paper-${look.paper}`}>
              <div className="nbk-spiral" aria-hidden="true" />
              {sheet === null ? <p className="nbk-none" data-testid="ws-empty">Nothing written yet. Add a sheet, or try the sample.</p> : <>
                <div className="nbk-h">
                  <input aria-label="Scene title" placeholder="Scene title" maxLength={60} value={sheet.title ?? ''} disabled={archived} onChange={(e) => change(sheet.id, { title: e.target.value === '' ? null : e.target.value })} data-testid="ws-title" />
                  <small>{wordsIn(body)} words · page {sheets.indexOf(sheet) + 1} of {sheets.length}</small>
                </div>
                <textarea
                  ref={paper} aria-label="Scene sheet" className={`nbk-text nbk-font-${look.font} nbk-pen-${look.ink}`} style={{ fontSize: look.size, lineHeight: `${lineHeight}px`, ['--nbk-lh' as string]: `${lineHeight}px` }}
                  placeholder={'Start writing your scene here.\n\nTip: type INT. or EXT. for a place, CAPITALS for a character, then their lines.'}
                  maxLength={40000} value={body} disabled={archived} onChange={(e) => change(sheet.id, { body: e.target.value })} data-testid="ws-paper" />
              </>}
            </div>
            <p className="nbk-hint">Select words in the sheet, then “Research selected words”.</p>
          </div>
          <div className="nbk-dict">
            <button type="button" className={`nbk-mic${listening ? ' nbk-rec' : ''}`} onClick={dictate} disabled={sheet === null || archived} data-testid="ws-dictate">{listening ? 'Stop' : '🎙 Dictate'}</button>
            <div>
              <b>{listening ? 'Listening… speak now' : 'Tap Dictate and speak. Words go in where your cursor is.'}</b>
              <small>Say “new line” or “new paragraph” to move down. Your browser’s own speech service writes the words.</small>
            </div>
            <div className="nbk-refs">
              <span className="nbk-lab">Research references</span>
              <label className="nbk-b">📎 Attach<input type="file" hidden disabled={sheet === null || archived} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void attach(f); }} data-testid="ws-attach" /></label>
              <input aria-label="Paste a YouTube link" placeholder="Paste a YouTube link" disabled={sheet === null || archived} data-testid="ws-link" onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                const v = e.currentTarget.value.trim();
                if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\/\S+$/.test(v)) { setNote('Paste a full YouTube link.'); return; }
                addNote(`Reference link: ${v}`);
                e.currentTarget.value = '';
                setNote('The link is in this scene’s notes.');
              }} />
            </div>
          </div>
        </div>

        <aside className="nbk-ai" aria-label="Costume research">
          <h3>Costume research</h3>
          <div className="nbk-tabs" role="group" aria-label="Panel">
            {([['found', 'Found'], ['ask', 'Ask'], ['export', 'Export']] as const).map(([k, label]) => <button key={k} type="button" className={tab === k ? 'nbk-on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)} data-testid={`ws-panel-${k}`}>{label}</button>)}
          </div>
          {tab === 'found' ? (
            <>
              <div className="nbk-stat">
                <div><b data-testid="ws-n-characters">{found.characters.length}</b><span>Characters</span></div>
                <div><b data-testid="ws-n-places">{found.places.length}</b><span>Places</span></div>
                <div><b>{wordsIn(body)}</b><span>Words</span></div>
              </div>
              {box('Characters', found.characters.length, chips(found.characters.map((c) => <button key={c.name} type="button" className="nbk-chip" onClick={() => ask(`Costume for ${c.name}`, null)} data-testid="ws-char" data-name={c.name}>{c.name}<em>×{c.scenes}</em></button>), 'Nothing yet'), 'Everyone who speaks, as the parser reads the sheet. Tap a name for costume ideas.', true)}
              {box('Places', found.places.length, chips(found.places.map((p) => <span key={p} className="nbk-chip" data-testid="ws-place">{p}</span>), 'Start a line with INT. or EXT.'), 'The scene headings the parser reads.')}
              {box('Clothing words', needs.length, chips(needs.map((n) => <span key={n.word} className="nbk-chip">{n.word}<em>×{n.count}</em></span>), 'Nothing yet'), 'Costume words found in your text, such as kurta, uniform or wedding.')}
              {box('Era and time', (era === null ? 0 : 1) + times.length, chips([...(era === null ? [] : [<span key="era" className="nbk-chip">Era: {era}</span>]), ...times.map((t) => <span key={t} className="nbk-chip">{t}</span>)], 'Not clear yet'), 'Period and time of day.')}
              <button type="button" className="nbk-pri nbk-wide" onClick={() => ask('Whole scene plan', null)} disabled={sheet === null} data-testid="ws-research">Look up this scene</button>
            </>
          ) : tab === 'ask' ? (
            <>
              <p className="nbk-hp">Answers come from the built-in costume guide, matched to the words in your sheet. No AI writes them.</p>
              <div className="nbk-chips">
                {QUESTIONS.map((q) => <button key={q.label} type="button" className="nbk-chip" onClick={() => ask(q.label, q.parts)} data-testid="ws-quick">{q.label}</button>)}
                <button type="button" className="nbk-chip" onClick={() => { const el = paper.current; const t = el === null ? '' : el.value.slice(el.selectionStart, el.selectionEnd); if (t.trim() === '') setNote('Select some words in the sheet first.'); else setAnswers((all) => [{ id: crypto.randomUUID(), a: guideAnswer(t.slice(0, 60), t, null) }, ...all].slice(0, 6)); }}>Research selected words</button>
              </div>
              <form className="nbk-own" onSubmit={(e) => { e.preventDefault(); if (own.trim() !== '') { ask(own.trim(), null, own); setOwn(''); } }}>
                <input aria-label="Your own question" placeholder="Or ask your own question" value={own} maxLength={200} onChange={(e) => setOwn(e.target.value)} data-testid="ws-own" />
                <button type="submit" className="nbk-b">Look up</button>
              </form>
              {answers.length === 0 ? <p className="nbk-empty">No answers yet. Tap a question above.</p> : answers.map(({ id, a }) => (
                <div key={id} className="nbk-card" data-testid="ws-answer">
                  <h4>{a.question}</h4>
                  <small>Costume guide · {a.names.length === 0 ? 'nothing in it matches these words' : a.names.join(' + ')}</small>
                  {a.names.length === 0 ? <p>Name a period, a place or an occasion, such as Mughal, police, wedding or rain.</p> : <dl>
                    {a.garments.length === 0 ? null : <><dt>Garments</dt><dd>{a.garments.join('. ')}.</dd></>}
                    {a.fabrics.length === 0 ? null : <><dt>Fabrics</dt><dd>{a.fabrics.join(', ')}</dd></>}
                    {a.palette.length === 0 ? null : <><dt>Palette</dt><dd>{a.palette.map((c) => <span key={c} className="nbk-sw" style={{ background: c }} title={c} />)}</dd></>}
                    {a.accessories.length === 0 ? null : <><dt>Accessories</dt><dd>{a.accessories.join(', ')}</dd></>}
                    {a.continuity.length === 0 ? null : <><dt>Continuity</dt><dd>{a.continuity.join('. ')}.</dd></>}
                  </dl>}
                  {a.names.length === 0 ? null : <div className="nbk-row">
                    <button type="button" className="nbk-b" onClick={() => keep(a)} disabled={sheet === null || archived} data-testid="ws-keep">Add to notes</button>
                    <button type="button" className="nbk-b" onClick={() => { void navigator.clipboard.writeText(answerText(a)).then(() => setNote('Copied.'), () => setNote('Copy is blocked here.')); }}>Copy</button>
                  </div>}
                </div>
              ))}
              {sheet === null ? null : <label className="nbk-notes"><span className="nbk-lab">Scene costume notes</span><textarea value={sheet.notes ?? ''} maxLength={8000} disabled={archived} placeholder="Answers you add appear here. You can also type your own notes." onChange={(e) => change(sheet.id, { notes: e.target.value === '' ? null : e.target.value })} data-testid="ws-notes" /></label>}
            </>
          ) : (
            <>
              <div className="nbk-out">
                <button type="button" onClick={print} disabled={chosen.length === 0}><b>Download PDF</b><small>Your scenes on a clean page, with costume notes. Choose “Save as PDF” in the print window.</small></button>
                <button type="button" onClick={() => download('written-scenes.doc', 'application/msword', html())} disabled={chosen.length === 0}><b>Download Word</b><small>Opens in Word or Google Docs.</small></button>
                <button type="button" onClick={() => download('written-scenes.txt', 'text/plain', pages())} disabled={chosen.length === 0} data-testid="ws-download-text"><b>Download text</b><small>Plain text.</small></button>
              </div>
              <span className="nbk-lab">Send to Scene Studio</span>
              <p className="nbk-hp">The chosen sheets go as a new draft. The parser reads it like an uploaded script; nothing already there is changed.</p>
              {sheets.map((s) => (
                <label key={s.id} className="nbk-inc"><input type="checkbox" checked={!left.has(s.id)} onChange={() => setLeft((old) => { const next = new Set(old); if (!next.delete(s.id)) next.add(s.id); return next; })} data-testid="ws-include" data-scene={s.id} />{titleOf(s)}</label>
              ))}
              {(preview?.problems ?? []).map((p) => (p.sceneId === ''
                ? <p key={p.message} className="nbk-problem" data-testid="ws-problem" data-scene="">{p.message}</p>
                : <button key={`${p.sceneId}:${p.message}`} type="button" className="nbk-problem" onClick={() => setCur(p.sceneId)} data-testid="ws-problem" data-scene={p.sceneId}>{p.message}</button>))}
              <button type="button" className="nbk-pri nbk-wide" disabled={archived || busy || save !== 'saved' || chosen.length === 0 || preview === null || preview.problems.length > 0} onClick={() => { void send(); }} data-testid="ws-send-button">{busy ? 'Sending…' : 'Send to Scene Studio'}</button>
              {result === null ? null : (
                <div className="nbk-card" role="status" data-testid="ws-send-result" data-result={result.kind} data-script={result.kind === 'refused' ? '' : result.scriptId}>
                  {result.kind === 'refused' ? <p>{result.message}</p> : <>
                    <p>{result.kind === 'sent' ? `Sent: the parser read ${result.scenes} scene${result.scenes === 1 ? '' : 's'} and ${result.characters} character${result.characters === 1 ? '' : 's'}.` : 'These words are already a draft in this production; nothing was added.'}</p>
                    <Link href={`/scene?script=${result.scriptId}`} data-testid="ws-open-draft">Open in Scene Studio</Link>
                  </>}
                </div>
              )}
              {preview === null || preview.text === '' ? null : <details className="nbk-acc"><summary><span>The file it sends</span></summary><pre tabIndex={0} data-testid="ws-fountain">{preview.text}</pre></details>}
              <span className="nbk-lab">Sent before</span>
              {sends.length === 0 ? <p className="nbk-empty">Nothing sent yet.</p> : <ul className="nbk-sent">{sends.map((s) => (
                <li key={s.id} data-testid="ws-sent" data-script={s.scriptId ?? ''}>{s.scriptId === null ? <span>{s.filename} (draft deleted)</span> : <Link href={`/scene?script=${s.scriptId}`}>{s.filename}</Link>}<small>{when(s.at)}</small></li>
              ))}</ul>}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
