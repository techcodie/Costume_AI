/**
 * FOUNTAIN MARKERS THAT MEAN SPEECH.
 *
 * Fountain marks its elements with a leading or trailing character, and each
 * marker is MARKUP: it says what the line is and is not part of the line.
 *
 *   `^` after a character name: the second speech of a DUAL DIALOGUE pair,
 *       printed side by side with the speech before it. The caret was left in
 *       the cue, so `VESNA ^` was a second character beside VESNA.
 *   `~` at the start of a line: a LYRIC. Sung, which is speech. Lyric lines
 *       were dropped outright, so a character who only sings had no lines and
 *       read as not speaking — in a song scene, the whole cast.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/types.js';

function cast(result: ParseResult, sceneIndex: number): { cue: string; speaking: boolean; lineCount: number }[] {
  return (result.scenes[sceneIndex]?.characters ?? []).map(({ cue, speaking, lineCount }) => ({
    cue,
    speaking,
    lineCount,
  }));
}

describe('dual dialogue: the trailing ^ marks the pair, it is not part of the name', () => {
  const SOURCE = [
    'Title: Dual',
    '',
    'INT. HARBOUR OFFICE - NIGHT',
    '',
    'The ledger lies open.',
    '',
    'DRAGUTIN',
    'Where were you?',
    '',
    'VESNA ^',
    'Nowhere you would know.',
    '',
    'SERGEI',
    'Both of you, stop.',
    '',
  ].join('\n');

  it('reads VESNA, not "VESNA ^"', async () => {
    const result = await parseScreenplay(SOURCE, { format: 'fountain' });
    expect(result.scenes).toHaveLength(1);
    expect(cast(result, 0).map((c) => c.cue)).toEqual(['DRAGUTIN', 'VESNA', 'SERGEI']);
    expect(result.characters.map((c) => c.normalized).sort()).toEqual(['DRAGUTIN', 'SERGEI', 'VESNA']);
  });

  it('pairs the two speeches as one dual block, left then right, and nothing else', async () => {
    const result = await parseScreenplay(SOURCE, { format: 'fountain' });
    const dual = result.lines
      .filter((l) => l.dualGroupId !== null)
      .map((l) => `${l.column ?? '?'} ${l.type} ${l.text}`);
    expect(dual).toEqual([
      'left character DRAGUTIN',
      'left dialogue Where were you?',
      'right character VESNA',
      'right dialogue Nowhere you would know.',
    ]);
    const groups = new Set(result.lines.map((l) => l.dualGroupId).filter((g) => g !== null));
    expect(groups.size).toBe(1);
  });
});

describe('lyrics: a ~ line under a cue is sung, and sung is speech', () => {
  const SOURCE = [
    'Title: Lyrics',
    '',
    'EXT. RIVER BRIDGE - NIGHT',
    '',
    'Lanterns on the water.',
    '',
    'ALEXEI',
    '(singing)',
    '~The river runs under the bridge,',
    '~and the lanterns run with it.',
    '',
    'VESNA',
    '~Under the bridge, under the bridge.',
    '',
    'SERGEI',
    'That was not in the programme.',
    '',
  ].join('\n');

  it('gives a singer the lines they sing, without the marker', async () => {
    const result = await parseScreenplay(SOURCE, { format: 'fountain' });
    expect(cast(result, 0)).toEqual([
      { cue: 'ALEXEI', speaking: true, lineCount: 2 },
      { cue: 'VESNA', speaking: true, lineCount: 1 },
      { cue: 'SERGEI', speaking: true, lineCount: 1 },
    ]);
    const sung = result.lines.filter((l) => l.reason === 'fountain:lyric');
    expect(sung.map((l) => `${l.type} ${l.text}`)).toEqual([
      'dialogue The river runs under the bridge,',
      'dialogue and the lanterns run with it.',
      'dialogue Under the bridge, under the bridge.',
    ]);
  });
});
