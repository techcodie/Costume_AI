import { isDisabled } from '../mutation.js';

/**
 * Reconstruct text lines from positioned glyph runs.
 *
 * THIS FUNCTION DECIDES WHETHER THE PDF PATH WORKS. A PDF has no lines and no
 * words — it has runs of glyphs at coordinates, and a renderer splits them
 * wherever it likes: mid-word, at every kerning pair, or once per line,
 * depending on the producer. Everything downstream is regexes over line text,
 * so a single missing or spurious space turns `INT. WAR ROOM - NIGHT` into
 * something no rule matches, and the failure looks like a parser bug three
 * stages away from its cause.
 *
 * Format-agnostic on purpose: it takes positioned items and returns positioned
 * lines, and knows nothing about pdfjs.
 */

export interface PositionedItem {
  page: number;
  /** Left edge, points from the page's left edge. */
  x: number;
  /** Baseline distance from the TOP of the page, points. */
  y: number;
  /** Advance width of the run, points. */
  width: number;
  height: number;
  text: string;
  fontName: string;
  /** Baseline angle in radians. 0 for ordinary horizontal text. */
  angle?: number;
  /** Page height in points, when the format knows it. */
  pageHeight?: number;
}

export interface ReconstructedLine {
  page: number;
  y: number;
  x: number;
  xEnd: number;
  fontSize: number;
  text: string;
  /** How many source items were joined. Diagnostic only. */
  itemCount: number;
  /** 0-based column within its baseline. 0 unless the baseline was split. */
  columnIndex: number;
  /** How many columns that baseline produced. 1 for ordinary lines. */
  columnCount: number;
  /**
   * A scene number printed in the margin on this baseline, already removed
   * from {@link text}.
   */
  marginNumber?: string;
  /** x of each numeric fragment that produced {@link marginNumber}. */
  marginNumberXs?: number[];
  /** A revision asterisk was printed in the margin on this baseline. */
  revisionMark?: boolean;
}

/**
 * Vertical tolerance for "same line".
 *
 * Baselines within a line wobble: superscripts, a different font for one word,
 * and rounding in the transform matrix. 0.3 of the font size is well under
 * single line spacing (1.2) and well over the wobble.
 */
export function sameLineTolerance(fontSize: number): number {
  return Math.max(2, 0.3 * fontSize);
}

/**
 * Fraction of a character's advance width above which a gap is a space.
 *
 * A PDF producer that emits a real space character gives a gap of one full
 * advance. A producer that positions each word absolutely gives the same gap
 * with no space character at all. A kerning split inside a word gives a gap
 * near zero. 0.25 sits comfortably between the two populations for a
 * monospaced face, where every advance is identical.
 */
const SPACE_GAP_RATIO = 0.25;

/**
 * Multiple of an advance width above which a gap is a COLUMN BREAK, not a
 * space.
 *
 * A word space is one advance in a monospaced face. The gaps that separate
 * columns on a screenplay page are eight to thirty: a scene number in the
 * 0.5in margin clears the 1.5in text block by eight, dual dialogue columns by
 * twenty-odd. Being expressed in advances rather than points, it holds at any
 * font size.
 *
 * DO NOT LOWER THIS without re-running the fragmented fixtures. Dropping it to
 * four to accommodate a badly-positioned test fixture split jittered runs
 * mid-sentence into phantom columns and took corpus boundary precision from
 * 1.000 to 0.965. The fixture was wrong, not the threshold: real production
 * templates put the number in the page margin, not four characters from the
 * heading.
 */
const COLUMN_GAP_RATIO = 6;

/**
 * A scene number as printed in a shooting script's margin, with an optional
 * revision mark abutting it.
 *
 * Templates vary in how far the mark sits from the number, and some set it
 * close enough that it never separates into its own fragment: `12A*` arrives
 * as one run. Parse LENIENTLY and keep the residue rather than rejecting —
 * the asterisk is the revision mark and there is already a field for it, so
 * throwing the fragment away would lose both the number and the mark.
 * A trailing change bar `|` is the same thing in a different template.
 */
