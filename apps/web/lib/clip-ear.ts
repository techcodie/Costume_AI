/**
 * LISTENING WHERE THE BROWSER CANNOT — Firefox and some Safari have no speech recogniser, so the voice mode records a
 * short clip and the app turns it into words (POST /api/speech/hear → the API's transcription service, OpenAI's
 * Whisper unless the server names another). The client's point of 22 December: voice "by default, without fail", in every browser.
 *
 * One clip per thing said:
 *   - it waits up to EAR_WAIT_MS for the person to start speaking; a clip with nobody in it is never sent (quiet);
 *   - it ends EAR_SILENCE_MS after they stop, or at EAR_MAX_MS, or when they press "Done speaking" (`finish`);
 *   - where the page cannot measure the sound (no AudioContext), it records EAR_PLAIN_MS and the button ends it sooner.
 *
 * Signed-in members only: the API refuses anybody else, and the corner does not offer it to them. Nothing is kept,
 * here or on the server: the clip is sent once and dropped. The microphone stays open for the conversation, so the
 * browser asks once, and is released when the voice ends (`dispose`).
 *
 * No React here.
 */

export type EarResult = { kind: 'heard'; text: string } | { kind: 'quiet' } | { kind: 'failed'; problem: string };

/** The longest wait for somebody to start speaking, the silence that ends what they said, and the longest clip. */
export const EAR_WAIT_MS = 8_000;
export const EAR_SILENCE_MS = 1_200;
export const EAR_MAX_MS = 12_000;
/** Where the sound cannot be measured: a fixed clip, ended sooner by "Done speaking". */
export const EAR_PLAIN_MS = 6_000;
/** Loudness (root mean square of the samples, 0 to 1) above which somebody is speaking. */
const SPEAKING_LEVEL = 0.02;

export const EAR_SIGNED_OUT = 'Listening in this browser needs you to be signed in. Type what you would say instead.';
export const EAR_NO_MIC = 'This site is not allowed to use the microphone. Type what you would say instead.';
export const EAR_FAILED = 'What you said could not be turned into words just now.';

/** Whether this browser can record a clip at all. Read in the browser only. */
export function clipEarAvailable(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
    && typeof window.MediaRecorder !== 'undefined';
}

/** The first type this browser records that the API accepts (apps/api/src/transcription/clip.ts CLIP_TYPES). */
function recordType(): string | undefined {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg', 'audio/mp4'];
  const can = typeof MediaRecorder.isTypeSupported === 'function' ? MediaRecorder.isTypeSupported.bind(MediaRecorder) : null;
  return can === null ? undefined : types.find((t) => can(t));
}

