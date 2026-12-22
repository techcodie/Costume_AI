import { collapseWhitespace } from '../text-utils.js';
import { computeCaseFlags, quoteText } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  harvestedNumber,
  hasSeparationAbove,
  hasUsableGeometry,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * `12  INT. HOUSE - DAY  12`, or `12. LOCATION`. Exported so page cleanup
 * (layout/cleanup.ts) splits a numbered CONTINUED head with the same numbers
 * this rule would read off it.
 */
export const RE_NUMBERED = /^(\d{1,3}[A-Z]?)[.)]?\s+(.*?)(?:\s+(\d{1,3}[A-Z]?))?$/;

/**
 * Highest false-positive risk in the rule set by a wide margin.
 *
 * Any numbered list, table of contents, or budget line begins with a digit and
 * a space. The guards are deliberately strict: at the action margin when
 * geometry exists, a blank line above when it does not, and a location of at
 * least three characters that is not ordinary sentence case.
 */
export const slugNumberedV1: SluglineRule = {
  id: 'slug.numbered.v1',
  style: 'numbered',
  priority: 90,
  description:
    'A leading scene number, then an all-caps location of >= 3 characters. ' +
    'Requires the action margin when geometry exists, blankBefore >= 1 otherwise.',
  test(ctx: RuleContext): RuleMatch | null {
    // The PRINTED text: RE_NUMBERED has no dash in it, and the slug is the
    // heading as printed minus its numbers — the writer's en dash included.
    const text = collapseWhitespace(ctx.line.text);

    const match = RE_NUMBERED.exec(text);
    if (!match) return decline(ctx, 'does not start with a scene number followed by a space');

    const leading = match[1] ?? '';
    const body = (match[2] ?? '').trim();
    // A PDF prints the second number in the page margin, where line
    // reconstruction lifts it out of the text before any rule sees it. Falling
    // back to the harvested value is what makes the agreement check below run
    // on a PDF at all — see harvestedNumber.
    const trailing = match[3] ?? harvestedNumber(ctx);
    if (body.length < 3) return decline(ctx, `location ${quoteText(body)} is under 3 characters`);
    if (trailing !== null && leading.toUpperCase() !== trailing.toUpperCase()) {
      return decline(
        ctx,
        `printed numbers disagree: leading ${leading}, trailing ${trailing} — a table row, ` +
          'not a heading numbered in both margins',
      );
    }

    // OMITTED slots are numbered scenes with no location at all.
    if (/^OMITTED$/i.test(body)) {
      return { slug: 'OMITTED', displayNumber: leading, confidence: 1 };
    }

    const flags = computeCaseFlags(body);
    if (!flags.isAllCaps && !flags.isCaseless) {
      return decline(ctx, `location ${quoteText(body)} is sentence case — a numbered list item, not a heading`);
    }

    if (hasUsableGeometry(ctx)) {
      if (!outsideBodyTextBlock(ctx)) {
        return decline(
          ctx,
          `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
        );
      }
    } else if (!hasSeparationAbove(ctx)) {
      return decline(ctx, 'no geometry to check, and no blank line above');
    }

    return {
      slug: body,
      displayNumber: leading,
      confidence: trailing !== null ? 1 : 0.85,
    };
  },
};
