import { collapseWhitespace } from '../text-utils.js';
import { BUCKET_TOLERANCE } from '../layout/margins.js';
import {
  decline,
  describeX,
  type RuleContext,
  type RuleMatch,
  type SluglineRule,
} from './types.js';

/**
 * A scene whose number is printed in the page MARGINS rather than inline.
 *
 * `47   OMITTED   47` — three text objects on one baseline, the outer two
 * numeric and agreeing, the middle one a word. Line reconstruction lifts the
 * number out into ctx.marginNumbers and leaves the bare text, at which point
 * no other rule has anything to match on.
 *
 * ITS OWN RULE, deliberately, rather than a loosening of slug.numbered.v1.
 * A number in BOTH true margins is a STRONGER signal than one printed inline,
 * not a weaker variant of it: the margins are outside the text block, so
 * nothing but a scene number is ever printed there, and reconstruction has
 * already cross-checked that the two agree. slug.numbered.v1 is the
 * highest-false-positive rule in the set — every numbered list and budget line
 * starts with a digit — so widening it to cover a stronger signal would be
 * exactly the wrong direction. Kept separate, `--explain` stays legible and
 * corpus:mutate can guard the two independently.
 *
 * The middle fragment does NOT have to look like a slugline. That is the whole
 * point: an OMITTED slot is a real, numbered scene whose text is one word, and
 * losing it breaks the locked numbering the entire shooting schedule hangs off.
 */
export const slugMarginNumberV1: SluglineRule = {
  id: 'slug.marginnumber.v1',
  style: 'numbered',
  priority: 130,
  alwaysRuns: true,
  description:
    'A line carrying a scene number in both page margins. The margins are outside the ' +
    'text block, so the number is unambiguous and the text between them may be anything.',
  test(ctx: RuleContext): RuleMatch | null {
    const info = ctx.marginNumbers?.get(ctx.index);
    if (info === undefined) {
      return decline(ctx, 'no scene number was harvested from this baseline\'s margins');
    }
    const text = collapseWhitespace(ctx.line.text);
    if (text.length < 3) {
      return decline(ctx, `text between the numbers is ${text.length} chars, need >= 3`);
    }

    // FAIL CLOSED. This rule is alwaysRuns, so it bypasses style selection on
    // every document and must therefore be the most CONSERVATIVE rule in the
    // set, not the least. Without geometry the "in the page margin" claim
    // cannot be checked at all, and a guard that vanishes when confidence is
    // low is worse than no guard: it reads as protection in review while
    // providing none.
    //
    // An earlier version checked only that the outer fragments looked numeric
    // and agreed. That made it exactly as loose as slug.numbered.v1 — the rule
    // it was separated from to avoid — and produced 12 false boundaries, the
    // whole of one regression. The justification lived in this comment and
    // nothing enforced it.
    const margins = ctx.margins;
    if (margins === null) return decline(ctx, 'FAIL CLOSED: no margin profile');
    if (margins.confidence < 0.5) {
      return decline(ctx, `FAIL CLOSED: margin confidence ${margins.confidence.toFixed(2)} < 0.50`);
    }
    const action = margins.action;
    const rightEdge = ctx.bodyRightEdge;
    if (action === null) return decline(ctx, 'FAIL CLOSED: no action margin resolved');
    if (rightEdge === undefined) return decline(ctx, 'FAIL CLOSED: body right edge unknown');

    // The numbers must be OUTSIDE the body block — left of the action margin,
    // or right of where body text ends. At the ends of a baseline is not the
    // same thing and is what a fragmented render produces by accident.
    const outside = info.numberXs.every(
      (x) => x < action - BUCKET_TOLERANCE || x > rightEdge + BUCKET_TOLERANCE,
    );
    if (!outside) {
      return decline(
        ctx,
        `numbers at ${info.numberXs.map((x) => x.toFixed(0)).join('/')} are INSIDE the body ` +
          `block (${action.toFixed(0)}..${rightEdge.toFixed(0)}pt) — ends of a baseline, not margins`,
      );
    }

    // And the text between them must start where a heading starts.
    if (Math.abs(info.bodyX - action) > BUCKET_TOLERANCE) {
      return decline(
        ctx,
        `text starts at ${describeX(info.bodyX)}, not the action margin ${describeX(action)}`,
      );
    }

    return {
      slug: /^OMITTED$/i.test(text) ? 'OMITTED' : text,
      displayNumber: info.value,
      confidence: 1,
    };
  },
};
