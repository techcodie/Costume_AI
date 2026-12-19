/**
 * What a scene frame says (lib/scene-frame.ts). Every fixture is invented:
 * anonymised corpus names and placeholder headings, nothing from a script.
 */
import { describe, expect, it } from 'vitest';

import type { Scene, SceneCharacter } from '../lib/api';
import {
  NO_HEADING, addAfterRefusal, bandName, castCircles, chipLead, foldForFind, frameChip, frameLabel, frameTone,
  initialsOf, lengthText, locationCount, mergeRefusal, missingRefs, neighbours, operationName, printScope, printedDay,
  readAddPreview, readLines, sceneMatches, scriptOf, spokenLabel, stepScene, unreadFact,
} from '../lib/scene-frame';

const person = (cue: string, physicallyPresent = true): SceneCharacter => ({
  cue, speaking: true, physicallyPresent, extensions: physicallyPresent ? [] : ['V.O.'], jointCues: [],
});

describe('frameLabel: one label, marked when it is ours', () => {
  it('a printed number is shown as printed, never padded', () => {
    expect(frameLabel({ displayNumber: '7', index: 6 }, true)).toEqual({ text: '7', ours: false, missing: false });
    expect(frameLabel({ displayNumber: '47A', index: 50 }, true).text).toBe('47A');
  });

  it('a script that numbers nothing gets our count, with the # that says so', () => {
    const label = frameLabel({ displayNumber: null, index: 11 }, false);
    expect(label).toEqual({ text: '#12', ours: true, missing: false });
    expect(spokenLabel(label)).toBe('scene #12');
  });

  it('an unnumbered scene in a numbered script says "no number" — not a position', () => {
    const label = frameLabel({ displayNumber: null, index: 3 }, true);
    expect(label).toEqual({ text: 'no number', ours: false, missing: true });
    expect(label.text).not.toContain('4');
    expect(spokenLabel(label)).toContain(label.text);
  });

  it('an empty printed number is no number, not an empty label', () => {
    expect(frameLabel({ displayNumber: '', index: 0 }, true).missing).toBe(true);
  });
});

describe('frameTone: the parsed time of day only', () => {
  it.each([
    ['DAY', 'day'], ['MORNING', 'day'], ['AFTERNOON', 'day'], ['NOON', 'day'],
    ['NIGHT', 'night'], ['MIDNIGHT', 'night'], ['PRE-DAWN', 'night'],
    ['DUSK', 'dusk'], ['DAWN', 'dusk'], ['EVENING', 'dusk'], ['SUNSET', 'dusk'],
    ['SUNRISE', 'dusk'], ['MAGIC HOUR', 'dusk'], ['night', 'night'],
  ] as const)('%s is %s', (time, tone) => {
    expect(frameTone(time)).toBe(tone);
  });

  it('no parsed time, or a word outside the vocabulary, is unknown — never guessed', () => {
    expect(frameTone(null)).toBe('unknown');
    expect(frameTone('')).toBe('unknown');
    expect(frameTone('CONTINUOUS')).toBe('unknown');
    expect(frameTone('DAY 12')).toBe('unknown');
  });
});

describe('frameChip: parsed fields only, no dash', () => {
  const heading = (slug: string, timeOfDayRaw: string | null = null) => ({ slug, timeOfDayRaw });
  it('both, one, or neither', () => {
    expect(frameChip({ ...heading('INT. KITCHEN - NIGHT', 'NIGHT'), intExt: 'INT', timeOfDay: 'NIGHT', timeOfDayInherited: false }))
      .toEqual({ day: null, intExt: 'INT', time: 'NIGHT', inherited: false });
    expect(frameChip({ ...heading('KITCHEN - CONTINUOUS', 'CONTINUOUS'), intExt: null, timeOfDay: 'DAY', timeOfDayInherited: true }))
      .toEqual({ day: null, intExt: null, time: 'DAY', inherited: true });
    expect(frameChip({ ...heading('EXT. YARD'), intExt: 'EXT', timeOfDay: null, timeOfDayInherited: false }))
      .toEqual({ day: null, intExt: 'EXT', time: null, inherited: false });
    expect(frameChip({ ...heading('KITCHEN'), intExt: null, timeOfDay: null, timeOfDayInherited: false })).toBeNull();
  });

  it('a heading that prints only its story day gets a chip of that day, and nothing invented beside it', () => {
    const series = { ...heading('DAY 3 OLD HOUSE'), intExt: null, timeOfDay: null, timeOfDayInherited: false };
    expect(printedDay(series)).toBe(3);
    expect(frameChip(series)).toEqual({ day: 3, intExt: null, time: null, inherited: false });
    expect(chipLead({ day: 3, intExt: null })).toBe('DAY 3');
    expect(chipLead({ day: 12, intExt: 'INT' })).toBe('DAY 12 · INT');
    expect(chipLead({ day: null, intExt: 'EXT' })).toBe('EXT');
    expect(chipLead({ day: null, intExt: null })).toBe('');
  });

  it('a time of day is never read as a story day, and a neighbour\'s day never reaches this heading', () => {
    expect(printedDay({ slug: 'INT. KITCHEN - DAY', timeOfDay: 'DAY', timeOfDayRaw: 'DAY', timeOfDayInherited: false })).toBeNull();
    expect(printedDay({ slug: 'EXT. YARD - NIGHT', timeOfDay: 'NIGHT', timeOfDayRaw: 'NIGHT', timeOfDayInherited: false })).toBeNull();
  });
});

