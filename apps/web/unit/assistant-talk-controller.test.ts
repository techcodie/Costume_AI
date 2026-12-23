/**
 * Talk's hands (lib/useTalk.ts, TalkController), driven with a stand-in microphone and voice: the browser's
 * recogniser and speechSynthesis replaced by fakes that record what was asked of them, and timers made fake, so every
 * path the loop takes in a browser is taken here — including the ones a browser takes only when it misbehaves.
 *
 * After every test: no recogniser was ever started while another was still open. One microphone at a time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AskOptions } from '../lib/useAssistant';
import { CANNOT_LISTEN, latest, ON_SCREEN, STOPPED_LISTENING, talkTypeOnly, TalkController } from '../lib/useTalk';

type Results = ({ transcript: string }[] & { isFinal: boolean })[];

class FakeRecognition {
  static all: FakeRecognition[] = [];
  static overlaps = 0;
  lang = '';
  interimResults = false;
  continuous = true;
  onresult: ((e: { resultIndex: number; results: Results }) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  ended = false;
  constructor() {
    FakeRecognition.all.push(this);
  }
  start(): void {
    if (FakeRecognition.all.some((r) => r !== this && r.started && !r.ended)) FakeRecognition.overlaps += 1;
    this.started = true;
  }
  stop(): void { this.end(); }
  abort(): void { this.end(); }
  /** The browser ends it: its `onend`, once, a moment later. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    const h = this.onend;
    setTimeout(() => h?.(), 0);
  }
  hears(text: string, final = true): void {
    this.hearsPieces([text], final);
  }
  /** One utterance held as several results, as Chrome holds words still being heard: a settled piece and a changing one. */
  hearsPieces(pieces: readonly string[], final: boolean): void {
    this.onresult?.({ resultIndex: 0, results: pieces.map((t) => Object.assign([{ transcript: t }], { isFinal: final })) });
  }
}

interface FakeVoice { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean }
/** Edge's natural Indian English voice: Talk's choice (lib/voice.ts), over the device's robotic one. */
const NEERJA = 'Microsoft Neerja Online (Natural) - English (India)';
/** The device's own Indian English voice: chosen only for an answer that quotes the visitor's own file. */
const HEERA = 'Microsoft Heera - English (India)';
const VOICES: FakeVoice[] = [
  { name: 'Google US English', lang: 'en-US', voiceURI: 'Google US English', localService: false, default: true },
  { name: NEERJA, lang: 'en-IN', voiceURI: NEERJA, localService: false, default: false },
  { name: HEERA, lang: 'en-IN', voiceURI: HEERA, localService: true, default: false },
  { name: 'Lekha', lang: 'hi-IN', voiceURI: 'com.apple.voice.compact.hi-IN.Lekha', localService: true, default: false },
];

class FakeUtterance {
  text: string;
  voice: FakeVoice | null = null;
  lang = '';
  onend: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text = '') {
    this.text = text;
  }
}

class FakeSynth {
  queue: FakeUtterance[] = [];
  spoken: FakeUtterance[] = [];
  unlocks = 0;
  cancels = 0;
  get speaking(): boolean { return this.queue.length > 0; }
  get pending(): boolean { return this.queue.length > 1; }
  getVoices(): FakeVoice[] { return VOICES; }
  speak(u: FakeUtterance): void {
    if (u.text === '') {
      this.unlocks += 1;
      return;
    }
    this.spoken.push(u);
    this.queue.push(u);
  }
  cancel(): void {
    this.cancels += 1;
    this.queue = [];
  }
  addEventListener(): void { /* the voices are there from the start */ }
  removeEventListener(): void { /* as above */ }
  /** The voice says everything queued, and says so. */
  finish(): void {
    const q = this.queue;
    this.queue = [];
    for (const u of q) u.onend?.({});
  }
}

let synth = new FakeSynth();

/** The recogniser listening now; there is never more than one. */
function mic(): FakeRecognition {
  const open = FakeRecognition.all.filter((r) => r.started && !r.ended);
  const [only] = open;
  if (open.length !== 1 || only === undefined) throw new Error(`${open.length} recognisers are listening, not one`);
  return only;
}
const listening = (): number => FakeRecognition.all.filter((r) => r.started && !r.ended).length;

