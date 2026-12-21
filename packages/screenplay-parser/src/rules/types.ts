import type { ClassifiedLine, HeaderStyle, MarginProfile, Scene } from '../types.js';
import { parseHeading } from '../heading.js';
import { collapseWhitespace } from '../text-utils.js';
import { isDisabled } from '../mutation.js';

/** What a rule gets to look at. Deliberately the whole document, not one line. */
export interface RuleContext {
  line: ClassifiedLine;
  index: number;
  lines: ClassifiedLine[];
  margins: MarginProfile | null;
  /**
   * How many times each normalized line text occurs in the document.
   * slug.custom.v1 needs recurrence; a lone all-caps line is not a header.
   */
  textCounts: Map<string, number>;
  /**
   * How many times each line SHAPE occurs. A custom header appearing once
   * among recurring peers is still a header, so recurrence has to be measured
   * on shape, not only on exact text.
   */
  shapeCounts?: Map<string, number>;
  /**
   * Scene numbers harvested from page margins, by line index.
   *
   * A line with a scene number printed in BOTH margins is a scene, whatever
   * the text between them says — `47  OMITTED  47` is the case that proves it.
   * Without this the number has already been lifted out of the text by the
   * time a rule sees the line, and nothing is left to match on.
   */
  marginNumbers?: Map<number, MarginNumberInfo>;
  /**
   * Right edge of the body text block, in points. Needed to tell "a number in
   * the page margin" from "a number at the end of a line".
   */
  bodyRightEdge?: number;
  /** Set by the registry, per rule, when explaining a decision. */
  decline?: DeclineSink;
}

/**
 * Records WHY a rule declined a line. Diagnostics only; absent in a normal
 * parse, and every check is one optional call.
 *
 * It lives here rather than in a separate explain path on purpose. A second
 * implementation of the guards, written to describe them, drifts from the
 * guards themselves — and then `--why` confidently prints the reason a line
 * WOULD have been rejected by code that is no longer the code doing the
 * rejecting. One source of truth: the `return` that rejects the line is the
 * same statement that says why.
 */
export type DeclineSink = (reason: string) => void;

/** Record a decline reason and reject. Every `return null` in a rule is one. */
export function decline(ctx: RuleContext, reason: string): null {
  ctx.decline?.(reason);
  return null;
}

/** `col 10 (x 180.0)`, or `col ?` where the format has no geometry. */
export function describeX(x: number | null): string {
  return x === null ? 'col ?' : `col ${Math.round(x / 7.2)} (x ${x.toFixed(1)})`;
}

export interface MarginNumberInfo {
  value: string;
  /** x of each numeric fragment, for the outside-the-body-block test. */
  numberXs: number[];
  /** x of the text fragment between them. */
  bodyX: number;
}

/**
 * The shape of a line, for recurrence testing: which column it sits in, how
 * long it is, and whether it stands alone between blank lines.
 *
 * Standing alone is the load-bearing part. A bare location header is followed
 * by a blank line; the first line of an action paragraph is followed
 * immediately by its own wrap. Both are all-caps-capable, both sit at a
 * margin, and only this separates them.
 */
export function lineShape(line: ClassifiedLine, next: ClassifiedLine | undefined): string {
  const column = line.x === null ? 'x?' : String(Math.round(line.x / 7.2));
  const band = line.text.length <= 20 ? 0 : line.text.length <= 40 ? 1 : 2;
  const standsAlone = next === undefined || next.blankBefore >= 1;
  return `${column}|${band}|${standsAlone ? 'alone' : 'run'}`;
}

