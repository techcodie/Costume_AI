import type { HeaderStyle } from '../types.js';
import type { ParsedHeading } from '../heading.js';
import type { RuleContext, RuleMatch, SluglineRule } from './types.js';
import { slugIntextV1 } from './slugIntext.js';
import { slugSceneKeywordV1 } from './slugSceneKeyword.js';
import { slugNumberedV1 } from './slugNumbered.js';
import { slugCustomV1 } from './slugCustom.js';
import { slugMontageV1 } from './slugMontage.js';
import { slugMarginNumberV1 } from './slugMarginNumber.js';
import { slugUnnumberedV1 } from './slugUnnumbered.js';
import { matchNonSplitter } from './nonSplitters.js';
import { isDisabled } from '../mutation.js';
import { quoteText } from '../text-utils.js';

/**
 * The rule registry.
 *
 * `as const` is load-bearing: BoundaryRuleId is derived from it, so adding a
 * rule extends the type and removing one is a compile error at every call
 * site that referenced it. This is the union promised when Scene.boundaryRuleId
 * was deliberately left as `string` — the rule set now exists, so the type can
 * be exact without drifting.
 */
export const RULES = [
  slugMarginNumberV1,
  slugMontageV1,
  slugSceneKeywordV1,
  slugIntextV1,
  slugNumberedV1,
  slugUnnumberedV1,
  slugCustomV1,
] as const satisfies readonly SluglineRule[];

export type BoundaryRuleId =
  | (typeof RULES)[number]['id']
  | 'slug.hinted.v1'
  | 'declared.fdx'
  | 'declared.fountain'
  | 'fallback.whole-document';

export interface BoundaryDecision {
  match: RuleMatch;
  ruleId: BoundaryRuleId;
  /** The heading already read by its hinted words; absent, heading.ts reads it. */
  parsed?: ParsedHeading;
}

/**
 * Decide whether a line starts a scene under the winning style.
 *
 * Non-splitters are checked FIRST and win outright. A line like
 * `INTERCUT WITH: INT. SUBMARINE B-59 - CONTROL ROOM - NIGHT` contains a
 * complete valid heading; if the rules ran first it would become a boundary
 * and the intercut would split into two single-location scenes.
 */
export function decideBoundary(ctx: RuleContext, style: HeaderStyle): BoundaryDecision | null {
  if (matchNonSplitter(ctx.line.text) !== null) return null;

  for (const rule of applicableRules(style)) {
    const match = rule.test(ctx);
    if (match) return { match, ruleId: rule.id };
  }
  return null;
}

/** Rules eligible under this style, strongest first. */
function applicableRules(style: HeaderStyle): SluglineRule[] {
  return RULES.filter(
    (r) => (r.alwaysRuns === true || runsUnderStyle(r, style)) && !isDisabled(`rule:${r.id}`),
  ).sort((a, b) => b.priority - a.priority);
}

/** A rule runs under its own style, or under the styles it names instead (SluglineRule.runsUnder). */
function runsUnderStyle(rule: SluglineRule, style: HeaderStyle): boolean {
  return rule.runsUnder === undefined ? rule.style === style : rule.runsUnder.includes(style);
}

/** What one rule did with one line. */
export interface RuleVerdict {
  ruleId: string;
  priority: number;
  /** False when the rule never ran: wrong style, or mutated out. */
  eligible: boolean;
  fired: boolean;
  /** Why it declined, or what it matched. */
  detail: string;
}

export interface BoundaryExplanation {
  /** The non-splitter that pre-empted every rule, if any. */
  nonSplitter: { token: string; trailingHeading: string | null } | null;
  /** Every rule in the registry, in the order they were offered the line. */
  verdicts: RuleVerdict[];
  decision: BoundaryDecision | null;
}

/**
 * Re-run the boundary decision, recording why each rule said no.
 *
 * Runs THE SAME `test()` the parser runs, with a decline sink attached, rather
 * than a parallel description of what the rules are believed to do. A second
 * implementation written to explain the first drifts from it, and then `--why`
 * prints, with total confidence, the reason a line would have been rejected by
 * code that is no longer the code rejecting it.
 *
 * Rules stop at the first match in a real parse. Here every eligible rule is
 * offered the line even after one fires, because "which OTHER rules would have
 * taken this" is most of what you want to know when a boundary is wrong.
 */
export function explainBoundary(ctx: RuleContext, style: HeaderStyle): BoundaryExplanation {
  const nonSplitter = matchNonSplitter(ctx.line.text);
  const eligible = new Set(applicableRules(style).map((r) => r.id));
  const verdicts: RuleVerdict[] = [];
  let decision: BoundaryDecision | null = null;

  for (const rule of [...RULES].sort((a, b) => b.priority - a.priority)) {
    if (!eligible.has(rule.id)) {
      verdicts.push({
        ruleId: rule.id,
        priority: rule.priority,
        eligible: false,
        fired: false,
        detail: isDisabled(`rule:${rule.id}`)
          ? 'not run: disabled by mutation testing'
          : rule.runsUnder !== undefined
            ? `not run: runs under styles ${rule.runsUnder.join(', ')}, document style is "${style}"`
            : `not run: applies to style "${rule.style}", document style is "${style}"`,
      });
      continue;
    }
    let reason = 'declined, no reason recorded';
    const match = rule.test({ ...ctx, decline: (r) => { reason = r; } });
    verdicts.push({
      ruleId: rule.id,
      priority: rule.priority,
      eligible: true,
      fired: match !== null,
      detail:
        match === null
          ? reason
          : `MATCHED slug ${quoteText(match.slug)}` +
            `${match.displayNumber === null ? '' : `, number ${match.displayNumber}`}` +
            `, confidence ${match.confidence}`,
    });
    if (match !== null && decision === null && nonSplitter === null) {
      decision = { match, ruleId: rule.id };
    }
  }

  return { nonSplitter, verdicts, decision };
}

export { matchNonSplitter };
export type { RuleContext, RuleMatch, SluglineRule };
