'use client';

/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS — step 2, Script (his `vScript`, `drawPlayer`, `jump`).
 *
 * His player draws a figure at a made-up time. Here it is the person's own video: the file plays in this browser
 * (a YouTube video from YouTube), a line with a time moves the video there, Previous and Next walk the lines, and
 * the slider moves through the video. His scene filter is shown only once scenes are marked — there are no others.
 *
 * Two things his page does by itself are done here by the person, because nothing else could do them honestly:
 * MARK A SCENE where one starts, and CAPTURE A FRAME — the browser draws the picture on screen onto a canvas and
 * keeps it as one of the studio's pictures (routes/files.ts), then names it to the analysis by its file id. A
 * YouTube video cannot give its picture to a page, so it cannot be captured, and the page says so.
 */
import { useRef, useState } from 'react';

import { removeUploadedFile, uploadFile } from '../../lib/files';
import {
  VA_FORMATS, filterLines, lineAt, sceneAt, sceneLabel, sceneTitleAt, scriptText, timecode, writtenBy,
  type ScriptBy, type ScriptInput,
} from '../../lib/video-analysis';
import { VA_COPY, VA_INPUTS } from '../../lib/video-analysis-content';
import { toast } from '../Toast';
import { CopyFallback, useCopyOut, type VaApi } from './VideoAnalysisApp';

const YT_ORIGIN = 'https://www.youtube-nocookie.com';

