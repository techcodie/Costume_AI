'use client';

/**
 * AUDIO TRANSCRIPTIONS as sir's prototype draws it: load a cassette, read it back. A strip of recordings, the player
 * with its waveform and markers, the transcript (as lines, or as pages of a document) and the reel bar that takes a
 * dropped recording or a question.
 *
 * The recordings and transcripts are Video transcription's, in its audio mode: same kept collection, same
 * transcription job, same printed page. The markers, speakers and answers are word rules (lib/audio-studio.ts).
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { MARKS, SAMPLE_LINES, SPEAKER_COLORS, countMarks, findInLines, renameSpeaker, secondsAt, speakersOf, spoken, tagsOf, type MarkKey } from '../lib/audio-studio';
import { useFeatures, isOff } from '../lib/features';
import { fileUrl, uploadFile } from '../lib/files';
import { newId } from '../lib/new-id';
import {
  DEFAULT_FOLDER, EMPTY_TRANSCRIPTION, TRANSCRIPTION, formatTime, isAudio, mediaOfTranscript, parseTranscript,
  type Transcript, type TranscriptionDoc, type TranscriptVideo,
} from '../lib/transcripts';
import { useKeptCollection } from '../lib/use-kept-collection';
import { active, progressText, provenanceLine, useTranscription } from '../lib/use-transcription';
import { FeatureOff } from './FeatureOff';
import { KeptImports } from './KeptImports';
import { RecordNote } from './RecordNote';

/* Audio files are kept up to 100 MB (FILE_RULES.audio in the API's files route). */
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const PER_PAGE = 11;
const DESIGNS = ['Pin', 'Dot', 'Tag'] as const;
const escapeHtml = (t: string): string => t.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

