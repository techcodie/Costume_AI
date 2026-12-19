/**
 * PAGE FURNITURE, LEFT OUT BEFORE A FILE IS CUT (src/assistant/furniture.ts) — no database, no file on disk: the PDFs
 * here are built in memory and read back by the PDF reader.
 *
 * What a library item relies on: a line at a page's edge goes when it is a running header or footer written the same
 * on enough pages (a), a page-number line such as "Page 3 of 200" (b), or a number alone that moves with its page (c).
 * A footer printed in pieces on one baseline goes whole when every piece is furniture, and keeps its own pieces when
 * only some are; a line with no page number among its pieces is never cut. A title that changes with the page
 * ("Look 3", "No. 3"), a line a few pages share, a line in the middle of pages, and a number that does not move with
 * its page are kept; a document too short to tell comes back whole; a passage that repeats an earlier one is kept
 * once, with its page.
 *
 * Every text here is invented for the test.
 */
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';

import { EDGE_LINES, REPEAT_MIN_PAGES, REPEAT_SHARE, dropFurniture, dropRepeats, lineKeys } from '../src/assistant/furniture.js';
import { extractPdfPages } from '../src/research/extract.js';

/** Ten pages' own words: no two the same, even with their digits read alike, so none is furniture by accident. */
const FABRICS = ['Silk', 'Linen', 'Wool', 'Cotton', 'Velvet', 'Organza', 'Chiffon', 'Denim', 'Tweed', 'Satin'];
const fabric = (i: number): string => {
  const f = FABRICS[i];
  if (f === undefined) throw new Error(`no fabric for page ${i + 1}`);
  return f;
};
const body = (i: number): string[] => {
  const f = fabric(i);
  return [`${f} is pressed on the reverse.`, `Store ${f.toLowerCase()} folded in tissue.`, `${f} costumes are aired after each show.`];
};
const HEADER = 'Atelier Ltd - Confidential';
/** A synthetic document of `n` pages: the header, the page's own lines, and "Page N of n". */
const document = (n: number): string[] => Array.from({ length: n }, (_, i) => [HEADER, ...body(i), `Page ${i + 1} of ${n}`].join('\n'));
const lineCount = (pages: readonly string[]): number => pages.reduce((sum, p) => sum + p.split('\n').filter((l) => l.trim() !== '').length, 0);
/** Ten pages of their own lines, each with `top` before them and `foot` after, where given. */
const tenPages = (top: ((i: number) => string) | null, foot: ((i: number) => string) | null): string[] =>
  FABRICS.map((_, i) => [...(top === null ? [] : [top(i)]), ...body(i), ...(foot === null ? [] : [foot(i)])].join('\n'));

/** One printed line of a test PDF: its pieces, each at its distance from the page's left edge, in points. */
type Row = readonly (readonly [x: number, text: string])[];
const alone = (text: string): Row => [[72, text]];

/** A real PDF built here, a row to a line, read back page by page by extractPdfPages: what readFile is given. */
async function pdfPages(pages: readonly (readonly Row[])[]): Promise<string[]> {
  const doc = new PDFDocument({ autoFirstPage: false });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));
  for (const rows of pages) {
    doc.addPage({ margins: { top: 20, bottom: 20, left: 72, right: 72 } });
    rows.forEach((row, j) => row.forEach(([x, text]) => { doc.fontSize(10).text(text, x, 40 + j * 24, { lineBreak: false }); }));
  }
  doc.end();
  await done;
  const read = await extractPdfPages(new Uint8Array(Buffer.concat(chunks)));
  if (read.state !== 'text') throw new Error(`a test PDF read as ${read.state}`);
  return read.pages.map((p) => p.text);
}
/** A page's lines that have text, without the space the reader puts before a line. */
const linesOf = (page: string): string[] => page.split('\n').map((l) => l.trim()).filter((l) => l !== '');

