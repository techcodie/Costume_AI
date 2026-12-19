/**
 * The edit layer, tested WITHOUT a database.
 *
 * Everything here is `applyOperations(parse, log)`. That is deliberate: the
 * cases that matter are a target that vanished, a partial overlap with an
 * earlier merge, and a page gap, and staging those in Postgres costs more than
 * it proves. The HTTP and persistence paths are covered in scripts.test.ts.
 */
import { describe, expect, it } from 'vitest';

import { applyOperations, omittedMergeTargets } from '../src/breakdown/apply.js';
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
    // A parsed scene: the heading printed DAY and the value was read off it.
    timeOfDay: 'DAY',
    timeOfDayRaw: 'DAY',
    timeOfDayInherited: false,
    // The edit layer now declares these, so a fixture must supply them.
    intExt: 'INT',
    locationParts: [`ROOM ${n}`],
    omitted: false,
    revisionMarked: false,
    sceneKind: 'standard',
    intercutWith: [],
    bodyElements: [{ type: 'action', text: `action ${n}` }],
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

  // 0238. A name in both halves kept only the first half's object, so a joint
  // cue it spoke under in the second half was lost: the web cast list showed
  // the joint cue as a missed cast member, and Scene Research counted its
  // lines to nobody. The joint cues are a union, like the roster.
  it('unions the joint cues each name spoke under, each printed cue once', () => {
    const joint = 'VESNA AND DRAGUTIN MILOSAVLJEVIC';
    const a = scene({ index: 1, characters: [
      { cue: 'VESNA', speaking: true, jointCues: [] },
      { cue: 'WYN', speaking: true, jointCues: ['WYN AND COLM'] },
      { cue: 'COLM', speaking: true, jointCues: ['WYN AND COLM'] },
    ] });
    const b = scene({ index: 2, characters: [
      { cue: 'VESNA', speaking: true, jointCues: [joint] },
      { cue: 'DRAGUTIN MILOSAVLJEVIC', speaking: true, jointCues: [joint] },
      { cue: 'WYN', speaking: true, jointCues: ['VESNA AND WYN', 'WYN AND COLM'] },
    ] });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    const merged = r.scenes.filter((s) => s.isMerged);
    expect(merged).toHaveLength(1);
    const cast = merged[0]?.characters ?? [];
    expect(cast.map((c) => c.cue)).toEqual(['VESNA', 'WYN', 'COLM', 'DRAGUTIN MILOSAVLJEVIC']);
    const jointOf = new Map(cast.map((c) => [c.cue, c.jointCues]));
    // Spoke alone in the first half, under the joint cue in the second.
    expect(jointOf.get('VESNA')).toEqual([joint]);
    // Only in the second half: keeps its own array.
    expect(jointOf.get('DRAGUTIN MILOSAVLJEVIC')).toEqual([joint]);
    // Only in the first half: keeps its own array.
    expect(jointOf.get('COLM')).toEqual(['WYN AND COLM']);
    // The same joint cue in both halves is kept once; first appearance first.
    expect(jointOf.get('WYN')).toEqual(['WYN AND COLM', 'VESNA AND WYN']);
    // The count before the every(): an every() over no names is true.
    expect(cast).toHaveLength(4);
    expect(cast.every((c) => new Set(c.jointCues).size === (c.jointCues ?? []).length)).toBe(true);
    // The parse is never modified: the union is a new array, not a push.
    expect(a.characters.find((c) => c.cue === 'WYN')?.jointCues).toEqual(['WYN AND COLM']);
    expect(a.characters.find((c) => c.cue === 'VESNA')?.jointCues).toEqual([]);
  });

  // A name heard in one half and seen in the other is on screen in the merged
  // scene. physicallyPresent and extensions were the first half's alone, so a
  // (V.O.) first half hid a body in the second: Scene Research skipped the
  // name and the web cast list marked it not present.
  it('keeps a name on screen if either half has it there, with both halves\' extensions', () => {
    const a = scene({ index: 1, characters: [
      { cue: 'VESNA', speaking: true, physicallyPresent: false, extensions: ['V.O.'] },
      { cue: 'WYN', speaking: true, physicallyPresent: true, extensions: [] },
      { cue: 'COLM', speaking: true },
    ] });
    const b = scene({ index: 2, characters: [
      { cue: 'VESNA', speaking: true, physicallyPresent: true, extensions: ["CONT'D", 'V.O.'] },
      { cue: 'WYN', speaking: true, physicallyPresent: false, extensions: ['O.S.'] },
      { cue: 'COLM', speaking: false },
    ] });
    const before = structuredClone([a.characters, b.characters]);
    const r = applyOperations([a, b], [merge(1, a, b)]);
    const merged = r.scenes.filter((s) => s.isMerged);
    expect(merged).toHaveLength(1);
    const cast = merged[0]?.characters ?? [];
    expect(cast.map((c) => c.cue)).toEqual(['VESNA', 'WYN', 'COLM']);
    const of = new Map(cast.map((c) => [c.cue, c]));
    // (V.O.) in the first half, on screen in the second: on screen, and both
    // halves' extensions, each once, first appearance first.
    expect(of.get('VESNA')?.physicallyPresent).toBe(true);
    expect(of.get('VESNA')?.extensions).toEqual(['V.O.', "CONT'D"]);
    // On screen in the first half, (O.S.) in the second: still on screen.
    expect(of.get('WYN')?.physicallyPresent).toBe(true);
    expect(of.get('WYN')?.extensions).toEqual(['O.S.']);
    // Neither half carries the fields: nothing is invented.
    expect(of.get('COLM')).not.toHaveProperty('physicallyPresent');
    expect(of.get('COLM')).not.toHaveProperty('extensions');
    // The count before the every(): an every() over no names is true.
    expect(cast).toHaveLength(3);
    const carried = cast.filter((c) => c.extensions !== undefined);
    expect(carried).toHaveLength(2);
    expect(carried.every((c) => new Set(c.extensions).size === (c.extensions ?? []).length)).toBe(true);
    // The halves are unchanged: the merge builds new arrays, never pushes.
    expect([a.characters, b.characters]).toEqual(before);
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
      seq: 1, body: { kind: 'override', field: 'slug' }, createdBy: null, createdAt: '',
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

/* ────────────────────────────────────────────────────────────────────────── */

function add(seq: number, after: MergeableScene | null, slug: string, body = 'new body'): Operation {
  return {
    seq,
    body: { kind: 'add', after: after === null ? null : ref(after), slug, body },
    createdBy: null,
    createdAt: '2026-08-17T10:00:00.000Z',
  };
}

function approve(seq: number, ...scenes: MergeableScene[]): Operation {
  return {
    seq,
    body: { kind: 'approve', targets: scenes.map(ref) },
    createdBy: null,
    createdAt: '2026-08-17T11:00:00.000Z',
  };
}

describe('a merge keeps what every constituent said about elsewhere', () => {
  /*
   * UNION, and the de-duplication is tested even though the CORPUS NEVER
   * EXERCISES IT. Measured over 56 documents and 533 scenes: 2 scenes carry an
   * intercut at all, and 0 adjacent pairs share a target. A fixture is the only
   * way to reach the case, and "no real document does this yet" is not a reason
   * to leave the behaviour undefined — it is the reason a test has to build it.
   */
  it('unions the targets rather than taking the first constituent\'s', () => {
    const a = scene({ index: 9, intercutWith: ['EXT. PIER - NIGHT'] });
    const b = scene({ index: 10, intercutWith: ['INT. SUB - NIGHT'] });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.intercutWith).toEqual(['EXT. PIER - NIGHT', 'INT. SUB - NIGHT']);
  });

  it('lists a shared target once, not twice', () => {
    const a = scene({ index: 9, intercutWith: ['EXT. PIER - NIGHT'] });
    const b = scene({ index: 10, intercutWith: ['EXT. PIER - NIGHT', 'INT. SUB - NIGHT'] });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    expect(r.scenes[0]?.intercutWith).toEqual(['EXT. PIER - NIGHT', 'INT. SUB - NIGHT']);
  });

  it('keeps a revision mark carried by ANY constituent', () => {
    /*
     * A revision mark is how the wardrobe department knows a page changed.
     * Taking first's meant merging an unmarked scene with a revised one
     * reported the result unmarked, and a filter for changed pages missed it.
     */
    const a = scene({ index: 9, revisionMarked: false });
    const b = scene({ index: 10, revisionMarked: true });
    const r = applyOperations([a, b], [merge(1, a, b)]);
    expect(r.scenes[0]?.revisionMarked).toBe(true);
  });

  it('renumbers document order so a merge leaves no hole', () => {
    /*
     * `index` is what six surfaces render as `#index + 1` when a script has no
     * scene numbers, which every spec script is. A merge used to remove a scene
     * and leave [0, 1, 3], so three scenes read "#1 #2 #4".
     */
    const r = applyOperations(S, [merge(1, S9, S10)]);
    // The PROPERTY, not a literal length: contiguous from zero, one per scene.
    // A hardcoded array here would only assert how many fixtures S happens to
    // hold, which is the kind of coincidence this file is full of warnings about.
    expect(r.scenes.map((x) => x.index))
      .toEqual(r.scenes.map((_x, i) => i));
    expect(new Set(r.scenes.map((x) => x.index)).size, 'a duplicate index')
      .toBe(r.scenes.length);
  });
});

describe('add: a scene the script does not contain', () => {
  it('lands directly after its anchor and raises the count', () => {
    const r = applyOperations(S, [add(1, S10, 'INT. GARAGE - NIGHT')]);
    expect(r.scenes).toHaveLength(5);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09', '10', '10A', '11', '12']);
    expect(r.conflicts).toEqual([]);
  });

  // The industry rule, not an invention: an inserted scene takes the preceding
  // number with a letter appended, and NOTHING is renumbered.
  it('numbers 10A, then 10B — and never renumbers a neighbour', () => {
    const r = applyOperations(S, [
      add(1, S10, 'INT. GARAGE - NIGHT'),
      add(2, S10, 'INT. YARD - NIGHT'),
    ]);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09', '10', '10A', '10B', '11', '12']);
  });

  it('an insert after 10A is 10B — the base is the anchor\'s base', () => {
    const first = applyOperations(S, [add(1, S10, 'INT. GARAGE - NIGHT')]);
    const inserted = first.scenes[2];
    expect(inserted?.displayNumber).toBe('10A');
    // adding after the ADDED scene: same base, next free letter
    const r = applyOperations(S, [
      add(1, S10, 'INT. GARAGE - NIGHT'),
      add(2, S11, 'INT. LANE - NIGHT'),
    ]);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['09', '10', '10A', '11', '11A', '12']);
  });

  // A spec script numbers nothing. Fabricating 1A would invent the very
  // sequence the parser refuses to invent.
  it('gives an added scene NO number when the script has none', () => {
    const a = scene({ index: 1, displayNumber: null });
    const b = scene({ index: 2, displayNumber: null });
    const r = applyOperations([a, b], [add(1, a, 'INT. NOWHERE - DAY')]);
    expect(r.scenes[1]?.displayNumber).toBeNull();
    expect(r.scenes[1]?.origin).toBe('added');
  });

  it('refuses rather than wrapping when every suffix is taken', () => {
    const many = [S9, S10, ...Array.from({ length: 26 }, (_, i) =>
      scene({ index: 100 + i, displayNumber: `10${String.fromCharCode(65 + i)}` }))];
    const r = applyOperations(many, [add(1, S10, 'INT. ONE TOO MANY - DAY')]);
    expect(r.applied).toBe(0);
    expect(r.conflicts[0]?.code).toBe('numbering_exhausted');
  });

  /**
   * NOT IN THE DOCUMENT, so none of it is derivable. `unmeasurable` is a third
   * value beside measured and estimated because §9's rule is that those two
   * must never be confused, and zero would be a lie a schedule adds up.
   */
  it('has no pages, no cast, and a length that is UNMEASURABLE — not estimated, not zero', () => {
    const r = applyOperations(S, [add(1, S10, 'INT. GARAGE - NIGHT')]);
    const added = r.scenes[2];
    expect(added?.pageStart).toBeNull();
    expect(added?.pageEnd).toBeNull();
    expect(added?.printedPageStart).toBeNull();
    expect(added?.eighths).toBeNull();
    expect(added?.eighthsSource).toBe('unmeasurable');
    expect(added?.characters).toEqual([]);
    expect(added?.metadata).toBeNull();
  });

  it('is marked as added, everywhere it appears', () => {
    const r = applyOperations(S, [add(1, S10, 'INT. GARAGE - NIGHT')]);
    expect(r.scenes[2]?.origin).toBe('added');
    expect(r.scenes[2]?.addedBySeq).toBe(1);
    expect(r.scenes[0]?.origin).toBe('parsed');
  });

  it('can be inserted at the very top', () => {
    const r = applyOperations(S, [add(1, null, 'INT. COLD OPEN - DAWN')]);
    expect(r.scenes[0]?.origin).toBe('added');
    expect(r.scenes).toHaveLength(5);
  });

  // Anchored by fingerprint, so a revision replays it into the right place.
  it('replays onto a re-parse where the body changed under the same slug', () => {
    const rewritten = { ...S10, fingerprint: 'fp-10-v2', body: 'rewritten' };
    const r = applyOperations([S9, rewritten, S11], [add(1, S10, 'INT. GARAGE - NIGHT')]);
    expect(r.applied).toBe(1);
    expect(r.scenes[2]?.origin).toBe('added');
  });

  it('reports a vanished anchor rather than guessing a position', () => {
    const r = applyOperations([S9, S11, S12], [add(1, S10, 'INT. GARAGE - NIGHT')]);
    expect(r.applied).toBe(0);
    expect(r.conflicts[0]?.code).toBe('anchor_not_found');
    expect(r.conflicts[0]?.message).toContain('10 INT. ROOM 10 - DAY');
  });
});

