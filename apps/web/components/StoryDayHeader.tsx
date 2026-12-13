/**
 * THE STORY-DAY HEADER — the surface that exists when the thing it describes
 * does not.
 *
 * ── WHY A HEADER AND NOT A CHIP PER DAY ──
 *
 * `docs/story-day.md` §8. Two of the four regimes render no day at all, so
 * anything hung off a day disappears exactly when a designer most needs telling
 * why. This is the one place guaranteed to render in all four, and that is its
 * whole job.
 *
 * ── NOTHING HERE IS AN ERROR ──
 *
 * A script that leaves a night unresolved, or never puts a time on a heading, is
 * not a shortfall of the parser. It is a property of the screenplay. So no
 * regime is styled as a failure and no string implies the tool failed to look —
 * the derivation ran in every case, and the fraction is the evidence.
 *
 * ── AND NOTHING IS PERSISTED ──
 *
 * The rule runs at RENDER time. It is pure and reads only fields the parse
 * already produced. No derivation at parse time, no operation written, no part
 * of migration 0056 touched. Correcting a day is a separate act, and it is not
 * this component.
 */
'use client';

import {
  storyDayCandidates,
  type StoryDay,
  type StoryDayCorrection,
} from '@costume/screenplay-parser/story-day';
import { formatRate } from '@costume/screenplay-parser/rate';
import { Term } from './Term';

/** Only the fields the rule reads. Keeps the client bundle to a type import. */
export interface StoryDayScene {
  timeOfDay: string | null;
  timeOfDayRaw: string | null;
  timeOfDayInherited: boolean;
}

/**
 * The four regimes, named. `docs/story-day.md` §8.
 *
 * Regime 3 is NOT a script-level property — it is the case where the script's
 * ONE day happens to be exposed. The exposure itself is read off the day, which
 * is the shape regime 1 needs: there, four days can be settled while a fifth is
 * not.
 */
type Regime = 'boundaries' | 'one-day-settled' | 'one-day-exposed' | 'no-signal';

/**
 * READ OFF THE DAYS, NOT OFF THE RULE'S PROPOSALS.
 *
 * This used to branch on `boundaries.length`, which is what the RULE proposed
 * and is unchanged by a correction. A designer who asserts a boundary on a
 * script with no time signal produces two days and zero proposals, and the old
 * test would have called that regime 2 — "one day, nothing divides it" — beside
 * a header showing two days.
 *
 * `days.length` is the corrected answer, and the corrected answer is what a
 * reader is looking at.
 */
