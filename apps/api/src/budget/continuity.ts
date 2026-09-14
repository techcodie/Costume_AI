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
import type { StoryDay, StoryDayCandidates } from '@costume/screenplay-parser/story-day';

import type { Costume } from './costumes.js';

/** How confident the boundary itself is. The copy differs, so the shape does. */
export type BoundaryState = 'settled' | 'exposed';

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
   * `settled` — the day boundary is not in doubt, so the only open question is
   * the costume. `exposed` — the day itself is unresolved, so BOTH are open and
   * the copy has to say so or it asks a question resting on a maybe.
   */
  boundary: BoundaryState;
  /**
   * WHERE A SPLIT WOULD GO, if the designer says this is two costumes.
   *
   * The first scene in the span that belongs to a later day than the span's
   * first scene — `costume_split` means "starts a new costume at this scene"
   * (`breakdown/orphans.ts`), so this is the scene the new costume starts at.
   *
   * IT IS COMPUTED HERE BECAUSE IT IS ALREADY KNOWN HERE. The day of every
   * scene in the span is resolved three lines below, once, from the array the
   * caller passed. A client that re-derived it would be a second opinion on the
   * same question, free to disagree with the panel it sits in — and this file's
   * own header says the day lookup is resolved once and never carried from
   * another query.
   */
  splitAtSceneId: string;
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

    /*
     * POSITION AND DAY KEPT TOGETHER. The previous version mapped to days and
     * filtered, which is correct for "which days does this span touch" and
     * useless for "which SCENE is the first of the later day" — the filter
     * silently breaks the alignment between the two arrays. Pairing them keeps
     * the same set, in the same order, and keeps the scene reachable.
     */
    const dayed = positions
      .map((position) => ({ position, day: dayAt(position) }))
      .filter((p): p is { position: number; day: StoryDay } => p.day !== undefined);
    const days = dayed.map((p) => p.day);
    const first = days[0];
    const last = days[days.length - 1];
    if (first === undefined || last === undefined) continue;
    if (first.index === last.index) continue;

    /*
     * THE ROW THIS RULE CANNOT PRODUCE, asserted before the table is read.
     *
     * A question is only pushed when the span's first and last day differ, so a
     * scene on a later day MUST exist within it. If it does not, the pairing
     * above is broken and every split anchor after it would be wrong — and a
     * split anchored at the wrong scene cuts a costume somewhere the designer
     * did not point at, which is indistinguishable from an intended cut once it
     * is in the log.
     */
    const changesDay = dayed.find((p) => p.day.index !== first.index);
    if (changesDay === undefined) {
      throw new Error(
        `impossible: span ${costume.id} spans days ${first.index}..${last.index} `
        + 'yet no scene in it falls on a later day',
      );
    }
    const splitAtSceneId = sceneIds[changesDay.position];
    if (splitAtSceneId === undefined) {
      throw new Error(
        `impossible: scene position ${changesDay.position} is outside the array it came from`,
      );
    }

    /*
     * EXPOSED IF EITHER SIDE IS. A question that rests on a boundary the script
     * did not settle has to say so — otherwise it asks about a costume on the
     * strength of a day that may not exist.
     */
    const exposed = days.some((d) => d.openTransitions > 0);

    questions.push({
      costumeKey: costume.id,
      character: costume.character,
      sceneIds: positions.map((i) => sceneIds[i] ?? '').filter((id) => id !== ''),
      fromDay: first.index,
      toDay: last.index,
      splitAtSceneId,
      boundary: exposed ? 'exposed' : 'settled',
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
