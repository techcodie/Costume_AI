'use client';

/**
 * VIDEO TRANSCRIPTION (preview36's "Video transcription"): videos, by YouTube
 * link or upload, and a transcript of each in timed lines, filed in a folder
 * and printed on letterhead (lib/transcripts.ts).
 *
 * TRANSCRIBING AUTOMATICALLY (Update 5, Prompt 10d): for an UPLOADED video
 * with no lines yet, "Transcribe automatically" starts a job on the server —
 * the sound in parts, each transcribed with its times — and the page shows
 * its real progress and fills the lines when it is done. For a YouTube video
 * it stays disabled with D16's sentence: its terms do not allow downloading a
 * video to transcribe it. A transcript can also be typed beside the player,
 * stamped with the player's time, or pasted — YouTube shows many videos' own
 * transcripts, and the paste keeps their times. Under the lines, the page says
 * who wrote them. Everything here is saved for the team (Update 5, Prompt 5:
 * `lib/use-kept-collection.ts`).
 *
 * AS PREVIEW36 DRAWS IT (the designer's pages as preview36, 24 November
 * 2026): the section head, then one row to add a video — the link, a title,
 * "Add video", "Upload video", and the folder new transcripts are saved in —
 * then the tabs, Videos and Transcripts, each with its count.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { asLink, youTubeId } from '../lib/knowledge';
import { fileUrl, uploadFile } from '../lib/files';
import { newId } from '../lib/new-id';
import {
  DEFAULT_FOLDER, EMPTY_TRANSCRIPTION, TRANSCRIPTION, foldersOf, formatTime, isAudio, mediaOfTranscript, parseTranscript, transcriptionBase,
  type Transcript, type TranscriptionDoc, type TranscriptMedia, type TranscriptVideo,
} from '../lib/transcripts';
import { useKeptCollection } from '../lib/use-kept-collection';
import type { ReadState } from '../lib/read-state';
import { active, progressText, provenanceLine, useTranscription } from '../lib/use-transcription';
import { KeptImports } from './KeptImports';
import { YouTubeCard } from './KnowledgeMedia';
import { toast } from './Toast';
import { RecordNote } from './RecordNote';
import { ServerAudio, ServerVideo } from './ServerMedia';
import { SectionHead } from './SectionHead';
import { SectionTabs } from './SectionTabs';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
/* Audio files are kept up to 100 MB (FILE_RULES.audio in the API's files route). */
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const tabsFor = (media: TranscriptMedia) => [
  { key: 'videos', label: media === 'audio' ? 'Recordings' : 'Videos', href: transcriptionBase(media) },
  { key: 'transcripts', label: 'Transcripts', href: `${transcriptionBase(media)}?tab=transcripts` },
] as const;
/** The items a page lists: Audio transcriptions its recordings, Video transcription its videos and links. */
const itemsOf = (doc: TranscriptionDoc, media: TranscriptMedia): TranscriptVideo[] => doc.videos.filter((v) => isAudio(v) === (media === 'audio'));
const dayOf = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
/* Sir's Video Analysis (Content Studio, 9 December 2026) brings a saved transcript into a new analysis, by its id. */
const analyseHref = (id: string): string => `/video-analysis?transcript=${encodeURIComponent(id)}`;