function regimeOf(days: readonly StoryDay[]): Regime {
  if (days.length === 0) return 'no-signal';
  if (days.length > 1) return 'boundaries';
  return (days[0]?.openTransitions ?? 0) > 0 ? 'one-day-exposed' : 'one-day-settled';
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function StoryDayHeader({ scenes, corrections = [] }: {
  scenes: readonly StoryDayScene[];
  /**
   * What a person has recorded, resolved to positions in THIS array.
   *
   * Empty is the honest default: a script with no corrections has none. It is
   * NOT the same as "the corrections could not be read" — the studio renders a
   * separate line for that, the same way it does for tags, because an unread
   * list rendered as an empty one invites somebody to record the answer twice.
   */
  corrections?: readonly StoryDayCorrection[];
}): React.ReactElement {
  /*
   * RUN AT RENDER. Pure, and over a few hundred scenes at most — the parse
   * already did the expensive part when it resolved the times.
   */
  const out = storyDayCandidates(scenes as never, corrections);
  const regime = regimeOf(out.days);

  /*
   * THE DENOMINATOR, IN EVERY REGIME. It is what proves the derivation ran: a
   * crash renders no number, and a rule that silently returned nothing has no
   * fraction to print. Through `formatRate`, so a zero denominator can never
   * become a percentage.
   */
  const timed = formatRate(
    { numerator: out.scenesWithTime, denominator: out.scenesTotal }, 'timed',
  );

  /*
   * EXPOSURE IS COUNTED OFF THE DAYS, never off the document total. The total
   * cannot say WHICH day is open, and on `pdf-standard.pdf` — five days, one
   * open transition — using it would mark four settled days as uncertain.
   */
  const exposedDays = out.days.filter((d) => d.openTransitions > 0);
  const observed = out.days.filter((d) => d.provenance === 'observed').length;
  /*
   * A CORRECTED DAY IS COUNTED SEPARATELY AND NEVER AS `observed`.
   *
   * `observed` is a claim about the script that a reader can go and check.
   * Folding a designer's assertion into it would make the header say the page
   * divided the story where a person did — the same line `specified` and
   * `chosen` hold everywhere else in this product.
   */
  const chosen = out.days.filter((d) => d.provenance === 'chosen').length;
  const printedDays = out.days.filter((d) => d.provenance === 'observed' && d.startedBy === 'printed-day').length;
  const assumed = out.days.length - observed - chosen;
  /*
   * DAY ONE crosses no boundary, so the parser calls it assumed. When its own
   * heading prints its DAY number the page states it, and the header says the
   * day came from the headings rather than from nowhere.
   */
  const firstPrinted = out.days.some((d) => d.startsAtScene === 0 && d.provenance === 'assumed' && d.printedDay !== null) ? 1 : 0;
  const fromHeadings = printedDays + firstPrinted;
  const settledTotal = out.days.reduce((n, d) => n + d.settledTransitions, 0);

  let summary: string;
  let detail: string;

  switch (regime) {
    case 'boundaries':
      // Day one is always assumed — nothing observed the document starting —
      // so the split is stated rather than leaving a reader to wonder why
      // "5 days" and "4 boundaries" differ by one.
      summary = plural(out.days.length, 'day');
      detail = [
        // A day the heading PRINTS is observed too, but it is said apart: the
        // reader can check it against the DAY number on the page.
        ...(fromHeadings > 0 ? [`${fromHeadings} from the DAY numbers in the headings`] : []),
        ...(fromHeadings === 0 || observed > printedDays ? [`${observed - printedDays} from observed boundaries`] : []),
        ...(chosen > 0 ? [`${chosen} you recorded`] : []),
        // With no printed days the split is always stated, "0 assumed" included.
        ...(fromHeadings === 0 || assumed - firstPrinted > 0 ? [`${assumed - firstPrinted} assumed`] : []),
      ].join(', ');
      break;
    case 'one-day-settled':
      if (out.days[0]?.printedDay != null && out.scenesWithPrintedDay === out.scenesTotal) {
        // Every heading prints the same day: the page says so, nothing is assumed.
        summary = '1 day';
        detail = `every heading prints DAY ${out.days[0].printedDay}`;
        break;
      }
      summary = '1 day, assumed';
      /*
       * "NOTHING DIVIDES IT" AND "YOU CHECKED" ARE DIFFERENT FACTS, and both
       * render as zero open transitions. A day somebody examined has earned
       * confidence a day nobody looked at has not, so it says which.
       */
      detail = settledTotal > 0
        ? `you settled ${plural(settledTotal, 'transition')}; nothing else divides it`
        : 'nothing in the script divides it';
      break;
    case 'one-day-exposed':
      summary = '1 day, assumed';
      detail = `the script leaves ${plural(
        exposedDays[0]?.openTransitions ?? 0, 'transition',
      )} open`;
      break;
    case 'no-signal':
    default:
      // NOT "not derivable" — that describes the tool. This describes the
      // script, which is where the cause actually is.
      summary = 'no days';
      detail = 'too few times to divide the script';
      break;
  }

  /*
   * REGIME 1 CARRIES ITS EXPOSURE TOO, and it is the common case: 26 of 94
   * candidate days across the corpus have an open transition inside them,
   * against the 4 fixtures that are wholly one exposed day. Reporting it only
   * in regime 3 would understate it six-fold.
   */
  const exposure = regime === 'boundaries' && exposedDays.length > 0
    ? `${exposedDays.length} with an open transition`
    : null;

  return (
    <span
      className="sheet-bar__story-day"
      data-testid="story-day-header"
      data-regime={regime}
    >
      {/* Underlined as jargon: the definition sits BESIDE the test-id'd span,
          not inside it, so the span's text is still exactly the summary. */}
      <Term k="story-day">
        <span className="sheet-bar__story-day-summary" data-testid="story-day-summary">
          {summary}
        </span>
      </Term>
      {' · '}
      <span className="sheet-bar__story-day-detail" data-testid="story-day-detail">
        {detail}
      </span>
      {exposure === null ? null : (
        <>
          {' · '}
          <Term k="open-transition"><span data-testid="story-day-exposure">{exposure}</span></Term>
        </>
      )}
      {' · '}
      {/* THE FRACTION. Always, in every regime. */}
      <span className="sheet-bar__story-day-timed" data-testid="story-day-timed">
        {timed}
      </span>
    </span>
  );
}
