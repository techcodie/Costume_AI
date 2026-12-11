/**
 * A TIME OF DAY WITH A QUALIFIER — `LATE NIGHT`, `EARLY MORNING`,
 * `LATE AFTERNOON`, `EARLY EVENING`. See `SELF_RESOLVING` in src/heading.ts.
 *
 * Found by a 60-scene stress script on 11 Dec 2026: a heading ending
 * `- LATE NIGHT` had no time of day at all, and LATE NIGHT was filed as a
 * sub-location — a place on the breakdown's location column, the column a
 * crew travels by. No corpus fixture uses a qualified time, which is why the
 * corpus stayed green through it.
 */
import { describe, expect, it } from 'vitest';

import { parseHeading } from '../src/heading.js';
import { parseScreenplay } from '../src/index.js';

const CASES = [
  ['LATE NIGHT', 'NIGHT'],
  ['EARLY MORNING', 'MORNING'],
  ['LATE AFTERNOON', 'AFTERNOON'],
  ['EARLY EVENING', 'EVENING'],
] as const;

describe('a qualified time of day', () => {
  for (const [printed, resolved] of CASES) {
    it(`${printed} is the time of day (${resolved}), not part of the location`, () => {
      const heading = parseHeading(`INT. VESNA'S APARTMENT - KITCHEN - ${printed}`);
      expect(heading.timeOfDayRaw).toBe(printed);
      expect(heading.time).toEqual({ kind: 'absolute', value: resolved });
      expect(heading.locationParts).toEqual(["VESNA'S APARTMENT", 'KITCHEN']);
    });
  }

  it('reaches the scene: the printed words kept, the plain time resolved', async () => {
    const result = await parseScreenplay(new TextEncoder().encode([
      "INT. VESNA'S APARTMENT - KITCHEN - LATE NIGHT", '',
      'Rain on the glass.', '',
      '                      VESNA', '          Nobody sleeps tonight.', '', '',
      'EXT. HARBOUR - EARLY MORNING', '',
      'Gulls over the water.', '',
      '                      DRAGUTIN MILOSAVLJEVIC', '          The boat is late.', '',
    ].join('\n')));
    const [first, second] = result.scenes;
    expect(result.scenes).toHaveLength(2);
    expect(first?.timeOfDayRaw).toBe('LATE NIGHT');
    expect(first?.timeOfDay).toBe('NIGHT');
    expect(first?.locationParts).toEqual(["VESNA'S APARTMENT", 'KITCHEN']);
    expect(second?.timeOfDayRaw).toBe('EARLY MORNING');
    expect(second?.timeOfDay).toBe('MORNING');
  });

  it('an unqualified LATE is still not a time', () => {
    // `LATER` is a marker that cannot be resolved; `LATE` alone is no time at all.
    const heading = parseHeading('INT. VESNA\'S APARTMENT - LATE');
    expect(heading.time).toBeNull();
  });
});
