/**
 * VOICE NOTES IN THE CHAT, IN THE BROWSER (0246; the API's rules are apps/api/src/assistant/voice-notes.ts).
 *
 * A person attaches a recording (mp3, wav, m4a, or the webm/ogg a browser records) or records one with "Record a
 * voice note". The server turns it into words with the transcription service the voice mode uses; the chat shows the
 * note with its length, "Show the words", and asks what it says once the words are back. These are the browser's
 * pieces: which names are voice notes, a length as a person reads it, the note's line in the chat, and how long a
 * file is, read from the file itself.
 */
import type { AssistantChatFile } from './assistant-chats-contract';

/** What a person may attach as a voice note: his list (mp3, wav, m4a, ogg) and what browsers record (webm, opus). */
export const VOICE_EXTENSIONS: readonly string[] = ['mp3', 'wav', 'm4a', 'ogg', 'oga', 'opus', 'webm'];
export const VOICE_ACCEPT = VOICE_EXTENSIONS.map((e) => `.${e}`).join(',');

/** The lines a person reads, the same words the API sends. */
export const VOICE_FAILED = 'This voice note could not be turned into words just now. You can type the question instead.';
export const VOICE_OFF = 'Voice notes are not taken in this chat. You can type the question instead.';
export const voiceTooBigLine = (name: string, mb: number): string => `${name} is over ${mb} MB, the largest voice note this chat takes.`;
export const voiceTooLongLine = (minutes: number): string =>
  `This voice note is longer than ${minutes} minute${minutes === 1 ? '' : 's'}, the longest this chat takes.`;

/** The questions the chat asks are 1,000 characters at most (routes/assistant.ts). */
export const QUESTION_MAX = 1000;

export function isVoiceName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && VOICE_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

/** Seconds as a person reads a length: "0:42", "12:05", "1:02:03". */
export function voiceLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** A voice note's line in the chat's files: sending, being turned into words, its length, or why not. */
export function voiceFileLine(f: Pick<AssistantChatFile, 'status' | 'reason' | 'seconds'>): string {
  const length = typeof f.seconds === 'number' ? ` · ${voiceLength(f.seconds)}` : '';
  switch (f.status) {
    case 'waiting': return `Voice note${length} · Sending…`;
    case 'reading': return `Voice note${length} · Turning it into words…`;
    case 'ready': return `Voice note${length}`;
    case 'failed': return f.reason ?? VOICE_FAILED;
  }
}

/** The words a question can carry: the note's words, cut at the last whole word that fits. */
export function questionOf(words: string): string {
  const t = words.replace(/\s+/g, ' ').trim();
  if (t.length <= QUESTION_MAX) return t;
  const cut = t.slice(0, QUESTION_MAX);
  const space = cut.lastIndexOf(' ');
  return space > QUESTION_MAX / 2 ? cut.slice(0, space) : cut;
}

/** A recording's name: when it was made, by the person's own clock ("voice-note-1432.webm"). */
export function recordedName(at: Date, extension: string): string {
  const hh = String(at.getHours()).padStart(2, '0');
  const mm = String(at.getMinutes()).padStart(2, '0');
  return `voice-note-${hh}${mm}.${extension}`;
}

/** The recording type this browser can make, and its file extension; null when it cannot record at all. */
export function recorderType(supported: (type: string) => boolean): { type: string; extension: string } | null {
  for (const [type, extension] of [
    ['audio/webm;codecs=opus', 'webm'], ['audio/webm', 'webm'], ['audio/ogg;codecs=opus', 'ogg'], ['audio/mp4', 'm4a'],
  ] as const) {
    if (supported(type)) return { type, extension };
  }
  return null;
}

/**
 * How long a recording made here was, kept beside the file: a browser's own webm recording has no length in its
 * header for a player to read, but the recorder timed it.
 */
export const recordedSeconds = new WeakMap<File, number>();

/** How long a file is, read by the browser's own player; null when it cannot tell (an unknown or endless length). */
export function durationOf(file: File, waitMs = 3000): Promise<number | null> {
  const kept = recordedSeconds.get(file);
  if (kept !== undefined) return Promise.resolve(kept);
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    let done = false;
    const finish = (value: number | null): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      audio.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), waitMs);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) && audio.duration >= 0 ? audio.duration : null);
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}
