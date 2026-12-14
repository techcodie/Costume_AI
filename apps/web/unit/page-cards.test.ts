/**
 * SIR'S PROFILE CARDS, THE DESIGN AS A PAGE APPLIES IT (lib/page-cards.ts).
 *
 * Pinned:
 *   - a key the design does not have adds no property and no attribute, so
 *     that part of the card stays the page's own; an empty design adds
 *     nothing but the page's name;
 *   - a design read back keeps only what 0216 would keep: a colour that is
 *     not #rrggbb, a size outside his sliders, a font or part that is not
 *     offered are left out, never guessed;
 *   - the parts offered are each page's own;
 *   - his Sections (0218): the order is the stored one with every band it
 *     leaves out after it, a section of yours is named by a minted id that a
 *     rename does not touch, moving stops at either end, a drag lands just
 *     before or after its target, Hide then Show leaves nothing behind, Reset
 *     section and Delete section take only that band's entries, and only a
 *     change the page would draw counts as one (a rename alone does not);
 *   - {title}, {price}, {city} and {seller} fill in the card's own details,
 *     and any other {word} is left as typed.
 */
import { describe, expect, it } from 'vitest';

import {
  addSection, asDesign, asSections, CARD_BANDS, CARD_PARTS, deleteSection, designAttrs, editBlocks, fillTokens, mintSectionId, moveBand, placeBand,
  renameBand, resetBand, resolveSections, styleBand, toggleBand, type CardSections,
} from '../lib/page-cards';

describe('a page card design', () => {
  it('adds one property and one attribute per key it has, and nothing for the keys it does not', () => {
    expect(designAttrs('shop', {})).toEqual({ style: {}, data: { 'data-pcd': 'shop' } });
    const a = designAttrs('fl', { bg: '#fff4e6', rad: 12, tf: 'Georgia', hide: ['stats', 'poster'] });
    expect(a.style).toEqual({ '--pcd-bg': '#fff4e6', '--pcd-rad': '12px', '--pcd-tf': 'Georgia, serif' });
    expect(a.data).toEqual({ 'data-pcd': 'fl', 'data-pcd-bg': '', 'data-pcd-rad': '', 'data-pcd-tf': '', 'data-pcd-hide': 'stats poster' });
  });

  it('reads back only what the database would keep', () => {
    expect(asDesign('shop', null)).toBeNull();
    expect(asDesign('shop', ['bg'])).toBeNull();
    expect(asDesign('shop', {
      bg: 'red', tc: '#000000;background:url(x)', btn: '#6a4fd0', rad: 41, ts: 20, w: 300, fit: 'stretch', tf: 'Comic Sans', hide: ['maker', 'stats', 3],
    })).toEqual({ btn: '#6a4fd0', ts: 20, hide: ['maker'] });
  });

  it('offers each page its own parts', () => {
    expect(CARD_PARTS.shop.map(([k]) => k)).toContain('maker');
    expect(CARD_PARTS.fl.map(([k]) => k)).not.toContain('maker');
    expect(CARD_PARTS.merch).toEqual(CARD_PARTS.ds);
  });
});

