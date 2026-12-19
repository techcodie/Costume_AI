'use client';

/**
 * AN ASSIGNMENT'S WORK, AS PREVIEW36 DRAWS IT (renderAssign and its later
 * layer, design 16490–16521 and 16933–16977): the student's DRAFT on the left,
 * typed as screenplay lines; SCENES on the right, from "Parse the scenes"; and
 * a scene opened to plan each character's costume by hand.
 *
 * What preview36 fakes, this does for real:
 *
 *   - the draft is saved for the class (0139), not kept in the browser;
 *   - "Parse the scenes" is the product's screenplay parser on the server —
 *     the same deterministic reader every uploaded script goes through — so
 *     the scenes, any number the draft prints, and who SPEAKS come from it.
 *     Nobody is inferred present from the action (parser-design.md §7);
 *   - an uploaded .txt is styled line by line by that parser too;
 *   - a scene with no printed number is labelled `#n`, the app's mark for "our
 *     count, not the production's", everywhere the label is read or spoken.
 *
 * A plan is keyed by the scene's slug identity, so rewriting a scene's action
 * and parsing again keeps its plan. Row keys are minted ids, never the text
 * being typed (CLAUDE.md, the palette-editor shape).
 */
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Monogram } from './Monogram';
import { TOAST_EVENT } from './Toast';
import { NO_NUMBER } from '../lib/format';

export const LINE_TYPES = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition'] as const;
export type LineType = (typeof LINE_TYPES)[number];
const LINE_LABEL: Record<LineType, string> = {
  scene: 'Scene heading', action: 'Action', character: 'Character', parenthetical: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition',
};
/* preview36's Enter rule (design 16952): the style the next line most likely has. */
const NEXT_OF: Record<LineType, LineType> = {
  scene: 'action', action: 'action', character: 'dialogue', parenthetical: 'dialogue', dialogue: 'action', transition: 'scene',
};

export interface DraftScene {
  key: string; number: string | null; heading: string; text: string; characters: string[];
  /** The scene's lines after its heading, styled as the parser classified them; absent on a parse made before they were kept. */
  lines?: { type: LineType; text: string }[];
}
export interface CharacterPlan { character: string; added: boolean; changes: number; garments: string | null; idea: string | null }
export interface DraftRead {
  draft: { lines: { type: LineType; text: string }[]; scenes: DraftScene[] | null; parsedAt: string | null; parserVersion: string | null; updatedAt: string | null } | null;
  plans: Record<string, { plan: string | null; characters: CharacterPlan[] }>;
  locked: boolean;
}
interface Row { id: string; type: LineType; text: string }

const toast = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };
const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;
const mint = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `r${Math.random().toString(36).slice(2)}`);
const toRows = (lines: readonly { type: LineType; text: string }[]): Row[] => lines.map((l) => ({ id: mint(), type: l.type, text: l.text }));
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * A scene's label as the user reads it, by the frame's scheme (lib/scene-frame.ts
 * `frameLabel`): the printed number; our count marked `#` on a draft that prints
 * none; NO_NUMBER for a scene left unnumbered in a draft that numbers the rest,
 * where `#N` would read as a printed number and could equal one.
 * `draftNumbersScenes` is the WHOLE draft's fact: `numbersAnyDraftScene(scenes)`.
 */
export function sceneLabel(scene: DraftScene, position: number, draftNumbersScenes: boolean): string {
  if (scene.number !== null && scene.number !== '') return `Sc ${scene.number}`;
  return draftNumbersScenes ? NO_NUMBER : `#${position + 1}`;
}

/** Does the draft print a number for any scene? Pass EVERY scene of the parse, never a subset. */
export function numbersAnyDraftScene(scenes: readonly DraftScene[]): boolean {
  return scenes.some((s) => s.number !== null && s.number !== '');
}

/** Who a scene's plan covers: the parser's speakers, then those the student added. */
export function sceneCharacters(scene: DraftScene, plan: { characters: CharacterPlan[] } | undefined): string[] {
  const added = (plan?.characters ?? []).filter((c) => c.added && !scene.characters.includes(c.character)).map((c) => c.character);
  return [...scene.characters, ...added];
}

const isPlanned = (c: CharacterPlan | undefined): boolean => c !== undefined && (c.idea !== null || c.garments !== null);

/* ── the draft: a page of screenplay lines ─────────────────────────────── */

