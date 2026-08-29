/**
 * THE EMPTY SPAN, REACHED — because the server cannot reach it.
 *
 * ── TWO KINDS OF IMPOSSIBLE, AND THEY ARE HANDLED DIFFERENTLY ON PURPOSE ──
 *
 * `persist.ts` THROWS when a scene character is absent from the parser's own
 * roster. `runLooks` COUNTS when a costume's span resolves to no scenes. Both
 * conditions are unreachable today; the difference is what continuing produces.
 *
 *   A dropped cast link produces a breakdown that is CONFIDENTLY WRONG — the
 *   character silently is not in the scene, on a screen whose whole value is
 *   that the cast is complete. Continuing past that is worse than stopping.
 *
 *   A skipped costume produces no row, and the costume reads as "not
 *   described" — which is TRUE. Counted and reported, that is a complete and
 *   honest outcome, and aborting a whole run over one un-askable costume would
 *   trade a real answer for no answer.
 *
 * So they disagree for a reason, and the reason is the degraded output, not the
 * probability.
 *
 * ── WHY A HAND-BUILT MAP IS A LEGITIMATE TEST HERE ──
 *
 * Through the server the branch cannot be entered: `byKey` and `sceneRowIds`
 * come from the one array `loadBreakdown` returns, and `deriveCostumes` only
 * puts ids from that array into a span. "Unreachable today" is a property of
 * today's data flow, not of the design — `deriveCostumes` is in another file
 * and can change without this one changing.
 *
 * A branch with no coverage is a branch whose behaviour is whatever the last
 * edit left, discovered in production. This test pins it: the map is built
 * here, so the condition is reachable here, permanently.
 */
import { describe, expect, it } from 'vitest';

import { spanScenesFor } from '../src/budget/looks.js';

const SCENES = new Map([
  ['p:aaaa', { slug: 'INT. WAR ROOM - NIGHT', body: 'one' }],
  ['p:bbbb', { slug: 'EXT. PIER - DAY', body: 'two' }],
]);

describe('spanScenesFor', () => {
  it('resolves every key and reports nothing missing', () => {
    const out = spanScenesFor({ sceneRowIds: ['p:aaaa', 'p:bbbb'] }, SCENES);
    expect(out.scenes).toHaveLength(2);
    expect(out.missing).toBe(0);
  });

  it('keeps the span in the order the costume gives, not the map order', () => {
    // The span is a continuity range and its order is document order. A map
    // iteration order would be an ordering nobody chose.
    const out = spanScenesFor({ sceneRowIds: ['p:bbbb', 'p:aaaa'] }, SCENES);
    expect(out.scenes.map((s) => s.body)).toEqual(['two', 'one']);
  });

  it('COUNTS an unresolvable key rather than pretending the scene was absent', () => {
    /*
     * The distinction the old `.filter(defined)` erased. A span of two whose
     * first key is dead is not a span of one — it is a span of two that we can
     * only render half of, and the caller has to be able to tell.
     */
    const out = spanScenesFor({ sceneRowIds: ['p:gone', 'p:aaaa'] }, SCENES);
    expect(out.scenes).toHaveLength(1);
    expect(out.missing, 'the dead key vanished instead of being counted').toBe(1);
  });

  it('reports an ENTIRELY dead span as empty AND as missing, not merely empty', () => {
    /*
     * THE BRANCH runLooks GUARDS ON. `scenes.length === 0` is what makes it
     * skip; `missing > 0` is what says the skip was a failure to resolve rather
     * than a costume that genuinely covers nothing.
     */
    const out = spanScenesFor({ sceneRowIds: ['p:gone', 'p:also-gone'] }, SCENES);
    expect(out.scenes).toEqual([]);
    expect(out.missing).toBe(2);
  });

  it('distinguishes a dead span from a costume with no scenes at all', () => {
    // Both produce no scenes. Only one of them lost something.
    const dead = spanScenesFor({ sceneRowIds: ['p:gone'] }, SCENES);
    const empty = spanScenesFor({ sceneRowIds: [] }, SCENES);
    expect(dead.scenes).toEqual(empty.scenes);
    expect(dead.missing, 'a dead span and an empty one must not look the same')
      .not.toBe(empty.missing);
  });
});