describe('lineKeys — what a line is compared by, one key for each way it can be furniture', () => {
  it('(a) a line is itself, case and spacing aside, and its digits count', () => {
    expect(lineKeys(HEADER, 1).exact).toBe(lineKeys(`  ${HEADER.toUpperCase()} `, 9).exact);
    expect(lineKeys('Company Ltd — Confidential', 2).exact).toBe(lineKeys('company  ltd —  CONFIDENTIAL', 7).exact);
    expect(lineKeys('Look 3', 3).exact).not.toBe(lineKeys('Look 4', 4).exact);
  });

  it('(b) a page-number line is one with another of its shape, whatever its numbers', () => {
    const same: [string, string][] = [
      ['Page 3 of 200', 'Page 4 of 200'], ['  PAGE 47   of 200 ', 'page 3 of 200'], ['p. 12', 'P. 13'], ['Pg 2', 'pg 30'],
      ['Page: 3', 'Page: 11'], ['Page #3', 'Page #4'], ['Page No. 3', 'page no. 4'], ['Sheet No. 4', 'sheet no. 5'],
      // With no page word, three shapes only.
      ['3 of 200', '4 of 200'], ['3 / 200', '4 / 200'], ['3/200', '12/200'], ['- 47 -', '- 9 -'], ['– 47 –', '– 9 –'],
    ];
    for (const [a, b] of same) {
      const ka = lineKeys(a, 1).pageLine;
      expect(ka, a).not.toBeNull();
      expect(ka, `${a} | ${b}`).toBe(lineKeys(b, 2).pageLine);
    }
  });

  it('(b) reads nothing else: a title, "No. 3" with no page word beside it, a row of numbers, a number alone', () => {
    const titles = ['Look 3', 'LOOK 3', 'Size chart 3', 'Fabric 12', 'Page 3 of the size chart', 'No. 3', 'no. 12', 'No. 3 of 10', 'No. 3 - p. 12'];
    for (const line of [...titles, '38 40 42 44', '47', '(3)', '#3', 'Page of', HEADER, 'Company Ltd — Confidential']) {
      expect(lineKeys(line, 3).pageLine, line).toBeNull();
    }
  });

  it('(c) a number alone is one with another only when both stand as far from their own page', () => {
    const at = (line: string, pageNo: number): string | null => lineKeys(line, pageNo).pageNumber;
    expect(at('3', 3)).not.toBeNull();
    expect(at('3', 3)).toBe(at('4', 4));
    expect(at('- 3 -', 3)).toBe(at('- 9 -', 9));
    // Printed numbers that start at 5 on the file's first page still move with the page.
    expect(at('5', 1)).toBe(at('6', 2));
    expect(at('42', 5)).not.toBe(at('44', 6));
    expect(at('3', 3)).not.toBe(at('3', 4));
    expect(at('Look 3', 3)).toBeNull();
    expect(at('Page 3 of 200', 3)).toBeNull();
  });
});

