/**
 * WHERE EACH LINE SITS ON A SCREENPLAY PAGE, AND HOW MANY BLANK LINES COME
 * BEFORE IT — from the parser's own line types. No React here.
 *
 * ── THE PAGE IS THE PARSER'S; THE SPACING IS THE FORMAT'S ──
 *
 * `lib/paginate.ts` decides which lines are on which page, from the parser's
 * page number, and nothing here can move a line across a break. This file
 * decides only what a typist would: the margin a line is set at, and the blank
 * lines between elements on a page the parser already drew.
 *
 * ── THE BLANK LINES, AND WHERE EACH NUMBER COMES FROM ──
 *
 *   - Above a body line, the PARSER'S MEASUREMENT where it made one:
 *     `blankBefore`, recovered from the page's own geometry (a PDF's baseline
 *     gaps over its modal leading, a text or Fountain file's blank runs) and
 *     carried by persist. That is what the page printed, so it is what the
 *     page shows — two action paragraphs stay two paragraphs.
 *   - Where there is no measurement (a script stored before it was carried,
 *     or a Final Draft file, whose paragraphs carry no blank lines at all), the
 *     standard rule: one blank line before a cue, an action paragraph, a
 *     transition or a shot, and none inside a speech (cue, parenthetical,
 *     dialogue) or between lines of one paragraph.
 *   - Above a scene heading, always the rule: TWO blank lines, or ONE after a
 *     transition. The parser keeps the heading's own spacing on the slugline,
 *     which persist does not store, so this is the repo's convention rather
 *     than the page's: the corpus's text fixtures put two blank lines before 71
 *     of their 97 headings and one before 22, nearly all of those directly
 *     after a transition. Some templates use one everywhere; which of the two
 *     is "the" standard is not something this file can settle, and the build
 *     log says so.
 *   - Nothing above the first line of a page. A page starts at its top margin.
 *
 * ── DUAL DIALOGUE ──
 *
 * Two speeches printed side by side. The parser marks every line of one block
 * with the same group and a column; persist carries both. Stored in reading
 * order, a PDF's dual block interleaves the two speakers line by line, so
 * rendering it as a list would print the speeches woven into each other. The
 * group is laid out as two columns instead, each in its own order.
 */
import type { BodyElement } from './api';

/** The margin a line is set at, named as a screenplay names it. */
export type Role = 'action' | 'cue' | 'super' | 'paren' | 'dialogue' | 'transition' | 'shot';

/** What came before a line on the same page, for the spacing rule. */
export type Previous = Role | 'heading' | null;

/**
 * The parser's line type → the margin it is set at.
 *
 * `super` keeps its own name: on-screen text set at the character margin in
 * capitals (the parser's own definition), so it sits at the cue's margin and
 * is NOT a speaker. `unknown` is a line the parser could not place; it is set
 * at the action margin, the only position that claims nothing about it.
 */
export function roleOf(type: BodyElement['type']): Role {
  switch (type) {
    case 'character': return 'cue';
    case 'super': return 'super';
    case 'parenthetical': return 'paren';
    case 'dialogue': return 'dialogue';
    case 'transition': return 'transition';
    case 'shot': return 'shot';
    default: return 'action';
  }
}

/** Blank lines above a scene heading: two, one after a transition, none at a page's top. */
export function blankBeforeHeading(previous: Previous, atTop: boolean): number {
  if (atTop || previous === null) return 0;
  return previous === 'transition' ? 1 : 2;
}

/** Inside one speech nothing is spaced: cue, then parentheticals and dialogue. */
const IN_A_SPEECH: ReadonlySet<Previous> = new Set<Previous>(['cue', 'paren', 'dialogue']);

/**
 * The format's rule, for a line the parser measured no spacing for.
 *
 * A line after a heading is its scene's first: one blank line. Parentheticals
 * and dialogue continue the speech above them. A line of the same kind as the
 * one before continues it (a wrapped action paragraph, a two-line transition).
 * Everything else starts a new element: one blank line.
 */
