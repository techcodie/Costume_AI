/**
 * TALK, APART FROM REACT — the chat corner's hands-free mode (sir's 19 December call: he sent a reel of a voice
 * assistant and asked how voice will work here). lib/useTalk.ts drives the browser's microphone and voice with these;
 * unit/assistant-talk.test.ts holds them.
 *
 * Talk is a loop: listen, ask, say the answer, listen again, until the person ends it. What it says is the reply's
 * own words, as the API sends them (the contract's `spoken`): Talk writes nothing.
 *
 *   talkStep     the loop as a state machine: every event gives the next state and what to do, and an event about
 *                an earlier question (a late answer, a voice finishing after Stop) changes nothing
 *   bargesIn     what the microphone heard while the answer was being said: the person saying stop, the person
 *                asking something else, or our own voice coming back through the speakers
 *   isOwnLine    the bar's own words ("Listening…") said by a screen reader and heard back: never a question
 *
 * Which voice says the answer, and how the text is cut and cleaned for it, is lib/voice.ts's: the one speaking module
 * the chat corner, the floating helper and the Ask page share.
 *
 * No React and no browser here.
 */

import { hasDevanagari } from './voice';

/* ── the loop ─────────────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * `turn` names one question, minted when it is asked; an answer or a finished voice for another turn is stale. A
 * turn is never minted twice: Talk ended and started again carries on from the last one (`off` keeps it), so the
 * late answer to a question asked before End can never pass for the answer to one asked after.
 * `quiet` counts the times the microphone heard nothing in a row; QUIET_LIMIT of them pauses Talk rather than
 * keeping a microphone open on an empty room.
 * `deaf` is true when the microphone failed while the answer was being said: it stays closed until the answer has
 * been said in full, and opens again after, rather than the answer being cut off.
 */
export type TalkState =
  | { mode: 'off'; turn: number }
  | { mode: 'listening'; turn: number; quiet: number }
  | { mode: 'asking'; turn: number }
  | { mode: 'speaking'; turn: number; text: string; deaf: boolean }
  | { mode: 'paused'; turn: number; problem: string | null };

export type TalkEvent =
  /** The Talk button. */
  | { type: 'start' }
  /** A question: heard, or typed or tapped while Talk is on. */
  | { type: 'heard'; text: string }
  /** The microphone stopped and heard nothing. */
  | { type: 'quiet' }
  /** The answer to `turn` came back; `say` is what to say, '' for nothing. */
  | { type: 'settled'; turn: number; say: string }
  /** The voice finished saying the answer to `turn`. */
  | { type: 'spoke'; turn: number }
  /** Stop: stop saying the answer (or waiting for it) and listen again. */
  | { type: 'hush' }
  /** Listen again, after Talk paused. */
  | { type: 'resume' }
  /** The microphone cannot be used: not allowed, no device, no service. */
  | { type: 'micFailed'; problem: string }
  /** A line of the voice's own, not an answer: the human assistant's greeting, her quiet line, a command's answer. */
  | { type: 'speak'; text: string }
  /** End talk; also the corner closing and the page changing. */
  | { type: 'end' };

export type TalkEffect =
  | { kind: 'listen' }
  | { kind: 'deafen' }
  | { kind: 'ask'; turn: number; question: string }
  | { kind: 'say'; turn: number; text: string }
  | { kind: 'silence' };

export const TALK_OFF: TalkState = { mode: 'off', turn: 0 };
/** Three times the microphone timed out with nothing said (about half a minute in Chrome): Talk pauses. */
export const QUIET_LIMIT = 3;

type Step = { state: TalkState; effects: TalkEffect[] };
const same = (state: TalkState): Step => ({ state, effects: [] });

/** A question asked: the next turn, the microphone closed while the library is searched. */
function asked(state: Exclude<TalkState, { mode: 'off' }>, question: string, extra: TalkEffect[]): Step {
  const turn = state.turn + 1;
  return { state: { mode: 'asking', turn }, effects: [...extra, { kind: 'deafen' }, { kind: 'ask', turn, question }] };
}