describe('castCircles: faces for the people on screen', () => {
  it('fourteen on screen and one voice: four circles, ten more, fifteen speaking, one voice', () => {
    const characters = [
      ...Array.from({ length: 14 }, (_, i) => person(`GUEST ${String.fromCharCode(65 + i)}`)),
      person('NARRATOR', false),
    ];
    const cast = castCircles({ characters });
    expect(cast.circles).toHaveLength(4);
    expect(cast.circles.map((c) => c.name)).toEqual(['GUEST A', 'GUEST B', 'GUEST C', 'GUEST D']);
    expect(cast.more).toBe(10);
    expect(cast.voiceOnly).toBe(1);
    expect(cast.speaking).toBe(15);
  });

  it('a voice-only cue is never drawn as a face', () => {
    const cast = castCircles({ characters: [person('NARRATOR', false), person('VESNA')] });
    expect(cast.circles.map((c) => c.name)).toEqual(['VESNA']);
    expect(cast.voiceOnly).toBe(1);
    expect(cast.speaking).toBe(2);
  });

  it('nobody speaking is zero everywhere, not a missing value', () => {
    expect(castCircles({ characters: [] })).toEqual({ circles: [], more: 0, voiceOnly: 0, speaking: 0 });
  });

  it('keys are unique within a scene, and stable for the same scene', () => {
    const characters = [person('VESNA'), person('VESNA'), person('DRAGUTIN MILOSAVLJEVIC')];
    const a = castCircles({ characters }).circles.map((c) => c.key);
    const b = castCircles({ characters }).circles.map((c) => c.key);
    expect(new Set(a).size).toBe(3);
    expect(a).toEqual(b);
  });

  it('the same name keeps the same colour, within 0–7', () => {
    const one = castCircles({ characters: [person('VESNA')] }).circles[0];
    const two = castCircles({ characters: [person('ALEXEI'), person('VESNA')] }).circles[1];
    expect(one?.tone).toBe(two?.tone);
    expect(one?.tone).toBeGreaterThanOrEqual(0);
    expect(one?.tone).toBeLessThan(8);
  });
});

describe('initialsOf', () => {
  it('first and last word, extension dropped', () => {
    expect(initialsOf('DRAGUTIN MILOSAVLJEVIC')).toBe('DM');
    expect(initialsOf('VESNA')).toBe('V');
    expect(initialsOf("VESNA (CONT'D)")).toBe('V');
    expect(initialsOf('MRS. O\'BRIEN')).toBe('MO');
    expect(initialsOf('GUARD 2')).toBe('G2');
  });

  it('a Devanagari conjunct, and a letter with its vowel sign, stay one character', () => {
    expect(initialsOf('क्षमा')).toBe('क्ष');
    expect(initialsOf('स्नेहा राव')).toBe('स्नेरा');
    // Nothing left dangling: no initial ends in a virama.
    expect(initialsOf('क्षमा').endsWith('्')).toBe(false);
  });

  it('upper-cases by locale rules and leaves a caseless script alone', () => {
    expect(initialsOf('élodie marsh')).toBe('ÉM');
    expect(initialsOf('श्री')).toBe('श्री');
  });

  it('no letter or digit gives no initials', () => {
    expect(initialsOf('')).toBe('');
    expect(initialsOf('— (V.O.)')).toBe('');
  });
});

