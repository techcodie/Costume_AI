/**
 * VIDEO TRANSCRIPTION (preview36's "Video transcription", `renderVT`): videos
 * — a YouTube link or an uploaded file — and a transcript for each, in lines
 * with the time each is said, filed in a folder and printed on letterhead.
 *
 * Transcribing automatically is the AI half and is not connected (decision
 * D13). The design ran a progress bar and filed six sample lines as the
 * transcript, which is not copied: a transcript here is typed, stamped from
 * the player, or pasted (YouTube shows a video's own transcript for many
 * videos). Kept in this browser until transcripts have a table.
 *
 * No React here.
 */
export const TRANSCRIPTION = 'transcription';
export const DEFAULT_FOLDER = 'Transcripts';

export interface TranscriptVideo {
  id: string;
  title: string;
  /** The YouTube link, or '' for an uploaded video. */
  url: string;
  /** The uploaded video kept in this browser, or '' for a link. */
  fileId: string;
  /** The uploaded file's type as the server read it (video/… or audio/…), '' for a link. Read-only: the server keeps it. */
  fileType?: string;
  addedAt: string;
}

/** Video transcription or Audio transcriptions: the same transcripts, lines and job, each page listing its own. */
export type TranscriptMedia = 'video' | 'audio';

/** An uploaded recording (Audio transcriptions) rather than a video or a YouTube link. */
export function isAudio(v: Pick<TranscriptVideo, 'fileType'>): boolean {
  return (v.fileType ?? '').startsWith('audio/');
}

/** Which page a transcript belongs to: its media's. A transcript whose media was removed stays with Video transcription. */
export function mediaOfTranscript(doc: TranscriptionDoc, t: Pick<Transcript, 'videoId'>): TranscriptMedia {
  const v = doc.videos.find((x) => x.id === t.videoId);
  return v !== undefined && isAudio(v) ? 'audio' : 'video';
}

/** The page a media's transcripts are listed and opened on. */
export function transcriptionBase(media: TranscriptMedia): string {
  return media === 'audio' ? '/transcription/audio' : '/transcription';
}

export interface TranscriptLine {
  id: string;
  /** When it is said, as the player shows it ("0:42"), or '' when not given. */
  at: string;
  text: string;
}

export interface Transcript {
  id: string;
  /** The video it is of; the transcript is kept if the video is removed. */
  videoId: string;
  title: string;
  folder: string;
  lines: TranscriptLine[];
  updatedAt: string;
}

export interface TranscriptionDoc { videos: TranscriptVideo[]; transcripts: Transcript[] }
export const EMPTY_TRANSCRIPTION: TranscriptionDoc = { videos: [], transcripts: [] };

/** A time as a player shows it: 0:42, 12:05, 1:02:09. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const TIME_ONLY = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?$/;
const TIMED = /^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s+(.+)$/;

/**
 * A pasted transcript, as lines. A time followed by words is one line; a time
 * on a line of its own belongs to the words on the next line, which is how
 * YouTube's own transcript copies. Words with no time are a line with none.
 */
export function parseTranscript(text: string): { at: string; text: string }[] {
  const out: { at: string; text: string }[] = [];
  let pending: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    const only = TIME_ONLY.exec(line);
    if (only !== null) { pending = only[1] ?? null; continue; }
    const timed = TIMED.exec(line);
    if (timed !== null) { out.push({ at: timed[1] ?? '', text: (timed[2] ?? '').trim() }); pending = null; continue; }
    out.push({ at: pending ?? '', text: line });
    pending = null;
  }
  return out;
}

/** The folders transcripts are filed in, by name, each once, in name order. */
export function foldersOf(transcripts: readonly Transcript[]): string[] {
  return [...new Set(transcripts.map((t) => t.folder.trim() === '' ? DEFAULT_FOLDER : t.folder.trim()))]
    .sort((a, b) => a.localeCompare(b));
}
