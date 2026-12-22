/**
 * THE ONE SPEAKER (lib/speaker.ts), driven with stand-ins: the browser's voice, the <audio> element that plays the
 * server's voice, and the request for each piece. Every path an answer can take is taken here, including the ones a
 * browser takes only when something fails.
 *
 * Pinned:
 *   - with the server's voice on, the answer is played from the server in pieces — the first short — and the browser's
 *     voice says nothing; each next piece is asked for while the one before plays;
 *   - any failure (a refusal, no answer at all, audio that will not play) hands the REST of the answer, from the piece
 *     that failed, to the browser's voice, and one plain line says so — never silently;
 *   - with the switch off, or for an answer said on the device only, the server is never asked;
 *   - stop stops everything: the audio, the requests in flight, the browser's queue, and every late callback of the
 *     stopped answer; the caller is never told a stopped answer finished.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BROWSER_FAILED, Speaker, type AudioLike, type FetchSpeech, type SpeechResult, type VoiceStyle } from '../lib/speaker';
import { fallbackLine, serverPieces } from '../lib/voice';

interface FakeVoice { name: string; lang: string; voiceURI: string; localService: boolean; default: boolean }
const NEERJA = 'Microsoft Neerja Online (Natural) - English (India)';
const HEERA = 'Microsoft Heera - English (India)';
const VOICES: FakeVoice[] = [
  { name: NEERJA, lang: 'en-IN', voiceURI: NEERJA, localService: false, default: false },
  { name: HEERA, lang: 'en-IN', voiceURI: HEERA, localService: true, default: true },
  { name: 'Microsoft Kalpana - Hindi (India)', lang: 'hi-IN', voiceURI: 'kalpana', localService: true, default: false },
];

class FakeUtterance {
  text: string;
  voice: FakeVoice | null = null;
  lang = '';
  rate = 1;
  pitch = 1;
  onend: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text = '') { this.text = text; }
}

class FakeSynth {
  queue: FakeUtterance[] = [];
  spoken: FakeUtterance[] = [];
  cancels = 0;
  get speaking(): boolean { return this.queue.length > 0; }
  get pending(): boolean { return this.queue.length > 1; }
  getVoices(): FakeVoice[] { return VOICES; }
  speak(u: FakeUtterance): void {
    if (u.text === '') return;
    this.spoken.push(u);
    this.queue.push(u);
  }
  cancel(): void { this.cancels += 1; this.queue = []; }
  addEventListener(): void { /* the voices are there from the start */ }
  removeEventListener(): void { /* as above */ }
  finish(): void {
    const q = this.queue;
    this.queue = [];
    for (const u of q) u.onend?.({});
  }
}

/** The <audio> element: records what it was given to play, and plays it when told to. */
class FakeAudio implements AudioLike {
  src = '';
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  played: string[] = [];
  playbackRate = 1;
  paused = 0;
  refuse = false;
  play(): Promise<void> {
    if (this.refuse) return Promise.reject(new Error('NotAllowedError'));
    this.played.push(this.src);
    return Promise.resolve();
  }
  pause(): void { this.paused += 1; }
  /** The piece playing now reaches its end. */
  end(): void { this.onended?.(); }
}

/** The request for one piece: answered when the test says, in the order asked. */
class FakeServer {
  asked: { text: string; signal: AbortSignal; answer: (r: SpeechResult) => void }[] = [];
  fetch: FetchSpeech = (text, signal) => new Promise((resolve) => { this.asked.push({ text, signal, answer: resolve }); });
  audio(i: number): void { this.at(i).answer({ ok: true, audio: new Blob([new Uint8Array([0xff, 0xfb, 0x10, 0xc0])], { type: 'audio/mpeg' }) }); }
  refuse(i: number, status: number | null): void { this.at(i).answer({ ok: false, status }); }
  private at(i: number): FakeServer['asked'][number] {
    const a = this.asked[i];
    if (a === undefined) throw new Error(`piece ${i} was never asked for`);
    return a;
  }
}

let synth = new FakeSynth();

function make(serverOn: boolean): { speaker: Speaker; notes: (string | null)[]; server: FakeServer; audio: FakeAudio; done: string[] } {
  const notes: (string | null)[] = [];
  const server = new FakeServer();
  const audio = new FakeAudio();
  const speaker = new Speaker({ onNote: (n) => notes.push(n), serverVoice: () => serverOn, fetchSpeech: server.fetch, makeAudio: () => audio });
  return { speaker, notes, server, audio, done: [] };
}

