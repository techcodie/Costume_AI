/**
 * THE QUICK SIZE LABEL (lib/quick-size.ts): the character page's shirt rule,
 * one copy. A chest at each threshold lands on the size above it, and no
 * measurement gives no size rather than a default one.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { QUICK_SIZE_RULE, shirtSizeFromChest, sizeRows } from '../lib/quick-size';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('a quick size from a recorded chest', () => {
  it('follows the stated thresholds', () => {
    expect([80, 91.9, 92, 99.9, 100, 107.9, 108, 115.9, 116, 140].map(shirtSizeFromChest))
      .toEqual(['S', 'S', 'M', 'M', 'L', 'L', 'XL', 'XL', 'XXL', 'XXL']);
    for (const n of ['92', '100', '108', '116']) expect(QUICK_SIZE_RULE).toContain(n);
  });

  it('gives no size without a measurement, never a default', () => {
    expect(shirtSizeFromChest(null)).toBeNull();
    expect(shirtSizeFromChest(0)).toBeNull();
    expect(shirtSizeFromChest(Number.NaN)).toBeNull();
  });

  it('is the only copy: the character page calls it rather than spelling the thresholds', () => {
    const tabs = readFileSync(path.join(WEB, 'components/pc/CharacterTabs.tsx'), 'utf8');
    expect(tabs).toContain('shirtSizeFromChest(');
    expect(tabs).not.toMatch(/chest < 92/);
  });
});

describe('the workspace sizes rows', () => {
  it('joins the cast to measurements by character id, never by name', () => {
    const rows = sizeRows(
      [
        { id: 'c-1', name: 'VESNA', normalized: 'VESNA' },
        { id: 'c-2', name: 'DRAGUTIN MILOSAVLJEVIC', normalized: 'DRAGUTIN MILOSAVLJEVIC' },
        { id: 'c-3', name: 'SERGEI', normalized: 'SERGEI' },
        { id: null, name: 'PETYA', normalized: 'PETYA' },
        { id: 'c-5', name: 'OSIPOV', normalized: 'OSIPOV' },
      ],
      [
        // Listed in a different order from the cast: the join is by id.
        { id: 'c-3', measured: true, chestCm: null },
        { id: 'c-2', measured: true, chestCm: 104 },
        { id: 'c-1', measured: false, chestCm: 88 },
      ],
    );
    expect(rows.map((r) => [r.key, r.state, r.size, r.chestCm])).toEqual([
      ['VESNA', 'unmeasured', null, null],
      ['DRAGUTIN MILOSAVLJEVIC', 'sized', 'L', 104],
      ['SERGEI', 'no-chest', null, null],
      ['PETYA', 'off-roster', null, null],
      ['OSIPOV', 'unmeasured', null, null],
    ]);
  });
});