describe('dropFurniture', () => {
  it('a 10-page document loses its header and its "Page N of 10" on every page, and keeps every line of its own', () => {
    const pages = document(10);
    const out = dropFurniture(pages);
    expect(out.pages).toHaveLength(10);
    expect(out.repeatedLines).toBe(20);
    // What the count says is what went: no more, no fewer.
    expect(lineCount(pages) - lineCount(out.pages)).toBe(out.repeatedLines);
    out.pages.forEach((p, i) => {
      expect(p.split('\n')).toEqual(body(i));
      expect(p).not.toContain('Confidential');
      expect(p).not.toMatch(/Page \d+ of 10/);
    });
  });

  it('(a) a running header written the same on every page goes: "Company Ltd — Confidential"', () => {
    const pages = tenPages(() => 'Company Ltd — Confidential', null);
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(10);
    out.pages.forEach((p, i) => expect(p.split('\n')).toEqual(body(i)));
  });

  it('(b) "Page n of 200" at the foot of every page goes, though no two of its lines are written the same', () => {
    const pages = tenPages(null, (i) => `Page ${i + 1} of 200`);
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(10);
    out.pages.forEach((p, i) => expect(p.split('\n')).toEqual(body(i)));
  });

  it('a title that changes with the page is the document’s own: a lookbook keeps "Look 1" to "Look 10"', () => {
    for (const title of [(i: number) => `Look ${i + 1}`, (i: number) => `Size chart ${i + 1}`, (i: number) => `Fabric ${i + 12}`]) {
      const pages = tenPages(title, null);
      expect(dropFurniture(pages), title(0)).toEqual({ pages, repeatedLines: 0 });
    }
    // Under a running header and over a page number, the titles stay while those two go.
    const lookbook = FABRICS.map((_, i) => [HEADER, `Look ${i + 1}`, ...body(i), `Page ${i + 1} of 10`].join('\n'));
    const out = dropFurniture(lookbook);
    expect(out.repeatedLines).toBe(20);
    out.pages.forEach((p, i) => expect(p.split('\n')).toEqual([`Look ${i + 1}`, ...body(i)]));
  });

  it('a lookbook titled "No. 1" to "No. 10" keeps its titles: "no" is a page word only beside one', () => {
    const pages = tenPages((i) => `No. ${i + 1}`, null);
    expect(dropFurniture(pages)).toEqual({ pages, repeatedLines: 0 });
  });

  it('a line on only 2 of 10 pages is kept, while the header beside it still goes', () => {
    const pages = document(10).map((p, i) => (i === 1 || i === 6 ? `Draft for review\n${p}` : p));
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(20);
    expect(out.pages.filter((p) => p.startsWith('Draft for review'))).toHaveLength(2);
    expect(out.pages[1]?.split('\n')).toEqual(['Draft for review', ...body(1)]);
    expect(out.pages[6]?.split('\n')).toEqual(['Draft for review', ...body(6)]);
  });

  it('a line that repeats in the middle of every page is the document’s own, and stays', () => {
    const inner = Array.from({ length: 10 }, (_, i) => {
      const [a, b, c] = body(i);
      return [HEADER, a, b, `Fitting ${i + 1}: chalk the hem.`, c, 'Hand wash only.', `Steam ${FABRICS[i]?.toLowerCase()} lightly.`, `Fold ${FABRICS[i]?.toLowerCase()} once.`, `Page ${i + 1} of 10`].join('\n');
    });
    // "Hand wash only." is the sixth of nine lines, with three after it: past the edge while EDGE_LINES is at most 3.
    expect(EDGE_LINES).toBeLessThanOrEqual(3);
    const out = dropFurniture(inner);
    expect(out.repeatedLines).toBe(20);
    for (const p of out.pages) expect(p.split('\n')).toContain('Hand wash only.');
  });

  it('a number alone at the foot of each page goes when it is the page’s number, and stays when it is a table’s', () => {
    const numbered = document(10).map((p, i) => `${p.split('\n').slice(0, -1).join('\n')}\n${i + 1}`);
    expect(dropFurniture(numbered).repeatedLines).toBe(20);
    // A book whose printed numbers start at 11 on the file's first page.
    const offset = document(10).map((p, i) => `${p.split('\n').slice(0, -1).join('\n')}\n- ${i + 11} -`);
    expect(dropFurniture(offset).repeatedLines).toBe(20);
    // A size chart's last rows: numbers alone at the foot of pages, which do not move with the page, and no two alike.
    // Each stands a different way from its page (37, 44, 37, 48, 31, 38, 43, 34, 45, 38): no distance is on four pages.
    const SIZES = ['38', '46', '40', '52', '36', '44', '50', '42', '54', '48'];
    const sizes = document(10).map((p, i) => `${p.split('\n').slice(0, -1).join('\n')}\n${SIZES[i] ?? ''}`);
    const out = dropFurniture(sizes);
    expect(out.repeatedLines).toBe(10);
    out.pages.forEach((p, i) => expect(p.split('\n').at(-1)).toBe(SIZES[i]));
    // The same number at the foot of every page is written the same on each: a footer, by (a).
    expect(dropFurniture(tenPages(null, () => '2026')).repeatedLines).toBe(10);
  });

  it('pages with no text do not hide a header: the share is of the pages that have text', () => {
    const pages = Array.from({ length: 10 }, (_, i) => (i < 3 ? [HEADER, ...body(i)].join('\n') : '   '));
    // Counted against all ten pages, three would be too few: the case is only worth having while that holds.
    expect(3).toBeLessThan(Math.ceil(REPEAT_SHARE * 10));
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(3);
    expect(out.pages.slice(0, 3).map((p) => p.split('\n'))).toEqual([body(0), body(1), body(2)]);
    expect(out.pages.slice(3)).toEqual(pages.slice(3));
  });

  it('a document of one page, or of too few pages to tell, comes back whole', () => {
    for (const n of [1, REPEAT_MIN_PAGES - 1]) {
      const pages = document(n);
      expect(dropFurniture(pages)).toEqual({ pages, repeatedLines: 0 });
    }
    expect(dropFurniture([])).toEqual({ pages: [], repeatedLines: 0 });
    // From REPEAT_MIN_PAGES on, a header on every page goes.
    expect(dropFurniture(document(REPEAT_MIN_PAGES)).repeatedLines).toBe(2 * REPEAT_MIN_PAGES);
  });
});

