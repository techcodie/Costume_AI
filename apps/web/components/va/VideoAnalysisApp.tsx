'use client';

/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS (Content Studio › Video analysis): his header, his note strip, his eight tabs
 * (Analyse, Script, Name characters, Costumes, Scene boards, Mood board, Wish list, How it works), on a saved
 * analysis and what a person kept on it.
 *
 * What the person writes in step 1 is a draft until Save (or the Analyse button, which saves first: a model reads
 * the SAVED transcript). Names, scenes, frames, the mood board and the wish list are kept as they are made
 * (routes/video-analysis-curation.ts): every write answers with the whole of it, and the page shows that answer,
 * not what it sent. The open analysis and the tab live in the address (?id=&tab=), so a link opens the same place;
 * ?transcript=<id> brings a transcript in from Video transcription, into a new draft.
 *
 * His page runs a made-up film. Nothing here is made up: a tab with nothing kept yet says what to do, and his
 * tabs after the first wait, as his do, until there is an analysis to keep things on.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  VA_TABS, bodyOf, draftDiffers, draftOf, nameOf, sceneRanges, transcriptStats,
  type DraftFields, type SavedAnalysis, type SavedAnalysisItem, type SceneRange, type ScriptInput, type VaCuration, type VaTab,
} from '../../lib/video-analysis';
import { VA_COPY, VA_HEAD } from '../../lib/video-analysis-content';
import { toast } from '../Toast';
import { call } from './call';
import { AnalyseTab, HowTab } from './VaAnalyse';
import { BoardsTab, CostumesTab, MoodTab, NamesTab, WishTab } from './VaCurate';
import { ScriptTab } from './VaScript';

export type RunKey = 'an' | 'spk' | 'scr' | 'gar';
type Busy = 'save' | 'del' | 'open' | 'import' | 'curate' | 'frame' | 'all' | RunKey;
type Method = 'POST' | 'PUT' | 'DELETE';

export interface VaApi {
  saved: SavedAnalysis | null;
  draft: DraftFields;
  /** The draft says something the saved analysis does not (or nothing is saved yet and the draft has words). */
  dirty: boolean;
  edit: (patch: Partial<DraftFields>) => void;
  /** A line added at the end of the transcript (live listening). */
  append: (line: string) => void;
  stats: ReturnType<typeof transcriptStats>;
  busy: Partial<Record<Busy, boolean>>;
  problem: Partial<Record<Busy | 'listen', string>>;
  setProblem: (k: Busy | 'listen', v: string | null) => void;
  flag: (k: Busy, on: boolean) => void;
  /** One run of a model on the saved analysis; true when it answered. */
  run: (k: RunKey, opts?: { use: ScriptInput[]; revise: boolean }, row?: SavedAnalysis) => Promise<boolean>;
  /** His one button: save, then the summary, then the speaker estimate, stopping at the first that does not run. */
  runAll: () => Promise<void>;
  go: (t: VaTab) => void;
  videoUrl: string | null;
  setVideo: (file: File | null) => void;
  /** The chosen file's own length, once the player has read it. */
  videoSeconds: number | null;
  setVideoSeconds: (s: number | null) => void;
  /** Where the player is, in seconds: kept here so a tab change does not lose the place. */
  at: number;
  setAt: (s: number) => void;
  importTranscript: (id: string) => Promise<void>;
  /** What is kept on the saved analysis; null while it is read, or when there is no saved analysis. */
  curation: VaCuration | null;
  /** One write to what is kept: the whole of it comes back and is shown. Null when it was refused, with the reason shown. */
  curate: (path: string, method: Method, body?: unknown) => Promise<{ curation: VaCuration; frameId?: string } | null>;
  /** A speaker label as every tab prints it: the name a person gave it, else the label. */
  who: (label: string | null) => string;
  /** The marked scenes in time order, each to the next one's start. */
  ranges: SceneRange[];
}