function DraftEditor({ rows, onChange, readOnly, status, title, onImport }: {
  rows: Row[]; onChange: (rows: Row[]) => void; readOnly: boolean; status: 'saved' | 'saving' | 'error' | 'idle'; title: string;
  onImport: (file: File) => void;
}): React.ReactElement {
  const page = useRef<HTMLDivElement>(null);
  const focus = useRef<{ id: string; caret: number } | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  /* A move between lines changes nothing in the draft, so it asks for focus without a save. */
  const [moved, setMoved] = useState(0);
  const words = useMemo(() => rows.reduce((n, r) => n + (r.text.match(/\S+/g)?.length ?? 0), 0), [rows]);

  // Each line grows with its text; then the line asked for gets the caret.
  useLayoutEffect(() => {
    for (const el of page.current?.querySelectorAll<HTMLTextAreaElement>('textarea') ?? []) {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
    const want = focus.current;
    if (want === null) return;
    focus.current = null;
    const el = page.current?.querySelector<HTMLTextAreaElement>(`textarea[data-line="${want.id}"]`);
    if (el === null || el === undefined) return;
    el.focus();
    const at = Math.min(want.caret, el.value.length);
    el.setSelectionRange(at, at);
  }, [rows, moved]);

  const set = (id: string, patch: Partial<Row>): void => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const at = (id: string): number => rows.findIndex((r) => r.id === id);

  const onKey = (row: Row, e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    const el = e.currentTarget;
    const i = at(row.id);
    if (e.key === 'Tab') {
      e.preventDefault();
      const k = LINE_TYPES.indexOf(row.type);
      const step = e.shiftKey ? LINE_TYPES.length - 1 : 1;
      set(row.id, { type: LINE_TYPES[(k + step) % LINE_TYPES.length] as LineType });
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const cut = el.selectionStart;
      const next: Row = { id: mint(), type: NEXT_OF[row.type], text: row.text.slice(cut) };
      const copy = [...rows];
      copy.splice(i, 1, { ...row, text: row.text.slice(0, cut) }, next);
      focus.current = { id: next.id, caret: 0 };
      onChange(copy);
      return;
    }
    if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && i > 0) {
      e.preventDefault();
      const prev = rows[i - 1] as Row;
      const copy = [...rows];
      copy.splice(i - 1, 2, { ...prev, text: prev.text + row.text });
      focus.current = { id: prev.id, caret: prev.text.length };
      onChange(copy);
      return;
    }
    if (e.key === 'ArrowUp' && el.selectionStart === 0 && i > 0) {
      e.preventDefault();
      const prev = rows[i - 1] as Row;
      focus.current = { id: prev.id, caret: prev.text.length };
      setMoved((m) => m + 1);
      return;
    }
    if (e.key === 'ArrowDown' && el.selectionEnd === el.value.length && i < rows.length - 1) {
      e.preventDefault();
      focus.current = { id: (rows[i + 1] as Row).id, caret: 0 };
      setMoved((m) => m + 1);
    }
  };

  const currentRow = rows.find((r) => r.id === current) ?? null;
  const download = (): void => {
    const text = rows.map((r) => (r.type === 'scene' || r.type === 'character' || r.type === 'transition' ? r.text.toUpperCase() : r.text))
      .filter((t) => t.trim() !== '').join('\n');
    const a = document.createElement('a');
    a.download = `${title.replace(/[^\w]+/g, '_') || 'draft'}.txt`;
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="studoc" data-testid="draft-editor" data-readonly={readOnly ? 'true' : 'false'}>
      <div className="studoc__bar" role="toolbar" aria-label="Draft">
        <label className="studoc__style">
          <span className="studoc__sr">Line style</span>
          <select
            className="pid__select" data-testid="draft-line-style" disabled={readOnly || currentRow === null}
            value={currentRow?.type ?? 'action'}
            onChange={(e) => {
              if (currentRow === null) return;
              focus.current = { id: currentRow.id, caret: currentRow.text.length };
              set(currentRow.id, { type: e.target.value as LineType });
            }}
          >
            {LINE_TYPES.map((t) => <option key={t} value={t}>{LINE_LABEL[t]}</option>)}
          </select>
        </label>
        <span className="studoc__stat" data-testid="draft-words">{plural(words, 'word')}</span>
        <span className="studoc__saved" data-testid="draft-saved" data-state={status}>
          {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : ''}
        </span>
      </div>
      <div className="studoc__scroll">
        <div className="studoc__page" ref={page}>
          {rows.map((r, i) => (
            <textarea
              key={r.id}
              className={`studoc__line studoc__line--${r.type}`}
              data-line={r.id}
              data-testid="draft-line"
              data-type={r.type}
              rows={1}
              value={r.text}
              readOnly={readOnly}
              spellCheck
              aria-label={`${LINE_LABEL[r.type]}, line ${i + 1}`}
              placeholder={rows.length === 1 && r.text === '' ? 'INT. LOCATION - DAY' : undefined}
              onFocus={() => setCurrent(r.id)}
              onChange={(e) => set(r.id, { text: e.target.value })}
              onKeyDown={(e) => { if (!readOnly) onKey(r, e); }}
            />
          ))}
        </div>
      </div>
      <div className="studoc__foot">
        {readOnly ? null : (
          <label className="button button--ghost button--sm studoc__upload">
            ⇧ Upload script (.txt)
            <input type="file" accept=".txt,.fountain,text/plain" data-testid="draft-upload" hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) onImport(f); }} />
          </label>
        )}
        <button type="button" className="button button--ghost button--sm" data-testid="draft-download" onClick={download}>⬇ Download .txt</button>
        {readOnly ? null : <span className="stu__mini">Tab changes the line style · Enter starts the next line</span>}
      </div>
    </div>
  );
}

