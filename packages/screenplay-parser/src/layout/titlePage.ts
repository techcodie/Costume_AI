import type { ClassifiedLine } from '../types.js';
import { POINTS_PER_COLUMN } from '../extract/text.js';
import { isDisabled } from '../mutation.js';

/**
 * Title-page detection for plain text.
 *
 * THE HOLE THIS CLOSES. An earlier version defined the title page as
 * "everything above the first line at the body margin". That is unfalsifiable
 * by construction for the risk it was written to address: every slugline rule
 * requires the action margin, so a line the region excludes is exactly a line
 * a rule can claim. A flush-left `FIRST DRAFT - 12 MARCH 2025` terminates the
 * region before itself, escapes classification, and then sits at the action
 * margin, all-caps, with a blank line above — where slug.numbered.v1 and
 * slug.custom.v1 can both take it. Phantom scene one, on every upload.
 *
 * TWO MECHANISMS, neither circular.
 *
 * PRIMARY, when pagination is known. A title page is a PAGE, which is what it
 * physically is. Page 1 is the title page when it holds no dialogue, few
 * content lines and at least two title-shape signals, AND page 2 onward looks
 * like a screenplay. Nothing here depends on the rules, so the rules cannot
 * depend on it.
 *
 * FALLBACK, when pagination is unknown. Forward-looking rather than
 * retroactive: a candidate heading is the FIRST REAL heading only if
 * screenplay body follows it within a few lines — action prose at the body
 * margin, or a cue-and-dialogue pair. `FIRST DRAFT - 12 MARCH 2025` is
 * followed by more title material and is therefore not a heading;
 * `INT. WAR ROOM - NIGHT` is followed by action and is. One pass, no
 * absorption, no fuzzy predicate carrying the decision.
 *
 * BOTH keep the inverse guard: a script opening directly on a slugline has no
 * title page, and must never lose scene one to this.
 */

/** `Written by:`, `Draft date:`, `Contact:` — a title page's grammar. */
const RE_KEY_VALUE = /^[A-Za-z][A-Za-z ]{0,20}:\s*\S/;

/** How far right of the body margin a line must sit to read as centred. */
const OFFSET_COLUMNS = 8;

/** A title page needs at least this many shape signals to be believed. */
const MIN_SIGNALS = 2;

/** A title page is sparse. More content than this and it is a script page. */
const MAX_TITLE_PAGE_LINES = 25;

/** How far after a candidate heading to look for screenplay body. */
const BODY_LOOKAHEAD = 3;

export interface TitlePageResult {
  length: number;
  mechanism: 'page' | 'forward' | 'none';
  reason: string;
}

const NONE = (reason: string): TitlePageResult => ({ length: 0, mechanism: 'none', reason });

function columnOf(line: ClassifiedLine): number | null {
  return line.x === null ? null : Math.round(line.x / POINTS_PER_COLUMN);
}

function isContent(line: ClassifiedLine): boolean {
  return line.type !== 'page_furniture';
}

/** Lines set well right of the body margin, or written as `Key: value`. */
function shapeSignals(region: ClassifiedLine[], bodyColumn: number): number {
  let signals = 0;
  for (const line of region) {
    const col = columnOf(line);
    if (RE_KEY_VALUE.test(line.text)) signals += 1;
    else if (col !== null && col >= bodyColumn + OFFSET_COLUMNS) signals += 1;
  }
  return signals;
}

/**
 * Does this region hold dialogue?
 *
 * A cue-and-dialogue pair is a short line at column C followed by a line at a
 * shallower column D, with bodyColumn < D < C. On its own that shape is far
 * too common on a title page — a centred credit above a centred author name
 * makes one — so the test is that the SAME (C, D) pair recurs. A dialogue
 * margin is a fixed tab stop used dozens of times; title-page lines are
 * scattered across columns and repeat no pair.
 *
 * An earlier version required two CONSECUTIVE lines at the shallower column,
 * which a one-line speech defeats. text-running-header.txt's first page —
 * three cues each with a single line of dialogue — read as a title page and
 * the whole page was swallowed.
 */
function hasDialogueStructure(region: ClassifiedLine[], bodyColumn: number): boolean {
  const pairs = new Map<string, number>();
  for (let i = 0; i < region.length - 1; i += 1) {
    const cue = region[i];
    const next = region[i + 1];
    if (!cue || !next) continue;
    const cueCol = columnOf(cue);
    const nextCol = columnOf(next);
    if (cueCol === null || nextCol === null) continue;
    if (cue.text.length > 40) continue;
    if (!(nextCol < cueCol && nextCol > bodyColumn)) continue;
    const key = `${cueCol}>${nextCol}`;
    pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }
  for (const count of pairs.values()) if (count >= 2) return true;
  return false;
}