export function VideoAnalysisApp({ initialItems, initial, initialCuration, missing, tab: tab0, transcriptId, sample = false }: {
  initialItems: SavedAnalysisItem[];
  initial: SavedAnalysis | null;
  /** What is kept on `initial`, read by the page; null when it could not be read (the page reads it again). */
  initialCuration: VaCuration | null;
  /** ?id= named an analysis this studio does not have. */
  missing: boolean;
  tab: VaTab;
  /** ?transcript=: a Video transcription transcript to bring into a new draft. */
  transcriptId: string | null;
  /** A sample-data studio (`source = 'demo'`): his "Fill sample names" may fill made-up names here, and only here. */
  sample?: boolean;
}): React.ReactElement {
  const [items, setItems] = useState(initialItems);
  const [saved, setSaved] = useState<SavedAnalysis | null>(initial);
  const [draft, setDraft] = useState<DraftFields>(() => draftOf(initial));
  const [tab, setTab] = useState<VaTab>(tab0);
  const [busy, setBusy] = useState<Partial<Record<Busy, boolean>>>({});
  const [problem, setProblems] = useState<Partial<Record<Busy | 'listen', string>>>({});
  const [notice, setNotice] = useState<string | null>(missing ? 'That analysis is not in this studio. A new one is open.' : null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // What is kept, and which analysis it was read for: an answer that arrives after another analysis opened is dropped.
  const [curation, setCuration] = useState<{ id: string; c: VaCuration } | null>(
    initial !== null && initialCuration !== null ? { id: initial.id, c: initialCuration } : null);
  const [curationFailed, setCurationFailed] = useState<string | null>(null);

  const dirty = draftDiffers(draft, saved);
  const stats = useMemo(() => transcriptStats(draft.transcript, videoSeconds), [draft.transcript, videoSeconds]);
  const kept = saved !== null && curation?.id === saved.id ? curation.c : null;
  const ranges = useMemo(() => sceneRanges(kept?.scenes ?? [], videoSeconds), [kept, videoSeconds]);
  const names = kept?.names;
  const who = useCallback((label: string | null): string => nameOf(names ?? [], label), [names]);

  const flag = useCallback((k: Busy, on: boolean): void => setBusy((b) => ({ ...b, [k]: on })), []);
  const setProblem = useCallback((k: Busy | 'listen', v: string | null): void => {
    setProblems((p) => { const next = { ...p }; if (v === null) delete next[k]; else next[k] = v; return next; });
  }, []);
  const edit = useCallback((patch: Partial<DraftFields>): void => setDraft((d) => ({ ...d, ...patch })), []);
  const append = useCallback((line: string): void => setDraft((d) => ({
    ...d, transcript: `${d.transcript}${d.transcript === '' || d.transcript.endsWith('\n') ? '' : '\n'}${line}`,
  })), []);

  // The place lives in the address: the analysis by its id, the tab by its key.
  const place = useRef<{ id: string | null; tab: VaTab }>({ id: initial?.id ?? null, tab: tab0 });
  const writeAddress = (id: string | null, t: VaTab): void => {
    place.current = { id, tab: t };
    const url = new URL(window.location.href);
    url.searchParams.delete('transcript');
    url.searchParams.delete('step');
    // A new draft's address says it is new, so reloading it does not reopen the last saved analysis.
    if (id === null) { url.searchParams.delete('id'); url.searchParams.set('new', '1'); }
    else { url.searchParams.set('id', id); url.searchParams.delete('new'); }
    url.searchParams.set('tab', t);
    window.history.replaceState(window.history.state, '', url.href);
  };
  const go = (t: VaTab): void => { setTab(t); writeAddress(place.current.id, t); window.scrollTo({ top: 0 }); };

  // The uploaded video plays from this browser only; its address is let go when it is replaced or the page closes.
  useEffect(() => () => { if (videoUrl !== null) URL.revokeObjectURL(videoUrl); }, [videoUrl]);
  const setVideo = (file: File | null): void => {
    setVideoSeconds(null);
    setAt(0);
    setVideoUrl(file === null ? null : URL.createObjectURL(file));
  };

  // What is kept on the open analysis: read when it opens, unless the page already read it.
  const savedId = saved?.id ?? null;
  const readCuration = useCallback(async (id: string): Promise<void> => {
    setCurationFailed(null);
    const r = await call<{ curation: VaCuration }>(`/${encodeURIComponent(id)}/curation`);
    if (place.current.id !== id) return;
    if (r.ok && Array.isArray(r.body.curation?.scenes)) setCuration({ id, c: r.body.curation });
    else setCurationFailed(r.ok ? 'What is kept on this analysis could not be read.' : r.message);
  }, []);
  useEffect(() => {
    if (savedId !== null && curation?.id !== savedId) void readCuration(savedId);
  }, [savedId, curation?.id, readCuration]);

  const refreshList = async (): Promise<void> => {
    const r = await call<{ analyses: SavedAnalysisItem[] }>('');
    if (r.ok && Array.isArray(r.body.analyses)) setItems(r.body.analyses);
  };

  const save = async (): Promise<SavedAnalysis | null> => {
    flag('save', true);
    setProblem('save', null);
    const r = saved === null
      ? await call<{ analysis: SavedAnalysis }>('', 'POST', bodyOf(draft))
      : await call<{ analysis: SavedAnalysis }>(`/${saved.id}`, 'PUT', bodyOf(draft));
    flag('save', false);
    if (!r.ok) { setProblem('save', r.message); return null; }
    setSaved(r.body.analysis);
    setNotice(null);
    writeAddress(r.body.analysis.id, place.current.tab);
    void refreshList();
    return r.body.analysis;
  };

  const run = async (k: RunKey, opts?: { use: ScriptInput[]; revise: boolean }, given?: SavedAnalysis): Promise<boolean> => {
    setProblem(k, null);
    const row = given ?? (saved === null || dirty ? await save() : saved);
    if (row === null) { setProblem(k, 'Not run: the analysis could not be saved first.'); return false; }
    flag(k, true);
    const path = k === 'an' ? 'analyse' : k === 'spk' ? 'speakers' : k === 'gar' ? 'garments' : 'script';
    const r = await call<{ analysis: SavedAnalysis }>(`/${row.id}/${path}`, 'POST', k === 'scr' ? opts : {});
    flag(k, false);
    if (!r.ok) { setProblem(k, r.message); return false; }
    setSaved(r.body.analysis);
    // The script the model wrote becomes the draft's; nothing else of the person's draft changes.
    if (k === 'scr') edit({ script: r.body.analysis.script ?? '' });
    void refreshList();
    return true;
  };

  const runAll = async (): Promise<void> => {
    flag('all', true);
    setProblem('an', null);
    setProblem('spk', null);
    const row = saved === null || dirty ? await save() : saved;
    if (row !== null && await run('an', undefined, row)) await run('spk', undefined, row);
    flag('all', false);
  };

  const curate = async (path: string, method: Method, body?: unknown): Promise<{ curation: VaCuration; frameId?: string } | null> => {
    if (saved === null) return null;
    const id = saved.id;
    flag('curate', true);
    setProblem('curate', null);
    const r = await call<{ curation: VaCuration; frameId?: string }>(`/${id}${path}`, method, body);
    flag('curate', false);
    if (!r.ok) { setProblem('curate', r.message); return null; }
    if (place.current.id === id) setCuration({ id, c: r.body.curation });
    return r.body;
  };

  const leave = (): void => {
    setVideo(null);
    setNotice(null);
    setProblems({});
    setConfirmDelete(false);
    setCuration(null);
    setCurationFailed(null);
  };

  const open = async (id: string): Promise<void> => {
    if (id === saved?.id) return;
    if (dirty && !window.confirm('Open another analysis without saving this one?')) return;
    flag('open', true);
    setProblem('open', null);
    const r = await call<{ analysis: SavedAnalysis }>(`/${encodeURIComponent(id)}`);
    flag('open', false);
    if (!r.ok) { setProblem('open', r.message); return; }
    leave();
    setSaved(r.body.analysis);
    setDraft(draftOf(r.body.analysis));
    writeAddress(r.body.analysis.id, place.current.tab);
  };

  const fresh = (): void => {
    if (dirty && !window.confirm('Start a new analysis without saving this one?')) return;
    leave();
    setSaved(null);
    setDraft(draftOf(null));
    writeAddress(null, 'analyse');
    setTab('analyse');
  };

  const remove = async (): Promise<void> => {
    if (saved === null) return;
    flag('del', true);
    const r = await call<null>(`/${saved.id}`, 'DELETE');
    flag('del', false);
    setConfirmDelete(false);
    if (!r.ok) { setProblem('del', r.message); return; }
    const title = saved.title ?? 'Untitled analysis';
    leave();
    setSaved(null);
    setDraft(draftOf(null));
    setNotice(`Deleted “${title}”.`);
    writeAddress(null, 'analyse');
    setTab('analyse');
    void refreshList();
  };

  const importTranscript = useCallback(async (id: string): Promise<void> => {
    flag('import', true);
    setProblem('import', null);
    const r = await call<{ id: string; title: string; lines: number; text: string }>(`/transcripts/${encodeURIComponent(id)}`);
    flag('import', false);
    if (!r.ok) { setProblem('import', r.status === 404 ? 'That transcript is not in this studio’s Video transcription.' : r.message); return; }
    const t = r.body;
    setDraft((d) => ({ ...d, transcript: t.text, title: d.title.trim() === '' ? t.title : d.title }));
    setNotice(`Brought in from Video transcription: “${t.title}”, ${t.lines} line${t.lines === 1 ? '' : 's'}. Save to keep it here.`);
  }, [flag, setProblem]);

  // ?transcript=<id>: brought in once, into the new draft this page opened for it. Nothing is written until Save.
  const imported = useRef(false);
  useEffect(() => {
    if (transcriptId === null || imported.current) return;
    imported.current = true;
    void importTranscript(transcriptId);
  }, [transcriptId, importTranscript]);

  // His soft light on a box follows the pointer (`--mx`, `--my`); it fades in on opacity only.
  const glow = (e: React.PointerEvent<HTMLDivElement>): void => {
    const box = e.target instanceof Element ? e.target.closest('.va-bx') : null;
    if (!(box instanceof HTMLElement)) return;
    const r = box.getBoundingClientRect();
    box.style.setProperty('--mx', `${e.clientX - r.left}px`);
    box.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  const api: VaApi = {
    saved, draft, dirty, edit, append, stats, busy, problem, setProblem, flag, run, runAll, go, videoUrl, setVideo, videoSeconds,
    setVideoSeconds, at, setAt, importTranscript, curation: kept, curate, who, ranges,
  };
  const title = saved === null ? VA_COPY.newDraft : saved.title ?? 'Untitled analysis';

  return (
    <div className="va-root" data-testid="va-page" data-tab={tab} data-id={saved?.id ?? ''} data-dirty={dirty ? 'true' : 'false'}
      data-kept={kept === null ? 'false' : 'true'} onPointerMove={glow}>
      <div className="va-hd">
        <h1>{VA_HEAD.title}</h1>
        <small>{VA_HEAD.sub} · <span data-testid="va-current">{title}</span></small>
      </div>
      <div className="va-note">{VA_HEAD.note}</div>

      <div className="va-bx va-row" style={{ marginBottom: 12, padding: '10px 14px' }} data-testid="va-bar">
        <span className={`va-pill${dirty ? ' va-unsaved' : ''}`} data-testid="va-state">
          {dirty ? VA_COPY.unsaved : saved === null ? 'Nothing to save yet' : VA_COPY.saved}
        </span>
        <button type="button" className="va-btn va-sm" disabled={!dirty || busy.save === true} onClick={() => { void save(); }} data-testid="va-save">
          {busy.save === true ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="va-btn va-w va-sm" onClick={fresh} data-testid="va-new">New analysis</button>
        {saved === null ? null : confirmDelete ? (
          <span className="va-row" style={{ gap: 6 }}>
            <span className="va-s" style={{ margin: 0 }}>Delete this analysis, with its scenes, frames and folders?</span>
            <button type="button" className="va-btn va-red va-sm" disabled={busy.del === true} onClick={() => { void remove(); }} data-testid="va-delete-yes">Delete</button>
            <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(false)} data-testid="va-delete-no">Keep it</button>
          </span>
        ) : <button type="button" className="va-btn va-w va-sm" onClick={() => setConfirmDelete(true)} data-testid="va-delete">Delete</button>}
        <span className="va-sp" />
        <label className="va-eyebrow" htmlFor="va-open">Open</label>
        <select id="va-open" value={saved?.id ?? ''} disabled={busy.open === true} onChange={(e) => { if (e.target.value !== '') void open(e.target.value); }}
          data-testid="va-open" style={{ maxWidth: 260 }}>
          {saved === null ? <option value="">{VA_COPY.newDraft}</option> : null}
          {items.map((it) => <option key={it.id} value={it.id}>{it.title ?? 'Untitled analysis'}</option>)}
        </select>
      </div>

      <div className="va-tabs" role="tablist" aria-label="Video analysis">
        {VA_TABS.map(([k, n, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`va-st${tab === k ? ' va-on' : ''}${n === '' ? ' va-plain' : ''}`}
            onClick={() => go(k)} data-testid={`va-tab-${k}`}>{n === '' ? null : <i>{n}</i>}{l}</button>
        ))}
      </div>
      {notice === null ? null : <p className="va-note" role="status" data-testid="va-notice">{notice}</p>}
      {(['save', 'del', 'open', 'import', 'curate'] as const).map((k) => (problem[k] === undefined ? null : (
        <p key={k} className="va-rm" role="alert" data-testid={`va-problem-${k}`} style={{ margin: '0 0 10px' }}>{problem[k]}</p>
      )))}

      <div role="tabpanel" aria-label={VA_TABS.find(([k]) => k === tab)?.[2] ?? ''}>
        {tab === 'analyse' ? <AnalyseTab api={api} />
          : tab === 'how' ? <HowTab />
            : saved === null ? (
              <div className="va-bx va-gate" data-testid="va-gate">
                <b>{VA_COPY.gate}</b>
                <button type="button" className="va-btn" onClick={() => go('analyse')}>Go to step 1</button>
              </div>
            ) : kept === null ? (
              <div className="va-bx va-gate" data-testid="va-kept-reading">
                {curationFailed === null ? <b>Reading what is kept on this analysis…</b> : (
                  <>
                    <b role="alert">{curationFailed}</b>
                    <button type="button" className="va-btn" onClick={() => { void readCuration(saved.id); }}>Try again</button>
                  </>
                )}
              </div>
            ) : <Tab tab={tab} api={api} kept={kept} sample={sample} />}
      </div>
    </div>
  );
}

function Tab({ tab, api, kept, sample }: { tab: VaTab; api: VaApi; kept: VaCuration; sample: boolean }): React.ReactElement {
  switch (tab) {
    case 'script': return <ScriptTab api={api} />;
    case 'names': return <NamesTab api={api} kept={kept} sample={sample} />;
    case 'costumes': return <CostumesTab api={api} kept={kept} />;
    case 'boards': return <BoardsTab api={api} kept={kept} />;
    case 'mood': return <MoodTab api={api} kept={kept} />;
    default: return <WishTab api={api} kept={kept} />;
  }
}

/** Copy text, or, where the clipboard is refused, show it selected to copy by hand (his `copyOut`). */
export function useCopyOut(): { text: string | null; copy: (text: string) => void; clear: () => void } {
  const [text, setText] = useState<string | null>(null);
  const copy = (t: string): void => {
    const fallback = (): void => setText(t);
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') { fallback(); return; }
      void navigator.clipboard.writeText(t).then(() => { toast('Copied'); setText(null); }, fallback);
    } catch { fallback(); }
  };
  return { text, copy, clear: () => setText(null) };
}

export function CopyFallback({ text, clear }: { text: string | null; clear: () => void }): React.ReactElement | null {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (text !== null) { ref.current?.focus(); ref.current?.select(); } }, [text]);
  if (text === null) return null;
  return (
    <div className="va-copied">
      <p className="va-s">Clipboard is blocked here. Select the text below and copy it.</p>
      <textarea ref={ref} readOnly rows={8} value={text} aria-label="Text to copy" data-testid="va-copy-text" />
      <button type="button" className="va-btn va-w va-sm" onClick={clear}>Done</button>
    </div>
  );
}
