/**
 * A SCENE'S PROVENANCE IS ESTABLISHED OR IT THROWS. IT IS NEVER DEFAULTED.
 *
 * ── WHAT THIS REFUSES ──
 *
 * `assembleScenes` ended with `decision?.ruleId ?? ctx.declaredRuleId ??
 * 'declared.fdx'`. A scene reaching that last arm was labelled as declared by
 * Final Draft when nothing had established it — and `boundaryRuleId` exists for
 * exactly one purpose: to answer *what claimed this boundary*. A provenance
 * field naming a format it did not observe is the single answer it must never
 * give.
 *
 * It is the same shape as `RANK[evidence ?? ''] ?? 9`, which made an ordering
 * assertion unfalsifiable: a stand-in that satisfies every consumer and is
 * indistinguishable from a real one downstream.
 *
 * ── AND WHY A TEST RATHER THAN A READING ──
 *
 * The arm was unreachable when it was removed, and "unreachable" is a property
 * of today's callers rather than of the code. This constructs the state that
 * reaches it and requires the refusal — so the guarantee survives a caller that
 * has not been written yet.
 *
 * Asserting the arm is gone by reading the source would pass against a
 * reintroduced default with a different spelling.
 */
import { describe, expect, it } from 'vitest';

import { assembleScenes } from '../src/scenes.js';
import type { ExtractedDocument } from '../src/extract/types.js';
import type { ClassifiedLine } from '../src/types.js';

/** One slugline and one action line — the smallest document with a scene. */
function document(): ExtractedDocument {
  const line = (index: number, text: string, type: ClassifiedLine['type']): ClassifiedLine => ({
    index,
    page: 1,
    y: index * 12,
    x: 108,
    xEnd: 108 + text.length * 7.2,
    text,
    rawText: text,
    fontSize: 12,
    isBold: false,
    isAllCaps: text === text.toUpperCase(),
    isCaseless: false,
    blankBefore: 1,
    revisionMark: false,
    declaredType: null,
    type,
    column: null,
    dualGroupId: null,
    isContinuation: false,
    confidence: 1,
    reason: 'test',
  });

  const lines = [
    line(0, 'INT. WAR ROOM - NIGHT', 'slugline'),
    line(1, 'A map table the size of a bed.', 'action'),
  ];
  return {
    lines,
    lineOffsets: [0, 22],
    normalizedText: 'INT. WAR ROOM - NIGHT\nA map table the size of a bed.',
    pageCount: 1,
    sceneNumbers: new Map(),
    sceneLengths: new Map(),
  } as unknown as ExtractedDocument;
}

describe('boundary provenance', () => {
  it('THROWS rather than labelling a scene with a format that declared nothing', () => {
    /*
     * The reachable state: a slugline with no boundary decision recorded for it
     * and no declared rule id — which is what a new caller, or a format added
     * later, would produce.
     */
    expect(() => assembleScenes(document(), {
      boundaries: new Map(),
      warn: () => {},
    })).toThrow(/no boundary provenance/);
  });

  it('and the message names the refusal, not just the failure', () => {
    /*
     * A bare throw sends the next reader to the stack trace. This one has to
     * say what it declined to do, because the tempting "fix" is to restore the
     * default and the message is the only thing arguing against that.
     */
    let caught: unknown;
    try {
      assembleScenes(document(), { boundaries: new Map(), warn: () => {} });
    } catch (error) { caught = error; }
    expect(String(caught)).toMatch(/Refusing to label it as declared by a format/);
  });

  it('accepts a declared rule id, which is the legitimate path for fdx', () => {
    // NON-VACUITY: without this, the throw above could be firing for some other
    // reason and the test would still pass.
    const scenes = assembleScenes(document(), {
      boundaries: new Map(),
      declaredRuleId: 'declared.fdx',
      warn: () => {},
    });
    expect(scenes.length).toBe(1);
    expect(scenes[0]?.boundaryRuleId).toBe('declared.fdx');
  });
});