export function ScriptTab({ api }: { api: VaApi }): React.ReactElement {
  const { draft, stats, videoUrl, setVideo, setVideoSeconds, videoSeconds, at, setAt, ranges, who, busy, flag, curate } = api;
  const items = stats.items;
  const video = useRef<HTMLVideoElement | null>(null);
  const yt = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  // A line chosen that has no time: it is the current line until the video moves.
  const [pinned, setPinned] = useState<number | null>(null);
  const [sceneId, setSceneId] = useState('');
  const [q, setQ] = useState('');
  const [frameProblem, setFrameProblem] = useState<string | null>(null);
  // The YouTube player opens where the page was; later moves go to it by message, so it is never reloaded.
  const [ytStart] = useState(() => Math.floor(at));
  const out = useCopyOut();

  const cur = pinned ?? lineAt(items, at);
  const curItem = cur >= 0 ? items[cur] : undefined;
  const range = ranges.find((r) => r.scene.id === sceneId) ?? null;
  const shown = filterLines(items, api.curation?.names ?? [], range, q);
  const end = Math.max(videoSeconds ?? 0, stats.length ?? 0);
  const playing = ranges.length === 0 ? null : sceneAt(ranges, at * 1000);
  const fileHere = draft.sourceKind === 'file' && videoUrl !== null;
  const youTube = draft.sourceKind === 'youtube' && draft.youtubeId !== null;

  const seek = (t: number): void => {
    setPinned(null);
    setAt(t);
    if (video.current !== null) video.current.currentTime = t;
    // The YouTube player takes a command by message when it is embedded with enablejsapi=1.
    yt.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [t, true] }), YT_ORIGIN);
  };
  const goLine = (i: number): void => {
    const it = items[i];
    if (it === undefined) return;
    if (it.t !== null) seek(it.t); else setPinned(i);
  };

  const markScene = async (): Promise<void> => {
    const r = await curate('/scenes', 'POST', { startMs: Math.round(at * 1000), title: sceneTitleAt(at) });
    if (r !== null) toast(`Scene marked at ${timecode(at)}`);
  };

  const capture = async (): Promise<void> => {
    const v = video.current;
    if (v === null || v.videoWidth === 0) return;
    setFrameProblem(null);
    flag('frame', true);
    try {
      const scale = Math.min(1, 1280 / v.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      const g = canvas.getContext('2d');
      if (g === null) { setFrameProblem('This browser could not draw the frame.'); return; }
      g.drawImage(v, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
      if (blob === null) { setFrameProblem('This browser could not draw the frame.'); return; }
      const atMs = Math.round(v.currentTime * 1000);
      const file = new File([blob], `frame-${timecode(v.currentTime).replace(/:/g, '-')}.jpg`, { type: 'image/jpeg' });
      const up = await uploadFile(file, { kind: 'picture' });
      if (!up.ok) { setFrameProblem(up.error); return; }
      const speaker = curItem?.speaker ?? null;
      const kept = await curate('/frames', 'POST', { fileId: up.file.id, atMs, ...(speaker === null ? {} : { speakerLabel: speaker }) });
      // A picture no frame names is let go, so a refused frame leaves nothing behind.
      if (kept === null) { void removeUploadedFile(up.file.id); return; }
      toast(`Frame captured at ${timecode(atMs / 1000)}`);
    } finally {
      flag('frame', false);
    }
  };

  return (
    <>
      <div className="va-g" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
        <div className="va-bx">
          <div className="va-pframe" data-testid="va-player" data-kind={fileHere ? 'file' : youTube ? 'youtube' : 'none'}>
            {fileHere ? (
              <video ref={video} src={videoUrl} controls preload="auto" data-testid="va-video"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  setVideoSeconds(Number.isFinite(d) && d > 0 ? d : null);
                  if (at > 0) e.currentTarget.currentTime = at;
                }}
                onLoadedData={() => setReady(true)}
                onTimeUpdate={(e) => { setAt(e.currentTarget.currentTime); if (!e.currentTarget.paused) setPinned(null); }}
                onSeeked={(e) => setAt(e.currentTarget.currentTime)} />
            ) : youTube ? (
              <iframe ref={yt} title={draft.title.trim() || 'YouTube video'} data-testid="va-youtube" data-video={draft.youtubeId ?? ''}
                src={`${YT_ORIGIN}/embed/${draft.youtubeId ?? ''}?enablejsapi=1&start=${ytStart}`}
                allow="accelerometer; encrypted-media; picture-in-picture" allowFullScreen />
            ) : (
              <div className="va-empty" data-testid="va-no-player">
                {draft.sourceKind === 'file' ? (
                  <>
                    <b>{draft.fileName}</b>
                    <span>{VA_COPY.fileGone}</span>
                    <label className="va-btn va-w va-sm va-file">
                      Choose the file
                      <input type="file" accept="video/*" data-testid="va-file-again"
                        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) setVideo(f); }} />
                    </label>
                  </>
                ) : <span>{VA_COPY.noVideo}</span>}
              </div>
            )}
            <span className="va-pbadge" data-testid="va-at">{timecode(at)}</span>
            {playing === null ? null : <span className="va-pscene" data-testid="va-playing-scene">{sceneLabel(playing)}</span>}
            {curItem === undefined || curItem.text === '' ? null : (
              <div className="va-psub" data-testid="va-sub"><b>{who(curItem.speaker)}</b>{curItem.text}</div>
            )}
          </div>
          <input type="range" min={0} max={Math.max(1, Math.ceil(end))} step={1} value={Math.min(Math.round(at), Math.max(1, Math.ceil(end)))}
            disabled={end === 0} onChange={(e) => seek(Number(e.target.value))} aria-label="Position in the video" data-testid="va-slider" />
          <div className="va-row">
            <button type="button" className="va-btn va-w va-sm" disabled={items.length === 0 || cur <= 0} onClick={() => goLine(cur - 1)} data-testid="va-prev">Previous line</button>
            <button type="button" className="va-btn va-w va-sm" disabled={items.length === 0 || cur >= items.length - 1} onClick={() => goLine(cur + 1)} data-testid="va-next">Next line</button>
            <span className="va-eyebrow" data-testid="va-line-of">{cur < 0 ? `${items.length} line${items.length === 1 ? '' : 's'}` : `Line ${cur + 1} of ${items.length}`}</span>
            <span className="va-sp" />
            <button type="button" className="va-btn va-w va-sm" disabled={busy.curate === true} onClick={() => { void markScene(); }} data-testid="va-mark-scene">
              Mark a scene here
            </button>
            <button type="button" className="va-btn va-sm" disabled={!fileHere || !ready || busy.frame === true} onClick={() => { void capture(); }} data-testid="va-capture">
              {busy.frame === true ? 'Capturing…' : 'Capture this frame'}
            </button>
          </div>
          {youTube ? <p className="va-small" data-testid="va-yt-frames">{VA_COPY.ytFrames}</p> : null}
          {frameProblem === null ? null : <p className="va-small va-bad" role="alert" data-testid="va-frame-problem">{frameProblem}</p>}
        </div>

        <div className="va-bx">
          <div className="va-row" style={{ marginBottom: 10 }}>
            {ranges.length === 0 ? null : (
              <select value={sceneId} onChange={(e) => setSceneId(e.target.value)} aria-label="Scene" data-testid="va-scene-filter">
                <option value="">All scenes</option>
                {ranges.map((r) => <option key={r.scene.id} value={r.scene.id}>{sceneLabel(r)}</option>)}
              </select>
            )}
            <div style={{ flex: 1, minWidth: 160 }}>
              <input type="search" placeholder="Search the script" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the script" data-testid="va-search" />
            </div>
            <span className="va-eyebrow" data-testid="va-line-count">{shown.length} line{shown.length === 1 ? '' : 's'}</span>
            <button type="button" className="va-btn va-w va-sm" disabled={shown.length === 0}
              onClick={() => out.copy(scriptText(shown.flatMap((n) => { const it = items[n]; return it === undefined ? [] : [it]; }), api.curation?.names ?? []))}
              data-testid="va-copy-script">Copy script</button>
          </div>
          <CopyFallback text={out.text} clear={out.clear} />
          {items.length > 0 && !stats.timed ? <p className="va-small" data-testid="va-untimed">{VA_COPY.untimed}</p> : null}
          <div className="va-lines" data-testid="va-lines">
            {items.length === 0 ? <p className="va-s" style={{ padding: 14 }}>{VA_COPY.noLines}</p>
              : shown.length === 0 ? <p className="va-s" style={{ padding: 14 }}>{VA_COPY.noLinesMatch}</p>
                : shown.map((n) => {
                  const it = items[n];
                  if (it === undefined) return null;
                  // A line's place in the transcript is its identity here: the rows hold no state of their own.
                  return (
                    <button key={n} type="button" className={`va-ln${n === cur ? ' va-on' : ''}`} aria-current={n === cur ? 'true' : undefined}
                      onClick={() => goLine(n)} data-testid="va-line" data-line={n}>
                      <span className="va-tc">{it.t === null ? '—' : timecode(it.t)}</span>
                      <span className="va-who">{it.speaker === null ? '' : who(it.speaker)}</span>
                      <span className="va-tx">{it.text}</span>
                    </button>
                  );
                })}
          </div>
        </div>
      </div>
      <ScriptWriter api={api} />
    </>
  );
}