describe('scriptOf', () => {
  it('names Devanagari, and nothing else', () => {
    expect(scriptOf('INT. घर - रात')).toBe('deva');
    expect(scriptOf('INT. WAR ROOM - NIGHT')).toBeNull();
    expect(scriptOf('')).toBeNull();
  });
});

describe('lengthText: never a silent gap, never without its source', () => {
  it('measured and estimated carry their source', () => {
    expect(lengthText({ eighths: 26, eighthsSource: 'measured' }))
      .toEqual({ kind: 'measured', text: '3 2/8', source: 'meas.' });
    expect(lengthText({ eighths: 3, eighthsSource: 'estimated' }))
      .toEqual({ kind: 'estimated', text: '3/8', source: 'est.' });
  });

  it('0/8 is "length not recorded", not a missing row', () => {
    expect(lengthText({ eighths: 0, eighthsSource: 'measured' }))
      .toEqual({ kind: 'unrecorded', text: 'length not recorded' });
    expect(lengthText({ eighths: null, eighthsSource: null }).text).toBe('length not recorded');
  });

  it('a scene that is not in the script has no length to state', () => {
    expect(lengthText({ eighths: null, eighthsSource: 'unmeasurable' }))
      .toEqual({ kind: 'unmeasurable', text: 'not in the script' });
  });
});

describe('stepScene and neighbours: by id, clamped', () => {
  const ids = ['s-a', 's-b', 's-c'];

  it('steps by identity', () => {
    expect(stepScene(ids, 's-b', 1)).toBe('s-c');
    expect(stepScene(ids, 's-b', -1)).toBe('s-a');
  });

  it('clamps at both ends', () => {
    expect(stepScene(ids, 's-c', 1)).toBe('s-c');
    expect(stepScene(ids, 's-a', -1)).toBe('s-a');
  });

  it('from an unknown id or none: forward is the first scene, back the last', () => {
    expect(stepScene(ids, 'gone', 1)).toBe('s-a');
    expect(stepScene(ids, null, -1)).toBe('s-c');
    expect(stepScene([], 's-a', 1)).toBeNull();
  });

  it('neighbours are null at the ends and for a scene not on the sheet', () => {
    expect(neighbours(ids, 's-a')).toEqual({ prev: null, next: 's-b' });
    expect(neighbours(ids, 's-c')).toEqual({ prev: 's-b', next: null });
    expect(neighbours(ids, 'gone')).toEqual({ prev: null, next: null });
  });
});

describe('readLines: the opening of the scene, verbatim', () => {
  it('skips blank lines, keeps the body position, and says when there is more', () => {
    const elements: Pick<Scene['bodyElements'][number], 'type' | 'text'>[] = [
      { type: 'action', text: 'The room is cold.' },
      { type: 'action', text: '   ' },
      { type: 'character', text: 'VESNA' },
      { type: 'dialogue', text: 'Close the door.' },
    ];
    const read = readLines(elements, 2);
    expect(read.lines).toEqual([
      { at: 0, type: 'action', text: 'The room is cold.' },
      { at: 2, type: 'character', text: 'VESNA' },
    ]);
    expect(read.more).toBe(true);
    expect(readLines(elements, 6).more).toBe(false);
  });

  it('an empty scene reads as nothing, with nothing more', () => {
    expect(readLines([])).toEqual({ lines: [], more: false });
  });
});

describe('a frame for a whole scene', () => {
  it('composes from a scene row without touching its text', () => {
    const scene = {
      displayNumber: null, index: 0, slug: 'KITCHEN', intExt: null, timeOfDay: null, timeOfDayRaw: null,
      timeOfDayInherited: false, characters: [], eighths: 8, eighthsSource: 'estimated',
    } satisfies Partial<Scene>;
    expect(frameLabel(scene, false).text).toBe('#1');
    expect(frameTone(scene.timeOfDay)).toBe('unknown');
    expect(frameChip(scene)).toBeNull();
    expect(lengthText(scene)).toEqual({ kind: 'estimated', text: '1', source: 'est.' });
  });
});

