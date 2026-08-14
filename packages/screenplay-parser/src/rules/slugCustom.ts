import { collapseWhitespace } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  hasSeparationAbove,
  lineShape,
  nextBodyLine,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * Bare location lines used as headings, with no keyword and no INT/EXT.
 *
 * The load-bearing signal is RECURRENCE. A single all-caps line at the action
 * margin is ambiguous with a shout, a title card, or an emphatic action line;
 * the same line appearing three times at consistent intervals is a header
 * scheme. That cannot be decided line by line, which is why this rule reads
 * ctx.textCounts.
 *
 * All-caps is a usual marker, NOT a requirement — a caseless script has no
 * such thing and would otherwise be unparseable in this style.
 */
/**
 * Everything slug.custom.v1 checks EXCEPT recurrence.
 *
 * Exported so the profiler can tell two very different situations apart: a
 * document with no bare-location headers at all, and a document full of them
 * where none happens to repeat. The second is a custom-style script we cannot
 * parse, and the user needs to be told that rather than handed one scene.
 */
export function isCustomHeaderShape(ctx: RuleContext): boolean {
  const text = collapseWhitespace(ctx.line.text);
  if (text.length < 3 || text.length > 60) return false;
  if (/[.!?,;]$/.test(text)) return false;
  if (!hasSeparationAbove(ctx)) return false;
  if (!outsideBodyTextBlock(ctx)) return false;
  return nextBodyLine(ctx) !== null;
}

export const slugCustomV1: SluglineRule = {
  id: 'slug.custom.v1',
  style: 'custom',
  priority: 50,
  description:
    'A recurring line at the action margin: blankBefore >= 1, next line non-blank, ' +
    'length 3..60, no terminal punctuation, and the same text appears elsewhere.',
  test(ctx: RuleContext): RuleMatch | null {
    const text = collapseWhitespace(ctx.line.text);
    if (text.length < 3 || text.length > 60) {
      return decline(ctx, `length ${text.length} is outside the 3..60 a bare location line takes`);
    }
    if (/[.!?,;]$/.test(text)) return decline(ctx, 'ends in sentence punctuation — prose, not a header');
    if (!hasSeparationAbove(ctx)) return decline(ctx, 'no blank line above; it continues the block before it');
    if (!outsideBodyTextBlock(ctx)) {
      return decline(
        ctx,
        `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
      );
    }

    const next = nextBodyLine(ctx);
    if (next === null) return decline(ctx, 'nothing follows it — a header with no scene under it');

    // Recurrence by TEXT or by SHAPE. THE LANE appears once, but it shares its
    // shape with THE ALLOTMENT and THE KITCHEN which each appear twice — and a
    // header appearing once among recurring peers is still a header. Text-only
    // recurrence silently drops every location a script visits exactly once,
    // which is most of them.
    const byText = ctx.textCounts.get(text.toUpperCase()) ?? 0;
    if (byText >= 2) return { slug: text, displayNumber: null, confidence: 0.75 };

    const shape = lineShape(ctx.line, ctx.lines[ctx.index + 1]);
    const byShape = ctx.shapeCounts?.get(shape) ?? 0;
    if (byShape < 2) {
      return decline(
        ctx,
        `RECURRENCE is the signal and there is none: text appears ${byText}x, ` +
          `shape "${shape}" appears ${byShape}x among text-recurring peers (need 2 of either)`,
      );
    }
    return { slug: text, displayNumber: null, confidence: 0.6 };
  },
};
