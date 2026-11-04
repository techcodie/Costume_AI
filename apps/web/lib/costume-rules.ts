/**
 * WHY A COSTUME STARTS WHERE IT DOES — the rule that made each span, in words.
 *
 * ONE MAP, for every screen that says it. The costume page explains one span
 * at a time; Scene Studio's costume flow marks every change across the script.
 * Two copies of these sentences would let the same boundary be described two
 * ways on two screens, so both import this.
 *
 * The rules are the API's (`COSTUME_RULES` in apps/api/src/budget/costumes.ts),
 * and so is their strength ordering: a wardrobe line is the writer saying so,
 * a time break is an inference from a DAY/NIGHT flip, and continuity is the
 * absence of any evidence at all.
 */
export interface StartedBy {
  /** The sentence the costume page leads with. */
  label: string;
  /** The same fact in a few words, for a chart cell or a list. */
  short: string;
  /** How much the boundary rests on: the costume page words its caveat from this. */
  evidence: string;
}

export const STARTED_BY: Record<string, StartedBy> = {
  'costume.split.wardrobe_line.v1': {
    label: 'The script says the costume changes here',
    short: 'the script says they change',
    evidence: 'strong',
  },
  /*
   * WHAT THE RULE ACTUALLY TESTS, which is not "a new day". `splitRule` fires
   * when this scene's time and the character's PREVIOUS scene's differ with a
   * NIGHT on either side, or when the heading states a jump ("the next
   * morning", "weeks later"). Day into night on one story day fires too, and
   * a sentence saying "a new day starts here" under a Day 1 band would contradict
   * the band printed above it.
   */
  'costume.split.time_break.v1': {
    label: 'Time has moved on since their last scene — into or out of night, or a jump the heading states — so a change is assumed',
    short: 'time moved on — change assumed',
    evidence: 'inferred',
  },
  'costume.continuity.v1': {
    label: 'The first scene this character appears in',
    short: 'first appearance',
    evidence: 'none',
  },
  'costume.split.user.v1': {
    label: 'You split the span here',
    short: 'split by a person',
    evidence: 'yours',
  },
};

/**
 * The words for a rule, or the rule's own id when it is one this map has not
 * met. A rule without a sentence shows its id rather than a guess at one —
 * costume-detail.spec.ts fails on an unrecognised evidence class for the same
 * reason: a new rule needs a sentence, not a fallback.
 */
export function startedBy(rule: string): StartedBy {
  return STARTED_BY[rule] ?? { label: rule, short: rule, evidence: 'unknown' };
}
