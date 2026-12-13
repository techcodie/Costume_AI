/**
 * CLOSE CALL (lib/close-call.ts). A series script showed a close call over a
 * breakdown that was right: custom had matched about four times as many lines
 * as the chosen style, and had been REJECTED by a gate — and a rejected style
 * is not a runner-up. The numbers below are invented to that shape.
 */
import { describe, expect, it } from 'vitest';

import { closeCall } from '../lib/close-call';

describe('closeCall', () => {
  it('ignores a style a gate rejected, however many lines it matched', () => {
    expect(closeCall({
      style: 'scene_keyword',
      candidateCounts: { intext: 0, numbered: 0, scene_keyword: 48, custom: 190, none: 0 },
      gates: { run: ['relative', 'dialogue', 'density'], rejections: [{ style: 'custom', by: 'relative' }] },
    })).toBeNull();
  });

  it('still calls a near miss between two styles that both survived', () => {
    // The real 124-page shape: intext chosen on precedence, custom 88 against 84.
    expect(closeCall({
      style: 'intext',
      candidateCounts: { intext: 84, custom: 88 },
      gates: { run: ['relative'], rejections: [] },
    })).toEqual({ chosen: ['intext', 84], runnerUp: ['custom', 88] });
  });

  it('looks past a rejected style to the best one that survived', () => {
    expect(closeCall({
      style: 'intext',
      candidateCounts: { intext: 50, custom: 300, numbered: 47 },
      gates: { rejections: [{ style: 'custom', by: 'density' }] },
    })).toEqual({ chosen: ['intext', 50], runnerUp: ['numbered', 47] });
  });

  it('treats a profile with no gates recorded as having no rejections', () => {
    // Scripts parsed before the gates were stored, and the e2e seed: 2 against 2.
    expect(closeCall({ style: 'intext', candidateCounts: { intext: 2, custom: 2 } }))
      .toEqual({ chosen: ['intext', 2], runnerUp: ['custom', 2] });
  });

  it('is not a close call when the runner-up is well behind', () => {
    expect(closeCall({ style: 'intext', candidateCounts: { intext: 100, custom: 89 } })).toBeNull();
    expect(closeCall({ style: 'intext', candidateCounts: { intext: 100 } })).toBeNull();
  });
});