describe("a card's sections", () => {
  const SHOP = ['photo', 'title', 'mtm', 'seller', 'price'];

  it('draws the stored order first, then every band it leaves out, in the card\'s own order', () => {
    expect(resolveSections('shop', undefined).ids).toEqual(SHOP);
    expect(resolveSections('shop', { order: ['price', 'title'] }).ids).toEqual(['price', 'title', 'photo', 'mtm', 'seller']);
    expect(CARD_BANDS.merch).toEqual(CARD_BANDS.ds);
  });

  it('counts only what the page would draw differently as a change', () => {
    expect(resolveSections('shop', undefined).changed).toBe(false);
    expect(resolveSections('shop', { order: SHOP, names: { title: 'Name' }, hide: { mtm: false }, st: { title: { bg: null } } }).changed).toBe(false);
    expect(resolveSections('shop', { order: ['title', 'photo'] }).changed).toBe(true);
    expect(resolveSections('shop', { hide: { mtm: true } }).changed).toBe(true);
    expect(resolveSections('shop', { st: { title: { pt: 0 } } }).changed).toBe(true);
    expect(resolveSections('shop', addSection('shop', {}, 'Note', 'price', 'text', 'xabcd1234').sec).changed).toBe(true);
  });

  it('names a new section by a minted id, and a rename leaves the id where it was', () => {
    const id = mintSectionId();
    expect(id).toMatch(/^x[a-z0-9]{8}$/);
    expect(mintSectionId()).not.toBe(id);
    const { sec } = addSection('shop', {}, '  Fitting note ', 'title', 'tags', id);
    expect(sec.order).toEqual(['photo', 'title', id, 'mtm', 'seller', 'price']);
    expect(sec.custom).toEqual([{ id, name: 'Fitting note', blocks: [{ t: 'tags', v: 'Tag one, Tag two' }] }]);
    const renamed = renameBand('shop', sec, id, 'Fitting notes for VESNA');
    expect(renamed.custom?.[0]?.id).toBe(id);
    expect(renamed.custom?.[0]?.name).toBe('Fitting notes for VESNA');
    expect(resolveSections('shop', renamed).ids).toEqual(resolveSections('shop', sec).ids);
    expect(addSection('shop', {}, '   ', 'price', 'hr', 'xabcd1234').sec.custom?.[0]?.name).toBe('New section');
  });

  it('a card band renamed to nothing has its own name again', () => {
    const named = renameBand('shop', {}, 'seller', 'Who makes it');
    expect(resolveSections('shop', named).label('seller')).toBe('Who makes it');
    expect(resolveSections('shop', renameBand('shop', named, 'seller', '  ')).label('seller')).toBe('Seller and location');
    expect(renameBand('shop', {}, 'stats', 'Nope')).toEqual({});
  });

  it('moves one place, and no further than either end', () => {
    expect(moveBand('shop', {}, 'title', -1).order).toEqual(['title', 'photo', 'mtm', 'seller', 'price']);
    expect(moveBand('shop', {}, 'photo', -1).order).toEqual(SHOP);
    expect(moveBand('shop', {}, 'price', 1).order).toEqual(SHOP);
  });

  it('a drag lands just before or just after its target', () => {
    expect(placeBand('shop', {}, 'price', 'title', false).order).toEqual(['photo', 'price', 'title', 'mtm', 'seller']);
    expect(placeBand('shop', {}, 'photo', 'seller', true).order).toEqual(['title', 'mtm', 'seller', 'photo', 'price']);
    expect(placeBand('shop', {}, 'photo', 'photo', true).order).toEqual(SHOP);
  });

  it('Hide then Show leaves no entry behind', () => {
    const hidden = toggleBand({}, 'mtm');
    expect(hidden.hide).toEqual({ mtm: true });
    expect(toggleBand(hidden, 'mtm').hide).toEqual({});
  });

  it('None clears a background and keeps the rest of the look', () => {
    const s = styleBand(styleBand({}, 'title', { bg: '#fff1d6', rad: 8 }), 'title', { pt: 12 });
    expect(s.st).toEqual({ title: { bg: '#fff1d6', rad: 8, pt: 12 } });
    expect(styleBand(s, 'title', { bg: null }).st).toEqual({ title: { rad: 8, pt: 12 } });
  });

  it('Reset section and Delete section take only that band\'s entries', () => {
    const { sec, id } = addSection('shop', { names: { title: 'Name', seller: 'Maker' }, hide: { mtm: true }, st: { title: { rad: 4 } } }, 'Note', 'title', 'text', 'xabcd1234');
    const withLook: CardSections = styleBand(toggleBand(sec, id), id, { bg: '#eeeeee' });
    const reset = resetBand(withLook, 'title');
    expect(reset.names).toEqual({ seller: 'Maker' });
    expect(reset.hide).toEqual({ mtm: true, [id]: true });
    expect(reset.st).toEqual({ [id]: { bg: '#eeeeee' } });
    const gone = deleteSection(withLook, id);
    expect(gone.custom).toEqual([]);
    expect(gone.order).not.toContain(id);
    expect(gone.hide).toEqual({ mtm: true });
    expect(gone.st).toEqual({ title: { rad: 4 } });
  });

  it('changes the things inside one section only', () => {
    const a = addSection('shop', {}, 'One', 'price', 'text', 'xaaaa1111');
    const b = addSection('shop', a.sec, 'Two', 'price', 'hr', 'xbbbb2222');
    const next = editBlocks(b.sec, 'xbbbb2222', (blocks) => [...blocks, { t: 'sp', h: 20 }]);
    expect(next.custom?.map((c) => c.blocks.map((x) => x.t))).toEqual([['text'], ['hr', 'sp']]);
  });

  it('reads back only what 0218 would keep', () => {
    expect(asSections('shop', 'nope')).toBeNull();
    expect(asSections('shop', {
      order: ['photo', 'stats', 'photo', 'xgood1234', 'xnot_here'],
      names: { title: 'Name', stats: 'No', price: '  ' },
      hide: { mtm: true, seller: 'yes' },
      st: { title: { bg: 'red', rad: 12, pt: 50 }, nowhere: { rad: 1 } },
      custom: [
        { id: 'xgood1234', name: 'Kept', blocks: [{ t: 'text', v: 'Hi {title}', sz: 99 }, { t: 'video' }, { t: 'img', img: 'https://elsewhere.example/p.png', h: 100 }] },
        { id: 'From a name', name: 'Dropped', blocks: [] },
      ],
    })).toEqual({
      custom: [{ id: 'xgood1234', name: 'Kept', blocks: [{ t: 'text', v: 'Hi {title}' }, { t: 'img', h: 100 }] }],
      order: ['photo', 'xgood1234'],
      names: { title: 'Name' },
      hide: { mtm: true },
      st: { title: { rad: 12 } },
    });
    expect(asDesign('fl', { sec: { hide: { actions: true } } })).toEqual({ sec: { hide: { actions: true } } });
  });

  it('fills in the card\'s own details, and leaves any other {word} as typed', () => {
    const tok = { title: 'Pleat study', price: '₹2,400', city: '', seller: 'DRAGUTIN MILOSAVLJEVIC' };
    expect(fillTokens('{title} by {seller}{city} for {price}', tok)).toBe('Pleat study by DRAGUTIN MILOSAVLJEVIC for ₹2,400');
    expect(fillTokens('{size} and {constructor}', tok)).toBe('{size} and {constructor}');
  });
});
