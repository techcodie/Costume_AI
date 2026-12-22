import { parseHeading } from '../heading.js';
import { collapseWhitespace, computeCaseFlags, DASH_CHARS } from '../text-utils.js';
import type { ClassifiedLine } from '../types.js';
import { matchNonSplitter, namesAnIntercut } from './nonSplitters.js';
import { isDisabled } from '../mutation.js';
import {
  decline,
  describeX,
  outsideBodyTextBlock,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/** INT/EXT/EST FIRST on the line: slug.intext.v1's token with nothing printed in front of it. */
const RE_TOKEN_FIRST =
  /^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\.?\s*\/\s*E\.?|INT\.?|EXT\.?|EST\.?)(?=[\s.]|$)/i;
/** A scene number printed at either end of the line: `12 INT. …`, `… NIGHT 12`. */
const RE_NUMBER_FIRST = /^\d{1,3}[A-Z]?[.)]?\s/i;
const RE_NUMBER_LAST = /\s\d{1,3}[A-Z]?$/i;
/** slug.scenekeyword.v1's number: `SCENE 12`, `SC. 12`, `SCENE NO. 12`. */
const RE_KEYWORD_NUMBER = /^(?:SCENE|SC\.?)\s+(?:NO\.?\s*)?\d{1,3}[A-Z]?\b/i;
/** slug.numbered.v1's shape: a number, then an all-caps heading of 3+ characters. */
const RE_NUMBERED = /^\d{1,3}[A-Z]?[.)]?\s+(.*?)(?:\s+\d{1,3}[A-Z]?)?$/i;
/** slug.montage.v1's titled montage header. */
const RE_TITLED_MONTAGE = new RegExp(String.raw`^(?:MONTAGE|SERIES OF SHOTS)\b\s*[\-${DASH_CHARS}:]\s*\S`, 'i');
const RE_OMITTED = /\bOMITTED\b/i;

/** Text a character speaks. Never a heading, never a marker. */
const SPOKEN = new Set<ClassifiedLine['type']>(['character', 'dialogue', 'parenthetical']);
const FURNITURE = new Set<ClassifiedLine['type']>(['page_furniture', 'title_page']);

/**
 * The strict heading: the INT/EXT/EST token first, a location, and a time of
 * day — the last dash-separated part, read by parseHeading exactly as it reads
 * every other heading's time.
 */
function isStrictHeading(text: string): boolean {
  if (!RE_TOKEN_FIRST.test(text)) return false;
  const heading = parseHeading(text);
  return heading.intExt !== null && heading.locationParts.length > 0 && heading.time !== null;
}

/** Does this line print a scene number the way a numbered script's headings do? */
function printsSceneNumber(ctx: RuleContext, line: ClassifiedLine, index: number): boolean {
  if (ctx.marginNumbers?.has(index) === true) return true;
  const text = collapseWhitespace(line.text);
  if (RE_KEYWORD_NUMBER.test(text)) return true;
  const numbered = RE_NUMBERED.exec(text);
  if (numbered === null) return false;
  const body = (numbered[1] ?? '').trim();
  const flags = computeCaseFlags(body);
  return body.length >= 3 && (flags.isAllCaps || flags.isCaseless);
}

/** A line that may start a scene: the edge of the stretch a marker can belong to. */
function startsAStretch(ctx: RuleContext, line: ClassifiedLine, index: number): boolean {
  const text = collapseWhitespace(line.text);
  return printsSceneNumber(ctx, line, index) || RE_TITLED_MONTAGE.test(text) || isStrictHeading(text);
}

type Marker = 'intercut' | 'flashback' | 'return';

/**
 * A marker or label as typed, without the brackets a writer may put round it:
 * `(FLASHBACK)` and `[INTERCUT]` are the same words as `FLASHBACK` and
 * `INTERCUT`.
 */
