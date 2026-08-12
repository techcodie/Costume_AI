import { describe, expect, it } from 'vitest';
import { slugCustomV1 } from '../../src/rules/slugCustom.js';
import { ctx, line } from './helpers.js';

const recurring = new Map([['THE ALLOTMENT', 2]]);

describe('slug.custom.v1', () => {
  it('matches a recurring bare location line', () => {
    const m = slugCustomV1.test(ctx(line('THE ALLOTMENT'), { textCounts: recurring }));
    expect(m?.slug).toBe('THE ALLOTMENT');
    expect(m?.displayNumber).toBeNull();
  });

  it('rejects the same line when it occurs only once — recurrence is the signal', () => {
    expect(slugCustomV1.test(ctx(line('THE ALLOTMENT'), { textCounts: new Map() }))).toBeNull();
  });

  it('does not require all-caps, so a caseless script still parses', () => {
    const counts = new Map([['चांदनी चौक', 2]]);
    expect(slugCustomV1.test(ctx(line('चांदनी चौक'), { textCounts: counts }))).not.toBeNull();
  });

  it('rejects a line with terminal punctuation', () => {
    const counts = new Map([['THE ALLOTMENT.', 2]]);
    expect(slugCustomV1.test(ctx(line('THE ALLOTMENT.'), { textCounts: counts }))).toBeNull();
  });

  it('requires a blank line above when something precedes it', () => {
    const above = line('The previous paragraph runs on.', { blankBefore: 0 });
    const target = line('THE ALLOTMENT', { blankBefore: 0 });
    const lines = [above, target, line('Action.', { blankBefore: 0 })];
    expect(slugCustomV1.test(ctx(target, { lines, textCounts: recurring }))).toBeNull();
  });

  it('accepts the FIRST line of a document, which can never have a blank above', () => {
    // blankBefore is 0 at index 0 forever. A rule that demands a blank line
    // there silently drops the opening scene of every custom-style document.
    const target = line('THE ALLOTMENT', { blankBefore: 0 });
    const lines = [target, line('Action follows.', { blankBefore: 1 })];
    expect(slugCustomV1.test(ctx(target, { lines, textCounts: recurring }))).not.toBeNull();
  });
});