export function talkStep(state: TalkState, event: TalkEvent): Step {
  if (event.type === 'end') {
    return state.mode === 'off' ? same(state) : { state: { mode: 'off', turn: state.turn }, effects: [{ kind: 'deafen' }, { kind: 'silence' }] };
  }
  if (state.mode === 'off') {
    return event.type === 'start' ? { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'listen' }] } : same(state);
  }
  switch (event.type) {
    case 'start': return same(state);
    case 'heard': {
      const q = event.text.trim();
      if (q === '') return state.mode === 'listening' ? talkStep(state, { type: 'quiet' }) : same(state);
      return asked(state, q, state.mode === 'speaking' ? [{ kind: 'silence' }] : []);
    }
    case 'quiet':
      if (state.mode === 'listening') {
        const quiet = state.quiet + 1;
        return quiet >= QUIET_LIMIT
          ? { state: { mode: 'paused', turn: state.turn, problem: null }, effects: [{ kind: 'deafen' }] }
          : { state: { ...state, quiet }, effects: [{ kind: 'listen' }] };
      }
      // While the answer is said the microphone stays open for the person to interrupt; silence there is expected.
      // Not once it has failed there: it waits for the answer to end.
      return state.mode === 'speaking' && !state.deaf ? { state, effects: [{ kind: 'listen' }] } : same(state);
    case 'settled':
      if (state.mode !== 'asking' || state.turn !== event.turn) return same(state);
      return event.say.trim() === ''
        ? { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'listen' }] }
        : {
          state: { mode: 'speaking', turn: state.turn, text: event.say, deaf: false },
          effects: [{ kind: 'say', turn: state.turn, text: event.say }, { kind: 'listen' }],
        };
    case 'spoke':
      if (state.mode !== 'speaking' || state.turn !== event.turn) return same(state);
      // A fresh microphone: the one open while the answer was said may still be finishing the answer's own last words,
      // which would come back as a question once the answer is over.
      return { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'deafen' }, { kind: 'listen' }] };
    case 'hush':
      if (state.mode === 'speaking') {
        return { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'silence' }, { kind: 'deafen' }, { kind: 'listen' }] };
      }
      // Waiting for an answer: it is not said when it comes (it is still shown), and the microphone opens again.
      if (state.mode === 'asking') return { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'listen' }] };
      return same(state);
    case 'speak': {
      // Said like an answer (its own turn, the microphone open to interrupt it), then listening again. Only while
      // listening: never over an answer being fetched or said (its turn would silence it), never in a pause (a
      // paused Talk says nothing until the person carries on), and never while Talk is off. The microphone that
      // was listening is let go first, as it is when a question is heard: a clip being recorded (lib/clip-ear.ts)
      // must not go on recording her voice, and the one opened for her line is fresh.
      const text = event.text.trim();
      if (text === '' || state.mode !== 'listening') return same(state);
      const turn = state.turn + 1;
      return {
        state: { mode: 'speaking', turn, text, deaf: false },
        effects: [{ kind: 'deafen' }, { kind: 'silence' }, { kind: 'say', turn, text }, { kind: 'listen' }],
      };
    }
    case 'resume':
      return state.mode === 'paused' ? { state: { mode: 'listening', turn: state.turn, quiet: 0 }, effects: [{ kind: 'listen' }] } : same(state);
    case 'micFailed':
      // While the answer is said, the answer comes first (a browser that cannot listen while it speaks lands here):
      // the microphone closes until the answer ends, and the voice goes on. It opens again after, and pauses Talk
      // then if it still cannot listen.
      if (state.mode === 'speaking') return state.deaf ? same(state) : { state: { ...state, deaf: true }, effects: [{ kind: 'deafen' }] };
      return { state: { mode: 'paused', turn: state.turn, problem: event.problem }, effects: [{ kind: 'deafen' }, { kind: 'silence' }] };
  }
}

