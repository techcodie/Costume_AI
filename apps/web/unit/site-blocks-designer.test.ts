/**
 * SIR'S PAGE DESIGNER'S SECTIONS AND LOOK, AS THE SITE READS THEM (0217;
 * lib/site-blocks.ts). The API checks every field; these are what the site does
 * with what it is handed: keep each of the eight sections, drop what it cannot
 * draw, and turn a look into variables only from values it can trust.
 */
import { describe, expect, it } from 'vitest';

import { BLOCK_KINDS, asBlocks, asKind, asTheme, newBlock, themeStyle } from '../lib/site-blocks';

const ID = '11111111-1111-4111-8111-111111111111';

describe('the designer’s sections', () => {
  it('keeps each of the eight as it was saved', () => {
    const saved = [
      { t: 'button', label: 'See the looks', link: '/design-library', align: 'right' },
      { t: 'split', h: 'One story', body: 'A picture and a paragraph.', img: '/api/cms-image/x', btn: 'Read more', link: '/', side: 'left' },
      { t: 'features', h: 'Why', sub: 'Three reasons.', items: [{ icon: '✂', title: 'Plan', text: 'In one place.' }] },
      { t: 'quotes', h: 'Said', items: [{ q: 'Fittings sit in one place.', name: 'VESNA', role: 'Costume designer' }] },
      { t: 'gallery', h: 'Gallery', items: [{ img: '', cap: 'Look one' }] },
      { t: 'spacer', px: 64 },
      { t: 'divider' },
      { t: 'records', h: 'From the library', of: 'merch', ids: [ID] },
    ];
    expect(asBlocks(saved)).toEqual(saved);
  });

  it('drops what it cannot draw rather than drawing it wrongly', () => {
    expect(asBlocks([{ t: 'spacer', px: 4 }, { t: 'spacer', px: '48' }, { t: 'records', h: '', of: 'shop', ids: [] }, { t: 'video', url: 'x' }])).toEqual([]);
  });

  it('reads a button with no alignment as centred, and an image-and-text with no side as picture on the right', () => {
    expect(asBlocks([{ t: 'button', label: 'Go', link: '/' }, { t: 'split', h: '', body: '', img: '', btn: '', link: '' }])).toEqual([
      { t: 'button', label: 'Go', link: '/', align: 'center' },
      { t: 'split', h: '', body: '', img: '', btn: '', link: '', side: 'right' },
    ]);
  });

  it('starts a quote empty: a quote nobody said is not a default', () => {
    const b = newBlock('quotes');
    expect(b.t === 'quotes' ? b.items : null).toEqual([{ q: '', name: '', role: '' }]);
  });

  it('leaves the 7 December editor its own six sections to add', () => {
    expect(BLOCK_KINDS).toEqual(['hero', 'text', 'image', 'cards', 'faq', 'cta']);
  });
});

describe('a page’s look and kind', () => {
  it('keeps colours and a font it can trust, and nothing else', () => {
    expect(asTheme({ accent: '#aa0000', bg: '#fffaf2', font: 'Serif' })).toEqual({ accent: '#aa0000', bg: '#fffaf2', font: 'Serif' });
    expect(asTheme({ accent: 'red', bg: '#fff;background:url(x)', font: 'Comic Sans', shadow: '1px' })).toEqual({});
    expect(asTheme(['#aa0000'])).toEqual({});
  });

  it('becomes the page’s variables, and the page font is the page’s text font', () => {
    expect(themeStyle({ accent: '#aa0000', font: 'Serif' })).toEqual({
      '--pg-ac': '#aa0000', '--pg-font': "Georgia, 'Times New Roman', serif", '--cms-fb': "Georgia, 'Times New Roman', serif",
    });
    expect(themeStyle({})).toEqual({});
  });

  it('reads a kind it does not know as a site page', () => {
    expect(asKind('lookbook')).toBe('lookbook');
    expect(asKind('blog')).toBe('page');
  });
});
