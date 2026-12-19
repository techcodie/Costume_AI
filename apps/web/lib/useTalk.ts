'use client';

/**
 * TALK IN THE CHAT CORNER — the hands-free loop sir asked about on the 19 December call: listen, ask, say the
 * answer, listen again, until the person ends it (components/studio/AssistantTalk.tsx draws it).
 *
 * The loop is lib/assistant-talk.ts's `talkStep`; this file is its hands. It listens with the browser's speech
 * recogniser (lib/speech.ts, en-IN, one utterance at a time and started again after each), and speaks with the
 * browser's own voice: the most natural one the device has, chosen by name and language (pickVoice), and kept for
 * the whole conversation once chosen. Nothing is recorded or kept, and no model writes what is said: the words are
 * the reply's (the contract's `spoken`), as the API sent them.
 *
 * While the answer is said the microphone stays open, so the person can say "stop" or ask something else (bargesIn);
 * the Stop button does the same and always works, including where the browser cannot listen while it speaks — there
 * the answer is said in full, and the microphone opens after it. Once the answer is over, a fresh microphone listens:
 * the one open during it may still be finishing our own last words, which must not come back as a question.
 *
 * What a browser does differently, and what is done about it:
 *   - Chrome stops a long utterance part way: the answer is said in pieces (speechChunks).
 *   - Chrome sometimes never says an utterance ended: a watchdog moves on once nothing is speaking or queued.
 *   - Voices load late: the first answer waits for them, 1.5 seconds at most.
 *   - iPhone speaks only after a tap: the Talk tap itself says an empty utterance.
 *   - Firefox cannot listen: Talk says so and does not start.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { bargesIn, hasDevanagari, isOwnLine, pickVoice, speechChunks, TALK_OFF, talkStep, type TalkEffect, type TalkEvent, type TalkState } from './assistant-talk';
import { hearingProblem, recognitionCtor, type Recognition } from './speech';
import type { AskOptions, AskSettled } from './useAssistant';

/** The recogniser with the parts Talk uses beyond the typing mic's: interim results and their `isFinal`. */
interface TalkRecognition extends Omit<Recognition, 'onresult'> {
  continuous?: boolean;
  abort?: () => void;
  onresult: ((e: { resultIndex?: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
}

export const CANNOT_LISTEN = 'Talk needs a browser that can listen, such as Chrome, Edge or Safari.';
export const CANNOT_SPEAK = 'Talk needs a browser that can speak. This one cannot.';
/** Said when an answer came back with nothing to say aloud: its words are on the screen. */
export const ON_SCREEN = 'The answer is on the screen.';
export const STOPPED_LISTENING = 'Your browser stopped listening. Tap Listen again to carry on.';

type Ask = (question: string, talk: AskOptions) => void;

/** Why Talk cannot run here, or null. Read in the browser only. */
export function talkUnsupported(): string | null {
  if (recognitionCtor() === null) return CANNOT_LISTEN;
  if (typeof window.speechSynthesis === 'undefined' || typeof window.SpeechSynthesisUtterance === 'undefined') return CANNOT_SPEAK;
  return null;
}

/** The voices, waiting for them to load the first time, 1.5 seconds at most. */
function voicesNow(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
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

/**
 * Everything the recogniser has heard of this utterance, and whether it is final. One utterance per recogniser
 * (`continuous` is off), so that is every result it holds: Chrome splits words still being heard into a settled
 * piece and a changing one, and an engine may finish an utterance in more than one piece. Final once every piece is.
 */
export function latest(e: Parameters<NonNullable<TalkRecognition['onresult']>>[0]): { text: string; final: boolean } {
  const all = Array.from(e.results);
  const text = all.map((r) => r[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim();
  return { text, final: all.length > 0 && all.every((r) => r.isFinal !== false) };
}

/** The loop's hands: the recogniser, the voice, and the question in flight. One per chat corner; exported for
 * unit/assistant-talk-controller.test.ts, which drives it with a stand-in microphone and voice. */
export class TalkController {
  state: TalkState = TALK_OFF;
  private rec: TalkRecognition | null = null;
  private heard = false;
  private quickEnds = 0;
  private startedAt = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  /** The voice chosen for this conversation, by its voiceURI; kept so the voice never changes mid-conversation. */
  private voiceUri: { uri: string; hindi: boolean } | null = null;

  private readonly onState: (s: TalkState) => void;
  private readonly onNote: (note: string | null) => void;
  /** The words heard so far of a question still being said, or null. */
  private readonly onHearing: (words: string | null) => void;
  /** The corner's ask as it is now: read at each question, so a new lane or page is used. */
  private readonly ask: () => Ask;

  constructor(onState: (s: TalkState) => void, onNote: (note: string | null) => void, onHearing: (words: string | null) => void, ask: () => Ask) {
    this.onState = onState;
    this.onNote = onNote;
    this.onHearing = onHearing;
    this.ask = ask;
  }

  dispatch = (event: TalkEvent): void => {
    const { state, effects } = talkStep(this.state, event);
    if (state !== this.state) {
      this.state = state;
      this.onState(state);
      this.onHearing(null);
    }
    for (const fx of effects) this.run(fx);
  };

  private run(fx: TalkEffect): void {
    switch (fx.kind) {
      case 'listen': this.listen(); return;
      case 'deafen': this.deafen(); return;
      case 'silence': this.silence(); return;
      case 'ask': this.askNow(fx.turn, fx.question); return;
      case 'say': void this.say(fx.turn, fx.text); return;
    }
  }

  private askNow(turn: number, question: string): void {
    this.onNote(null);
    this.ask()(question, {
      talk: true,
      onSettled: (s: AskSettled) => {
        // A reply with no words to say (none, or none left once markup is taken out) still says where the answer is.
        const say = s.kind === 'reply' ? (s.spoken !== null && s.spoken.trim() !== '' ? s.spoken : ON_SCREEN) : s.kind === 'failed' ? s.text : '';
        this.dispatch({ type: 'settled', turn, say });
      },
    });
  }

  private listen(): void {
    if (this.rec !== null) return;
    const Ctor = recognitionCtor();
    if (Ctor === null) {
      this.dispatch({ type: 'micFailed', problem: CANNOT_LISTEN });
      return;
    }
    const r = new Ctor() as unknown as TalkRecognition;
    r.lang = 'en-IN';
    r.interimResults = true;
    r.continuous = false;
    this.heard = false;
    let failed = false;
    /** The question so far, while it is being said: asked if the recogniser ends without ever calling it final. */
    let pending = '';
    r.onresult = (e) => {
      if (this.rec !== r) return;
      const { text, final } = latest(e);
      const s = this.state;
      if (s.mode === 'speaking') {
        // Over the answer, only once the person has finished: "wait" alone may be the start of "wait, what about
        // silk", which is a question, and acting on the "wait" would throw the question away.
        if (!final) return;
        const b = bargesIn(text, s.text);
        if (b.kind === 'stop') {
          this.heard = true;
          this.dispatch({ type: 'hush' });
        } else if (b.kind === 'ask') {
          this.heard = true;
          this.dispatch({ type: 'heard', text: b.question });
        }
        return;
      }
      if (s.mode !== 'listening' || text === '') return;
      // The bar's own words, read aloud by a screen reader and heard back through the speakers: not shown as heard,
      // never asked, and the microphone ending after them counts as a silence.
      if (isOwnLine(text)) {
        pending = '';
        return;
      }
      if (!final) {
        // The question as it is being said, so the person sees they are heard.
        pending = text;
        this.onHearing(text);
        return;
      }
      this.heard = true;
      this.dispatch({ type: 'heard', text });
    };
    r.onerror = (e) => {
      if (this.rec !== r || e.error === 'no-speech' || e.error === 'aborted') return;
      failed = true;
      this.dispatch({ type: 'micFailed', problem: hearingProblem(e.error) });
    };
    r.onend = () => {
      if (this.rec !== r) return;
      this.rec = null;
      if (failed || this.heard) return;
      // Words were shown as heard but never called final (an engine that stops on a pause): they are the question,
      // not a silence.
      if (pending !== '' && this.state.mode === 'listening') {
        this.heard = true;
        this.dispatch({ type: 'heard', text: pending });
        return;
      }
      // A recogniser that ends the moment it starts, again and again, is one that will not listen: stop asking it.
      this.quickEnds = Date.now() - this.startedAt < 300 ? this.quickEnds + 1 : 0;
      if (this.quickEnds >= 3) {
        this.quickEnds = 0;
        this.dispatch({ type: 'micFailed', problem: STOPPED_LISTENING });
        return;
      }
      this.dispatch({ type: 'quiet' });
    };
    this.rec = r;
    this.startedAt = Date.now();
    try {
      r.start();
    } catch {
      this.rec = null;
      this.dispatch({ type: 'micFailed', problem: STOPPED_LISTENING });
    }
  }

  private deafen(): void {
    const r = this.rec;
    this.rec = null;
    if (r === null) return;
    r.onresult = null;
    r.onerror = null;
    r.onend = null;
    try {
      if (r.abort !== undefined) r.abort();
      else r.stop();
    } catch {
      /* already stopped */
    }
  }

  private silence(): void {
    if (this.watchdog !== null) clearInterval(this.watchdog);
    this.watchdog = null;
    if (typeof window.speechSynthesis !== 'undefined') window.speechSynthesis.cancel();
  }

  /** The voice for this text: the one already chosen when it suits, else the best this device has. */
  private async voiceFor(text: string): Promise<SpeechSynthesisVoice | null> {
    const hindi = hasDevanagari(text);
    const voices = await voicesNow();
    const kept = this.voiceUri;
    if (kept !== null && kept.hindi === hindi) {
      const same = voices.find((v) => v.voiceURI === kept.uri);
      if (same !== undefined) return same;
    }
    const best = pickVoice(voices, { hindi });
    this.voiceUri = best === null ? null : { uri: best.voiceURI, hindi };
    return best;
  }

  private async say(turn: number, text: string): Promise<void> {
    const synth = window.speechSynthesis;
    this.silence();
    const voice = await this.voiceFor(text);
    const now = this.state;
    if (now.mode !== 'speaking' || now.turn !== turn) return;
    const chunks = speechChunks(text);
    if (chunks.length === 0) {
      this.dispatch({ type: 'spoke', turn });
      return;
    }
    const lang = voice?.lang ?? (hasDevanagari(text) ? 'hi-IN' : 'en-IN');
    let done = false;
    /* This answer's own watchdog: a late callback of this answer, after the next has begun, never touches the next's. */
    let watchdog: ReturnType<typeof setInterval> | null = null;
    const finish = (): void => {
      if (done) return;
      done = true;
      if (watchdog !== null) clearInterval(watchdog);
      if (this.watchdog === watchdog) this.watchdog = null;
      this.dispatch({ type: 'spoke', turn });
    };
    const current = (): boolean => this.state.mode === 'speaking' && this.state.turn === turn;
    chunks.forEach((chunk, i) => {
      const u = new SpeechSynthesisUtterance(chunk);
      if (voice !== null) u.voice = voice;
      u.lang = lang;
      if (i === chunks.length - 1) u.onend = finish;
      u.onerror = (e) => {
        // Cancelled by Stop or by a new answer: not a fault, and the loop has already moved on. Nor is anything an
        // earlier answer's piece reports once another answer is being said.
        if (e.error === 'interrupted' || e.error === 'canceled' || done || !current()) return;
        this.onNote('This browser could not say the answer aloud. It is on the screen.');
        // The pieces still queued are dropped with it: the loop is about to listen, and must not hear our own voice.
        synth.cancel();
        finish();
      };
      synth.speak(u);
    });
    // Chrome sometimes never fires the last `end`: once nothing is speaking or queued for a moment, it has finished.
    let idle = 0;
    watchdog = setInterval(() => {
      if (synth.speaking || synth.pending) {
        idle = 0;
        return;
      }
      idle += 1;
      if (idle >= 3) finish();
    }, 400);
    this.watchdog = watchdog;
  }

  /** The Talk tap: inside the click, so iPhone lets the page speak from now on. */
  start(): void {
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    } catch {
      /* no voice here; talkUnsupported has said so */
    }
    this.quickEnds = 0;
    this.dispatch({ type: 'start' });
  }

  /** Torn down with the corner: nothing left listening or speaking. */
  dispose(): void {
    this.deafen();
    this.silence();
    // Off, with the count of questions kept: a turn is never minted twice (lib/assistant-talk.ts).
    this.state = { mode: 'off', turn: this.state.turn };
  }
}

export interface Talk {
  state: TalkState;
  on: boolean;
  /** The words heard so far of a question still being said; null when nothing is being heard. */
  hearing: string | null;
  /** A line under the bar: the voice failed and the answer is on the screen. */
  note: string | null;
  /** Why Talk cannot run in this browser, shown when the person taps Talk; null where it can. */
  unsupported: string | null;
  start: () => void;
  end: () => void;
  /** Stop: stop saying the answer, and listen again. */
  hush: () => void;
  resume: () => void;
  /** A typed or tapped question while Talk is on: asked, and its answer said. False when Talk is off. */
  say: (question: string) => boolean;
}

export function useTalk(ask: Ask): Talk {
  const [state, setState] = useState<TalkState>(TALK_OFF);
  const [note, setNote] = useState<string | null>(null);
  const [hearing, setHearing] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState<string | null>(null);
  const askNow = useRef(ask);
  askNow.current = ask;
  const ctl = useRef<TalkController | null>(null);
  if (ctl.current === null) ctl.current = new TalkController(setState, setNote, setHearing, () => askNow.current);

  useEffect(() => () => ctl.current?.dispose(), []);

  const start = useCallback((): void => {
    const why = talkUnsupported();
    setUnsupported(why);
    setNote(null);
    if (why === null) ctl.current?.start();
  }, []);
  const end = useCallback((): void => {
    setUnsupported(null);
    ctl.current?.dispatch({ type: 'end' });
  }, []);
  const hush = useCallback((): void => ctl.current?.dispatch({ type: 'hush' }), []);
  const resume = useCallback((): void => ctl.current?.dispatch({ type: 'resume' }), []);
  const say = useCallback((question: string): boolean => {
    const c = ctl.current;
    if (c === null || c.state.mode === 'off') return false;
    c.dispatch({ type: 'heard', text: question });
    return true;
  }, []);

  return { state, on: state.mode !== 'off', hearing: state.mode === 'listening' ? hearing : null, note, unsupported, start, end, hush, resume, say };
}