/* ── kept from his 7 December page: a new script written from the video ── */

const INPUT_WORDS: Readonly<Record<ScriptInput, string>> = { transcript: 'the transcript', analysis: 'the analysis', speakers: 'the speaker estimate' };
const listOf = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`);

function ScriptByLine({ by }: { by: ScriptBy }): React.ReactElement {
  return (
    <p className="va-small" data-testid="va-script-by" data-provider={by.provider} data-edited={by.edited ? 'true' : 'false'}>
      {writtenBy(by)}, as a {by.format}, from {listOf(by.used.map((u) => INPUT_WORDS[u]))}{by.revised ? ', revising the script before it' : ''}.
      {by.edited ? ` ${VA_COPY.scriptEdited}` : ''}
    </p>
  );
}

function ScriptWriter({ api }: { api: VaApi }): React.ReactElement {
  const { draft, edit, saved, busy, problem, run } = api;
  const [use, setUse] = useState<Record<ScriptInput, boolean>>({ transcript: true, analysis: true, speakers: true });
  const available: Record<ScriptInput, boolean> = {
    transcript: draft.transcript.trim() !== '', analysis: saved?.analysis != null, speakers: saved?.speakers != null,
  };
  const chosen = VA_INPUTS.map((i) => i.key).filter((k) => use[k] && available[k]);
  const writing = busy.scr === true;
  const out = useCopyOut();
  return (
    <details className="va-bx va-mt" data-testid="va-writer" open={draft.script.trim() !== '' ? true : undefined}>
      <summary className="va-h3" style={{ cursor: 'pointer', margin: 0 }}>Write a new script from this video</summary>
      <p className="va-s" style={{ marginTop: 6 }}>{VA_COPY.scriptAsk}</p>
      <div className="va-g va-g2">
        <div className="va-g">
          <span className="va-eyebrow">Output format</span>
          <div className="va-tg" role="group" aria-label="Output format">
            {VA_FORMATS.map((f) => (
              <button key={f} type="button" className={`va-chip${draft.format === f ? ' va-k' : ''}`} aria-pressed={draft.format === f}
                onClick={() => edit({ format: f })} data-testid="va-format" data-format={f}>{f}</button>
            ))}
          </div>
          <textarea rows={5} value={draft.remarks} maxLength={4000} aria-label="Your remarks" placeholder="e.g. A three-minute web series pilot with a darker tone; add costume notes in brackets."
            onChange={(e) => edit({ remarks: e.target.value })} data-testid="va-remarks" />
          <span className="va-eyebrow">Use as input</span>
          {VA_INPUTS.map((i) => (
            <label key={i.key} className="va-row" style={{ gap: 6, fontSize: 12.5, opacity: available[i.key] ? 1 : 0.45 }}>
              <input type="checkbox" checked={use[i.key] && available[i.key]} disabled={!available[i.key]}
                onChange={(e) => setUse((u) => ({ ...u, [i.key]: e.target.checked }))} data-testid="va-use" data-input={i.key} />
              {i.label}{available[i.key] ? '' : ' (not available yet)'}
            </label>
          ))}
          <div className="va-row">
            <button type="button" className="va-btn va-sm" disabled={!available.transcript || chosen.length === 0 || writing}
              onClick={() => { void run('scr', { use: chosen, revise: false }); }} data-testid="va-write">{writing ? 'Writing…' : 'Write script'}</button>
            {draft.script.trim() === '' ? null : (
              <button type="button" className="va-btn va-w va-sm" disabled={!available.transcript || chosen.length === 0 || writing}
                onClick={() => { void run('scr', { use: chosen, revise: true }); }} data-testid="va-revise">Revise with my remarks</button>
            )}
          </div>
          {problem.scr === undefined ? null : <p className="va-small va-bad" role="alert" data-testid="va-run-scr-problem">{problem.scr}</p>}
        </div>
        <div className="va-g">
          <div className="va-row"><span className="va-eyebrow">{draft.format}</span><span className="va-sp" />
            <button type="button" className="va-btn va-w va-sm" disabled={draft.script === ''} onClick={() => out.copy(draft.script)}>Copy</button></div>
          <CopyFallback text={out.text} clear={out.clear} />
          {saved?.scriptBy == null ? null : <ScriptByLine by={saved.scriptBy} />}
          <textarea className="va-transcript" rows={14} value={draft.script} placeholder={VA_COPY.scriptPlaceholder} aria-label="Script" disabled={writing}
            onChange={(e) => edit({ script: e.target.value })} data-testid="va-script" />
        </div>
      </div>
    </details>
  );
}
