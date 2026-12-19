/**
 * A JOINT CUE IS TWO PEOPLE, NOT A THIRD ONE.
 *
 * Two characters speaking a line together are cued together: `ZOE AND KIKI`,
 * `ZOE & KIKI`. Taken as printed, the cue is one more roster entry, and a
 * costume list built on the roster gains a person who does not exist while
 * the two who spoke are missing from the scene.
 *
 * The parser splits a joint cue ONLY when every name in it is independently
 * a speaking cue somewhere in the same script — the script itself says those
 * are people. Otherwise nothing is known about the parts (`MR. AND MRS.
 * KAPOOR` is one couple, or a name containing AND), and the cue is left as
 * printed.
 *
 * Every name and line here is invented.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { attributeSpeech } from '../src/speech.js';
import type { ParseResult, SceneCharacter } from '../src/types.js';

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

/** A Fountain script: scene one has the joint cue, scene two whatever `elsewhere` says. */
function script(joint: string, elsewhere: string[], sameScene: string[] = []): string {
  return [
    'Title: Fitting',
    '',
    'INT. FITTING ROOM - NIGHT',
    '',
    'Two models in white robes, hair in rollers, wait by the rail.',
    '',
    'ODILE',
    'Who took the ivory gown?',
    '',
    ...sameScene,
    joint,
    'Not us!',
    'Never us.',
    '',
    'EXT. LOADING BAY - NIGHT',
    '',
    'Rain on the rails.',
    '',
    ...elsewhere,
  ].join('\n');
}

const ALONE = ['ZOE', 'I took it.', '', 'KIKI', 'She did.', ''];

async function parse(text: string): Promise<ParseResult> {
  const r = await parseScreenplay(utf8(text));
  expect(r.scenes.map((s) => s.slug), 'the planted script did not parse into its two scenes')
    .toEqual(['INT. FITTING ROOM - NIGHT', 'EXT. LOADING BAY - NIGHT']);
  return r;
}

const brief = (c: SceneCharacter | undefined): unknown =>
  c === undefined ? undefined : { cue: c.cue, speaking: c.speaking, lineCount: c.lineCount, jointCues: c.jointCues };

describe('a joint cue whose names each speak alone elsewhere', () => {
  it.each([['ZOE AND KIKI'], ['ZOE & KIKI'], ['ZOE AND KIKI (O.S.)']])(
    '%s credits both, and is not itself a cast member',
    async (joint) => {
      const r = await parse(script(joint, ALONE));
      expect(r.characters.map((c) => c.normalized).sort()).toEqual(['KIKI', 'ODILE', 'ZOE']);
      const cast = r.scenes[0]?.characters ?? [];
      // In order of first cue: the two speak at the joint cue's position.
      expect(cast.map((c) => c.cue)).toEqual(['ODILE', 'ZOE', 'KIKI']);
      const printed = joint.replace(/\s*\(.*\)$/, '');
      // Both spoke. The joint lines are not in either lineCount — one printed
      // line cannot be counted to two people — and the joint cue records it.
      expect(brief(cast[1])).toEqual({ cue: 'ZOE', speaking: true, lineCount: 0, jointCues: [printed] });
      expect(brief(cast[2])).toEqual({ cue: 'KIKI', speaking: true, lineCount: 0, jointCues: [printed] });
    },
  );

  it('a comma list with AND credits every name', async () => {
    const r = await parse(script('ZOE, KIKI AND LENA', [...ALONE, 'LENA', 'And me.', '']));
    expect(r.scenes[0]?.characters.map((c) => c.cue)).toEqual(['ODILE', 'ZOE', 'KIKI', 'LENA']);
    expect(r.characters.map((c) => c.normalized).sort()).toEqual(['KIKI', 'LENA', 'ODILE', 'ZOE']);
  });

  it('merges into a name that also speaks alone in the same scene, keeping its own line count', async () => {
    const r = await parse(script('ZOE AND KIKI', ALONE, ['ZOE', 'It was here an hour ago.', '']));
    const cast = r.scenes[0]?.characters ?? [];
    expect(cast.map((c) => c.cue)).toEqual(['ODILE', 'ZOE', 'KIKI']);
    expect(brief(cast[1])).toEqual({ cue: 'ZOE', speaking: true, lineCount: 1, jointCues: ['ZOE AND KIKI'] });

    // The per-line rule agrees with every cast member's count: the joint
    // lines are attributed to the joint cue, which is nobody's count.
    const scene = r.scenes[0];
    if (scene === undefined) throw new Error('scene asserted above');
    const lines = r.lines.slice(scene.lineStart, scene.lineEnd + 1);
    const who = attributeSpeech(lines);
    for (const c of cast) {
      const attributed = lines.filter((l, i) => l.type === 'dialogue' && who[i] === c.normalized).length;
      expect(attributed, c.cue).toBe(c.lineCount);
    }
  });
});

describe('a joint cue the script does not vouch for', () => {
  it('stays as printed when one of its names never speaks alone', async () => {
    const r = await parse(script('ZOE AND MARGO', ALONE));
    expect(r.characters.map((c) => c.normalized).sort()).toEqual(['KIKI', 'ODILE', 'ZOE', 'ZOE AND MARGO']);
    expect(r.scenes[0]?.characters.find((c) => c.cue === 'ZOE AND MARGO')?.jointCues).toBeUndefined();
  });

  it('stays as printed when a name is cued alone but never speaks', async () => {
    // A cue with only a parenthetical under it is a person in the scene, but
    // not a speaking cue — not enough to vouch that the name is one speaker.
    const r = await parse(script('ZOE AND KIKI', ['ZOE', 'I took it.', '', 'KIKI', '(shrugs)', '']));
    expect(r.characters.map((c) => c.normalized)).toContain('ZOE AND KIKI');
  });

  it('leaves a cue with no AND or & alone', async () => {
    const r = await parse(script('THE TWINS', ALONE));
    expect(r.characters.map((c) => c.normalized)).toContain('THE TWINS');
  });
});
