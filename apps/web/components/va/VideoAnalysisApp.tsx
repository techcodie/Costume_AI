'use client';

/**
 * SIR'S VIDEO ANALYSIS (Content Studio › Video Analysis, his 7 December file): his top bar with the module
 * switch, his six steps, and the studio's saved analyses.
 *
 * What the person writes is a draft until Save (or a run, which saves first: a model reads the SAVED
 * transcript, and the API writes its answer onto that row with the model's name, the day and the
 * transcript's hash). The open analysis and the step live in the address (?id=&step=), so a link opens the
 * same place; ?transcript=<id> brings a transcript in from Video transcription, into a new draft.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  VA_STEPS, bodyOf, draftDiffers, draftOf, transcriptStats,
  type DraftFields, type SavedAnalysis, type SavedAnalysisItem, type ScriptInput, type VaStep,
} from '../../lib/video-analysis';
import { SR_COLOUR } from '../../lib/scene-research-content';
import { VA_COPY, VA_MODULES } from '../../lib/video-analysis-content';
import { call } from './call';
import { AnalysisStep, GarmentsStep, ScriptStep, SourceStep, SpeakersStep, TranscriptStep } from './VaSteps';

export type RunKey = 'an' | 'spk' | 'scr';
type Busy = 'save' | 'del' | 'open' | 'import' | RunKey;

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
  run: (k: RunKey, opts?: { use: ScriptInput[]; revise: boolean }) => Promise<void>;
  go: (s: VaStep) => void;
  videoUrl: string | null;
  setVideo: (file: File | null) => void;
  setVideoSeconds: (s: number | null) => void;
  importTranscript: (id: string) => Promise<void>;
  items: SavedAnalysisItem[];
  open: (id: string) => Promise<void>;
}

export function VideoAnalysisApp({ initialItems, initial, missing, step: step0, transcriptId }: {
  initialItems: SavedAnalysisItem[];
  initial: SavedAnalysis | null;
  /** ?id= named an analysis this studio does not have. */
  missing: boolean;
  step: VaStep;
  /** ?transcript=: a Video transcription transcript to bring into a new draft. */
  transcriptId: string | null;
}): React.ReactElement {
  const [items, setItems] = useState(initialItems);
  const [saved, setSaved] = useState<SavedAnalysis | null>(initial);
  const [draft, setDraft] = useState<DraftFields>(() => draftOf(initial));
  const [step, setStep] = useState<VaStep>(step0);
  const [busy, setBusy] = useState<Partial<Record<Busy, boolean>>>({});
  const [problem, setProblems] = useState<Partial<Record<Busy | 'listen', string>>>({});
  const [notice, setNotice] = useState<string | null>(missing ? 'That analysis is not in this studio. A new one is open.' : null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoSeconds, setVideoSeconds] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const dirty = draftDiffers(draft, saved);
  const stats = useMemo(() => transcriptStats(draft.transcript, videoSeconds), [draft.transcript, videoSeconds]);

  const flag = (k: Busy, on: boolean): void => setBusy((b) => ({ ...b, [k]: on }));
  const setProblem = useCallback((k: Busy | 'listen', v: string | null): void => {
    setProblems((p) => { const next = { ...p }; if (v === null) delete next[k]; else next[k] = v; return next; });
  }, []);
  const edit = useCallback((patch: Partial<DraftFields>): void => setDraft((d) => ({ ...d, ...patch })), []);
  const append = useCallback((line: string): void => setDraft((d) => ({
    ...d, transcript: `${d.transcript}${d.transcript === '' || d.transcript.endsWith('\n') ? '' : '\n'}${line}`,
  })), []);

  // The place lives in the address: the analysis by its id, the step by its key.
  const place = useRef<{ id: string | null; step: VaStep }>({ id: initial?.id ?? null, step: step0 });
  const writeAddress = (id: string | null, s: VaStep): void => {
    place.current = { id, step: s };
    const url = new URL(window.location.href);
    url.searchParams.delete('transcript');
    if (id === null) url.searchParams.delete('id'); else url.searchParams.set('id', id);
    url.searchParams.set('step', s);
    window.history.replaceState(window.history.state, '', url.href);
  };
  const go = (s: VaStep): void => { setStep(s); writeAddress(place.current.id, s); window.scrollTo({ top: 0 }); };

  // The uploaded video plays from this browser only; its address is let go when it is replaced or the page closes.
  useEffect(() => () => { if (videoUrl !== null) URL.revokeObjectURL(videoUrl); }, [videoUrl]);
  const setVideo = (file: File | null): void => {
    setVideoSeconds(null);
    setVideoUrl(file === null ? null : URL.createObjectURL(file));
  };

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
    writeAddress(r.body.analysis.id, place.current.step);
    void refreshList();
    return r.body.analysis;
  };

  const run = async (k: RunKey, opts?: { use: ScriptInput[]; revise: boolean }): Promise<void> => {
    setProblem(k, null);
    const row = saved === null || dirty ? await save() : saved;
    if (row === null) { setProblem(k, 'Not run: the analysis could not be saved first.'); return; }
    flag(k, true);
    const path = k === 'an' ? 'analyse' : k === 'spk' ? 'speakers' : 'script';
    const r = await call<{ analysis: SavedAnalysis }>(`/${row.id}/${path}`, 'POST', k === 'scr' ? opts : {});
    flag(k, false);
    if (!r.ok) { setProblem(k, r.message); return; }
    setSaved(r.body.analysis);
    // The script the model wrote becomes the draft's; nothing else of the person's draft changes.
    if (k === 'scr') edit({ script: r.body.analysis.script ?? '' });
    void refreshList();
  };

  const open = async (id: string): Promise<void> => {
    if (dirty && !window.confirm('Open another analysis without saving this one?')) return;
    flag('open', true);
    setProblem('open', null);
    const r = await call<{ analysis: SavedAnalysis }>(`/${encodeURIComponent(id)}`);
    flag('open', false);
    if (!r.ok) { setProblem('open', r.message); return; }
    setSaved(r.body.analysis);
    setDraft(draftOf(r.body.analysis));
    setVideo(null);
    setNotice(null);
    setConfirmDelete(false);
    writeAddress(r.body.analysis.id, place.current.step);
  };

  const fresh = (): void => {
    if (dirty && !window.confirm('Start a new analysis without saving this one?')) return;
    setSaved(null);
    setDraft(draftOf(null));
    setVideo(null);
    setNotice(null);
    setProblems({});
    setConfirmDelete(false);
    writeAddress(null, 'src');
    setStep('src');
  };

  const remove = async (): Promise<void> => {
    if (saved === null) return;
    flag('del', true);
    const r = await call<null>(`/${saved.id}`, 'DELETE');
    flag('del', false);
    setConfirmDelete(false);
    if (!r.ok) { setProblem('del', r.message); return; }
    const title = saved.title ?? 'Untitled analysis';
    setSaved(null);
    setDraft(draftOf(null));
    setVideo(null);
    setNotice(`Deleted “${title}”.`);
    writeAddress(null, 'src');
    setStep('src');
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
  }, [setProblem]);

  // ?transcript=<id>: brought in once, into the new draft this page opened for it. Nothing is written until Save.
  const imported = useRef(false);
  useEffect(() => {
    if (transcriptId === null || imported.current) return;
    imported.current = true;
    void importTranscript(transcriptId);
  }, [transcriptId, importTranscript]);

  const api: VaApi = {
    saved, draft, dirty, edit, append, stats, busy, problem, setProblem, run, go, videoUrl, setVideo, setVideoSeconds, importTranscript, items, open,
  };
  const here = VA_MODULES.find((m) => m.key === 'video') ?? VA_MODULES[2];

  return (
    <div className="sr-root sr-own" data-testid="va-page" data-step={step} data-id={saved?.id ?? ''} data-dirty={dirty ? 'true' : 'false'}>
      <div className="sr-top">
        <div className="sr-in2">
          <div className="sr-logo">Content Studio</div>
          <nav className="sr-seg sr-mods" aria-label="Content Studio modules">
            {VA_MODULES.map((m) => (
              <a key={m.key} href={m.href} title={m.sub} className={m.key === 'video' ? 'sr-on' : undefined}
                aria-current={m.key === 'video' ? 'page' : undefined} data-testid={`va-mod-${m.key}`}>{m.label}</a>
            ))}
          </nav>
          <div className="sr-tb" style={{ minWidth: 0 }}>
            <h1 className="sr-ttl" style={{ fontSize: 22 }}>{here.label}</h1>
            <div className="sr-sub">{here.sub}</div>
          </div>
        </div>
        <div className="sr-in2" style={{ paddingTop: 0 }}>
          <nav className="sr-tabs" style={{ border: 0, margin: 0 }} aria-label="Video Analysis steps">
            {VA_STEPS.map(([k, l], i) => (
              <button key={k} type="button" className={`sr-tab${step === k ? ' sr-on' : ''}`} aria-current={step === k ? 'step' : undefined}
                onClick={() => go(k)} data-testid={`va-step-${k}`}><small>{i + 1}</small>{l}</button>
            ))}
          </nav>
        </div>
      </div>
      <div className="sr-shell" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
        <div className="sr-main" style={{ minWidth: 0 }}>
          <div className="sr-note" style={{ marginBottom: 12 }}>{VA_COPY.intro}</div>
          <div className="sr-card sr-row" style={{ flexWrap: 'wrap', marginBottom: 14, padding: '10px 14px' }} data-testid="va-bar">
            <b data-testid="va-current">{saved === null ? VA_COPY.newDraft : saved.title ?? 'Untitled analysis'}</b>
            <span className={`sr-chip ${dirty ? 'sr-och' : 'sr-ok'}`} style={{ margin: 0 }} data-testid="va-state">
              {dirty ? VA_COPY.unsaved : saved === null ? 'Nothing to save yet' : VA_COPY.saved}
            </span>
            <span className="sr-sp" />
            <button type="button" className="sr-btn sr-p" disabled={!dirty || busy.save === true} onClick={() => { void save(); }} data-testid="va-save">
              {busy.save === true ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="sr-btn" onClick={fresh} data-testid="va-new">New analysis</button>
            {saved === null ? null : confirmDelete ? (
              <span className="sr-row" style={{ gap: 6 }}>
                <span className="sr-note">Delete this analysis?</span>
                <button type="button" className="sr-btn sr-s" style={{ background: 'var(--sr-bad)', color: SR_COLOUR.white }} disabled={busy.del === true}
                  onClick={() => { void remove(); }} data-testid="va-delete-yes">Delete</button>
                <button type="button" className="sr-btn sr-s" onClick={() => setConfirmDelete(false)} data-testid="va-delete-no">Keep it</button>
              </span>
            ) : <button type="button" className="sr-btn" onClick={() => setConfirmDelete(true)} data-testid="va-delete">Delete</button>}
          </div>
          {notice === null ? null : <p className="sr-note" role="status" data-testid="va-notice" style={{ marginTop: 0 }}>{notice}</p>}
          {(['save', 'del', 'open', 'import'] as const).map((k) => (problem[k] === undefined ? null : (
            <p key={k} className="sr-note" role="alert" data-testid={`va-problem-${k}`} style={{ color: 'var(--sr-bad)', marginTop: 0 }}>{problem[k]}</p>
          )))}
          <Step step={step} api={api} />
        </div>
      </div>
    </div>
  );
}

function Step({ step, api }: { step: VaStep; api: VaApi }): React.ReactElement {
  switch (step) {
    case 'tr': return <TranscriptStep api={api} />;
    case 'an': return <AnalysisStep api={api} />;
    case 'spk': return <SpeakersStep api={api} />;
    case 'gar': return <GarmentsStep api={api} />;
    case 'scr': return <ScriptStep api={api} />;
    default: return <SourceStep api={api} />;
  }
}
