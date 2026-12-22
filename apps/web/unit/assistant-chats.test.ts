/**
 * Saved chats in the browser (0244; lib/assistant-chats.tsx, lib/page-text.ts, lib/useAssistant.ts): the look a
 * website's page offers and the admin's winning over it, past chats by page, a file's progress in words, a saved
 * chat's lines shown again, and a page's words tidied and cut.
 */
import { describe, expect, it } from 'vitest';

import type { AssistantChatFile, AssistantChatSummary } from '../lib/assistant-chats-contract';
import { accentOf, byPage, cornersOf, fileLine, fontOf, lookOf, pageLabel } from '../lib/assistant-chats';
import { fromHost } from '../lib/assistant-site';
import { PAGE_TEXT_MAX, tidyPageText } from '../lib/page-text';
import { entriesOf } from '../lib/useAssistant';

const chat = (id: string, pageKey: string, updatedAt: string): AssistantChatSummary => ({
  id, pageKey, title: `chat ${id}`, createdAt: updatedAt, updatedAt, expiresAt: '2027-02-01T00:00:00.000Z',
});

const file = (over: Partial<AssistantChatFile>): AssistantChatFile => ({
  id: 'f1', chatId: 'c1', pageKey: '/a', name: 'book.pdf', kind: 'pdf', bytes: 10, status: 'waiting', reason: null,
  pagesDone: 0, pagesTotal: null, passages: 0, createdAt: '2026-12-22T00:00:00.000Z', ...over,
});

describe('the look', () => {
  it('reads a host button colour as hex, and refuses one too pale or see-through to carry white words', () => {
    expect(accentOf('rgb(26, 20, 184)')).toBe('#1a14b8');
    expect(accentOf('rgba(26, 20, 184, 0.9)')).toBe('#1a14b8');
    expect(accentOf('#9A2A12')).toBe('#9a2a12');
    expect(accentOf('rgb(255, 255, 255)'), 'white').toBeNull();
    expect(accentOf('rgba(0, 0, 0, 0)'), 'transparent').toBeNull();
    expect(accentOf('red'), 'a name is not read').toBeNull();
    expect(accentOf(undefined)).toBeNull();
  });

  it('takes a plain font list, and a radius as square, small or round', () => {
    expect(fontOf('"Helvetica Neue", Arial, sans-serif')).toBe('"Helvetica Neue", Arial, sans-serif');
    expect(fontOf('x; background: url(evil)'), 'anything but names is refused').toBeNull();
    expect([cornersOf('0px'), cornersOf('6px'), cornersOf('24px'), cornersOf('')]).toEqual(['none', 'small', 'round', null]);
  });

  it("uses the website's look unless switched off, and what the admin set always wins", () => {
    const host = { accent: 'rgb(26, 20, 184)', font: 'Georgia, serif', radius: '4px' };
    expect(lookOf({}, host)).toEqual({ accent: '#1a14b8', font: 'Georgia, serif', corners: 'small', side: 'right', theme: 'light' });
    expect(lookOf({ useSite: false }, host)).toEqual({ accent: null, font: null, corners: null, side: 'right', theme: 'light' });
    expect(lookOf({ accent: '#00aa55', corners: 'round', side: 'left', theme: 'dark' }, host))
      .toEqual({ accent: '#00aa55', font: 'Georgia, serif', corners: 'round', side: 'left', theme: 'dark' });
    expect(lookOf({}, null).accent).toBeNull();
  });

  it('is read from the website page only in the shape it may take', () => {
    const open = fromHost({ type: 'costumeai:open', path: '/shop', visitor: 'a'.repeat(32), look: { accent: 'rgb(1, 2, 3)', font: 'Arial', bogus: 1 } });
    expect(open).toEqual({ type: 'costumeai:open', path: '/shop', visitor: 'a'.repeat(32), look: { accent: 'rgb(1, 2, 3)', font: 'Arial' } });
    expect(fromHost({ type: 'costumeai:open', path: '/shop', visitor: 'no spaces allowed here' }), 'a malformed id is dropped')
      .toEqual({ type: 'costumeai:open', path: '/shop' });
    expect(fromHost({ type: 'costumeai:page', id: 'q1', text: 'Opening hours', title: 'Visit' })).toEqual({ type: 'costumeai:page', id: 'q1', text: 'Opening hours', title: 'Visit' });
    expect(fromHost({ type: 'costumeai:page', text: 'no id' })).toBeNull();
  });
});

