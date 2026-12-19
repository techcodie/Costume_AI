/**
 * PAGE FURNITURE — what a long document prints on page after page: a running header ("Atelier Ltd - Confidential"),
 * a footer, a page number ("Page 47 of 200"). Read into the library as it stands, each copy is cut into a passage
 * like any sentence, shares its words with every question about the company or the document, and pushes the page's
 * own words out of the answer. So it is left out before an item is cut, here, and counted; a line a document prints
 * once is never touched, and neither is anything in the middle of a page.
 *
 * A line at a page's edge is furniture in three ways, and in no other (lineKeys):
 *   (a) it is written the same, digits and all, at the edge of enough pages: a running header or footer;
 *   (b) it is a page-number line ("Page 3 of 200", "p. 12", "Sheet no. 4", or a bare "3 of 200", "3 / 200",
 *       "- 47 -") whose shape, its numbers read alike, is at the edge of enough pages;
 *   (c) it is a number alone that moves with its page: "3" on page 3, "4" on page 4.
 * A title that changes with the page is none of these, and stays: a lookbook's "Look 3" or "No. 3" on page 3,
 * "Size chart 3", "Fabric 12".
 *
 * A footer printed in pieces on one baseline, the company on the left and the page number on the right, reaches here
 * as one line with a gap of two spaces or more between its pieces: what pdfjs leaves between text printed apart. When
 * one of its pieces is a page number by (b) or (c), each piece is judged as a line of its own: the line goes when
 * every piece is furniture, and keeps its own pieces when only some are. A line with no page number in it is never
 * cut at its gaps: pdfjs leaves the same gaps between the words of a stretched line of justified text and between
 * the cells of a table's row, and their words and cells repeat from page to page.
 *
 * Pure: text in, text out. Used for a library file and for a customer's attached file alike (files.ts readFile).
 */

/** A header or a footer is among the first or last lines of its page; a line repeated mid-page is the document's own. */
export const EDGE_LINES = 3;
/** A header or footer is on at least this share of the pages that have text (odd and even pages may carry two)… */
export const REPEAT_SHARE = 0.4;
/** …and on at least this many: a short document has too few pages to tell a header from a coincidence. */
export const REPEAT_MIN_PAGES = 3;

