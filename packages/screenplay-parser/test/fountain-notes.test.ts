/**
 * A FOUNTAIN NOTE IS NEVER PRINTED, SO NOTHING IN ONE IS A SCENE OR A SPEAKER.
 *
 * Fountain (fountain.io/syntax#notes): `[[ ... ]]` is a note, inline or over
 * several lines; a note keeps an empty line only by putting two spaces on it.
 * The reader had no note handling, so the middle line of a three-line note
 * that happened to be a slugline became a scene the script does not have.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const parse = (text: string) => parseScreenplay(text, { format: 'fountain' });

describe('fountain notes', () => {
  it('a slugline and a cue inside a multi-line note are neither a scene nor a speaker', async () => {
    const r = await parse(
      [
        'INT. HARBOUR OFFICE - NIGHT',
        '',
        'Vesna files the manifests.',
        '',
        '[[Alternative opening:',
        'EXT. TRAM DEPOT - DAY',
        '  ', // two spaces: the spec's way to keep an empty line inside a note
        'DRAGUTIN',
        'Keep this?]]',
        '',
        'VESNA',
        'Nobody signs for this.',
        '',
        'EXT. RIVER BRIDGE - NIGHT',
        '',
        'ALEXEI',
        'They are coming.',
        '',
      ].join('\n'),
    );
    expect(r.scenes.map((s) => s.slug)).toEqual(['INT. HARBOUR OFFICE - NIGHT', 'EXT. RIVER BRIDGE - NIGHT']);
    expect(r.scenes.flatMap((s) => s.characters.map((c) => c.cue))).toEqual(['VESNA', 'ALEXEI']);
  });

  it('a whole-line note inside a speech does not end the speech', async () => {
    const r = await parse(
      ['INT. HARBOUR OFFICE - NIGHT', '', 'VESNA', 'Nobody signs.', '[[louder?]]', 'Nobody.', ''].join('\n'),
    );
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.characters.map((c) => c.cue)).toEqual(['VESNA']);
    expect(r.normalizedText).not.toContain('louder');
  });

  it('an unclosed [[ is text, not a note that swallows the rest of the script', async () => {
    const r = await parse(
      [
        'INT. HARBOUR OFFICE - NIGHT',
        '',
        'A ledger marked [[ in red.',
        '',
        'EXT. RIVER BRIDGE - NIGHT',
        '',
        'ALEXEI',
        'They are coming.',
        '',
      ].join('\n'),
    );
    expect(r.scenes.map((s) => s.slug)).toEqual(['INT. HARBOUR OFFICE - NIGHT', 'EXT. RIVER BRIDGE - NIGHT']);
  });
});