describe('sceneMatches: sir\'s "Find a scene or character" box', () => {
  type Findable = Pick<Scene, 'displayNumber' | 'index' | 'slug' | 'characters'>;
  const scenes: Findable[] = [
    { displayNumber: '4', index: 3, slug: 'INT. KITCHEN - DAY', characters: [person('VESNA')] },
    { displayNumber: '14', index: 13, slug: 'EXT. HARBOUR WALL - NIGHT', characters: [person('DRAGUTIN MILOSAVLJEVIC'), person('NARRATOR', false)] },
    { displayNumber: '47A', index: 46, slug: 'INT. ROOM 4B - DUSK', characters: [] },
    { displayNumber: null, index: 47, slug: 'आंतरिक. पुराना घर - रात', characters: [person('क्षमा')] },
  ];
  const find = (query: string, showNumbers = true): (string | null)[] =>
    scenes.filter((s) => sceneMatches(s, query, showNumbers)).map((s) => s.displayNumber);

  it('nothing typed, or only a #, finds every scene', () => {
    expect(find('')).toHaveLength(scenes.length);
    expect(find('   ')).toHaveLength(scenes.length);
    expect(find('#')).toHaveLength(scenes.length);
  });

  it('a label is matched whole: 4 is scene 4 and never scene 14, though a heading may still hold it', () => {
    // Scene 47A answers "4" through its heading (ROOM 4B), not its label.
    expect(find('4')).toEqual(['4', '47A']);
    expect(find('14')).toEqual(['14']);
    expect(find('47a')).toEqual(['47A']);
    expect(find('#47A')).toEqual(['47A']);
  });

  it('a heading is found by any run of its words, typed in any case', () => {
    expect(find('kitchen')).toEqual(['4']);
    expect(find('harbour wa')).toEqual(['14']);
    expect(find('HARBOUR   WALL')).toEqual(['14']);
    expect(find('- night')).toEqual(['14']);
  });

  it('a character is found by part of the cue, voices included', () => {
    expect(find('ves')).toEqual(['4']);
    expect(find('milosav')).toEqual(['14']);
    expect(find('narrator')).toEqual(['14']);
  });

  it('Devanagari is found by its letters, composed the same way', () => {
    expect(find('पुराना')).toEqual([null]);
    expect(find('क्षमा')).toEqual([null]);
    // The same letter typed two ways — one code point, or a letter and its nukta — is found either way.
    const oneWay = { displayNumber: '9', index: 8, slug: 'INT. \u095B\u0930\u093E - DAY', characters: [] };
    const otherWay = { ...oneWay, slug: 'INT. \u091C\u093C\u0930\u093E - DAY' };
    expect(sceneMatches(oneWay, '\u091C\u093C\u0930\u093E', true)).toBe(true);
    expect(sceneMatches(otherWay, '\u095B\u0930\u093E', true)).toBe(true);
  });

  it('an unnumbered scene is never found by a number it does not have', () => {
    // Index 47 would be #48 in an unnumbered script; in this numbered one it has no number.
    expect(find('48')).toEqual([]);
    expect(find('no number')).toEqual([]);
  });

  it('in a script that numbers nothing, our #N is the label, with or without the #', () => {
    const ours = scenes.map((s) => ({ ...s, displayNumber: null }));
    const hits = (q: string): number[] => ours.filter((s) => sceneMatches(s, q, false)).map((s) => s.index);
    // With the #, only the label; without it, the heading ROOM 4B answers too.
    expect(hits('#4')).toEqual([3]);
    expect(hits('4')).toEqual([3, 46]);
    expect(hits('48')).toEqual([47]);
    expect(hits('#48')).toEqual([47]);
  });

  it('a word nothing holds finds nothing', () => {
    expect(find('zz')).toEqual([]);
  });

  it('foldForFind ignores case and spacing, never the letters', () => {
    expect(foldForFind('  Room   4b ')).toBe('ROOM 4B');
    expect(foldForFind('élodie')).toBe('ÉLODIE');
  });
});

describe('locationCount: the places the parsed scenes are set in', () => {
  it('counts each place once, and never an added scene or a place the parser did not read', () => {
    expect(locationCount([
      { location: 'KITCHEN', origin: 'parsed' },
      { location: 'KITCHEN', origin: 'merged' },
      { location: 'HARBOUR WALL', origin: 'parsed' },
      { location: 'NEW PLACE', origin: 'added' },
      { location: null, origin: 'parsed' },
      { location: '  ', origin: 'parsed' },
    ])).toBe(2);
  });

  it('is zero when no place was read — which the page does not print', () => {
    expect(locationCount([{ location: null, origin: 'parsed' }])).toBe(0);
    expect(locationCount([])).toBe(0);
  });
});

