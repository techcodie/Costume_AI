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
    // The numbered-heading rule leaves a right-hand `12A.` in the body (its
    // trailing group takes no period), and a count may sit before the colon.
    ['numbers printed with a period', (n) => `${`${n}.`.padEnd(6)}${'CONTINUED:'.padEnd(60)}${n}.`],
    ['a count before the colon', (n) => both(n, 'CONTINUED (2):')],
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

  it('margins that disagree are not a continued head: the line stays in the open scene', async () => {
    // `12A  CONTINUED:  13` is neither this scene's head nor a heading: the
    // numbered-heading rule refuses disagreeing margins. Nothing may drop it
    // as furniture, and nothing may read it as a scene.
    const head = `${'12A'.padEnd(6)}${'CONTINUED:'.padEnd(60)}13`;
    const r = await parseScreenplay(script(() => head), { format: 'text' });
    const lines = r.lines.filter((l) => l.text.trim() === head);
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line?.type).not.toBe('page_furniture');
    expect(line?.reason ?? '').not.toContain('continued-marker');
    expect(line?.type).toBe('action');
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['12', '12A', '13']);
    const inserted = r.scenes.find((s) => s.displayNumber === '12A');
    expect(inserted?.characters.map((c) => c.cue).sort()).toEqual(['ALEXEI', 'DRAGUTIN MILOSAVLJEVIC']);
  });

  it('a numbered heading that is NOT a continued head is still a scene', async () => {
    // The guard is the body: only CONTINUED: (and its count) between the
    // numbers. A location that merely contains the word stays a heading.
    const text = script((n) => both(n, 'EXT. CONTINUED STREET - NIGHT'));
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes.map((s) => s.slug)).toContain('EXT. CONTINUED STREET - NIGHT');
  });
});

/**
 * A CONTINUED HEAD OF ANOTHER SCENE IS THAT SCENE, NOT FURNITURE.
 *
 * The head is furniture only when its number is the number of the scene
 * already open. A revised page set, or sides that start in the middle of a
 * scene, put a head on the page whose number is NOT the open scene's, and the
 * number is the only identity that scene has there. Dropped, its speeches
 * went to the previous scene, or to no scene at all, with no warning.
 */
describe('a numbered CONTINUED: head whose number is not the open scene', () => {
  const speech = (cue: string, line: string): string[] => [at(22, cue), at(10, line), ''];
  /** Numbered heads dropped as furniture; the bare `(CONTINUED)` footers are not counted. */
  const droppedHeads = (r: { lines: { text: string; reason: string }[] }): number =>
    r.lines.filter((l) => l.reason === 'furniture:continued-marker' && /^\d/.test(l.text.trim())).length;

  it('after another scene: 47A is a scene of its own, and 46 keeps only its own cast', async () => {
    const text = [
      both('46', 'INT. HARBOUR OFFICE - NIGHT'),
      '',
      at(6, 'VESNA files the manifests one by one.'),
      '',
      ...speech('VESNA', 'Nobody signs for this.'),
      ...speech('VESNA', 'Not tonight.'),
      at(55, '(CONTINUED)'),
      '\f',
      both('47A', 'CONTINUED: (2)'),
      '',
      at(6, 'The yard is dark.'),
      '',
      ...speech('DRAGUTIN MILOSAVLJEVIC', 'Put the lamp out.'),
      ...speech('ALEXEI', 'They are coming.'),
      both('48', 'INT. TRAM DEPOT - NIGHT'),
      '',
      at(6, 'Empty trams in a row.'),
      '',
      ...speech('VESNA', 'Too late.'),
    ].join('\n');
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['46', '47A', '48']);
    const cast = (n: string): string[] =>
      r.scenes.find((s) => s.displayNumber === n)?.characters.map((c) => c.cue).sort() ?? ['<no scene>'];
    expect(cast('46')).toEqual(['VESNA']);
    expect(cast('47A')).toEqual(['ALEXEI', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(droppedHeads(r)).toBe(0);
  });

  it('once such a head has opened 47A, the next page\'s 47A head continues it', async () => {
    const text = [
      both('47A', 'CONTINUED: (2)'),
      '',
      at(6, 'The yard is dark.'),
      '',
      ...speech('ALEXEI', 'They are coming.'),
      ...speech('DRAGUTIN MILOSAVLJEVIC', 'Put the lamp out.'),
      at(55, '(CONTINUED)'),
      '\f',
      both('47A', 'CONTINUED: (3)'),
      '',
      ...speech('VESNA', 'Then we go.'),
      both('48', 'INT. TRAM DEPOT - NIGHT'),
      '',
      at(6, 'Empty trams in a row.'),
      '',
      ...speech('VESNA', 'Too late.'),
    ].join('\n');
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['47A', '48']);
    const opened = r.scenes.find((s) => s.displayNumber === '47A');
    expect(opened?.characters.map((c) => c.cue).sort()).toEqual(['ALEXEI', 'DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
    expect(droppedHeads(r)).toBe(1);
    expect(r.warnings.filter((w) => w.code === 'duplicate_scene_number')).toHaveLength(0);
  });

  it('a document that opens on one: the scene and its cast are kept', async () => {
    const text = [
      both('47A', 'CONTINUED: (2)'),
      '',
      at(6, 'The yard is dark.'),
      '',
      ...speech('ALEXEI', 'They are coming.'),
      ...speech('VESNA', 'Then we go.'),
      both('48', 'INT. TRAM DEPOT - NIGHT'),
      '',
      at(6, 'Empty trams in a row.'),
      '',
      ...speech('DRAGUTIN MILOSAVLJEVIC', 'Too late.'),
      ...speech('VESNA', 'Never.'),
    ].join('\n');
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes.map((s) => s.displayNumber)).toEqual(['47A', '48']);
    const opened = r.scenes.find((s) => s.displayNumber === '47A');
    expect(opened?.characters.map((c) => c.cue).sort()).toEqual(['ALEXEI', 'VESNA']);
    expect(r.warnings.filter((w) => w.code === 'content_before_first_scene')).toHaveLength(0);
  });
});