/* ── the scenes, as parsed ─────────────────────────────────────────────── */

function ScenesPanel({ read, onParse, parsing, readOnly, sceneHref }: {
  read: DraftRead; onParse: () => void; parsing: boolean; readOnly: boolean; sceneHref: (key: string) => string;
}): React.ReactElement {
  const scenes = read.draft?.scenes ?? null;
  const stale = read.draft?.parsedAt != null && read.draft.updatedAt != null && read.draft.updatedAt > read.draft.parsedAt;
  const speakers = scenes === null ? 0 : new Set(scenes.flatMap((s) => s.characters)).size;
  return (
    <section className="stu__panel stu__panel--scenes" data-testid="draft-scenes">
      <div className="stu__panel-head">
        <h3 className="stu__panel-title">Scenes</h3>
        {readOnly ? null : (
          <button type="button" className="button button--primary button--sm" data-testid="draft-parse" disabled={parsing || read.locked} onClick={onParse}>
            {parsing ? 'Parsing…' : '⇢ Parse the scenes'}
          </button>
        )}
      </div>
      {scenes === null ? (
        <div className="stu__empty" data-testid="draft-scenes-empty">
          <b>Not parsed yet</b>
          {readOnly ? 'The student has not parsed this draft.' : 'Click “Parse the scenes” — your draft on the left is split into scenes and who speaks in each.'}
        </div>
      ) : scenes.length === 0 ? (
        <div className="stu__empty" data-testid="draft-scenes-none">
          <b>No scene headings yet</b>
          Mark a line as a Scene heading — INT. or EXT., a place and a time — and parse again.
        </div>
      ) : (
        <>
          <p className="stu__mini" data-testid="draft-scenes-count">
            {plural(scenes.length, 'scene')} · {plural(speakers, 'speaking character')}. Open a scene to plan the costumes.
          </p>
          {stale ? <p className="stu__mini stu__mini--warn" data-testid="draft-stale">The draft has changed since this parse — parse again to see it here.</p> : null}
          <ul className="stu__grid stu__grid--tight">
            {scenes.map((s, i) => {
              const plan = read.plans[s.key];
              const who = sceneCharacters(s, plan);
              const planned = who.filter((c) => isPlanned(plan?.characters.find((p) => p.character === c))).length;
              const label = sceneLabel(s, i, numbersAnyDraftScene(scenes));
              return (
                <li key={s.key}>
                  <Link href={sceneHref(s.key)} className="stu__card stu__card--scene" data-testid="draft-scene" data-scene={s.key}
                    aria-label={`${label} — ${s.heading}`}>
                    <span className="stu__badge" data-testid="draft-scene-label">{label}</span>
                    <strong className="stu__card-title">{s.heading}</strong>
                    <span className="stu__chips">
                      {who.length === 0 ? <span className="stu__chip stu__chip--quiet">No one speaks</span>
                        : who.map((c) => <span key={c} className="stu__chip">{c}</span>)}
                    </span>
                    <span className="stu__metrics">
                      <span>Characters<b>{who.length}</b></span>
                      <span>Planned<b data-testid="draft-scene-planned">{planned}/{who.length}</b></span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/* ── the draft and its scenes, side by side ────────────────────────────── */

export function AssignmentWork({ assignmentId, title, brief, read, setRead, readOnly, sceneHref, onStarted }: {
  assignmentId: string; title: string; brief: string | null; read: DraftRead; setRead: (r: DraftRead) => void;
  readOnly: boolean; sceneHref: (key: string) => string; onStarted: () => void;
}): React.ReactElement {
  const [rows, setRows] = useState<Row[]>(() => {
    const lines = read.draft?.lines ?? [];
    return lines.length === 0 ? [{ id: mint(), type: 'scene', text: '' }] : toRows(lines);
  });
  const [status, setStatus] = useState<'saved' | 'saving' | 'error' | 'idle'>('idle');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Row[] | null>(null);
  const timer = useRef<number | null>(null);
  const locked = readOnly || read.locked;

  /* One save task for the whole draft: a newer snapshot holds every edit, so replacing a pending save loses nothing. */
  const save = useCallback(async (): Promise<boolean> => {
    if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; }
    const snapshot = pending.current;
    if (snapshot === null) return true;
    pending.current = null;
    setStatus('saving');
    const r = await fetch(`/api/assignments/${assignmentId}/draft`, {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lines: snapshot.map(({ type, text }) => ({ type, text })) }),
    }).catch(() => null);
    if (r === null || !r.ok) { setStatus('error'); setError(r === null ? 'Not saved.' : await errorOf(r, 'Not saved.')); return false; }
    setRead((await r.json()) as DraftRead);
    // "Saved" only when nothing newer is waiting: typing that arrived during this save is still to be sent.
    setStatus(pending.current === null ? 'saved' : 'saving');
    setError(null);
    return true;
  }, [assignmentId, setRead]);

  /*
   * Leaving the draft — opening a scene — sends what is still waiting to be
   * saved, and hands those lines to the page, so the draft shown on the way
   * back is the one typed, not the one last saved.
   */
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    const snapshot = pending.current;
    if (snapshot === null || locked) return;
    const lines = snapshot.map(({ type, text }) => ({ type, text }));
    void fetch(`/api/assignments/${assignmentId}/draft`, {
      method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lines }),
    }).catch(() => undefined);
    const r = latest.current;
    setRead({ ...r, draft: r.draft === null ? { lines, scenes: null, parsedAt: null, parserVersion: null, updatedAt: null } : { ...r.draft, lines } });
  }, [assignmentId, locked, setRead]);

  const change = (next: Row[]): void => {
    setRows(next);
    if (locked) return;
    pending.current = next;
    setStatus('saving');
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void save(); }, 700);
  };

  const parse = async (): Promise<void> => {
    setParsing(true);
    try {
      if (!(await save())) return;
      const r = await fetch(`/api/assignments/${assignmentId}/draft/parse`, { method: 'POST' }).catch(() => null);
      if (r === null || !r.ok) { setError(r === null ? 'Not parsed.' : await errorOf(r, 'Not parsed.')); return; }
      const body = (await r.json()) as DraftRead;
      setRead(body);
      setError(null);
      toast(`Parsed ${plural(body.draft?.scenes?.length ?? 0, 'scene')}`);
      onStarted();
    } finally { setParsing(false); }
  };

  const importFile = async (file: File): Promise<void> => {
    const text = await file.text();
    const r = await fetch(`/api/assignments/${assignmentId}/draft/import`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }),
    }).catch(() => null);
    if (r === null || !r.ok) { setError(r === null ? 'Not loaded.' : await errorOf(r, 'Not loaded.')); return; }
    const body = (await r.json()) as DraftRead;
    setRead(body);
    setRows(toRows(body.draft?.lines ?? []));
    setError(null);
    toast(`Script loaded — ${file.name}`);
  };

  return (
    <div className="stu__split" data-testid="assignment-work">
      <section className="stu__panel stu__panel--draft">
        <h3 className="stu__panel-title">Draft <span className="stu__mini">· {readOnly ? 'the student’s working script' : 'your working script'}</span></h3>
        {brief === null ? null : <p className="stu__mini stu__brief">{brief}</p>}
        {read.locked && !readOnly ? <p className="stu__mini" data-testid="draft-locked">Graded — your draft is final.</p> : null}
        <DraftEditor rows={rows} onChange={change} readOnly={locked} status={status} title={title} onImport={(f) => { void importFile(f); }} />
        {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      </section>
      <ScenesPanel read={read} onParse={() => { void parse(); }} parsing={parsing} readOnly={readOnly} sceneHref={sceneHref} />
    </div>
  );
}

