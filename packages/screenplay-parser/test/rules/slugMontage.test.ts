import { describe, expect, it } from 'vitest';
import { slugMontageV1 } from '../../src/rules/slugMontage.js';
import { matchNonSplitter } from '../../src/rules/nonSplitters.js';
import { parseHeading } from '../../src/heading.js';
import { ctx, line } from './helpers.js';

/**
 * The pair in this file is the whole point of it. Bare MONTAGE and titled
 * MONTAGE behave in OPPOSITE ways, and the two behaviours look close enough
 * that a later reader will be tempted to collapse them into one. Both are
 * pinned here, in one file, so that collapsing either breaks a test that says
 * why.
 */
describe('MONTAGE: the marker and the heading are not the same thing', () => {
  it('bare MONTAGE is a NON-SPLITTER — a marker inside a scene', () => {
    expect(matchNonSplitter('MONTAGE')).not.toBeNull();
    expect(slugMontageV1.test(ctx(line('MONTAGE')))).toBeNull();
  });

  it('END MONTAGE and END OF MONTAGE are also markers, not boundaries', () => {
    expect(matchNonSplitter('END MONTAGE')).not.toBeNull();
    expect(matchNonSplitter('END OF MONTAGE')).not.toBeNull();
  });

  it('titled MONTAGE - <TITLE> IS a boundary', () => {
    expect(matchNonSplitter('MONTAGE - THE LONG WINTER')).toBeNull();
    expect(slugMontageV1.test(ctx(line('MONTAGE - THE LONG WINTER')))?.slug).toBe(
      'MONTAGE - THE LONG WINTER',
    );
  });

  it('the keyword is NOT the location — the title is', () => {
    // A breakdown lists the location the crew travels to. "MONTAGE" is not a
    // place, and putting it in the location column makes the schedule wrong.
    const parsed = parseHeading('MONTAGE - THE LONG WINTER');
    expect(parsed.locationParts).toEqual(['THE LONG WINTER']);
    expect(parsed.intExt).toBeNull();
    expect(parsed.timeOfDayRaw).toBeNull();
  });

  it('SERIES OF SHOTS behaves identically in both directions', () => {
    expect(matchNonSplitter('SERIES OF SHOTS')).not.toBeNull();
    expect(slugMontageV1.test(ctx(line('SERIES OF SHOTS - THE CROSSING')))).not.toBeNull();
    expect(parseHeading('SERIES OF SHOTS - THE CROSSING').locationParts).toEqual(['THE CROSSING']);
  });

  it('runs under every header style, since a montage is a scene in all of them', () => {
    expect(slugMontageV1.alwaysRuns).toBe(true);
  });
});
