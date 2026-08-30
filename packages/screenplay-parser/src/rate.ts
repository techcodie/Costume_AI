/**
 * A RATE IS NEVER PRINTED WITHOUT ITS DENOMINATOR, AND NEVER OVER ZERO.
 *
 * ── WHY THIS IS A FUNCTION AND NOT A CONVENTION ──
 *
 * `docs/story-day.md` §8(d). Zero boundaries accepted out of zero proposed is
 * not 100%, and it is not 0% either — it is not a rate at all. Rendering it as
 * one would make the document where the derivation knows LEAST display the most
 * reassuring possible number, which is the exact failure the whole no-signal
 * section is about: a confident figure standing where there is no information.
 *
 * A rule in a document is a rule somebody reimplements as `a / b * 100` at the
 * call site. So the ratio is computed here or not at all, and this refuses the
 * zero denominator rather than trusting a caller to check it first.
 *
 * The denominator travels WITH the figure in every form. `4 of 6` is checkable;
 * `67%` is a claim whose basis has been thrown away, and this repo has already
 * paid for one of those — a `84%` that turned out to be post-filter, measured
 * against a population nobody had stated.
 */

/** A rate that knows its own denominator, and that may legitimately have none. */
export interface Rate {
  numerator: number;
  denominator: number;
}

/**
 * Render a rate for a person to read.
 *
 * Always `n of d`. Never a bare percentage: the denominator is the part a
 * reader needs in order to know whether to believe the fraction.
 *
 * A zero denominator renders `n/a (0 <noun>)` — never `0%`, never `100%`, and
 * never an empty string, because a blank reads as "nothing to report" when the
 * truth is "nothing was asked".
 */
export function formatRate(rate: Rate, noun = 'candidates'): string {
  if (!Number.isFinite(rate.denominator) || rate.denominator <= 0) {
    return `n/a (0 ${noun})`;
  }
  return `${rate.numerator} of ${rate.denominator} ${noun}`;
}

/**
 * The percentage, for the rare surface that genuinely wants one — and it still
 * cannot have it without the fraction beside it.
 *
 * Returns `null` on a zero denominator. Null rather than 0: a caller that
 * defaults it with `?? 0` has written the bug this file exists to prevent, and
 * a null forces the decision to be visible in the code.
 */
export function ratePercent(rate: Rate): number | null {
  if (!Number.isFinite(rate.denominator) || rate.denominator <= 0) return null;
  return Math.round((rate.numerator / rate.denominator) * 1000) / 10;
}

/**
 * `4 of 6 candidates (67%)`, or `n/a (0 candidates)`.
 *
 * The only sanctioned way to show a percentage: the fraction leads, the percent
 * follows in brackets, and the zero case has no percentage to show.
 */
export function formatRateWithPercent(rate: Rate, noun = 'candidates'): string {
  const pct = ratePercent(rate);
  if (pct === null) return formatRate(rate, noun);
  return `${formatRate(rate, noun)} (${pct}%)`;
}