export function TranscriptionDesk({ orgId, tab, transcriptId, media = 'video', initialLink = '' }: {
  orgId: string;
  /** `?link=` — a YouTube link handed over from Costume AI Research, waiting in the add row to be added. */
  initialLink?: string;
  tab: 'videos' | 'transcripts';
  transcriptId: string | null;
  /** Video transcription, or Audio transcriptions (the teacher's Content Studio menu): the same transcripts, each page its own media. */
  media?: TranscriptMedia;
}): React.ReactElement {
  const base = transcriptionBase(media);
  const { state, value: doc, save, error, reload } = useKeptCollection<TranscriptionDoc>(TRANSCRIPTION, null, EMPTY_TRANSCRIPTION);
  const write = (next: TranscriptionDoc): void => { void save(next); };
  const saveError = error === null ? null : <p className="tlib__error" role="alert" data-testid="vtr-save-error">Not saved: {error}</p>;
  /* Where a transcript started from here is saved: preview36's "Save transcript in folder". */
  const [folder, setFolder] = useState(DEFAULT_FOLDER);

  if (transcriptId !== null) {
    if (state === 'loading') return <p className="know__hint">Reading the transcripts…</p>;
    const t = doc.transcripts.find((x) => x.id === transcriptId);
    if (t === undefined) {
      return (
        <div className="vtr" data-testid="transcript-missing">
          <RecordNote state={state} what="Videos and transcripts" />
          {state === 'unavailable' ? null : <p className="know__hint">No such transcript. <Link href={`${base}?tab=transcripts`}>All transcripts</Link></p>}
        </div>
      );
    }
    return <>{saveError}<TranscriptEditor key={t.id} doc={doc} transcript={t} write={write} state={state} reload={reload} /></>;
  }

  const ready = state === 'ready';
  const items = itemsOf(doc, media);
  const transcripts = doc.transcripts.filter((t) => mediaOfTranscript(doc, t) === media);
  const tabs = tabsFor(media).map((t) => ({ ...t, count: ready ? (t.key === 'videos' ? items.length : transcripts.length) : null }));
  const what = media === 'audio' ? 'Recordings and transcripts' : 'Videos and transcripts';
  return (
    <div className="vtr" data-testid="transcription" data-media={media}>
      {/* No title: each page's head line already says Video transcription or Audio transcriptions (named once, the client,
          20 December); the line says what to do here, so it stays. */}
      {media === 'audio'
        ? <SectionHead testid="vtr-head"
            line="Upload a recording — a fitting, an interview, a voice note — then write or transcribe it; the transcript is filed in your folders and prints on your letterhead as a PDF." />
        : <SectionHead testid="vtr-head"
            line="Add a YouTube link or upload a video, then write or transcribe it — the transcript is filed in your folders and prints on your letterhead as a PDF." />}
      <RecordNote state={state} what={what} />
      {saveError}
      <KeptImports orgId={orgId} collection={TRANSCRIPTION} onMoved={reload} />
      <AddVideo doc={doc} write={write} ready={ready} folder={folder} setFolder={setFolder} media={media} initialLink={initialLink} />
      <SectionTabs tabs={tabs} active={tab} label={media === 'audio' ? 'Audio transcriptions' : 'Video transcription'} testid="transcription-tab" />
      {tab === 'videos'
        ? <Videos doc={doc} items={items} write={write} ready={ready} folder={folder} media={media} />
        : <Transcripts transcripts={transcripts} media={media} />}
    </div>
  );
}

/**
 * preview36's add row: the link, a title, "Add video", "Upload video", and the
 * folder a transcript started from now on is saved in — free text, as
 * preview36 has it, suggesting the folders already kept ("Transcripts" when
 * left blank; a transcript's folder can still be changed as it is written).
 */
function AddVideo({ doc, write, ready, folder, setFolder, media, initialLink }: {
  initialLink: string;
  doc: TranscriptionDoc;
  write: (next: TranscriptionDoc) => void;
  ready: boolean;
  folder: string;
  setFolder: (f: string) => void;
  media: TranscriptMedia;
}): React.ReactElement {
  /* Held, not added: the person still presses Add video, so nothing is created by following a link. */
  const [link, setLink] = useState(media === 'audio' ? '' : initialLink);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const addLink = (): void => {
    const url = asLink(link);
    const yt = url === null ? null : youTubeId(url);
    if (url === null || yt === null) { setProblem('Paste a YouTube link: those are the videos the page can play.'); return; }
    setProblem(null);
    write({ ...doc, videos: [{ id: newId(), title: title.trim() === '' ? 'YouTube video' : title.trim(), url, fileId: '', addedAt: new Date().toISOString() }, ...doc.videos] });
    setLink(''); setTitle('');
  };

  const audio = media === 'audio';
  const upload = (f: File): void => {
    if (audio) {
      if (!f.type.startsWith('audio/')) { setProblem('That is not a recording: upload an MP3, M4A, WAV or OGG file.'); return; }
      if (f.size > MAX_AUDIO_BYTES) { setProblem('That recording is over 100 MB; recordings are kept up to 100 MB.'); return; }
    } else {
      if (!f.type.startsWith('video/')) { setProblem('That is not a video.'); return; }
      if (f.size > MAX_VIDEO_BYTES) { setProblem('That video is over 200 MB; videos are kept up to 200 MB.'); return; }
    }
    setProblem(null);
    void uploadFile(f, { kind: audio ? 'audio' : 'video' }).then((up) => {
      if (!up.ok) { setProblem(`The ${audio ? 'recording' : 'video'} was not uploaded: ${up.error}`); return; }
      write({ ...doc, videos: [{ id: newId(), title: title.trim() === '' ? f.name : title.trim(), url: '', fileId: up.file.id, fileType: up.file.contentType, addedAt: new Date().toISOString() }, ...doc.videos] });
      setTitle('');
    });
  };

  const folders = [...new Set([DEFAULT_FOLDER, ...foldersOf(doc.transcripts)])];
  return (
    <>
      <section className="vtr__add" aria-label={audio ? 'Add a recording' : 'Add a video'}>
        {/* A recording is uploaded; only a video can be a YouTube link. */}
        {audio ? null : <input className="phx__input" aria-label="YouTube link" placeholder="Paste a YouTube link" value={link} onChange={(e) => setLink(e.target.value)} disabled={!ready} data-testid="vtr-link" />}
        <input className="phx__input" aria-label="Title" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} disabled={!ready} data-testid="vtr-title" />
        {audio ? null : <button type="button" className="button button--ghost button--sm vtr__go" disabled={!ready || link.trim() === ''} onClick={addLink} data-testid="vtr-add">Add video <span aria-hidden="true">+</span></button>}
        <label className="button button--ghost button--sm know__upload vtr__go">
          {audio ? 'Upload recording' : 'Upload video'} <span aria-hidden="true">↑</span>
          <input type="file" accept={audio ? 'audio/*' : 'video/*'} className="visually-hidden" disabled={!ready} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) upload(f); }} data-testid="vtr-upload" />
        </label>
        <label className="vtr__folder-pick">
          <span>Save transcript in folder</span>
          <input className="phx__input" value={folder} maxLength={80} list="vtr-folders" disabled={!ready} placeholder={DEFAULT_FOLDER}
            onChange={(e) => setFolder(e.target.value)} data-testid="vtr-folder-pick" />
          <datalist id="vtr-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </label>
      </section>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="vtr-problem">{problem}</p>}
    </>
  );
}

