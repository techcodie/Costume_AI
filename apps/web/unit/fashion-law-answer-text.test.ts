import { describe, expect, it } from 'vitest';

import { LAW_BOOKS } from '../../api/src/fashion-law/library-data';
import { libraryAnswer } from '../../api/src/fashion-law/library';
import { answerBlocks, referencedCodes, type AnswerBlock, type AnswerLine } from '../lib/fashion-law/answer-text';

const CODES = new Set(LAW_BOOKS.flatMap((b) => b.chapters.map((c) => c.code)));
const known = (code: string): boolean => CODES.has(code);

/** A line as it reads, with bold in stars and references in braces, so an assertion shows the structure. */
const flat = (line: AnswerLine): string => line.map((s) => {
  const words = s.pieces.map((p) => (p.t === 'ref' ? `{${p.code}}` : p.x)).join('');
  return s.bold ? `*${words}*` : words;
}).join('');
const shape = (blocks: AnswerBlock[]): string[] => blocks.map((b) => (b.t === 'p' ? `p ${flat(b.line)}` : `ul ${b.items.map(flat).join(' | ')}`));

describe('an answer, drawn', () => {
  it('reads the library’s own answer as sir’s page draws it: an opening line, one bullet per chapter with its reference, and the next step', () => {
    const chapters = ['DA-4', 'FD-1'].map((code) => {
      const book = LAW_BOOKS.find((b) => b.chapters.some((c) => c.code === code));
      const chapter = book?.chapters.find((c) => c.code === code);
      if (book === undefined || chapter === undefined) throw new Error(`no chapter ${code}`);
      return { book, chapter };
    });
    const blocks = answerBlocks(libraryAnswer(chapters), known);
    expect(blocks.map((b) => b.t)).toEqual(['p', 'ul', 'p']);
    const list = blocks[1];
    if (list?.t !== 'ul') throw new Error('no list');
    expect(list.items).toHaveLength(2);
    // Each bullet opens with the chapter's title in bold and ends with its reference.
    expect(list.items.map((item) => item[0]?.bold)).toEqual([true, true]);
    expect(list.items.map((item) => item.flatMap((s) => s.pieces).filter((p) => p.t === 'ref'))).toEqual([
      [{ t: 'ref', code: 'DA-4' }], [{ t: 'ref', code: 'FD-1' }],
    ]);
    expect(referencedCodes(libraryAnswer(chapters), known)).toEqual(['DA-4', 'FD-1']);
  });

  it('groups consecutive bullets into one list, and a paragraph between two runs makes two lists', () => {
    expect(shape(answerBlocks('First.\n- one\n• two\n\nMiddle.\n- three', known))).toEqual([
      'p First.', 'ul one | two', 'p Middle.', 'ul three',
    ]);
  });

  it('references only chapters the library holds; another bracketed code stays as written', () => {
    expect(shape(answerBlocks('See [DA-4] and [ZZ-9], then [CA-13].', known))).toEqual(['p See {DA-4} and [ZZ-9], then {CA-13}.']);
    expect(referencedCodes('See [DA-4], [ZZ-9], [DA-4] and [GI-s2].', known)).toEqual(['DA-4', 'GI-s2']);
  });

  it('draws bold, and a reference inside bold stays a reference', () => {
    expect(shape(answerBlocks('A **registered design [DA-11]** lasts **ten years**.', known))).toEqual([
      'p A *registered design {DA-11}* lasts *ten years*.',
    ]);
  });

  it('skips blank lines and the spaces around a line; nothing at all is no blocks', () => {
    expect(shape(answerBlocks('  \n\n  Only this.  \n\n', known))).toEqual(['p Only this.']);
    expect(answerBlocks('', known)).toEqual([]);
  });
});