describe('bandName: the band button says what the band shows', () => {
  type Named = Parameters<typeof bandName>[0];
  const plain: Named = {
    slug: 'INT. KITCHEN - NIGHT', intExt: 'INT', timeOfDay: 'NIGHT', timeOfDayRaw: 'NIGHT', timeOfDayInherited: false,
    sceneKind: 'standard', intercutWith: [], origin: 'parsed', approvedAt: null, revisionMarked: false,
  };
  const printed = frameLabel({ displayNumber: '3', index: 2 }, true);

  it('a plain scene is its label and its heading, and the heading is not said twice', () => {
    expect(bandName(plain, printed)).toBe('scene 3: INT. KITCHEN - NIGHT');
  });

  it('a time the heading does not print is said, with where it came from', () => {
    const carried = { ...plain, slug: 'INT. KITCHEN - CONTINUOUS', timeOfDayInherited: true };
    expect(bandName(carried, printed)).toBe('scene 3: INT. KITCHEN - CONTINUOUS, NIGHT carried from the previous scene');
  });

  it('every mark on the band is in the name, in the order the eye meets it', () => {
    const marked: Named = {
      ...plain, slug: 'INT. HALL - DAY', timeOfDay: 'DAY', origin: 'added', sceneKind: 'intercut',
      intercutWith: ['ROOM 2', 'ROOF'], approvedAt: '2026-12-01T10:00:00Z', revisionMarked: true,
    };
    const ours = frameLabel({ displayNumber: null, index: 3 }, false);
    expect(bandName(marked, ours)).toBe(
      'scene #4: INT. HALL - DAY, added by hand, intercut, also plays at ROOM 2 and ROOF, approved, a line carries a revision mark',
    );
  });

  it('a kind with nowhere else to play is the kind alone', () => {
    expect(bandName({ ...plain, sceneKind: 'montage' }, printed)).toBe('scene 3: INT. KITCHEN - NIGHT, montage');
  });

  it('no heading and no number are said, never left blank', () => {
    const bare = { ...plain, slug: '  ', intExt: null, timeOfDay: null };
    expect(bandName(bare, frameLabel({ displayNumber: null, index: 0 }, true))).toBe(`scene with no number: ${NO_HEADING}`);
  });
});

describe('operationName: what Undo and Redo would act on, in words', () => {
  const list = [
    { id: 'a', displayNumber: '3', index: 2 },
    { id: 'b', displayNumber: '4', index: 3 },
  ];

  it('names a merge by its scenes, labelled as their frames are', () => {
    expect(operationName({ kind: 'merge', sceneIds: ['a', 'b'] }, list, true)).toBe('the merge of scene 3 and scene 4');
    const ours = list.map((s) => ({ ...s, displayNumber: null }));
    expect(operationName({ kind: 'merge', sceneIds: ['a', 'b'] }, ours, false)).toBe('the merge of scene #3 and scene #4');
  });

  it('names an add by the scene it follows, and an approval by its scene', () => {
    expect(operationName({ kind: 'add', afterSceneId: 'b', slug: 'INT. ROOM 1 - DAY', body: '' }, list, true))
      .toBe('the scene added after scene 4');
    expect(operationName({ kind: 'approve', sceneId: 'a' }, list, true)).toBe('the approval of scene 3');
  });

  it('says a scene is gone rather than giving it a number it no longer has', () => {
    expect(operationName({ kind: 'approve', sceneId: 'merged-away' }, list, true))
      .toBe('the approval of a scene no longer in the list');
    expect(operationName({ kind: 'tag' }, list, true)).toBe('the last change made here');
  });
});

describe('printScope: a printed sheet says when it is not every frame', () => {
  it('says nothing when the sheet is every frame and nothing narrowed it', () => {
    expect(printScope(66, 66, null, '')).toBeNull();
    expect(printScope(66, 66, null, '   ')).toBeNull();
  });

  it('says how many of how many, and the character and the find that narrowed them', () => {
    expect(printScope(12, 66, 'VESNA', '')).toBe('12 of 66 frames: the scenes VESNA speaks in');
    expect(printScope(3, 66, null, ' kitchen ')).toBe('3 of 66 frames: matching “kitchen”');
    expect(printScope(2, 66, 'DRAGUTIN MILOSAVLJEVIC', 'night'))
      .toBe('2 of 66 frames: the scenes DRAGUTIN MILOSAVLJEVIC speaks in, matching “night”');
  });

  it('still says it is not every frame when nothing names why', () => {
    expect(printScope(5, 66, null, '')).toBe('5 of 66 frames: not every frame is on this sheet');
  });

  it('says a narrowing even when it happens to hold every frame', () => {
    expect(printScope(4, 4, 'VESNA', '')).toBe('4 of 4 frames: the scenes VESNA speaks in');
  });
});

