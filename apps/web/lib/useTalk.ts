'use client';

/**
 * TALK IN THE CHAT CORNER — the hands-free loop sir asked about on the 19 December call: listen, ask, say the
 * answer, listen again, until the person ends it (components/studio/AssistantTalk.tsx draws it).
 *
 * The loop is lib/assistant-talk.ts's `talkStep`; this file is its hands. It listens with the browser's speech
 * recogniser (lib/speech.ts, en-IN, one utterance at a time and started again after each), and speaks through the
 * app's one Speaker (lib/speaker.ts): OpenAI's voice when the platform has it switched on and the person is signed in,
 * else the most natural voice the browser has, chosen by name and language and kept for the whole conversation. Nothing
 * is recorded or kept, and no model writes what is said: the words are the reply's (the contract's `spoken`), as the
 * API sent them.
 *
 * AN ANSWER THAT QUOTES A FILE THE VISITOR ATTACHED is said on the device only: never by the server's voice, and never
 * by a browser voice that runs on its maker's servers. Its words go nowhere they were not already sent.
 *
 * While the answer is said the microphone stays open, so the person can say "stop" or ask something else (bargesIn);
 * the Stop button does the same and always works, including where the browser cannot listen while it speaks — there
 * the answer is said in full, and the microphone opens after it. Once the answer is over, a fresh microphone listens:
 * the one open during it may still be finishing our own last words, which must not come back as a question.
 *
 * What a browser does differently is lib/speaker.ts's, apart from listening:
 *   - iPhone speaks only after a tap: the Talk tap itself wakes the voice (Speaker.unlock).
 *   - Firefox cannot listen: Talk says so and does not start.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { bargesIn, isOwnLine, TALK_OFF, talkStep, type TalkEffect, type TalkEvent, type TalkState } from './assistant-talk';
import { ClipEar, clipEarAvailable } from './clip-ear';
import { Speaker, type SpeakerOptions, type VoiceStyle } from './speaker';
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

/**
 * A spoken command's turn (lib/assistant-commands.ts, lib/human-assistant.ts): what she says, what happens at once
 * (a slower voice is set before she says she will be slower), and what happens once she has said it (a page opens,
 * the voice waits or ends). `after` is dropped when the line is stopped part way: "stop" means stop.
 */
export interface CommandTurn { say: string; now?: () => void; after?: () => void }

/** The human assistant's parts of the loop; every one optional, so Talk without them is Talk as it was. */
export interface TalkExtras {
  /** A command, or null to ask the library. Asked of everything heard or typed before it goes to the library. */
  command?: (said: string) => CommandTurn | null;
  /** The recogniser's language, read at each listen: en-IN, en-GB, en-US or hi-IN. */
  listenLang?: () => string;
  /** Where the browser cannot listen: a clip recorder, for a signed-in member (lib/clip-ear.ts); null for anybody else. */
  ear?: () => ClipEar | null;
  /**
   * 0246 · where the browser can neither listen nor record, the person types and the voice answers aloud: listening
   * is then not tried at all, so it never fails, and a typed line is asked and said as a heard one is.
   */
  typeOnly?: () => boolean;
}

/**
 * 0246 · whether the voice can only answer what is typed: no recogniser, no clip to stand in for one, and a voice to
 * speak with. Read in the browser only.
 */
