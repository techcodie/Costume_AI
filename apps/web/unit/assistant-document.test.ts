/**
 * The chat as a document (lib/assistant-document.ts): the conversation as it was shown, in order, every row keeping
 * the chat's own id; an answer's passages with their [n], its sources in the corner's own words, its pictures named
 * as the corner names them; and a question that got no answer saying so rather than vanishing.
 */
import { describe, expect, it } from 'vitest';

import { NO_MEDIA } from '../lib/assistant-media';
import { documentOf, hasConversation, QUOTED_LINE, savedAt, savedDay, sourceLine, STILL_LOOKING } from '../lib/assistant-document';
import type { ChatEntry, ShownReply } from '../lib/useAssistant';

const NOTE = 'n0000000-0000-4000-8000-000000000001';
const SHA = 'c'.repeat(64);
const SHA2 = 'd'.repeat(64);
/** 04:20 in Mumbai on 19 December 2026. */
const AT = new Date('2026-12-18T22:50:00Z');
const OPTS = { bot: 'CostumeAI assistant', pageName: 'Innovations', path: '/about/innovations', origin: 'https://example.test', at: AT, timeZone: 'Asia/Kolkata' };

const answer: ShownReply = {
  kind: 'answer',
  text: '',
  passages: [{ id: 'p1', text: 'A kurta is eased two inches at the chest.', source: 1 }, { id: 'p2', text: 'Your note says silk.', source: 2 }],
  sources: [{ n: 1, title: 'Kurta fit note', own: false, page: null }, { n: 2, title: 'measurements.pdf', own: true, page: 3 }],
  visit: [{ id: 'v1', path: 'Made to Measure', href: '/made-to-measure' }],
  file: { name: 'measurements.pdf', read: 'text', reason: null },
  media: {
    spoken: null,
    bySource: [{ n: 1, itemId: NOTE, title: 'Kurta fit note', pictures: [
      { itemId: NOTE, sha256: SHA, position: 0, caption: 'Front of the kurta' },
      { itemId: NOTE, sha256: SHA2, position: 1, caption: null },
    ] }],
    unreadable: 1,
    missing: false,
  },
};
const notFound: ShownReply = { kind: 'notfound', text: 'I could not find that in our library.', passages: [], sources: [], visit: [], file: null, media: NO_MEDIA };

const entries: ChatEntry[] = [
  { id: 'e1', kind: 'note', text: 'Lane: Fittings', problem: null },
  { id: 'e2', kind: 'asked', text: 'How much ease at the chest?', file: 'measurements.pdf' },
  { id: 'e3', kind: 'reply', reply: answer },
  { id: 'e4', kind: 'asked', text: 'What about the hem?', file: null },
  { id: 'e5', kind: 'reply', reply: notFound },
  { id: 'e6', kind: 'prompt', text: 'Would you like to talk to our team?', why: 'misses' },
  { id: 'e7', kind: 'asked', text: 'Are you there?', file: null },
  { id: 'e8', kind: 'failed', text: 'The assistant could not be reached. Try again in a moment.' },
  { id: 'e9', kind: 'asked', text: 'And the sleeves?', file: null },
  { id: 'e10', kind: 'looking' },
];

describe('the chat as a document', () => {
  const doc = documentOf(entries, OPTS);

  it('keeps every row, in the order shown, under the chat’s own ids', () => {
    expect(doc.blocks.map((b) => [b.id, b.kind])).toEqual([
      ['e1', 'aside'], ['e2', 'asked'], ['e3', 'answer'], ['e4', 'asked'], ['e5', 'said'],
      ['e6', 'aside'], ['e7', 'asked'], ['e8', 'unanswered'], ['e9', 'asked'], ['e10', 'unanswered'],
    ]);
  });

  it('says a question got no answer, in the failure’s own words or as still being answered', () => {
    expect(doc.blocks.find((b) => b.id === 'e8')).toEqual({ id: 'e8', kind: 'unanswered', text: 'The assistant could not be reached. Try again in a moment.' });
    expect(doc.blocks.find((b) => b.id === 'e10')).toEqual({ id: 'e10', kind: 'unanswered', text: STILL_LOOKING });
  });

  it('quotes an answer’s passages with their [n], its sources as the corner lists them, and its pictures as the corner names them', () => {
    expect(doc.blocks.find((b) => b.id === 'e3')).toEqual({
      id: 'e3',
      kind: 'answer',
      passages: [{ id: 'p1', text: 'A kurta is eased two inches at the chest.', source: 1 }, { id: 'p2', text: 'Your note says silk.', source: 2 }],
      sources: ['[1] Kurta fit note', '[2] measurements.pdf · p. 3 · your file'],
      pictures: [
        { key: `${NOTE}:${SHA}`, url: `/api/cms-image/${SHA}`, name: 'Front of the kurta', n: 1 },
        { key: `${NOTE}:${SHA2}`, url: `/api/cms-image/${SHA2}`, name: 'Picture from Kurta fit note', n: 1 },
      ],
      lines: ['1 picture for this answer could not be shown.', 'Your file “measurements.pdf” was read with your question.'],
      visit: [{ id: 'v1', path: 'Made to Measure', url: 'https://example.test/made-to-measure' }],
    });
    expect(sourceLine({ n: 4, title: 'Hem guide', own: false, page: 12 })).toBe('[4] Hem guide · p. 12');
  });

  it('says an answer’s pictures are missing when they could not be loaded, as the corner does', () => {
    const missing: ShownReply = { ...answer, media: { ...answer.media, bySource: [], unreadable: 0, missing: true } };
    const d = documentOf([{ id: 'm1', kind: 'reply', reply: missing }], OPTS);
    const block = d.blocks.find((b) => b.id === 'm1');
    expect(block?.kind === 'answer' ? [block.pictures, block.lines] : null).toEqual([
      [], ['The pictures for this answer could not be loaded. Ask again to see them.', 'Your file “measurements.pdf” was read with your question.'],
    ]);
  });

  it('gives any other reply the admin’s fixed line, and the asked file its name', () => {
    expect(doc.blocks.find((b) => b.id === 'e5')).toEqual({ id: 'e5', kind: 'said', text: 'I could not find that in our library.', lines: [], visit: [] });
    expect(doc.blocks.find((b) => b.id === 'e2')).toEqual({ id: 'e2', kind: 'asked', text: 'How much ease at the chest?', file: 'measurements.pdf' });
  });

  it('is headed by the bot, the page in full, and when it was saved; the file is named for the day', () => {
    expect(doc.bot).toBe('CostumeAI assistant');
    expect(doc.page).toEqual({ name: 'Innovations', url: 'https://example.test/about/innovations' });
    expect(savedDay(AT, 'Asia/Kolkata')).toBe('19 Dec 2026');
    expect(doc.title).toBe('CostumeAI assistant – conversation, 19 Dec 2026');
    expect(doc.saved).toMatch(/^19 Dec 2026, 4:20\sam$/i);
    expect(savedAt(AT, 'Asia/Kolkata')).toBe(doc.saved);
    // The line the corner shows, word for word: nothing here says a model wrote anything.
    expect(QUOTED_LINE).toBe('Answers are quoted from our library, with where each one comes from.');
  });
});

describe('when there is something to save', () => {
  it('is once a question has been asked, and not before', () => {
    expect(hasConversation([])).toBe(false);
    expect(hasConversation([{ id: 'x', kind: 'note', text: 'Lane: Fittings', problem: null }])).toBe(false);
    expect(hasConversation([{ id: 'y', kind: 'asked', text: 'Hello there', file: null }])).toBe(true);
  });
});