/* ── one scene, planned by hand ────────────────────────────────────────── */

function CharacterCard({ assignmentId, sceneKey, name, plan, readOnly, onSaved }: {
  assignmentId: string; sceneKey: string; name: string; plan: CharacterPlan | undefined; readOnly: boolean; onSaved: (c: CharacterPlan) => void;
}): React.ReactElement {
  const [garments, setGarments] = useState(plan?.garments ?? '');
  const [idea, setIdea] = useState(plan?.idea ?? '');
  const changes = plan?.changes ?? 1;
  const put = async (patch: Record<string, unknown>): Promise<void> => {
    const r = await fetch(`/api/assignments/${assignmentId}/scenes/${encodeURIComponent(sceneKey)}/characters`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ character: name, ...patch }),
    }).catch(() => null);
    if (r === null || !r.ok) { toast('Not saved'); return; }
    const body = (await r.json()) as { character: CharacterPlan | null };
    if (body.character !== null) onSaved(body.character);
  };
  return (
    <article className="stu__panel stu__char" data-testid="character-plan" data-character={name}>
      <div className="stu__char-head">
        <Monogram name={name} size="sm" />
        <strong className="stu__char-name">{name}</strong>
        {plan?.added === true ? <span className="stu__badge" data-testid="character-added">Added by you</span> : null}
        <span className="stu__stepper" role="group" aria-label={`Costume changes for ${name}`}>
          <button type="button" aria-label={`One fewer change for ${name}`} disabled={readOnly || changes <= 0} data-testid="character-fewer"
            onClick={() => { void put({ changes: changes - 1 }); }}>−</button>
          <b data-testid="character-changes">{changes}</b>
          <button type="button" aria-label={`One more change for ${name}`} disabled={readOnly || changes >= 99} data-testid="character-more"
            onClick={() => { void put({ changes: changes + 1 }); }}>+</button>
          <small>changes</small>
        </span>
      </div>
      <label className="stu__label">
        <span>Key garments</span>
        <input className="phx__input" maxLength={500} readOnly={readOnly} data-testid="character-garments" value={garments}
          placeholder="e.g. handloom saree, red border, shell bangles"
          onChange={(e) => setGarments(e.target.value)}
          onBlur={() => { if (!readOnly && garments.trim() !== (plan?.garments ?? '')) void put({ garments }); }} />
      </label>
      <label className="stu__label">
        <span>Costume idea</span>
        <textarea className="phx__input stu__note stu__note--sm" maxLength={2000} readOnly={readOnly} data-testid="character-idea" value={idea}
          placeholder="Why this look? Fabric, colour, how it changes…"
          onChange={(e) => setIdea(e.target.value)}
          onBlur={() => { if (!readOnly && idea.trim() !== (plan?.idea ?? '')) void put({ idea }); }} />
      </label>
    </article>
  );
}

