/**
 * THE ONE SPEAKER — every place that reads an answer aloud says it through this: the chat corner's Talk
 * (lib/useTalk.ts), the floating helper and the Ask page (lib/useReadAloud.ts). lib/voice.ts holds the rules it
 * follows; this file is their hands in a browser. No React here.
 *
 * TWO VOICES, ONE ANSWER AT A TIME.
 *
 *   the server's   OpenAI's voice through `POST /api/speech` (apps/api/src/routes/speech.ts), only while the platform's
 *                  switch is on and the person is signed in (`serverVoice`). The text goes in pieces (serverPieces):
 *                  a short first one so the voice starts soon, each next one asked for while the one before plays.
 *   the browser's  speechSynthesis, in the most natural voice the device lists (pickVoice), cut into pieces a browser
 *                  says whole (speechChunks).
 *
 * ANY FAILURE OF THE SERVER'S VOICE IS SAID, AND THE BROWSER'S VOICE READS ON. A refusal, a network failure, audio
 * that will not play: the rest of the answer, from the piece that failed, is read by the browser's voice, and one
 * plain line says so (fallbackLine) — never silently, so a person never wonders why the voice changed.
 *
 * THE VOICE IS KEPT FOR THE CONVERSATION. Once chosen for a kind of text (English or Hindi; any voice or one on the
 * device), the same voice says every later answer of that kind while this Speaker lives, even when the browser's
 * list arrives in another order.
 *
 * STOP REALLY STOPS. `stop` cancels the browser's queue, pauses the audio, abandons the requests in flight, and makes
 * every late callback of the stopped answer (a piece's end, a piece's error, a request coming back) touch nothing —
 * not the next answer, and not the caller, who is never told a stopped answer finished.
 *
 * What a browser does differently, and what is done about it:
 *   - Chrome stops a long utterance part way: the answer is said in pieces.
 *   - Chrome sometimes never says an utterance ended: a watchdog moves on once nothing is speaking or queued.
 *   - Voices load late: the first answer waits for them, 1.5 seconds at most.
 *   - iPhone speaks and plays only after a tap: `unlock`, called inside the tap, wakes both.
 */
import {
  cleanForSpeech, fallbackLine, fallbackReason, hasDevanagari, pickVoice, sentenceChunks, serverPieces, speakingRate, speechChunks,
  SPEAKING_PITCH, type FallbackReason,
} from './voice';

/** Said when the browser's own voice fails part way: the answer is still on the screen. */
export const BROWSER_FAILED = 'This browser could not say the answer aloud. It is on the screen.';

/** What `POST /api/speech` answered for one piece: the audio, or the status that refused it (null: no answer at all). */
export type SpeechResult = { ok: true; audio: Blob } | { ok: false; status: number | null };
export type FetchSpeech = (text: string, signal: AbortSignal) => Promise<SpeechResult>;

/** One piece of text, as the server's voice. */
export const fetchSpeech: FetchSpeech = async (text, signal) => {
  try {
    const r = await fetch('/api/speech', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal, cache: 'no-store',
    });
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('audio/')) return { ok: false, status: r.status };
    return { ok: true, audio: await r.blob() };
  } catch {
    return { ok: false, status: null };
  }
};

/** The parts of an <audio> element the Speaker uses. */
export interface AudioLike {
  src: string;
  onended: ((ev: Event) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  play: () => Promise<void>;
  pause: () => void;
  /** The server's voice at the human assistant's speed; pitch is kept by the browser (preservesPitch). */
  playbackRate?: number;
}

/**
 * HOW THE HUMAN ASSISTANT SOUNDS (her settings, 0243; lib/human-assistant.ts): a browser voice by name or chosen for
 * her English, her speed and pitch, and a pause between sentences. Without a style the Speaker reads as it always has.
 */
export interface VoiceStyle {
  lang: 'en-IN' | 'en-GB' | 'en-US';
  /** '' for the most natural voice the device has; else a voice's name, used while the device lists it. */
  voiceName: string;
  rate: number;
  pitch: number;
  /** Silence between sentences, in the browser's voice. */
  pauseMs: number;
}

export interface SpeakerOptions {
  /** A line beside the control: the server's voice fell back, or the browser's failed. Null clears it. */
  onNote: (note: string | null) => void;
  /** Whether the server's voice may be asked now: the switch on and the person signed in. Read at each answer. */
  serverVoice: () => boolean;
  /** The request for one piece; a test passes a stand-in. */
  fetchSpeech?: FetchSpeech;
  /** The element that plays the server's audio; a test passes a stand-in. */
  makeAudio?: () => AudioLike;
  /** The human assistant's voice, read at each answer; null for the plain reading every other page does. */
  style?: () => VoiceStyle | null;
  /** The most characters the server's voice takes a request (GET /api/speech/voice), read at each answer; null: its own. */
  pieceChars?: () => number | null;
}

export interface SayOptions {
  /** Only a voice on this device: never the server's, never one on the browser maker's servers (lib/voice.ts). */
  deviceOnly?: boolean;
  /** The answer has been said to its end. Never called for an answer that was stopped. */
  onDone: () => void;
}

/** One answer being said. Everything a late callback could touch is checked against it. */
interface Job {
  readonly onDone: () => void;
  readonly deviceOnly: boolean;
  /** Stopped: nothing of this answer may act again. */
  stopped: boolean;
  /** Said to its end: `onDone` has run. */
  done: boolean;
  readonly abort: AbortController;
  watchdog: ReturnType<typeof setInterval> | null;
  /** Ends the piece playing now, when it is stopped. */
  endPlay: (() => void) | null;
  readonly urls: string[];
}

/** The voices, waiting for them to load the first time, 1.5 seconds at most. */
function voicesNow(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const now = synth.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const done = (): void => {
      synth.removeEventListener('voiceschanged', done);
      if (t !== null) clearTimeout(t);
      resolve(synth.getVoices());
    };
    t = setTimeout(done, 1500);
    synth.addEventListener('voiceschanged', done);
  });
}

