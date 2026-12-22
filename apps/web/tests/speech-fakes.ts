/**
 * THE BROWSER'S RECOGNISER AND VOICE, STOOD IN FOR — for the specs about the corner's voice (assistant-talk.spec.ts,
 * human-assistant.spec.ts). A spec says what the microphone "hears" and when the voice has finished, and reads back
 * what was said, in which voice, at what speed and pitch.
 *
 * With `clip`, there is no recogniser and the page records a clip instead (lib/clip-ear.ts): getUserMedia and
 * MediaRecorder are stood in for too, and the clip "recorded" is the words in `window.__clip.next`, marked for the
 * API's fake transcriber (apps/api/src/transcription/clip.ts FAKE_SPEECH_MARK). No AudioContext, so the page records
 * a fixed window that "Done speaking" ends.
 */
import { expect, type Frame, type Page } from '@playwright/test';

/**
 * The voices a device might list, the most natural Indian English one neither first nor the default: the choice is
 * by name and language, never by place in the list. Zarvox is one of the joke voices macOS ships.
 */
export const NEERJA = 'Microsoft Neerja Online (Natural) - English (India)';
const VOICES: FakeVoice[] = [
  { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English', localService: false, default: true },
  { name: 'Zarvox', lang: 'en-US', voiceURI: 'com.apple.speech.synthesis.voice.Zarvox', localService: true, default: false },
  { name: 'Rishi', lang: 'en-IN', voiceURI: 'com.apple.voice.compact.en-IN.Rishi', localService: true, default: false },
  { name: NEERJA, lang: 'en-IN', voiceURI: NEERJA, localService: false, default: false },
  { name: 'Daniel', lang: 'en-GB', voiceURI: 'com.apple.voice.compact.en-GB.Daniel', localService: true, default: false },
  { name: 'Lekha', lang: 'hi-IN', voiceURI: 'com.apple.voice.compact.hi-IN.Lekha', localService: true, default: false },
];

interface FakeVoice { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean }
export interface Said { text: string; voice: string | null; lang: string; rate: number; pitch: number }
/** The stand-in's record, and its controls. */
export interface TalkFake {
  /** Recognisers started, ever. */
  starts: number;
  /** A recogniser started while another was still open: two microphones at once. */
  overlaps: number;
  /** Whether a recogniser is open now. */
  readonly listening: boolean;
  /** The language the last recogniser was started in. */
  lastLang: string;
  /** What the voice was given, in order — without the empty line the tap says to wake the voice on iPhone. */
  spoken: Said[];
  /** The empty lines the tap said. */
  unlocks: number;
  /** Utterances queued and not yet finished. */
  readonly queued: number;
  /** Clips recorded, and whether one is being recorded now (with `clip`). */
  clips: number;
  readonly recording: boolean;
  /** The words the next clip holds (with `clip`). */
  next: string;
  /** The open recogniser hears `text`, as a final result, and ends. */
  hear: (text: string) => void;
  /** The open recogniser has heard `text` so far: an interim result, and it keeps listening. */
  hearPart: (text: string) => void;
  /** The open recogniser hears nothing and ends, as Chrome's does after a few seconds of silence. */
  quiet: () => void;
  /** The voice finishes everything queued. */
  finish: () => void;
}
export type TalkWindow = Window & { __talk: TalkFake };

/**
 * The browser's recogniser and voice, replaced before the page loads; with `listen` false, no recogniser at all; with
 * `clip`, no recogniser and a microphone that records clips.
 */
export async function fakeSpeech(page: Page, listen: boolean, opts: { clip?: boolean } = {}): Promise<void> {
  await page.addInitScript(({ listen: canListen, voices, clip }: { listen: boolean; voices: FakeVoice[]; clip: boolean }) => {
    type Results = ({ transcript: string }[] & { isFinal: boolean })[];
    interface Utterance { text: string; voice: { name: string } | null; lang: string; rate: number; pitch: number; onend: ((e: Event) => void) | null }
    const queue: Utterance[] = [];
    let current: Recogniser | null = null;
    let recordingNow = false;

    class Recogniser {
      lang = '';
      interimResults = false;
      continuous = false;
      onresult: ((e: { resultIndex: number; results: Results }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      startedAt = 0;
      start(): void {
        if (current !== null) fake.overlaps += 1;
        current = this;
        this.startedAt = Date.now();
        fake.starts += 1;
        fake.lastLang = this.lang;
      }
      stop(): void { this.close(); }
      abort(): void { this.close(); }
      close(): void {
        if (current !== this) return;
        current = null;
        const end = this.onend;
        setTimeout(() => end?.(), 0);
      }
    }

    class Utter implements Utterance {
      text: string;
      voice: { name: string } | null = null;
      lang = '';
      rate = 1;
      pitch = 1;
      onend: ((e: Event) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text?: string) { this.text = text ?? ''; }
    }

    const fake: TalkFake = {
      starts: 0,
      overlaps: 0,
      get listening(): boolean { return current !== null; },
      lastLang: '',
      spoken: [],
      unlocks: 0,
      get queued(): number { return queue.length; },
      clips: 0,
      get recording(): boolean { return recordingNow; },
      next: '',
      hear(text: string): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
        r.close();
      },
      hearPart(text: string): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] });
      },
      quiet(): void {
        const r = current;
        if (r === null) throw new Error('nothing is listening');
        // Never sooner than 400 ms after it started: a recogniser that ends at once is a broken one, not a quiet room.
        setTimeout(() => {
          if (current !== r) return;
          r.onerror?.({ error: 'no-speech' });
          r.close();
        }, Math.max(0, 400 - (Date.now() - r.startedAt)));
      },
      finish(): void {
        for (const u of queue.splice(0, queue.length)) u.onend?.(new Event('end'));
      },
    };
    (window as unknown as TalkWindow).__talk = fake;

    const synth = {
      get speaking(): boolean { return queue.length > 0; },
      get pending(): boolean { return queue.length > 1; },
      paused: false,
      onvoiceschanged: null,
      getVoices: (): FakeVoice[] => voices,
      speak(u: Utterance): void {
        if (u.text === '') {
          fake.unlocks += 1;
          setTimeout(() => u.onend?.(new Event('end')), 0);
          return;
        }
        fake.spoken.push({ text: u.text, voice: u.voice?.name ?? null, lang: u.lang, rate: u.rate, pitch: u.pitch });
        queue.push(u);
      },
      cancel(): void { queue.splice(0, queue.length); },
      pause(): void { /* not used */ },
      resume(): void { /* not used */ },
      addEventListener(): void { /* the voices are there from the start */ },
      removeEventListener(): void { /* as above */ },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: Utter });
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, name, { configurable: true, writable: true, value: canListen && !clip ? Recogniser : undefined });
    }

    if (clip) {
      // No loudness to measure: the page records a fixed window, and "Done speaking" ends it.
      Object.defineProperty(window, 'AudioContext', { configurable: true, writable: true, value: undefined });
      const stream = { getTracks: () => [{ stop: () => undefined }] };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true, value: { getUserMedia: () => Promise.resolve(stream) },
      });
      class Recorder {
        static isTypeSupported(t: string): boolean { return t === 'audio/webm'; }
        state: 'inactive' | 'recording' = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;
        start(): void {
          this.state = 'recording';
          recordingNow = true;
          fake.clips += 1;
        }
        stop(): void {
          if (this.state === 'inactive') return;
          this.state = 'inactive';
          recordingNow = false;
          const words = fake.next;
          setTimeout(() => {
            this.ondataavailable?.({ data: new Blob([`FAKE-SPEECH:${words}`], { type: 'audio/webm' }) });
            this.onstop?.();
          }, 0);
        }
      }
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, writable: true, value: Recorder });
    }
  }, { listen, voices: VOICES, clip: opts.clip === true });
}

