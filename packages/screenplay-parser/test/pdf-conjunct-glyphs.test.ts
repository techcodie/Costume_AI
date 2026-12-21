/**
 * A PDF glyph whose text is a conjunct keeps its own width and its own line.
 *
 * pdfjs-dist 6.2.108 decides whether a glyph is a zero-width diacritic with
 * `/^(\s)|(\p{Mn})|(\p{Cf})$/u`, whose anchors bind only the first and last
 * alternatives: any glyph whose text merely CONTAINS a nonspacing mark matched.
 * A Devanagari font maps a conjunct or a sign-bearing ligature to two or more
 * code points, one of them a mark, so those glyphs lost their width and were
 * appended to whatever text item was open — often the line above. A scene
 * heading lost its first word to the previous line, and words split where a
 * glyph's width went missing. patches/pdfjs-dist@6.2.108.patch groups the
 * alternatives so the anchors bind all three.
 *
 * Measured against the synthetic Hindi script, whose PDF is drawn from the
 * same pages as its text file: the counts must agree. Counts, not lines — a
 * screenplay repeats its own text (cues, headings), so no line identifies
 * anything.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { extractPdf } from '../src/extract/pdf.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'synthetic', 'p-hindi-devanagari');

/** The scene keyword every heading of this synthetic script starts with. */
const HEADING_WORD = 'दृश्य';

/** Non-blank lines, page numbers (`2.`) left out: the text file has them, the PDF sets them in the margin. */
function bodyLines(texts: readonly string[]): string[] {
  return texts
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter((t) => t !== '' && !/^\d+\.$/.test(t));
}

describe('a PDF glyph mapped to a conjunct is not a diacritic', () => {
  it('reads as many headings, lines and words as the text file of the same pages', async () => {
    const txt = bodyLines((await readFile(path.join(DIR, 'script.txt'), 'utf8')).split('\n'));
    const { lines } = await extractPdf(new Uint8Array(await readFile(path.join(DIR, 'script.pdf'))));
    const pdf = bodyLines(lines.map((l) => l.text));

    const headings = (ls: readonly string[]): number => ls.filter((l) => l.startsWith(HEADING_WORD)).length;
    const words = (ls: readonly string[]): number => ls.reduce((n, l) => n + l.split(' ').length, 0);

    // Non-vacuity: the text file has headings to lose.
    expect(headings(txt)).toBeGreaterThan(0);
    // Measured unpatched on 2026-12-21: 2 of the 7 headings start a line (the
    // other five lost their keyword to the line above), 103 lines for 100, and
    // 651 words for 612 (a glyph that lost its width split its word).
    expect(headings(pdf)).toBe(headings(txt));
    expect(pdf.length).toBe(txt.length);
    expect(words(pdf)).toBe(words(txt));
  });
});
