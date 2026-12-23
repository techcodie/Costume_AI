/**
 * THE MERCHANDISE CUSTOMISER'S OWN `?design=` CHANGES ARE NEVER READ AS
 * SOMEBODY ELSE'S (lib/design-url-intents.ts).
 *
 * Found by the full browser suite: "New design" and then "Save design" put two
 * `router.replace` calls in flight. The older one landed last, the page read it
 * as an outside change, and reset to blank although the design was saved.
 */
import { describe, expect, it } from 'vitest';

import { designUrlArrived } from '../lib/design-url-intents';

describe('designUrlArrived', () => {
  it('a superseded change of the page\'s own landing late is the page\'s, not a reason to reset', () => {
    // "New design" asked for no design, then a save asked for B.
    const first = designUrlArrived([null, 'B'], null);
    expect(first).toEqual({ kind: 'ours', pending: ['B'] });
    const second = designUrlArrived(first.pending, 'B');
    expect(second).toEqual({ kind: 'ours', pending: [] });
  });

  it('when the router skips straight to the newest change, the older one is done too', () => {
    expect(designUrlArrived([null, 'B'], 'B')).toEqual({ kind: 'ours', pending: [] });
  });

  it('a change the page did not ask for is followed, and drops what was still in flight', () => {
    expect(designUrlArrived([null, 'B'], 'C')).toEqual({ kind: 'theirs', pending: [] });
    expect(designUrlArrived([], 'C')).toEqual({ kind: 'theirs', pending: [] });
    expect(designUrlArrived([], null)).toEqual({ kind: 'theirs', pending: [] });
  });

  it('a change asked for twice matches its first asking, so the changes after it still count as the page\'s', () => {
    // B, then New, then B again, landing in order: each is the page's own.
    const a = designUrlArrived(['B', null, 'B'], 'B');
    expect(a).toEqual({ kind: 'ours', pending: [null, 'B'] });
    const b = designUrlArrived(a.pending, null);
    expect(b).toEqual({ kind: 'ours', pending: ['B'] });
    expect(designUrlArrived(b.pending, 'B')).toEqual({ kind: 'ours', pending: [] });
  });
});