function make(): { ctl: TalkController; asks: { question: string; opts: AskOptions }[]; notes: (string | null)[]; hearing: (string | null)[] } {
  const asks: { question: string; opts: AskOptions }[] = [];
  const notes: (string | null)[] = [];
  const hearing: (string | null)[] = [];
  const ctl = new TalkController(() => undefined, (n) => notes.push(n), (h) => hearing.push(h), () => (question, opts) => { asks.push({ question, opts }); });
  return { ctl, asks, notes, hearing };
}

/** The `n`th question's options; asked by then, or the test is wrong. */
function asked(asks: readonly { question: string; opts: AskOptions }[], n: number): { question: string; opts: AskOptions } {
  const a = asks[n];
  if (a === undefined) throw new Error(`question ${n} was never asked`);
  return a;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.all = [];
  FakeRecognition.overlaps = 0;
  synth = new FakeSynth();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('SpeechRecognition', FakeRecognition);
});

afterEach(() => {
  expect(FakeRecognition.overlaps, 'a recogniser was started while another was still listening').toBe(0);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the loop, as a browser runs it', () => {
  it('starts listening in Indian English, one utterance at a time, and wakes the voice inside the tap', () => {
    const { ctl } = make();
    ctl.start();
    expect(ctl.state).toEqual({ mode: 'listening', turn: 0, quiet: 0 });
    expect(synth.unlocks).toBe(1);
    const r = mic();
    expect([r.lang, r.interimResults, r.continuous]).toEqual(['en-IN', true, false]);
  });

  it('shows the words as they come, asks once the person has finished, and closes the microphone while it looks', () => {
    const { ctl, asks, hearing } = make();
    ctl.start();
    const r = mic();
    r.hears('what is', false);
    expect(hearing.at(-1)).toBe('what is');
    expect(asks).toEqual([]);
    r.hears('what is an angarkha', true);
    expect(ctl.state).toEqual({ mode: 'asking', turn: 1 });
    expect(asked(asks, 0).question).toBe('what is an angarkha');
    expect(hearing.at(-1)).toBeNull();
    expect(r.ended).toBe(true);
    expect(listening()).toBe(0);
  });

  it('says the answer in the most natural Indian English voice the browser has, listening all the while, then listens on', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('what is an angarkha', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat tied at the side.' });
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 1, text: 'An angarkha is a long coat tied at the side.', deaf: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => [u.text, u.voice?.name, u.lang])).toEqual([['An angarkha is a long coat tied at the side.', NEERJA, 'en-IN']]);
    const open = mic();
    synth.finish();
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    // A fresh microphone listens: the one open while it spoke is closed, and its late words are nobody's question.
    expect(open.ended).toBe(true);
    expect(mic()).not.toBe(open);
    open.hears('tied at the side', true);
    expect(asks.length).toBe(1);
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
  });

  it('shows every word heard so far, not only the piece still changing, and asks the whole question', () => {
    const { ctl, asks, hearing } = make();
    ctl.start();
    const r = mic();
    r.hearsPieces(['what about', ' silk'], false);
    expect(hearing.at(-1)).toBe('what about silk');
    expect(asks).toEqual([]);
    r.hearsPieces(['what about', 'silk dupattas'], true);
    expect(asked(asks, 0).question).toBe('what about silk dupattas');
    expect(ctl.state).toEqual({ mode: 'asking', turn: 1 });
  });

  it('a long answer is said in pieces, all in the one voice, and only the last piece ends the turn', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('tell me about silk', true);
    const long = Array.from({ length: 6 }, (_, i) => `Sentence ${i + 1} about silk and how it drapes over the shoulder.`).join(' ');
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: long });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.length).toBeGreaterThan(1);
    expect(synth.spoken.map((u) => u.text).join(' ')).toBe(long);
    expect(new Set(synth.spoken.map((u) => u.voice?.name))).toEqual(new Set([NEERJA]));
    const [first] = synth.spoken;
    first?.onend?.({});
    expect(ctl.state.mode).toBe('speaking');
    synth.finish();
    expect(ctl.state.mode).toBe('listening');
  });

  it('an answer that quotes the visitor\'s own file is said on the device only; the next answer is back in the natural voice', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('what does my file say', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'Your file says the hem is hand rolled.', ownFile: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([HEERA]);
    synth.finish();
    mic().hears('what about silk', true);
    asked(asks, 1).opts.onSettled({ kind: 'reply', entryId: 'e2', spoken: 'Silk is hand washed.', ownFile: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([HEERA, NEERJA]);
  });
});