describe('past chats and files', () => {
  it('groups chats by page, the page with the newest chat first and newest first within it', () => {
    const groups = byPage([chat('1', '/a', '2026-12-20T10:00:00Z'), chat('2', '/b', '2026-12-22T10:00:00Z'), chat('3', '/a', '2026-12-21T10:00:00Z')]);
    expect(groups.map((g) => [g.pageKey, g.chats.map((c) => c.id)])).toEqual([['/b', ['2']], ['/a', ['3', '1']]]);
    expect(byPage([])).toEqual([]);
    expect([pageLabel('*'), pageLabel('/'), pageLabel('/shop')]).toEqual(['Whole website', 'Home page', '/shop']);
  });

  it("says how far a file has been read, and why one could not be", () => {
    expect(fileLine(file({ status: 'waiting' }))).toBe('Sending…');
    expect(fileLine(file({ status: 'reading' }))).toBe('Reading…');
    expect(fileLine(file({ status: 'reading', pagesDone: 339, pagesTotal: 1000 }))).toBe('Reading page 340 of 1000');
    expect(fileLine(file({ status: 'reading', pagesDone: 1000, pagesTotal: 1000 })), 'never past the last page').toBe('Reading page 1000 of 1000');
    expect(fileLine(file({ status: 'ready', pagesDone: 3, pagesTotal: 3 }))).toBe('Ready · 3 pages');
    expect(fileLine(file({ status: 'ready', pagesDone: 1, pagesTotal: 1 }))).toBe('Ready · 1 page');
    expect(fileLine(file({ status: 'failed', reason: 'It has no words to read.' }))).toBe('It has no words to read.');
  });

  it("shows a saved chat's lines again: the question as asked, the reply with its sources, and the page's words not as the visitor's file", () => {
    const shown = entriesOf([
      { position: 1, role: 'visitor', text: 'When do fittings start?', sources: null, createdAt: '' },
      { position: 2, role: 'bot', text: 'Fittings start at nine.', createdAt: '', sources: {
        kind: 'answer', text: '', passages: [{ text: 'Fittings start at nine.', source: 1 }],
        sources: [{ n: 1, title: 'This page: Visit', itemId: null, from: 'page' }, { n: 2, title: 'Your file: notes.txt', itemId: null, page: 2 }], visit: [],
      } },
    ]);
    expect(shown).toHaveLength(2);
    const [asked, reply] = shown;
    expect(asked).toMatchObject({ kind: 'asked', text: 'When do fittings start?', file: null });
    if (reply?.kind !== 'reply') throw new Error('the bot line is not shown as a reply');
    expect(reply.reply.passages.map((p) => p.text)).toEqual(['Fittings start at nine.']);
    expect(reply.reply.sources).toEqual([
      { n: 1, title: 'This page: Visit', own: false, page: null },
      { n: 2, title: 'Your file: notes.txt', own: true, page: 2 },
    ]);
    expect(new Set(shown.map((e) => e.id)).size, 'every line has its own id').toBe(2);
  });
});

describe("the page's words", () => {
  it('makes runs of spaces one, drops blank lines, and stops at the most a question carries', () => {
    expect(tidyPageText('  Fittings   start\n\n\n at nine.\u00a0 \n')).toBe('Fittings start\nat nine.');
    const long = tidyPageText('word '.repeat(10_000));
    expect(long.length).toBeLessThanOrEqual(PAGE_TEXT_MAX);
    expect(long.length).toBeGreaterThan(PAGE_TEXT_MAX * 0.8);
    expect(long.endsWith('word'), 'cut at a word').toBe(true);
  });
});