function unbracketed(text: string): string {
  if (isDisabled('unnumbered:markers')) return collapseWhitespace(text);
  return collapseWhitespace(text).replace(/^[([]\s*(.*?)\s*[)\]]$/, '$1');
}

/**
 * The script's own words for "this place is inside the scene around it".
 *
 * Returns are the non-splitter vocabulary's: END FLASHBACK, BACK TO SCENE,
 * BACK TO PRESENT, `BACK TO: <heading>`. FLASHBACK counts when it BEGINS the
 * line — `FLASHBACK – NOVEMBER 3, 1991`, `(FLASHBACK)` — because the word
 * begins a line of action for no other reason. INTERCUT and SPLIT SCREEN count
 * anywhere in a short all-caps marker line (`namesAnIntercut`).
 */
function markerOf(text: string): Marker | null {
  const bare = unbracketed(text);
  const token = matchNonSplitter(bare)?.token ?? null;
  if (token === 'END FLASHBACK' || token === 'BACK TO SCENE' || token === 'BACK TO PRESENT' || token === 'BACK TO') {
    return 'return';
  }
  const upper = bare.toUpperCase();
  if (/^INTERCUT\b/.test(upper) || namesAnIntercut(bare)) return 'intercut';
  if (/^FLASHBACK\b/.test(upper)) return 'flashback';
  return null;
}

/**
 * The montage vocabulary: an opening (`MONTAGE:`, `SERIES OF SHOTS`, or a
 * titled `MONTAGE – THE LONG WINTER`) and a close (`END MONTAGE`, `END OF
 * MONTAGE`, `END SERIES OF SHOTS`).
 *
 * // A montage is ONE scene of brief shots, and its shots are commonly typed
 * // as headings — `INT. DRAWING OFFICE – DAY`, `EXT. DRY DOCK – NIGHT` — that
 * // are items of the montage, not scenes of the script.
 */
function montageMarkOf(text: string): 'open' | 'close' | null {
  if (isDisabled('unnumbered:markers')) return null;
  const upper = unbracketed(text).toUpperCase().replace(/[:.]+$/, '');
  if (/^END(?: OF)? (?:MONTAGE|SERIES OF SHOTS)$/.test(upper)) return 'close';
  if (/^(?:MONTAGE|SERIES OF SHOTS)$/.test(upper) || RE_TITLED_MONTAGE.test(upper)) return 'open';
  return null;
}

/**
 * A short label typed between a heading and what follows it: `(FLASHBACK)`,
 * `[NIGHT]`, `DAY 2`, `1991`. It belongs to the heading above, and holds no
 * action of its own.
 */
function isLabel(text: string): boolean {
  if (isDisabled('unnumbered:markers')) return false;
  const t = collapseWhitespace(text);
  return /^[([][^)\]]{1,40}[)\]]$/.test(t) || /^DAY\s+\w{1,6}$/i.test(t) || /^\d{4}$/.test(t);
}

/**
 * Is `next` the wrapped second line of the heading `head`? Geometry only, as
 * scenes.ts reads it: the very next line, on the same page, with no blank line
 * between, at the heading's own left edge within one character, typed as
 * action, in capitals. A format with no baseline (fdx, fountain, text) never
 * wraps a heading and never matches.
 */
function wrapsOnto(head: ClassifiedLine, next: ClassifiedLine): boolean {
  // A baseline too: scenes.ts joins the wrap into the slug only where it can
  // measure the line pitch, and a rule that accepted a heading the slug could
  // not complete would leave the scene with half a heading and no time.
  if (head.y <= 0 || next.y <= 0) return false;
  if (head.x === null || next.x === null || next.page !== head.page || next.blankBefore !== 0) return false;
  if (next.type !== 'action') return false;
  // One character of a 12pt monospace face is 7.2pt: 0.6 of the font size.
  if (Math.abs(next.x - head.x) > (head.fontSize ?? 12) * 0.6) return false;
  return /[A-Z]/.test(next.text) && next.text === next.text.toUpperCase();
}

