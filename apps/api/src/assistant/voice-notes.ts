/**
 * VOICE NOTES IN THE CHAT (0246; the client's assistant v2: tab 10 "Audio recording (mp3, wav, m4a, ogg)" with its
 * two limits, and tab 09 "Transcript RAG") — the rules, kept pure so each is tested without a server.
 *
 * A person attaches a recording, or records one in the chat. The API turns it into words with the SAME transcription
 * service the voice mode's clips use (transcription/clip.ts `transcribeClip`, behind TRANSCRIBE_PROVIDER), and the
 * words become the chat file's passages, searched as a PDF's are. An answer that quotes one cites it as
 * "Voice note, 0:42 · <its name>": its length, and which note.
 *
 * Its length is known three ways, best first: what the transcription service says it heard, a WAV file's own header,
 * and what the browser read from the file before sending it. The browser's reading is checked against the limit before
 * anything is sent; the service's, after, when it says more than the browser did.
 */

/** The extensions a voice note may have, and the type the transcription service is told. */
const TYPE_OF: Readonly<Record<string, string>> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm',
};

/** What the chat's file picker offers for a voice note. */
export const VOICE_ACCEPT = Object.keys(TYPE_OF).map((e) => `.${e}`).join(',');

/** The type the transcription service is told for a voice note's name; null when the name is not a voice note's. */
export function voiceTypeOf(name: string): string | null {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return TYPE_OF[(m?.[1] ?? '').toLowerCase()] ?? null;
}

/** 25 MB: the most the transcription service takes in one request, and the most a website may allow (0246's CHECK). */
export const VOICE_MB_MAX = 25;
export const VOICE_MINUTES_MAX = 60;

/** A website's voice-note settings (app.assistant_voice_prefs), his defaults when it has none. */
export interface VoicePrefs { maxMB: number; maxMinutes: number; forVisitors: boolean; forMembers: boolean }
export const VOICE_DEFAULTS: VoicePrefs = { maxMB: 5, maxMinutes: 10, forVisitors: false, forMembers: true };

/** Whether this person may send one: an anonymous visitor (`member` false) or a signed-in member. */
export function voiceAllowed(prefs: VoicePrefs, member: boolean): boolean {
  return member ? prefs.forMembers : prefs.forVisitors;
}

/* ── what the person reads ── */

export const VOICE_FAILED = 'This voice note could not be turned into words just now. You can type the question instead.';
export const VOICE_NO_WORDS = 'No words could be heard in this voice note. You can type the question instead.';
export const VOICE_OFF = 'Voice notes are not taken in this chat. You can type the question instead.';
export const VOICE_CAP = 'Voice notes have reached this month\'s limit here. You can type the question instead.';
export const VOICE_DAY = 'This website\'s assistant has answered all its questions for today. Ask again tomorrow.';
export const voiceTooBig = (mb: number): string => `This voice note is over ${mb} MB, the largest this chat takes.`;
export const voiceTooLong = (minutes: number): string =>
  `This voice note is longer than ${minutes} minute${minutes === 1 ? '' : 's'}, the longest this chat takes.`;

/** A length as a person reads one: 0:42, 3:05, 1:02:03. */
export function voiceLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * How an answer cites a voice note: "Voice note, 0:42 · notes.m4a". Its length, and its name, so two notes of the same
 * length are never one source to the reader. Without a length, "Voice note · notes.m4a".
 */
export function voiceTitle(name: string, seconds: number | null): string {
  return seconds === null ? `Voice note · ${name}` : `Voice note, ${voiceLength(seconds)} · ${name}`;
}

/** Over the limit: a length known to be longer than the website's longest note. An unknown length is not over. */
export function tooLong(seconds: number | null, maxMinutes: number): boolean {
  return seconds !== null && seconds > maxMinutes * 60;
}

/**
 * A WAV file's length from its own header: the `data` chunk's size over the `fmt ` chunk's bytes a second. Null for
 * anything that is not a WAV this can read (an MP3, a broken header), never a guess.
 */
export function wavSeconds(bytes: Uint8Array): number | null {
  if (bytes.length < 12) return null;
  const text = (at: number): string => String.fromCharCode(bytes[at] ?? 0, bytes[at + 1] ?? 0, bytes[at + 2] ?? 0, bytes[at + 3] ?? 0);
  if (text(0) !== 'RIFF' || text(8) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let byteRate: number | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    if (id === 'fmt ' && at + 16 <= bytes.length && size >= 16) byteRate = view.getUint32(at + 16, true);
    if (id === 'data') {
      if (byteRate === null || byteRate === 0) return null;
      // A recorder still writing may leave the size as 0 or as "to the end": the bytes there are what was recorded.
      const data = size === 0 || at + 8 + size > bytes.length ? bytes.length - at - 8 : size;
      return data / byteRate;
    }
    // Chunks are padded to an even length.
    at += 8 + size + (size % 2);
  }
  return null;
}