/** (b) The words that make a line a page-number line: "Page 3", "Pg 3", "p. 12", "Sheet 4". */
const PAGE_WORDS: ReadonlySet<string> = new Set(['page', 'pg', 'p', 'sheet']);
/** (b) A page-number line with no page word is one of three shapes: "3 of 200", "3 / 200", "- 47 -". */
const PAGE_SHAPES: readonly RegExp[] = [/^\d+ of \d+$/, /^\d+ ?\/ ?\d+$/, /^[-–—] ?\d+ ?[-–—]$/];
/** (b) The marks that may stand between a page-number line's words and numbers, spaces aside: "p. 12", "Page: 3", "Page 3/200". */
const PAGE_MARKS = /^[\s/\-–—.:#()]*$/;

/**
 * (b) Whether a line, lowercased with its spaces run together, is a page-number line: one of PAGE_SHAPES, or a number
 * with a page word, whose other words are "of", and "no" beside a page word ("Page No. 3"), with only PAGE_MARKS
 * between them. "No. 3" on its own is a look's or an item's number, not a page's.
 */
function isPageLine(t: string): boolean {
  if (PAGE_SHAPES.some((shape) => shape.test(t))) return true;
  if (!/\d/.test(t) || !PAGE_MARKS.test(t.replace(/\p{L}+|\d+/gu, ''))) return false;
  const tokens = t.match(/\p{L}+|\d+/gu) ?? [];
  const pageWord = (k: number): boolean => PAGE_WORDS.has(tokens[k] ?? '');
  return tokens.some((_, k) => pageWord(k)) && tokens.every((token, k) =>
    /^\d+$/.test(token) || token === 'of' || pageWord(k) || (token === 'no' && (pageWord(k - 1) || pageWord(k + 1))));
}

/**
 * (c) A line that is a number and nothing else: "47", "- 47 -", "(47)", "47/200". It could be a page number or the
 * last row of a table, so it counts as furniture only when it moves with the page: its key carries the number less
 * the page's own, and a size chart's "42" on page 5 and "44" on page 9 do not share one.
 */
const BARE_NUMBER = /^[-–—([]?\s*(\d{1,5})\s*[-–—)\]]?(?:\s*\/\s*\d{1,5})?$/;

/** What a line is compared by: one key for each way it can be furniture, null where that way does not read it. */
export interface LineKeys {
  /** (a) The line itself, lowercased with its spaces run together. Its digits count: "Look 3" is not "Look 4". */
  exact: string;
  /** (b) A page-number line with every run of digits read as one: "Page 3 of 200" and "Page 4 of 200" share it. */
  pageLine: string | null;
  /** (c) A number alone, with how far it stands from its page's number: "3" on page 3 and "4" on page 4 share it. */
  pageNumber: string | null;
}

/** The keys of a line on page `pageNo`, counted from 1. Each way's keys start with a mark of their own, so no two ways share one. */
export function lineKeys(line: string, pageNo: number): LineKeys {
  const t = line.replace(/\s+/g, ' ').trim().toLowerCase();
  // Lowercased, a line has no "N" of its own: a run of digits read as "N" is never confused with what the line says.
  const shape = t.replace(/\d+/g, 'N');
  const bare = BARE_NUMBER.exec(t);
  return {
    exact: `=${t}`,
    pageLine: isPageLine(t) ? `~${shape}` : null,
    pageNumber: bare === null ? null : `@${Number(bare[1]) - pageNo} ${shape}`,
  };
}

const keysOf = (k: LineKeys): string[] => [k.exact, k.pageLine, k.pageNumber].filter((key): key is string => key !== null);

/** A gap of two spaces or more inside a line: what pdfjs leaves between pieces of text printed apart on one baseline. */
const GAP = /(\s{2,})/;

interface Piece {
  /** The gap the piece stood after in its line; '' for its first piece. */
  gap: string;
  text: string;
}

/** A line's pieces between its gaps, each with the gap before it. A line with no gap is one piece. */
function piecesOf(line: string): Piece[] {
  const parts = line.split(GAP);
  const pieces: Piece[] = [];
  for (let k = 0; k < parts.length; k += 2) {
    const text = parts[k] ?? '';
    if (text.trim() !== '') pieces.push({ gap: pieces.length === 0 ? '' : (parts[k - 1] ?? ''), text });
  }
  return pieces;
}

export interface Furnished {
  /** The pages, in the same order, each with its furniture lines taken out and its pieced lines cut to their own pieces. */
  pages: string[];
  /** How many lines were taken out or cut, every copy counted, a line once however many of its pieces went. */
  repeatedLines: number;
}

/**
 * Take out the furniture at the edges of a document's pages. `pages` are its pages in order from the first, each a
 * text whose lines end with "\n". A line goes when it is among the first or last EDGE_LINES lines of its page with
 * text and one of its keys (lineKeys) is at the edge of at least REPEAT_MIN_PAGES pages and REPEAT_SHARE of the pages
 * that have text, as a line of its own or as a piece of one. A line in pieces with a page number among them is judged
 * piece by piece (see the head of this file). A document of one page, or of pages too few to say, comes back whole.
 */
export function dropFurniture(pages: readonly string[]): Furnished {
  const read = pages.map((text, i) => {
    const lines = text.split('\n');
    const filled = lines.flatMap((l, j) => (l.trim() === '' ? [] : [j]));
    const edge = new Set([...filled.slice(0, EDGE_LINES), ...filled.slice(-EDGE_LINES)]);
    const at = new Map([...edge].map((j) => {
      const line = lines[j] ?? '';
      const pieces = piecesOf(line);
      return [j, {
        keys: lineKeys(line, i + 1),
        pieces: pieces.length < 2 ? [] : pieces.map((p) => ({ ...p, keys: lineKeys(p.text, i + 1) })),
      }] as const;
    }));
    return { lines, at };
  });
  const withText = read.filter((p) => p.at.size > 0).length;
  const need = Math.max(REPEAT_MIN_PAGES, Math.ceil(REPEAT_SHARE * withText));
  // A key counts once per page, however many of the page's edge lines, or pieces of them, carry it.
  const pagesWith = new Map<string, number>();
  for (const p of read) {
    const keys = new Set([...p.at.values()].flatMap((e) => [...keysOf(e.keys), ...e.pieces.flatMap((q) => keysOf(q.keys))]));
    for (const k of keys) pagesWith.set(k, (pagesWith.get(k) ?? 0) + 1);
  }
  const repeats = (key: string | null): boolean => key !== null && (pagesWith.get(key) ?? 0) >= need;
  const furniture = (k: LineKeys): boolean => repeats(k.exact) || repeats(k.pageLine) || repeats(k.pageNumber);
  let repeatedLines = 0;
  const out = read.map((p) => p.lines.flatMap((line, j) => {
    const e = p.at.get(j);
    if (e === undefined) return [line];
    if (furniture(e.keys)) {
      repeatedLines += 1;
      return [];
    }
    // Cut at its gaps only a line with a page number among its pieces: the footer the gaps are read for.
    if (!e.pieces.some((q) => repeats(q.keys.pageLine) || repeats(q.keys.pageNumber))) return [line];
    // One line, however many of its pieces are furniture; and at least the page number is.
    repeatedLines += 1;
    const own = e.pieces.filter((q) => !furniture(q.keys));
    return own.length === 0 ? [] : [own.map((q, n) => (n === 0 ? '' : q.gap) + q.text).join('')];
  }).join('\n'));
  return { pages: out, repeatedLines };
}

/** Exact repeats of an earlier passage of the same item, left out: the first copy stays where it was, with its page. */
export function dropRepeats<T extends { text: string }>(passages: readonly T[]): { kept: T[]; repeated: number } {
  const seen = new Set<string>();
  const kept: T[] = [];
  for (const p of passages) {
    if (seen.has(p.text)) continue;
    seen.add(p.text);
    kept.push(p);
  }
  return { kept, repeated: passages.length - kept.length };
}
