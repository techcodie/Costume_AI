/**
 * `SCENE 5.1 - INT. …` — a scene keyword whose number carries a dot.
 *
 * Found by the synthetic script x11-episode-dot-scene-numbers (8 scenes): all
 * eight were found, but every one came back numbered `5` with the heading
 * `1 - INT. …`, `2 - EXT. …`, and a duplicate-number warning. The number
 * stopped at the dot, and the rest of the printed number became the heading.
 *
 * The number is kept EXACTLY as printed. Whether `5.1` means episode 5 scene
 * 1 is not the parser's question: it never renumbers, and a printed number is
 * a production's identifier for the scene.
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

describe('SCENE <n>.<n> before the heading', () => {
  it('keeps the whole printed number, and keeps it out of the heading', async () => {
    const source = [
      ...scene("SCENE 5.1 - INT. VESNA'S FLAT - NIGHT", 'VESNA', 'Turn it up.'),
      ...scene('SCENE 5.2 - EXT. TRUCK DEPOT - DAY', 'DRAGUTIN MILOSAVLJEVIC', 'You are late.'),
      ...scene('SCENE 5.10 - INT. TRAM DEPOT OFFICE - NIGHT', 'ALEXEI', 'The roads were closed.'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.profile.style).toBe('scene_keyword');
    expect(r.scenes.map((s) => ({ n: s.displayNumber, slug: s.slug }))).toEqual([
      { n: '5.1', slug: "INT. VESNA'S FLAT - NIGHT" },
      { n: '5.2', slug: 'EXT. TRUCK DEPOT - DAY' },
      { n: '5.10', slug: 'INT. TRAM DEPOT OFFICE - NIGHT' },
    ]);
    expect(r.warnings.map((w) => w.code)).not.toContain('duplicate_scene_number');
  });

  it('a dot that ends the number is still a separator, not part of it', async () => {
    // `SC 4. INT. …` (j-indian-short-a4): the dot is followed by a space, not
    // a digit, so the number is 4 and the heading starts at INT.
    const source = [
      ...scene("SC 4. INT. VESNA'S FLAT - NIGHT", 'VESNA', 'Turn it up.'),
      ...scene('SC 5. EXT. TRUCK DEPOT - DAY', 'ALEXEI', 'You are late.'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.scenes.map((s) => ({ n: s.displayNumber, slug: s.slug }))).toEqual([
      { n: '4', slug: "INT. VESNA'S FLAT - NIGHT" },
      { n: '5', slug: 'EXT. TRUCK DEPOT - DAY' },
    ]);
  });
});
