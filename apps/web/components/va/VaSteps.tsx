'use client';

/**
 * SIR'S VIDEO ANALYSIS — his six steps' views (`vSrc`, `vTr`, `vAn`, `vSpk`, `vGar`, `vScr`), in his cards.
 *
 * Every figure says where it came from. COUNTED from the person's text (lib/video-analysis.ts): "Counted from
 * your text, no AI". WRITTEN BY A MODEL: under the model's name and the day, with a note when the transcript has
 * changed since. The speaker estimate sits beside the speakers the transcript's labels name, never in their
 * place; garments seen on screen are not read (the app sends no pictures to a model) and the step says so.
 */
import { useEffect, useRef, useState } from 'react';

import { heard, hearingProblem, recognitionCtor, type Recognition } from '../../lib/speech';
import {
  VA_FORMATS, dayOf, fmtTime, importCaptions, mostTalkative, writtenBy, youTubeIdOf,
  type RunBy, type ScriptBy, type ScriptInput, type TranscriptSource,
} from '../../lib/video-analysis';
import { SR_COLOUR } from '../../lib/scene-research-content';
import { VA_COPY, VA_EXAMPLE, VA_INPUTS, VA_STEP_NOTES } from '../../lib/video-analysis-content';
import { toast } from '../Toast';
import { call } from './call';
import type { RunKey, VaApi } from './VideoAnalysisApp';

const copy = (text: string): void => {
  void navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Select the text and copy it'));
};

function Kpi({ l, v, testid }: { l: string; v: React.ReactNode; testid: string }): React.ReactElement {
  return <div className="sr-kpi"><div className="sr-l">{l}</div><div className="sr-v" data-testid={testid}>{v}</div></div>;
}

function Need(): React.ReactElement {
  return <div className="sr-card"><div className="sr-empty" data-testid="va-need-transcript">{VA_COPY.needTranscript}</div></div>;
}

/** Who wrote a model's answer and when; and whether the transcript has moved on since it was read. */
function ByLine({ by, api, testid }: { by: RunBy; api: VaApi; testid: string }): React.ReactElement {
  // Stale against the saved transcript (the API's hash), or against words typed since and not yet saved.
  const stale = by.stale || (api.saved !== null && api.draft.transcript !== api.saved.transcript);
  return (
    <div className="sr-note" style={{ marginBottom: 8 }} data-testid={testid} data-provider={by.provider} data-stale={stale ? 'true' : 'false'}>
      {writtenBy(by)}.{by.trimmed ? ` ${VA_COPY.trimmed}` : ''}
      {stale ? <div style={{ color: 'var(--sr-och)' }} data-testid={`${testid}-stale`}>{VA_COPY.stale}</div> : null}
    </div>
  );
}

/** His `aiBar`: what the run does, its button, and why it did not run. */
function RunBar({ k, label, hint, button, api, disabled = false }: {
  k: RunKey; label: string; hint: string; button: string; api: VaApi; disabled?: boolean;
}): React.ReactElement {
  const working = api.busy[k] === true;
  const problem = api.problem[k];
  return (
    <>
      <div className="sr-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><b>{label}</b><div className="sr-note">{hint}</div></div>
        <button type="button" className="sr-btn sr-p" disabled={working || disabled} onClick={() => { void api.run(k); }} data-testid={`va-run-${k}`}>
          {working ? 'Working…' : button}
        </button>
      </div>
      {api.dirty ? <div className="sr-note" style={{ marginBottom: 8 }}>{VA_COPY.runSaves}</div> : null}
      {problem === undefined ? null : (
        <div className="sr-chk" role="alert" data-testid={`va-run-${k}-problem`}>
          <div className="sr-ic" style={{ background: 'var(--sr-bad)' }}>!</div><div className="sr-note">{problem}</div><span />
        </div>
      )}
    </>
  );
}

/* ── 1 · Video ─────────────────────────────────────────────────────────── */

