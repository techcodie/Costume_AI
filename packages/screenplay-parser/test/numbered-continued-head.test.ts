/**
 * `12A   CONTINUED:   12A` IS PAGE FURNITURE, NOT A SCENE.
 *
 * A shooting script heads every page that continues a scene with that scene's
 * locked number in the margins and CONTINUED: between them (a later page of
 * the same scene may print `CONTINUED: (2)`). The repetition rule in
 * src/layout/cleanup.ts found the plain-number form only because its key
 * masks digits and the form recurred; an inserted scene's `12A` keys
 * differently from `13`, each occurs once, and below three pages repetition
 * is off altogether. The numbered-heading rule then read the line as scene
 * 12A again, located at "CONTINUED:" — a scene the script does not have, and
 * the speeches under it taken from the scene they belong to.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const at = (col: number, text: string): string => `${' '.repeat(col)}${text}`;
/** A heading numbered in both margins, the way a shooting script prints it. */
const both = (n: string, body: string): string => `${n.padEnd(6)}${body.padEnd(60)}${n}`;

/**
 * Scene 12 carries two speeches. With one, the title-page fallback reads it as
 * a title page: the numbers put the body column at 0, the prose sits at 6, and
 * one cue-and-dialogue pair in the lookahead is not "body". That is a separate
 * defect, reported rather than fixed here, and this test is not about it.
 */
function script(continuedHead: (n: string) => string): string {
  return [
    both('12', 'INT. HARBOUR OFFICE - NIGHT'),
    '',
    at(6, 'VESNA files the manifests one by one.'),
    '',
    at(22, 'VESNA'),
    at(10, 'Nobody signs for this.'),
    '',
    at(22, 'ALEXEI'),
    at(10, 'Then nobody sails.'),
    '',
    both('12A', 'EXT. HARBOUR OFFICE - YARD - NIGHT'),
    '',
    at(6, 'ALEXEI waits by the gate with a lamp.'),
    '',
    at(22, 'ALEXEI'),
    at(10, 'They are coming.'),
    '',
    at(55, '(CONTINUED)'),
    '\f',
    continuedHead('12A'),
    '',
    at(22, 'DRAGUTIN MILOSAVLJEVIC'),
    at(10, 'Put the lamp out.'),
    '',
    both('13', 'INT. TRAM DEPOT - NIGHT'),
    '',
    at(6, 'Empty trams in a row.'),
    '',
    at(22, 'VESNA'),
    at(10, 'Too late.'),
    '',
  ].join('\n');
}

describe('a numbered CONTINUED: head at the top of a page', () => {
  const shapes: Array<[string, (n: string) => string]> = [
    ['number in both margins', (n) => both(n, 'CONTINUED:')],
    ['number in the left margin only', (n) => `${n.padEnd(6)}CONTINUED:`],
    ['a continuation count', (n) => both(n, 'CONTINUED: (2)')],
  ];

  for (const [label, head] of shapes) {
    it(`${label}: three scenes, and 12A keeps its second speaker`, async () => {
      const r = await parseScreenplay(script(head), { format: 'text' });
      expect(r.scenes.map((s) => s.displayNumber)).toEqual(['12', '12A', '13']);
      expect(r.scenes.some((s) => /CONTINUED/i.test(s.slug))).toBe(false);
      const inserted = r.scenes.find((s) => s.displayNumber === '12A');
      expect(inserted?.characters.map((c) => c.cue).sort()).toEqual(['ALEXEI', 'DRAGUTIN MILOSAVLJEVIC']);
      expect(r.warnings.filter((w) => w.code === 'duplicate_scene_number')).toHaveLength(0);
    });
  }

  it('a numbered heading that is NOT a continued head is still a scene', async () => {
    // The guard is the body: only CONTINUED: (and its count) between the
    // numbers. A location that merely contains the word stays a heading.
    const text = script((n) => both(n, 'EXT. CONTINUED STREET - NIGHT'));
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes.map((s) => s.slug)).toContain('EXT. CONTINUED STREET - NIGHT');
  });
});
