/**
 * THE BROWSER'S SPEECH RECOGNISER (the Web Speech API), as much of it as the
 * Ask page and the Image workspace use. TypeScript's DOM library ships no
 * typing for it, and Chrome and Edge name it `webkitSpeechRecognition`.
 *
 * Neither page records or keeps any sound: the browser turns speech into
 * words, and Chrome and Edge do that on their own speech service, which each
 * page says beside its microphone.
 *
 * No React here.
 */
export interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
export type RecognitionCtor = new () => Recognition;

/** The recogniser this browser has, or null. Call it in the browser only. */
export function recognitionCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** What the recogniser heard, in words. */
export function heard(e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }): string {
  return e.results[0]?.[0]?.transcript.trim() ?? '';
}

/** A recogniser's error, said for a person. */
export function hearingProblem(error: string): string {
  return error === 'not-allowed' ? 'This site is not allowed to use the microphone.' : `Your browser could not hear you (${error}).`;
}

export const VOICE_NOTE = 'Voice typing is your browser’s own: Chrome and Edge send the sound to their speech service to turn it into words.';

/** The same, for the chat corner's Talk, which listens and also speaks: said in its bar while it is on. */
export const TALK_NOTE = 'Talk listens and speaks with your browser’s own services, which may run on the browser maker’s servers: Chrome and Edge send the sound there to turn it into words.';

/** Talk's listening, said on its own when the natural voice speaks the answers instead (lib/voice.ts talkVoiceNote). */
export const TALK_LISTENS_NOTE = 'Talk listens with your browser’s own service: Chrome and Edge send the sound to their servers to turn it into words.';