const synthHere = (): SpeechSynthesis | null => (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined'
  && typeof window.SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null);

/** A quarter of a second of silence as MP3 (MPEG-1 Layer III, 32 kb/s, 44.1 kHz, mono; frames of nothing), to wake
 *  the audio element inside a tap on iPhone. A blob, not a data: address, which the page policy does not allow. */
function silence(): Blob {
  const frame = new Uint8Array(104);
  frame.set([0xff, 0xfb, 0x10, 0xc0]);
  const frames = Array.from({ length: 10 }, () => frame);
  return new Blob(frames, { type: 'audio/mpeg' });
}

export class Speaker {
  private job: Job | null = null;
  /** The voice chosen for each kind of text, by voiceURI: kept so the voice never changes mid-conversation. */
  private readonly kept = new Map<string, string>();
  private audio: AudioLike | null = null;
  private readonly opts: SpeakerOptions;

  constructor(opts: SpeakerOptions) {
    this.opts = opts;
  }

  /** Says `text`, stopping whatever was being said. */
  say(text: string, opts: SayOptions): void {
    this.stop();
    const job: Job = {
      onDone: opts.onDone, deviceOnly: opts.deviceOnly === true, stopped: false, done: false,
      abort: new AbortController(), watchdog: null, endPlay: null, urls: [],
    };
    this.job = job;
    const clean = cleanForSpeech(text);
    if (clean === '') {
      this.finish(job);
      return;
    }
    if (!job.deviceOnly && this.opts.serverVoice()) void this.server(job, clean);
    else void this.browser(job, clean);
  }

  /** Stops the answer being said, wherever it is: queued, playing, or still being fetched. */
  stop(): void {
    const job = this.job;
    this.job = null;
    // The audio first, so nothing is playing from an address about to be revoked.
    this.audio?.pause();
    if (job !== null) {
      job.stopped = true;
      job.abort.abort();
      if (job.watchdog !== null) clearInterval(job.watchdog);
      job.endPlay?.();
      for (const u of job.urls) URL.revokeObjectURL(u);
    }
    synthHere()?.cancel();
  }

  /** Inside a tap: iPhone lets the page speak, and play the server's voice, from now on. */
  unlock(): void {
    const synth = synthHere();
    try {
      synth?.cancel();
      if (synth !== null) synth.speak(new SpeechSynthesisUtterance(''));
    } catch {
      /* no voice here; the place that speaks says so */
    }
    if (!this.opts.serverVoice()) return;
    try {
      const a = this.element();
      const url = URL.createObjectURL(silence());
      a.src = url;
      void a.play().catch(() => undefined).finally(() => URL.revokeObjectURL(url));
    } catch {
      /* the server's voice will fall back to the browser's, and say so */
    }
  }

  private element(): AudioLike {
    if (this.audio === null) this.audio = this.opts.makeAudio?.() ?? new Audio();
    return this.audio;
  }

  private finish(job: Job): void {
    if (job.stopped || job.done) return;
    job.done = true;
    if (job.watchdog !== null) clearInterval(job.watchdog);
    for (const u of job.urls) URL.revokeObjectURL(u);
    if (this.job === job) this.job = null;
    job.onDone();
  }

  /* ── the server's voice ── */

  private async server(job: Job, text: string): Promise<void> {
    const pieces = serverPieces(text, this.opts.pieceChars?.() ?? null);
    const ask = this.opts.fetchSpeech ?? fetchSpeech;
    let next: Promise<SpeechResult> | null = pieces[0] === undefined ? null : ask(pieces[0], job.abort.signal);
    for (let i = 0; i < pieces.length; i += 1) {
      const got = next === null ? ({ ok: false, status: null } as const) : await next;
      if (job.stopped) return;
      if (!got.ok) {
        this.fallBack(job, pieces.slice(i).join(' '), fallbackReason(got.status));
        return;
      }
      const after = pieces[i + 1];
      next = after === undefined ? null : ask(after, job.abort.signal);
      const played = await this.play(job, got.audio);
      if (job.stopped) return;
      if (!played) {
        this.fallBack(job, pieces.slice(i).join(' '), 'other');
        return;
      }
    }
    this.finish(job);
  }

