/**
 * NOTHING ABOVE THE FIRST HEADING BELONGS TO A SCENE — AND THAT IS SAID.
 *
 * Found by review: one unrecognised heading left everything above the next
 * one in no scene. Ten scenes and their cast vanished from a keyword script
 * and no warning said so. Whatever the cause — a cold open the script never
 * headed, a heading the parser could not read — a cue above the first scene
 * is a speaker in no scene's cast, and the parse now says how many, by line.
 *
 * Sources are invented, in the corpus's anonymised vocabulary.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { withDisabled } from '../src/mutation.js';

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const COLD_OPEN = [
  'Black. A tram bell, far off.',
  '',
  `${CUE}VESNA (V.O.)`,
  `${DIALOGUE}Every night the same tram.`,
  '',
  `${CUE}ALEXEI (V.O.)`,
  `${DIALOGUE}And every night you take it.`,
  '',
  'INT. TRAM - NIGHT',
  '',
  'Vesna sits alone at the back.',
  '',
  `${CUE}DRAGUTIN`,
  `${DIALOGUE}Tickets.`,
  '',
  'EXT. TRAM STOP - NIGHT',
  '',
  `${CUE}DRAGUTIN`,
  `${DIALOGUE}Last stop.`,
  '',
].join('\n');

describe('cues above the first scene heading', () => {
  it('are counted and placed by line, and their text is not quoted', async () => {
    const r = await parseScreenplay(COLD_OPEN);
    expect(r.scenes).toHaveLength(2);
    const w = r.warnings.filter((x) => x.code === 'content_before_first_scene');
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/^2 character cues above the first scene heading/);
    expect(w[0]?.message).not.toMatch(/VESNA|ALEXEI/);
  });

  it('a script that starts on its heading says nothing', async () => {
    const r = await parseScreenplay(COLD_OPEN.split('\n').slice(8).join('\n'));
    expect(r.scenes).toHaveLength(2);
    expect(r.warnings.map((x) => x.code)).not.toContain('content_before_first_scene');
  });

  it('the review case: with the inserted-heading exemption switched off, the lost scenes are no longer silent', async () => {
    const lines: string[] = [];
    for (let n = 1; n <= 19; n += 1) {
      lines.push(`SCENE ${n} - DRY DOCK - NIGHT`, '', 'Rain.', '', `${CUE}VESNA`, `${DIALOGUE}Line ${n}.`, '');
      if (n === 10) lines.push('INT. BRIDGE - MORNING', '', 'Gulls.', '', `${CUE}PETYA`, `${DIALOGUE}Line.`, '');
    }
    const r = await withDisabled('gate:relative-inserted-intext', () => parseScreenplay(lines.join('\n')));
    // The failure the gate fix removed: one boundary, at the inserted heading.
    expect(r.profile.style).toBe('intext');
    expect(r.scenes).toHaveLength(1);
    expect(r.warnings.map((x) => x.code)).toContain('content_before_first_scene');
  });
});