export function SourceStep({ api }: { api: VaApi }): React.ReactElement {
  const { draft, edit, videoUrl, setVideo, setVideoSeconds, go } = api;
  const [kind, setKind] = useState<'file' | 'youtube'>(draft.sourceKind === 'youtube' ? 'youtube' : 'file');
  const [link, setLink] = useState('');
  const [bad, setBad] = useState(false);
  const has = draft.sourceKind !== 'none';
  const addLink = (): void => {
    const id = youTubeIdOf(link);
    if (id === null) { setBad(true); return; }
    setBad(false);
    setVideo(null);
    edit({ sourceKind: 'youtube', youtubeId: id, fileName: null });
    setLink('');
  };
  const chosen = (f: File | undefined): void => {
    if (f === undefined) return;
    setVideo(f);
    edit({ sourceKind: 'file', fileName: f.name.slice(0, 255), youtubeId: null });
  };
  const seconds = (d: number): void => setVideoSeconds(Number.isFinite(d) && d > 0 ? d : null);

  return (
    <>
      <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.2fr)', gap: 16 }}>
        <div className="sr-card">
          <div className="sr-row">
            <h3>Add a video</h3><span className="sr-sp" />
            <div className="sr-seg" role="group" aria-label="Where the video is">
              <button type="button" className={kind === 'file' ? 'sr-on' : ''} aria-pressed={kind === 'file'} onClick={() => setKind('file')} data-testid="va-kind-file">Upload</button>
              <button type="button" className={kind === 'youtube' ? 'sr-on' : ''} aria-pressed={kind === 'youtube'} onClick={() => setKind('youtube')} data-testid="va-kind-youtube">YouTube link</button>
            </div>
          </div>
          <div className="sr-fld" style={{ marginTop: 12 }}>
            <label htmlFor="va-title">Title (optional)</label>
            <input id="va-title" className="sr-in" value={draft.title} maxLength={200} placeholder="e.g. Costume test, Act II"
              onChange={(e) => edit({ title: e.target.value })} data-testid="va-title" />
          </div>
          {kind === 'file' ? (
            <>
              <label className="sr-btn sr-p" style={{ display: 'inline-block', cursor: 'pointer', padding: '10px 16px' }}>
                Choose a video file
                <input type="file" accept="video/*" style={{ display: 'none' }} data-testid="va-file"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; chosen(f); }} />
              </label>
              <div className="sr-note" style={{ marginTop: 8 }}>{VA_COPY.fileStays}</div>
            </>
          ) : (
            <>
              <div className="sr-fld">
                <label htmlFor="va-link">YouTube link</label>
                <input id="va-link" className="sr-in" value={link} placeholder="https://www.youtube.com/watch?v=…"
                  onChange={(e) => { setLink(e.target.value); setBad(false); }} data-testid="va-link" />
              </div>
              <button type="button" className="sr-btn sr-p" disabled={link.trim() === ''} onClick={addLink} data-testid="va-add-link">Add video</button>
              {bad ? <div className="sr-note" role="alert" style={{ color: 'var(--sr-bad)', marginTop: 6 }} data-testid="va-link-bad">{VA_COPY.ytBad}</div> : null}
              <div className="sr-note" style={{ marginTop: 8 }}>{VA_COPY.ytNote}</div>
            </>
          )}
          <div className="sr-cap" style={{ margin: '16px 0 6px' }}>What each step does</div>
          {VA_STEP_NOTES.map(([t, d], i) => (
            <div key={t} className="sr-chk">
              <div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>{i + 2}</div>
              <div><b>{t}</b><div className="sr-note">{d}</div></div><span />
            </div>
          ))}
        </div>
        <div className="sr-card sr-h">
          <div className="sr-row">
            <h3>{draft.title.trim() || draft.fileName || 'Player'}</h3><span className="sr-sp" />
            {draft.sourceKind === 'youtube' && draft.youtubeId !== null ? (
              <a className="sr-btn sr-s sr-a" target="_blank" rel="noopener noreferrer" href={`https://www.youtube.com/watch?v=${draft.youtubeId}`}>Open on YouTube</a>
            ) : null}
          </div>
          <div style={{ marginTop: 10, minHeight: has ? 0 : 200, background: has ? 'transparent' : 'var(--sr-shade2)', borderRadius: 10 }}
            data-testid="va-player" data-kind={draft.sourceKind}>
            {draft.sourceKind === 'youtube' && draft.youtubeId !== null ? (
              <iframe src={`https://www.youtube-nocookie.com/embed/${draft.youtubeId}`} title={draft.title.trim() || 'YouTube video'}
                style={{ width: '100%', aspectRatio: '16/9', border: 0, borderRadius: 10, display: 'block' }}
                allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen data-testid="va-youtube" data-video={draft.youtubeId} />
            ) : draft.sourceKind === 'file' && videoUrl !== null ? (
              <video src={videoUrl} controls preload="metadata" onLoadedMetadata={(e) => seconds(e.currentTarget.duration)}
                style={{ width: '100%', maxHeight: 420, borderRadius: 10, background: '#000', display: 'block' }} data-testid="va-video" />
            ) : draft.sourceKind === 'file' ? (
              <div className="sr-empty" style={{ padding: '40px 10px' }} data-testid="va-file-gone"><b>{draft.fileName}</b><br />{VA_COPY.fileGone}</div>
            ) : (
              <div className="sr-empty" style={{ padding: '70px 10px' }} data-testid="va-no-video">{VA_COPY.noVideo}</div>
            )}
          </div>
          {has ? (
            <div className="sr-row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
              <span className="sr-chip" data-testid="va-source-kind">{draft.sourceKind === 'youtube' ? 'YouTube' : 'Uploaded file'}</span>
              {api.stats.lengthFrom === 'video' && api.stats.length !== null ? <span className="sr-chip">{fmtTime(api.stats.length)}</span> : null}
              <span className="sr-sp" />
              <button type="button" className="sr-btn sr-s" onClick={() => { setVideo(null); edit({ sourceKind: 'none', youtubeId: null, fileName: null }); }}
                data-testid="va-remove-video">Remove video</button>
              <button type="button" className="sr-btn sr-s sr-p" onClick={() => go('tr')} data-testid="va-next-tr">Next: Transcript →</button>
            </div>
          ) : null}
        </div>
      </div>
      <SavedList api={api} />
    </>
  );
}

