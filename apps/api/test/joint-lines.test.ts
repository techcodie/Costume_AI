/**
 * A SCENE WHOSE ONLY SPEECH IS A JOINT CUE IS NOT SILENT.
 *
 * Scene Research summed scene_characters.line_count for a scene's dialogue. The parser counts a line spoken
 * together under a split joint cue to neither name (SceneCharacter.lineCount), so a scene whose only speech was
 * `VESNA AND DRAGUTIN MILOSAVLJEVIC` summed to 0 and read as "silent". `jointDialogueLines` counts those lines by
 * identity: attributeSpeech gives them to the joint cue, and the cast carries the joint cue in jointCues (0238).
 *
 * Database-free. Corpus vocabulary only (test/corpus/scripts/text-joint-cue.txt).
 */
import { describe, expect, it } from 'vitest';

import { jointDialogueLines } from '../src/joint-lines.js';

const JOINT = 'VESNA AND DRAGUTIN MILOSAVLJEVIC';
const member = (jointCues: string[] = []) => ({ jointCues });
const speech = (cue: string, ...lines: string[]) => [
  { type: 'character', text: cue },
  ...lines.map((text) => ({ type: 'dialogue', text })),
];

describe('jointDialogueLines', () => {
  it('counts the dialogue under a split joint cue, extension and all', () => {
    expect(jointDialogueLines({
      characters: [member([JOINT]), member([JOINT])],
      bodyElements: [
        { type: 'action', text: 'The last ferry is already a light on the water.' },
        ...speech(JOINT, 'Not us.'),
        ...speech(`${JOINT} (CONT'D)`, 'Not us.', 'Not ever.'),
      ],
    })).toBe(3);
  });

  it('counts nothing for a cue the cast counts itself: a name alone, or a joint cue kept as printed', () => {
    expect(jointDialogueLines({
      characters: [member(), member(), member()],
      bodyElements: [
        ...speech('SERGEI', 'Who let it go?'),
        ...speech('PETYA AND OSIPOV', 'We heard nothing.'),
      ],
    })).toBe(0);
  });

  it('counts only the joint lines in a scene that has both', () => {
    expect(jointDialogueLines({
      characters: [member(), member([JOINT]), member([JOINT])],
      bodyElements: [
        ...speech('SERGEI', 'Who let it go?'),
        { type: 'parenthetical', text: '(together)' },
        ...speech(JOINT, 'Not us.'),
        ...speech('SERGEI', 'Then nobody heard anything.'),
      ],
    })).toBe(1);
  });
});
