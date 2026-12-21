/**
 * WHAT THE CORNER'S NEW PARTS DRAW, BEFORE ANYBODY TOUCHES THEM (components/studio/AssistantTalk.tsx,
 * AssistantPictures.tsx, AssistantDocument.tsx): rendered to markup and read back, so the names a screen reader says,
 * the words on screen and the attributes the browser journeys find them by are checked without a browser.
 *
 * Only the first render: no effect runs and nothing is pressed. tests/assistant-talk.spec.ts,
 * assistant-pictures.spec.ts and assistant-document.spec.ts hold what happens after.
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SaveChat } from '../components/studio/AssistantDocument';
import { AssistantPictures } from '../components/studio/AssistantPictures';
import { TalkBar, TalkToggle } from '../components/studio/AssistantTalk';
import type { AssistantPicture } from '../lib/assistant-contract';
import type { SourcePictures } from '../lib/assistant-media';
import type { TalkState } from '../lib/assistant-talk';
import type { ChatEntry } from '../lib/useAssistant';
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
function talkIn(state: TalkState, more: Partial<Pick<Talk, 'hearing' | 'note' | 'unsupported' | 'serverVoice'>> = {}): Talk {
  return {
    state, on: state.mode !== 'off', hearing: more.hearing ?? null, note: more.note ?? null, unsupported: more.unsupported ?? null,
    serverVoice: more.serverVoice ?? false,
    start: noop, end: noop, hush: noop, resume: noop, say: () => false,
  };
}

describe('the Talk button', () => {
  it('says Talk, is pressed only while Talk is on, and its name is its words', () => {
    const off = one(draw(React.createElement(TalkToggle, { talk: talkIn({ mode: 'off', turn: 0 }) })), 'assistant-talk');
    expect([off.attrs['aria-pressed'], off.attrs['data-mode'], off.attrs['aria-label']]).toEqual(['false', 'off', undefined]);
    const html = draw(React.createElement(TalkToggle, { talk: talkIn({ mode: 'listening', turn: 0, quiet: 0 }) }));
    expect(one(html, 'assistant-talk').attrs['aria-pressed']).toBe('true');
    expect(buttons(html)).toEqual([{ words: 'Talk', label: null }]);
  });
});

describe('the Talk bar', () => {
  it('while Talk is off, draws only an empty live region, which says why when the browser cannot run it', () => {
    // There, empty, before it is needed: a screen reader announces what is put in a live region, not one that
    // arrives already holding its words.
    const idle = draw(React.createElement(TalkBar, { talk: talkIn({ mode: 'off', turn: 0 }) }));
    const empty = one(idle, 'assistant-talk-unsupported');
    expect([empty.attrs['role'], empty.text]).toEqual(['status', '']);
    expect(byTestId(idle, 'assistant-talk-bar')).toHaveLength(0);
    const why = one(draw(React.createElement(TalkBar, { talk: talkIn({ mode: 'off', turn: 0 }, { unsupported: CANNOT_LISTEN }) })), 'assistant-talk-unsupported');
    expect([why.attrs['role'], why.text]).toEqual(['status', CANNOT_LISTEN]);
  });

  it('says what Talk is doing, with only the buttons that apply, each named by its words', () => {
    const cases: { state: TalkState; status: string; words: string[] }[] = [
      { state: { mode: 'listening', turn: 1, quiet: 0 }, status: 'Listening…', words: ['End talk'] },
      { state: { mode: 'asking', turn: 2 }, status: 'Looking in our library…', words: ['Stop', 'End talk'] },
      { state: { mode: 'speaking', turn: 2, text: 'A kurta is a long tunic.', deaf: false }, status: 'Speaking…', words: ['Stop', 'End talk'] },
      { state: { mode: 'paused', turn: 2, problem: null }, status: 'Talk paused: nothing was heard for a while.', words: ['Listen again', 'End talk'] },
      { state: { mode: 'paused', turn: 2, problem: CANNOT_LISTEN }, status: CANNOT_LISTEN, words: ['Listen again', 'End talk'] },
    ];
    for (const c of cases) {
      const html = draw(React.createElement(TalkBar, { talk: talkIn(c.state) }));
      expect(one(html, 'assistant-talk-bar').attrs['data-mode'], c.state.mode).toBe(c.state.mode);
      // The line is never a live region: "Listening" said by a screen reader on laptop speakers comes back through
      // the open microphone as a question. Only why Talk paused is announced, from a region there all along.
      const status = one(html, 'assistant-talk-status');
      expect([status.attrs['role'], status.attrs['aria-live'], status.text], c.state.mode).toEqual([undefined, undefined, c.status]);
      const paused = one(html, 'assistant-talk-paused');
      expect([paused.attrs['role'], paused.text], c.state.mode).toEqual(['status', c.state.mode === 'paused' ? c.status : '']);
      expect(buttons(html), c.state.mode).toEqual(c.words.map((words) => ({ words, label: null })));
      // Beside the microphone, as on every page with one: where the browser's listening and voice may run.
      expect(one(html, 'assistant-talk-privacy').text, c.state.mode).toBe(TALK_NOTE);
    }
  });

  it('says the answers are spoken by OpenAI\'s AI voice while the natural voice is on, and that an own file never goes there', () => {
    const html = draw(React.createElement(TalkBar, { talk: talkIn({ mode: 'listening', turn: 0, quiet: 0 }, { serverVoice: true }) }));
    const note = one(html, 'assistant-talk-privacy');
    expect(note.attrs['data-voice']).toBe('openai');
    expect(note.text).toBe(`${TALK_LISTENS_NOTE} ${VOICE_BY_OPENAI} ${OWN_FILE_NOT_SENT}`);
    expect(note.text).toMatch(/^Talk listens with your browser’s own service: .* Voice by OpenAI: an AI-generated voice, not a person\. /);
    // Off, the browser's note, which does not name OpenAI.
    const off = one(draw(React.createElement(TalkBar, { talk: talkIn({ mode: 'listening', turn: 0, quiet: 0 }) })), 'assistant-talk-privacy');
    expect([off.attrs['data-voice'], off.text]).toEqual(['browser', TALK_NOTE]);
    expect(off.text).not.toMatch(/OpenAI/);
  });

  it('shows the words being heard to the eye only, and a voice failure as a line of its own', () => {
    const html = draw(React.createElement(TalkBar, {
      talk: talkIn({ mode: 'listening', turn: 0, quiet: 0 }, { hearing: 'how long is a ku', note: 'This browser could not say the answer aloud. It is on the screen.' }),
    }));
    const heard = one(html, 'assistant-talk-heard');
    expect([heard.tag, heard.attrs['aria-hidden'], heard.text]).toEqual(['q', 'true', 'how long is a ku']);
    const note = one(html, 'assistant-talk-note');
    expect([note.attrs['role'], note.text]).toEqual(['status', 'This browser could not say the answer aloud. It is on the screen.']);
    const quiet = draw(React.createElement(TalkBar, { talk: talkIn({ mode: 'listening', turn: 0, quiet: 0 }) }));
    expect(byTestId(quiet, 'assistant-talk-heard')).toHaveLength(0);
    // The note's region is there, empty, before a voice fails.
    const none = one(quiet, 'assistant-talk-note');
    expect([none.attrs['role'], none.text]).toEqual(['status', '']);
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
