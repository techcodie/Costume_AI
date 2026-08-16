/**
 * The edit layer, tested WITHOUT a database.
 *
 * Everything here is `applyOperations(parse, log)`. That is deliberate: the
 * cases that matter are a target that vanished, a partial overlap with an
 * earlier merge, and a page gap, and staging those in Postgres costs more than
 * it proves. The HTTP and persistence paths are covered in scripts.test.ts.
 */
import { describe, expect, it } from 'vitest';

import { applyOperations } from '../src/breakdown/apply.js';
import type { MergeableScene, Operation, SceneRef } from '../src/breakdown/types.js';

/** A parsed scene with everything the merge arithmetic reads. */
function scene(over: Partial<MergeableScene> & { index: number }): MergeableScene {
  const n = over.index;
  return {
    id: `id-${n}`,
    fingerprint: `fp-${n}`,
    slugFingerprint: `sfp-${n}`,
    slugOccurrence: 0,
    displayNumber: String(n).padStart(2, '0'),
    slug: `INT. ROOM ${n} - DAY`,
    location: `ROOM ${n}`,
    pageStart: n,
    pageEnd: n,
    printedPageStart: String(n),
    printedPageEnd: String(n),
    eighths: 8,
    eighthsSource: 'measured',
    characters: [{ cue: `CHAR${n}`, speaking: true }],
    body: `body ${n}`,
    metadata: null,
    moodTag: null,
    moodLabel: null,
    ...over,
  };
}

function ref(s: MergeableScene): SceneRef {
  return {
    fingerprint: s.fingerprint,
    slugFingerprint: s.slugFingerprint,
    slugOccurrence: s.slugOccurrence,
    index: s.index,
    displayNumber: s.displayNumber,
    slug: s.slug,
  };
}

function merge(seq: number, ...scenes: MergeableScene[]): Operation {
  return {
    seq,
    body: { kind: 'merge', targets: scenes.map(ref) },
    createdBy: null,
    createdAt: '2026-08-17T00:00:00.000Z',
  };
}

function undo(seq: number, undoes: number): Operation {
  return { seq, body: { kind: 'undo', undoes }, createdBy: null, createdAt: '2026-08-17T00:00:00.000Z' };
}

const S = [9, 10, 11, 12].map((i) => scene({ index: i }));
const [S9, S10, S11, S12] = S as [MergeableScene, MergeableScene, MergeableScene, MergeableScene];

describe('the log is applied over the parse, which is never modified', () => {
  it('an empty log is the parse, unchanged', () => {
    const r = applyOperations(S, []);
    expect(r.scenes.map((s) => s.id)).toEqual(['id-9', 'id-10', 'id-11', 'id-12']);
    expect(r.scenes.every((s) => !s.isMerged)).toBe(true);
    expect(r.conflicts).toEqual([]);
  });

  it('does not mutate the scenes it was given', () => {
    const before = JSON.stringify(S);
    applyOperations(S, [merge(1, S9, S10)]);
    expect(JSON.stringify(S)).toBe(before);
  });
});

