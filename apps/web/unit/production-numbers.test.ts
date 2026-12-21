/**
 * THE WORKSPACE'S PRODUCTION NUMBERS (lib/production-numbers.ts).
 *
 * Costumes, changes and garments are counted from the derived spans; scenes
 * and pages are read from the summary as they are. A change is a costume
 * after a character's first, counted per character identity — so one
 * character's two spellings are one wearer — and a conditional garment is not
 * a garment to buy.
 */
import { describe, expect, it } from 'vitest';

import { costumeNumbers, productionFactsFrom, type CountedCostume } from '../lib/production-numbers';
import type { ProductionSummary } from '../lib/api';

function costume(character: string, garments: boolean[], described = true): CountedCostume {
  return {
    character,
    lookStatus: described ? 'ok' : null,
    garments: garments.map((contingent) => ({ contingent })),
  };
}

describe('costume numbers', () => {
  it('counts changes per character, not per costume', () => {
    const n = costumeNumbers([
      costume('VESNA', [false, false]),
      costume('VESNA', [false]),
      costume('VESNA', []),
      costume('DRAGUTIN MILOSAVLJEVIC', [false, true]),
      costume('SERGEI', [], false),
    ]);
    expect(n).toEqual({ costumes: 5, changes: 2, garments: 4, described: 4 });
  });

  it('reads one character under two cue spellings as one wearer', () => {
    const n = costumeNumbers([costume('VESNA', []), costume("VESNA (CONT'D)", [])]);
    expect(n.changes).toBe(1);
  });

  it('leaves conditional garments out and says nothing for an empty draft', () => {
    expect(costumeNumbers([costume('PETYA', [true, true])]).garments).toBe(0);
    expect(costumeNumbers([])).toEqual({ costumes: 0, changes: 0, garments: 0, described: 0 });
  });
});

describe('production facts', () => {
  it('takes the scenes in the breakdown now and the document page count, as the summary states them', () => {
    const summary = {
      scenes: { total: 117, omitted: 2 },
      breakdown: { source: 'edited', operations: 3, merged: 0, added: 1, approved: 0, conflicts: 0 },
      pages: { physical: 120, printed: null },
    } as Pick<ProductionSummary, 'scenes' | 'breakdown' | 'pages'>;
    expect(productionFactsFrom(summary)).toEqual({ scenes: 117, omitted: 2, added: 1, pages: 120 });
  });

  it('keeps an unknown page count unknown', () => {
    const summary = {
      scenes: { total: 4, omitted: 0 },
      breakdown: { source: 'parse', operations: 0, merged: 0, added: 0, approved: 0, conflicts: 0 },
      pages: { physical: null, printed: null },
    } as Pick<ProductionSummary, 'scenes' | 'breakdown' | 'pages'>;
    expect(productionFactsFrom(summary).pages).toBeNull();
  });
});