const flush = async (): Promise<void> => { await vi.advanceTimersByTimeAsync(0); };

/** Long enough for three pieces to the server: a short first one and two more. */
const LONG = Array.from({ length: 30 }, (_, i) => `Sentence ${i + 1} says how the silk is cut and stitched by hand.`).join(' ');

beforeEach(() => {
  vi.useFakeTimers();
  synth = new FakeSynth();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the server\'s voice', () => {
  it('plays the answer in pieces, the first short, each next asked for while the one before plays; the browser says nothing', async () => {
    const t = make(true);
    const pieces = serverPieces(LONG);
    expect(pieces.length).toBe(3);
    t.speaker.say(LONG, { onDone: () => t.done.push('done') });
    expect(t.server.asked.map((a) => a.text)).toEqual([pieces[0]]);
    t.server.audio(0);
    await flush();
    // Piece one plays; piece two is already asked for.
    expect(t.audio.played).toHaveLength(1);
    expect(t.server.asked.map((a) => a.text)).toEqual([pieces[0], pieces[1]]);
    t.server.audio(1);
    t.audio.end();
    await flush();
    expect(t.audio.played).toHaveLength(2);
    t.server.audio(2);
    t.audio.end();
    await flush();
    expect(t.done).toEqual([]);
    t.audio.end();
    await flush();
    expect(t.done).toEqual(['done']);
    expect(t.server.asked.map((a) => a.text).join(' ')).toBe(LONG);
    expect(synth.spoken).toEqual([]);
    expect(t.notes.filter((n) => n !== null)).toEqual([]);
  });

  it('switched off, or for an answer said on the device only, the server is never asked', async () => {
    const off = make(false);
    off.speaker.say('Silk is hand washed.', { onDone: () => undefined });
    await flush();
    expect(off.server.asked).toEqual([]);
    expect(synth.spoken.map((u) => [u.text, u.voice?.name])).toEqual([['Silk is hand washed.', NEERJA]]);

    synth = new FakeSynth();
    vi.stubGlobal('speechSynthesis', synth);
    const own = make(true);
    own.speaker.say('Your file says the hem is hand rolled.', { deviceOnly: true, onDone: () => undefined });
    await flush();
    expect(own.server.asked).toEqual([]);
    // Not even the browser's voice that runs on Microsoft's servers.
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([HEERA]);
  });

  it('cleans the text before anything is sent: no markdown, no address, no emoji', async () => {
    const t = make(true);
    t.speaker.say('**Hand wash** silk 🎉 — see https://example.org/care [1].', { onDone: () => undefined });
    expect(t.server.asked.map((a) => a.text)).toEqual(['Hand wash silk — see a link.']);
  });
});

describe('falling back to the browser\'s voice', () => {
  for (const [status, reason] of [[503, 'off'], [429, 'limit'], [502, 'other'], [null, 'other']] as const) {
    it(`a refusal (${status ?? 'no answer'}) on the first piece: the browser reads the whole answer, and one line says why`, async () => {
      const t = make(true);
      t.speaker.say(LONG, { onDone: () => t.done.push('done') });
      t.server.refuse(0, status);
      await flush();
      expect(t.notes).toEqual([fallbackLine(reason)]);
      expect(synth.spoken.map((u) => u.text).join(' ')).toBe(LONG);
      expect(new Set(synth.spoken.map((u) => u.voice?.name))).toEqual(new Set([NEERJA]));
      synth.finish();
      expect(t.done).toEqual(['done']);
    });
  }

  it('a failure part way: what was played is not said again; the rest, from the piece that failed, is', async () => {
    const t = make(true);
    const pieces = serverPieces(LONG);
    t.speaker.say(LONG, { onDone: () => t.done.push('done') });
    t.server.audio(0);
    await flush();
    t.server.refuse(1, 500);
    t.audio.end();
    await flush();
    expect(t.notes).toEqual([fallbackLine('other')]);
    expect(synth.spoken.map((u) => u.text).join(' ')).toBe(pieces.slice(1).join(' '));
    expect(t.server.asked).toHaveLength(2);
    synth.finish();
    expect(t.done).toEqual(['done']);
  });

  it('audio the browser will not play (iPhone before a tap) is read by the browser\'s voice instead, and said so', async () => {
    const t = make(true);
    t.audio.refuse = true;
    t.speaker.say('Silk is hand washed.', { onDone: () => t.done.push('done') });
    t.server.audio(0);
    await flush();
    expect(t.notes).toEqual([fallbackLine('other')]);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Silk is hand washed.']);
  });

  it('an audio error while playing hands the piece to the browser\'s voice', async () => {
    const t = make(true);
    t.speaker.say('Silk is hand washed.', { onDone: () => t.done.push('done') });
    t.server.audio(0);
    await flush();
    t.audio.onerror?.();
    await flush();
    expect(t.notes).toEqual([fallbackLine('other')]);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Silk is hand washed.']);
  });

  it('the browser\'s voice failing too is said, and the answer is let go', async () => {
    const t = make(false);
    t.speaker.say('Silk is hand washed.', { onDone: () => t.done.push('done') });
    await flush();
    synth.spoken[0]?.onerror?.({ error: 'synthesis-failed' });
    expect(t.notes).toEqual([BROWSER_FAILED]);
    expect(t.done).toEqual(['done']);
  });
});

describe('stop', () => {
  it('while the server\'s voice plays: the audio pauses, the next request is abandoned, and nothing late acts', async () => {
    const t = make(true);
    t.speaker.say(LONG, { onDone: () => t.done.push('done') });
    t.server.audio(0);
    await flush();
    const pauses = t.audio.paused;
    t.speaker.stop();
    expect(t.audio.paused).toBe(pauses + 1);
    expect(t.server.asked[1]?.signal.aborted).toBe(true);
    // The abandoned request comes back anyway, and the piece's end fires late: neither plays, says or finishes anything.
    t.server.audio(1);
    t.audio.end();
    await flush();
    expect(t.audio.played).toHaveLength(1);
    expect(synth.spoken).toEqual([]);
    expect(t.done).toEqual([]);
    expect(t.notes.filter((n) => n !== null)).toEqual([]);
  });

  it('while the first piece is still being fetched: it never plays', async () => {
    const t = make(true);
    t.speaker.say('Silk is hand washed.', { onDone: () => t.done.push('done') });
    t.speaker.stop();
    expect(t.server.asked[0]?.signal.aborted).toBe(true);
    t.server.audio(0);
    await flush();
    expect(t.audio.played).toEqual([]);
    expect(t.done).toEqual([]);
  });

  it('while the browser speaks: its queue is cancelled, and a late end or error of the stopped answer touches nothing', async () => {
    const t = make(false);
    t.speaker.say('Silk is hand washed.', { onDone: () => t.done.push('first') });
    await flush();
    const [old] = synth.spoken;
    t.speaker.say('Cotton is machine washed.', { onDone: () => t.done.push('second') });
    await flush();
    expect(synth.queue.map((u) => u.text)).toEqual(['Cotton is machine washed.']);
    old?.onend?.({});
    old?.onerror?.({ error: 'synthesis-failed' });
    expect(t.done).toEqual([]);
    expect(t.notes.filter((n) => n !== null)).toEqual([]);
    expect(synth.queue.length, 'an old error cancelled the new answer').toBe(1);
    t.speaker.stop();
    expect(synth.queue).toEqual([]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(t.done, 'the watchdog finished a stopped answer').toEqual([]);
  });
});

describe('the voice is kept for the conversation', () => {
  it('a later answer is said in the voice the first was, even when the list arrives in another order', async () => {
    const t = make(false);
    t.speaker.say('Silk is hand washed.', { onDone: () => undefined });
    await flush();
    synth.finish();
    VOICES.reverse();
    try {
      t.speaker.say('Cotton is machine washed.', { onDone: () => undefined });
      await flush();
    } finally {
      VOICES.reverse();
    }
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([NEERJA, NEERJA]);
  });

  it('a Hindi answer is read by a Hindi voice, in hi-IN', async () => {
    const t = make(false);
    t.speaker.say('रेशम को हाथ से धोएं।', { onDone: () => undefined });
    await flush();
    expect(synth.spoken.map((u) => [u.voice?.name, u.lang])).toEqual([['Microsoft Kalpana - Hindi (India)', 'hi-IN']]);
  });
});

/* ── the human assistant's voice (components/studio/HumanAssistant.tsx: her settings, 0243) ── */

describe('the human assistant\'s voice', () => {
  const HER: VoiceStyle = { lang: 'en-IN', voiceName: '', rate: 0.9, pitch: 1.1, pauseMs: 600 };
  function her(style: VoiceStyle, serverOn = false, pieceChars: number | null = null): ReturnType<typeof make> {
    const notes: (string | null)[] = [];
    const server = new FakeServer();
    const audio = new FakeAudio();
    const speaker = new Speaker({
      onNote: (n) => notes.push(n), serverVoice: () => serverOn, fetchSpeech: server.fetch, makeAudio: () => audio,
      style: () => style, pieceChars: () => pieceChars,
    });
    return { speaker, notes, server, audio, done: [] };
  }

  it('says a sentence at a time, at her speed and pitch, with her pause between sentences and none after the last', async () => {
    const t = her(HER);
    t.speaker.say('Silk is hand washed. Cotton can go in the machine. Wool is dried flat.', { onDone: () => t.done.push('done') });
    await flush();
    expect(synth.spoken.map((u) => [u.text, u.rate, u.pitch, u.lang])).toEqual([['Silk is hand washed.', 0.9, 1.1, 'en-IN']]);
    synth.finish();
    // Her pause: nothing for 600 ms, then the next sentence.
    await vi.advanceTimersByTimeAsync(599);
    expect(synth.spoken).toHaveLength(1);
    // A pause longer than the watchdog's idle window is not mistaken for the end.
    expect(t.done).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Silk is hand washed.', 'Cotton can go in the machine.']);
    synth.finish();
    await vi.advanceTimersByTimeAsync(600);
    synth.finish();
    await flush();
    expect(synth.spoken.map((u) => u.text)).toEqual(['Silk is hand washed.', 'Cotton can go in the machine.', 'Wool is dried flat.']);
    expect(t.done).toEqual(['done']);
  });

  it('a long pause is never read as the end: the watchdog waits through it', async () => {
    const t = her({ ...HER, pauseMs: 3000 });
    t.speaker.say('One. Two.', { onDone: () => t.done.push('done') });
    await flush();
    synth.finish();
    // Three idle ticks of the watchdog (1.2 s) and more pass in the pause.
    await vi.advanceTimersByTimeAsync(2900);
    expect(t.done).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(synth.spoken.map((u) => u.text)).toEqual(['One.', 'Two.']);
  });

  it('stopped in a pause, the next sentence is never said', async () => {
    const t = her(HER);
    t.speaker.say('One sentence. Another sentence.', { onDone: () => t.done.push('done') });
    await flush();
    synth.finish();
    t.speaker.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(synth.spoken.map((u) => u.text)).toEqual(['One sentence.']);
    expect(t.done).toEqual([]);
  });

  it('with no pause, the answer is queued at once as every other page reads it', async () => {
    const t = her({ ...HER, pauseMs: 0 });
    t.speaker.say('Silk is hand washed. Cotton can go in the machine.', { onDone: () => undefined });
    await flush();
    expect(synth.spoken.map((u) => [u.text, u.rate])).toEqual([['Silk is hand washed. Cotton can go in the machine.', 0.9]]);
  });

  it('speaks in the voice named in her settings while the device lists it, and the best voice when it does not', async () => {
    const named = her({ ...HER, voiceName: HEERA });
    named.speaker.say('Silk is hand washed.', { onDone: () => undefined });
    await flush();
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([HEERA]);

    synth = new FakeSynth();
    vi.stubGlobal('speechSynthesis', synth);
    const gone = her({ ...HER, voiceName: 'A voice this device does not have' });
    gone.speaker.say('Silk is hand washed.', { onDone: () => undefined });
    await flush();
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual([NEERJA]);
  });

  it('asks the server for pieces no longer than the service takes, and plays them at her speed', async () => {
    const t = her(HER, true, 60);
    t.speaker.say(LONG, { onDone: () => undefined });
    t.server.audio(0);
    await flush();
    expect(t.server.asked.length).toBeGreaterThan(1);
    for (const a of t.server.asked) expect(a.text.length, a.text).toBeLessThanOrEqual(60);
    expect(t.audio.playbackRate).toBe(0.9);
  });
});