/**
 * The shape of a bare `LOCATION - TIME` line, or null when the line is not one.
 *
 * Screenplay format: a scene heading ends in its time of day, after a dash —
 * `KITCHEN - NIGHT`. A script that drops INT./EXT. keeps that ending, so the
 * time of day is the part of the heading the custom style can still read.
 * The time must be one heading.ts's closed set classifies (DAY, NIGHT,
 * CONTINUOUS, LATE AFTERNOON …), with a place in front of it; no INT/EXT token
 * (that line is slug.intext.v1's), and no lowercase letter (a sentence of
 * action ending `- later` is prose).
 *
 * Column and standing are lineShape's. The length band is NOT part of it:
 * place names differ in length, and the band was a proxy for "the same kind
 * of line" that a `LOCATION - TIME` line answers directly.
 *
 * // Screenplay format separates a heading's parts with dashes and never
 * // prints a label in one. A colon marks a label: `SUPER:`, `TITLE:`,
 * // `CARD:`, `INSERT:` announce text printed on the picture (ON_SCREEN_TEXT
 * // in nonSplitters.ts), `CUT TO:` is a transition. So a line carrying a
 * // colon is not this form, whatever it ends in: `SUPER: HARBOUR - NIGHT` is
 * // a card inside a scene, and read as a heading it invented a scene and
 * // split the real one in two.
 */
export function timedLineShape(line: ClassifiedLine, next: ClassifiedLine | undefined): string | null {
  const text = collapseWhitespace(line.text);
  if (text !== text.toUpperCase()) return null;
  if (text.includes(':') && !isDisabled('custom:timed-label')) return null;
  const heading = parseHeading(text);
  if (heading.intExt !== null || heading.time === null || heading.locationParts.length === 0) return null;
  const column = line.x === null ? 'x?' : String(Math.round(line.x / 7.2));
  const standsAlone = next === undefined || next.blankBefore >= 1;
  return `timed|${column}|${standsAlone ? 'alone' : 'run'}`;
}

export interface RuleMatch {
  /** The heading text with structural affixes (numbers, keyword) removed. */
  slug: string;
  displayNumber: string | null;
  confidence: number;
  /** Set when the rule itself resolved INT/EXT; otherwise heading.ts does it. */
  intExt?: Scene['intExt'];
  /**
   * The line the heading TEXT was read from, when that is not the line the
   * rule fired on. `SCENE 1` typed alone ABOVE `INT. ROOM - DAY`: the scene
   * starts at the keyword line, its slug is the line below, and that line is
   * part of the heading — not the scene's first line of action, and not a
   * scene of its own. Absent when the heading is the boundary line itself.
   */
  headingLine?: number;
}

export interface SluglineRule {
  readonly id: string;
  readonly style: HeaderStyle;
  /** Higher wins when two rules match the same line. */
  readonly priority: number;
  readonly description: string;
  /**
   * True when the rule runs regardless of the winning style. Used only where a
   * heading form is orthogonal to header style — a titled MONTAGE header is a
   * scene in an intext script and in a numbered one alike.
   */
  readonly alwaysRuns?: boolean;
  /**
   * Run under THESE styles instead of under `style`. For a rule that reads one
   * style's heading inside a document of another: an unnumbered INT/EXT heading
   * in a numbered script (slug.unnumbered.v1). Such a rule never votes in
   * profiling — it reads an exception to a document's style, which is not
   * evidence for any style.
   */
  readonly runsUnder?: readonly HeaderStyle[];
  test(ctx: RuleContext): RuleMatch | null;
}

/**
 * The scene number reconstruction lifted OUT of this line's text, if any.
 *
 * The PDF path removes a margin-printed number from `line.text` and files it
 * under {@link RuleContext.marginNumbers}. A rule that reads only the text
 * therefore sees a heading carrying ONE number where the document printed two.
 * That costs more than confidence: the leading/trailing agreement check is a
 * GUARD, and a rule that cannot see the second number cannot run it, so
 * `12  SOMETHING  47` — rejected outright in a text file — matched in a PDF.
 * The evidence did not disappear when reconstruction moved it; the rules that
 * depend on it have to ask for it in its new place.
 */
/** 1.5 character columns, matching the histogram's bucketing. */
const BUCKET_TOLERANCE = 10.8;

export function harvestedNumber(ctx: RuleContext): string | null {
  return ctx.marginNumbers?.get(ctx.index)?.value ?? null;
}