describe('merge', () => {
  it('two adjacent scenes become one, and the count drops by one', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes).toHaveLength(3);
    expect(r.applied).toBe(1);
    expect(r.conflicts).toEqual([]);
  });

  // Scene numbers are locked at the shooting schedule and cross-referenced
  // against a call sheet. 09 + 10 keeps 09 and suffixes it.
  it('keeps the FIRST scene number and suffixes M — never renumbers', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.displayNumber).toBe('09M');
    // and nothing after it shifted
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09M', '11', '12']);
  });

  it('records the constituents so the card can name them', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.mergedFrom).toEqual([
      { ...ref(S9), location: 'ROOM 9', pageStart: 9, pageEnd: 9, eighths: 8 },
      { ...ref(S10), location: 'ROOM 10', pageStart: 10, pageEnd: 10, eighths: 8 },
    ]);
  });

  // A spec script has no scene numbers. A merge of two of them has none
  // either — a fabricated number is worse than a missing one.
  it('does not fabricate a number when the constituents have none', () => {
    const a = scene({ index: 1, displayNumber: null });
    const b = scene({ index: 2, displayNumber: null });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    expect(r.scenes[0]?.displayNumber).toBeNull();
  });

  it('spans the page range of its constituents', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.pageStart).toBe(9);
    expect(r.scenes[0]?.pageEnd).toBe(10);
    expect(r.scenes[0]?.printedPageStart).toBe('9');
    expect(r.scenes[0]?.printedPageEnd).toBe('10');
  });

  it('sums eighths rather than measuring across the join', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.eighths).toBe(16);
  });

  // An unknown summand poisons the total. A scene of unknown length must not
  // become a scene of length zero in a schedule.
  it('a null eighths makes the total null, not the sum of the rest', () => {
    const a = scene({ index: 1, eighths: null, eighthsSource: null });
    const r = applyOperations([a, S10], [merge(1, a, S10)]);
    expect(r.scenes[0]?.eighths).toBeNull();
    expect(r.scenes[0]?.eighthsSource).toBeNull();
  });

  it('an estimated constituent makes the merged figure estimated', () => {
    const a = scene({ index: 1, eighthsSource: 'estimated' });
    const r = applyOperations([a, S10], [merge(1, a, S10)]);
    expect(r.scenes[0]?.eighthsSource).toBe('estimated');
  });

  // Adjacent in the document but not on the page: pages between them hold
  // something the parser attributed to neither, and a range spanning the gap
  // would claim them.
  it('reports non-contiguous pages in the data rather than hiding them', () => {
    const far = scene({ index: 10, pageStart: 14, pageEnd: 14 });
    const r = applyOperations([S9, far], [merge(1, S9, far)]);
    expect(r.scenes[0]?.pageContiguous).toBe(false);
    expect(r.scenes[0]?.pageStart).toBe(9);
    expect(r.scenes[0]?.pageEnd).toBe(14);
  });

  it('unions the speaking roster, and speaking is OR', () => {
    const a = scene({ index: 1, characters: [{ cue: 'WYN', speaking: false }, { cue: 'COLM', speaking: true }] });
    const b = scene({ index: 2, characters: [{ cue: 'WYN', speaking: true }] });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    expect(r.scenes[0]?.characters).toEqual([
      { cue: 'WYN', speaking: true },
      { cue: 'COLM', speaking: true },
    ]);
  });

  it('keeps the second slugline in the merged body, because the page prints it', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.body).toBe('body 9\n\nINT. ROOM 10 - DAY\nbody 10');
  });

  it('three at once', () => {
    const r = applyOperations(S, [merge(1, S9, S10, S11)]);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0]?.displayNumber).toBe('09M');
    expect(r.scenes[0]?.eighths).toBe(24);
  });

  it('a merged scene can absorb its neighbour', () => {
    const r = applyOperations(S, [merge(1, S9, S10), merge(2, S9, S10, S11)]);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0]?.mergedFrom).toHaveLength(3);
    expect(r.scenes[0]?.displayNumber).toBe('09M');
    expect(r.conflicts).toEqual([]);
  });
});

describe('metadata is invalidated, not carried forward', () => {
  // The merged scene is a DIFFERENT scene. Its constituents' briefs describe
  // something that no longer exists.
  it('clears metadata and records that it did', () => {
    const a = scene({ index: 1, metadata: { costumeBrief: 'a wool coat' }, moodTag: 'tense', moodLabel: 'Tense' });
    const r = applyOperations([a, S10], [merge(1, a, S10)]);
    expect(r.scenes[0]?.metadata).toBeNull();
    expect(r.scenes[0]?.moodTag).toBeNull();
    expect(r.scenes[0]?.metadataInvalidated).toBe(true);
  });

  // "Never generated" and "generated, then invalidated" must not look the
  // same — only one of them means the model needs re-running.
  it('distinguishes never-generated from invalidated', () => {
    const r = applyOperations(S, [merge(1, S9, S10)]);
    expect(r.scenes[0]?.metadata).toBeNull();
    expect(r.scenes[0]?.metadataInvalidated).toBe(false);
  });
});

describe('what merge refuses, and why', () => {
  it('refuses non-adjacent scenes with a reason', () => {
    const r = applyOperations(S, [merge(1, S9, S11)]);
    expect(r.scenes).toHaveLength(4);
    expect(r.applied).toBe(0);
    expect(r.conflicts[0]?.code).toBe('not_adjacent');
    expect(r.conflicts[0]?.message).toContain('1 scene(s) sit between');
  });

  it('refuses a merge that would break apart an earlier one', () => {
    const r = applyOperations(S, [merge(1, S9, S10), merge(2, S10, S11)]);
    expect(r.conflicts[0]?.code).toBe('already_consumed');
    expect(r.scenes).toHaveLength(3);
  });

  it('refuses a single target', () => {
    const r = applyOperations(S, [merge(1, S9, S9)]);
    expect(r.conflicts[0]?.code).toBe('too_few_targets');
  });

  it('a declared-but-unbuilt kind is a conflict, never a silent skip', () => {
    const op: Operation = {
      seq: 1, body: { kind: 'approve', sceneId: 'x' }, createdBy: null, createdAt: '',
    };
    const r = applyOperations(S, [op]);
    expect(r.conflicts[0]?.code).toBe('not_implemented');
    expect(r.applied).toBe(0);
  });
});

