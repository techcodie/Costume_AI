/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE PALETTE GOVERNS `chosen`. IT NEVER TOUCHES `specified`.
 * ═══════════════════════════════════════════════════════════════════════
 *
 * If the script says a red coat, it is a red coat against an all-blue palette.
 * The writer's word is not a suggestion the design overrides.
 *
 * ── WHY THIS IS A FILE AND NOT A CONVENTION ──
 *
 * A palette is the first thing in this system with an aesthetic opinion, and
 * an aesthetic opinion applied to the script's own words is a claim about the
 * script that the script does not make. That is the failure `chosen` was built
 * to end — a decision presented as the writer's — arriving from the other
 * direction, and it would arrive as a helpful-sounding feature: "bring the
 * outliers into the palette".
 *
 * So it is asserted the way Test C is asserted: mechanically, on output
 * surfaces, with a deliberate break that must fail.
 */
import { describe, expect, it } from 'vitest';

import { specifiedAttributes } from '../src/images/attributes.js';

import { attributeBlockFor } from '../src/images/attribute-block.js';
import { conflictsWithPalette, defaultPaletteFrom, type Palette } from '../src/images/palette.js';
import { promptFor } from '../src/images/garment-image.js';
import { wholeCostumePromptFor } from '../src/images/costume-image.js';

/**
 * The attribute phrase a prompt attributes to the SCRIPT.
 *
 * Taken from after "the script specifies" rather than from the whole line,
 * because the item text itself carries the word — `red wool coat` contains
 * "red" whatever the attribute set says. A first version checked the line and
 * its deliberate break did not break anything, which is the failure mode this
 * whole file is about, found in the file about it.
 */
function specifiedPhrase(text: string): string | undefined {
  const line = text.split('\n').find((l) => l.includes('the script specifies'));
  return line?.split('the script specifies')[1]?.trim();
}

/** A coat the SCRIPT says is red, against a palette with no red in it. */
const RED_COAT = 'red wool coat';
const PLAIN_SHIRT = 'plain shirt';

const BLUE_ONLY: Palette = {
  id: 'p1',
  name: 'All Blue',
  colours: [
    { word: 'blue', hex: '#1b3a6b', role: 'key', reason: 'the precinct' },
    { word: 'navy', hex: '#0d1b33', role: 'key', reason: 'night exteriors' },
    { word: 'grey', hex: '#808080', role: 'neutral', reason: 'neutral ground' },
  ],
};

describe('a script colour outside the palette is KEPT', () => {
  it('still reads as specified, in both prompt scopes', () => {
    /*
     * The block is built from `specified` and `chosen` separately, so the
     * assertion is that the SPECIFIED sentence still names red — not that red
     * appears somewhere, which a recoloured prompt could also satisfy by
     * mentioning it in passing.
     */
    const specified = specifiedAttributes(RED_COAT);
    expect(specified.map((a) => a.word), 'the fixture must specify red').toContain('red');

    for (const [label, prompt] of [
      ['per-garment', promptFor(RED_COAT)],
      ['whole-costume', wholeCostumePromptFor([{ item: RED_COAT, layer: 'outer' }])],
    ] as [string, string][]) {
      const phrase = specifiedPhrase(prompt);
      expect(phrase, `${label}: no specified sentence at all`).toBeDefined();
      expect(phrase, `${label}: the script's red was dropped or recoloured`).toContain('red');
      expect(
        phrase,
        `${label}: a palette colour appeared in the phrase attributed to the script`,
      ).not.toContain('blue');
    }
  });

  it('is not moved into the CHOSEN sentence either', () => {
    /*
     * The subtler version of the same failure: keep the word, relabel whose it
     * was. That would be indistinguishable afterwards from the designer having
     * picked red, which is precisely the distinction the two fields exist for.
     */
    const block = attributeBlockFor({
      item: RED_COAT, specified: specifiedAttributes(RED_COAT), chosen: [],
    });
    expect(block).toContain('the script specifies');
    expect(block, 'a garment with no choice claimed one').not.toContain('we have chosen');
  });

  it('FAILS when a palette writes into specified — the break, run', () => {
    /*
     * ── THE DELIBERATE BREAK ──
     *
     * A compensating test nobody has watched fail is not compensating for
     * anything. This constructs what "bring the outliers into the palette"
     * would produce — the script's own attribute set, recoloured to the
     * nearest palette colour — and asserts the check above refuses it.
     */
    const recoloured = specifiedAttributes(RED_COAT).map((a) =>
      (a.kind === 'colour' ? { kind: a.kind, word: 'blue' } : a));
    const block = attributeBlockFor({ item: RED_COAT, specified: recoloured, chosen: [] });
    const phrase = specifiedPhrase(block);
    expect(phrase, 'the recoloured fixture produced no specified sentence').toBeDefined();
    expect(
      phrase?.includes('red'),
      'the recoloured phrase still says red — the break did not break anything, '
      + 'so the assertion above is asleep',
    ).toBe(false);
    expect(phrase, 'and this is what the failure looks like').toContain('blue');
  });
});

