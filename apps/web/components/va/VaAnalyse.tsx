'use client';

/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS — step 1, Analyse (his `vAnalyse`), and How it works (his `vHow`).
 *
 * His Analyse ignores the file and the link and runs a made-up film. Here the file plays in this browser, the link
 * is a YouTube video, the transcript is the person's, and his checklist lists only what the button really does,
 * each stage in its real state: save, count the times and labels (no AI), then a model's summary and a model's
 * speaker estimate, each under the model's name. His six counts are counted from what is kept; one with nothing
 * to count yet is a dash with the reason, never a 0 that reads as a fact about the video.
 */
import { useEffect, useRef, useState } from 'react';

import { heard, hearingProblem, recognitionCtor, type Recognition } from '../../lib/speech';
import {
  EMPTY_CURATION, countTiles, dayOf, fmtTime, importCaptions, speakerLabels, writtenBy, youTubeIdOf,
  type RunBy, type TranscriptSource,
} from '../../lib/video-analysis';
import { VA_COPY, VA_EXAMPLE, VA_HOW, VA_LIMITS, VA_STAGES, VA_TAB_NOTES, type VaStageKey } from '../../lib/video-analysis-content';
import { call } from './call';
import type { VaApi } from './VideoAnalysisApp';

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

type StageState = 'wait' | 'run' | 'done' | 'fail' | 'stale';
const STATE_WORD: Readonly<Record<StageState, string>> = { wait: 'Waiting', run: 'Working', done: 'Done', fail: 'Not done', stale: 'Out of date' };

/** A model's answer is out of date when the API says the transcript moved on, or words were typed since and not saved. */
const staleOf = (by: RunBy, api: VaApi): boolean => by.stale || (api.saved !== null && api.draft.transcript !== api.saved.transcript);

/** Each stage of the checklist in its real state, and the line under it. */
function stages(api: VaApi): { key: VaStageKey; label: string; state: StageState; why: string | null }[] {
  const { saved, dirty, busy, problem, stats } = api;
  const savedNow = saved !== null && !dirty;
  const model = (k: 'an' | 'spk', by: RunBy | null): { state: StageState; why: string | null } => {
    if (busy[k] === true) return { state: 'run', why: null };
    if (problem[k] !== undefined) return { state: 'fail', why: problem[k] ?? null };
    if (by === null) return { state: 'wait', why: null };
    return staleOf(by, api) ? { state: 'stale', why: VA_COPY.stale } : { state: 'done', why: `${writtenBy(by)}.` };
  };
  const labels = speakerLabels(stats.items, []).length;
  return VA_STAGES.map((s) => {
    switch (s.key) {
      case 'save':
        return { ...s, ...(busy.save === true ? { state: 'run' as const, why: null }
          : problem.save !== undefined ? { state: 'fail' as const, why: problem.save }
            : savedNow ? { state: 'done' as const, why: null }
              : { state: 'wait' as const, why: saved === null ? null : 'Changes not saved yet.' }) };
      case 'count':
        return { ...s, state: savedNow ? 'done' : 'wait', why: savedNow
          ? `${stats.lines} line${stats.lines === 1 ? '' : 's'}, ${labels} speaker label${labels === 1 ? '' : 's'}, ${stats.timed ? 'with times' : 'no times'}.` : null };
      case 'an': return { ...s, ...model('an', saved?.analysis?.by ?? null) };
      default: return { ...s, ...model('spk', saved?.speakers?.by ?? null) };
    }
  });
}

