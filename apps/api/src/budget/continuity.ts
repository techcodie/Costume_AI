/**
 * §5 — THE CONTINUITY CHECK, AND IT ONLY EVER ASKS.
 *
 * ── WHAT IT EMITS, AND WHAT IT REFUSES TO ──
 *
 * A costume that spans a story-day boundary is where to LOOK. It is not a
 * defect: a coat worn three days running, a uniform, a character who did not go
 * home — spanning is routinely correct and often deliberate. Asserting a defect
 * there would be the same trust failure §5 was redesigned to avoid, pointed the
 * other way, so **nothing in this file produces a finding**.
 *
 * That is not a stylistic choice, it is the measurement. `docs/story-day.md` §5:
 * the one shape that could earn an assertion is a change the SCRIPT states
 * inside a span the derivation did not split, and it occurs **0 of 22 times
 * across the corpus and 0 of 10 on the real scripts** — with the note channel at
 * 0 of the 7 spanning costumes that carry a note, on a join proved at 55 of 90.
 * §5 asserts nothing because there is nothing for it to assert.
 *
 * ── AND WHY IT IS WORTH ASKING ANYWAY ──
 *
 * 11% of every costume on a real feature spans a day boundary, and
 * `costumes.ts` states that the dominant error of the span derivation is
 * OVER-merging. The question is non-circular: the character is absent either
 * side of the boundary, so their own previous and next appearances are both
 * `DAY` and no rule fires, while the document crossed a night in between. The
 * story day says a night passed; the costume says nothing changed; the two used
 * DIFFERENT EVIDENCE and disagree. Nothing else in the product can produce that.
 *
 * ── ANSWERING IT WRITES AN OPERATION THAT ALREADY EXISTS ──
 *
 * `costume_join` confirms the span, `costume_split` breaks it. Both are already
 * built, both replay across a re-parse, and neither is invented here.
 */
import type { StoryDayCandidates } from '@costume/screenplay-parser/story-day';

import type { Costume } from './costumes.js';

/**
 * What the span crossed. The copy differs per state, so the shape does.
 *
 * `mixed` is not a corner case and was added because the data said so: HALF the
 * spanning costumes cross more than one boundary — 10 of 22 on the corpus, 5 of
 * 10 on the real scripts — and **every single multi-boundary span is mixed**,
 * 10 of 10 and 5 of 5. Copy that said "whether a night passes here", singular,
 * was wrong about half the population it was written for.
 */
export type BoundaryState = 'settled' | 'exposed' | 'mixed';

export interface ContinuityQuestion {
  /** The costume span being asked about. */
  costumeKey: string;
  character: string;
  /** Scene ids in the span, in document order. The client renders these. */
  sceneIds: string[];
  /** The day the span starts in, and the day it reaches. 1-based labels. */
  fromDay: number;
  toDay: number;
  /**
   * `settled` — every night crossed is one the script states, so the only open
   * question is the costume. `exposed` — every one is unresolved, so the DAYS
   * are open too and a question that did not say so would be asserting the
   * boundaries in order to ask about the costume. `mixed` — some of each, which
   * is what every multi-boundary span in the measured data actually is.
   */
  boundary: BoundaryState;
  /** How many day boundaries the span crosses. Day 1 to day 4 crosses three. */
  boundariesCrossed: number;
  /** Of those, how many the script settles and how many it leaves open. */
  settledCount: number;
  openCount: number;
  /** What the derivation saw. Never a verdict — the evidence, in its own words. */
  saw: string;
}

export interface ContinuityReport {
  questions: ContinuityQuestion[];
  /**
   * THE DENOMINATOR. A count of open questions with nothing to divide by is the
   * failure this repo has a formatter for: "3 questions" is unreadable without
   * "of 27 costumes". Carried as data so the renderer cannot drop it.
   */
  costumesTotal: number;
  /**
   * Stated in the response so a renderer cannot present this as a defect list.
   * The one field that makes the speech act unambiguous to a consumer.
   */
  asserts: 'nothing';
}

/**
 * The questions for one breakdown.
 *
 * `scenes` must be in document order and `costumes` must be the spans derived
 * from THOSE scenes — the day lookup is by position in that same array, resolved
 * once, never carried from another query.
 */
export function continuityQuestions(
  costumes: readonly Costume[],
  sceneIds: readonly string[],
  story: StoryDayCandidates,
): ContinuityReport {
  const indexOf = new Map(sceneIds.map((id, i) => [id, i]));
  const dayAt = (i: number) => story.days.find((d) => i >= d.startsAtScene && i <= d.endsAtScene);

  const questions: ContinuityQuestion[] = [];
  for (const costume of costumes) {
    const positions = costume.sceneRowIds
      .map((id) => indexOf.get(id))
      .filter((i): i is number => i !== undefined);
    if (positions.length === 0) continue;

    const days = positions.map(dayAt).filter((d) => d !== undefined);
    const first = days[0];
    const last = days[days.length - 1];
    if (first === undefined || last === undefined) continue;
    if (first.index === last.index) continue;

    /*
     * ── EACH BOUNDARY, SEPARATELY ──
     *
     * Days a..b cross the STARTS of days a+1..b, so a span from day 1 to day 4
     * crosses three. Counting them one at a time is what lets the question say
     * three rather than implying one.
     *
     * A boundary's night is UNRESOLVED when either adjacent day carries an
     * unexamined `NIGHT -> NIGHT`. Note where the uncertainty actually lives:
     * INSIDE a day, not at the boundary — which is the second thing the old
     * singular copy got wrong when it said "whether a night passes HERE".
     */
    const states: BoundaryState[] = [];
    for (let d = first.index + 1; d <= last.index; d += 1) {
      const day = story.days.find((x) => x.index === d);
      const previous = story.days.find((x) => x.index === d - 1);
      const open = (day?.openTransitions ?? 0) > 0 || (previous?.openTransitions ?? 0) > 0;
      states.push(open ? 'exposed' : 'settled');
    }
    const openCount = states.filter((s) => s === 'exposed').length;
    const settledCount = states.length - openCount;
    const boundary: BoundaryState =
      openCount === 0 ? 'settled' : settledCount === 0 ? 'exposed' : 'mixed';

    questions.push({
      costumeKey: costume.id,
      character: costume.character,
      sceneIds: positions.map((i) => sceneIds[i] ?? '').filter((id) => id !== ''),
      fromDay: first.index,
      toDay: last.index,
      boundary,
      boundariesCrossed: states.length,
      settledCount,
      openCount,
      /*
       * THE EVIDENCE, NOT A VERDICT. What the derivation actually did — no
       * rule fired — rather than what it concluded, because it concluded
       * nothing and saying otherwise would be the assertion this refuses.
       */
      saw: `no wardrobe line and no time break between the scenes ${costume.character} `
        + 'appears in, so the span was not divided',
    });
  }

  return { questions, costumesTotal: costumes.length, asserts: 'nothing' };
}
