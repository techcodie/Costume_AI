/**
 * A JOINT CUE IS NOT A CAST MEMBER WHEN THE PARSER SPLIT IT.
 *
 * `VESNA AND DRAGUTIN MILOSAVLJEVIC` printed as a cue means the two say the line together. The parser credits both
 * names when each speaks alone somewhere in the script (`creditJointCues`), and the stored cast carries the joint cue
 * on each name in `jointCues`. The joint cue still owns its lines (`attributeSpeech` gives them to the joint cue's
 * identity), so a union of "stored cast" and "every attributed speaker" put the joint cue back as one more person —
 * a costume list gaining somebody who does not exist.
 *
 * A joint cue the parser did NOT split (`PETYA AND OSIPOV`: neither name speaks alone) is stored as printed, as a
 * cast member, and stays one.
 *
 * Corpus vocabulary only (test/corpus/scripts/text-joint-cue.txt), and two joint scenes, so a fix that reads only the
 * first scene's joint cues cannot pass.
 */
import { describe, expect, it } from 'vitest';

import type { BodyElement, Scene, SceneCharacter } from '../lib/api';
import { charactersOf } from '../lib/character-script';

const person = (cue: string, jointCues: string[] = [], lineCount = 1): SceneCharacter => ({
  cue, speaking: true, physicallyPresent: true, extensions: [], lineCount, jointCues,
});

const speech = (cue: string, line: string): BodyElement[] => [
  { type: 'character', text: cue },
  { type: 'dialogue', text: line },
];

const scene = (id: string, characters: SceneCharacter[], bodyElements: BodyElement[]): Scene =>
  ({ id, characters, bodyElements }) as Scene;

const JOINT = 'VESNA AND DRAGUTIN MILOSAVLJEVIC';

const SCENES: Scene[] = [
  scene('s1', [person('VESNA'), person('DRAGUTIN MILOSAVLJEVIC')], [
    ...speech('VESNA', 'You promised the boat would wait.'),
    ...speech('DRAGUTIN MILOSAVLJEVIC', 'I promised to ask it.'),
  ]),
  scene('s2', [
    person('SERGEI', [], 2),
    person('VESNA', [JOINT], 0),
    person('DRAGUTIN MILOSAVLJEVIC', [JOINT], 0),
    person('PETYA AND OSIPOV'),
  ], [
    ...speech('SERGEI', 'Who let it go?'),
    ...speech(JOINT, 'Not us.'),
    ...speech('PETYA AND OSIPOV', 'We heard nothing.'),
    ...speech('SERGEI', 'Then nobody heard anything.'),
  ]),
  // A second joint scene, the joint cue printed with an extension this time.
  scene('s3', [person('VESNA', [JOINT], 0), person('DRAGUTIN MILOSAVLJEVIC', [JOINT], 0)], [
    ...speech(`${JOINT} (CONT'D)`, 'Not us.'),
  ]),
];

describe('a joint cue the parser split', () => {
  const cast = charactersOf(SCENES);
  const byKey = new Map(cast.map((c) => [c.key, c]));

  it('is not a cast member of its own, in any scene', () => {
    expect(cast).toHaveLength(4);
    expect([...byKey.keys()].sort()).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'PETYA AND OSIPOV', 'SERGEI', 'VESNA']);
    expect(byKey.has(JOINT)).toBe(false);
  });

  it('credits each name with the scenes it spoke in together', () => {
    expect(byKey.get('VESNA')?.sceneIds).toEqual(['s1', 's2', 's3']);
    expect(byKey.get('DRAGUTIN MILOSAVLJEVIC')?.sceneIds).toEqual(['s1', 's2', 's3']);
  });

  it("counts a line spoken together to neither name, as the parser's lineCount does", () => {
    expect(byKey.get('VESNA')?.lines).toBe(1);
    expect(byKey.get('DRAGUTIN MILOSAVLJEVIC')?.lines).toBe(1);
    expect(byKey.get('SERGEI')?.lines).toBe(2);
  });

  it('keeps a joint cue the parser did not split, as printed', () => {
    expect(byKey.get('PETYA AND OSIPOV')?.sceneIds).toEqual(['s2']);
  });
});