export function AudioStudio({ orgId, transcriptId }: { orgId: string; transcriptId: string | null }): React.ReactElement {
  const { state, value: doc, save, error, reload } = useKeptCollection<TranscriptionDoc>(TRANSCRIPTION, null, EMPTY_TRANSCRIPTION);
  const write = (next: TranscriptionDoc): void => { void save(next); };
  const ready = state === 'ready';

  const recordings = doc.videos.filter(isAudio);
  const orphans = doc.transcripts.filter((t) => mediaOfTranscript(doc, t) === 'audio' && !recordings.some((v) => v.id === t.videoId));
  const [picked, setPicked] = useState<string | null>(null);
  const [sample, setSample] = useState(false);
  const fromLink = transcriptId === null ? undefined : doc.transcripts.find((t) => t.id === transcriptId);
  const key = picked ?? (fromLink === undefined ? recordings[0]?.id ?? orphans[0]?.id : recordings.find((v) => v.id === fromLink.videoId)?.id ?? fromLink.id) ?? null;
  const video: TranscriptVideo | undefined = sample ? undefined : recordings.find((v) => v.id === key);
  const kept: Transcript | undefined = sample ? undefined : video !== undefined ? doc.transcripts.find((t) => t.videoId === video.id) : orphans.find((t) => t.id === key);
  const lines = sample ? SAMPLE_LINES : kept?.lines ?? [];
  const name = sample ? 'Weekly meeting (sample)' : video?.title ?? kept?.title ?? null;

  const [mark, setMark] = useState<MarkKey>('speakers');
  const [design, setDesign] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [fix, setFix] = useState(false);
  const [asDoc, setAsDoc] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [ask, setAsk] = useState('');
  const [chat, setChat] = useState<{ id: string; q: string; answer: string; hits: { id: string; at: string; text: string }[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const asker = useRef<HTMLInputElement>(null);

  const fileId = video?.fileId ?? '';
  useEffect(() => {
    setUrl(null); setMissing(false); setPeaks(null); setTime(0); setLength(0); setPlaying(false); setChat([]);
    if (fileId === '') return undefined;
    let live = true;
    void fileUrl(fileId).then(async (at) => {
      if (!live) return;
      if (!('url' in at)) { setMissing(true); return; }
      setUrl(at.url);
      /* The waveform is read from the file's own sound; where the browser cannot, the track stays plain. */
      try {
        const data = await (await fetch(at.url)).arrayBuffer();
        const audio = new AudioContext();
        const samples = (await audio.decodeAudioData(data)).getChannelData(0);
        void audio.close();
        const step = Math.max(1, Math.floor(samples.length / 160));
        const found = Array.from({ length: 160 }, (_, i) => { let max = 0; for (let j = i * step; j < Math.min(samples.length, (i + 1) * step); j += 16) max = Math.max(max, Math.abs(samples[j] ?? 0)); return max; });
        const top = Math.max(...found) || 1;
        if (live) setPeaks(found.map((v) => v / top));
      } catch { /* no waveform: playing still works */ }
    });
    return () => { live = false; };
  }, [fileId, sample]);

  const { status, start } = useTranscription(kept?.id ?? '', () => { void reload(); });
  const job = status === null || status === 'unread' ? null : status.job;
  const features = useFeatures();

  const open = (id: string): void => { setSample(false); setPicked(id); setAsDoc(false); setNote(null); setPaste(''); };
  const upload = (f: File): void => {
    if (!f.type.startsWith('audio/')) { setNote('That is not a recording: upload an MP3, M4A, WAV or OGG file.'); return; }
    if (f.size > MAX_AUDIO_BYTES) { setNote('That recording is over 100 MB; recordings are kept up to 100 MB.'); return; }
    setBusy(true); setNote(`Loading ${f.name}…`);
    void uploadFile(f, { kind: 'audio' }).then((up) => {
      setBusy(false);
      if (!up.ok) { setNote(`The recording was not uploaded: ${up.error}`); return; }
      const v: TranscriptVideo = { id: newId(), title: f.name, url: '', fileId: up.file.id, fileType: up.file.contentType, addedAt: new Date().toISOString() };
      const t: Transcript = { id: newId(), videoId: v.id, title: f.name, folder: DEFAULT_FOLDER, lines: [], updatedAt: new Date().toISOString() };
      write({ ...doc, videos: [v, ...doc.videos], transcripts: [t, ...doc.transcripts] });
      open(v.id); setNote(null);
    });
  };
  const update = (patch: Partial<Transcript>): void => {
    if (kept === undefined) return;
    write({ ...doc, transcripts: doc.transcripts.map((x) => (x.id === kept.id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) });
  };
  /* A recording from before this screen has no transcript yet; one is made the first time it is needed. */
  const begin = (): void => {
    if (video === undefined || kept !== undefined) return;
    write({ ...doc, transcripts: [{ id: newId(), videoId: video.id, title: video.title, folder: DEFAULT_FOLDER, lines: [], updatedAt: new Date().toISOString() }, ...doc.transcripts] });
  };
  const remove = (): void => {
    if (video === undefined || !window.confirm(`Remove the recording “${video.title}”? Its transcript is kept.`)) return;
    write({ ...doc, videos: doc.videos.filter((x) => x.id !== video.id) });
    setPicked(null);
  };

  const names = speakersOf(lines);
  const colorOf = (speaker: string | null): string => (speaker === null ? SPEAKER_COLORS[4] : SPEAKER_COLORS[names.indexOf(speaker) % 4] ?? SPEAKER_COLORS[4]);
  const counts = countMarks(lines);
  const marked = (text: string): boolean => mark === 'speakers' || (mark === 'all' ? tagsOf(text).length > 0 : tagsOf(text).includes(mark));
  const span = length > 0 ? length : Math.max(0, ...lines.map((l) => secondsAt(l.at) ?? 0)) + 5;
  const current = [...lines].reverse().find((l) => { const s = secondsAt(l.at); return s !== null && s <= time; })?.id;
  const markers = hidden ? [] : lines.flatMap((l) => {
    const at = secondsAt(l.at);
    if (at === null || span <= 0) return [];
    const s = spoken(l.text);
    if (mark === 'speakers') return s.speaker === null ? [] : [{ l, at, glyph: s.speaker[0]?.toUpperCase() ?? '', color: colorOf(s.speaker) }];
    const m = MARKS.find((x) => x.key === (mark === 'all' ? tagsOf(l.text)[0] : mark));
    return m === undefined || !marked(l.text) ? [] : [{ l, at, glyph: m.glyph, color: m.color }];
  });

  const seek = (seconds: number | null, andPlay = false): void => {
    const p = player.current;
    if (seconds === null) return;
    setTime(seconds);
    if (p === null) return;
    p.currentTime = seconds;
    if (andPlay) void p.play().catch(() => undefined);
  };
  const submit = (): void => {
    const q = ask.trim();
    if (q === '') return;
    setAsk('');
    if (lines.length === 0) { setNote('Add a recording and its transcript first; then this searches it.'); return; }
    setChat((all) => [...all, { id: newId(), q, ...findInLines(q, lines) }].slice(-6));
  };

  const asText = (): string => `${name ?? ''}\n\n${lines.map((l) => `[${l.at}] ${l.text}`).join('\n')}`;
  const download = (kind: 'doc' | 'txt'): void => {
    const body = kind === 'txt' ? asText() : `<!doctype html><meta charset="utf-8"><h1>${escapeHtml(name ?? '')}</h1>${lines.map((l) => `<p>[${escapeHtml(l.at)}] ${escapeHtml(l.text)}</p>`).join('')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: kind === 'txt' ? 'text/plain' : 'application/msword' }));
    a.download = `${(name ?? 'transcript').replace(/[^\p{L}\p{N}]+/gu, '_')}.${kind}`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const row = (l: { id: string; at: string; text: string }): React.ReactElement => {
    const s = spoken(l.text);
    return (
      <li key={l.id} className={`aud-ln${current === l.id ? ' aud-now' : ''}${marked(l.text) ? '' : ' aud-dim'}`} data-testid="transcript-line" data-line={l.id}>
        {fix && !sample ? (
          <>
            <input className="aud-at" aria-label="When it is said" placeholder="0:00" value={l.at} onChange={(e) => update({ lines: lines.map((x) => (x.id === l.id ? { ...x, at: e.target.value } : x)) })} data-testid="transcript-line-at" />
            <input className="aud-tx" aria-label="What is said" value={l.text} onChange={(e) => update({ lines: lines.map((x) => (x.id === l.id ? { ...x, text: e.target.value } : x)) })} data-testid="transcript-line-text" />
            <button type="button" aria-label="Remove this line" onClick={() => update({ lines: lines.filter((x) => x.id !== l.id) })}>×</button>
          </>
        ) : (
          <>
            <button type="button" className="aud-time" onClick={() => seek(secondsAt(l.at), true)} data-testid="transcript-line-time">{l.at === '' ? '—' : l.at}</button>
            <p>{s.speaker === null ? null : <b style={{ ['--c' as string]: colorOf(s.speaker) }}>{s.speaker}: </b>}{s.said}
              {tagsOf(l.text).map((t) => { const m = MARKS.find((x) => x.key === t); return <span key={t} className="aud-tag" style={{ ['--c' as string]: m?.color }}>{m?.label}</span>; })}</p>
          </>
        )}
      </li>
    );
  };

  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / PER_PAGE)) }, (_, i) => lines.slice(i * PER_PAGE, (i + 1) * PER_PAGE));
  const canTranscribe = ready && !sample && video !== undefined && video.fileId !== '' && kept !== undefined && lines.length === 0 && !active(job) && status !== null && status !== 'unread';

  return (
    <div className="aud" data-testid="transcription" data-media="audio"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f !== undefined && ready) upload(f); }}>
      <RecordNote state={state} what="Recordings and transcripts" />
      {error === null ? null : <p className="aud-note" role="alert" data-testid="vtr-save-error">Not saved: {error}</p>}
      <KeptImports orgId={orgId} collection={TRANSCRIPTION} onMoved={reload} />

      <div className="aud-top">
        {recordings.map((v) => {
          const n = doc.transcripts.find((t) => t.videoId === v.id)?.lines.length ?? 0;
          return <button key={v.id} type="button" className={`aud-file${!sample && v.id === key ? ' aud-on' : ''}`} onClick={() => open(v.id)} data-testid="vtr-video" data-video={v.id}><i className={n > 0 ? 'aud-has' : ''} /><span>{v.title}</span></button>;
        })}
        {orphans.map((t) => <button key={t.id} type="button" className={`aud-file${!sample && t.id === key ? ' aud-on' : ''}`} onClick={() => open(t.id)} data-testid="vtr-transcript" data-transcript={t.id}><i className="aud-has" /><span>{t.title} (no recording)</span></button>)}
        <label className="aud-btn">+ Add file<input type="file" accept="audio/*" className="visually-hidden" disabled={!ready || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) upload(f); }} data-testid="vtr-upload" /></label>
        <span className="aud-sp" />
        <button type="button" className={`aud-btn${fix || asDoc ? '' : ' aud-on'}`} aria-pressed={!fix && !asDoc} onClick={() => { setFix(false); setAsDoc(false); }}>Audio</button>
        <button type="button" className={`aud-btn${fix ? ' aud-on' : ''}`} aria-pressed={fix} disabled={sample || lines.length === 0} onClick={() => { setFix(!fix); setAsDoc(false); }} data-testid="aud-fix">Correction</button>
        <button type="button" className="aud-btn" onClick={() => asker.current?.focus()}>Ask</button>
        <details className="aud-menu">
          <summary className="aud-btn" data-testid="aud-export">Export</summary>
          <div>
            <button type="button" disabled={lines.length === 0} onClick={() => download('doc')}>Word (.doc)</button>
            {kept === undefined || lines.length === 0 ? <button type="button" disabled>PDF</button> : <Link href={`/transcription/print?transcript=${encodeURIComponent(kept.id)}`} data-testid="transcript-print">PDF</Link>}
            <button type="button" disabled={lines.length === 0} onClick={() => download('txt')}>Plain text</button>
            {kept === undefined || lines.length === 0 ? null : <Link href={`/video-analysis?transcript=${encodeURIComponent(kept.id)}`} data-testid="transcript-analyse">Analyse in Video Analysis</Link>}
          </div>
        </details>
      </div>
      {note === null ? null : <p className="aud-note" role="alert" data-testid="vtr-problem">{note}</p>}
      {sample ? <p className="aud-note">A sample to show how the screen works. It has no sound and nothing of it is saved. <button type="button" onClick={() => setSample(false)}>Close the sample</button></p> : null}

      <section className="aud-pl" aria-label="Player">
        <div className="aud-ph">
          <button type="button" className="aud-play" aria-label={playing ? 'Pause' : 'Play'} disabled={url === null} onClick={() => { const p = player.current; if (p === null) return; if (p.paused) void p.play().catch(() => setNote('This recording could not be played.')); else p.pause(); }}>{playing ? '❚❚' : '▶'}</button>
          <div><div className="aud-pt">{name ?? 'No recording yet'}</div><div className="aud-tm">{formatTime(time)} / {formatTime(length)}</div></div>
          <span className="aud-sp" />
          <button type="button" className="aud-btn" onClick={() => setDesign((design + 1) % DESIGNS.length)}>Marker design: {DESIGNS[design]}</button>
          <button type="button" className="aud-btn" onClick={() => setHidden(!hidden)}>{hidden ? 'Show the markers' : 'Hide the markers'}</button>
        </div>
        {url === null ? null : <audio ref={player} src={url} preload="metadata" title={name ?? ''} data-testid="transcript-player"
          onLoadedMetadata={(e) => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />}
        {missing ? <p className="aud-hint">The recording could not be read; refresh to try again.</p> : null}
        <div className="aud-wv">
          {markers.map((m) => <button key={m.l.id} type="button" className={`aud-m aud-m-${design}${current === m.l.id ? ' aud-now' : ''}`} style={{ left: `${Math.min(100, (m.at / span) * 100)}%`, ['--c' as string]: m.color }} title={`${m.l.at} ${m.l.text}`} aria-label={`Go to ${m.l.at}`} onClick={() => seek(m.at)}><span>{m.glyph}</span></button>)}
          <div className="aud-bars" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * length); }}>
            {(peaks ?? Array.from({ length: 160 }, () => 0.06)).map((v, i) => <i key={i} className={span > 0 && i / 160 <= time / span ? 'aud-done' : ''} style={{ height: `${Math.max(4, v * 100)}%` }} />)}
          </div>
          {name === null ? <p className="aud-ew">Your waveform and markers appear here</p> : null}
        </div>
        <div className="aud-chs">
          {MARKS.map((m) => <button key={m.key} type="button" className={`aud-ch${mark === m.key ? ' aud-on' : ''}`} aria-pressed={mark === m.key} style={{ ['--c' as string]: m.color }} onClick={() => setMark(m.key)} data-testid="aud-mark" data-mark={m.key}><i />{m.label}{lines.length === 0 ? null : <em>{counts[m.key]}</em>}</button>)}
          <span className="aud-sp" />
          <button type="button" className="aud-pri" disabled={lines.length === 0} onClick={() => { setAsDoc(!asDoc); setFix(false); }} data-testid="aud-document">{asDoc ? 'Close document' : 'Create document'}</button>
        </div>
        {lines.length === 0 ? null : <p className="aud-hint">Markers are found by words, and a speaker is the name written at the start of a line. Nothing here is written by a model.</p>}
      </section>

      <section className="aud-cw" aria-label="Transcript">
        {name === null ? (
          <div className="aud-start" data-testid="vtr-no-videos">
            <div className="aud-cas" aria-hidden="true"><i /><b /><b /></div>
            <h3>Load your first recording</h3>
            <p>Upload a recording with the paperclip in the reel bar below, or drop a file onto it. Its transcript appears here, line by line.</p>
            <button type="button" className="aud-pri" onClick={() => { setSample(true); setAsDoc(false); setFix(false); }} data-testid="aud-sample">Try a sample recording</button>
          </div>
        ) : lines.length === 0 ? (
          <div className="aud-empty" data-testid="transcript-empty">
            {kept === undefined ? <button type="button" className="aud-pri" disabled={!ready} onClick={begin} data-testid="vtr-write">Start its transcript</button> : (
              <>
                {isOff(features, 'transcription') ? <FeatureOff feature="transcription" /> : <button type="button" className="aud-pri" disabled={!canTranscribe} onClick={() => { setNote(null); void start().then((p) => setNote(p)); }} data-testid="transcript-auto">Transcribe automatically</button>}
                <p>{video === undefined ? 'The recording was removed, so there is nothing to transcribe.' : 'The sound is transcribed in parts, each line with its time. Or paste a transcript, or type it line by line.'}</p>
                {job !== null && active(job) ? <p role="status" data-testid="transcript-progress">{progressText(job)}</p> : null}
                {job?.status === 'failed' ? <p role="alert" data-testid="transcript-auto-failed">{job.error}</p> : null}
                <textarea aria-label="Paste a transcript" rows={4} placeholder={'0:00\nMeera: welcome to the fitting…'} value={paste} onChange={(e) => setPaste(e.target.value)} data-testid="transcript-paste" />
                <div>
                  <button type="button" className="aud-btn" disabled={paste.trim() === ''} onClick={() => { const found = parseTranscript(paste); if (found.length === 0) { setNote('Nothing to add in that text.'); return; } update({ lines: found.map((l) => ({ id: newId(), at: l.at, text: l.text })) }); setPaste(''); }} data-testid="transcript-paste-add">Add these lines</button>
                  <button type="button" className="aud-btn" onClick={() => { update({ lines: [{ id: newId(), at: formatTime(time), text: '' }] }); setFix(true); }} data-testid="transcript-add-line">Type the first line</button>
                </div>
              </>
            )}
          </div>
        ) : asDoc ? (
          <div className="aud-desk">
            {pages.map((p, i) => (
              <article key={p[0]?.id ?? i} className="aud-pg" data-testid="aud-page">
                <div className="aud-rh">{name} · Transcript</div>
                {i === 0 ? <><h2>{name}</h2><div className="aud-dm">{lines.length} lines{length > 0 ? ` · ${formatTime(length)}` : ''}{names.length > 0 ? ` · ${names.join(', ')}` : ''}</div><hr /></> : null}
                <ol>{p.map(row)}</ol>
                <div className="aud-rf">Page {i + 1} of {pages.length}</div>
              </article>
            ))}
          </div>
        ) : (
          <div className="aud-list">
            {sample || names.length === 0 ? null : (
              <div className="aud-names"><span>Speaker names</span>
                {names.map((n, i) => <input key={i} aria-label={`Speaker ${i + 1}`} style={{ ['--c' as string]: colorOf(n) }} defaultValue={n} maxLength={24} onBlur={(e) => { const to = e.target.value.trim().replace(/:/g, ''); if (to !== '' && to !== n) update({ lines: renameSpeaker(lines, n, to) }); }} data-testid="aud-speaker" />)}
              </div>
            )}
            <ol data-testid="transcript-lines">{lines.map(row)}</ol>
            {sample ? null : <div className="aud-foot"><button type="button" className="aud-btn" onClick={() => { update({ lines: [...lines, { id: newId(), at: url === null ? '' : formatTime(time), text: '' }] }); setFix(true); }} data-testid="transcript-add-line">Add a line{url === null ? '' : ' at the player’s time'}</button>
              <span data-testid="transcript-provenance">{provenanceLine(status)}</span></div>}
          </div>
        )}
        {sample || kept === undefined ? null : (
          <div className="aud-meta">
            <label>Title<input value={kept.title} onChange={(e) => update({ title: e.target.value })} data-testid="transcript-title" /></label>
            <label>Folder<input value={kept.folder} placeholder={DEFAULT_FOLDER} onChange={(e) => update({ folder: e.target.value })} data-testid="transcript-folder" /></label>
            {video === undefined ? null : <button type="button" className="aud-btn" onClick={remove} data-testid="vtr-remove">Remove the recording</button>}
          </div>
        )}
      </section>

      <div className="aud-deck">
        {chat.length === 0 ? null : (
          <div className="aud-chat" data-testid="aud-answers">
            {chat.map((c) => <div key={c.id}><b>{c.q}</b><p>{c.answer}</p>{c.hits.map((h) => <p key={h.id}><button type="button" className="aud-time" onClick={() => seek(secondsAt(h.at), true)}>{h.at}</button> {h.text}</p>)}</div>)}
          </div>
        )}
        <div className="aud-film">
          <div className="aud-frame">
            <label className="aud-clip" title="Upload an audio file">📎<input type="file" accept="audio/*" className="visually-hidden" aria-label="Upload an audio file" disabled={!ready || busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) upload(f); }} /></label>
            <input ref={asker} aria-label="Ask about the transcript" placeholder={lines.length === 0 ? 'Drop a recording here, or ask about the transcript' : 'Ask about this recording, e.g. what was decided?'} value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} data-testid="aud-ask" />
            <button type="button" className="aud-reel" aria-label="Ask" onClick={submit} />
          </div>
        </div>
      </div>
    </div>
  );
}