/** What the Talk bar says for each state, in words a person reads; the same words a screen reader announces. */
export function talkLine(state: TalkState): string {
  switch (state.mode) {
    case 'off': return '';
    case 'listening': return 'Listening…';
    case 'asking': return 'Looking in our library…';
    case 'speaking': return 'Speaking…';
    case 'paused': return state.problem ?? 'Talk paused: nothing was heard for a while.';
  }
}

/** The bar's lines while the microphone may be open. */
const OPEN_MIC_LINES: readonly TalkState[] = [
  { mode: 'listening', turn: 0, quiet: 0 }, { mode: 'asking', turn: 0 }, { mode: 'speaking', turn: 0, text: '', deaf: false },
];

/**
 * Whether what was heard is nothing but the words of one of the bar's own lines ("Listening…"): a screen reader
 * reading the bar aloud on laptop speakers, come back through the microphone. Nobody's question.
 */
export function isOwnLine(heard: string): boolean {
  const w = wordsOf(heard).join(' ');
  return w !== '' && OPEN_MIC_LINES.some((s) => wordsOf(talkLine(s)).join(' ') === w);
}

/* ── interrupting ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** Said alone, these stop the answer. English and Hindi, as a person in Mumbai says them. */
const STOP_WORDS = new Set(['stop', 'wait', 'pause', 'enough', 'quiet', 'cancel', 'ruko', 'ruk', 'bas', 'रुको', 'रुक', 'बस']);
/** Sounds and words that carry no question of their own. */
const FILLERS = new Set([
  'um', 'umm', 'uh', 'hmm', 'hm', 'ah', 'oh', 'ok', 'okay', 'yes', 'yeah', 'yep', 'no', 'right', 'so', 'and', 'the', 'a', 'an', 'is', 'it',
  'i', 'to', 'of', 'haan', 'han', 'ha', 'achha', 'acha', 'accha', 'theek', 'hai', 'हाँ', 'हां', 'अच्छा', 'ठीक', 'है', 'arre',
]);
/** Fillers that are only sounds or nods, never part of a sentence the answer says ("um", "okay", "haan"). */
const SOUNDS = new Set(['um', 'umm', 'uh', 'hmm', 'hm', 'ah', 'oh', 'ok', 'okay', 'yeah', 'yep', 'haan', 'han', 'ha', 'achha', 'acha', 'accha', 'arre', 'हाँ', 'हां', 'अच्छा']);
/** Words that soften a stop ("please stop", "please just stop", "bas karo"); next to anything else they are part of a
 * request ("please repeat", "explain karo"). */
const SOFTENERS = new Set(['please', 'karo', 'करो']);

/** Whether the word at `i` only softens a stop word near it: "please" up to two words before one, or right after one
 *  when nothing but stops and fillers follow ("stop please", not "wait, please repeat"); "karo" right after one. */
function softens(words: readonly string[], i: number): boolean {
  const w = words[i] ?? '';
  const afterStop = STOP_WORDS.has(words[i - 1] ?? '');
  if (w === 'please') {
    const next = words[i + 1];
    const ends = next === undefined || STOP_WORDS.has(next) || FILLERS.has(next);
    return (afterStop && ends) || words.slice(i + 1, i + 3).some((x) => STOP_WORDS.has(x));
  }
  return SOFTENERS.has(w) && afterStop;
}