export function ScenePlan({ assignmentId, read, setRead, sceneKey, readOnly, sceneHref }: {
  assignmentId: string; read: DraftRead; setRead: (r: DraftRead) => void; sceneKey: string; readOnly: boolean; sceneHref: (key: string) => string;
}): React.ReactElement {
  const scenes = read.draft?.scenes ?? [];
  const at = scenes.findIndex((s) => s.key === sceneKey);
  const scene = scenes[at];
  const plan = read.plans[sceneKey];
  const [overall, setOverall] = useState(plan?.plan ?? '');
  const [adding, setAdding] = useState('');
  if (scene === undefined) {
    return <p className="stu__empty" data-testid="scene-missing"><b>This scene is not in the last parse</b>Its heading may have changed — open the assignment and parse again.</p>;
  }
  const who = sceneCharacters(scene, plan);
  const label = sceneLabel(scene, at, numbersAnyDraftScene(scenes));
  const total = who.reduce((n, c) => n + (plan?.characters.find((p) => p.character === c)?.changes ?? 1), 0);
  const prev = scenes[at - 1];
  const next = scenes[at + 1];
  const update = (c: CharacterPlan): void => {
    const cur = read.plans[sceneKey] ?? { plan: null, characters: [] };
    const others = cur.characters.filter((x) => x.character !== c.character);
    setRead({ ...read, plans: { ...read.plans, [sceneKey]: { ...cur, characters: [...others, c] } } });
  };
  const saveOverall = async (): Promise<void> => {
    if (readOnly || overall.trim() === (plan?.plan ?? '')) return;
    const r = await fetch(`/api/assignments/${assignmentId}/scenes/${encodeURIComponent(sceneKey)}/plan`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan: overall }),
    }).catch(() => null);
    if (r === null || !r.ok) { toast('Not saved'); return; }
    const body = (await r.json()) as { plan: string | null };
    const cur = read.plans[sceneKey] ?? { plan: null, characters: [] };
    setRead({ ...read, plans: { ...read.plans, [sceneKey]: { ...cur, plan: body.plan } } });
    toast('Saved');
  };
  const add = async (): Promise<void> => {
    const name = adding.trim();
    if (name === '') return;
    const r = await fetch(`/api/assignments/${assignmentId}/scenes/${encodeURIComponent(sceneKey)}/characters`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ character: name, added: true }),
    }).catch(() => null);
    if (r === null || !r.ok) { toast(r === null ? 'Not saved' : await errorOf(r, 'Not saved')); return; }
    const body = (await r.json()) as { character: CharacterPlan | null };
    if (body.character !== null) update(body.character);
    setAdding('');
  };
  return (
    <div className="stu__scene" data-testid="scene-plan-view" data-scene={sceneKey}>
      <header className="stu__head">
        <div>
          <h2 className="stu__title" data-testid="scene-title">{label} — {scene.heading}</h2>
          <p className="stu__lede">{plural(who.length, 'character')} · {plural(total, 'costume change')} planned · {readOnly ? 'the student’s own notes' : 'your own notes'}</p>
        </div>
        <div className="stu__actions">
          {prev === undefined ? null : <Link className="button button--ghost button--sm" href={sceneHref(prev.key)} data-testid="scene-prev">← {sceneLabel(prev, at - 1, numbersAnyDraftScene(scenes))}</Link>}
          {next === undefined ? null : <Link className="button button--ghost button--sm" href={sceneHref(next.key)} data-testid="scene-next">{sceneLabel(next, at + 1, numbersAnyDraftScene(scenes))} →</Link>}
        </div>
      </header>
      <div className="stu__split">
        <section className="stu__panel">
          <h3 className="stu__panel-title">The scene</h3>
          <div className="studoc__script" data-testid="scene-text">
            <b className="studoc__script-head">{scene.heading}</b>
            {scene.lines === undefined ? scene.text : scene.lines.map((l, i) => (
              // A parsed scene's lines never change after the parse, so their position is their identity here.
              <div key={`${i}-${l.type}`} className={`studoc__line studoc__line--${l.type}`}>{l.text}</div>
            ))}
          </div>
          <h3 className="stu__panel-title stu__panel-title--gap">Overall costume plan for this scene</h3>
          <textarea className="phx__input stu__note" maxLength={4000} readOnly={readOnly} data-testid="scene-plan" value={overall}
            placeholder="Mood, palette, period details, continuity…" aria-label="Overall costume plan for this scene"
            onChange={(e) => setOverall(e.target.value)} onBlur={() => { void saveOverall(); }} />
        </section>
        <div className="stu__plans">
          {who.length === 0 ? <p className="stu__empty" data-testid="scene-no-speakers"><b>No one speaks in this scene</b>Add a character to plan their costume.</p> : null}
          {who.map((c) => (
            <CharacterCard key={c} assignmentId={assignmentId} sceneKey={sceneKey} name={c} readOnly={readOnly}
              plan={plan?.characters.find((p) => p.character === c)} onSaved={update} />
          ))}
          {readOnly ? null : (
            <form className="stu__add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
              <input className="phx__input" maxLength={80} placeholder="Character name" aria-label="Character name" data-testid="character-add-name"
                value={adding} onChange={(e) => setAdding(e.target.value)} />
              <button type="submit" className="button button--ghost button--sm" data-testid="character-add">＋ Add a character</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
