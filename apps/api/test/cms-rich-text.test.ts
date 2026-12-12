/**
 * FORMATTED TEXT IN SIR'S PAGE SECTIONS (cms/rich.ts, through cms/blocks.ts readBlocks).
 *
 * Pure functions: no database, no server. Pinned:
 *   - a page with no formatting reads back exactly as it did before formatting existed;
 *   - formatting on each of the four long texts is kept, and the plain words are
 *     derived from it (paragraphs and list items one per line), whatever plain
 *     words the client sent;
 *   - the derived words are held to the field's own length;
 *   - each value outside its list is refused by its own sentence: a font, a size,
 *     a colour, a `javascript:` link, an alignment, a key nobody defined, and too
 *     many pieces or paragraphs.
 */
import { describe, expect, it } from 'vitest';

import { readBlocks } from '../src/cms/blocks.js';
import { MAX_RICH_BLOCKS, MAX_RICH_RUNS, richPlain, type RichDoc } from '../src/cms/rich.js';

const DOC: RichDoc = [
  { t: 'h3', runs: [{ text: 'Fittings' }] },
  { t: 'p', align: 'center', runs: [{ text: 'Bring ' }, { text: 'the shoes', b: true, font: 'serif', size: 'lg', color: '#6a4fd0' }, { text: ' you wear on set.' }] },
  { t: 'ul', items: [[{ text: 'Shoes' }], [{ text: 'Belts', i: true, u: true }, { text: ' and ties', href: 'https://example.com/ties' }]] },
  { t: 'ol', items: [[{ text: 'Book', href: '/consult' }], [{ text: 'Write', href: 'mailto:desk@example.com' }], [{ text: 'Return', href: '#contact' }]] },
];
const WORDS = 'Fittings\nBring the shoes you wear on set.\nShoes\nBelts and ties\nBook\nWrite\nReturn';

/** The one text section of a page whose body carries `rich`, read; or the refusal. */
const readText = (rich: unknown, body = 'not these words') => readBlocks([{ t: 'text', h: 'Notes', body, bodyRich: rich }]);
const refusal = (rich: unknown): string => {
  const r = readText(rich);
  return 'error' in r ? r.error : 'accepted';
};
const para = (...runs: unknown[]): unknown[] => [{ t: 'p', runs }];

describe('a page with no formatting', () => {
  it('reads back exactly as before: the same fields, and no formatting keys', () => {
    const page = [
      { t: 'hero', title: 'VESNA', sub: 'Line one\nLine two', img: '', btn: 'Go', link: '/' },
      { t: 'text', h: 'Story', body: 'A paragraph.\nAnother.' },
      { t: 'cards', h: 'Team', items: [{ img: '', tag: 'Lead', title: 'DRAGUTIN MILOSAVLJEVIC', text: 'Cutter.' }] },
      { t: 'faq', h: 'Questions', items: [{ q: 'When?', a: 'Tuesday.' }] },
      { t: 'cta', h: 'Ready?', btn: 'Contact', link: '/about/us#contact' },
    ];
    expect(readBlocks(page)).toEqual({ blocks: page });
  });

  it('reads a null formatting key as no formatting', () => {
    expect(readText(null, 'Plain words.')).toEqual({ blocks: [{ t: 'text', h: 'Notes', body: 'Plain words.' }] });
  });
});

describe('formatting on the four long texts', () => {
  it('keeps the document and derives the words from it, not from the words the client sent', () => {
    expect(richPlain(DOC)).toBe(WORDS);
    expect(readText(DOC)).toEqual({ blocks: [{ t: 'text', h: 'Notes', body: WORDS, bodyRich: DOC }] });
  });

  it('does the same for the hero’s text, a card’s text and an answer', () => {
    const one: RichDoc = [{ t: 'p', runs: [{ text: 'Made ' }, { text: 'to measure', i: true }] }];
    const r = readBlocks([
      { t: 'hero', title: 'T', sub: 'stale', subRich: one, img: '', btn: '', link: '' },
      { t: 'cards', h: '', items: [{ img: '', tag: '', title: 'A', text: 'stale', textRich: one }] },
      { t: 'faq', h: '', items: [{ q: 'Q', a: 'stale', aRich: one }] },
    ]);
    expect(r).toEqual({ blocks: [
      { t: 'hero', title: 'T', sub: 'Made to measure', subRich: one, img: '', btn: '', link: '' },
      { t: 'cards', h: '', items: [{ img: '', tag: '', title: 'A', text: 'Made to measure', textRich: one }] },
      { t: 'faq', h: '', items: [{ q: 'Q', a: 'Made to measure', aRich: one }] },
    ] });
  });

  it('stores a colour code in lower case', () => {
    const r = readText(para({ text: 'x', color: '#AA00FF' }));
    expect(r).toEqual({ blocks: [{ t: 'text', h: 'Notes', body: 'x', bodyRich: [{ t: 'p', runs: [{ text: 'x', color: '#aa00ff' }] }] }] });
  });

  it('holds the derived words to the field’s own length', () => {
    const long = para({ text: 'x'.repeat(2001) });
    const r = readBlocks([{ t: 'hero', title: '', sub: '', subRich: long, img: '', btn: '', link: '' }]);
    expect(r).toEqual({ error: 'The text under a heading is 2,000 characters at most.' });
  });
});

