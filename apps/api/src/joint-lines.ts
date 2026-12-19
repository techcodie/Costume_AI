import { attributeSpeech, cueIdentity, type SpeechLine } from '@costume/screenplay-parser/speech';

/**
 * Dialogue lines spoken under a JOINT cue the parser split (0238).
 *
 * The parser counts a line spoken together to neither name (SceneCharacter.lineCount: one printed line cannot be two
 * people's count), so a sum of scene_characters.line_count leaves these lines out, and a scene whose only speech is
 * `VESNA AND DRAGUTIN MILOSAVLJEVIC` summed to 0. attributeSpeech gives each such line to the joint cue's identity,
 * and the cast carries that joint cue in jointCues, so a joint line is found by identity, never by its words.
 *
 * A joint cue the parser did NOT split is a cast member with its own line_count, carried by nobody's jointCues, and
 * is not counted here a second time.
 */
export function jointDialogueLines(scene: {
  characters: readonly { jointCues: readonly string[] }[];
  bodyElements: readonly SpeechLine[];
}): number {
  const joint = new Set<string>();
  for (const c of scene.characters) {
    for (const cue of c.jointCues) {
      const key = cueIdentity(cue);
      if (key !== null) joint.add(key);
    }
  }
  if (joint.size === 0) return 0;
  const speakers = attributeSpeech(scene.bodyElements);
  let lines = 0;
  scene.bodyElements.forEach((line, i) => {
    const who = speakers[i] ?? null;
    if (line.type === 'dialogue' && who !== null && joint.has(who)) lines += 1;
  });
  return lines;
}