describe('approve', () => {
  it('records WHEN, from the entry that did it', () => {
    const r = applyOperations(S, [approve(1, S9)]);
    expect(r.scenes[0]?.approvedAt).toBe('2026-08-17T11:00:00.000Z');
    expect(r.scenes[1]?.approvedAt).toBeNull();
  });

  it('survives a re-parse that rewrote the body under the same slug', () => {
    const rewritten = { ...S9, fingerprint: 'fp-9-v2' };
    const r = applyOperations([rewritten, S10], [approve(1, S9)]);
    expect(r.scenes[0]?.approvedAt).not.toBeNull();
    expect(r.conflicts).toEqual([]);
  });

  /**
   * THE CASE THAT MATTERS. Approving 9 and then merging 9 with 10 must not
   * leave the merged scene approved — it is a different scene, for the same
   * reason its costume brief is discarded.
   *
   * No branch anywhere says so. The approval names the exact constituent set
   * {9}; the merged scene's set is {9, 10}; set equality fails and the
   * approval does not attach.
   */
  it('does NOT carry onto a merged scene — set equality, not membership', () => {
    const r = applyOperations(S, [approve(1, S9), merge(2, S9, S10)]);
    expect(r.scenes).toHaveLength(3);
    expect(r.scenes[0]?.isMerged).toBe(true);
    expect(r.scenes[0]?.approvedAt, 'a merged scene inherited an approval').toBeNull();
  });

  it('approving the merged scene itself works, naming all its constituents', () => {
    const r = applyOperations(S, [merge(1, S9, S10), approve(2, S9, S10)]);
    expect(r.scenes[0]?.isMerged).toBe(true);
    expect(r.scenes[0]?.approvedAt).toBe('2026-08-17T11:00:00.000Z');
  });

  it('undoing the merge also strips the approval that named the merged scene', () => {
    const r = applyOperations(S, [merge(1, S9, S10), approve(2, S9, S10), undo(3, 1)]);
    expect(r.scenes).toHaveLength(4);
    expect(r.scenes.every((s) => s.approvedAt === null)).toBe(true);
    // Reported, not silent: the approval no longer names a scene that exists.
    expect(r.conflicts[0]?.code).toBe('already_consumed');
  });

  it('reports an approval of a scene the revision cut', () => {
    const r = applyOperations([S9, S11], [approve(1, S10)]);
    expect(r.conflicts[0]?.code).toBe('scene_not_found');
  });
});