/** The studio's saved analyses: each opened by its id. */
function SavedList({ api }: { api: VaApi }): React.ReactElement {
  const { items, saved, open, busy, problem } = api;
  return (
    <div className="sr-card" style={{ marginTop: 14 }} data-testid="va-saved-list">
      <h3>Saved in this studio</h3>
      {items.length === 0 ? <div className="sr-empty" data-testid="va-saved-none">{VA_COPY.savedNone}</div> : (
        <table className="sr-tbl" style={{ marginTop: 8 }}>
          <thead><tr><th>Title</th><th>Video</th><th>Has</th><th>By</th><th>Changed</th><th /></tr></thead>
          <tbody>
            {items.map((it) => {
              const here = saved?.id === it.id;
              const has = ([['Transcript', it.hasTranscript], ['Analysis', it.hasAnalysis], ['Speakers', it.hasSpeakers], ['Script', it.hasScript]] as const)
                .filter(([, on]) => on);
              return (
                <tr key={it.id} data-testid="va-saved" data-analysis={it.id} aria-current={here ? 'true' : undefined}>
                  <td><b>{it.title ?? 'Untitled analysis'}</b></td>
                  <td className="sr-note">{it.sourceKind === 'youtube' ? 'YouTube' : it.sourceKind === 'file' ? it.fileName : 'None'}</td>
                  <td>{has.length === 0 ? <span className="sr-note">Nothing yet</span> : has.map(([l]) => <span key={l} className="sr-chip">{l}</span>)}</td>
                  <td>{it.by}</td>
                  <td className="sr-mono" style={{ whiteSpace: 'nowrap' }}>{dayOf(it.updatedAt)}</td>
                  <td>{here ? <span className="sr-chip sr-pri">Open</span> : (
                    <button type="button" className="sr-btn sr-s" disabled={busy.open === true} onClick={() => { void open(it.id); }} data-testid="va-open">Open</button>
                  )}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {problem.open === undefined ? null : <p className="sr-note" role="alert" style={{ color: 'var(--sr-bad)' }}>{problem.open}</p>}
    </div>
  );
}

/* ── 2 · Transcript ────────────────────────────────────────────────────── */

/** The browser's own speech recogniser, restarted after each phrase until stopped (lib/speech.ts). */
function useListen(onHeard: (text: string) => void, onProblem: (p: string | null) => void): {
  can: boolean; on: boolean; start: () => void; stop: () => void;
} {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const want = useRef(false);
  useEffect(() => {
    setCan(recognitionCtor() !== null);
    return () => { want.current = false; rec.current?.stop(); };
  }, []);
  const start = (): void => {
    const Ctor = recognitionCtor();
    if (Ctor === null) return;
    const r = new Ctor();
    r.lang = 'en-IN';
    r.interimResults = false;
    r.onresult = (e) => { const t = heard(e); if (t !== '') onHeard(t); };
    r.onerror = (e) => {
      if (e.error === 'no-speech') return; // a quiet stretch; it starts again when it ends
      want.current = false;
      setOn(false);
      onProblem(hearingProblem(e.error));
    };
    r.onend = () => {
      if (!want.current) { setOn(false); return; }
      try { r.start(); } catch { want.current = false; setOn(false); }
    };
    rec.current = r;
    want.current = true;
    onProblem(null);
    setOn(true);
    try { r.start(); } catch { want.current = false; setOn(false); onProblem('Your browser could not start listening.'); }
  };
  const stop = (): void => { want.current = false; rec.current?.stop(); setOn(false); };
  return { can, on, start, stop };
}

export function TranscriptStep({ api }: { api: VaApi }): React.ReactElement {
  const { draft, edit, append, stats: S, problem, setProblem, videoUrl, setVideoSeconds, importTranscript, busy } = api;
  const video = useRef<HTMLVideoElement | null>(null);
  const t0 = useRef(0);
  const [sources, setSources] = useState<TranscriptSource[] | null>(null);
  const [sourcesProblem, setSourcesProblem] = useState<string | null>(null);
  const listen = useListen(
    (text) => {
      const at = video.current !== null ? video.current.currentTime : (Date.now() - t0.current) / 1000;
      append(`[${fmtTime(at)}] ${text}`);
    },
    (p) => setProblem('listen', p),
  );
  const startListening = (): void => {
    t0.current = Date.now();
    void video.current?.play().catch(() => undefined);
    listen.start();
  };
  const loadSources = async (): Promise<void> => {
    setSourcesProblem(null);
    const r = await call<{ transcripts: TranscriptSource[] }>('/transcripts');
    if (r.ok && Array.isArray(r.body.transcripts)) setSources(r.body.transcripts);
    else setSourcesProblem(r.ok ? 'The transcripts could not be read.' : r.message);
  };
  const fromFile = async (f: File | undefined): Promise<void> => {
    if (f === undefined) return;
    edit({ transcript: importCaptions(await f.text()) });
  };
  const most = Math.max(1, ...S.perMinute);

  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)', gap: 16 }}>
      <div className="sr-card">
        <div className="sr-row" style={{ flexWrap: 'wrap' }}>
          <h3>Transcript</h3><span className="sr-sp" />
          <label className="sr-btn sr-s" style={{ cursor: 'pointer' }}>
            Import .srt / .vtt / .txt
            <input type="file" accept=".srt,.vtt,.txt,text/plain" style={{ display: 'none' }} data-testid="va-import-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void fromFile(f); }} />
          </label>
          <button type="button" className="sr-btn sr-s" onClick={() => { void loadSources(); }} data-testid="va-from-transcription">From Video transcription</button>
          {listen.can ? (
            <button type="button" className={`sr-btn sr-s${listen.on ? ' sr-p' : ''}`} onClick={listen.on ? listen.stop : startListening} data-testid="va-listen">
              {listen.on ? 'Stop listening' : 'Listen while it plays'}
            </button>
          ) : null}
          <button type="button" className="sr-btn sr-s" onClick={() => edit({ transcript: VA_EXAMPLE })} data-testid="va-example">Insert example</button>
          <button type="button" className="sr-btn sr-s" disabled={draft.transcript === ''} onClick={() => copy(draft.transcript)}>Copy</button>
        </div>
        {sources === null && sourcesProblem === null ? null : (
          <div className="sr-card" style={{ background: SR_COLOUR.white, margin: '10px 0', padding: 12 }} data-testid="va-sources">
            <div className="sr-row"><div className="sr-cap">Transcripts in Video transcription</div><span className="sr-sp" />
              <button type="button" className="sr-btn sr-s" onClick={() => { setSources(null); setSourcesProblem(null); }}>Close</button></div>
            {sourcesProblem !== null ? <p className="sr-note" role="alert" style={{ color: 'var(--sr-bad)' }}>{sourcesProblem}</p>
              : sources !== null && sources.length === 0 ? <div className="sr-empty" data-testid="va-sources-none">{VA_COPY.importNone}</div>
                : (sources ?? []).map((t) => (
                  <div key={t.id} className="sr-chk" style={{ gridTemplateColumns: '1fr auto' }} data-testid="va-source" data-transcript={t.id}>
                    <div><b>{t.title}</b><div className="sr-note">{t.folder} · {t.lines} line{t.lines === 1 ? '' : 's'} · {dayOf(t.updatedAt)}</div></div>
                    <button type="button" className="sr-btn sr-s sr-p" disabled={busy.import === true}
                      onClick={() => { void importTranscript(t.id).then(() => setSources(null)); }} data-testid="va-source-use">Use this</button>
                  </div>
                ))}
          </div>
        )}
        <div className="sr-note" style={{ margin: '6px 0 8px' }}>{VA_COPY.transcriptHelp}</div>
        {draft.sourceKind === 'file' && videoUrl !== null ? (
          <video ref={video} src={videoUrl} controls preload="metadata" onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration; setVideoSeconds(Number.isFinite(d) && d > 0 ? d : null);
          }} style={{ width: '100%', maxHeight: 220, borderRadius: 10, background: '#000', display: 'block', marginBottom: 8 }} />
        ) : null}
        <textarea className="sr-in" rows={16} value={draft.transcript} placeholder="Paste or type the transcript here…" aria-label="Transcript"
          onChange={(e) => edit({ transcript: e.target.value })} style={{ font: '13.5px/1.55 Inter' }} data-testid="va-transcript" />
        <div className="sr-note" style={{ marginTop: 6 }}>{listen.can ? VA_COPY.listenNote : VA_COPY.listenOff}</div>
        {problem.listen === undefined ? null : <p className="sr-note" role="alert" style={{ color: 'var(--sr-bad)' }}>{problem.listen}</p>}
      </div>
      <div className="sr-card" data-testid="va-glance">
        <h3>At a glance</h3>
        <div className="sr-note">{VA_COPY.counted}</div>
        <div className="sr-kpis" style={{ gridTemplateColumns: 'repeat(2,1fr)', marginTop: 8 }}>
          <Kpi l="Words" v={S.words} testid="va-words" />
          <Kpi l={S.lengthFrom === 'video' ? 'Length (the video’s)' : 'Length'} v={S.length === null ? '—' : fmtTime(S.length)} testid="va-length" />
          <Kpi l="Lines" v={S.lines} testid="va-lines" />
          <Kpi l="Pace" v={S.pace === null ? '—' : <>{S.pace}<small style={{ fontSize: 11 }}> wpm</small></>} testid="va-pace" />
        </div>
        {S.length === null && S.words > 0 ? <div className="sr-note" data-testid="va-length-unknown">{VA_COPY.lengthUnknown}</div> : null}
        {S.perMinute.length === 0 ? null : (
          <>
            <div className="sr-cap" style={{ margin: '12px 0 4px' }}>Words per minute of video</div>
            <svg viewBox={`0 0 ${S.perMinute.length * 12} 50`} style={{ width: '100%', height: 60 }} role="img"
              aria-label={`Words said in each minute: ${S.perMinute.join(', ')}`} data-testid="va-per-minute">
              {S.perMinute.map((w, m) => (
                <rect key={m} x={m * 12} y={50 - (w / most) * 46} width={10} height={(w / most) * 46} fill={SR_COLOUR.pri} opacity={0.75} />
              ))}
            </svg>
          </>
        )}
        <div className="sr-cap" style={{ margin: '12px 0 4px' }}>Most used words</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }} data-testid="va-top">
          {S.top.length === 0 ? <span className="sr-note">Nothing yet.</span>
            : S.top.map(([w, n]) => <span key={w} className="sr-chip" data-word={w}>{w} <b>{n}</b></span>)}
        </div>
      </div>
    </div>
  );
}

