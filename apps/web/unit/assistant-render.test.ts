/**
 * WHAT THE CORNER'S NEW PARTS DRAW, BEFORE ANYBODY TOUCHES THEM (components/studio/HumanAssistant.tsx,
 * AssistantPictures.tsx, AssistantDocument.tsx): rendered to markup and read back, so the names a screen reader says,
 * the words on screen and the attributes the browser journeys find them by are checked without a browser.
 *
 * Only the first render: no effect runs and nothing is pressed. tests/assistant-talk.spec.ts, human-assistant.spec.ts,
 * assistant-pictures.spec.ts and assistant-document.spec.ts hold what happens after.
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SaveChat } from '../components/studio/AssistantDocument';
import { AssistantPictures } from '../components/studio/AssistantPictures';
import {
  CHOOSE_NOTE, CHOOSE_QUESTION, HUMAN_CHIPS, HumanButton, HumanPanel, privacyLine, VoiceChooser, WAITING, type Human,
} from '../components/studio/HumanAssistant';
import { CLIP_NOTE } from '../lib/clip-ear';
import type { AssistantPicture } from '../lib/assistant-contract';
import type { SourcePictures } from '../lib/assistant-media';
import type { TalkState } from '../lib/assistant-talk';
import type { ChatEntry } from '../lib/useAssistant';
import { fillName, HUMAN_DEFAULTS } from '../lib/human-assistant';
import { TALK_LISTENS_NOTE, TALK_NOTE } from '../lib/speech';
import { OWN_FILE_NOT_SENT, VOICE_BY_OPENAI } from '../lib/voice';
import { CANNOT_LISTEN, type Talk } from '../lib/useTalk';

// This runner compiles TSX with the classic transform (the app's tsconfig leaves JSX to Next), so the components
// look for React in scope.
Object.assign(globalThis, { React });

const draw = (el: React.ReactElement): string => renderToStaticMarkup(el);

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
const unescape = (s: string): string => s.replace(/&(?:amp|lt|gt|quot|#x27);/g, (e) => ENTITIES[e] ?? e);

/** One element as drawn: its tag, its attributes, and its text when it has no element inside it. */
interface Drawn { tag: string; attrs: Record<string, string>; text: string | null }

/** Every element carrying `data-testid="<id>"`, in document order. React's markup is regular: quoted, escaped. */
function byTestId(html: string, id: string): Drawn[] {
  const out: Drawn[] = [];
  for (const m of html.matchAll(/<([a-z][a-z0-9]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>/g)) {
    const attrs: Record<string, string> = {};
    for (const a of (m[2] ?? '').matchAll(/\s+([^\s=>/]+)(?:="([^"]*)")?/g)) attrs[a[1] ?? ''] = unescape(a[2] ?? '');
    if (attrs['data-testid'] !== id) continue;
    const tag = m[1] ?? '';
    const after = html.slice((m.index ?? 0) + m[0].length);
    const leaf = m[3] === '/' ? null : new RegExp(`^([^<]*)</${tag}>`).exec(after);
    out.push({ tag, attrs, text: leaf === null ? null : unescape(leaf[1] ?? '') });
  }
  return out;
}

/** The one element with this test id. Two or none is a finding, never a pick. */
function one(html: string, id: string): Drawn {
  const all = byTestId(html, id);
  expect(all, `expected exactly one ${id}`).toHaveLength(1);
  const [d] = all;
  if (d === undefined) throw new Error(`no ${id}`);
  return d;
}

/** The visible words of every button, in order; a button with no words of its own is drawn as its aria-label. */
const buttons = (html: string): { words: string; label: string | null }[] =>
  [...html.matchAll(/<button((?:\s+[^\s=>/]+(?:="[^"]*")?)*)>([\s\S]*?)<\/button>/g)].map((m) => {
    const label = /\saria-label="([^"]*)"/.exec(m[1] ?? '');
    return { words: unescape((m[2] ?? '').replace(/<[^>]*>/g, '')).trim(), label: label === null ? null : unescape(label[1] ?? '') };
  });

const noop = (): void => undefined;
function talkIn(state: TalkState, more: Partial<Pick<Talk, 'hearing' | 'note' | 'unsupported' | 'serverVoice' | 'recording' | 'typeOnly'>> = {}): Talk {
  return {
    state, on: state.mode !== 'off', hearing: more.hearing ?? null, note: more.note ?? null, unsupported: more.unsupported ?? null,
    serverVoice: more.serverVoice ?? false, recording: more.recording ?? false, typeOnly: more.typeOnly ?? false,
    start: () => true, end: noop, hush: noop, resume: noop, say: () => false, speak: noop, doneSpeaking: noop,
  };
}
function humanIn(talk: Talk, more: Partial<Omit<Human, 'talk'>> = {}): Human {
  return {
    settings: HUMAN_DEFAULTS, talk, open: true, choice: 'voice', line: null, heard: null, reportSignal: 0, listenHindi: false, byClip: false,
    setListenHindi: noop, openPanel: noop, closePanel: noop, hide: noop, choose: noop, tell: noop, speakButton: noop, ...more,
  };
}
const panel = (human: Human, serverService = 'OpenAI'): string => draw(React.createElement(HumanPanel, { human, serverService }));

describe('the Human assistant button, under the question box', () => {
  it('says Human assistant, is pressed only while her panel is open, and its name is its words', () => {
    const off = one(draw(React.createElement(HumanButton, { human: humanIn(talkIn({ mode: 'off', turn: 0 }), { open: false }) })), 'assistant-talk');
    expect([off.attrs['aria-pressed'], off.attrs['data-mode'], off.attrs['aria-label']]).toEqual(['false', 'off', undefined]);
    const html = draw(React.createElement(HumanButton, { human: humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 })) }));
    expect(one(html, 'assistant-talk').attrs['aria-pressed']).toBe('true');
    expect(buttons(html)).toEqual([{ words: 'Human assistant', label: null }]);
  });
});