const RE_MARGIN_NUMBER = /^\(?(\d{1,3}[A-Z]?)\)?[.:]?\s*([*|]{1,2})?$/;

/** A revision mark standing alone in the margin. */
const RE_REVISION_MARK = /^[*|]{1,2}$/;

interface MarginNumber {
  value: string;
  revised: boolean;
}

const RE_MARGIN_NUMBER_STRICT = /^\(?(\d{1,3}[A-Z]?)\)?[.:]?$/;

function parseMarginNumber(text: string): MarginNumber | null {
  const match = isDisabled('lines:lenient-margin-number')
    ? RE_MARGIN_NUMBER_STRICT.exec(text)
    : RE_MARGIN_NUMBER.exec(text);
  const value = match?.[1];
  if (!value) return null;
  return { value, revised: match?.[2] !== undefined };
}

/**
 * Mean advance width per character in a run.
 *
 * Clamped against the font size because a producer can report a nonsense
 * width — see the synthetic-whitespace note below, where pdfjs emits a
 * one-character run claiming 158 points. Courier advances at 0.6 em, and no
 * real run in a screenplay advances at more than twice that.
 */
function advanceWidth(item: PositionedItem): number {
  const nominal = item.height > 0 ? item.height * 0.6 : 7.2;
  const chars = item.text.length;
  if (chars === 0 || item.width <= 0) return nominal;
  return Math.min(item.width / chars, nominal * 2);
}