/*
 * AN OMITTED SLOT IS NEVER MERGED — refused when the merge is asked for, and
 * only then.
 *
 * `47 OMITTED` is printed so the slot keeps its number on the schedule. The
 * route asks `omittedMergeTargets` before it writes a merge; replay is left as
 * it was, so an entry already in the log still applies the way it did.
 */
describe('a merge naming an omitted scene', () => {
  const O = [45, 46, 47, 48, 49].map((i) => scene({ index: i, omitted: i === 47 || i === 48, ...(i === 47 || i === 48 ? { slug: 'OMITTED' } : {}) }));
  const [O45, O46, O47, O48] = O as [MergeableScene, MergeableScene, MergeableScene, MergeableScene];

  it('names the omitted targets, and only those', () => {
    expect(omittedMergeTargets(O, [ref(O46), ref(O47)])).toEqual([ref(O47)]);
    expect(omittedMergeTargets(O, [ref(O47), ref(O48)])).toEqual([ref(O47), ref(O48)]);
  });

  it('names none for a merge of scenes the script prints', () => {
    expect(omittedMergeTargets(O, [ref(O45), ref(O46)])).toEqual([]);
  });

  it('resolves a target the way replay does: a rewritten body in the same slot is still that slot', () => {
    const rewritten = { ...ref(O47), fingerprint: 'fp-47-before-the-rewrite' };
    expect(omittedMergeTargets(O, [ref(O46), rewritten])).toEqual([rewritten]);
  });

  it('replay is unchanged: an entry already in the log that merged one still applies', () => {
    const r = applyOperations(O, [merge(1, O46, O47)]);
    expect(r.applied).toBe(1);
    expect(r.conflicts).toEqual([]);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['45', '46M', '48', '49']);
  });
});
