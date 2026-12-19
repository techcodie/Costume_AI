/**
 * A PDF'S LINE SPACING IS THE SMALLEST GAP IT SETS LINES AT, NOT THE COMMONEST.
 *
 * Blank lines are implicit in a PDF: a bigger vertical gap. `applyBlankBefore`
 * in src/extract/pdf.ts recovers them by dividing each gap by the leading, and
 * took the leading to be the page's MODAL gap. On a dialogue-heavy page of a
 * flush-left word-processor script — cue, one line of speech, blank, cue — the
 * blank-separated pairs outnumber the adjacent ones, the mode is the DOUBLE
 * gap, and every blank on the page reads as none. Without them a flush-left
 * cue is just a capitalised line, `CHARACTERS: A, B` under a heading becomes a
 * speaker, and speeches go to the wrong people.
 *
 * The physical quantity: a blank line can only ADD space, a whole leading at a
 * time. So every gap is a whole multiple of the leading, and a modal gap that
 * is two or three times the spacing the document sets adjacent lines at is
 * blank-separated lines, not a looser page.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { extractPdf } from '../src/extract/pdf.js';
import { renderFlushLeft } from './tools/render-flush-left.js';

const PLACES = ['Harbour Office', 'Tram Depot', 'River Bridge', 'Customs House', 'Radio Room', 'Ferry Pier'];
const PAIRS: [string, string][] = [
  ['VESNA', 'DRAGUTIN'],
  ['ALEXEI', 'SERGEI'],
  ['DRAGUTIN', 'ALEXEI'],
  ['SERGEI', 'VESNA'],
  ['VESNA', 'ALEXEI'],
  ['DRAGUTIN', 'SERGEI'],
];

/**
 * One scene as a word processor's writer types it: heading, a CHARACTERS line
 * that is NOT a cue, a blank, a one-line paragraph, then four one-line
 * speeches, each cue directly over its speech and a blank between speeches.
 * Per scene that is 5 adjacent gaps and 6 blank-separated ones, so on every
 * page the modal gap is the double one.
 */
function scene(n: number): string[] {
  const [a, b] = PAIRS[n - 1] ?? ['VESNA', 'DRAGUTIN'];
  const place = PLACES[n - 1] ?? 'Harbour Office';
  // Rows are told apart by the PLACE, not by a number: the running-footer
  // key in src/layout/cleanup.ts masks digits, so `Speech 4 of scene 2` and
  // `Speech 4 of scene 4` at the foot of two pages are one repeating line.
  const rows = [
    `Scene ${n} - Day 1 - ${place} - Morning`,
    `CHARACTERS: ${a}, ${b}`,
    '',
    `A grey coat on a hook in the ${place}, a ledger open on the desk.`,
    '',
  ];
  [a, b, a, b].forEach((who, i) => rows.push(who, `Speech ${i + 1} in the ${place}, said plainly.`, ''));
  return rows;
}

/** Two scenes a page, three pages. */
const PAGES = [0, 1, 2].map((p) => [...scene(2 * p + 1), ...scene(2 * p + 2)]);

let dir = '';
let pdfPath = '';

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'pdf-blank-lines-'));
  pdfPath = path.join(dir, 'flush-left.pdf');
  await renderFlushLeft(PAGES, pdfPath);
});

afterAll(async () => {
  if (dir !== '') await rm(dir, { recursive: true, force: true });
});

describe('blank lines in a flush-left word-processor PDF', () => {
  it('recovers every blank line on a page where blank-separated lines are the majority', async () => {
    const { lines } = await extractPdf(new Uint8Array(await readFile(pdfPath)));

    // Expected blank count for every written row, keyed by IDENTITY. A cue
    // repeats by design, so a cue row is keyed by the speech printed under it
    // ("VESNA over Speech 1 in the Radio Room, said plainly."); every other
    // row is unique, which is checked rather than assumed.
    const keyOf = (text: string, next: string | undefined): string =>
      /^[A-Z]+$/.test(text) ? `${text} over ${next ?? ''}` : text;
    const expected = new Map<string, { blanks: number; firstOnPage: boolean }>();
    for (const rows of PAGES) {
      const written = rows.map((text, r) => ({ text, r })).filter((x) => x.text !== '');
      written.forEach(({ text, r }, i) => {
        const previous = written[i - 1];
        const key = keyOf(text, written[i + 1]?.text);
        expect(expected.has(key), `fixture row is unique: ${key}`).toBe(false);
        expected.set(key, { blanks: previous === undefined ? 0 : r - previous.r - 1, firstOnPage: i === 0 });
      });
    }

    // Non-vacuity: every row came out of the PDF.
    const byKey = new Map(lines.map((l, i) => [keyOf(l.text, lines[i + 1]?.text), l]));
    expect([...expected.keys()].filter((k) => !byKey.has(k))).toEqual([]);
    expect(expected.size).toBe(PAGES.flat().filter((t) => t !== '').length);

    // The first line of a page has no line above it on that page to measure
    // from; that case is not this test's subject.
    const wrong = [...expected.entries()]
      .filter(([, e]) => !e.firstOnPage)
      .map(([key, e]) => ({ key, want: e.blanks, got: byKey.get(key)?.blankBefore ?? -1 }))
      .filter((r) => r.want !== r.got);
    expect(wrong).toEqual([]);
  });

  it('reads the speakers the text twin reads: the CHARACTERS line is not a cue', async () => {
    const result = await parseScreenplay(new Uint8Array(await readFile(pdfPath)));

    expect(result.scenes).toHaveLength(PAIRS.length);
    result.scenes.forEach((s, i) => {
      expect(
        s.characters.filter((c) => c.speaking).map((c) => c.cue),
        `scene ${i + 1}`,
      ).toEqual(PAIRS[i]);
    });
    expect(result.characters.map((c) => c.normalized).filter((n) => n.startsWith('CHARACTERS'))).toEqual([]);
  });
});
