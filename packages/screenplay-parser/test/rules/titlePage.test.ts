import { describe, expect, it } from 'vitest';
import { markTitlePage } from '../../src/layout/titlePage.js';
import { extractText } from '../../src/extract/text.js';

const withTitle = [
  '                            THE FOURTEENTH WORD',
  '',
  '                                 written by',
  '                              A. Grigorenko',
  '',
  '                         FIRST DRAFT - 12 March 2025',
  '',
  '                                            Grigorenko / Pashina',
  '                                            14 Ulitsa Vavilova',
  '                                            Moscow',
  '',
  'INT. WAR ROOM - NIGHT',
  '',
  'Low ceiling, green lamps.',
  '',
  '                      ALEXEI',
  '          Read it again.',
].join('\n');

const noTitle = [
  'INT. WAR ROOM - NIGHT',
  '',
  'Low ceiling, green lamps.',
  '',
  '                      ALEXEI',
  '          Read it again.',
].join('\n');

describe('title page detection', () => {
  it('classifies the block above the first body-margin line', () => {
    const { lines } = extractText(withTitle);
    expect(markTitlePage(lines).length).toBeGreaterThan(0);
    expect(lines[0]?.type).toBe('title_page');
    expect(lines[0]?.reason).toContain('title-page');
  });

  it('swallows a slugline-shaped title line before a rule can claim it', () => {
    // "FIRST DRAFT - 12 March 2025" parses as location FIRST DRAFT, time
    // "12 March 2025". Left unclassified it becomes phantom scene one on every
    // customer upload, at a location that does not exist.
    const { lines } = extractText(withTitle);
    markTitlePage(lines);
    expect(lines.find((l) => l.text.startsWith('FIRST DRAFT'))?.type).toBe('title_page');
  });

  it('stops at the first line of the screenplay proper', () => {
    const { lines } = extractText(withTitle);
    markTitlePage(lines);
    expect(lines.find((l) => l.text === 'INT. WAR ROOM - NIGHT')?.type).not.toBe('title_page');
  });

  it('THE INVERSE: a script opening on a slugline keeps its first scene', () => {
    // This failure would be silent and total — the opening scene simply
    // disappears from the breakdown, with nothing in the output to say so.
    const { lines } = extractText(noTitle);
    expect(markTitlePage(lines).length).toBe(0);
    expect(lines.every((l) => l.type !== 'title_page')).toBe(true);
  });

  it('refuses an indented region containing dialogue structure', () => {
    // Dialogue structure means the SAME (cue column, dialogue column) pair
    // recurring. One pair is not enough: a centred credit above a centred
    // author name makes one, and rejecting on that would break every real
    // title page. Two pairs is a tab stop being used, which is dialogue.
    const indentedBody = [
      '                      ALEXEI',
      '          Read it again.',
      '',
      '                      SERGEI',
      '          Fourteen words.',
      '',
      '  INT. WAR ROOM - NIGHT',
      '',
      '  Action follows here.',
    ].join('\n');
    const { lines } = extractText(indentedBody);
    expect(markTitlePage(lines).length).toBe(0);
  });

  it('tolerates a single cue-shaped pair, which a real title page produces', () => {
    // "written by" above "A. Grigorenko" is exactly this shape.
    const { lines } = extractText(withTitle);
    expect(markTitlePage(lines).length).toBeGreaterThan(0);
  });

  it('refuses a region with too few shape signals', () => {
    const thin = ['  A', '', 'INT. WAR ROOM - NIGHT', '', 'Action.'].join('\n');
    const { lines } = extractText(thin);
    expect(markTitlePage(lines).length).toBe(0);
  });
});
