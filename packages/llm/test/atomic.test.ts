/**
 * ONE ENTRY, ONE LABEL, AND WHAT A GRID CAN COUNT.
 *
 * The composed grid made completeness structural — sixteen listed, sixteen
 * cells, sixteen images — and 12.7% of entries are not one garment. A cell
 * headed "purse or clutch" either draws two bags or draws an incoherent one,
 * and either way the guarantee stops meaning what it says.
 *
 * These assert the rule against the shapes the real corpus actually contains,
 * including the two it deliberately refuses to split.
 */
import { describe, expect, it } from 'vitest';

import { atomicEntry, isAtomic } from '../src/atomic.js';
import { aggregationKey } from '../src/look.js';

describe('what a grid can draw from an entry', () => {
  it('leaves an ordinary garment alone', () => {
    const a = atomicEntry('wool overcoat');
    expect(a.kind).toBe('single');
    expect(a.units).toEqual(['wool overcoat']);
    // The label is the designer's and is never rewritten.
    expect(a.label).toBe('wool overcoat');
  });

  it('draws a disjunction as ONE garment, not two', () => {
    /*
     * "purse or clutch" is one bag whose identity is undecided. Two cells
     * would put a garment in the wardrobe nobody said exists — and the
     * completeness count would then be counting an invention.
     */
    const a = atomicEntry('purse or clutch');
    expect(a.kind).toBe('disjunction');
    expect(a.units).toEqual(['purse']);
    // The alternatives survive, so a screen can offer the choice.
    expect(a.alternatives).toEqual(['purse', 'clutch']);
  });

  it('treats a slash as an alternation, because the data uses both', () => {
    expect(atomicEntry('cap/hat').units).toEqual(['cap']);
  });

  it('expands a collective, without naming garments nobody wrote', () => {
    /*
     * "sweat clothes" is several garments we cannot name. Two placeholder
     * cells carrying the label is honest; "sweatshirt + sweatpants" is an
     * invention.
     */
    const a = atomicEntry('sweat clothes');
    expect(a.kind).toBe('collective');
    expect(a.units).toHaveLength(2);
    for (const u of a.units) expect(u).toContain('sweat clothes');
  });

  it('gives a hedge NO units, and does not guess a garment out of it', () => {
    const a = atomicEntry('furnace manual or tools?');
    expect(a.kind).toBe('hedge');
    expect(a.units).toEqual([]);
  });

  it('gives a non-garment no units', () => {
    expect(atomicEntry('bedroom blankets').kind).toBe('not-clothing');
    expect(atomicEntry('bath towel').units).toEqual([]);
  });

  it('lets the extraction’s OWN label outrank anything inferred', () => {
    // A label the breakdown wrote is not a classification we made.
    const a = atomicEntry('wool overcoat', { categoryLabelled: true });
    expect(a.kind).toBe('not-clothing');
    expect(a.units).toEqual([]);
  });

  it('does NOT split on "and", because that scored zero on real data', () => {
    /*
     * ── THE RULE THAT WAS REMOVED, AND STAYS REMOVED ──
     *
     * An `and` split looks obviously right and produced 2 matches with 0
     * correct units against the corpus: "coat of dust and snow crust" became
     * "coat of dust" and "snow crust". Both are prose containing "and", not
     * two garments — so the rule manufactured exactly the invention the grid
     * removes.
     */
    const a = atomicEntry('coat of dust and snow crust');
    expect(a.units).toEqual(['coat of dust and snow crust']);
    expect(a.kind).toBe('single');
  });

  it('never invents a unit, for any shape', () => {
    // A unit that is not in the label is a garment nobody wrote down.
    for (const label of [
      'purse or clutch', 'sweat clothes', 'cap/hat', 'wool overcoat',
      'tights or leggings', 'leather or denim jacket',
    ]) {
      for (const unit of atomicEntry(label).units) {
        const core = unit.replace(/\s*\(\d+ of \d+\)$/, '');
        expect(label.toLowerCase(), `"${unit}" is not in "${label}"`)
          .toContain(core.toLowerCase());
      }
    }
  });

  it('tells an ATTRIBUTE alternation from a GARMENT one', () => {
    /*
     * ── TWO SHAPES THAT LOOK IDENTICAL ──
     *
     * "purse or clutch" is two garments; the first is right. "leather or denim
     * jacket" is one jacket whose material is undecided, and taking the first
     * alternative gives `leather` — not a thing a cell can draw.
     *
     * The unit rule and `aggregationKey` disagreed about this: the key
     * resolved `jacket` while the unit resolved `leather`. They now call one
     * function, and this asserts they agree.
     */
    const garment = atomicEntry('purse or clutch');
    expect(garment.kind).toBe('disjunction');
    expect(garment.units).toEqual(['purse']);

    const attribute = atomicEntry('leather or denim jacket');
    expect(attribute.kind).toBe('attribute-disjunction');
    // The GARMENT alone — "denim jacket" would assert a material nobody chose.
    expect(attribute.units).toEqual(['jacket']);
    // And the unmade choice is kept, because that is what `chosen` is for.
    expect(attribute.undecided).toEqual(['leather', 'denim']);
  });

  it('agrees with aggregationKey about which garment an alternation names', () => {
    // One implementation, two callers. They drifted once; this is the guard.
    for (const label of [
      'purse or clutch', 'leather or denim jacket', 'coat or jacket',
      'tights or leggings', 'wool or cashmere scarf',
    ]) {
      const unit = atomicEntry(label).units[0] ?? '';
      expect(
        aggregationKey(unit),
        `"${label}": the unit is "${unit}" but the key says `
        + `"${aggregationKey(label)}" — the two have drifted apart again`,
      ).toBe(aggregationKey(label));
    }
  });

  it('isAtomic is true only for a single garment', () => {
    expect(isAtomic('wool overcoat')).toBe(true);
    expect(isAtomic('purse or clutch')).toBe(false);
    expect(isAtomic('sweat clothes')).toBe(false);
    expect(isAtomic('robe?')).toBe(false);
  });
});