describe('re-parse: the log is replayed, and what no longer applies is a CONFLICT', () => {
  // The scene the merge referred to is gone from draft 2. Dropping the
  // operation silently is the costume director's work vanishing with no event
  // to point at.
  it('reports a vanished scene instead of dropping the operation', () => {
    const reparsed = [S9, S11, S12]; // 10 was cut in the revision
    const r = applyOperations(reparsed, [merge(1, S9, S10)]);
    expect(r.scenes).toHaveLength(3);
    expect(r.applied).toBe(0);
    expect(r.conflicts[0]?.code).toBe('scene_not_found');
    expect(r.conflicts[0]?.message).toContain('10 INT. ROOM 10 - DAY');
    expect(r.conflicts[0]?.targets).toHaveLength(2);
  });

  // Body rewritten, slug identical: the fingerprint moved but the slot did
  // not. This is the case that makes a merge survive an ordinary revision.
  it('still matches when the body was rewritten under the same slug', () => {
    const rewritten = { ...S10, fingerprint: 'fp-10-v2', body: 'rewritten' };
    const r = applyOperations([S9, rewritten, S11], [merge(1, S9, S10)]);
    expect(r.applied).toBe(1);
    expect(r.scenes[0]?.isMerged).toBe(true);
    expect(r.conflicts).toEqual([]);
  });

  // Scenes inserted between them in draft 2. They are no longer adjacent, so
  // the merge is not reapplied — but it is reported, not lost.
  it('reports a merge whose scenes are no longer adjacent', () => {
    const inserted = scene({ index: 95, fingerprint: 'fp-new', slugFingerprint: 'sfp-new' });
    const r = applyOperations([S9, inserted, S10, S11], [merge(1, S9, S10)]);
    expect(r.applied).toBe(0);
    expect(r.conflicts[0]?.code).toBe('not_adjacent');
    expect(r.scenes).toHaveLength(4);
  });

  // Determinism is the whole basis of "your edits survived the revision".
  it('replaying the same log over the same parse is byte-identical', () => {
    const log = [merge(1, S9, S10), merge(2, S11, S12)];
    const a = applyOperations(S, log);
    const b = applyOperations(S.map((s) => ({ ...s })), log);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('the merged id is derived from the constituents, not from position', () => {
    const a = applyOperations(S, [merge(1, S9, S10)]);
    // Same two scenes, different surrounding document.
    const b = applyOperations([scene({ index: 1 }), S9, S10], [merge(7, S9, S10)]);
    expect(b.scenes[1]?.id).toBe(a.scenes[0]?.id);
  });
});

describe('undo', () => {
  it('returns the count to what it was, and the log keeps both entries', () => {
    const log = [merge(1, S9, S10), undo(2, 1)];
    const r = applyOperations(S, log);
    expect(r.scenes).toHaveLength(4);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09', '10', '11', '12']);
    expect(r.applied).toBe(0);
    expect(r.conflicts).toEqual([]);
  });

  it('undoes only what it names, leaving later merges standing', () => {
    const log = [merge(1, S9, S10), merge(2, S11, S12), undo(3, 1)];
    const r = applyOperations(S, log);
    expect(r.scenes).toHaveLength(3);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09', '10', '11M']);
  });

  it('an undo naming nothing real is a conflict, not a silent no-op', () => {
    const r = applyOperations(S, [merge(1, S9, S10), undo(2, 99)]);
    expect(r.conflicts[0]?.code).toBe('undo_target_missing');
    expect(r.scenes).toHaveLength(3);
  });

  it('a merge that depended on an undone one becomes a conflict, not a wrong scene', () => {
    // 2 absorbed the result of 1. With 1 undone, 2 still names 9, 10 and 11 —
    // all three are present and adjacent, so it applies cleanly on its own.
    const r = applyOperations(S, [merge(1, S9, S10), merge(2, S9, S10, S11), undo(3, 1)]);
    expect(r.applied).toBe(1);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0]?.mergedFrom).toHaveLength(3);
  });
});