describe('mergeRefusal and addAfterRefusal: what the gap column and merge mode refuse, before the server must', () => {
  it('an omitted scene is never merged: its number stays for the schedule', () => {
    expect(mergeRefusal({ omitted: true, origin: 'parsed' })).toMatch(/omitted/);
  });

  it('a scene added by hand is never merged: only parsed scenes resolve', () => {
    expect(mergeRefusal({ omitted: false, origin: 'added' })).toMatch(/added by hand/);
  });

  it('a parsed or merged scene can be merged', () => {
    expect(mergeRefusal({ omitted: false, origin: 'parsed' })).toBeNull();
    expect(mergeRefusal({ omitted: false, origin: 'merged' })).toBeNull();
  });

  it('a scene can be added after any scene the parser found, an omitted one included, and never after an added one', () => {
    expect(addAfterRefusal({ origin: 'parsed' })).toBeNull();
    expect(addAfterRefusal({ origin: 'merged' })).toBeNull();
    expect(addAfterRefusal({ origin: 'added' })).toMatch(/after a scene the parser found/);
  });
});

describe('readAddPreview: a refusal is never read as a number', () => {
  it('reads the number the server previewed, or that the script numbers nothing', () => {
    expect(readAddPreview(true, 200, { displayNumber: '47A' })).toEqual({ kind: 'number', displayNumber: '47A' });
    expect(readAddPreview(true, 200, { displayNumber: null })).toEqual({ kind: 'number', displayNumber: null });
  });

  it('says the server\'s own words for a refusal, never "will be undefined"', () => {
    const refused = readAddPreview(false, 409, {
      error: 'anchor_not_parsed', message: 'A scene can only be added after a scene the parser found.',
    });
    expect(refused).toEqual({ kind: 'none', message: 'A scene can only be added after a scene the parser found.' });
    expect(readAddPreview(false, 400, { error: 'scene not in this breakdown' }))
      .toEqual({ kind: 'none', message: 'scene not in this breakdown' });
    expect(readAddPreview(false, 502, null)).toEqual({ kind: 'none', message: 'the number could not be previewed (502)' });
  });

  it('an answer with no number in it is not a number', () => {
    expect(readAddPreview(true, 200, {})).toEqual({ kind: 'none', message: 'the number could not be previewed (200)' });
    expect(readAddPreview(true, 200, { displayNumber: 7 })).toEqual({ kind: 'none', message: 'the number could not be previewed (200)' });
  });
});

describe('missingRefs: what a stored operation names that the page no longer has', () => {
  const list = [{ id: 'a' }, { id: 'b' }];

  it('finds nothing missing while every scene it names is on the page', () => {
    expect(missingRefs({ kind: 'merge', sceneIds: ['a', 'b'] }, list)).toEqual([]);
    expect(missingRefs({ kind: 'add', afterSceneId: 'b', slug: 'INT. ROOM 1 - DAY', body: '' }, list)).toEqual([]);
    expect(missingRefs({ kind: 'approve', sceneId: 'a' }, list)).toEqual([]);
  });

  it('names the ids a re-parse replaced, for every kind Redo writes', () => {
    expect(missingRefs({ kind: 'merge', sceneIds: ['old-1', 'b', 'old-2'] }, list)).toEqual(['old-1', 'old-2']);
    expect(missingRefs({ kind: 'add', afterSceneId: 'old-1', slug: 'INT. ROOM 1 - DAY', body: '' }, list)).toEqual(['old-1']);
    expect(missingRefs({ kind: 'approve', sceneId: 'old-1' }, list)).toEqual(['old-1']);
  });
});

describe('NO_HEADING and unreadFact: what was not READ, never a claim about the script', () => {
  it('an empty heading is "no heading found": the parser found none, which is not the script having none', () => {
    expect(NO_HEADING).toBe('no heading found');
  });

  it('a heading fact the parser did not read says so; an added scene says it was never read from a script', () => {
    expect(unreadFact({ origin: 'parsed' })).toBe('not read from the heading');
    expect(unreadFact({ origin: 'merged' })).toBe('not read from the heading');
    expect(unreadFact({ origin: 'added' })).toBe('added by hand, not read from a script');
  });
});
