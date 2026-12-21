/**
 * A HEADING CORRECTION IS DRAWN ON ITS SCENE OR LISTED AS UNRESOLVED — NEVER
 * NEITHER, AND NEVER WRITTEN OVER THE PARSE.
 *
 * Pure: hand-built scene lists, no database. The cases worth checking — a
 * re-parse that keeps the scene, one that rewrites it, a merge that folds it
 * away — are exactly the ones that are slow to stage through the API, and the
 * route test covers the wiring.
 */
import { describe, expect, it } from 'vitest';

import { applyOperations } from '../src/breakdown/apply.js';
import {
  composeHeading, correctionFields, correctionsByKey, headingLabelOf, logCorrectsHeadings, readHeadingRequest, scriptHeadingValues,
} from '../src/breakdown/heading-correction.js';
import { breakdownKeyOf } from '../src/breakdown/keys.js';
import { orphanedOperations } from '../src/breakdown/orphans.js';
import type { MergeableScene, Operation, OperationBody, SceneRef } from '../src/breakdown/types.js';

function scene(n: number, over: Partial<MergeableScene> = {}): MergeableScene {
  return {
    id: `row-${n}`,
    index: n,
    fingerprint: `fp-${n}`,
    slugFingerprint: `sfp-${n}`,
    slugOccurrence: 0,
    displayNumber: String(n),
    slug: `INT. WAR ROOM ${n} - NIGHT`,
    location: `WAR ROOM ${n}`,
    timeOfDay: 'NIGHT',
    timeOfDayRaw: 'NIGHT',
    timeOfDayInherited: false,
    intExt: 'INT',
    locationParts: [`WAR ROOM ${n}`],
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
    characters: [{ cue: 'VESNA', speaking: true }],
    body: `body ${n}`,
    metadata: null,
    moodTag: null,
    moodLabel: null,
    ...over,
  };
}

const ref = (s: MergeableScene): SceneRef => ({
  fingerprint: s.fingerprint, slugFingerprint: s.slugFingerprint, slugOccurrence: s.slugOccurrence,
  index: s.index, displayNumber: s.displayNumber, slug: s.slug,
});

const op = (seq: number, body: OperationBody): Operation => ({
  seq, body, createdBy: 'user-1', createdAt: `2026-12-20T10:0${seq}:00.000Z`,
});

/** The correction a person makes: scene 2's place is the RADIO ROOM, and it is DAY. */
const fix = (seq: number, sceneKey: string): Operation => op(seq, {
  kind: 'correct_heading',
  sceneKey,
  location: { script: 'WAR ROOM 2', corrected: 'RADIO ROOM' },
  timeOfDay: { script: 'NIGHT', corrected: 'DAY' },
});

const parse = [scene(1), scene(2), scene(3)];
const keyOf2 = `p:${parse[1]?.fingerprint ?? ''}`;

