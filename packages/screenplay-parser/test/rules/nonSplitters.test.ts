import { describe, expect, it } from 'vitest';
import { matchNonSplitter } from '../../src/rules/nonSplitters.js';

describe('non-splitters', () => {
  it.each([
    'BACK TO SCENE', 'END MONTAGE', 'FLASHBACK', 'BACK TO PRESENT',
    'LATER', 'MOMENTS LATER', 'SAME', 'CONTINUED', 'CUT TO', 'THE END',
  ])('treats %s as a non-splitter', (text) => {
    expect(matchNonSplitter(text)).not.toBeNull();
  });

  it('lets FLASHBACK yield when it is part of a real heading', () => {
    // Bare FLASHBACK is a marker; attached to a slugline it is a scene.
    expect(matchNonSplitter('FLASHBACK')).not.toBeNull();
    expect(matchNonSplitter('INT. KITCHEN - DAY (FLASHBACK)')).toBeNull();
  });

  it('lets MONTAGE yield when it is titled', () => {
    expect(matchNonSplitter('MONTAGE')).not.toBeNull();
    expect(matchNonSplitter('MONTAGE - THE LONG WINTER')).toBeNull();
  });

  it('wins over the complete heading trailing INTERCUT WITH:, and captures it', () => {
    const m = matchNonSplitter('INTERCUT WITH: INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT');
    expect(m).not.toBeNull();
    expect(m?.trailingHeading).toBe('INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT');
  });

  it('tolerates a trailing colon on a bare marker', () => {
    expect(matchNonSplitter('CONTINUED:')).not.toBeNull();
  });

  it('does not claim an ordinary heading', () => {
    expect(matchNonSplitter('INT. WAR ROOM - NIGHT')).toBeNull();
  });
});