describe('a line printed in pieces on one baseline — real PDFs, built here and read by extractPdfPages', () => {
  it('a footer whose every piece is furniture goes whole, and is counted once', async () => {
    const pages = await pdfPages(FABRICS.map((_, i) => [...body(i).map(alone), [[72, 'Company Ltd - Confidential'], [440, `Page ${i + 1} of 10`]]]));
    // The premise: the reader gives the two pieces as one line, with a gap of two spaces or more between them.
    pages.forEach((p, i) => expect(linesOf(p).at(-1)).toMatch(new RegExp(`^Company Ltd - Confidential\\s{2,}Page ${i + 1} of 10$`)));
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(10);
    out.pages.forEach((p, i) => expect(linesOf(p)).toEqual(body(i)));
  });

  it('a footer with pieces of its own keeps those, joined by the gap that stood between them, and is counted once', async () => {
    const pages = await pdfPages(FABRICS.map((_, i) => [
      ...body(i).map(alone),
      [[72, 'Company Ltd - Confidential'], [230, `Look ${i + 1}`], [330, `${fabric(i)} slip`], [440, `Page ${i + 1} of 10`]],
    ]));
    const gaps = pages.map((p, i) => {
      const m = new RegExp(`Confidential\\s{2,}Look ${i + 1}(\\s{2,})${fabric(i)} slip\\s{2,}Page ${i + 1} of 10$`).exec(linesOf(p).at(-1) ?? '');
      if (m === null) throw new Error(`page ${i + 1}: the footer was not read as one line in four pieces`);
      return m[1] ?? '';
    });
    const out = dropFurniture(pages);
    expect(out.repeatedLines).toBe(10);
    out.pages.forEach((p, i) => expect(linesOf(p)).toEqual([...body(i), `Look ${i + 1}${gaps[i] ?? ''}${fabric(i)} slip`]));
  });

  it('a line with no page number among its pieces is never cut: a stretched line of text, a table’s row', async () => {
    const pages = await pdfPages(FABRICS.map((_, i) => [
      // The words of a line spaced apart, as justified text in a narrow column is printed.
      [fabric(i), 'is', 'steamed', 'on', 'the', 'reverse.'].map((w, k) => [72 + 70 * k, w] as const),
      ...body(i).map(alone),
      ['XL', '44', '36', `£${120 + 5 * i}`].map((c, k) => [72 + 90 * k, c] as const),
    ]));
    // The premise: both reach here in pieces, as the footers above do; their repeated words and cells are on every page.
    for (const p of pages) {
      expect(linesOf(p)[0]).toMatch(/^\w+\s{2,}is\s{2,}steamed\s{2,}on\s{2,}the\s{2,}reverse\.$/);
      expect(linesOf(p).at(-1)).toMatch(/^XL\s{2,}44\s{2,}36\s{2,}£\d+$/);
    }
    expect(dropFurniture(pages)).toEqual({ pages, repeatedLines: 0 });
  });
});

describe('dropRepeats', () => {
  it('keeps the first copy of each passage, where it was, and counts the rest', () => {
    const cut = [
      { text: 'Wash cold. Dry flat.', page: 1 },
      { text: 'Iron low.', page: 1 },
      { text: 'Wash cold. Dry flat.', page: 4 },
      { text: 'wash cold. dry flat.', page: 5 },
      { text: 'Iron low.', page: 9 },
    ];
    expect(dropRepeats(cut)).toEqual({
      kept: [{ text: 'Wash cold. Dry flat.', page: 1 }, { text: 'Iron low.', page: 1 }, { text: 'wash cold. dry flat.', page: 5 }],
      repeated: 2,
    });
    expect(dropRepeats([])).toEqual({ kept: [], repeated: 0 });
  });
});