describe('a value outside its list is refused, by its own sentence', () => {
  it('a font that is not one of the editor’s', () => {
    expect(refusal(para({ text: 'x', font: 'Comic Sans MS' }))).toBe('A font is one of the fonts the editor offers.');
  });
  it('a size that is not small, medium, large or extra large', () => {
    expect(refusal(para({ text: 'x', size: '40px' }))).toBe('A text size is small, medium, large or extra large.');
  });
  it('a colour that is not a #rrggbb code, including CSS that would ride along', () => {
    for (const color of ['red', '#abc', 'rgb(1,2,3)', '#aabbcc;background:url(x)']) {
      expect(refusal(para({ text: 'x', color }))).toBe('A text colour is a colour code such as #6a4fd0.');
    }
  });
  it('a javascript: link, a data: link and a protocol-relative link', () => {
    for (const href of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', '//evil.example', '']) {
      expect(refusal(para({ text: 'x', href }))).toBe('A link is an address on this site (starting with /), or an http, mailto or # link.');
    }
  });
  it('an alignment that is not left, centre or right', () => {
    expect(refusal([{ t: 'p', align: 'justify', runs: [] }])).toBe('Text is aligned left, centre or right.');
  });
  it('a key nobody defined, on a piece, a paragraph or a list', () => {
    expect(refusal(para({ text: 'x', style: 'color:red' }))).toBe('Formatted text carries only its words, bold, italic, underline, a font, a size, a colour and a link.');
    expect(refusal([{ t: 'p', runs: [], html: '<b>x</b>' }])).toBe('A paragraph carries only its kind, its alignment and its text.');
    expect(refusal([{ t: 'ul', items: [], align: 'center' }])).toBe('A list carries only its kind and its items.');
  });
  it('a kind of paragraph that is not one, and a document that is not a list', () => {
    expect(refusal([{ t: 'h1', runs: [] }])).toBe('Formatted text is made of paragraphs, subheadings and lists.');
    expect(refusal('<p>x</p>')).toBe('Formatted text is a list of paragraphs, subheadings and lists.');
  });
  it('bold that is anything but true, and words that are not text or carry a line break', () => {
    expect(refusal(para({ text: 'x', b: 1 }))).toBe('Bold, italic and underline are either on or left out.');
    expect(refusal(para({ text: 7 }))).toBe('Formatted text is text.');
    expect(refusal(para({ text: 'one\ntwo' }))).toBe('A new line in formatted text starts a new paragraph.');
  });
  it('more styled pieces than the bound, and more paragraphs and items than the bound', () => {
    const at = Array.from({ length: MAX_RICH_RUNS }, () => ({ text: 'x' }));
    expect(readText([{ t: 'p', runs: at }])).toMatchObject({ blocks: [{ t: 'text', body: 'x'.repeat(MAX_RICH_RUNS) }] });
    expect(refusal([{ t: 'p', runs: [...at, { text: 'x' }] }])).toBe('A text field has 2,000 styled pieces at most.');
    const paras = Array.from({ length: MAX_RICH_BLOCKS }, () => ({ t: 'p', runs: [] }));
    expect(readText(paras)).toMatchObject({ blocks: [{ t: 'text' }] });
    expect(refusal([...paras, { t: 'p', runs: [] }])).toBe('A text field has 200 paragraphs and list items at most.');
    expect(refusal([{ t: 'ul', items: Array.from({ length: MAX_RICH_BLOCKS + 1 }, () => []) }])).toBe('A text field has 200 paragraphs and list items at most.');
  });
});