/**
 * True when the line sits OUTSIDE the body text block — where a heading may
 * legitimately live — or when geometry is unavailable.
 *
 * ── WHAT THIS GUARDS, AND WHY IT IS NOT "AT THE ACTION MARGIN" ──
 *
 * The purpose is to stop a heading-shaped line from being taken as a heading
 * when it is actually SPOKEN OR QUOTED TEXT. `Int. affairs are investigating
 * us.` satisfies the intext regex completely — INT token, location-shaped body,
 * no trailing number — and geometry is the only thing separating it from a
 * scene heading. That line lives in the DIALOGUE column, and so does everything
 * else that could impersonate a heading: dialogue, parentheticals, cues.
 *
 * It was implemented as `Math.abs(x - action) <= 10.8`, which is a SUBSET of
 * that purpose and rejects two different things for one reason. A line at the
 * action margin is fine. A line LEFT of the action margin was never what this
 * was guarding against — nothing is quoted out there — and rejecting it cost a
 * whole document:
 *
 *   A locked shooting script whose exporter flattened the scene number and the
 *   heading into ONE run beginning at the NUMBER's position, 54pt left of the
 *   action margin at 108pt. 104 ordinary `10 INT. …` headings, sequential from
 *   10 to 114. Every one failed this predicate, so intext counted 9 candidates
 *   instead of 113, the density gate then rejected the style, no style
 *   survived, and an 85-page feature came back as ONE scene.
 *
 * So the predicate is restated as what it always meant: NOT AT OR RIGHT OF THE
 * DIALOGUE MARGIN.
 *
 * READ THE WIDENING CAREFULLY BEFORE CALLING IT A WEAKENING. It rejects
 * strictly more of what it exists to reject than a phrasing centred on one
 * margin could — the whole body block rather than one column's complement — and
 * strictly less of what it never meant to. `test/rules/justifications.test.ts`
 * holds the proof: "rejects Int. beginning a line of dialogue at the dialogue
 * margin" is the assertion this predicate exists for, and it still passes.
 *
 * Fails OPEN with no geometry, unchanged. A rule that needs a margin it does
 * not have has to fall back on text, and this is the same low-confidence
 * document the other guards already fail open on.
 */
export function outsideBodyTextBlock(ctx: RuleContext): boolean {
  const { margins, line } = ctx;
  if (margins === null || line.x === null) return true;
  // Prefer the dialogue margin — the left edge of the body block. Where it was
  // not resolved, fall back to the character margin, then to the old
  // action-margin behaviour, so a document whose columns did not come out
  // cleanly is no worse off than before.
  const blockLeft = margins.dialogue ?? margins.character;
  if (blockLeft === null) {
    return margins.action === null || Math.abs(line.x - margins.action) <= BUCKET_TOLERANCE;
  }
  return line.x < blockLeft - BUCKET_TOLERANCE;
}

/** Kept as the old name so the widening is greppable in history. */
export const atActionMargin = outsideBodyTextBlock;

/** True when geometry is good enough to rely on. */
export function hasUsableGeometry(ctx: RuleContext): boolean {
  return ctx.margins !== null && ctx.margins.confidence >= 0.5 && ctx.line.x !== null;
}

/**
 * Is this line separated from what precedes it?
 *
 * The FIRST line of a document has nothing above it and therefore
 * `blankBefore: 0` forever. A rule that requires a blank line above will never
 * fire on it — which silently drops the opening scene of every document whose
 * style needs that guard. Start-of-document counts as separated.
 */
export function hasSeparationAbove(ctx: RuleContext): boolean {
  if (ctx.line.blankBefore >= 1) return true;
  for (let i = ctx.index - 1; i >= 0; i -= 1) {
    const previous = ctx.lines[i];
    if (!previous) continue;
    if (previous.type === 'page_furniture' || previous.type === 'title_page') continue;
    return false;
  }
  return true;
}

/** The next line that is not blank-separated furniture. */
export function nextBodyLine(ctx: RuleContext): ClassifiedLine | null {
  for (let i = ctx.index + 1; i < ctx.lines.length; i += 1) {
    const line = ctx.lines[i];
    if (!line) continue;
    if (line.type === 'page_furniture' || line.type === 'title_page') continue;
    return line;
  }
  return null;
}