describe('interrupting the answer', () => {
  async function speaking(): Promise<ReturnType<typeof make>> {
    const t = make();
    t.ctl.start();
    mic().hears('what is an angarkha', true);
    asked(t.asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat tied at the side.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.queue.length).toBe(1);
    return t;
  }

  it('"stop", once said, stops the voice and listens again', async () => {
    const { ctl } = await speaking();
    const before = mic();
    before.hears('stop', true);
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    expect(synth.queue).toEqual([]);
    expect(before.ended).toBe(true);
    expect(mic()).not.toBe(before);
  });

  it('"wait" still being said does not stop the voice: it may be the start of a question, which is then asked', async () => {
    const { ctl, asks } = await speaking();
    const r = mic();
    r.hears('wait', false);
    expect(ctl.state.mode).toBe('speaking');
    expect(synth.queue.length).toBe(1);
    expect(r.ended).toBe(false);
    r.hears('wait what about silk dupattas', false);
    expect(ctl.state.mode).toBe('speaking');
    r.hears('wait, what about silk dupattas', true);
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    expect(asked(asks, 1).question).toBe('what about silk dupattas');
  });

  it('a late piece of an earlier answer never touches the next one: its end leaves the watchdog, its error the voice', async () => {
    const { ctl, asks, notes } = await speaking();
    const [old] = synth.spoken;
    // A typed question over the answer: the old one is cancelled, and the new one is said.
    ctl.dispatch({ type: 'heard', text: 'what about silk dupattas' });
    asked(asks, 1).opts.onSettled({ kind: 'reply', entryId: 'e2', spoken: 'Silk dupattas are hand rolled at the edge.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.queue.map((u) => u.text)).toEqual(['Silk dupattas are hand rolled at the edge.']);
    // Safari says the cancelled piece ended, late; a browser reports an error on it, late.
    old?.onend?.({});
    old?.onerror?.({ error: 'synthesis-failed' });
    expect(notes.filter((n) => n !== null)).toEqual([]);
    expect(synth.queue.length, 'an old error cancelled the new answer').toBe(1);
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 2, text: 'Silk dupattas are hand rolled at the edge.', deaf: false });
    // The new answer's own end is then never fired (Chrome): its watchdog, still running, lets it go.
    synth.queue = [];
    await vi.advanceTimersByTimeAsync(1600);
    expect(ctl.state).toEqual({ mode: 'listening', turn: 2, quiet: 0 });
  });

  it('a screen reader saying the bar\'s own "Listening…" through the speakers is not a question', async () => {
    const { ctl, asks, hearing } = make();
    ctl.start();
    await vi.advanceTimersByTimeAsync(500);
    const r = mic();
    r.hears('Listening', false);
    r.hears('listening.', true);
    r.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(asks).toEqual([]);
    expect(hearing.filter((h) => h !== null)).toEqual([]);
    // Nothing the person said: counted as a silence, and a fresh microphone listens on.
    expect(ctl.state).toEqual({ mode: 'listening', turn: 0, quiet: 1 });
    expect(mic()).not.toBe(r);
    // Words that only begin like the bar's line are the person's.
    mic().hears('listening to the brief, what is an angarkha', true);
    expect(asked(asks, 0).question).toBe('listening to the brief, what is an angarkha');
  });

  it('our own voice coming back through the speakers is not a question', async () => {
    const { ctl, asks } = await speaking();
    mic().hears('a long coat tied at the side', true);
    expect(ctl.state.mode).toBe('speaking');
    expect(asks.length).toBe(1);
    expect(synth.queue.length).toBe(1);
  });

  it('a new question said over the answer is asked, without the "wait" in front of it', async () => {
    const { ctl, asks } = await speaking();
    mic().hears('wait, what about silk dupattas', true);
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    expect(asked(asks, 1).question).toBe('what about silk dupattas');
    expect(synth.queue).toEqual([]);
    expect(listening()).toBe(0);
  });

  it('an answer that comes back after a newer question was asked is never said', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('first question here', true);
    ctl.dispatch({ type: 'hush' });
    mic().hears('second question here', true);
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'The first answer.' });
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    asked(asks, 1).opts.onSettled({ kind: 'reply', entryId: 'e2', spoken: 'The second answer.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.text)).toEqual(['The second answer.']);
  });
});