/** Does screenplay body follow this index within the lookahead window? */
function bodyFollows(lines: ClassifiedLine[], from: number, bodyColumn: number): boolean {
  const window: ClassifiedLine[] = [];
  for (let i = from + 1; i < lines.length && window.length < BODY_LOOKAHEAD + 2; i += 1) {
    const line = lines[i];
    if (line && isContent(line)) window.push(line);
  }
  // Action prose: at the body margin and containing lowercase. A title-page
  // line at the body margin is a title, a credit or a draft marker — set in
  // caps or title case, never a sentence of prose.
  for (let i = 0; i < Math.min(BODY_LOOKAHEAD, window.length); i += 1) {
    const line = window[i];
    if (!line) continue;
    if (columnOf(line) === bodyColumn && /\p{Ll}/u.test(line.text)) return true;
  }
  return hasDialogueStructure(window, bodyColumn);
}

/**
 * A column qualifies as the body margin only if it carries a line at least this
 * share of the document's longest. Derived, not chosen — see `findBodyColumn`.
 */
const BODY_WIDTH_SHARE = 0.5;

/**
 * WHERE THE BODY MARGIN IS — the leftmost column that carries FULL-WIDTH PROSE.
 *
 * ── WHY NOT THE LEFTMOST COLUMN ──
 *
 * This was `Math.min` over every measurable line, and a minimum is a proxy that
 * one outlier breaks. Measured across the corpus it is WRONG on three PDFs, and
 * in each the leftmost column is an artifact rather than a margin:
 *
 *   pdf-orphaned-wraps       col 14, 11 lines, longest 10 chars — wrap fragments
 *                            ("pretending", "gone"). True margin col 26.
 *   pdf-left-margin-numbered col  8,  6 lines, longest 29 — margin scene numbers.
 *                            True margin col 15, 71 lines, longest 70.
 *   pdf-shooting-script      col  5,  1 line,  longest  2 — a lone mark.
 *                            True margin col 15.
 *
 * ── AND WHY NOT THE MODE EITHER ──
 *
 * The obvious correction is "the column where the most lines sit". It is wrong
 * on FOUR fixtures, because on a dialogue-heavy script dialogue outnumbers
 * action: `pdf-realistic-density` has 54 lines at the body margin and 98 at the
 * dialogue margin, so the mode returns the dialogue column. Also wrong on
 * pdf-continued, pdf-dialogue-mentions and pdf-numbered, plus 10 of the 30 text
 * fixtures.
 *
 * ── THE DIRECT MEASURE ──
 *
 * Action prose is the only element that wraps at the RIGHT margin, so it is the
 * only one that produces full-width lines. Dialogue wraps to a narrower measure;
 * cues, transitions and page numbers are short by construction; and a wrap
 * fragment is short by definition. So the body margin is the LEFTMOST column
 * that carries a line approaching the document's own longest.
 *
 * The share is relative rather than an absolute character count, because the
 * measure has to hold for a 70-column A4 render and a 56-column US Letter one
 * alike. At 0.5 the three corrections above separate cleanly: the artifact
 * columns top out at 10, 29 and 2 characters against document longests of 63,
 * 70 and 57.
 *
 * ── WHY THIS DOES NOT REUSE `analyzeMargins` ──
 *
 * It computes exactly this, better, with a histogram and peak roles. It is also
 * unavailable here: `markTitlePage` runs BEFORE it, deliberately — margins.ts
 * records that a contact block "became a peak; the fix was to run title-page
 * detection before margins". Calling the margin analyser from inside title-page
 * detection would reintroduce the bug that ordering exists to prevent.
 *
 * So this is a deliberately smaller measure for a narrower question, and it is
 * the only place it is used.
 */
function findBodyColumn(measurable: ClassifiedLine[]): number {
  const longest = measurable.reduce((max, l) => Math.max(max, l.text.trim().length), 0);
  const widest = new Map<number, number>();
  for (const line of measurable) {
    const column = columnOf(line);
    if (column === null) continue;
    widest.set(column, Math.max(widest.get(column) ?? 0, line.text.trim().length));
  }

  let best = Number.POSITIVE_INFINITY;
  for (const [column, width] of widest) {
    if (width >= longest * BODY_WIDTH_SHARE && column < best) best = column;
  }
  /*
   * FALL BACK TO THE MINIMUM RATHER THAN TO INFINITY. A document whose longest
   * line is zero, or one whose every column is narrow, still needs an answer —
   * and the old behaviour is the right answer when nothing is full width.
   */
  if (best === Number.POSITIVE_INFINITY) {
    for (const column of widest.keys()) if (column < best) best = column;
  }
  return best;
}

/**
 * THE PRIMARY MECHANISM: is page one a title page, and ONLY a title page?
 *
 * Returns the applied result when its premise holds and **null when it does
 * not** — which is the whole point. Every `null` means "the whole-page model
 * does not describe this document", never "this document has no title page",
 * and collapsing those two is what hid `pdf-titlepage.pdf` behind a correct
 * refusal for as long as the dispatch was a proxy.
 */
