import { collapseWhitespace, DASH_CHARS } from '../text-utils.js';
import {
  outsideBodyTextBlock,
  decline,
  describeX,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * A TITLED montage or series-of-shots header: `MONTAGE - THE LONG WINTER`.
 *
 * ADDITION beyond the four rules specified in the brief, and here is why it
 * has to exist. A titled montage is a scene in every header style — it appears
 * in intext scripts, numbered scripts and keyword scripts alike — so it cannot
 * belong to any one style's rule. Bare `MONTAGE` is a non-splitter and is
 * rejected before this rule ever runs; only the titled form reaches here.
 *
 * Without it, fixture text-montage.txt loses its montage scene entirely, since
 * that document's winning style is intext and `MONTAGE - THE LONG WINTER` has
 * no INT/EXT token for slug.intext.v1 to find.
 */
//
// Matched against the PRINTED text: the separator accepts any dash, and the
// slug keeps the one the writer typed.
const RE_TITLED_MONTAGE = new RegExp(String.raw`^(MONTAGE|SERIES OF SHOTS)\b\s*[\-${DASH_CHARS}:]\s*(.+)$`, 'i');

export const slugMontageV1: SluglineRule = {
  id: 'slug.montage.v1',
  style: 'intext',
  priority: 120,
  alwaysRuns: true,
  description: 'A titled MONTAGE or SERIES OF SHOTS header, which is a scene in any style.',
  test(ctx: RuleContext): RuleMatch | null {
    const text = collapseWhitespace(ctx.line.text);
    const match = RE_TITLED_MONTAGE.exec(text);
    if (!match) {
      return decline(ctx, 'not a TITLED montage — bare MONTAGE is a non-splitter, not a scene');
    }
    // Unreachable by construction — `(.+)` after a greedy `\s*` cannot capture
    // only whitespace. Kept as a backstop against a later loosening of the
    // regex, NOT as a guard: mutation testing shows removing either this or the
    // `(.+)` alone changes no behaviour, and only removing both lets a bare
    // MONTAGE through.
    if ((match[2] ?? '').trim() === '') return decline(ctx, 'montage keyword with an empty title');
    if (!outsideBodyTextBlock(ctx)) {
      return decline(
        ctx,
        `inside the body text block: line at ${describeX(ctx.line.x)}, ` +
          `dialogue margin ${describeX(ctx.margins?.dialogue ?? null)} — a heading ` +
          'cannot be spoken or quoted text',
      );
    }
    return { slug: text, displayNumber: null, confidence: 0.9, intExt: null };
  },
};
