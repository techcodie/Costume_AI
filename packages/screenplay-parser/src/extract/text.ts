import type { ClassifiedLine } from '../types.js';
import { computeCaseFlags } from '../text-utils.js';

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

  const lines: ClassifiedLine[] = [];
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
    const expanded = expandTabs(raw.replace(/\f/g, ''));
    const text = expanded.trim();
    if (text === '') {
      blankRun += 1;
      continue;
    }

    const trimmedEnd = expanded.replace(/\s+$/, '');
    const leadingColumns = trimmedEnd.length - trimmedEnd.trimStart().length;
    const { isAllCaps, isCaseless } = computeCaseFlags(text);

    lines.push({
      index: lines.length,
      page,
      y: 0,
      x: hasGeometry ? leadingColumns * POINTS_PER_COLUMN : null,
      xEnd: hasGeometry ? trimmedEnd.length * POINTS_PER_COLUMN : null,
      text,
      rawText: raw.replace(/\f/g, ''),
      fontSize: null,
      isBold: false,
      isAllCaps,
      isCaseless,
      blankBefore: blankRun,
      revisionMark: false,
      declaredType: null,
      type: 'unknown',
      column: null,
      dualGroupId: null,
      isContinuation: false,
      confidence: 0,
      reason: 'text:extracted',
    });
    blankRun = 0;
  }

  return { lines, formFeedPages: page, hasGeometry, indentedShare };
}

/** Column index a point value corresponds to. Inverse of the 7.2 constant. */
export function columnOf(x: number | null): number | null {
  return x === null ? null : Math.round(x / POINTS_PER_COLUMN);
}
