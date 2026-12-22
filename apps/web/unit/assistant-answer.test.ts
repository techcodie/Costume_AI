/**
 * WHAT A REPLY ADDS SINCE 0245 (lib/assistant-answer.ts): reading it, the words Copy and WhatsApp send, the message
 * to the team, and a people answer. The library and names below are written for these tests.
 */
import { describe, expect, it } from 'vitest';

import {
  answerText, cut, PEOPLE_HINT, peopleHeadline, peopleOf, peopleText, shareText, teamMessage, WHATSAPP_CHARS, whatsappHref, writtenOf,
  type Shareable,
} from '../lib/assistant-answer';

let n = 0;
const mint = (): string => `id-${(n += 1)}`;

describe('writtenOf', () => {
  it('reads a written answer, its long choice and its sealed PDF', () => {
    const w = writtenOf('Q?', {
      writtenBy: 'ai', paragraphs: [{ text: 'One.', sources: [1, 2] }], long: { as: 'pdf' }, pdf: { doc: 'abc', seal: 'def', letterhead: true },
    }, mint);
    expect(w.by).toBe('ai');
    expect(w.paragraphs?.map((p) => [p.text, p.sources])).toEqual([['One.', [1, 2]]]);
    expect(w.long).toBe('pdf');
    expect(w.pdf).toEqual({ doc: 'abc', seal: 'def', letterhead: true });
    expect(w.offerTeam).toBe(false);
  });

  it('takes anything unreadable as absent, and an API from before 0245 as saying neither', () => {
    const w = writtenOf('Q?', { writtenBy: 'robot', paragraphs: 'no', long: { as: 'fax' }, pdf: { doc: 1 } }, mint);
    expect(w).toEqual({ question: 'Q?', by: null, paragraphs: null, long: null, pdf: null, offerTeam: false });
    expect(writtenOf('Q?', null, mint).by).toBeNull();
    // Paragraphs come only with an answer written by AI.
    expect(writtenOf('Q?', { writtenBy: 'extract', paragraphs: [{ text: 'x', sources: [1] }] }, mint).paragraphs).toBeNull();
  });
});

const written: Shareable = {
  kind: 'answer', text: '',
  passages: [{ text: 'First.', source: 1 }, { text: 'Second.', source: 2 }],
  sources: [{ n: 1, title: 'Fit guide', page: 3, href: '/guides/fit' }, { n: 2, title: 'Care note', page: null }],
  written: { question: 'Q?', by: 'ai', paragraphs: [{ id: 'a', text: 'First.', sources: [1] }, { id: 'b', text: 'Second.', sources: [1, 2] }], long: null, pdf: null, offerTeam: false },
};

describe('the words to share', () => {
  it('a written answer, paragraph by paragraph, with every source each names', () => {
    expect(answerText(written)).toBe('First. [1]\n\nSecond. [1][2]');
  });

  it('then its sources by title, page and full link', () => {
    expect(shareText(written, 'https://example.test')).toBe(
      'First. [1]\n\nSecond. [1][2]\n\nSources:\n[1] Fit guide, page 3 — https://example.test/guides/fit\n[2] Care note',
    );
  });

  it('a fixed line is its own words', () => {
    expect(shareText({ kind: 'notfound', text: 'Not in our library.', passages: [], sources: [] })).toBe('Not in our library.');
  });

  it('WhatsApp gets the text cut at a word, with "…", only when it is too long', () => {
    expect(whatsappHref('Short one.')).toBe(`https://wa.me/?text=${encodeURIComponent('Short one.')}`);
    const long = Array.from({ length: 600 }, (_, i) => `word${i}`).join(' ');
    const sent = decodeURIComponent(whatsappHref(long).slice('https://wa.me/?text='.length));
    expect(sent.length).toBeLessThanOrEqual(WHATSAPP_CHARS);
    expect(sent.endsWith('…')).toBe(true);
    expect(long.startsWith(sent.slice(0, -1))).toBe(true);
    expect(cut('abc def', 7)).toBe('abc def');
  });

  it('the team gets the question and the answer, inside the inbox\'s limits', () => {
    const m = teamMessage('How long is the deposit kept?', 'Seven days. [1]', 'Meera');
    expect(m).toEqual({ subject: 'From the chat: How long is the deposit kept?', body: 'Question:\nHow long is the deposit kept?\n\nMeera answered:\nSeven days. [1]' });
    const big = teamMessage('q'.repeat(500), 'a '.repeat(5000), 'Meera');
    expect(big.subject.length).toBeLessThanOrEqual(200);
    expect(big.body.length).toBeLessThanOrEqual(4000);
  });
});

describe('people answers', () => {
  const person = {
    kind: 'person', person: { id: 'u1', name: 'Vesna Kovac' }, period: { from: 'x', to: 'y', words: 'the last 7 days', assumed: true }, total: 3,
    counts: [{ verb: 'updated', kind: 'costume', n: 2 }, { verb: 'created', kind: 'scene_tag', n: 1 }],
    latest: [{ id: 'e1', verb: 'updated', kind: 'costume', identity: 'k1', summary: 'Updated a costume', at: '2026-12-22T10:00:00Z', removed: false, label: 'Coat', parent: null }],
  };

  it('a work word or a time word is worth asking the log about; a plain question is not', () => {
    expect(PEOPLE_HINT.test('What did Vesna do this week?')).toBe(true);
    expect(PEOPLE_HINT.test('vesna ne kya kaam kiya')).toBe(true);
    expect(PEOPLE_HINT.test('How do I rent a costume?')).toBe(false);
  });

  it('reads a person, says it in words, and drops a row it cannot read', () => {
    const p = peopleOf('What did Vesna do?', { ...person, latest: [...person.latest, { id: 'bad' }] });
    expect(p?.kind).toBe('person');
    if (p?.kind !== 'person') return;
    expect(p.latest.map((r) => r.id)).toEqual(['e1']);
    expect(peopleHeadline(p)).toBe('Vesna Kovac made 3 changes in the last 7 days.');
    expect(peopleText(p)).toBe('Vesna Kovac made 3 changes in the last 7 days.\n2 updated costume, 1 created scene tag\n- Updated a costume');
    expect(peopleHeadline({ ...p, total: 0, period: { words: 'today', assumed: false } })).toBe('Vesna Kovac made no changes today.');
  });

  it('reads "which one?" with two people or more, and nothing else', () => {
    const which = peopleOf('q', { kind: 'which', people: [{ id: 'a', name: 'Vesna Kovac' }, { id: 'b', name: 'Vesna Petrovic' }], period: { words: 'this week', assumed: false } });
    expect(which?.kind).toBe('which');
    expect(peopleOf('q', { kind: 'none' })).toBeNull();
    expect(peopleOf('q', { kind: 'which', people: [{ id: 'a', name: 'One' }], period: { words: 'today', assumed: false } })).toBeNull();
  });
});
