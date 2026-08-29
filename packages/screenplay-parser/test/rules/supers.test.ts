import { describe, expect, it } from 'vitest';

import { classifyLines } from '../../src/layout/classify.js';
import type { ClassifiedLine } from '../../src/types.js';
import { line, MARGINS } from './helpers.js';

/**
 * A character cue with no speech under it is a super, not a person.
 *
 * The corpus fixture text-supers-at-cue-margin.txt is the real guard — it
 * carries the six shapes as a script actually prints them. What lives here is
 * the two branches a fixture CANNOT reach honestly:
 *
 *   - the parenthetical exemption at its boundary, one line at a time
 *   - the page-furniture skip, which needs a cue separated from its dialogue by
 *     a page number. Final Draft does not orphan a cue like that, so writing it
 *     into a corpus fixture would mean inventing a document no exporter emits,
 *     and a fixture that lies about the format is worse than no fixture.
 */

/** Lay lines out in the columns MARGINS declares: action 0, dialogue 72, character 158.4. */
function at(x: number, text: string, over: Partial<ClassifiedLine> = {}): ClassifiedLine {
  return line(text, { x, xEnd: x + text.length * 7.2, ...over });
}

function classify(lines: ClassifiedLine[]): ClassifiedLine[] {
  lines.forEach((l, i) => { l.index = i; });
  classifyLines(lines, MARGINS);
  return lines;
}

const CUE = 158.4;
const DIALOGUE = 72;
const PAREN = 108;
const ACTION = 0;

describe('cues without speech', () => {
  it('demotes a cue followed by a scene heading — the superimposed date', () => {
    const lines = classify([
      at(ACTION, 'In a corner of the screen --'),
      at(CUE, 'NOVEMBER 3, 1991'),
      at(ACTION, 'INT. TRAM'),
    ]);
    expect(lines[1]?.type).toBe('super');
    expect(lines[1]?.reason).toContain('demoted:cue.nospeech.v1');
  });

  it('demotes both halves of a two-line name plate, and keeps the cue after it', () => {
    // The shape no word list can touch: a person's name, in caps, in the cue
    // column, that nobody is speaking as.
    const lines = classify([
      at(ACTION, "Vesna glances at the driver's name plate"),
      at(CUE, 'MILOSAVLJEVIC'),
      at(CUE, 'DRAGUTIN', { blankBefore: 0 }),
      at(CUE, 'VESNA'),
      at(DIALOGUE, 'I used to drive a tram.', { blankBefore: 0 }),
    ]);
    expect(lines.map((l) => l.type)).toEqual([
      'action', 'super', 'super', 'character', 'dialogue',
    ]);
  });

  it('KEEPS a cue whose only content is a parenthetical', () => {
    // A silent beat. A wryly belongs to a character and to nothing else, and
    // that character is in the scene and needs a costume. Getting this wrong
    // deletes a real person, which is the same defect in the other direction.
    const lines = classify([
      at(ACTION, 'She has been listening without turning her head.'),
      at(CUE, 'OLD WOMAN'),
      at(PAREN, '(a long silence)', { blankBefore: 0 }),
      at(ACTION, 'The tram takes a corner badly.'),
    ]);
    expect(lines[1]?.type).toBe('character');
  });

  it('keeps a cue whose dialogue is on the far side of page furniture', () => {
    // Page furniture is skipped rather than counted as silence. Treating a page
    // number as "nothing spoken" would delete a real character at every page
    // break that lands in the wrong place.
    const lines = classify([
      at(CUE, 'VESNA'),
      { ...at(600, '13.'), type: 'page_furniture' as const },
      at(DIALOGUE, 'It was always going to be you.', { blankBefore: 0 }),
    ]);
    expect(lines[0]?.type).toBe('character');
  });

  it('demotes a cue that is the last line in the document', () => {
    const lines = classify([
      at(ACTION, 'She stops counting.'),
      at(CUE, 'SUPER: "THREE MONTHS EARLIER"'),
    ]);
    expect(lines[1]?.type).toBe('super');
    expect(lines[1]?.reason).toContain('end-of-document');
  });

  it('does not lean on capitalisation — a mixed-case shopfront sign is still a super', () => {
    const lines = classify([
      at(ACTION, 'They pass a shopfront with its shutters half down.'),
      at(CUE, 'Gold Bought and Sold'),
      at(CUE, 'No Questions Ever Asked', { blankBefore: 0 }),
      at(ACTION, 'The tram does not slow down.'),
    ]);
    expect(lines[1]?.type).toBe('super');
    expect(lines[2]?.type).toBe('super');
  });

  it('leaves an ordinary cue alone', () => {
    const lines = classify([
      at(CUE, 'DUBROV'),
      at(DIALOGUE, 'Whatever she has found, it stops here.', { blankBefore: 0 }),
    ]);
    expect(lines[0]?.type).toBe('character');
    expect(lines[0]?.reason).not.toContain('demoted');
  });
});