describe('Voice or text?', () => {
  it('is asked only before the person has answered, in his words, with both answers named by their words', () => {
    const html = draw(React.createElement(VoiceChooser, { human: humanIn(talkIn({ mode: 'off', turn: 0 }), { choice: null, open: false }) }));
    expect(html).toContain(CHOOSE_QUESTION);
    expect(html).toContain(CHOOSE_NOTE);
    expect(buttons(html)).toEqual([{ words: 'Voice', label: null }, { words: 'Text', label: null }]);
    // Answered, or this browser not yet read: never asked over an answer.
    for (const choice of ['voice', 'text', 'unread'] as const) {
      expect(draw(React.createElement(VoiceChooser, { human: humanIn(talkIn({ mode: 'off', turn: 0 }), { choice }) })), choice).toBe('');
    }
  });
});

describe('her panel', () => {
  it('while it is closed, draws only an empty live region, which says why when the browser cannot run her', () => {
    // There, empty, before it is needed: a screen reader announces what is put in a live region, not one that
    // arrives already holding its words.
    const idle = panel(humanIn(talkIn({ mode: 'off', turn: 0 }), { open: false }));
    const empty = one(idle, 'assistant-talk-unsupported');
    expect([empty.attrs['role'], empty.text]).toEqual(['status', '']);
    expect(byTestId(idle, 'assistant-talk-bar')).toHaveLength(0);
    const why = one(panel(humanIn(talkIn({ mode: 'off', turn: 0 }, { unsupported: CANNOT_LISTEN }), { open: false })), 'assistant-talk-unsupported');
    expect([why.attrs['role'], why.text]).toEqual(['status', CANNOT_LISTEN]);
  });

  it('shows her name, what she is doing, and what she says: her greeting until she says something else', () => {
    const html = panel(humanIn(talkIn({ mode: 'off', turn: 0 })));
    expect(one(html, 'assistant-human-name').text).toBe('Meera');
    expect(one(html, 'assistant-talk-status').text).toBe(WAITING);
    expect(one(html, 'assistant-human-says').text).toBe(fillName(HUMAN_DEFAULTS.greeting, 'Meera'));
    expect(one(html, 'assistant-human-says').text).toBe('Hello, I am Meera. Take your time. Ask me anything, or tell me what you would like to do.');
    const said = panel(humanIn(talkIn({ mode: 'off', turn: 0 }), { line: 'Opening Budgeting for you.' }));
    expect(one(said, 'assistant-human-says').text).toBe('Opening Budgeting for you.');
    // Renamed in her settings, she is called by her new name everywhere her name is.
    const asha = panel(humanIn(talkIn({ mode: 'off', turn: 0 }), { settings: { ...HUMAN_DEFAULTS, name: 'Asha' } }));
    expect(one(asha, 'assistant-human-name').text).toBe('Asha');
    expect(one(asha, 'assistant-human-says').text).toBe('Hello, I am Asha. Take your time. Ask me anything, or tell me what you would like to do.');
    expect(one(asha, 'assistant-talk-bar').attrs['aria-label']).toBe('Asha, the human assistant');
  });

  it('says what she is doing, with only the buttons that apply, each named by its words', () => {
    const always = ['Send', ...HUMAN_CHIPS, 'Listen in Hindi', 'Back to chat'];
    const cases: { state: TalkState; status: string; speak: string; extra: string[] }[] = [
      { state: { mode: 'off', turn: 0 }, status: WAITING, speak: 'Speak', extra: [] },
      { state: { mode: 'listening', turn: 1, quiet: 0 }, status: 'Listening…', speak: 'Listening…', extra: [] },
      { state: { mode: 'asking', turn: 2 }, status: 'Looking in our library…', speak: 'Speak', extra: ['Stop speaking'] },
      { state: { mode: 'speaking', turn: 2, text: 'A kurta is a long tunic.', deaf: false }, status: 'Speaking…', speak: 'Speak', extra: ['Stop speaking'] },
      { state: { mode: 'paused', turn: 2, problem: null }, status: 'Talk paused: nothing was heard for a while.', speak: 'Speak', extra: ['Listen again'] },
      { state: { mode: 'paused', turn: 2, problem: CANNOT_LISTEN }, status: CANNOT_LISTEN, speak: 'Speak', extra: ['Listen again'] },
    ];
    for (const c of cases) {
      const html = panel(humanIn(talkIn(c.state)));
      expect(one(html, 'assistant-talk-bar').attrs['data-mode'], c.state.mode).toBe(c.state.mode === 'off' ? 'waiting' : c.state.mode);
      // The line is never a live region: "Listening" said by a screen reader on laptop speakers comes back through
      // the open microphone as a question. Only why she paused is announced, from a region there all along.
      const status = one(html, 'assistant-talk-status');
      expect([status.attrs['role'], status.attrs['aria-live'], status.text], c.state.mode).toEqual([undefined, undefined, c.status]);
      const paused = one(html, 'assistant-talk-paused');
      expect([paused.attrs['role'], paused.text], c.state.mode).toEqual(['status', c.state.mode === 'paused' ? c.status : '']);
      const words = buttons(html).map((b) => b.words);
      expect(words, c.state.mode).toEqual([c.speak, 'Send', ...c.extra, ...always.slice(1)]);
      expect(buttons(html).every((b) => b.label === null), c.state.mode).toBe(true);
      // Beside the microphone, as on every page with one: where the browser's listening and voice may run.
      expect(one(html, 'assistant-talk-privacy').text, c.state.mode).toBe(TALK_NOTE);
    }
  });

  it('offers Done speaking in place of Speak while a clip is being recorded', () => {
    const html = panel(humanIn(talkIn({ mode: 'listening', turn: 1, quiet: 0 }, { recording: true })));
    expect(byTestId(html, 'assistant-human-speak')).toHaveLength(0);
    expect(one(html, 'assistant-human-done').text).toBe('Done speaking');
  });

  it('says whose AI voice speaks the answers while the natural voice is on, and that an own file never goes there', () => {
    const html = panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }, { serverVoice: true })));
    const note = one(html, 'assistant-talk-privacy');
    expect(note.attrs['data-voice']).toBe('openai');
    expect(note.text).toBe(`${TALK_LISTENS_NOTE} ${VOICE_BY_OPENAI} ${OWN_FILE_NOT_SENT}`);
    expect(note.text).toMatch(/^Talk listens with your browser’s own service: .* Voice by OpenAI: an AI-generated voice, not a person\. /);
    // The voice is named as the server names it: the fake, in tests, is not passed off as OpenAI's.
    const fake = one(panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }, { serverVoice: true })), 'the fake voice'), 'assistant-talk-privacy');
    expect(fake.attrs['data-voice']).toBe('the fake voice');
    expect(fake.text).toContain('Voice by the fake voice: an AI-generated voice, not a person. Answers read aloud are sent to the fake voice to be spoken.');
    expect(fake.text).not.toMatch(/OpenAI/);
    // Off, the browser's note, which names neither.
    const off = one(panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }))), 'assistant-talk-privacy');
    expect([off.attrs['data-voice'], off.text]).toEqual(['browser', TALK_NOTE]);
    expect(off.text).not.toMatch(/OpenAI|fake/);
  });

  it('shows what she took the last line to be, so a wrong hearing is seen; while words are still being heard, those instead', () => {
    const said = one(panel(humanIn(talkIn({ mode: 'speaking', turn: 1, text: 'I will wait.', deaf: false }), { heard: 'stop karo' })), 'assistant-human-heard');
    expect(said.text).toBe('You said: “stop karo”');
    const hearing = panel(humanIn(talkIn({ mode: 'listening', turn: 1, quiet: 0 }, { hearing: 'take me to' }), { heard: 'stop karo' }));
    expect(byTestId(hearing, 'assistant-human-heard')).toHaveLength(0);
    expect(one(hearing, 'assistant-talk-heard').text).toBe('take me to');
    expect(byTestId(panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }))), 'assistant-human-heard')).toHaveLength(0);
  });

  it('shows the words being heard to the eye only, and a voice failure as a line of its own', () => {
    const html = panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }, { hearing: 'how long is a ku', note: 'This browser could not say the answer aloud. It is on the screen.' })));
    const heard = one(html, 'assistant-talk-heard');
    expect([heard.tag, heard.attrs['aria-hidden'], heard.text]).toEqual(['q', 'true', 'how long is a ku']);
    const note = one(html, 'assistant-talk-note');
    expect([note.attrs['role'], note.text]).toEqual(['status', 'This browser could not say the answer aloud. It is on the screen.']);
    const quiet = panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 })));
    expect(byTestId(quiet, 'assistant-talk-heard')).toHaveLength(0);
    // The note's region is there, empty, before a voice fails.
    const none = one(quiet, 'assistant-talk-note');
    expect([none.attrs['role'], none.text]).toEqual(['status', '']);
  });

  it('where the browser cannot listen and she records clips, says they go to our speech service, and whose voice answers', () => {
    const browserVoice = one(panel(humanIn(talkIn({ mode: 'listening', turn: 0, quiet: 0 }), { byClip: true })), 'assistant-talk-privacy');
    expect(browserVoice.text).toBe(`${CLIP_NOTE} Answers are read in your browser’s own voice.`);
    expect(privacyLine(true, true, 'OpenAI')).toBe(`${CLIP_NOTE} ${VOICE_BY_OPENAI} ${OWN_FILE_NOT_SENT}`);
    // Not by clip: as Talk always said.
    expect(privacyLine(false, false, 'OpenAI')).toBe(TALK_NOTE);
    // 0246: typed only, nothing is listened to, and the line says nothing about listening.
    expect(privacyLine(false, false, 'OpenAI', true)).toBe('Answers are read in your browser’s own voice.');
    expect(privacyLine(false, true, 'OpenAI')).toBe(`${TALK_LISTENS_NOTE} ${VOICE_BY_OPENAI} ${OWN_FILE_NOT_SENT}`);
  });

  it('names her typing line by its words, as the placeholder shows them', () => {
    const input = one(panel(humanIn(talkIn({ mode: 'off', turn: 0 }))), 'assistant-human-input');
    expect([input.attrs['placeholder'], input.attrs['aria-label']]).toEqual(['Or type what you would say', 'Or type what you would say']);
  });
});

