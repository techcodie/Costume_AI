/**
 * TALK'S RULES (lib/assistant-talk.ts), held without a browser: the loop as a state machine and what counts as the
 * person interrupting. The choice of voice, and how an answer is cleaned and cut for one, are the app's one speaking
 * module's (lib/voice.ts), held in unit/voice.test.ts.
 *
 * The loop's one promise is that ONLY THE LATEST QUESTION IS EVER SAID: an answer that comes back after the person
 * asked something else, stopped it, or ended Talk is shown but not spoken. It is asserted over every short sequence
 * of events as well as by example.
 */
import { describe, expect, it } from 'vitest';

import {
  bargesIn, QUIET_LIMIT, TALK_OFF, talkLine, talkStep, wordsOf, type TalkEffect, type TalkEvent, type TalkState,
} from '../lib/assistant-talk';

/** Runs events from `from`, collecting every effect. */
function run(events: readonly TalkEvent[], from: TalkState = TALK_OFF): { state: TalkState; effects: TalkEffect[] } {
  let state = from;
  const effects: TalkEffect[] = [];
  for (const e of events) {
    const step = talkStep(state, e);
    state = step.state;
    effects.push(...step.effects);
  }
  return { state, effects };
}

describe('the loop', () => {
  it('Talk listens, asks what it heard, says the answer, and listens again', () => {
    let s = talkStep(TALK_OFF, { type: 'start' });
    expect(s).toEqual({ state: { mode: 'listening', turn: 0, quiet: 0 }, effects: [{ kind: 'listen' }] });
    s = talkStep(s.state, { type: 'heard', text: '  What is a kurta?  ' });
    expect(s).toEqual({ state: { mode: 'asking', turn: 1 }, effects: [{ kind: 'deafen' }, { kind: 'ask', turn: 1, question: 'What is a kurta?' }] });
    s = talkStep(s.state, { type: 'settled', turn: 1, say: 'A kurta is a long tunic.' });
    expect(s).toEqual({
      state: { mode: 'speaking', turn: 1, text: 'A kurta is a long tunic.', deaf: false },
      effects: [{ kind: 'say', turn: 1, text: 'A kurta is a long tunic.' }, { kind: 'listen' }],
    });
    // A fresh microphone once the answer is over: the one open during it may still be hearing our own last words.
    s = talkStep(s.state, { type: 'spoke', turn: 1 });
    expect(s).toEqual({ state: { mode: 'listening', turn: 1, quiet: 0 }, effects: [{ kind: 'deafen' }, { kind: 'listen' }] });
  });

  it('Talk ended and started again counts on from the last question: an answer to one asked before End is never said', () => {
    const before = run([{ type: 'start' }, { type: 'heard', text: 'first' }, { type: 'end' }]).state;
    expect(before).toEqual({ mode: 'off', turn: 1 });
    const again = run([{ type: 'start' }, { type: 'heard', text: 'second' }], before);
    expect(again.state).toEqual({ mode: 'asking', turn: 2 });
    expect(again.effects).toContainEqual({ kind: 'ask', turn: 2, question: 'second' });
    expect(talkStep(again.state, { type: 'settled', turn: 1, say: 'The first answer.' })).toEqual({ state: again.state, effects: [] });
    expect(talkStep(again.state, { type: 'settled', turn: 2, say: 'The second answer.' }).effects).toContainEqual({ kind: 'say', turn: 2, text: 'The second answer.' });
  });

  it('an answer to an earlier question is not said', () => {
    const asking = run([{ type: 'start' }, { type: 'heard', text: 'first' }, { type: 'heard', text: 'second' }]).state;
    expect(asking).toEqual({ mode: 'asking', turn: 2 });
    expect(talkStep(asking, { type: 'settled', turn: 1, say: 'The first answer.' })).toEqual({ state: asking, effects: [] });
  });

  it('Stop while speaking silences the voice and listens again; the voice finishing late changes nothing', () => {
    const speaking = run([{ type: 'start' }, { type: 'heard', text: 'q' }, { type: 'settled', turn: 1, say: 'An answer.' }]).state;
    const hushed = talkStep(speaking, { type: 'hush' });
    expect(hushed).toEqual({
      state: { mode: 'listening', turn: 1, quiet: 0 },
      effects: [{ kind: 'silence' }, { kind: 'deafen' }, { kind: 'listen' }],
    });
    expect(talkStep(hushed.state, { type: 'spoke', turn: 1 })).toEqual({ state: hushed.state, effects: [] });
  });

  it('Stop while waiting for an answer listens again, and that answer is then shown but not said', () => {
    const waiting = run([{ type: 'start' }, { type: 'heard', text: 'q' }]).state;
    const hushed = talkStep(waiting, { type: 'hush' });
    expect(hushed.state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    expect(talkStep(hushed.state, { type: 'settled', turn: 1, say: 'Late.' }).effects).toEqual([]);
  });

  it('a question heard while the answer is said stops the voice and asks it', () => {
    const speaking = run([{ type: 'start' }, { type: 'heard', text: 'q' }, { type: 'settled', turn: 1, say: 'An answer.' }]).state;
    expect(talkStep(speaking, { type: 'heard', text: 'what about silk' })).toEqual({
      state: { mode: 'asking', turn: 2 },
      effects: [{ kind: 'silence' }, { kind: 'deafen' }, { kind: 'ask', turn: 2, question: 'what about silk' }],
    });
  });

  it('an answer with nothing to say goes straight back to listening', () => {
    const asking = run([{ type: 'start' }, { type: 'heard', text: 'q' }]).state;
    expect(talkStep(asking, { type: 'settled', turn: 1, say: '  ' })).toEqual({ state: { mode: 'listening', turn: 1, quiet: 0 }, effects: [{ kind: 'listen' }] });
  });

  it(`pauses after ${QUIET_LIMIT} silences in a row rather than keeping the microphone open, and resumes when asked`, () => {
    const quiet = Array.from({ length: QUIET_LIMIT - 1 }, (): TalkEvent => ({ type: 'quiet' }));
    const still = run([{ type: 'start' }, ...quiet]);
    expect(still.state).toEqual({ mode: 'listening', turn: 0, quiet: QUIET_LIMIT - 1 });
    const paused = talkStep(still.state, { type: 'quiet' });
    expect(paused).toEqual({ state: { mode: 'paused', turn: 0, problem: null }, effects: [{ kind: 'deafen' }] });
    expect(talkLine(paused.state)).toBe('Talk paused: nothing was heard for a while.');
    expect(talkStep(paused.state, { type: 'resume' })).toEqual({ state: { mode: 'listening', turn: 0, quiet: 0 }, effects: [{ kind: 'listen' }] });
  });

  it('silence while the answer is said is expected: the microphone opens again and nothing is counted', () => {
    const speaking = run([{ type: 'start' }, { type: 'heard', text: 'q' }, { type: 'settled', turn: 1, say: 'An answer.' }]).state;
    expect(talkStep(speaking, { type: 'quiet' })).toEqual({ state: speaking, effects: [{ kind: 'listen' }] });
  });

  it('a microphone that fails while the answer is said lets the answer finish, then listens again', () => {
    const speaking = run([{ type: 'start' }, { type: 'heard', text: 'q' }, { type: 'settled', turn: 1, say: 'An answer.' }]).state;
    const failed = talkStep(speaking, { type: 'micFailed', problem: 'Your browser stopped listening.' });
    // No silence: the voice goes on. The microphone closes, and silence while it is closed does not reopen it.
    expect(failed).toEqual({ state: { mode: 'speaking', turn: 1, text: 'An answer.', deaf: true }, effects: [{ kind: 'deafen' }] });
    expect(talkStep(failed.state, { type: 'quiet' })).toEqual({ state: failed.state, effects: [] });
    expect(talkStep(failed.state, { type: 'micFailed', problem: 'again' })).toEqual({ state: failed.state, effects: [] });
    expect(talkStep(failed.state, { type: 'spoke', turn: 1 })).toEqual({
      state: { mode: 'listening', turn: 1, quiet: 0 }, effects: [{ kind: 'deafen' }, { kind: 'listen' }],
    });
  });

  it('a microphone that cannot be used pauses Talk and says why', () => {
    const s = run([{ type: 'start' }, { type: 'micFailed', problem: 'This site is not allowed to use the microphone.' }]);
    expect(s.state).toEqual({ mode: 'paused', turn: 0, problem: 'This site is not allowed to use the microphone.' });
    expect(talkLine(s.state)).toBe('This site is not allowed to use the microphone.');
  });

  it('End talk stops everything from any state, and nothing happens while Talk is off', () => {
    for (const events of [[{ type: 'start' }], [{ type: 'start' }, { type: 'heard', text: 'q' }]] as TalkEvent[][]) {
      const from = run(events).state;
      expect(talkStep(from, { type: 'end' })).toEqual({ state: { mode: 'off', turn: from.turn }, effects: [{ kind: 'deafen' }, { kind: 'silence' }] });
    }
    for (const e of [{ type: 'heard', text: 'q' }, { type: 'quiet' }, { type: 'settled', turn: 0, say: 'x' }, { type: 'hush' }, { type: 'end' }] as TalkEvent[]) {
      expect(talkStep(TALK_OFF, e)).toEqual({ state: TALK_OFF, effects: [] });
    }
  });

  it('a line of her own is said like an answer, then she listens again; only ever while she is listening', () => {
    const listening = run([{ type: 'start' }]).state;
    const s = talkStep(listening, { type: 'speak', text: '  Hello, I am Meera.  ' });
    expect(s).toEqual({
      state: { mode: 'speaking', turn: 1, text: 'Hello, I am Meera.', deaf: false },
      effects: [{ kind: 'deafen' }, { kind: 'silence' }, { kind: 'say', turn: 1, text: 'Hello, I am Meera.' }, { kind: 'listen' }],
    });
    expect(talkStep(s.state, { type: 'spoke', turn: 1 }).state).toEqual({ mode: 'listening', turn: 1, quiet: 0 });
    // Never while off, never in a pause, never over an answer being fetched or said, and never an empty line.
    const asking = run([{ type: 'start' }, { type: 'heard', text: 'q' }]).state;
    const paused = { mode: 'paused', turn: 0, problem: null } as const;
    for (const st of [TALK_OFF, paused, asking, s.state]) expect(talkStep(st, { type: 'speak', text: 'Take your time.' }), st.mode).toEqual({ state: st, effects: [] });
    expect(talkStep(listening, { type: 'speak', text: '   ' })).toEqual({ state: listening, effects: [] });
  });

  it('ONLY THE LATEST QUESTION IS EVER SAID, over every sequence of five events, Talk ended and started again included', () => {
    const alphabet: TalkEvent[] = [
      { type: 'start' }, { type: 'heard', text: 'q' }, { type: 'quiet' }, { type: 'settled', turn: 1, say: 'turn-1' },
      { type: 'settled', turn: 2, say: 'turn-2' }, { type: 'spoke', turn: 1 }, { type: 'spoke', turn: 2 }, { type: 'hush' }, { type: 'resume' },
      { type: 'micFailed', problem: 'no microphone' }, { type: 'speak', text: 'her' }, { type: 'end' },
    ];
    let sequences = 0;
    const walk = (state: TalkState, lastAsked: number | null, depth: number): void => {
      if (depth === 0) {
        sequences += 1;
        return;
      }
      for (const e of alphabet) {
        const { state: next, effects } = talkStep(state, e);
        let asked = lastAsked;
        // A line of her own (the human assistant's greeting or quiet line) is said only from listening.
        if (e.type === 'speak' && effects.length > 0 && state.mode !== 'listening') throw new Error(`her line said from ${state.mode}`);
        for (const fx of effects) {
          if (fx.kind === 'ask') {
            // TURNS ARE NEVER MINTED TWICE, across End and Talk again: what keeps a late answer to its own question.
            if (asked !== null && fx.turn <= asked) throw new Error(`asked turn ${fx.turn} after turn ${asked}`);
            asked = fx.turn;
          }
          // The impossibility this machine exists for: saying an answer to anything but the last question asked.
          if (fx.kind === 'say' && fx.text !== 'her' && (fx.turn !== asked || fx.text !== `turn-${fx.turn}`)) {
            throw new Error(`said "${fx.text}" for turn ${fx.turn} after asking turn ${asked ?? 'none'}`);
          }
        }
        if (next.mode === 'speaking' && next.text !== 'her' && next.turn !== asked) throw new Error(`speaking turn ${next.turn} after asking turn ${asked ?? 'none'}`);
        if (next.mode === 'off' && effects.some((fx) => fx.kind === 'listen' || fx.kind === 'say')) throw new Error('listening or speaking while off');
        walk(next, asked, depth - 1);
      }
    };
    walk(TALK_OFF, null, 5);
    expect(sequences).toBe(alphabet.length ** 5);
  });
});

describe('interrupting the answer', () => {
  const answer = 'A kurta is a long tunic, worn loose over trousers. Stop the machine before you thread it.';

  it('a stop word said on its own stops it, in English or Hindi', () => {
    for (const heard of ['stop', 'Wait!', 'ruko', 'bas', 'बस', 'रुको', 'stop stop', 'okay stop']) expect(bargesIn(heard, answer), heard).toEqual({ kind: 'stop' });
  });

  it('our own voice heard back is ignored, even when the answer itself says stop', () => {
    for (const heard of ['a long tunic worn loose', 'stop the machine before you thread it', 'kurta', '', 'Stop the']) {
      expect(bargesIn(heard, answer), heard).toEqual({ kind: 'echo' });
    }
  });

  it('two words the answer says one after the other are its own voice, even with a stop word in them', () => {
    const note = 'Leave enough room at the waist, and stop stitching at the seam.';
    for (const heard of ['enough room', 'stop stitching', 'Enough room.']) expect(bargesIn(heard, note), heard).toEqual({ kind: 'echo' });
    // A stop in front, or with a word the answer does not say: the person.
    for (const heard of ['stop please', 'okay stop', 'enough already', 'stop', 'enough']) expect(bargesIn(heard, note), heard).toEqual({ kind: 'stop' });
    // The answer's words out of order, the stop word last: still its voice.
    expect(bargesIn('room enough', note)).toEqual({ kind: 'echo' });
    // A stop in front of a word the answer says elsewhere: the person.
    expect(bargesIn('stop now', 'Now press it, then stop the machine.')).toEqual({ kind: 'stop' });
  });

  it('over an answer read by a Hindi voice, only stopping interrupts', () => {
    const hindi = 'कुर्ता एक लंबा अंगरखा है। Wash it cold.';
    // The Indian English microphone writes the Hindi voice down in Latin letters, matching none of the answer's words.
    for (const heard of ['kurta ek lamba angarkha hai', 'wash it cold', 'what about silk sarees', 'bas ek kurta']) {
      expect(bargesIn(heard, hindi), heard).toEqual({ kind: 'echo' });
    }
    for (const heard of ['stop', 'bas', 'रुको', 'ruko ruko', 'bas karo', 'please stop', 'stop stop', 'okay stop', 'बस करो']) {
      expect(bargesIn(heard, hindi), heard).toEqual({ kind: 'stop' });
    }
  });

  it('stop words and fillers alone stop an English answer too, even three of them, unless the answer says them', () => {
    expect(bargesIn('stop stop stop', answer)).toEqual({ kind: 'stop' });
    expect(bargesIn('okay wait please', answer)).toEqual({ kind: 'stop' });
    const waits = 'Press it and wait. Then fold it.';
    expect(bargesIn('it and wait', waits)).toEqual({ kind: 'echo' });
    expect(bargesIn('and wait', waits)).toEqual({ kind: 'echo' });
    expect(bargesIn('wait and it', waits)).toEqual({ kind: 'stop' });
    // Over a Hindi answer too: the English words in it come back as themselves.
    expect(bargesIn('and stop', 'कुर्ता धो लें। Wash it, and stop.')).toEqual({ kind: 'echo' });
  });

  it('a stop in front, softened or not, with one more word, still stops it; the answer saying it is its echo', () => {
    const plain = 'A kurta is a long tunic, worn loose over trousers.';
    for (const heard of ['bas karo yaar', 'please stop now', 'okay wait a second']) expect(bargesIn(heard, plain), heard).toEqual({ kind: 'stop' });
    // A stop word the answer itself says, heard with a word misheard or a filler: still the answer's own voice.
    expect(bargesIn('leave enough seem allowance', 'Leave enough seam allowance at the side.')).toEqual({ kind: 'echo' });
    expect(bargesIn('um, wait for it to dry', 'Press it, then wait for it to dry.')).toEqual({ kind: 'echo' });
  });

  it('a stop with a word around it stops it, even when the answer says that stop word somewhere', () => {
    for (const heard of ['please stop now', 'just stop it', 'arre bas karo', 'please just stop']) {
      expect(bargesIn(heard, answer), heard).toEqual({ kind: 'stop' });
    }
  });

  it('a question with a stop word inside it is asked whole; one cut after a stop keeps its first word', () => {
    expect(bargesIn('is it enough fabric for a lehenga', answer)).toEqual({ kind: 'ask', question: 'is it enough fabric for a lehenga' });
    expect(bargesIn('wait,what about silk', answer)).toEqual({ kind: 'ask', question: 'what about silk' });
    // As a recogniser writes it, with no comma; and with a stop said twice, or after a sound.
    for (const heard of ['wait what about silk', 'wait wait, what about silk', 'oh wait, what about silk', 'haan bas what about silk']) {
      expect(bargesIn(heard, answer), heard).toEqual({ kind: 'ask', question: 'what about silk' });
    }
  });

  it('a stop in front of mostly the answer’s words, with one new word, still stops it', () => {
    expect(bargesIn('wait, what about the silk lining', 'What about silk? Silk is cool.')).toEqual({ kind: 'stop' });
    expect(bargesIn('stop please', 'कुर्ता धो लें। Wash it cold.')).toEqual({ kind: 'stop' });
  });

  it('a question after a stop is asked without the stop in front, softener and all', () => {
    expect(bargesIn('please stop, what about silk', answer)).toEqual({ kind: 'ask', question: 'what about silk' });
    expect(bargesIn('okay wait, what about silk', answer)).toEqual({ kind: 'ask', question: 'what about silk' });
    // A softener in front of a request is part of it.
    expect(bargesIn('wait, please repeat', answer)).toEqual({ kind: 'ask', question: 'please repeat' });
    expect(bargesIn('stop, explain karo', answer)).toEqual({ kind: 'ask', question: 'explain karo' });
  });

  it('a softener is not a filler: "please repeat" is still a request', () => {
    expect(bargesIn('please repeat', answer)).toEqual({ kind: 'ask', question: 'please repeat' });
    expect(bargesIn('explain karo', answer)).toEqual({ kind: 'ask', question: 'explain karo' });
  });

  it('two or more new words are a question, asked without the stop word in front of it', () => {
    expect(bargesIn('what about silk sarees', answer)).toEqual({ kind: 'ask', question: 'what about silk sarees' });
    expect(bargesIn('Wait, what about silk?', answer)).toEqual({ kind: 'ask', question: 'what about silk?' });
  });

  it('one new word, or fillers, are not a question', () => {
    expect(bargesIn('umm silk', answer)).toEqual({ kind: 'echo' });
    expect(bargesIn('haan achha theek hai', answer)).toEqual({ kind: 'echo' });
  });

  it('keeps Devanagari vowel signs with their letters', () => {
    expect(wordsOf('रुको, यह क्या है?')).toEqual(['रुको', 'यह', 'क्या', 'है']);
  });
});