/** `text` without its first `n` words, counted as wordsOf counts them, and without the pause after them. */
function withoutWords(text: string, n: number): string {
  let rest = text;
  for (let i = 0; i < n; i += 1) rest = rest.replace(/^[^\p{L}\p{M}\p{N}']*[\p{L}\p{M}\p{N}']+/u, '');
  return rest.replace(/^[^\p{L}\p{M}\p{N}']+/u, '').trim();
}

/** Whether `run` is said in `order`, one word after another: the answer's own voice coming back. */
function saysRun(order: readonly string[], run: readonly string[]): boolean {
  if (run.length === 0 || run.length > order.length) return false;
  for (let i = 0; i + run.length <= order.length; i += 1) {
    if (run.every((w, j) => order[i + j] === w)) return true;
  }
  return false;
}

/** A transcript's words: lower case, punctuation gone, Devanagari's vowel signs kept with their letters. */
export function wordsOf(text: string): string[] {
  return text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ').split(/\s+/).filter((w) => w !== '');
}

export type Barge = { kind: 'stop' } | { kind: 'ask'; question: string } | { kind: 'echo' };

/**
 * What the microphone heard while `spoken` was being said.
 *
 *   stop   a stop word, with at most one new word about it ("stop", "please stop now", "just stop it", "bas karo")
 *   ask    two or more words the answer does not contain and that are not fillers: the person asking something
 *          else. The question is what they said, without a stop word in front ("wait, what about silk")
 *   echo   anything else: on laptop speakers that is our own voice coming back, and it is ignored
 *
 * A one-word interruption that is not a stop word reads as echo; the Stop button is always there for it.
 *
 * Whatever was heard, if the answer says those words one after another ("stop stitching", "it and wait"), or nearly
 * all of what was heard is the answer's words ("leave enough seem allowance"), it is the answer's own voice, ignored.
 *
 * An answer with Hindi in it is read by a Hindi voice while the microphone listens in Indian English, which writes
 * that voice down in Latin letters that match none of the answer's words: its own voice would read as a question.
 * Over such an answer only stopping interrupts; the question is asked once it has stopped.
 */
export function bargesIn(heard: string, spoken: string): Barge {
  const words = wordsOf(heard);
  if (words.length === 0) return { kind: 'echo' };
  const [first] = words;
  if (words.length === 1) return first !== undefined && STOP_WORDS.has(first) ? { kind: 'stop' } : { kind: 'echo' };
  const order = wordsOf(spoken);
  const said = new Set(order);
  // The answer's own words, in its own order, with any "um" about them: its voice coming back.
  const spokenWords = words.filter((w) => !SOUNDS.has(w));
  if (saysRun(order, words) || (spokenWords.length >= 2 && saysRun(order, spokenWords))) return { kind: 'echo' };
  const stops = words.some((w) => STOP_WORDS.has(w));
  const quiet = (i: number): boolean => {
    const w = words[i] ?? '';
    return STOP_WORDS.has(w) || FILLERS.has(w) || softens(words, i);
  };
  const allQuiet = words.every((_, i) => quiet(i));
  if (hasDevanagari(spoken)) return stops && allQuiet ? { kind: 'stop' } : { kind: 'echo' };
  // Nothing but stops, fillers and softeners ("stop stop", "okay wait", "bas karo"): the person stopping it.
  if (stops && allQuiet) return { kind: 'stop' };
  const content = words.filter((w, i) => !FILLERS.has(w) && !softens(words, i));
  const novel = content.filter((w) => !said.has(w) && !STOP_WORDS.has(w));
  // The stop said in front ("wait", "oh wait wait,", "please stop,"): the run of quiet words up to its last stop word.
  let run = 0;
  let lastStop = -1;
  while (run < words.length && (STOP_WORDS.has(words[run] ?? '') || SOUNDS.has(words[run] ?? '') || softens(words, run))) {
    if (STOP_WORDS.has(words[run] ?? '')) lastStop = run;
    run += 1;
  }
  if (novel.length >= 2) {
    // "Wait, what about silk?" asks "what about silk?": the stop in front is not part of the question.
    const rest = lastStop < 0 ? heard.trim() : withoutWords(heard.trim(), lastStop + 1);
    return { kind: 'ask', question: rest === '' ? heard.trim() : rest };
  }
  if (!stops) return { kind: 'echo' };
  // A stop with at most one new word. In front, it is the person ("stop now", "please stop now"); anywhere else, it is
  // the answer's voice if three quarters of what was heard is the answer's words ("leave enough seem allowance").
  if (lastStop >= 0) return { kind: 'stop' };
  const ours = content.filter((w) => said.has(w)).length * 4 >= content.length * 3;
  return content.length >= 2 && ours ? { kind: 'echo' } : { kind: 'stop' };
}