  /** One piece of the server's audio, to its end: true when it played, false when it would not. */
  private play(job: Job, audio: Blob): Promise<boolean> {
    let a: AudioLike;
    try {
      a = this.element();
    } catch {
      return Promise.resolve(false);
    }
    const url = URL.createObjectURL(audio);
    job.urls.push(url);
    return new Promise((resolve) => {
      let settled = false;
      const settle = (played: boolean): void => {
        if (settled) return;
        settled = true;
        a.onended = null;
        a.onerror = null;
        job.endPlay = null;
        resolve(played);
      };
      job.endPlay = () => settle(false);
      a.onended = () => settle(true);
      a.onerror = () => settle(false);
      a.src = url;
      const style = this.opts.style?.() ?? null;
      if (style !== null) a.playbackRate = style.rate;
      a.play().catch(() => settle(false));
    });
  }

  /** The rest of the answer in the browser's voice, said in one plain line. */
  private fallBack(job: Job, rest: string, reason: FallbackReason): void {
    // Anything still being fetched is no longer wanted.
    job.abort.abort();
    this.opts.onNote(fallbackLine(reason));
    void this.browser(job, rest);
  }

  /* ── the browser's voice ── */

  /** The voice for this text: the one already chosen for its kind when the device still lists it, else the best. */
  private async voiceFor(synth: SpeechSynthesis, text: string, deviceOnly: boolean, style: VoiceStyle | null): Promise<SpeechSynthesisVoice | null> {
    const hindi = hasDevanagari(text);
    const voices = await voicesNow(synth);
    // Her voice by name, while the device lists it (and, for the visitor's own file, while it runs on the device).
    if (style !== null && style.voiceName !== '' && !hindi) {
      const named = voices.find((v) => v.name === style.voiceName && (!deviceOnly || v.localService));
      if (named !== undefined) return named;
    }
    const prefer = style?.lang ?? 'en-IN';
    const kind = `${hindi ? 'hi' : prefer}${deviceOnly ? '-device' : ''}`;
    const uri = this.kept.get(kind);
    const same = uri === undefined ? undefined : voices.find((v) => v.voiceURI === uri);
    if (same !== undefined) return same;
    const best = pickVoice(voices, { hindi, deviceOnly, prefer });
    if (best === null) this.kept.delete(kind);
    else this.kept.set(kind, best.voiceURI);
    return best;
  }

  private async browser(job: Job, text: string): Promise<void> {
    const synth = synthHere();
    if (synth === null) {
      this.opts.onNote(BROWSER_FAILED);
      this.finish(job);
      return;
    }
    const style = this.opts.style?.() ?? null;
    const voice = await this.voiceFor(synth, text, job.deviceOnly, style);
    if (job.stopped) return;
    // With a pause between sentences, a sentence at a time; else as many as fit a piece, all queued at once.
    const paced = style !== null && style.pauseMs > 0;
    const chunks = paced ? sentenceChunks(text) : speechChunks(text);
    if (chunks.length === 0) {
      this.finish(job);
      return;
    }
    const lang = voice?.lang ?? (hasDevanagari(text) ? 'hi-IN' : style?.lang ?? 'en-IN');
    const rate = style === null ? speakingRate(voice) : style.rate;
    const pitch = style === null ? SPEAKING_PITCH : style.pitch;
    /** In a pause between two sentences: nothing is speaking, and that is not the end. */
    let between = false;
    const utter = (i: number): SpeechSynthesisUtterance => {
      const u = new SpeechSynthesisUtterance(chunks[i] ?? '');
      if (voice !== null) u.voice = voice;
      u.lang = lang;
      u.rate = rate;
      u.pitch = pitch;
      const last = i === chunks.length - 1;
      if (last) u.onend = () => this.finish(job);
      else if (paced) {
        u.onend = () => {
          if (job.stopped || job.done) return;
          between = true;
          setTimeout(() => {
            between = false;
            if (!job.stopped && !job.done) synth.speak(utter(i + 1));
          }, style?.pauseMs ?? 0);
        };
      }
      u.onerror = (e) => {
        // Cancelled by Stop or by a new answer: not a fault. Nor is anything a stopped answer's piece reports late.
        if (e.error === 'interrupted' || e.error === 'canceled' || job.done || job.stopped) return;
        this.opts.onNote(BROWSER_FAILED);
        // The pieces still queued are dropped with it: whoever listens next must not hear our own voice.
        synth.cancel();
        this.finish(job);
      };
      return u;
    };
    if (paced) synth.speak(utter(0));
    else chunks.forEach((_, i) => synth.speak(utter(i)));
    // Chrome sometimes never fires the last `end`: once nothing is speaking or queued for a moment, it has finished.
    let idle = 0;
    job.watchdog = setInterval(() => {
      if (synth.speaking || synth.pending || between) {
        idle = 0;
        return;
      }
      idle += 1;
      if (idle >= 3) this.finish(job);
    }, 400);
  }
}