export function talkTypeOnly(ear = false): boolean {
  return recognitionCtor() === null && !(ear && clipEarAvailable())
    && typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

/** Why Talk cannot run here, or null. Read in the browser only. `ear`: a recorded clip may stand in for listening. */
export function talkUnsupported(ear = false): string | null {
  if (recognitionCtor() === null && !(ear && clipEarAvailable())) return CANNOT_LISTEN;
  if (typeof window.speechSynthesis === 'undefined' || typeof window.SpeechSynthesisUtterance === 'undefined') return CANNOT_SPEAK;
  return null;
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
  /** The voice: the server's or the browser's, one answer at a time, kept for the conversation. */
  private readonly speaker: Speaker;
  /** The turn whose answer quotes the visitor's own attached file: said on the device only. */
  private ownFileTurn: number | null = null;
  /** What a command does once its line has been said, for that turn only. */
  private after: { turn: number; run: () => void } | null = null;
  /** A clip is being recorded in place of the recogniser (lib/clip-ear.ts). */
  private earOn: ClipEar | null = null;
  private readonly extras: TalkExtras;

  private readonly onState: (s: TalkState) => void;
  private readonly onNote: (note: string | null) => void;
  /** The words heard so far of a question still being said, or null. */
  private readonly onHearing: (words: string | null) => void;
  /** The corner's ask as it is now: read at each question, so a new lane or page is used. */
  private readonly ask: () => Ask;

  /** `voice`: whether the server's voice may be asked (read at each answer), and stand-ins for a test. */
  constructor(
    onState: (s: TalkState) => void, onNote: (note: string | null) => void, onHearing: (words: string | null) => void, ask: () => Ask,
    voice: Omit<SpeakerOptions, 'onNote'> = { serverVoice: () => false },
    extras: TalkExtras = {},
  ) {
    this.extras = extras;
    this.onState = onState;
    this.onNote = onNote;
    this.onHearing = onHearing;
    this.ask = ask;
    this.speaker = new Speaker({ ...voice, onNote });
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
      case 'silence': this.speaker.stop(); return;
      case 'ask': this.askNow(fx.turn, fx.question); return;
      case 'say': {
        const { turn } = fx;
        // A late `spoke` for an earlier answer changes nothing (talkStep checks the turn). A command's `after` runs
        // first, so a voice that ends or waits never opens a microphone on its way out.
        this.speaker.say(fx.text, {
          deviceOnly: this.ownFileTurn === turn,
          onDone: () => {
            const after = this.after;
            if (after !== null && after.turn === turn) {
              this.after = null;
              after.run();
            }
            this.dispatch({ type: 'spoke', turn });
          },
        });
        return;
      }
    }
  }

  private askNow(turn: number, question: string): void {
    this.onNote(null);
    this.after = null;
    const handled = this.extras.command?.(question) ?? null;
    if (handled !== null) {
      this.ownFileTurn = null;
      handled.now?.();
      if (handled.after !== undefined) this.after = { turn, run: handled.after };
      // Settled after this step has finished, as an answer from the library is.
      queueMicrotask(() => this.dispatch({ type: 'settled', turn, say: handled.say }));
      return;
    }
    this.ask()(question, {
      talk: true,
      onSettled: (s: AskSettled) => {
        // A reply with no words to say (none, or none left once markup is taken out) still says where the answer is.
        const say = s.kind === 'reply' ? (s.spoken !== null && s.spoken.trim() !== '' ? s.spoken : ON_SCREEN) : s.kind === 'failed' ? s.text : '';
        this.ownFileTurn = s.kind === 'reply' && s.ownFile === true ? turn : null;
        this.dispatch({ type: 'settled', turn, say });
      },
    });
  }

  private listen(): void {
    if (this.rec !== null || this.earOn !== null) return;
    const Ctor = recognitionCtor();
    if (Ctor === null) {
      const ear = this.extras.ear?.() ?? null;
      if (ear !== null) {
        this.listenByClip(ear);
        return;
      }
      if (this.extras.typeOnly?.() === true) return;
      this.dispatch({ type: 'micFailed', problem: CANNOT_LISTEN });
      return;
    }
    const r = new Ctor() as unknown as TalkRecognition;
    r.lang = this.extras.listenLang?.() ?? 'en-IN';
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

  /**
   * One clip, in place of the recogniser. Never while the voice speaks: the clip would hold our own voice. The Stop
   * button interrupts there, and the clip starts once the answer has been said.
   */
  private listenByClip(ear: ClipEar): void {
    if (this.state.mode !== 'listening') return;
    this.earOn = ear;
    const lang = (this.extras.listenLang?.() ?? 'en-IN').startsWith('hi') ? 'hi' : 'en';
    ear.listen(lang, (heard) => {
      if (this.earOn !== ear) return;
      this.earOn = null;
      if (heard.kind === 'heard') {
        if (isOwnLine(heard.text)) this.dispatch({ type: 'quiet' });
        else this.dispatch({ type: 'heard', text: heard.text });
      } else if (heard.kind === 'quiet') {
        this.dispatch({ type: 'quiet' });
      } else {
        this.dispatch({ type: 'micFailed', problem: heard.problem });
      }
    });
  }

  private deafen(): void {
    const ear = this.earOn;
    this.earOn = null;
    ear?.stop();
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

  /** The Talk tap: inside the click, so iPhone lets the page speak from now on. */
  start(): void {
    this.speaker.unlock();
    this.quickEnds = 0;
    this.dispatch({ type: 'start' });
  }

  /** Torn down with the corner: nothing left listening or speaking. */
  dispose(): void {
    this.after = null;
    this.deafen();
    this.speaker.stop();
    // Off, with the count of questions kept: a turn is never minted twice (lib/assistant-talk.ts).
    this.state = { mode: 'off', turn: this.state.turn };
  }
}

export interface Talk {
  state: TalkState;
  on: boolean;
  /** The words heard so far of a question still being said; null when nothing is being heard. */
  hearing: string | null;
  /** A line under the bar: the voice failed and the answer is on the screen, or the browser's voice read instead. */
  note: string | null;
  /** The server's voice is in use for this person: the bar says whose voice it is. */
  serverVoice: boolean;
  /** Why Talk cannot run in this browser, shown when the person taps Talk; null where it can. */
  unsupported: string | null;
  /** A clip is being recorded in place of the browser's recogniser: "Done speaking" sends it now. */
  recording: boolean;
  /** 0246 · on, and the person types while the voice answers aloud: this browser cannot listen (TalkOptions.typeIfDeaf). */
  typeOnly: boolean;
  /** Talk on. `opening`: a line said first (the human assistant's greeting), then it listens. False where it cannot. */
  start: (opening?: string) => boolean;
  end: () => void;
  /** Stop: stop saying the answer, and listen again. */
  hush: () => void;
  resume: () => void;
  /** A typed or tapped question while Talk is on: asked, and its answer said. False when Talk is off. */
  say: (question: string) => boolean;
  /** A line of the voice's own (her quiet line, a line said again), said while Talk is on. */
  speak: (text: string) => void;
  /** "Done speaking": the clip being recorded is sent now. */
  doneSpeaking: () => void;
}

export interface TalkOptions {
  /** The platform's switch is on and the person is signed in (the API refuses anybody else). */
  serverVoice?: boolean;
  /** The human assistant's voice, read at each answer; absent for Talk as it always was. */
  style?: () => VoiceStyle | null;
  /** The most characters the server's voice takes a request (GET /api/speech/voice), or null. */
  pieceChars?: number | null;
  command?: TalkExtras['command'];
  /** The recogniser's language: en-IN unless set. */
  listenLang?: string;
  /** A signed-in member: where the browser cannot listen, a recorded clip stands in (lib/clip-ear.ts). */
  ear?: boolean;
  /** 0246 · where the browser cannot listen and no clip stands in, start anyway: typed lines are answered aloud. */
  typeIfDeaf?: boolean;
}

export function useTalk(ask: Ask, opts: TalkOptions = {}): Talk {
  const serverVoice = opts.serverVoice === true;
  const now = useRef(opts);
  now.current = opts;
  const [state, setState] = useState<TalkState>(TALK_OFF);
  const [note, setNote] = useState<string | null>(null);
  const [hearing, setHearing] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [typeOnly, setTypeOnly] = useState(false);
  const typeOnlyNow = useRef(false);
  const askNow = useRef(ask);
  askNow.current = ask;
  const ear = useRef<ClipEar | null>(null);
  const ctl = useRef<TalkController | null>(null);
  if (ctl.current === null) {
    ctl.current = new TalkController(setState, setNote, setHearing, () => askNow.current, {
      serverVoice: () => now.current.serverVoice === true,
      style: () => now.current.style?.() ?? null,
      pieceChars: () => now.current.pieceChars ?? null,
    }, {
      command: (said) => now.current.command?.(said) ?? null,
      listenLang: () => now.current.listenLang ?? 'en-IN',
      typeOnly: () => typeOnlyNow.current,
      ear: () => {
        if (now.current.ear !== true || !clipEarAvailable()) return null;
        if (ear.current === null) ear.current = new ClipEar(setRecording);
        return ear.current;
      },
    });
  }

  useEffect(() => () => { ctl.current?.dispose(); ear.current?.dispose(); }, []);

  const start = useCallback((opening?: string): boolean => {
    const why = talkUnsupported(now.current.ear === true);
    const typing = why === CANNOT_LISTEN && now.current.typeIfDeaf === true && talkTypeOnly(now.current.ear === true);
    typeOnlyNow.current = typing;
    setTypeOnly(typing);
    setUnsupported(typing ? null : why);
    setNote(null);
    if (why !== null && !typing) return false;
    ctl.current?.start();
    if (opening !== undefined && opening.trim() !== '') ctl.current?.dispatch({ type: 'speak', text: opening });
    return true;
  }, []);
  const end = useCallback((): void => {
    setUnsupported(null);
    ctl.current?.dispatch({ type: 'end' });
    // The microphone is let go with the voice: the browser's indicator goes out.
    ear.current?.dispose();
  }, []);
  const hush = useCallback((): void => ctl.current?.dispatch({ type: 'hush' }), []);
  const resume = useCallback((): void => ctl.current?.dispatch({ type: 'resume' }), []);
  const say = useCallback((question: string): boolean => {
    const c = ctl.current;
    if (c === null || c.state.mode === 'off') return false;
    c.dispatch({ type: 'heard', text: question });
    return true;
  }, []);
  const speak = useCallback((text: string): void => ctl.current?.dispatch({ type: 'speak', text }), []);
  const doneSpeaking = useCallback((): void => ear.current?.finish(), []);

  return {
    state, on: state.mode !== 'off', hearing: state.mode === 'listening' ? hearing : null, note, serverVoice, unsupported, recording,
    typeOnly: typeOnly && state.mode !== 'off', start, end, hush, resume, say, speak, doneSpeaking,
  };
}