/** A line a scene holds: not furniture, not a transition, not a marker, not a label. */
function isContent(line: ClassifiedLine): boolean {
  return (
    !FURNITURE.has(line.type) &&
    line.type !== 'transition' &&
    matchNonSplitter(unbracketed(line.text)) === null &&
    montageMarkOf(line.text) === null &&
    !isLabel(line.text)
  );
}

/**
 * An INT/EXT heading with NO printed number, in a script whose headings are
 * numbered — a scene inserted after the script was numbered.
 *
 * // A numbered script gains scenes after it is numbered. The professional
 * // convention letters them (47A, 47B), and slug.scenekeyword.v1 and
 * // slug.numbered.v1 read that. A script typed in a word processor often types
 * // the new heading with no number at all — `SCENE 2 – …`, then a plain
 * // `INT. TRAM – NIGHT`, then `SCENE 3 – …`. slug.intext.v1 runs only when the
 * // whole document is intext, so under the keyword or numbered style nothing
 * // read that line: the inserted scene's action and cast became the tail of
 * // the scene before it. A missing scene, with nothing to say so.
 *
 * The scene keeps displayNumber null. A number is a production identifier; the
 * production has not given this scene one, and the parser never invents one.
 *
 * STRICT, because it reads a heading against the document's own convention:
 *
 *  - no scene number printed anywhere on the line, in the text or the margins:
 *    a numbered heading is the numbered rules' to read, and when they decline
 *    one (`12 … 47`, a table row), that verdict stands;
 *  - the INT/EXT/EST token first, a location, and a time of day;
 *  - outside the body text block — not spoken or quoted text.
 *
 * And it declines where the SCRIPT says the place belongs to the numbered scene
 * around it, which is the whole risk of reading an unnumbered heading inside a
 * numbered script:
 *
 *  - a two-line heading: a numbered heading directly above, with no action
 *    between (`SCENE 2 – DAY 2` over `EXT. FISH MARKET – DAY`, or a bare
 *    `SCENE 2`). Split there, the number would head an empty scene and the
 *    content it numbers would sit in an unnumbered one. An OMITTED slot above
 *    is the exception: it has no content of its own to keep;
 *  - an intercut: an INTERCUT line between the heading above and this one, or
 *    after this one before the next heading. An intercut is one scene;
 *  - a cutaway: a FLASHBACK line above it that nothing has closed, or a return
 *    (BACK TO PRESENT, BACK TO SCENE, END FLASHBACK) after it. The story comes
 *    back to the numbered scene, so this place is inside it.
 *
 * It never votes in profiling (see `runsUnder`), so it cannot move a style.
 */