describe('a correction is applied BESIDE the parse', () => {
  it('draws the corrected heading and keeps every parsed field the script read', () => {
    const result = applyOperations(parse, [fix(1, keyOf2)]);
    const two = result.scenes[1];
    expect(two?.id).toBe('row-2');
    const c = two?.headingCorrection;
    expect(c, 'the correction attached to the scene it names').not.toBeNull();
    expect(c?.location).toEqual({ script: 'WAR ROOM 2', corrected: 'RADIO ROOM', parts: ['RADIO ROOM'] });
    expect(c?.timeOfDay).toEqual({ script: 'NIGHT', corrected: 'DAY' });
    expect(c?.intExt, 'INT/EXT was not corrected, so it carries no mark').toBeNull();
    expect(c?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(c?.scriptHeading).toBe('INT. WAR ROOM 2 - NIGHT');
    expect(c?.seq).toBe(1);
    expect(c?.createdBy).toBe('user-1');

    // NEVER BY REWRITING THE PARSE. Every derivation reads these.
    expect(two?.location).toBe('WAR ROOM 2');
    expect(two?.locationParts).toEqual(['WAR ROOM 2']);
    expect(two?.timeOfDay).toBe('NIGHT');
    expect(two?.slug).toBe('INT. WAR ROOM 2 - NIGHT');

    expect(result.scenes[0]?.headingCorrection, 'a scene nobody corrected has none').toBeNull();
    expect(result.scenes[2]?.headingCorrection).toBeNull();
    expect(result.applied).toBe(1);
    expect(result.conflicts).toEqual([]);
  });

  it('the newest entry for a scene wins, and undoing it restores the one before', () => {
    const second = op(2, {
      kind: 'correct_heading', sceneKey: keyOf2,
      intExt: { script: 'INT', corrected: 'EXT' },
    });
    const both = applyOperations(parse, [fix(1, keyOf2), second]);
    const c = both.scenes[1]?.headingCorrection;
    // The newest states the WHOLE correction: the place and time are back to the script's.
    expect(c?.seq).toBe(2);
    expect(c?.intExt?.corrected).toBe('EXT');
    expect(c?.location).toBeNull();
    expect(c?.heading).toBe('EXT. WAR ROOM 2 - NIGHT');

    const undone = applyOperations(parse, [fix(1, keyOf2), second, op(3, { kind: 'undo', undoes: 2 })]);
    expect(undone.scenes[1]?.headingCorrection?.seq, 'undo of the newest restores the earlier one').toBe(1);
    expect(undone.scenes[1]?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');

    const none = applyOperations(parse, [fix(1, keyOf2), op(2, { kind: 'undo', undoes: 1 })]);
    expect(none.scenes[1]?.headingCorrection, 'undo of the only one restores the script').toBeNull();
  });

  it('an entry with no fields puts the script heading back, with no mark', () => {
    const back = op(2, { kind: 'correct_heading', sceneKey: keyOf2 });
    const result = applyOperations(parse, [fix(1, keyOf2), back]);
    expect(result.scenes[1]?.headingCorrection).toBeNull();
  });

  it('a field a newer parse now reads the same way carries no mark', () => {
    // The parser improved and reads the place as the person said. Not a correction any more.
    const reread = [scene(1), scene(2, { location: 'RADIO ROOM', locationParts: ['RADIO ROOM'] }), scene(3)];
    const c = applyOperations(reread, [fix(1, keyOf2)]).scenes[1]?.headingCorrection;
    expect(c?.location).toBeNull();
    expect(c?.timeOfDay?.corrected, 'the time still differs, so it is still corrected').toBe('DAY');
  });
});

describe('a re-parse: survives by key, or is LISTED — never silently dropped', () => {
  it('SURVIVES a re-parse that replaced every row but kept the scene', () => {
    // New rows, new ids — the same content, so the same `p:` key.
    const reparsed = parse.map((s) => ({ ...s, id: `${s.id}-new` }));
    const result = applyOperations(reparsed, [fix(1, keyOf2)]);
    expect(result.scenes[1]?.id).toBe('row-2-new');
    expect(result.scenes[1]?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(orphanedOperations([fix(1, keyOf2)], result.scenes)).toEqual([]);
  });

  it('UNRESOLVED after a re-parse that rewrote the scene: not applied anywhere, and listed', () => {
    const rewritten = [scene(1), scene(2, { fingerprint: 'fp-2-rewritten' }), scene(3)];
    const log = [fix(1, keyOf2)];
    const result = applyOperations(rewritten, log);
    expect(
      result.scenes.map((s) => s.headingCorrection),
      'a correction is never moved onto a scene somebody did not correct',
    ).toEqual([null, null, null]);

    const orphans = orphanedOperations(log, result.scenes);
    expect(orphans.length, 'and the skip is visible, not silent').toBe(1);
    expect(orphans[0]?.seq).toBe(1);
    expect(orphans[0]?.kind).toBe('correct_heading');
    expect(orphans[0]?.reference).toBe('scene-key');
    expect(orphans[0]?.pointsAt).toBe(keyOf2);
    expect(orphans[0]?.says).toContain('heading');
  });

  it('a MERGE folds the corrected scene away: listed as unresolved, and undoing the merge brings it back', () => {
    const merge = op(2, { kind: 'merge', targets: [ref(parse[1] as MergeableScene), ref(parse[2] as MergeableScene)] });
    const merged = applyOperations(parse, [fix(1, keyOf2), merge]);
    expect(merged.scenes.length).toBe(2);
    expect(merged.scenes[1]?.id.startsWith('m:')).toBe(true);
    expect(merged.scenes[1]?.headingCorrection, 'a merged scene is a different scene').toBeNull();
    expect(orphanedOperations([fix(1, keyOf2), merge], merged.scenes).map((o) => o.seq)).toEqual([1]);

    const log = [fix(1, keyOf2), merge, op(3, { kind: 'undo', undoes: 2 })];
    const back = applyOperations(parse, log);
    expect(back.scenes[1]?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(orphanedOperations(log, back.scenes)).toEqual([]);
  });

  it('a correction NAMES a merged scene by its m: key and holds on it', () => {
    const merge = op(1, { kind: 'merge', targets: [ref(parse[1] as MergeableScene), ref(parse[2] as MergeableScene)] });
    const mergedKey = breakdownKeyOf(applyOperations(parse, [merge]).scenes[1] ?? { id: '' });
    expect(mergedKey).toMatch(/^m:/);
    const result = applyOperations(parse, [merge, op(2, {
      kind: 'correct_heading', sceneKey: mergedKey, intExt: { script: 'INT', corrected: 'EXT' },
    })]);
    expect(result.scenes[1]?.headingCorrection?.heading).toBe('EXT. WAR ROOM 2 - NIGHT');
  });
});

describe('what a person asks for, read with the parser and refused in plain words', () => {
  const script = scriptHeadingValues(parse[1] as MergeableScene);

  it('reads a typed place and a chosen time the way the parser reads a heading', () => {
    const read = readHeadingRequest({ intExt: 'int', location: '  radio   room - back ', timeOfDay: 'day' }, script);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.values).toEqual({ intExt: 'INT', location: 'RADIO ROOM - BACK', timeOfDay: 'DAY' });
    expect(read.locationParts).toEqual(['RADIO ROOM', 'BACK']);
    expect(correctionFields(read.values, script)).toEqual({
      location: { script: 'WAR ROOM 2', corrected: 'RADIO ROOM - BACK' },
      timeOfDay: { script: 'NIGHT', corrected: 'DAY' },
    });
  });

  it.each([
    [{ intExt: 'INSIDE', location: 'RADIO ROOM', timeOfDay: 'DAY' }, 'intExt', 'Inside / outside must be INT, EXT, INT/EXT or EST.'],
    [{ intExt: 'INT', location: '', timeOfDay: 'DAY' }, 'location', 'Type the location, or cancel to keep what the script says.'],
    [{ intExt: 'INT', location: 'RADIO ROOM - NIGHT', timeOfDay: 'DAY' }, 'location', 'The location ends with a time of day (NIGHT). Choose the time in Time of day and type only the place.'],
    [{ intExt: 'INT', location: 'EXT. RADIO ROOM', timeOfDay: 'DAY' }, 'location', 'The location starts with INT or EXT. Choose that in Inside / outside and type only the place.'],
    [{ intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'CONTINUOUS' }, 'timeOfDay', 'CONTINUOUS does not say what time it is; it points at the scene before. Choose the time it actually is.'],
    [{ intExt: 'INT', location: 'RADIO ROOM', timeOfDay: 'TEATIME' }, 'timeOfDay', 'TEATIME is not a time of day the script reader knows. Choose one from the list.'],
    [{ intExt: 'INT', location: 'RADIO ROOM', timeOfDay: null }, 'timeOfDay', 'The script says NIGHT. Choose a time of day; it cannot be left empty.'],
    [{ intExt: null, location: 'RADIO ROOM', timeOfDay: 'DAY' }, 'intExt', 'The script says INT. Choose INT, EXT, INT/EXT or EST; it cannot be left empty.'],
  ])('refuses %j on %s, in words', (raw, field, message) => {
    const read = readHeadingRequest(raw, script);
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.field).toBe(field);
    expect(read.message).toBe(message);
  });

  it('a place longer than a heading line is refused with both numbers', () => {
    const read = readHeadingRequest({ intExt: 'INT', location: 'X'.repeat(121), timeOfDay: 'DAY' }, script);
    expect(read.ok ? '' : read.message).toBe('A location is at most 120 characters; this one is 121.');
  });

  it('every time the form offers is one the parser accepts as stated', () => {
    // The web's select (apps/web/lib/edit-scene.ts TIME_CHOICES) offers these.
    for (const time of ['DAY', 'NIGHT', 'DAWN', 'DUSK', 'MORNING', 'AFTERNOON', 'EVENING', 'MIDNIGHT',
      'NOON', 'SUNRISE', 'SUNSET', 'MAGIC HOUR', 'PRE-DAWN']) {
      const read = readHeadingRequest({ intExt: 'INT', location: 'RADIO ROOM', timeOfDay: time }, script);
      expect(read.ok && read.values.timeOfDay, time).toBe(time);
    }
  });

  it('composes a heading the way a screenplay prints one', () => {
    expect(composeHeading({ intExt: 'INT/EXT', storyDay: null, parts: ['CAR', 'MOVING'], time: 'DAY' }))
      .toBe('INT./EXT. CAR - MOVING - DAY');
    expect(composeHeading({ intExt: null, storyDay: 3, parts: ['MARKET'], time: null })).toBe('DAY 3 MARKET');
  });
});

describe('a view that reads scene ROWS finds a correction by the key each row derives', () => {
  it('maps the corrected scene\'s key to its correction, and no other key', () => {
    // Two scenes under ONE heading: a match by heading would mark both.
    const twins = [scene(1, { slug: 'INT. WAR ROOM - NIGHT' }), scene(2, { slug: 'INT. WAR ROOM - NIGHT' }), scene(3)];
    const key2 = `p:${twins[1]?.fingerprint ?? ''}`;
    const map = correctionsByKey(applyOperations(twins, [fix(1, key2)]).scenes);
    expect([...map.keys()]).toEqual([key2]);
    expect(map.get(key2)?.heading).toBe('INT. RADIO ROOM - DAY');
    expect(map.get(`p:${twins[0]?.fingerprint ?? ''}`), 'the twin under the same heading has none').toBeUndefined();
  });

  it('an ORPHANED correction is on no key — never moved onto the scene that took its place', () => {
    // The corrected scene's text changed, so its key is gone; its neighbours are still there.
    const revised = [scene(1), scene(2, { fingerprint: 'fp-2-revised' }), scene(3)];
    const result = applyOperations(revised, [fix(1, keyOf2)]);
    expect(result.scenes.every((s) => s.headingCorrection === null)).toBe(true);
    expect(correctionsByKey(result.scenes).size).toBe(0);
  });

  it('a MERGED scene\'s correction is found by the row whose heading it is — the first constituent — and by no other row', () => {
    const merge = op(1, { kind: 'merge', targets: [ref(parse[1] as MergeableScene), ref(parse[2] as MergeableScene)] });
    const mergedKey = breakdownKeyOf(applyOperations(parse, [merge]).scenes[1] ?? { id: '' });
    expect(mergedKey).toMatch(/^m:/);
    const map = correctionsByKey(applyOperations(parse, [merge, fix(2, mergedKey)]).scenes);
    const first = `p:${parse[1]?.fingerprint ?? ''}`;
    const later = `p:${parse[2]?.fingerprint ?? ''}`;
    expect([...map.keys()].sort()).toEqual([mergedKey, first].sort());
    expect(map.get(first)?.heading).toBe('INT. RADIO ROOM - DAY');
    // The mark on that row says what the script prints THERE: the merged scene's heading is this row's own slug.
    expect(map.get(first)?.scriptHeading).toBe(parse[1]?.slug);
    expect(map.get(later), 'a later constituent\'s slug is text inside the merged scene, not its heading').toBeUndefined();
    expect(map.get(`p:${parse[0]?.fingerprint ?? ''}`), 'the scene outside the merge carries none').toBeUndefined();
  });

  it('says whether a log holds a correction at all, so a view replays only when one does', () => {
    expect(logCorrectsHeadings([])).toBe(false);
    expect(logCorrectsHeadings([op(1, { kind: 'undo', undoes: 9 })])).toBe(false);
    expect(logCorrectsHeadings([fix(1, keyOf2)])).toBe(true);
  });

  it('a label names a corrected heading as corrected, and an uncorrected one as the script prints it', () => {
    const c = applyOperations(parse, [fix(1, keyOf2)]).scenes;
    expect(headingLabelOf(c[1] ?? { slug: '', headingCorrection: null })).toBe('INT. RADIO ROOM - DAY (corrected)');
    expect(headingLabelOf(c[0] ?? { slug: '', headingCorrection: null })).toBe('INT. WAR ROOM 1 - NIGHT');
  });
});

describe('a refusal names a scene by the heading the breakdown shows for it', () => {
  // Scenes 2 and 3 merged, and the merged scene's heading corrected: every screen shows RADIO ROOM for it.
  const merge = op(1, { kind: 'merge', targets: [ref(parse[1] as MergeableScene), ref(parse[2] as MergeableScene)] });
  const mergedKey = breakdownKeyOf(applyOperations(parse, [merge]).scenes[1] ?? { id: '' });
  const log = [merge, fix(2, mergedKey)];
  const messageOf = (body: OperationBody): string => {
    const result = applyOperations(parse, [...log, op(3, body)]);
    const conflict = result.conflicts.find((c) => c.seq === 3);
    expect(conflict, 'the operation was refused').toBeDefined();
    return conflict?.message ?? '';
  };

  it('a merge that would break the corrected merged scene apart names it by the corrected heading, said as corrected', () => {
    const message = messageOf({ kind: 'merge', targets: [ref(parse[1] as MergeableScene), ref(parse[0] as MergeableScene)] });
    expect(message).toBe('Scene 2 INT. RADIO ROOM - DAY (corrected) is already part of a merged scene that this merge would have to break apart. Undo that merge first.');
  });

  it('an approval of the corrected scene\'s parts names the heading-bearing part as corrected, and a later part as the script prints it', () => {
    expect(messageOf({ kind: 'approve', targets: [ref(parse[1] as MergeableScene)] }))
      .toContain('2 INT. RADIO ROOM - DAY (corrected) is now part of a differently-composed scene');
    const later = messageOf({ kind: 'approve', targets: [ref(parse[2] as MergeableScene)] });
    expect(later).toContain('3 INT. WAR ROOM 3 - NIGHT is now part');
    expect(later).not.toContain('corrected');
  });

  it('a scene that is no longer in the parse keeps the heading the log recorded: there is nothing on screen to correct', () => {
    const gone = scene(9);
    expect(messageOf({ kind: 'approve', targets: [ref(gone)] }))
      .toBe('Scene 9 INT. WAR ROOM 9 - NIGHT is not in this parse, so it cannot be approved.');
  });

  it('with no correction anywhere, every name is the script\'s heading, as before', () => {
    const result = applyOperations(parse, [merge, op(2, { kind: 'approve', targets: [ref(parse[1] as MergeableScene)] })]);
    expect(result.conflicts.find((c) => c.seq === 2)?.message)
      .toBe('The approved scene no longer exists as approved: 2 INT. WAR ROOM 2 - NIGHT is now part of a differently-composed scene. Approve the new one.');
  });
});
