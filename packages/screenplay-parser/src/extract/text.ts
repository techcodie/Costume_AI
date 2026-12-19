import type { ClassifiedLine } from '../types.js';
import { computeCaseFlags } from '../text-utils.js';
import { isDualHeadCue } from './common.js';
import { isDisabled } from '../mutation.js';
import { RE_AV_HEADER_ROW } from '../not-a-screenplay.js';

/**
 * Points per character column in a screenplay.
 *
 * Screenplays are set in 12pt Courier, which is a monospaced face at exactly
 * 10 characters per inch. One inch is 72 points, so one column is 72/10 = 7.2
 * points EXACTLY. This is not a calibration or an approximation fitted to a
 * sample — it is the definition of the pitch, and it is why a plain-text
 * screenplay carries real horizontal geometry rather than a hint of one.
 *
 * A tab stop is 8 columns by the same convention, so tabs are expanded before
 * anything is measured.
 */
export const POINTS_PER_COLUMN = 7.2;

/** Tab stops every 8 columns. */
const TAB_WIDTH = 8;

/**
 * Below this share of indented lines the document is flush-left and carries no
 * usable horizontal signal — a Notepad export, or prose. Guessing margins from
 * a handful of stray indents is worse than admitting there are none.
 */
const MIN_INDENTED_SHARE = 0.2;

export interface TextExtraction {
  lines: ClassifiedLine[];
  /** Page count from form feeds alone; 1 when the file has none. */
  formFeedPages: number;
  /** False when the document is flush-left and x is null throughout. */
  hasGeometry: boolean;
  /** Share of non-blank lines carrying leading whitespace. */
  indentedShare: number;
}