const sha = (c: string): string => c.repeat(64);
const NOTE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const pic = (itemId: string, c: string, position: number, caption: string | null): AssistantPicture => ({ itemId, sha256: sha(c), position, caption });

describe('a quoted note’s pictures under the answer', () => {
  const groups: SourcePictures[] = [
    { n: 1, itemId: NOTE, title: 'Kurta fit note', pictures: [pic(NOTE, 'a', 0, 'Front, & the yoke'), pic(NOTE, 'b', 1, null)] },
    { n: 3, itemId: OTHER, title: 'Saree drape note', pictures: [pic(OTHER, 'c', 0, 'Pleats')] },
  ];

  it('draws each as a button named by its picture and its source, at its permanent address', () => {
    const html = draw(React.createElement(AssistantPictures, { groups }));
    const drawn = byTestId(html, 'assistant-picture');
    expect(drawn.map((d) => [d.tag, d.attrs['data-item'], d.attrs['data-sha'], d.attrs['data-source'], d.attrs['aria-label']])).toEqual([
      ['button', NOTE, sha('a'), '1', 'Front, & the yoke [1]'],
      ['button', NOTE, sha('b'), '1', 'Picture from Kurta fit note [1]'],
      ['button', OTHER, sha('c'), '3', 'Pleats [3]'],
    ]);
    // The name a screen reader says is the words on the tooltip, and says which source the picture is from, as the
    // badge on it shows the eye.
    expect(drawn.map((d) => d.attrs['title'])).toEqual(drawn.map((d) => d.attrs['aria-label']));
    expect([...html.matchAll(/<span class="sv-asst-pic-n" aria-hidden="true">([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(['[1]', '[1]', '[3]']);
    const imgs = [...html.matchAll(/<img((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>/g)].map((m) => {
      const attr = (name: string): string | undefined => {
        const a = new RegExp(`\\s${name}="([^"]*)"`).exec(m[1] ?? '');
        return a === null ? undefined : unescape(a[1] ?? '');
      };
      return [attr('src'), attr('alt')];
    });
    expect(imgs).toEqual([
      [`/api/cms-image/${sha('a')}`, 'Front, & the yoke'],
      [`/api/cms-image/${sha('b')}`, 'Picture from Kurta fit note'],
      [`/api/cms-image/${sha('c')}`, 'Pleats'],
    ]);
    expect(byTestId(html, 'assistant-lightbox')).toHaveLength(0);
    expect(byTestId(html, 'assistant-picture-noviewer')).toHaveLength(0);
    // The line for a viewer that would not load is a live region there from the start, empty, so it is announced when
    // filled; one that arrived holding its words would not be.
    expect(html.match(/<p class="sv-asst-pics-note" role="status"><\/p>/g)).toHaveLength(1);
  });

  it('draws nothing when the answer quotes no note with pictures', () => {
    expect(draw(React.createElement(AssistantPictures, { groups: [] }))).toBe('');
    expect(draw(React.createElement(AssistantPictures, { groups: [{ n: 1, itemId: NOTE, title: 'Kurta fit note', pictures: [] }] }))).toBe('');
  });
});

describe('the Save as PDF button', () => {
  const props = { bot: 'Sutra', pageName: 'About', path: '/about' };

  it('waits for the first question, and its name is its tooltip', () => {
    const before: ChatEntry[] = [{ id: 'l1', kind: 'line', text: 'Welcome.' }];
    const idle = one(draw(React.createElement(SaveChat, { entries: before, ...props })), 'assistant-doc-open');
    expect([idle.attrs['aria-label'], idle.attrs['title'], 'disabled' in idle.attrs]).toEqual(['Save this chat as PDF', 'Save this chat as PDF', true]);
    const asked: ChatEntry[] = [...before, { id: 'q1', kind: 'asked', text: 'How long is a kurta?', file: null }, { id: 'w1', kind: 'looking' }];
    const html = draw(React.createElement(SaveChat, { entries: asked, ...props }));
    expect('disabled' in one(html, 'assistant-doc-open').attrs).toBe(false);
    expect(byTestId(html, 'assistant-doc')).toHaveLength(0);
  });
});
