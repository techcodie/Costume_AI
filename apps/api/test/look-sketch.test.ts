/**
 * UPDATE 5 · PROMPT 13h — what a look's sketch is drawn from (D43).
 *
 * The facts are the look's own: its three chosen colours, each null where
 * none was chosen (never a colour made up), and the garments its list names.
 */
import { describe, expect, it } from 'vitest';

import { sketchOf } from '../src/look-sketch.js';

describe('sketchOf', () => {
  it('takes the chosen colours and the garment list, slots first, then accessories', () => {
    expect(sketchOf({
      colors: { primary: '#1B3A5C', secondary: '#c9a35a', accent: null },
      components: { top: ' Kurta ', bottom: 'Churidar', outerwear: null, footwear: '' },
      accessories: ['Dupatta', ' ', 3],
    })).toEqual({ colors: { primary: '#1b3a5c', secondary: '#c9a35a', accent: null }, items: ['Kurta', 'Churidar', 'Dupatta'] });
  });

  it('makes up nothing for a look with no config, or a colour that is not one', () => {
    expect(sketchOf({})).toEqual({ colors: { primary: null, secondary: null, accent: null }, items: [] });
    expect(sketchOf(null)).toEqual({ colors: { primary: null, secondary: null, accent: null }, items: [] });
    expect(sketchOf({ colors: { primary: 'navy', secondary: '#12345', accent: 'url(x)' } }).colors).toEqual({ primary: null, secondary: null, accent: null });
  });
});
