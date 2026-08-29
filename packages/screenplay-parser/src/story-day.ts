/**
 * CANDIDATE STORY DAYS — PRODUCTION ONLY. Nothing here decides anything.
 *
 * ── WHAT THIS IS AND IS NOT ──
 *
 * A story day is a JUDGEMENT: "did they sleep between these two scenes" is not
 * a fact on the page. It is also a BOUNDARY, and the founding rule is that the
 * LLM never decides a boundary. So this derives CANDIDATES deterministically
 * from slugline times and stops. There is no acceptance flow here, no UI, no
 * model call, and no persistence — a user's correction is an operation
 * (`story_day_start` / `story_day_continue`, migration 0056) and lives in the
 * log, not in this file.
 *
 * ── THE RULE, AND WHY IT IS THIS ONE ──
 *
 *     A new candidate day begins at the first scene whose resolved time is NOT
 *     `NIGHT`, where the previous scene's resolved time WAS `NIGHT`.
 *
 * Leaving night, not entering it. You sleep at night, so the day increments
 * coming OUT of one — which is why `DAY -> NIGHT` must not start a day. It is
 * the same evening.
 *
 * Plus the arm that is currently unexercised and must exist anyway: a STATED
 * jump (`THE NEXT DAY`, `TWO WEEKS LATER`) begins a day wherever it appears. It
 * fired 0 times across both real scripts and all 56 corpus fixtures. It stays
 * because it is the only UNAMBIGUOUS signal there is, and its absence is a
 * property of these documents rather than of screenplays.
 *
 * ── AND WHAT IT REFUSES TO DECIDE ──
 *
 * `NIGHT -> NIGHT` is undecidable from the page: two consecutive night scenes
 * are either the same night or two different ones and nothing says which. On
 * the real feature it is 17 transitions against the 6 the rule can decide, so
 * the blind spot is nearly three times the signal. Those transitions are
 * COUNTED and reported, never silently absorbed — `docs/story-day.md` §8, and
 * the repo's own rule: count when continuing produces a true but partial
 * answer.
 *
 * See `docs/story-day.md` for the measurement this rule was derived from.
 */
import type { Scene } from './types.js';

/** The page stating a jump outright. The only unambiguous new-day signal. */
const STATED_JUMP =
  /\b(?:the\s+)?next\s+(?:day|morning|night|evening|afternoon)\b|\b(?:day|days|week|weeks|month|months|year|years)\s+later\b|\bthat\s+(?:night|evening)\b|\blater\s+that\s+(?:day|night|evening)\b/i;

/** Why a candidate boundary was proposed. Never a free string. */
export type StoryDayReason = 'left-night' | 'stated-jump';

export interface StoryDayBoundary {
  /** Index into the scenes array of the scene the day BEGINS at. */
  sceneIndex: number;
  reason: StoryDayReason;
  /** The resolved times either side, so a reader can check the claim. */
  from: string | null;
  to: string | null;
}

export interface StoryDayCandidates {
  /**
   * Proposed boundaries, in document order. EMPTY IS A REAL ANSWER and is not
   * the same as "one day" — see `dayCount` below.
   */
  boundaries: StoryDayBoundary[];
  /**
   * How many candidate days the boundaries imply, or **null** when the document
   * carries no time signal at all.
   *
   * `null` rather than `1`. One story day covering every scene is a CONFIDENT
   * FALSEHOOD on a script that never stated a time: it asserts the whole film
   * happens in a day, and the continuity check would then read every legitimate
   * costume change as a same-day contradiction. `null` is the true but partial
   * answer — nothing is known — and the caller must render it as such.
   */
  dayCount: number | null;
  /** Scenes whose heading carried a time the parser could resolve. */
  scenesWithTime: number;
  /** Total scenes. The denominator for every figure above. */
  scenesTotal: number;
  /**
   * `NIGHT -> NIGHT` transitions: the page spoke and did not settle it.
   * Reported rather than absorbed, because it is the size of what this cannot
   * decide.
   */
  undecidable: number;
}

/**
 * Propose candidate story days for a document.
 *
 * Scenes must be in document order. Nothing is written and nothing is decided;
 * the result is a proposal a person corrects.
 */
export function storyDayCandidates(scenes: readonly Scene[]): StoryDayCandidates {
  const scenesTotal = scenes.length;
  const scenesWithTime = scenes.filter((s) => s.timeOfDay !== null).length;

  const boundaries: StoryDayBoundary[] = [];
  let undecidable = 0;

  for (let i = 1; i < scenes.length; i += 1) {
    const previous = scenes[i - 1];
    const current = scenes[i];
    if (previous === undefined || current === undefined) continue;

    const from = previous.timeOfDay;
    const to = current.timeOfDay;
    const raw = current.timeOfDayRaw;

    // 1. THE PAGE SAID SO. Checked first: a stated jump outranks everything,
    //    including an inherited CONTINUOUS, because the writer wrote it down.
    if (raw !== null && STATED_JUMP.test(raw)) {
      boundaries.push({ sceneIndex: i, reason: 'stated-jump', from, to });
      continue;
    }

    // 2. NOTHING PASSED. CONTINUOUS / SAME / MOMENTS LATER — the parser already
    //    resolved these and said so, so no day can have started.
    if (current.timeOfDayInherited) continue;

    // 3. THE PARSER REFUSED TO RESOLVE IT, and so does this. Bare LATER can
    //    cross a night; guessing here is the thing the parser declined to do.
    if (from === null || to === null) continue;

    // 4. TWO NIGHTS IN A ROW. The page spoke and did not settle it. Counted,
    //    never absorbed.
    if (from === 'NIGHT' && to === 'NIGHT') {
      undecidable += 1;
      continue;
    }

    // 5. LEFT THE NIGHT. The day increments coming OUT of one, not into it.
    if (from === 'NIGHT') {
      boundaries.push({ sceneIndex: i, reason: 'left-night', from, to });
    }
  }

  /*
   * ── NO SIGNAL IS `null`, NOT ONE DAY ──
   *
   * A document where no heading resolved a time cannot support a story day at
   * all. Returning 1 would be a confident falsehood; returning null is the true
   * but partial answer, and it forces every caller to handle the case rather
   * than reading a number that means nothing.
   *
   * A document that DOES carry times and yields no boundaries is a different
   * thing: it is genuinely one day, and says so with a real 1.
   */
  const dayCount = scenesWithTime === 0 ? null : boundaries.length + 1;

  return { boundaries, dayCount, scenesWithTime, scenesTotal, undecidable };
}