function Videos({ doc, items, write, ready, folder, media }: {
  doc: TranscriptionDoc; items: TranscriptVideo[]; write: (next: TranscriptionDoc) => void; ready: boolean; folder: string; media: TranscriptMedia;
}): React.ReactElement {
  const router = useRouter();
  const base = transcriptionBase(media);
  const start = (v: TranscriptVideo): void => {
    const existing = doc.transcripts.find((t) => t.videoId === v.id);
    if (existing !== undefined) { router.push(`${base}?transcript=${encodeURIComponent(existing.id)}`); return; }
    const t: Transcript = { id: newId(), videoId: v.id, title: v.title, folder: folder.trim() === '' ? DEFAULT_FOLDER : folder.trim(), lines: [], updatedAt: new Date().toISOString() };
    write({ ...doc, transcripts: [t, ...doc.transcripts] });
    router.push(`${base}?transcript=${encodeURIComponent(t.id)}`);
  };

  return (
    <>
      {/* "No videos yet" only once the list has been read: before that it is not known, and
          the fields above are still switched off (unreadable is not empty). */}
      {items.length === 0 ? (ready ? <p className="vtr__empty" data-testid="vtr-no-videos">{media === 'audio' ? 'No recordings yet — upload a recording above.' : 'No videos yet — paste a YouTube link or upload a video above.'}</p> : null) : (
        <ul className="vtr__videos">
          {items.map((v) => {
            const yt = v.url === '' ? null : youTubeId(v.url);
            const written = doc.transcripts.find((t) => t.videoId === v.id);
            return (
              <li key={v.id} className="vtr__video" data-testid="vtr-video" data-video={v.id}>
                <div className="vtr__media">
                  {v.fileId !== '' ? (isAudio(v) ? <ServerAudio fileId={v.fileId} name={v.title} className="know__player" /> : <ServerVideo fileId={v.fileId} title={v.title} className="know__player" />)
                    : yt !== null ? <YouTubeCard id={yt} title={v.title} /> : null}
                </div>
                <span className={`vtr__pill${written === undefined ? '' : ' is-done'}`} data-testid="vtr-status">
                  {written === undefined ? 'No transcript yet' : `Transcript: ${written.lines.length} line${written.lines.length === 1 ? '' : 's'}`}
                </span>
                <b>{v.title}</b>
                <div className="iws__tools">
                  <button type="button" className="button button--primary button--sm" onClick={() => start(v)} data-testid="vtr-write">
                    {written === undefined ? 'Write the transcript' : 'Open the transcript'}
                  </button>
                  <button
                    type="button"
                    className="room__link"
                    onClick={() => {
                      // The server removes the video's file with it, and keeps its transcript.
                      write({ ...doc, videos: doc.videos.filter((x) => x.id !== v.id) });
                    }}
                    data-testid="vtr-remove"
                  >
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Transcripts({ transcripts, media }: { transcripts: Transcript[]; media: TranscriptMedia }): React.ReactElement {
  if (transcripts.length === 0) return <p className="vtr__empty" data-testid="vtr-no-transcripts">No transcripts yet — the ones you write appear here, by folder, and in your Library.</p>;
  const base = transcriptionBase(media);
  return (
    <div className="vtr__folders">
      {foldersOf(transcripts).map((folder) => (
        <section key={folder} className="vtr__folder" aria-label={folder} data-testid="vtr-folder" data-folder={folder}>
          <h3 className="iws__title">{folder}</h3>
          <ul className="vtr__list">
            {transcripts
              .filter((t) => (t.folder.trim() === '' ? DEFAULT_FOLDER : t.folder.trim()) === folder)
              .map((t) => (
                <li key={t.id} data-testid="vtr-transcript" data-transcript={t.id}>
                  <Link href={`${base}?transcript=${encodeURIComponent(t.id)}`}><b>{t.title}</b></Link>
                  <small>{t.lines.length} line{t.lines.length === 1 ? '' : 's'} · {dayOf(t.updatedAt)}</small>
                  <Link className="room__link" href={`/transcription/print?transcript=${encodeURIComponent(t.id)}`}>Print</Link>
                  <Link className="room__link" href={analyseHref(t.id)} data-testid="vtr-analyse">Analyse in Video Analysis</Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TranscriptEditor({ doc, transcript: t, write, state, reload }: {
  doc: TranscriptionDoc;
  transcript: Transcript;
  write: (next: TranscriptionDoc) => void;
  state: ReadState;
  reload: () => Promise<void>;
}): React.ReactElement {
  const video = doc.videos.find((v) => v.id === t.videoId);
  const yt = video === undefined || video.url === '' ? null : youTubeId(video.url);
  /* A recording plays in an audio player; "Add a line at the player's time" reads either the same way. */
  const audio = video !== undefined && isAudio(video);
  const base = transcriptionBase(audio ? 'audio' : 'video');
  const player = useRef<HTMLMediaElement>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMissing, setVideoMissing] = useState(false);
  const [paste, setPaste] = useState('');
  const [startProblem, setStartProblem] = useState<string | null>(null);
  // When a job finishes, its lines are read in with the rest of the transcript.
  const { status, start } = useTranscription(t.id, () => { void reload(); });
  const job = status === null || status === 'unread' ? null : status.job;
  const uploaded = video !== undefined && video.fileId !== '';
  const canTranscribe = state === 'ready' && uploaded && t.lines.length === 0 && !active(job) && status !== null && status !== 'unread';
  /* Prompt 16e: transcription switched off by the platform team says so here, in place of the button. */
  const features = useFeatures();

  const fileId = video?.fileId ?? '';
  useEffect(() => {
    if (fileId === '') return undefined;
    let live = true;
    void fileUrl(fileId).then((at) => {
      if (!live) return;
      if (!('url' in at)) { setVideoMissing(true); return; }
      setVideoUrl(at.url);
    });
    return () => { live = false; };
  }, [fileId]);

  const update = (patch: Partial<Transcript>): void => {
    write({ ...doc, transcripts: doc.transcripts.map((x) => (x.id === t.id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) });
  };
  const addLine = (at: string): void => update({ lines: [...t.lines, { id: newId(), at, text: '' }] });

  return (
    <div className="vtr" data-testid="transcript" data-transcript={t.id}>
      <RecordNote state={state} what="Videos and transcripts" />
      <p className="know__hint"><Link href={`${base}?tab=transcripts`}>← All transcripts</Link></p>
      <div className="vtr__editor">
        <section className="iws__panel" aria-label={audio ? 'The recording' : 'The video'}>
          {video === undefined ? <p className="know__hint" data-testid="transcript-no-video">The video was removed; the transcript is kept.</p>
            : video.fileId !== '' ? (
              videoMissing ? <p className="know__hint">The {audio ? 'recording' : 'video'} could not be read; refresh to try again.</p>
                : videoUrl === null ? <p className="know__hint">Reading the {audio ? 'recording' : 'video'}…</p>
                  : audio ? <audio ref={(el) => { player.current = el; }} className="know__player" controls src={videoUrl} title={video.title} data-testid="transcript-player" />
                    : <video ref={(el) => { player.current = el; }} className="know__player" controls src={videoUrl} title={video.title} data-testid="transcript-player" />
            ) : yt !== null ? <YouTubeCard id={yt} title={video.title} /> : null}
          <div className="iws__tools">
            {isOff(features, 'transcription') ? <FeatureOff feature="transcription" /> : (
            <button type="button" className="button button--primary button--sm" disabled={!canTranscribe} aria-describedby="vtr-auto-why"
              onClick={() => { setStartProblem(null); void start().then((problem) => setStartProblem(problem)); }} data-testid="transcript-auto">
              Transcribe automatically
            </button>
            )}
          </div>
          <p id="vtr-auto-why" className="know__hint" data-testid="transcript-auto-why">
            {video === undefined ? 'The video was removed, so there is nothing to transcribe.'
              : yt !== null ? 'YouTube’s terms do not allow downloading a video to transcribe it — paste its transcript instead.'
                : t.lines.length > 0 ? 'This transcript has lines already: automatic transcription fills an empty transcript, and never writes over lines.'
                  : 'The sound is transcribed in parts, each line with its time, and the lines appear here when it is done.'}
          </p>
          {job !== null && active(job) ? <p className="prj__note" role="status" data-testid="transcript-progress">{progressText(job)}</p> : null}
          {job?.status === 'failed' && t.lines.length === 0 ? <p className="tlib__error" role="alert" data-testid="transcript-auto-failed">{job.error}</p> : null}
          {startProblem === null ? null : <p className="tlib__error" role="alert" data-testid="transcript-auto-problem">{startProblem}</p>}
          {yt === null ? null : <p className="know__hint">YouTube shows many videos&rsquo; own transcript (under the description, Show transcript): copy it and paste it below, and its times come too.</p>}
        </section>

        <section className="iws__panel" aria-label="The transcript">
          <div className="vtr__fields">
            <label className="gig__field"><span>Title</span>
              <input className="phx__input" value={t.title} onChange={(e) => update({ title: e.target.value })} data-testid="transcript-title" /></label>
            <label className="gig__field"><span>Folder</span>
              <input className="phx__input" value={t.folder} placeholder={DEFAULT_FOLDER} onChange={(e) => update({ folder: e.target.value })} data-testid="transcript-folder" /></label>
          </div>
          {t.lines.length === 0 ? <p className="know__hint" data-testid="transcript-empty">No lines yet.</p> : (
            <ol className="vtr__lines" data-testid="transcript-lines">
              {t.lines.map((l) => (
                <li key={l.id} data-testid="transcript-line" data-line={l.id}>
                  <input className="phx__input vtr__at" aria-label="When it is said" placeholder="0:00" value={l.at} onChange={(e) => update({ lines: t.lines.map((x) => (x.id === l.id ? { ...x, at: e.target.value } : x)) })} data-testid="transcript-line-at" />
                  <input className="phx__input" aria-label="What is said" value={l.text} onChange={(e) => update({ lines: t.lines.map((x) => (x.id === l.id ? { ...x, text: e.target.value } : x)) })} data-testid="transcript-line-text" />
                  <button type="button" className="room__link" onClick={() => update({ lines: t.lines.filter((x) => x.id !== l.id) })}>Remove</button>
                </li>
              ))}
            </ol>
          )}
          {t.lines.length === 0 ? null : <p className="know__hint" data-testid="transcript-provenance">{provenanceLine(status)}</p>}
          <div className="iws__tools">
            <button type="button" className="button button--ghost button--sm" onClick={() => addLine('')} data-testid="transcript-add-line">Add a line</button>
            {videoUrl === null ? null : (
              <button type="button" className="button button--ghost button--sm" onClick={() => addLine(formatTime(player.current?.currentTime ?? 0))} data-testid="transcript-stamp">
                Add a line at the player&rsquo;s time
              </button>
            )}
            <Link className="button button--primary button--sm" href={`/transcription/print?transcript=${encodeURIComponent(t.id)}`} data-testid="transcript-print">Print or save as PDF</Link>
            <Link className="button button--ghost button--sm" href={analyseHref(t.id)} data-testid="transcript-analyse">Analyse in Video Analysis</Link>
          </div>
          <label className="gig__field"><span>Paste a transcript</span>
            <textarea className="phx__input" rows={4} placeholder={'0:00\nWelcome to the fitting…'} value={paste} onChange={(e) => setPaste(e.target.value)} data-testid="transcript-paste" /></label>
          <div className="iws__tools">
            <button
              type="button"
              className="button button--ghost button--sm"
              disabled={paste.trim() === ''}
              onClick={() => {
                const lines = parseTranscript(paste);
                if (lines.length === 0) { toast('Nothing to add in that text.'); return; }
                update({ lines: [...t.lines, ...lines.map((l) => ({ id: newId(), at: l.at, text: l.text }))] });
                setPaste('');
                toast(`${lines.length} line${lines.length === 1 ? '' : 's'} added.`);
              }}
              data-testid="transcript-paste-add"
            >
              Add these lines
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