/* ── 3 · Analysis ──────────────────────────────────────────────────────── */

export function AnalysisStep({ api }: { api: VaApi }): React.ReactElement {
  const { draft, saved, stats: S } = api;
  if (draft.transcript.trim() === '') return <Need />;
  const a = saved?.analysis ?? null;
  return (
    <>
      <div className="sr-card" data-testid="va-analysis">
        <RunBar k="an" label="Analyse the transcript" hint={VA_COPY.analysisAsk} button={a === null ? 'Run the analysis' : 'Run it again'} api={api} />
        {a === null ? <div className="sr-empty" data-testid="va-analysis-none">{VA_COPY.analysisNone}</div> : (
          <>
            <ByLine by={a.by} api={api} testid="va-analysis-by" />
            <p style={{ font: '500 17px Inter', margin: '6px 0' }} data-testid="va-summary">{a.result.summary}</p>
            <div className="sr-grid sr-g3" style={{ margin: '10px 0' }}>
              {([['Tone', a.result.tone], ['Genre / form', a.result.form], ['Audience', a.result.audience]] as const).map(([l, v]) => (
                <div key={l} className="sr-kpi"><div className="sr-l">{l}</div><div className="sr-n" style={{ fontSize: 13, color: 'var(--sr-ink)' }}>{v}</div></div>
              ))}
            </div>
            <div className="sr-grid sr-g2">
              <div>
                <div className="sr-cap" style={{ marginBottom: 6 }}>Themes</div>
                {a.result.themes.map((t, i) => (
                  <div key={`t${i}`} className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>•</div><div><b>{t.title}</b><div className="sr-note">{t.note}</div></div><span /></div>
                ))}
                <div className="sr-cap" style={{ margin: '12px 0 6px' }}>Structure</div>
                {a.result.structure.map((s, i) => (
                  <div key={`s${i}`} className="sr-chk">
                    <div className="sr-ic" style={{ background: 'var(--sr-och)' }}>{i + 1}</div>
                    <div><b>{s.label}</b> <span className="sr-mono" style={{ fontSize: 11, color: 'var(--sr-mut)' }}>{s.at}</span><div className="sr-note">{s.note}</div></div><span />
                  </div>
                ))}
              </div>
              <div>
                <div className="sr-cap" style={{ marginBottom: 6 }}>Key moments</div>
                {a.result.moments.map((m, i) => (
                  <div key={`m${i}`} className="sr-chk"><span className="sr-mono" style={{ color: 'var(--sr-pri)', fontSize: 12 }}>{m.at}</span><div>{m.what}</div><span /></div>
                ))}
                <div className="sr-cap" style={{ margin: '12px 0 6px' }}>For the costume designer</div>
                {a.result.costume.map((c, i) => (
                  <div key={`c${i}`} className="sr-chk"><div className="sr-ic" style={{ background: 'var(--sr-teal)' }}>✎</div><div>{c}</div><span /></div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="sr-card" style={{ marginTop: 14 }} data-testid="va-quick">
        <h3>Quick read (no AI)</h3>
        <div className="sr-note" style={{ margin: '4px 0 8px' }}>
          Counted from your text: {S.words} word{S.words === 1 ? '' : 's'}, {S.lines} line{S.lines === 1 ? '' : 's'}, {S.speakers.length} named speaker{S.speakers.length === 1 ? '' : 's'}.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {S.top.map(([w, n]) => <span key={w} className="sr-chip sr-pri">{w} {n}</span>)}
        </div>
      </div>
    </>
  );
}

/* ── 4 · Speakers ──────────────────────────────────────────────────────── */

export function SpeakersStep({ api }: { api: VaApi }): React.ReactElement {
  const { draft, saved, stats: S } = api;
  if (draft.transcript.trim() === '') return <Need />;
  const total = S.speakers.reduce((n, s) => n + s.words, 0);
  const turns = S.speakers.reduce((n, s) => n + s.turns, 0);
  const most = mostTalkative(S.speakers);
  const r = saved?.speakers ?? null;
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 16 }}>
      <div className="sr-card" data-testid="va-labels">
        <h3>From the labels in your transcript</h3>
        <div className="sr-note">{VA_COPY.counted}</div>
        {S.speakers.length === 0 ? <div className="sr-empty" data-testid="va-labels-none">{VA_COPY.labelsNone}</div> : (
          <>
            <div className="sr-kpis" style={{ gridTemplateColumns: 'repeat(3,1fr)', margin: '8px 0' }}>
              <Kpi l="People who spoke" v={S.speakers.length} testid="va-label-count" />
              <Kpi l="Total turns" v={turns} testid="va-label-turns" />
              <div className="sr-kpi"><div className="sr-l">Most talkative</div>
                <div className="sr-n" style={{ fontSize: 13, color: 'var(--sr-ink)' }} data-testid="va-label-most">{most.join(' and ') || '—'}</div></div>
            </div>
            <table className="sr-tbl">
              <thead><tr><th>Speaker</th><th>Turns</th><th>Words</th><th>Share of words</th></tr></thead>
              <tbody>
                {S.speakers.map((s) => {
                  const share = total === 0 ? 0 : Math.round((s.words / total) * 100);
                  return (
                    <tr key={s.name} data-testid="va-label" data-speaker={s.name}>
                      <td><b>{s.name}</b></td>
                      <td className="sr-mono" data-testid="va-label-turns-n">{s.turns}</td>
                      <td className="sr-mono" data-testid="va-label-words">{s.words}</td>
                      <td><div className="sr-row" style={{ gap: 6 }}><div className="sr-bar" style={{ flex: 1 }}><i style={{ width: `${share}%` }} /></div><span className="sr-mono">{share}%</span></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
      <div className="sr-card" data-testid="va-estimate">
        <RunBar k="spk" label="A model’s estimate" hint={VA_COPY.speakersAsk} button={r === null ? 'Run the estimate' : 'Run it again'} api={api} />
        {r === null ? <div className="sr-empty" data-testid="va-estimate-none">{VA_COPY.speakersNone}</div> : (
          <>
            <ByLine by={r.by} api={api} testid="va-estimate-by" />
            <div className="sr-kpis" style={{ gridTemplateColumns: 'repeat(2,1fr)', marginBottom: 8 }}>
              <Kpi l="Speakers estimated" v={r.result.count} testid="va-estimate-count" />
              <div className="sr-kpi"><div className="sr-l">The model’s confidence</div>
                <div className="sr-n" style={{ fontSize: 13, color: 'var(--sr-ink)' }} data-testid="va-estimate-confidence">{r.result.confidence}</div></div>
            </div>
            {S.speakers.length > 0 && S.speakers.length !== r.result.count ? (
              <div className="sr-note" style={{ color: 'var(--sr-och)', marginBottom: 6 }} data-testid="va-estimate-differs">
                Your labels name {S.speakers.length}; the estimate says {r.result.count}. The labels are yours and stay as they are.
              </div>
            ) : null}
            {r.result.speakers.map((s) => (
              <div key={s.label} className="sr-chk" data-testid="va-estimated" data-speaker={s.label}>
                <div className="sr-ic" style={{ background: 'var(--sr-pri)' }}>{s.label.slice(0, 1) || '?'}</div>
                <div><b>{s.label}</b> <span className="sr-note">{s.role}</span><div className="sr-note">{s.evidence}</div></div><span />
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/* ── 5 · Garments ──────────────────────────────────────────────────────── */

export function GarmentsStep({ api }: { api: VaApi }): React.ReactElement {
  const S = api.stats;
  const mentions = S.garments.reduce((n, g) => n + g.n, 0);
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.2fr)', gap: 16 }}>
      <div className="sr-card" data-testid="va-garments">
        <h3>Garments mentioned in the transcript</h3>
        <div className="sr-note" style={{ margin: '4px 0 8px' }}>Found by word. {VA_COPY.counted}</div>
        {S.garments.length === 0 ? <div className="sr-empty" data-testid="va-garments-none">{VA_COPY.garmentsNone}</div> : (
          <>
            <table className="sr-tbl">
              <thead><tr><th>Word</th><th>Times</th><th>First mention</th></tr></thead>
              <tbody>
                {S.garments.map((g) => (
                  <tr key={g.word} data-testid="va-garment" data-word={g.word}>
                    <td><b>{g.word}</b></td><td className="sr-mono" data-testid="va-garment-n">{g.n}</td><td className="sr-note">…{g.context}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sr-note" style={{ marginTop: 6 }} data-testid="va-garments-total">
              {S.garments.length} different garment word{S.garments.length === 1 ? '' : 's'}, {mentions} mention{mentions === 1 ? '' : 's'}.
            </div>
          </>
        )}
      </div>
      <div className="sr-card">
        <h3>Garments seen on screen</h3>
        <div className="sr-empty" data-testid="va-garments-seen">{VA_COPY.garmentsSeen}</div>
      </div>
    </div>
  );
}

/* ── 6 · Script ────────────────────────────────────────────────────────── */

const INPUT_WORDS: Readonly<Record<ScriptInput, string>> = { transcript: 'the transcript', analysis: 'the analysis', speakers: 'the speaker estimate' };
const listOf = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);

function ScriptByLine({ by }: { by: ScriptBy }): React.ReactElement {
  return (
    <div className="sr-note" style={{ marginTop: 6 }} data-testid="va-script-by" data-provider={by.provider} data-edited={by.edited ? 'true' : 'false'}>
      {writtenBy(by)}, as a {by.format}, from {listOf(by.used.map((u) => INPUT_WORDS[u]))}{by.revised ? ', revising the script before it' : ''}.
      {by.edited ? ` ${VA_COPY.scriptEdited}` : ''}
    </div>
  );
}

export function ScriptStep({ api }: { api: VaApi }): React.ReactElement {
  const { draft, edit, saved, busy, problem, run } = api;
  const [use, setUse] = useState<Record<ScriptInput, boolean>>({ transcript: true, analysis: true, speakers: true });
  const available: Record<ScriptInput, boolean> = {
    transcript: draft.transcript.trim() !== '', analysis: saved?.analysis != null, speakers: saved?.speakers != null,
  };
  const chosen = VA_INPUTS.map((i) => i.key).filter((k) => use[k] && available[k]);
  const ready = available.transcript;
  const writing = busy.scr === true;
  return (
    <div className="sr-grid" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.3fr)', gap: 16 }}>
      <div className="sr-card">
        <h3>Your remarks</h3>
        <div className="sr-note" style={{ margin: '4px 0 8px' }}>{VA_COPY.scriptAsk}</div>
        <div className="sr-cap" style={{ marginBottom: 6 }}>Output format</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }} role="group" aria-label="Output format">
          {VA_FORMATS.map((f) => (
            <button key={f} type="button" className={`sr-chip sr-chipb${draft.format === f ? ' sr-on' : ''}`} aria-pressed={draft.format === f}
              onClick={() => edit({ format: f })} data-testid="va-format" data-format={f}>{f}</button>
          ))}
        </div>
        <textarea className="sr-in" rows={7} value={draft.remarks} maxLength={4000} aria-label="Your remarks"
          placeholder="e.g. Turn this into a three-minute web series pilot with a darker tone, keep the two main speakers, add costume notes in brackets."
          onChange={(e) => edit({ remarks: e.target.value })} data-testid="va-remarks" />
        <div className="sr-cap" style={{ margin: '10px 0 6px' }}>Use as input</div>
        {VA_INPUTS.map((i) => (
          <label key={i.key} className="sr-row" style={{ margin: '3px 0', fontSize: 13, opacity: available[i.key] ? 1 : 0.45 }}>
            <input type="checkbox" checked={use[i.key] && available[i.key]} disabled={!available[i.key]}
              onChange={(e) => setUse((u) => ({ ...u, [i.key]: e.target.checked }))} data-testid="va-use" data-input={i.key} />
            {i.label}{available[i.key] ? '' : ' (not available yet)'}
          </label>
        ))}
        <div className="sr-row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" className="sr-btn sr-p" disabled={!ready || chosen.length === 0 || writing}
            onClick={() => { void run('scr', { use: chosen, revise: false }); }} data-testid="va-write">{writing ? 'Writing…' : 'Write script'}</button>
          {draft.script.trim() === '' ? null : (
            <button type="button" className="sr-btn" disabled={!ready || chosen.length === 0 || writing}
              onClick={() => { void run('scr', { use: chosen, revise: true }); }} data-testid="va-revise">Revise with my remarks</button>
          )}
        </div>
        {!ready ? <div className="sr-note" style={{ marginTop: 6 }}>{VA_COPY.scriptNeeds}</div> : null}
        {api.dirty && ready ? <div className="sr-note" style={{ marginTop: 6 }}>{VA_COPY.runSaves}</div> : null}
        {problem.scr === undefined ? null : (
          <div className="sr-note" role="alert" style={{ color: 'var(--sr-bad)', marginTop: 6 }} data-testid="va-run-scr-problem">{problem.scr}</div>
        )}
      </div>
      <div className="sr-card">
        <div className="sr-row"><h3>{draft.format}</h3><span className="sr-sp" />
          <button type="button" className="sr-btn sr-s" disabled={draft.script === ''} onClick={() => copy(draft.script)}>Copy</button></div>
        {saved?.scriptBy == null ? null : <ScriptByLine by={saved.scriptBy} />}
        <textarea className="sr-in" rows={24} value={draft.script} placeholder={VA_COPY.scriptPlaceholder} aria-label="Script" disabled={writing}
          onChange={(e) => edit({ script: e.target.value })} style={{ font: "13.5px/1.6 'JetBrains Mono',monospace", marginTop: 8 }} data-testid="va-script" />
      </div>
    </div>
  );
}