describe('what is said when there is no answer to say', () => {
  it('a reply whose words to say came out empty still says the answer is on the screen', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('show me the pictures', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: '   ' });
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 1, text: ON_SCREEN, deaf: false });
  });

  it('a reply with nothing to say points to the screen; a failure is said in its own words; a dropped question says nothing', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('show me the pictures', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: null });
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 1, text: ON_SCREEN, deaf: false });
    synth.finish();
    await vi.advanceTimersByTimeAsync(0);
    synth.finish();
    mic().hears('are you there', true);
    asked(asks, 1).opts.onSettled({ kind: 'failed', text: 'The assistant could not be reached.' });
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 2, text: 'The assistant could not be reached.', deaf: false });
    await vi.advanceTimersByTimeAsync(0);
    synth.finish();
    mic().hears('one more question', true);
    asked(asks, 2).opts.onSettled({ kind: 'dropped' });
    expect(ctl.state).toEqual({ mode: 'listening', turn: 3, quiet: 0 });
  });
});

describe('a browser that misbehaves', () => {
  it('a voice that never says it finished is let go once nothing is speaking or queued', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('what is an angarkha', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat.' });
    await vi.advanceTimersByTimeAsync(0);
    // Chrome sometimes drops the last `end`: the queue empties and nothing fires.
    synth.queue = [];
    await vi.advanceTimersByTimeAsync(800);
    expect(ctl.state.mode).toBe('speaking');
    await vi.advanceTimersByTimeAsync(800);
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
  });

  it('three silences in a row pause Talk; a recogniser that ends the moment it starts, three times, is said to have stopped', async () => {
    const quiet = make();
    quiet.ctl.start();
    for (let i = 0; i < 3; i += 1) {
      await vi.advanceTimersByTimeAsync(500);
      const r = mic();
      r.onerror?.({ error: 'no-speech' });
      r.end();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(quiet.ctl.state).toEqual({ mode: 'paused', turn: 0, problem: null });
    expect(listening()).toBe(0);

    const broken = make();
    broken.ctl.start();
    for (let i = 0; i < 3; i += 1) {
      mic().end();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(broken.ctl.state).toEqual({ mode: 'paused', turn: 0, problem: STOPPED_LISTENING });
    expect(listening()).toBe(0);
  });

  it('words shown as heard, from a recogniser that ends without calling them final, are asked, not counted as silence', async () => {
    const { ctl, asks } = make();
    ctl.start();
    const r = mic();
    r.hears('kurta fit', false);
    r.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked(asks, 0).question).toBe('kurta fit');
    expect(ctl.state).toEqual({ mode: 'asking', turn: 1 });
  });

  it('a microphone that is not allowed pauses Talk and says why', async () => {
    const { ctl } = make();
    ctl.start();
    const r = mic();
    r.onerror?.({ error: 'not-allowed' });
    r.end();
    await vi.advanceTimersByTimeAsync(0);
    expect(ctl.state).toEqual({ mode: 'paused', turn: 0, problem: 'This site is not allowed to use the microphone.' });
    expect(listening()).toBe(0);
  });

  it('a recogniser that will not run while the answer is said lets the answer finish, and listens after it', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('what is an angarkha', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat.' });
    await vi.advanceTimersByTimeAsync(0);
    const cancels = synth.cancels;
    for (let i = 0; i < 3; i += 1) {
      mic().end();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(ctl.state).toEqual({ mode: 'speaking', turn: 1, text: 'An angarkha is a long coat.', deaf: true });
    expect(synth.queue.length, 'the answer was cut off').toBe(1);
    expect(synth.cancels, 'the voice was cancelled').toBe(cancels);
    expect(listening()).toBe(0);
    synth.finish();
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    expect(listening()).toBe(1);
  });

  it('a piece of a long answer that fails drops the rest, so the loop never listens to its own voice', async () => {
    const { ctl, asks, notes } = make();
    ctl.start();
    mic().hears('tell me about silk', true);
    const long = Array.from({ length: 6 }, (_, i) => `Sentence ${i + 1} about silk and how it drapes over the shoulder.`).join(' ');
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: long });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.queue.length, 'one piece, so nothing would be left to drop').toBeGreaterThan(1);
    const [first] = synth.queue;
    first?.onerror?.({ error: 'synthesis-failed' });
    expect(notes.at(-1)).toBe('This browser could not say the answer aloud. It is on the screen.');
    expect(synth.queue).toEqual([]);
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
  });

  it('a voice that fails says so under the bar, and the loop carries on', async () => {
    const { ctl, asks, notes } = make();
    ctl.start();
    mic().hears('what is an angarkha', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat.' });
    await vi.advanceTimersByTimeAsync(0);
    const [u] = synth.spoken;
    synth.queue = [];
    u?.onerror?.({ error: 'synthesis-failed' });
    expect(notes.at(-1)).toBe('This browser could not say the answer aloud. It is on the screen.');
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
  });
});