/** Expand tabs to 8-column stops. Must run before any column is measured. */
export function expandTabs(line: string): string {
  let out = '';
  for (const ch of line) {
    if (ch === '\t') {
      out += ' '.repeat(TAB_WIDTH - (out.length % TAB_WIDTH));
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Extract positioned lines from a plain-text screenplay.
 *
 * Classification is NOT done here — every line comes back as 'unknown'. This
 * stage's only job is to recover geometry and pagination faithfully; layout
 * analysis decides what the lines are.
 */
export function extractText(source: string): TextExtraction {
  const normalized = source.replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');

  // First pass: measure indentation to decide whether geometry is usable.
  let nonBlank = 0;
  let indented = 0;
  for (const raw of rawLines) {
    const expanded = expandTabs(raw.replace(/\f/g, ''));
    if (expanded.trim() === '') continue;
    nonBlank += 1;
    if (/^\s/.test(expanded)) indented += 1;
  }
  const indentedShare = nonBlank === 0 ? 0 : indented / nonBlank;
  const hasGeometry = indentedShare >= MIN_INDENTED_SHARE;

  // Second pass: the printed rows, with their page and the blank run above.
  const rows: Row[] = [];
  let page = 1;
  let blankRun = 0;
  for (const raw of rawLines) {
    // A form feed starts a new page. It is the only pagination signal in the
    // file that does not require interpreting content, so it wins outright.
    const formFeeds = (raw.match(/\f/g) ?? []).length;
    if (formFeeds > 0) {
      page += formFeeds;
      blankRun = 0;
    }
    const expanded = expandTabs(raw.replace(/\f/g, '')).replace(/\s+$/, '');
    if (expanded.trim() === '') {
      blankRun += 1;
      continue;
    }
    rows.push({ expanded, raw: raw.replace(/\f/g, ''), page, blankBefore: blankRun });
    blankRun = 0;
  }

  const dual = hasGeometry ? findDualBlocks(rows) : new Map<number, DualSplit>();
  const lines: ClassifiedLine[] = [];
  const push = (
    row: Row,
    text: string,
    leadingColumns: number,
    endColumn: number,
    rawText: string,
    extra: Partial<ClassifiedLine>,
  ): void => {
    const { isAllCaps, isCaseless } = computeCaseFlags(text);
    lines.push({
      index: lines.length,
      page: row.page,
      y: 0,
      x: hasGeometry ? leadingColumns * POINTS_PER_COLUMN : null,
      xEnd: hasGeometry ? endColumn * POINTS_PER_COLUMN : null,
      text,
      rawText,
      fontSize: null,
      isBold: false,
      isAllCaps,
      isCaseless,
      blankBefore: row.blankBefore,
      revisionMark: false,
      declaredType: null,
      type: 'unknown',
      column: null,
      dualGroupId: null,
      isContinuation: false,
      confidence: 0,
      reason: 'text:extracted',
      ...extra,
    });
  };

  rows.forEach((row, r) => {
    const split = dual.get(r);
    if (split === undefined) {
      const leading = row.expanded.length - row.expanded.trimStart().length;
      push(row, row.expanded.trim(), leading, row.expanded.length, row.raw, {});
      return;
    }
    const left = row.expanded.slice(0, split.gutterStart).replace(/\s+$/, '');
    const right = row.expanded.slice(split.gutterEnd);
    const hasLeft = left.trim() !== '';
    if (hasLeft) {
      push(row, left.trim(), left.length - left.trimStart().length, left.length, left, {
        column: 'left',
        dualGroupId: split.group,
        reason: 'text:extracted + dual-column:left',
      });
    }
    if (right.trim() !== '') {
      const leading = split.gutterEnd + right.length - right.trimStart().length;
      push(row, right.trim(), leading, split.gutterEnd + right.length, `${' '.repeat(split.gutterEnd)}${right}`, {
        column: 'right',
        dualGroupId: split.group,
        reason: 'text:extracted + dual-column:right',
        // One printed row, two lines: the right half is not a line of its own
        // in any count of printed lines. See PositionedLine.sameRowAsPrevious.
        ...(hasLeft ? { blankBefore: 0, sameRowAsPrevious: true } : {}),
      });
    }
  });

  return { lines, formFeedPages: page, hasGeometry, indentedShare };
}

/** One non-blank printed row of the file, before anything is read from it. */
interface Row {
  /** Tabs expanded, trailing whitespace removed: column N is character N. */
  expanded: string;
  /** The row as written, form feeds removed. */
  raw: string;
  page: number;
  blankBefore: number;
}

/** Where a dual-dialogue row is cut: columns [gutterStart, gutterEnd) are blank on every row of its block. */
interface DualSplit {
  group: string;
  gutterStart: number;
  gutterEnd: number;
}

/** Runs of text on a row, separated by two or more spaces — one space separates words, not columns. */
function runsOf(row: string): { start: number; end: number; text: string }[] {
  return [...row.matchAll(/\S+(?: \S+)*/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    text: m[0],
  }));
}

/**
 * Dual-dialogue blocks in a plain-text export, by row index.
 *
 * // Dual dialogue: two speeches printed side by side, each column complete —
 * // its cue at the top, its lines beneath. A monospaced export keeps the
 * // page's grid, so the block is a row holding exactly the two cues and,
 * // directly beneath it with no blank line, rows whose two columns are
 * // separated by a GUTTER: columns left blank on every row of the block.
 *
 * Read one row at a time the block is unreadable: the row of two names sits
 * at the dialogue margin and became dialogue — counted to the previous
 * speaker — and the rows under it start at the action margin and became
 * action. So the block is found here, where the grid still exists, and each
 * row is cut at the gutter into a left and a right line sharing one
 * `dualGroupId`, exactly the representation the PDF reader produces from
 * geometry. Classification then reads the block positionally, as it does a
 * PDF's: the first line of each column is its cue.
 *
 * A block is claimed only when all of it holds:
 *   - the head row is exactly two runs, each a cue (`isDualHeadCue`: a cue, `NAME:`, or a short title-case name);
 *   - at least one row follows it, on the same page, with no blank line —
 *     a blank line ends a speech, so the block ends at the first one;
 *   - a gutter at least two columns wide runs between the two cues through
 *     EVERY row of the block (one blank column is a word space, not a layout);
 *   - at least one row under the cues has text on BOTH sides of it — two
 *     columns on the same rows is what makes it dual rather than two names
 *     over one speech.
 * A row under the cues with text on one side only is the longer column
 * running on after the shorter one ended, and belongs to that side.
 */
function findDualBlocks(rows: readonly Row[]): Map<number, DualSplit> {
  const out = new Map<number, DualSplit>();
  if (isDisabled('text:dual-dialogue')) return out;
  for (let r = 0; r < rows.length; r += 1) {
    const head = rows[r];
    if (!head) continue;
    const cues = runsOf(head.expanded);
    const [leftCue, rightCue] = cues;
    if (cues.length !== 2 || !leftCue || !rightCue) continue;
    if (!isDualHeadCue(leftCue.text) || !isDualHeadCue(rightCue.text)) continue;
    // `VIDEO   AUDIO` is an AV table declaring itself (not-a-screenplay.ts),
    // not two speakers; split into two lines it would never be seen as one row.
    if (RE_AV_HEADER_ROW.test(`${leftCue.text} ${rightCue.text}`)) continue;

    let end = r + 1;
    while (end < rows.length && rows[end]?.blankBefore === 0 && rows[end]?.page === head.page) end += 1;
    if (end === r + 1) continue;
    const block = rows.slice(r, end);

    // The widest run of columns, between the two cues, blank on every row.
    const blank = (c: number): boolean => block.every((row) => c >= row.expanded.length || row.expanded[c] === ' ');
    let gutterStart = -1;
    let gutterEnd = -1;
    for (let c = leftCue.end; c < rightCue.start; c += 1) {
      if (!blank(c)) continue;
      let e = c;
      while (e < rightCue.start && blank(e)) e += 1;
      if (e - c > gutterEnd - gutterStart) {
        gutterStart = c;
        gutterEnd = e;
      }
      c = e;
    }
    if (gutterEnd - gutterStart < 2) continue;
    const twoColumns = block.slice(1).some((row) =>
      row.expanded.slice(0, gutterStart).trim() !== '' && row.expanded.slice(gutterEnd).trim() !== '');
    if (!twoColumns) continue;

    const group = `dual-text-${head.page}-${r}`;
    for (let k = r; k < end; k += 1) out.set(k, { group, gutterStart, gutterEnd });
    r = end - 1;
  }
  return out;
}

/** Column index a point value corresponds to. Inverse of the 7.2 constant. */
export function columnOf(x: number | null): number | null {
  return x === null ? null : Math.round(x / POINTS_PER_COLUMN);
}