describe('the conflict list', () => {
  it('names every script colour outside the palette, and nothing else', () => {
    const garments = [
      { item: RED_COAT },
      { item: 'navy trousers' },
      { item: PLAIN_SHIRT },
      { item: 'burgundy scarf' },
    ];
    const conflicts = conflictsWithPalette(garments, BLUE_ONLY);
    expect(conflicts.map((c) => c.word).sort()).toEqual(['burgundy', 'red']);
    /*
     * AND IT NAMES THE GARMENT. §11.3 says "names the coat", and a first
     * version asserted only which words conflicted plus which items did NOT —
     * so a function returning the right words attached to the wrong items
     * passed it.
     */
    expect(conflicts.find((c) => c.word === 'red')?.item).toBe(RED_COAT);
    expect(conflicts.find((c) => c.word === 'burgundy')?.item).toBe('burgundy scarf');
    expect(
      conflicts.map((c) => c.item),
      'a garment inside the palette was reported as a conflict',
    ).not.toContain('navy trousers');
    expect(
      conflicts.map((c) => c.item),
      'a garment the script says nothing about cannot conflict with anything',
    ).not.toContain(PLAIN_SHIRT);
  });

  it('is empty when the palette covers the script', () => {
    expect(conflictsWithPalette([{ item: 'navy trousers' }], BLUE_ONLY)).toEqual([]);
  });
});

describe('the default palette is the film’s own', () => {
  it('is the script’s most frequent specified colours, with the count as the reason', () => {
    /*
     * It cannot be wrong, because it makes no aesthetic claim — it reports what
     * the writer already wrote. That is what makes it the right default.
     */
    const garments = [
      { item: 'black coat' }, { item: 'black boots' }, { item: 'black belt' },
      { item: 'blue shirt' }, { item: 'blue jeans' },
      { item: 'red scarf' },
      { item: PLAIN_SHIRT },
    ];
    const palette = defaultPaletteFrom(garments, 3);
    expect(palette.map((p) => p.word)).toEqual(['black', 'blue', 'red']);
    expect(palette[0]?.count).toBe(3);
    expect(palette[0]?.reason).toBe('the script specifies this colour on 3 garments');
    expect(palette[2]?.reason, 'the singular case').toBe(
      'the script specifies this colour on 1 garment',
    );
  });

  it('breaks ties alphabetically, so two reads of one script agree', () => {
    /*
     * Not cosmetic. Insertion order is the order garments happened to arrive
     * in, and a palette that reshuffled between two reads of the same script
     * is a palette nobody trusts.
     */
    const garments = [{ item: 'teal hat' }, { item: 'amber coat' }, { item: 'blue shirt' }];
    const first = defaultPaletteFrom(garments, 3).map((p) => p.word);
    const shuffled = defaultPaletteFrom([...garments].reverse(), 3).map((p) => p.word);
    expect(first).toEqual(shuffled);
  });

  it('proposes nothing from a script that specifies no colour', () => {
    // An honest empty rather than a made-up starting point.
    expect(defaultPaletteFrom([{ item: PLAIN_SHIRT }, { item: 'work trousers' }])).toEqual([]);
  });
});
