import { isDisabled } from '../mutation.js';
import { collapseWhitespace, DASH_CHARS, quoteText } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * `SCENE 12 - RAILWAY STATION - DAY`, common in Indian production scripts.
 *
 * // Indian production scripts number a scene with the word SCENE or its
 * // abbreviation SC. / SC, in any case, and one writer will mix them inside a
 * // single script: `SCENE 3 – INT. …`, `Sc. 2  EXT. …`, `SC 4. INT. …`,
 * // `SCENE 5: EXT. …`. The abbreviation must be followed by whitespace and a
 * // number, so a word that merely starts with SC (SCREAMS, SCENIC) is never
 * // read as the keyword.
 * // The keyword may carry the word NO. (number) before the number:
 * // `SCENE NO. 1 - INT. …`, `SC. NO 4 …`. NO. is part of the keyword and is
 * // kept out of the slug with it; it must itself be followed by a number, so
 * // `SCENE NOTES` is never read as the keyword.
 *
 * Matched against the PRINTED text, so the separator after the number accepts
 * every dash a word processor types (`SCENE 3 – INT. …`) and the rest of the
 * heading keeps its own dashes as printed. The slug is the heading with the
 * keyword and number removed — nothing else about it changes.
 */
const keywordThen = (number: string): RegExp =>
  new RegExp(String.raw`^(?:SCENE|SC\.?)\s+(?:NO\.?\s*)?(${number})\b[\s.:\-${DASH_CHARS}]*(.*)$`, 'i');
/**
 * // A series numbers a scene with its episode and the scene in one printed
 * // number: `SCENE 5.1 - INT. …`, `SCENE 5.2 - EXT. …`. Scene numbers are
 * // never renumbered, so the number is kept as printed, dot and all, and the
 * // heading starts after it. The dot belongs to the number only when a digit
 * // follows it: in `SC 4. INT. …` the number is 4 and the dot is a separator.
 */
const RE_KEYWORD = keywordThen(String.raw`\d{1,3}(?:\.\d{1,3})?[A-Z]?`);
/** The number as it was read before the dotted form: for the mutation switch. */
const RE_KEYWORD_UNDOTTED = keywordThen(String.raw`\d{1,3}[A-Z]?`);
/** The number word alone, for the mutation switch: `SCENE NO. 1`, `SC NO 4`. */
const RE_NUMBER_WORD = /^(?:SCENE|SC\.?)\s+NO\.?\s*\d/i;

/** The hybrid case: the keyword is followed by an INT/EXT token as well. */
const RE_INTEXT_HEAD = /^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\.?\s*\/\s*E\.?|INT\.?|EXT\.?|EST\.?)(?=[\s.]|$)/i;

function normalizeIntExt(token: string): RuleMatch['intExt'] {
  const t = token.toUpperCase().replace(/[.\s]/g, '');
  if (t === 'INT/EXT' || t === 'EXT/INT' || t === 'I/E') return 'INT/EXT';
  if (t === 'EST') return 'EST';
  if (t === 'EXT') return 'EXT';
  return 'INT';
}

const insideBodyBlock = (ctx: RuleContext): string =>
  `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
  `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
  'cannot be spoken or quoted text';

/**
 * `SCENE <n>` typed ALONE, numbering the heading on the next line.
 *
 * // A writer numbering scenes in a word processor often types the number on
 * // its own line above the heading: `SCENE 1` / `INT. SHARMA NIWAS – MORNING`.
 * // The number belongs to the heading below it. The scene starts at the
 * // keyword line, the slug is the heading line as printed, and the heading
 * // line is part of the heading (RuleMatch.headingLine) — not action, and not
 * // a second scene.
 *
 * ONLY A HEADING MAY TAKE THE NUMBER. The next body line must begin with an
 * INT/EXT/EST token and a location, be a line the rules are offered (action or
 * unknown), and sit outside the body text block exactly as a heading must. A
 * stage play prints `SCENE 1` alone above a stage direction; that is a
 * division of a play, not a numbered screenplay scene, and it is refused here.
 * Page furniture between the two (a page break) is stepped over.
 */
function headingBelow(ctx: RuleContext, printed: string, number: string | null): RuleMatch | null {
  const alone = `${quoteText(printed)} with nothing after it`;
  if (!outsideBodyTextBlock(ctx)) return decline(ctx, insideBodyBlock(ctx));
  let at = -1;
  for (let i = ctx.index + 1; i < ctx.lines.length; i += 1) {
    const next = ctx.lines[i];
    if (next === undefined || next.type === 'page_furniture' || next.type === 'title_page') continue;
    at = i;
    break;
  }
  const below = ctx.lines[at];
  if (below === undefined) return decline(ctx, `${alone}, and no line below it`);
  if (below.type !== 'action' && below.type !== 'unknown') {
    return decline(ctx, `${alone}; the line below is ${below.type}, not a heading`);
  }
  const heading = collapseWhitespace(below.text);
  const token = RE_INTEXT_HEAD.exec(heading);
  if (token === null || heading.slice(token[0].length).trim() === '') {
    return decline(ctx, `${alone}; the line below does not begin with INT/EXT/EST and a location`);
  }
  const belowCtx: RuleContext = { ...ctx, line: below, index: at };
  if (!outsideBodyTextBlock(belowCtx)) {
    return decline(ctx, `${alone}; the line below is ${insideBodyBlock(belowCtx)}`);
  }
  return {
    slug: heading,
    displayNumber: number,
    // Printed number, printed heading — read across two lines rather than one.
    confidence: 0.95,
    intExt: normalizeIntExt(token[1] ?? ''),
    headingLine: at,
  };
}

export const slugSceneKeywordV1: SluglineRule = {
  id: 'slug.scenekeyword.v1',
  style: 'scene_keyword',
  priority: 110,
  description:
    'SCENE <n> (or SC. <n>) followed by dash-separated parts. Handles the hybrid ' +
    'form where an INT/EXT token follows the keyword, populating intExt in that ' +
    'case, and SCENE <n> alone on the line above the heading it numbers.',
  test(ctx: RuleContext): RuleMatch | null {
    const text = collapseWhitespace(ctx.line.text);
    const mutated =
      (isDisabled('scenekeyword:abbreviation') && !/^SCENE\s/i.test(text)) ||
      (isDisabled('scenekeyword:number-word') && RE_NUMBER_WORD.test(text));
    const match = mutated
      ? null
      : (isDisabled('scenekeyword:dotted-number') ? RE_KEYWORD_UNDOTTED : RE_KEYWORD).exec(text);
    if (!match) {
      return decline(ctx, 'does not begin with the keyword SCENE (or SC.) followed by a number');
    }
    const number = match[1] ?? null;
    const rest = (match[2] ?? '').trim();
    if (rest === '') {
      if (isDisabled('scenekeyword:bare-above')) return decline(ctx, `${quoteText(text)} with nothing after it`);
      return headingBelow(ctx, text, number);
    }
    if (!outsideBodyTextBlock(ctx)) return decline(ctx, insideBodyBlock(ctx));

    // The keyword is the OUTER structure and is stripped from the slug; an
    // INT/EXT token, if present, is an inner attribute of the location and
    // SURVIVES into the slug. Fixture 28 turns on exactly this asymmetry.
    const intExtMatch = RE_INTEXT_HEAD.exec(rest);
    return {
      slug: rest,
      displayNumber: number,
      confidence: 1,
      intExt: intExtMatch ? normalizeIntExt(intExtMatch[1] ?? '') : null,
    };
  },
};