export function AnalyseTab({ api }: { api: VaApi }): React.ReactElement {
  const { draft, edit, append, videoUrl, setVideo, setVideoSeconds, saved, busy, problem, setProblem, importTranscript, dirty } = api;
  const [link, setLink] = useState('');
  const [bad, setBad] = useState(false);
  const [sources, setSources] = useState<TranscriptSource[] | null>(null);
  const [sourcesProblem, setSourcesProblem] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const t0 = useRef(0);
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

  const list = stages(api);
  const done = list.filter((s) => s.state === 'done').length;
  const running = busy.all === true || busy.save === true || busy.an === true || busy.spk === true;
  const ranBefore = saved?.analysis != null && saved.speakers != null;
  const tiles = countTiles(api.stats.items, api.curation ?? EMPTY_CURATION);

  return (
    <>
      <div className="va-g va-g2">
        <div className="va-bx">
          <h2 className="va-h2">Analyse a video</h2>
          <p className="va-s">Choose a file or paste a YouTube link, add its transcript, and run the analysis.</p>
          <div className="va-g">
            <label className="va-eyebrow" htmlFor="va-title">Title (optional)</label>
            <input id="va-title" type="text" value={draft.title} maxLength={200} placeholder="e.g. Costume test, Act II"
              onChange={(e) => edit({ title: e.target.value })} data-testid="va-title" />
            <label className="va-eyebrow" htmlFor="va-file">Upload a video file</label>
            <input id="va-file" type="file" accept="video/*" data-testid="va-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; chosen(f); }} />
            <span className="va-small">{VA_COPY.fileStays}</span>
            <label className="va-eyebrow" htmlFor="va-link">Or paste a YouTube link</label>
            <div className="va-row">
              <div style={{ flex: 1, minWidth: 160 }}>
                <input id="va-link" type="url" value={link} placeholder="https://www.youtube.com/watch?v=…"
                  onChange={(e) => { setLink(e.target.value); setBad(false); }} data-testid="va-link" />
              </div>
              <button type="button" className="va-btn va-w va-sm" disabled={link.trim() === ''} onClick={addLink} data-testid="va-add-link">Add link</button>
            </div>
            {bad ? <span className="va-small va-bad" role="alert" data-testid="va-link-bad">{VA_COPY.ytBad}</span> : null}
            {draft.sourceKind === 'none' ? null : (
              <div className="va-row" data-testid="va-source" data-kind={draft.sourceKind}>
                <span className="va-chip va-k">{draft.sourceKind === 'youtube' ? `YouTube · ${draft.youtubeId ?? ''}` : `File · ${draft.fileName ?? ''}`}</span>
                {draft.sourceKind === 'file' && videoUrl === null ? <span className="va-small" data-testid="va-file-gone">{VA_COPY.fileGone}</span> : null}
                <span className="va-sp" />
                <button type="button" className="va-btn va-w va-sm" onClick={() => { setVideo(null); edit({ sourceKind: 'none', youtubeId: null, fileName: null }); }}
                  data-testid="va-remove-video">Remove video</button>
              </div>
            )}
            {draft.sourceKind === 'file' && videoUrl !== null ? (
              <video ref={video} src={videoUrl} controls preload="metadata" style={{ width: '100%', maxHeight: 220, borderRadius: 12, background: '#000' }}
                onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setVideoSeconds(Number.isFinite(d) && d > 0 ? d : null); }}
                data-testid="va-video-preview" />
            ) : null}

            <span className="va-eyebrow" style={{ marginTop: 6 }}>Transcript</span>
            <div className="va-row" style={{ gap: 6 }}>
              <label className="va-btn va-w va-sm va-file">
                Import .srt / .vtt / .txt
                <input type="file" accept=".srt,.vtt,.txt,text/plain" data-testid="va-import-file"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void fromFile(f); }} />
              </label>
              <button type="button" className="va-btn va-w va-sm" onClick={() => { void loadSources(); }} data-testid="va-from-transcription">From Video transcription</button>
              {listen.can ? (
                <button type="button" className={`va-btn va-sm${listen.on ? '' : ' va-w'}`} onClick={listen.on ? listen.stop : startListening} data-testid="va-listen">
                  {listen.on ? 'Stop listening' : 'Listen while it plays'}
                </button>
              ) : null}
              <button type="button" className="va-btn va-w va-sm" onClick={() => edit({ transcript: VA_EXAMPLE })} data-testid="va-example">Insert example</button>
            </div>
            {sources === null && sourcesProblem === null ? null : (
              <div className="va-item" data-testid="va-sources">
                <div className="va-row"><span className="va-eyebrow">Transcripts in Video transcription</span><span className="va-sp" />
                  <a className="va-small" href="/transcription?tab=transcripts">Open Video transcription</a>
                  <button type="button" className="va-btn va-w va-sm" onClick={() => { setSources(null); setSourcesProblem(null); }}>Close</button></div>
                {sourcesProblem !== null ? <p className="va-small va-bad" role="alert">{sourcesProblem}</p>
                  : sources !== null && sources.length === 0 ? <p className="va-s" data-testid="va-sources-none">{VA_COPY.importNone}</p>
                    : (sources ?? []).map((t) => (
                      <div key={t.id} className="va-row" style={{ marginTop: 6 }} data-testid="va-source-transcript" data-transcript={t.id}>
                        <div style={{ flex: 1, minWidth: 0 }}><b>{t.title}</b>
                          <span className="va-small">{t.folder} · {t.lines} line{t.lines === 1 ? '' : 's'} · {dayOf(t.updatedAt)}</span></div>
                        <button type="button" className="va-btn va-sm" disabled={busy.import === true}
                          onClick={() => { void importTranscript(t.id).then(() => setSources(null)); }} data-testid="va-source-use">Use this</button>
                      </div>
                    ))}
              </div>
            )}
            <textarea className="va-transcript" rows={10} value={draft.transcript} placeholder="Paste or type the transcript here…" aria-label="Transcript"
              onChange={(e) => edit({ transcript: e.target.value })} data-testid="va-transcript" />
            <span className="va-small">{VA_COPY.transcriptHelp}{listen.can ? ` ${VA_COPY.listenNote}` : ''}</span>
            {problem.listen === undefined ? null : <span className="va-small va-bad" role="alert">{problem.listen}</span>}
            <div className="va-row" style={{ marginTop: 4 }}>
              <button type="button" className="va-btn" disabled={running || draft.transcript.trim() === ''} onClick={() => { void api.runAll(); }} data-testid="va-run">
                {running ? 'Working…' : ranBefore ? 'Run again' : 'Run the analysis'}
              </button>
              <span className="va-eyebrow">{draft.transcript.trim() === '' ? VA_COPY.needTranscript : dirty ? VA_COPY.runSaves : ''}</span>
            </div>
          </div>
        </div>

        <div className="va-bx">
          <h3 className="va-h3">Progress</h3>
          <div className="va-bar" aria-hidden="true"><i style={{ transform: `scaleX(${done / list.length})` }} /></div>
          <ul className="va-chk" aria-live="polite" data-testid="va-checklist">
            {list.map((s) => (
              <li key={s.key} className={s.state === 'run' ? 'va-run' : s.state === 'done' ? 'va-done' : s.state === 'fail' ? 'va-fail' : undefined}
                data-testid="va-stage" data-stage={s.key} data-state={s.state}>
                <span className="va-d" />
                <span style={{ minWidth: 0 }}>{s.label}{s.why === null ? null : <span className="va-why" role={s.state === 'fail' ? 'alert' : undefined}>{s.why}</span>}</span>
                <span className="va-w">{STATE_WORD[s.state]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {saved === null ? null : (
        <div className="va-bx va-mt" data-testid="va-tiles">
          <div className="va-g va-g6">
            {tiles.map((t) => (
              <div key={t.key} className="va-tile" data-testid="va-tile" data-tile={t.key} data-value={t.value === null ? '' : String(t.value)}>
                <b>{t.value === null ? '—' : t.value}</b><span>{t.label}</span><small>{t.from}</small>
              </div>
            ))}
          </div>
          <div className="va-row" style={{ marginTop: 12 }}>
            <button type="button" className="va-btn" onClick={() => api.go('script')} data-testid="va-next-script">Next: read the script</button>
          </div>
        </div>
      )}

      {saved === null ? null : <ModelWrote api={api} />}

      <div className="va-bx va-mt">
        <h3 className="va-h3">What you do in each tab</h3>
        <ol className="va-how">
          {VA_TAB_NOTES.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}
        </ol>
      </div>
    </>
  );
}

/** Who wrote a model's answer and when; and whether the transcript has moved on since it was read. */
function ByLine({ by, api, testid }: { by: RunBy; api: VaApi; testid: string }): React.ReactElement {
  const stale = staleOf(by, api);
  return (
    <p className="va-small" data-testid={testid} data-provider={by.provider} data-stale={stale ? 'true' : 'false'}>
      {writtenBy(by)}.{by.trimmed ? ` ${VA_COPY.trimmed(by.readChars ?? null)}` : ''}
      {stale ? <span className="va-bad" data-testid={`${testid}-stale`}> {VA_COPY.stale}</span> : null}
    </p>
  );
}

/** The 7 December model steps' answers, kept: the summary and the speaker estimate, each under the model's name. */
function ModelWrote({ api }: { api: VaApi }): React.ReactElement {
  const a = api.saved?.analysis ?? null;
  const s = api.saved?.speakers ?? null;
  const labels = speakerLabels(api.stats.items, []).length;
  return (
    <div className="va-bx va-mt" data-testid="va-model">
      <h3 className="va-h3">What the model wrote</h3>
      {a === null && s === null ? <p className="va-s" data-testid="va-model-none">{VA_COPY.modelNone}</p> : null}
      <div className="va-g va-g2">
        {a === null ? null : (
          <div data-testid="va-analysis">
            <ByLine by={a.by} api={api} testid="va-analysis-by" />
            <p style={{ font: '500 15px var(--va-fb)', margin: '4px 0 8px' }} data-testid="va-summary">{a.result.summary}</p>
            <div className="va-tg"><b>Tone</b><span className="va-chip">{a.result.tone}</span></div>
            <div className="va-tg"><b>Form</b><span className="va-chip">{a.result.form}</span></div>
            <div className="va-tg"><b>Audience</b><span className="va-chip">{a.result.audience}</span></div>
            <span className="va-eyebrow" style={{ display: 'block', margin: '10px 0 4px' }}>Themes</span>
            <ul className="va-bl">{a.result.themes.map((t, i) => <li key={`t${i}`}><b>{t.title}.</b> {t.note}</li>)}</ul>
            <span className="va-eyebrow" style={{ display: 'block', margin: '10px 0 4px' }}>Key moments</span>
            <ul className="va-bl">{a.result.moments.map((m, i) => <li key={`m${i}`}><span className="va-small" style={{ display: 'inline' }}>{m.at}</span> {m.what}</li>)}</ul>
            <span className="va-eyebrow" style={{ display: 'block', margin: '10px 0 4px' }}>For the costume designer</span>
            <ul className="va-bl">{a.result.costume.map((c, i) => <li key={`c${i}`}>{c}</li>)}</ul>
          </div>
        )}
        {s === null ? null : (
          <div data-testid="va-estimate">
            <ByLine by={s.by} api={api} testid="va-estimate-by" />
            <div className="va-g va-g2" style={{ marginBottom: 8 }}>
              <div className="va-tile"><b data-testid="va-estimate-count">{s.result.count}</b><span>Speakers estimated</span></div>
              <div className="va-tile"><b style={{ fontSize: 20 }} data-testid="va-estimate-confidence">{s.result.confidence}</b><span>The model’s confidence</span></div>
            </div>
            {labels > 0 && labels !== s.result.count ? (
              <p className="va-small" data-testid="va-estimate-differs">
                Your labels name {labels}; the estimate says {s.result.count}. The labels are yours and stay as they are.
              </p>
            ) : null}
            <ul className="va-bl">
              {s.result.speakers.map((p) => (
                <li key={p.label} data-testid="va-estimated" data-speaker={p.label}><b>{p.label}</b> · {p.role}<span className="va-small">{p.evidence}</span></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** His How it works (`PIPE`, `LIMITS`), for what this page really does. */
export function HowTab(): React.ReactElement {
  return (
    <>
      <div className="va-bx" data-testid="va-how">
        <h2 className="va-h2">How it works</h2>
        <p className="va-s">Each step, what it does here, and who does it.</p>
        <div className="va-g va-gb">
          {VA_HOW.map((h, n) => (
            <div key={h.title} className="va-pc">
              <span className="va-eyebrow">Step {String(n + 1).padStart(2, '0')}</span>
              <b style={{ marginTop: 2 }}>{h.title}</b>
              <span>{h.body}</span>
              <div style={{ marginTop: 8 }}><span className="va-chip va-k">{h.who}</span></div>
            </div>
          ))}
        </div>
      </div>
      <div className="va-bx va-mt">
        <h3 className="va-h3">Limits and rules</h3>
        <ul className="va-bl">{VA_LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      </div>
    </>
  );
}
