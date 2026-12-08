import { describe, expect, it } from 'vitest';

import {
  colourwaysOf, fromSaved, gstRate, newDraft, nextId, offers, quote, rupees, sizeLine, textureOf, tintOf, toBody, toolOpen, wordList,
  type Draft, type SavedDesign,
} from '../lib/customize';

describe('rupees and sizes, as his card prints them', () => {
  it('groups rupees the Indian way', () => {
    expect(rupees(2290)).toBe('₹2,290');
    expect(rupees(129000)).toBe('₹1,29,000');
  });
  it('writes the sizes one after another, and nothing when none are listed', () => {
    expect(sizeLine(['S', 'M', 'L', 'XL', 'XXL'])).toBe('S M L XL XXL');
    expect(sizeLine([])).toBeNull();
    expect(sizeLine(null)).toBeNull();
  });
});

describe('GST and the quantity', () => {
  it('is 5% up to ₹2,500 a piece and 18% above', () => {
    expect(gstRate(2500)).toBe(0.05);
    expect(gstRate(2501)).toBe(0.18);
  });
  it('never quotes fewer pieces than the minimum, and rounds the tax to the rupee', () => {
    expect(quote(2290, 1, null)).toEqual({ pieces: 1, subtotal: 2290, gst: 115, rate: 0.05 });
    expect(quote(5290, 2, 6)).toEqual({ pieces: 6, subtotal: 31740, gst: 5713, rate: 0.18 });
    expect(quote(2290, Number.NaN, null).pieces).toBe(1);
  });
});

describe('what a product lets the studio do', () => {
  const polo = { customiseWith: ['Print', 'Colours'] as ('Print' | 'Colours')[] };
  it('opens Garment and Edit always, and the rest only when offered', () => {
    expect(toolOpen(polo, 'garment')).toBe(true);
    expect(toolOpen(polo, 'edit')).toBe(true);
    expect(toolOpen(polo, 'print')).toBe(true);
    expect(toolOpen(polo, 'color')).toBe(true);
    expect(toolOpen(polo, 'emb')).toBe(false);
    expect(toolOpen(polo, 'fabric')).toBe(false);
  });
  it('offers nothing when nobody has listed the options', () => {
    expect(offers({ customiseWith: null }, 'Print')).toBe(false);
    expect(toolOpen({ customiseWith: null }, 'text')).toBe(false);
  });
});

describe('items and drafts', () => {
  const item = (id: number) => ({ id, k: 'art' as const, a: 'star' as const, x: 100, y: 84, s: 1, r: 0, m: 'print' as const });
  it('gives a new item an id no item on either side has', () => {
    expect(nextId({ front: [], back: [] })).toBe(1);
    expect(nextId({ front: [item(1), item(4)], back: [item(7)] })).toBe(8);
  });
  it('a new draft is named after its product, as it comes, tagged with the production chosen on the card', () => {
    expect(newDraft({ id: 'p1', title: 'Mesh football tee' }, 'proj')).toMatchObject({ id: null, name: 'Mesh football tee design', garmentHex: null,
      fabric: null, pattern: null, items: { front: [], back: [] }, madeFor: 'general', projectId: 'proj' });
  });
  it('sends a general design without a character, and a blank scene as none', () => {
    const d: Draft = { ...newDraft({ id: 'p1', title: 'Tee' }, null), characterId: 'c1', scene: '   ', pattern: { k: 'dots', c: '#1b3a5c' } };
    expect(toBody(d)).toMatchObject({ characterId: null, scene: null, pattern: 'dots', patternHex: '#1b3a5c', madeFor: 'general' });
    expect(toBody({ ...d, madeFor: 'character' })).toMatchObject({ characterId: 'c1' });
  });
  it('opens a saved design as it was saved, its print as one pair', () => {
    const s: SavedDesign = { id: 'd1', productId: 'p1', productTitle: 'Tee', name: 'Captain', garmentHex: '#7a1d3d', fabric: 'Wool melton',
      pattern: 'wave', patternHex: '#111111', items: { front: [item(1)], back: [] }, madeFor: 'character', projectId: 'pr', projectTitle: 'X',
      characterId: 'c1', characterName: 'VESNA', scene: 'Sc 12', by: 'A', createdAt: '', updatedAt: '' };
    const d = fromSaved(s, 'p1');
    expect(d).toMatchObject({ id: 'd1', pattern: { k: 'wave', c: '#111111' }, characterId: 'c1', scene: 'Sc 12' });
    // A copy: editing the draft does not edit the saved list it came from.
    d.items.front.push(item(2));
    expect(s.items.front).toHaveLength(1);
  });
});

describe('his drawing rules', () => {
  it('white is the garment as photographed: no tint', () => {
    expect(tintOf('#FFFFFF')).toBeNull();
    expect(tintOf(null)).toBeNull();
    expect(tintOf('#7A1D3D')).toBe('#7a1d3d');
  });
  it('a fabric’s texture follows from its name, and an unknown fabric keeps the photograph', () => {
    expect(textureOf('Brushed fleece')).toBe('fleece');
    expect(textureOf('Denim twill')).toBe('denim');
    expect(textureOf('Linen canvas')).toBe('linen');
    expect(textureOf('Wool melton')).toBe('wool');
    expect(textureOf('Silk organza')).toBeNull();
  });
  it('a product’s colourways follow from its id, whatever its place in the list', () => {
    expect(colourwaysOf('3b1f')).toEqual(colourwaysOf('3b1f'));
    expect(colourwaysOf('a')).toHaveLength(2);
  });
  it('an admin’s comma-separated words become a list, and none is not said', () => {
    expect(wordList(' S, M ,, L ')).toEqual(['S', 'M', 'L']);
    expect(wordList(' , ')).toBeNull();
  });
});