export const slugUnnumberedV1: SluglineRule = {
  id: 'slug.unnumbered.v1',
  style: 'intext',
  runsUnder: ['scene_keyword', 'numbered'],
  priority: 80,
  description:
    'In a SCENE-keyword or numbered script: an INT/EXT/EST heading with a time of day and no ' +
    'printed number starts a scene of its own, unnumbered — unless the script ties it to the ' +
    'numbered scene around it (a two-line heading, an INTERCUT, a flashback it returns from).',
  test(ctx: RuleContext): RuleMatch | null {
    const text = collapseWhitespace(ctx.line.text);
    const afterNumber = text.replace(RE_NUMBER_FIRST, '');
    if (!RE_TOKEN_FIRST.test(afterNumber)) return decline(ctx, 'does not begin with an INT/EXT/EST token');
    if (afterNumber !== text || RE_NUMBER_LAST.test(text) || ctx.marginNumbers?.has(ctx.index) === true) {
      return decline(ctx, 'a scene number is printed on this line — the numbered rules read it, and their verdict stands');
    }
    // A heading too long for one line wraps onto the next, at its own left
    // edge, in capitals, with no blank line between (see headingWrap in
    // scenes.ts, which joins it into the scene's slug). Read the two lines
    // as one before asking for a time of day.
    let heading = parseHeading(text);
    const next = ctx.lines[ctx.index + 1];
    if (heading.time === null && next !== undefined && wrapsOnto(ctx.line, next)) {
      heading = parseHeading(`${text} ${collapseWhitespace(next.text)}`);
    }
    if (heading.intExt === null || heading.locationParts.length === 0 || heading.time === null) {
      return decline(ctx, 'not a strict heading: needs a location and a time of day after the INT/EXT token');
    }
    if (!outsideBodyTextBlock(ctx)) {
      return decline(
        ctx,
        `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
      );
    }

    // INSIDE A MONTAGE: back to the numbered heading this line sits under,
    // across any montage item above it. The nearest montage mark decides — an
    // END MONTAGE closes the montage before it.
    for (let i = ctx.index - 1; i >= 0; i -= 1) {
      const line = ctx.lines[i];
      if (!line || FURNITURE.has(line.type) || SPOKEN.has(line.type)) continue;
      const mark = montageMarkOf(line.text);
      if (mark === 'close') break;
      if (mark === 'open') {
        return decline(
          ctx,
          `a montage opens at line ${i} above and has not ended — its shots are items of one ` +
            'scene, not scenes of their own',
        );
      }
      if (printsSceneNumber(ctx, line, i)) break;
    }

    // ABOVE: back to the heading this line sits under. The NEAREST marker
    // decides — a return closes the flashback or intercut before it.
    let content = false;
    let markerAbove: { marker: Marker; at: number } | null = null;
    let numberedAbove: number | null = null;
    for (let i = ctx.index - 1; i >= 0; i -= 1) {
      const line = ctx.lines[i];
      if (!line || FURNITURE.has(line.type)) continue;
      if (!SPOKEN.has(line.type) && startsAStretch(ctx, line, i)) {
        if (printsSceneNumber(ctx, line, i) && !RE_OMITTED.test(line.text)) numberedAbove = i;
        break;
      }
      if (markerAbove === null && !SPOKEN.has(line.type)) {
        const marker = markerOf(line.text);
        if (marker !== null) markerAbove = { marker, at: i };
      }
      if (isContent(line)) content = true;
    }
    if (markerAbove?.marker === 'intercut') {
      return decline(
        ctx,
        `an INTERCUT at line ${markerAbove.at} above, inside the same numbered scene — ` +
          'an intercut location belongs to the scene it cuts within',
      );
    }
    if (markerAbove?.marker === 'flashback') {
      return decline(
        ctx,
        `a FLASHBACK at line ${markerAbove.at} above opens a flashback inside the numbered scene, ` +
          'and nothing has closed it',
      );
    }
    if (numberedAbove !== null && !content) {
      return decline(
        ctx,
        `completes the numbered heading at line ${numberedAbove}, directly above with no action ` +
          'between — part of that heading, not a scene of its own',
      );
    }

    // BELOW: on to the next heading.
    for (let i = ctx.index + 1; i < ctx.lines.length; i += 1) {
      const line = ctx.lines[i];
      if (!line || FURNITURE.has(line.type) || SPOKEN.has(line.type)) continue;
      if (startsAStretch(ctx, line, i)) break;
      const marker = markerOf(line.text);
      if (marker === null) continue;
      if (marker === 'flashback') break; // a flashback that opens below is inside THIS scene
      return decline(
        ctx,
        marker === 'intercut'
          ? `an INTERCUT at line ${i} below, before the next heading — an intercut location belongs ` +
              'to the scene it cuts within'
          : `the story returns at line ${i} below (BACK TO / END FLASHBACK) — this place is a cutaway ` +
              'inside the numbered scene',
      );
    }

    return {
      slug: text,
      displayNumber: null,
      confidence: 0.9,
      intExt: heading.intExt,
    };
  },
};
