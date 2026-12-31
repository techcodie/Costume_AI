import { describe, expect, it } from 'vitest';

import { clothingWords, eraOf, guideAnswer, timesOf } from '../lib/costume-guide';

describe('the built-in costume guide', () => {
  it('counts clothing words, plurals with them, and reads the era and times', () => {
    expect(clothingWords('A sherwani and two sherwanis, one kurta.')).toEqual([{ word: 'kurta', count: 1 }, { word: 'sherwani', count: 2 }]);
    expect(eraOf('NOVEMBER 3, 1991')).toBe('1991');
    expect(eraOf('a plain room')).toBeNull();
    expect(timesOf(['INT. WAR ROOM - NIGHT'])).toEqual(['night']);
  });

  it('answers only from entries the text matches, and only the parts asked for', () => {
    const a = guideAnswer('Palette for this scene', 'A wedding in the monsoon rain.', ['palette']);
    expect(a.names).toEqual(['Wedding sequence', 'Rain and wet scenes']);
    expect(a.palette.length).toBeGreaterThan(0);
    expect(a.garments).toEqual([]);
    // A word inside another word is not a match: "walking" is not a king.
    expect(guideAnswer('q', 'walking and warm', null).names).toEqual([]);
  });
});
