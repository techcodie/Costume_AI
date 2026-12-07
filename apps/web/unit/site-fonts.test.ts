import { describe, expect, it } from 'vitest';

import { FONT_CATEGORIES, FONT_COUNT, HOUSE_FACES, familyOf, fontHref, genericOf, parseReplacements, toggleReplacement } from '../lib/site-fonts';

describe('his catalogue', () => {
  it('counts what it lists, and lists no face twice in one category', () => {
    expect(FONT_COUNT).toBe(FONT_CATEGORIES.reduce((n, c) => n + c.fonts.length, 0));
    expect(FONT_COUNT).toBeGreaterThan(0);
    for (const c of FONT_CATEGORIES) expect(new Set(c.fonts.map(([f]) => f)).size).toBe(c.fonts.length);
  });
  it('the four house faces each carry at least one custom property', () => {
    expect(HOUSE_FACES.map((h) => h.face)).toEqual(['Inter', 'JetBrains Mono', 'Instrument Serif', 'Antonio']);
    for (const h of HOUSE_FACES) expect(h.vars.length).toBeGreaterThan(0);
  });
});

describe('a face’s family and address', () => {
  it('falls back by category, and a monospaced face falls back to monospace wherever it is listed', () => {
    expect(genericOf('Manrope')).toBe('sans-serif');
    expect(genericOf('Playfair Display')).toBe('serif');
    expect(genericOf('Caveat')).toBe('cursive');
    expect(genericOf('Courier Prime')).toBe('monospace');
    expect(familyOf('Fira Code')).toBe("'Fira Code',monospace");
  });
  it('asks Google Fonts for two weights, except a face served in one', () => {
    expect(fontHref('Plus Jakarta Sans')).toBe('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;700&display=swap');
    expect(fontHref('Bebas Neue')).toBe('https://fonts.googleapis.com/css2?family=Bebas+Neue&display=swap');
  });
});

describe('the stored replacements', () => {
  it('keeps only a house face mapped to a catalogue font', () => {
    expect(parseReplacements(JSON.stringify({ Inter: 'Manrope', Antonio: 'Oswald', Arial: 'Manrope', 'JetBrains Mono': 'Comic Sans' }))).toEqual({ Inter: 'Manrope', Antonio: 'Oswald' });
  });
  it('reads anything unreadable as no replacement', () => {
    for (const raw of [null, '', 'not json', '[]', '42', 'null', JSON.stringify({ Inter: 7 })]) expect(parseReplacements(raw)).toEqual({});
  });
  it('picking the chosen face again takes it back off, and other faces stay', () => {
    const one = toggleReplacement({}, 'Inter', 'Manrope');
    expect(one).toEqual({ Inter: 'Manrope' });
    const two = toggleReplacement(one, 'Antonio', 'Oswald');
    expect(two).toEqual({ Inter: 'Manrope', Antonio: 'Oswald' });
    expect(toggleReplacement(two, 'Inter', 'Manrope')).toEqual({ Antonio: 'Oswald' });
    expect(toggleReplacement(two, 'Inter', 'DM Sans')).toEqual({ Inter: 'DM Sans', Antonio: 'Oswald' });
  });
});