/**
 * The stand-in's record as it is now. A one-shot read: only ever after a retrying wait has seen what it reads. A
 * frame's own (a website's chat frame, assistant-websites) is read from that frame: the stand-in is in every frame.
 */
export async function record(page: Page | Frame): Promise<Omit<TalkFake, 'hear' | 'hearPart' | 'quiet' | 'finish'>> {
  return await page.evaluate(() => {
    const f = (window as unknown as TalkWindow).__talk;
    return {
      starts: f.starts, overlaps: f.overlaps, listening: f.listening, lastLang: f.lastLang, spoken: f.spoken, unlocks: f.unlocks, queued: f.queued,
      clips: f.clips, recording: f.recording, next: f.next,
    };
  });
}

/** Waits for the microphone to be open, then it hears `text`. */
export async function hear(page: Page | Frame, text: string): Promise<void> {
  await expect.poll(async () => (await record(page)).listening, { message: 'the microphone never opened' }).toBe(true);
  await page.evaluate((t) => (window as unknown as TalkWindow).__talk.hear(t), text);
}

/** The voice finishes, again and again, until `done` says what was being said is over (a line said a sentence at a time). */
export async function finishSaying(page: Page | Frame, done: () => Promise<boolean>, message: string): Promise<void> {
  await expect.poll(async () => {
    await page.evaluate(() => (window as unknown as TalkWindow).__talk.finish());
    return await done();
  }, { message, timeout: 15_000 }).toBe(true);
}