describe('ending', () => {
  it('End talk, from speaking, closes the microphone and stops the voice; torn down, nothing is left running', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('what is an angarkha', true);
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'An angarkha is a long coat.' });
    await vi.advanceTimersByTimeAsync(0);
    ctl.dispatch({ type: 'end' });
    expect(ctl.state).toEqual({ mode: 'off', turn: 1 });
    expect(listening()).toBe(0);
    expect(synth.queue).toEqual([]);

    ctl.start();
    expect(listening()).toBe(1);
    ctl.dispose();
    expect(listening()).toBe(0);
    expect(ctl.state).toEqual({ mode: 'off', turn: 1 });
  });

  it('Talk ended while a question is out, then started again: the late answer is not said for the new question', async () => {
    const { ctl, asks } = make();
    ctl.start();
    mic().hears('first question here', true);
    ctl.dispatch({ type: 'end' });
    ctl.start();
    mic().hears('second question here', true);
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'The first answer.' });
    expect(ctl.state).toEqual({ mode: 'asking', turn: 2 });
    asked(asks, 1).opts.onSettled({ kind: 'reply', entryId: 'e2', spoken: 'The second answer.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.text)).toEqual(['The second answer.']);
  });
});

describe('what the recogniser heard', () => {
  const piece = (t: string, isFinal?: boolean): ArrayLike<{ transcript: string }> & { isFinal?: boolean } =>
    Object.assign([{ transcript: t }], isFinal === undefined ? {} : { isFinal });

  it('is every piece of the utterance, a space apart, and final only once every piece is', () => {
    expect(latest({ results: [piece('what about', true), piece(' silk', false)] })).toEqual({ text: 'what about silk', final: false });
    expect(latest({ results: [piece('what about', true), piece('silk', true)] })).toEqual({ text: 'what about silk', final: true });
    // A browser that never says whether a result is final gives only final ones.
    expect(latest({ results: [piece('what about silk')] })).toEqual({ text: 'what about silk', final: true });
    expect(latest({ results: [] })).toEqual({ text: '', final: false });
  });
});

/*
 * 0246 · A BROWSER THAT CANNOT LISTEN (Firefox), FOR SOMEBODY NOT SIGNED IN: no recogniser and no clip to stand in.
 * The human assistant still opens there: she answers aloud what is typed, and nothing tries to listen, so nothing
 * fails and nothing pauses.
 */
describe('typed, where the browser cannot listen (0246)', () => {
  const deaf = (typeOnly: boolean): { ctl: TalkController; asks: { question: string; opts: AskOptions }[]; states: string[] } => {
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    const asks: { question: string; opts: AskOptions }[] = [];
    const states: string[] = [];
    const ctl = new TalkController((st) => states.push(st.mode), () => undefined, () => undefined, () => (question, opts) => { asks.push({ question, opts }); },
      { serverVoice: () => false }, { typeOnly: () => typeOnly });
    return { ctl, asks, states };
  };

  it('knows a browser that can only answer what is typed: no recogniser, and a voice', () => {
    expect(talkTypeOnly()).toBe(false);
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    expect(talkTypeOnly()).toBe(true);
    vi.stubGlobal('speechSynthesis', undefined);
    expect(talkTypeOnly()).toBe(false);
  });

  it('answers a typed question aloud and waits for the next, never trying to listen', async () => {
    const { ctl, asks, states } = deaf(true);
    ctl.start();
    ctl.dispatch({ type: 'speak', text: 'Hello, I am Meera.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Hello, I am Meera.']);
    synth.finish();
    expect(ctl.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    ctl.dispatch({ type: 'heard', text: 'what sizes do you stock' });
    expect(asked(asks, 0).question).toBe('what sizes do you stock');
    asked(asks, 0).opts.onSettled({ kind: 'reply', entryId: 'e1', spoken: 'Sizes 6 to 18.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Hello, I am Meera.', 'Sizes 6 to 18.']);
    synth.finish();
    expect(ctl.state).toEqual({ mode: 'listening', turn: 2, quiet: 0 });
    expect(states).not.toContain('paused');
    expect(FakeRecognition.all).toHaveLength(0);
  });

  it('without the typed mode, the same browser pauses with the line that says why', () => {
    const { ctl } = deaf(false);
    ctl.start();
    expect(ctl.state).toEqual({ mode: 'paused', turn: 0, problem: CANNOT_LISTEN });
  });
});
