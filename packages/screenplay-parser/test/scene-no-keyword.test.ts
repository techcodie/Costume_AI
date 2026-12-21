/**
 * `SCENE NO. 1 - INT. …` — the scene keyword with the word NO. between it and
 * the number.
 *
 * Found by the synthetic script x8-scene-no-scene-numbers (8 scenes): the
 * parser returned NO SCENES AT ALL, in both its PDF and its text form, with
 * style `none`. Its twins x7 (`SC. n - `) and x9 (`SCENE n - `) differ from it
 * only in that prefix and are read exactly. slug.scenekeyword.v1 wanted a
 * digit straight after the keyword, so `NO.` stopped every heading, and
 * slug.intext.v1 wants INT/EXT first on the line, so nothing else took them.
 *
 * The source is invented, in the corpus's anonymised vocabulary.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const scene = (heading: string, who: string, says: string): string[] => [
  heading,
  '',
  `${who} stands by the window.`,
  '',
  `${CUE}${who}`,
  `${DIALOGUE}${says}`,
  '',
  '',
];

describe('SCENE NO. <n> before the heading', () => {
  it('reads every heading, with the number printed for it and the keyword kept out of the slug', async () => {
    const source = [
      ...scene("SCENE NO. 1 - INT. VESNA'S FLAT - NIGHT", 'VESNA', 'Turn it up.'),
      ...scene('SCENE NO. 2 - EXT. TRUCK DEPOT - DAY', 'DRAGUTIN MILOSAVLJEVIC', 'You are late.'),
      ...scene('SCENE NO. 3 - INT. TRAM DEPOT OFFICE - NIGHT', 'ALEXEI', 'The roads were closed.'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.profile.style).toBe('scene_keyword');
    expect(r.scenes.map((s) => ({ n: s.displayNumber, slug: s.slug, who: s.characters.map((c) => c.cue) }))).toEqual([
      { n: '1', slug: "INT. VESNA'S FLAT - NIGHT", who: ['VESNA'] },
      { n: '2', slug: 'EXT. TRUCK DEPOT - DAY', who: ['DRAGUTIN MILOSAVLJEVIC'] },
      { n: '3', slug: 'INT. TRAM DEPOT OFFICE - NIGHT', who: ['ALEXEI'] },
    ]);
  });

  it('a word that merely begins with NO after the keyword is not the number word', async () => {
    // `SCENE NOTES` is not `SCENE NO.`: the number word must be followed by a
    // number, exactly as the keyword itself must.
    const source = [
      ...scene("SCENE 1 - INT. VESNA'S FLAT - NIGHT", 'VESNA', 'Turn it up.'),
      'SCENE NOTES 2 ARE ON THE BOARD.',
      '',
      ...scene('SCENE 2 - EXT. TRUCK DEPOT - DAY', 'ALEXEI', 'You are late.'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['1', '2']);
  });
});