function tryPageMechanism(
  lines: ClassifiedLine[],
  bodyColumn: number,
  apply: (region: ClassifiedLine[], mechanism: 'page' | 'forward', reason: string) => TitlePageResult,
): TitlePageResult | null {
  const pageOne = lines.filter((l) => l.page === 1);
  const rest = lines.filter((l) => l.page > 1 && isContent(l));
  if (pageOne.length === 0) return null;
  // One page: no "page two onward" to compare against. The fallback still might.
  if (rest.length === 0) return null;

  const content = pageOne.filter(isContent);
  if (content.length === 0) return null;
  /*
   * A title page is sparse. NOT a ceiling to raise when a document fails it: on
   * `pdf-titlepage.pdf` page one holds 26 lines because it carries the title
   * block AND the first fourteen lines of script, and the two tests below refuse
   * it independently and correctly. Raising this would hide that.
   */
  if (content.length > MAX_TITLE_PAGE_LINES) return null;

  // The decisive test: a title page contains no PROSE at the body margin.
  // Titles, credits and draft markers are set in caps or title case; a sentence
  // with lowercase in it, flush against the margin that scene headings and
  // action share, is a script page. Without this, shape signals alone accept a
  // real first page — dialogue sits more than 8 columns right of the body
  // margin and scores as "centred".
  if (content.some((l) => columnOf(l) === bodyColumn && /\p{Ll}/u.test(l.text))) return null;
  if (hasDialogueStructure(content, bodyColumn)) return null;

  const signals = shapeSignals(content, bodyColumn);
  if (signals < MIN_SIGNALS) return null;
  // And the rest of the document must look like a screenplay, or this is a
  // one-page fragment rather than a title page plus a script.
  if (!hasDialogueStructure(rest, bodyColumn)) return null;

  return apply(pageOne, 'page', `page one: ${content.length} lines, ${signals} signals`);
}

export function markTitlePage(
  lines: ClassifiedLine[],
  options: { paginationKnown: boolean } = { paginationKnown: false },
): TitlePageResult {
  if (isDisabled('cleanup:title-page')) return NONE('disabled');

  const measurable = lines.filter((l) => l.x !== null);
  if (measurable.length === 0) return NONE('no geometry: cannot separate title from body');

  const bodyColumn = findBodyColumn(measurable);

  const apply = (region: ClassifiedLine[], mechanism: 'page' | 'forward', reason: string) => {
    for (const line of region) {
      if (!isContent(line)) continue;
      line.type = 'title_page';
      line.confidence = 0.9;
      line.reason = `title-page:${mechanism}`;
    }
    return { length: region.length, mechanism, reason };
  };

  /*
   * --- PRIMARY: the title page is page one --------------------------------
   *
   * ── SELECTED ON ITS OWN PREMISE, NOT ON `paginationKnown` ──
   *
   * This was `if (options.paginationKnown) { ... }` with the fallback in the
   * `else`. `paginationKnown` is a PROXY for "the whole-page model applies", and
   * `pdf-titlepage.pdf` is where the two come apart: pagination IS known, and
   * page one is NOT a title page — the render paginates at 55 lines and the
   * title block is 31, so page one carries the title AND fourteen lines of
   * script.
   *
   * Dispatching on the proxy meant the primary ran, refused correctly (page one
   * has body-margin prose; page one contains dialogue structure — both TRUE),
   * and the forward fallback that handles exactly this shape was never reached.
   * The failure read as the detector being broken when it was never asked.
   *
   * So the primary is ATTEMPTED, and a premise that does not hold FALLS THROUGH.
   * `paginationKnown` still gates the attempt — with one page there is no "page
   * two onward" to compare against — but it no longer decides the outcome.
   */
  const primary = options.paginationKnown
    ? tryPageMechanism(lines, bodyColumn, apply)
    : null;
  if (primary !== null) return primary;

  // --- FALLBACK: forward-looking first real heading ------------------------
  let firstReal = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || !isContent(line)) continue;
    if (columnOf(line) !== bodyColumn) continue;
    if (bodyFollows(lines, i, bodyColumn)) {
      firstReal = i;
      break;
    }
  }
  if (firstReal <= 0) {
    // firstReal === 0 is the INVERSE GUARD: the document opens on a real
    // heading and has no title page. -1 means we never found body at all.
    return NONE(
      firstReal === 0 ? 'document opens on a real heading: no title page' : 'no screenplay body found',
    );
  }

  const region = lines.slice(0, firstReal);
  const content = region.filter(isContent);
  if (content.length < 2) return NONE('candidate region too short');
  if (hasDialogueStructure(content, bodyColumn)) {
    return NONE('candidate region contains a cue-and-dialogue run');
  }
  const signals = shapeSignals(content, bodyColumn);
  if (signals < MIN_SIGNALS) return NONE(`only ${signals} title-page shape signal(s)`);

  return apply(region, 'forward', `${content.length} lines before the first real heading`);
}