export function reconstructLines(items: PositionedItem[]): ReconstructedLine[] {
  if (items.length === 0) return [];

  // Group by page, then by baseline. Sorting by y before grouping means a
  // producer that emits items out of order — common — still clusters
  // correctly.
  const byPage = new Map<number, PositionedItem[]>();
  for (const item of items) {
    // DROP WHITESPACE-ONLY RUNS. pdfjs synthesises them to signal a
    // positioning jump between text-showing operators, and gives them a width
    // that spans the whole jump — a single space claiming 158 points. Fed into
    // the join they poison the cursor, drive every subsequent gap negative,
    // and insert spaces mid-word: "table the size" came back as "tab le th e
    // si ze". Geometry already tells us where the spaces go; these items add
    // nothing and cost correctness.
    if (!isDisabled('lines:drop-whitespace') && item.text.trim() === '') continue;
    const bucket = byPage.get(item.page) ?? [];
    bucket.push(item);
    byPage.set(item.page, bucket);
  }

  const lines: ReconstructedLine[] = [];
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    const pageItems = (byPage.get(page) ?? []).slice().sort((a, b) => a.y - b.y || a.x - b.x);

    const clusters: PositionedItem[][] = [];
    for (const item of pageItems) {
      const current = clusters[clusters.length - 1];
      const anchor = current?.[0];
      if (
        current &&
        anchor &&
        Math.abs(item.y - anchor.y) <= sameLineTolerance(Math.max(anchor.height, item.height))
      ) {
        current.push(item);
      } else {
        clusters.push([item]);
      }
    }

    for (const cluster of clusters) {
      const sorted = cluster.slice().sort((a, b) => a.x - b.x);
      if (sorted.length === 0) continue;

      // COLUMN SPLIT. Clustering by baseline alone merges everything that
      // shares a y, which on a real page is wrong twice over: a shooting
      // script prints its scene number in BOTH margins on the heading's own
      // baseline, and dual dialogue puts two speeches side by side. Left
      // merged, `47  INT. WAR ROOM - NIGHT  47` becomes one line that no rule
      // matches, and two speakers become one character.
      const fragments: PositionedItem[][] = [];
      let current: PositionedItem[] = [];
      let cursor: number | null = null;
      for (const item of sorted) {
        const gap = cursor === null ? 0 : item.x - cursor;
        if (current.length > 0 && gap > advanceWidth(item) * COLUMN_GAP_RATIO) {
          fragments.push(current);
          current = [];
        }
        current.push(item);
        cursor = item.x + item.width;
      }
      if (current.length > 0) fragments.push(current);

      const built = fragments
        .map((fragment) => buildLine(fragment, page))
        .filter((l): l is ReconstructedLine => l !== null);
      if (built.length === 0) continue;

      // REMOVED: a per-baseline `baselineGroupId`, set when two or more
      // fragments were CONTENT rather than margin furniture, to stop a
      // three-fragment `47 HEADING 47` being read as dual dialogue.
      //
      // That bug is real and the fix is real, but it is not this field: the
      // margin-number branch below `continue`s before anything sets
      // columnCount, and dual blocks are derived from columnCount downstream.
      // baselineGroupId was written and never read, so its mutation switch
      // could be flipped with the whole corpus green — which is exactly what
      // corpus:mutate is for. Deleted rather than allowlisted; a mutation for
      // a mechanism carrying no weight is noise in the table.

      // MARGIN SCENE NUMBERS. A short numeric fragment outside the body block,
      // sharing a baseline with exactly one non-numeric fragment, is a scene
      // number rather than content. Both margins must agree when both are
      // present — the same cross-check slug.intext.v1 already makes for
      // numbers printed inline.
      // A revision asterisk is a mark ON the line, not content of it.
      const marks = built.filter((l) => RE_REVISION_MARK.test(l.text));
      const unmarked = built.filter((l) => !RE_REVISION_MARK.test(l.text));
      const revised = marks.length > 0;
      const numeric = unmarked.filter((l) => parseMarginNumber(l.text) !== null);
      const body = unmarked.filter((l) => parseMarginNumber(l.text) === null);
      if (revised && unmarked.length === 1) {
        const only = unmarked[0] as ReconstructedLine;
        lines.push({ ...only, revisionMark: true });
        continue;
      }
      if (unmarked.length > 1 && body.length === 1 && numeric.length > 0) {
        const parsed = numeric.map((l) => parseMarginNumber(l.text) as MarginNumber);
        const values = parsed.map((n) => n.value);
        const agree = values.every((v) => v === values[0]);
        const markedByNumber = parsed.some((n) => n.revised);
        const target = body[0] as ReconstructedLine;
        if (agree && values[0]) {
          // The middle fragment does NOT have to look like a slugline:
          // `47   OMITTED   47` is three fragments whose centre is a single
          // word, and it is still a numbered scene.
          lines.push({
            ...target,
            columnIndex: 0,
            columnCount: 1,
            marginNumber: values[0],
            marginNumberXs: numeric.map((l) => l.x),
            ...(revised || markedByNumber ? { revisionMark: true } : {}),
          });
        } else {
          // Disagreeing margins are not a scene number; keep everything so the
          // oddity is visible downstream rather than silently discarded.
          for (const line of built) lines.push(line);
        }
        continue;
      }

      unmarked.forEach((line, i) => {
        lines.push({
          ...line,
          columnIndex: i,
          columnCount: unmarked.length,
          ...(revised ? { revisionMark: true } : {}),
        });
      });
    }
  }

  return lines.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
}

/** Join one fragment's items into a line, or null when it is blank. */
function buildLine(items: PositionedItem[], page: number): ReconstructedLine | null {
  const first = items[0];
  if (!first) return null;

  let text = '';
  let cursor = -Infinity;
  for (const item of items) {
    const gap = item.x - cursor;
    const needsSpace =
      text !== '' &&
      !text.endsWith(' ') &&
      !item.text.startsWith(' ') &&
      gap > advanceWidth(item) * SPACE_GAP_RATIO;
    if (needsSpace) text += ' ';
    text += item.text;
    cursor = item.x + item.width;
  }

  const trimmed = text.replace(/\s+$/, '');
  if (trimmed.trim() === '') return null;
  const leading = trimmed.length - trimmed.trimStart().length;
  return {
    page,
    y: first.y,
    x: first.x + leading * (advanceWidth(first) || 0),
    xEnd: items.reduce((max, i) => Math.max(max, i.x + i.width), first.x),
    fontSize: items.reduce((max, i) => Math.max(max, i.height), 0),
    text: trimmed.trimStart(),
    itemCount: items.length,
    columnIndex: 0,
    columnCount: 1,
  };
}
