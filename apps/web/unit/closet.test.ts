import { describe, expect, it } from 'vitest';

import { averageColour, firstPlaces, shapeOf, slotLabel, type Piece } from '../lib/closet';

const piece = (id: string, group: string | null, type: string | null, category: string | null = null): Piece =>
  ({ id, title: id, brand: null, year: null, category, group, type, colour: null, occasions: [], imageUrl: null, createdAt: null, createdBy: 'A' });

describe('closet', () => {
  it('names a slot', () => {
    expect(slotLabel('d:Sat')).toBe('Saturday');
    expect(slotLabel('o:Wedding day')).toBe('Wedding day');
  });

  it('draws a piece from its type, or from an earlier category', () => {
    expect(shapeOf(piece('a', 'Fashion Couture', 'Sherwani'))).toBe('jacket');
    expect(shapeOf(piece('b', 'Jewellery', 'Kundan'))).toBe('jewel');
    expect(shapeOf(piece('c', 'Footwear & headwear', 'Turban'))).toBe('hat');
    expect(shapeOf(piece('d', null, null, 'bottom'))).toBe('trs');
  });

  it('sets accessories apart from the outfit on an empty board', () => {
    const places = firstPlaces([piece('a', 'Fashion Ethnic', 'Kurta'), piece('b', 'Jewellery', 'Kundan')]);
    expect(places.map((p) => [p.itemId, p.x, p.scale])).toEqual([['a', 24, 110], ['b', 340, 80]]);
  });

  it('reads a photo colour, ignoring the backdrop', () => {
    expect(averageColour([255, 255, 255, 255, 10, 20, 30, 255, 30, 40, 50, 255, 9, 9, 9, 0])).toBe('#141e28');
    expect(averageColour([255, 255, 255, 255])).toBeNull();
  });
});