export function ruleBlank(role: Role, previous: Previous): number {
  if (previous === null) return 0;
  if (previous === 'heading') return 1;
  if ((role === 'paren' || role === 'dialogue') && IN_A_SPEECH.has(previous)) return 0;
  // Two cues in a row are two speakers; two supers in a row are one card.
  if (role === previous && role !== 'cue') return 0;
  return 1;
}

/**
 * Blank lines above a body line: none at a page's top, the parser's own
 * measurement where it made one, the format's rule where it did not.
 */
export function blankBefore(element: BodyElement, previous: Previous, atTop: boolean): number {
  if (atTop || previous === null) return 0;
  const measured = element.blankBefore;
  if (typeof measured === 'number' && Number.isInteger(measured) && measured >= 0) return measured;
  return ruleBlank(roleOf(element.type), previous);
}

/**
 * HOW MANY CHARACTERS FIT FROM EACH ROLE'S MARGIN TO THE PAGE'S EDGE (8.5in),
 * at 10 to the inch: action 1.5in → 70, dialogue 2.5in → 60, parenthetical
 * 3.0in → 55, cue and super 3.7in → 48. No printed line can be longer than
 * the paper it was printed on.
 */
const ROOM: Record<Role, number> = { action: 70, shot: 70, transition: 70, dialogue: 60, paren: 55, cue: 48, super: 48 };

/**
 * ARE THESE THE PAGE'S OWN PRINTED LINES, OR UNWRAPPED PARAGRAPHS?
 *
 * From a PDF or a text file the parser gives one element per printed line,
 * already wrapped by whoever typed the script — and not always at the
 * standard 60 characters: the corpus's text fixtures run action to 62, its A4
 * PDF to 70, dialogue to 48. Wrapping those again at the standard margin
 * breaks a sentence the page did not break (the teacher's "lines wrap
 * awkwardly"). A Final Draft or Fountain file gives whole paragraphs — 152 and
 * 123 characters of action in the corpus — which must wrap.
 *
 * The test is the paper itself: if every line fits between its margin and the
 * page's edge, they are printed lines and are set as they are; if any line is
 * longer than the page could hold, they are paragraphs and wrap at the
 * standard margins. A short paragraph-format script whose every paragraph fits
 * the page reads as printed lines — the one case this cannot tell apart.
 */
export function setAsPrinted(elements: Iterable<BodyElement>): boolean {
  for (const element of elements) {
    if (element.text.length > ROOM[roleOf(element.type)]) return false;
  }
  return true;
}

/** One block of dual dialogue: its lines, column by column, in the parser's order. */
export interface DualGroup {
  kind: 'dual';
  group: string;
  left: BodyElement[];
  right: BodyElement[];
  /** The block's first line, for the spacing above it. */
  first: BodyElement;
  /** The block's last line, for the spacing after it. */
  last: BodyElement;
}

export interface SingleLine { kind: 'line'; element: BodyElement }

/**
 * A run of lines with consecutive dual lines gathered into their block.
 *
 * A group is the parser's `dual` id — never two adjacent speeches guessed to
 * be simultaneous. A line with a group but no column is not a dual line this
 * file can place, so it stays a single line rather than being put in a column
 * nobody named.
 */
export function gatherDual(elements: readonly BodyElement[]): (SingleLine | DualGroup)[] {
  const out: (SingleLine | DualGroup)[] = [];
  for (const element of elements) {
    const group = element.dual;
    const column = element.column;
    if (typeof group !== 'string' || group === '' || (column !== 'left' && column !== 'right')) {
      out.push({ kind: 'line', element });
      continue;
    }
    const open = out[out.length - 1];
    if (open !== undefined && open.kind === 'dual' && open.group === group) {
      open[column].push(element);
      open.last = element;
    } else {
      out.push({ kind: 'dual', group, left: column === 'left' ? [element] : [], right: column === 'right' ? [element] : [], first: element, last: element });
    }
  }
  return out;
}