async function base64Of(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The clip, as words: the API's answer, or why not, in a sentence for the person. */
export async function hearClip(blob: Blob, lang: 'en' | 'hi'): Promise<EarResult> {
  const type = (blob.type === '' ? 'audio/webm' : blob.type).split(';')[0] ?? 'audio/webm';
  try {
    const r = await fetch('/api/speech/hear', {
      method: 'POST', headers: { 'content-type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ audio: await base64Of(blob), type, lang }),
    });
    const body: unknown = await r.json().catch(() => null);
    const said = typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string' ? body.message : null;
    if (r.status === 401) return { kind: 'failed', problem: EAR_SIGNED_OUT };
    if (!r.ok) return { kind: 'failed', problem: said ?? EAR_FAILED };
    const text = typeof body === 'object' && body !== null && 'text' in body && typeof body.text === 'string' ? body.text.trim() : '';
    return text === '' ? { kind: 'quiet' } : { kind: 'heard', text };
  } catch {
    return { kind: 'failed', problem: EAR_FAILED };
  }
}

export class ClipEar {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private meter: (() => void) | null = null;
  /** Bumped by stop and dispose: a clip from before is never sent, and its answer never acted on. */
  private generation = 0;
  /** A clip is being recorded now: the corner shows "Done speaking". */
  recording = false;
  private readonly onRecording: (recording: boolean) => void;

  constructor(onRecording: (recording: boolean) => void = () => undefined) {
    this.onRecording = onRecording;
  }

  /** Records one thing said, and answers with its words, a silence, or why it could not. */
  listen(lang: 'en' | 'hi', done: (r: EarResult) => void): void {
    this.stop();
    const gen = this.generation;
    void (async () => {
      try {
        if (this.stream === null) this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        if (gen === this.generation) done({ kind: 'failed', problem: EAR_NO_MIC });
        return;
      }
      if (gen !== this.generation) return;
      const type = recordType();
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(this.stream, type === undefined ? undefined : { mimeType: type });
      } catch {
        done({ kind: 'failed', problem: EAR_FAILED });
        return;
      }
      const parts: Blob[] = [];
      let spoke = false;
      rec.ondataavailable = (e: BlobEvent) => { if (e.data.size > 0) parts.push(e.data); };
      rec.onstop = () => {
        this.cleanUp();
        if (gen !== this.generation) return;
        const blob = new Blob(parts, { type: rec.mimeType || type || 'audio/webm' });
        // Measured, and nobody spoke: never sent.
        if ((this.measured && !spoke) || blob.size === 0) { done({ kind: 'quiet' }); return; }
        void hearClip(blob, lang).then((r) => { if (gen === this.generation) done(r); });
      };
      this.recorder = rec;
      this.measured = false;
      rec.start();
      this.setRecording(true);
      const end = (): void => { if (rec.state !== 'inactive') rec.stop(); };
      this.meter = this.measure(this.stream, () => { spoke = true; }, end);
      if (this.meter === null) this.timers.push(setTimeout(end, EAR_PLAIN_MS));
      this.timers.push(setTimeout(end, EAR_MAX_MS));
    })();
  }

  /** Whether the clip now being recorded is measured (somebody is heard starting and stopping). */
  private measured = false;

  /**
   * Watches the loudness: `spoke` once somebody starts, `end` after they stop for EAR_SILENCE_MS, or after EAR_WAIT_MS
   * with nobody. Null where the page cannot measure sound.
   */
  private measure(stream: MediaStream, spoke: () => void, end: () => void): (() => void) | null {
    const Ctx = (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
    if (Ctx === undefined) return null;
    let ctx: AudioContext;
    try {
      ctx = new Ctx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const started = Date.now();
      let speaking = false;
      let quietSince = 0;
      const tick = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const x of samples) sum += x * x;
        const level = Math.sqrt(sum / samples.length);
        const now = Date.now();
        if (level > SPEAKING_LEVEL) {
          if (!speaking) spoke();
          speaking = true;
          quietSince = 0;
        } else if (speaking) {
          if (quietSince === 0) quietSince = now;
          else if (now - quietSince >= EAR_SILENCE_MS) end();
        } else if (now - started >= EAR_WAIT_MS) {
          end();
        }
      }, 100);
      this.measured = true;
      return () => { clearInterval(tick); void ctx.close().catch(() => undefined); };
    } catch {
      return null;
    }
  }

  private setRecording(on: boolean): void {
    if (this.recording === on) return;
    this.recording = on;
    this.onRecording(on);
  }

  private cleanUp(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.meter?.();
    this.meter = null;
    this.recorder = null;
    this.setRecording(false);
  }

  /** "Done speaking": what has been recorded is sent now. */
  finish(): void {
    const rec = this.recorder;
    if (rec !== null && rec.state !== 'inactive') rec.stop();
  }

  /** Stops recording and drops the clip: nothing is sent, and nothing is answered. */
  stop(): void {
    this.generation += 1;
    const rec = this.recorder;
    this.cleanUp();
    if (rec !== null && rec.state !== 'inactive') {
      try { rec.stop(); } catch { /* already stopped */ }
    }
  }

  /** The voice ended: the microphone is released. */
  dispose(): void {
    this.stop();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
  }
}

/** Beside a microphone that records clips: where the words go, as every microphone on the site says where its go. */
export const CLIP_NOTE = 'This browser cannot turn speech into words itself, so what you say is recorded and sent once to our speech service to be turned into words. Nothing is kept.';

/** Said when a clip held nobody speaking. */
export const EAR_NOTHING = 'Nothing was heard. Tap the microphone and speak.';

/**
 * A typing microphone's stand-in where the browser has no recogniser (signed-in members only: the corner and the Ask
 * page). One tap records one thing said; a second tap, or EAR_PLAIN_MS without measurable sound, sends it. Its words
 * come back as a recogniser's would; the microphone is released after each clip.
 */
export interface ClipTyping {
  /** Tap: start recording, or send what is being recorded. */
  toggle: (done: (r: EarResult) => void) => void;
  dispose: () => void;
}

export function clipTyping(onRecording: (recording: boolean) => void): ClipTyping {
  let ear: ClipEar | null = null;
  return {
    toggle(done) {
      if (ear !== null && ear.recording) { ear.finish(); return; }
      const mine = ear ?? new ClipEar(onRecording);
      ear = mine;
      mine.listen('en', (r) => { mine.dispose(); done(r); });
    },
    dispose() { ear?.dispose(); },
  };
}
