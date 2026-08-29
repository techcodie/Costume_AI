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

/**
 * ONE CANDIDATE STORY DAY.
 *
 * ── EXPOSURE BELONGS TO THE DAY, NOT TO THE SCRIPT ──
 *
 * An earlier version returned a single `undecidable` count for the whole
 * document, and it is wrong on the very first fixture that has both. In
 * `pdf-standard.pdf` the rule finds five days and one `NIGHT -> NIGHT`
 * transition: ONE of those days has an open transition inside it and FOUR do
 * not. A script-level flag would mark all five, which is a claim about four
 * days that the page fully settles.
 *
 * So the count hangs off the day it is inside. `openTransitions` is how many
 * times, WITHIN this day, the page spoke and did not settle whether a night had
 * passed — and it is the number §5's continuity check needs in order to know
 * whether a same-day costume change is a finding or a question.
 */
export interface StoryDay {
  /** 1-based ordinal label. A LABEL, not an identity — see `docs/story-day.md` §7. */
  index: number;
  /** Scene index this day begins at. Day 1 begins at 0. */
  startsAtScene: number;
  /** Scene index this day ends at, inclusive. */
  endsAtScene: number;
  /**
   * `observed` only if the day BEGINS at an observed boundary. Day one is
   * therefore always `assumed`: nothing observed its start, the document simply
   * began. See `docs/specified-vs-chosen.md` §12 for why there is no fourth term.
   */
  provenance: 'observed' | 'assumed';
  /** What produced the boundary this day starts at. Null for day one. */
  startedBy: StoryDayReason | null;
  /**
   * `NIGHT -> NIGHT` transitions INSIDE this day: the page spoke and did not
   * settle it. Zero means the assumption was never tested; non-zero means this
   * day may in truth be several.
   */
  openTransitions: number;
}

export interface StoryDayCandidates {
  /**
   * The candidate days, in document order. **Empty when the document carries no
   * time signal at all** — which is not the same as one day, see `dayCount`.
   */
  days: StoryDay[];
  /**
   * Proposed boundaries, in document order. EMPTY IS A REAL ANSWER and is not
   * the same as "one day".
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
   * Every `NIGHT -> NIGHT` in the document — the SUM of each day's
   * `openTransitions`, kept for reporting only.
   *
   * A consumer deciding anything about a particular day must read that day's
   * own count. This total cannot say WHICH day is exposed, and using it as if
   * it could is the script-level flag this design rejects.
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
  /** Scene indices where the page spoke and did not settle it. */
  const openAt: number[] = [];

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

    // 4. TWO NIGHTS IN A ROW. The page spoke and did not settle it. RECORDED BY
    //    POSITION, so it can be attributed to the day it falls inside — a bare
    //    total cannot say which day is exposed.
    if (from === 'NIGHT' && to === 'NIGHT') {
      openAt.push(i);
      continue;
    }

    // 5. LEFT THE NIGHT. The day increments coming OUT of one, not into it.
    if (from === 'NIGHT') {
      boundaries.push({ sceneIndex: i, reason: 'left-night', from, to });
    }
  }

  /*
   * ── NO SIGNAL IS AN EMPTY DAY LIST, NOT ONE DAY ──
   *
   * A document where no heading resolved a time cannot support a story day at
   * all. Returning one would be a confident falsehood; returning none is the
   * true but partial answer, and it forces every caller to handle the case
   * rather than reading a number that means nothing.
   *
   * A document that DOES carry times and yields no boundaries is a different
   * thing: it is genuinely one day, and says so with a real day.
   */
  const days: StoryDay[] = [];
  if (scenesWithTime > 0 && scenesTotal > 0) {
    const starts = [0, ...boundaries.map((b) => b.sceneIndex)];
    for (let d = 0; d < starts.length; d += 1) {
      const startsAtScene = starts[d] ?? 0;
      const nextStart = starts[d + 1] ?? scenesTotal;
      const endsAtScene = nextStart - 1;
      /*
       * ATTRIBUTED TO THE DAY IT FALLS INSIDE. An open transition at scene `i`
       * is a transition INTO `i`, so it belongs to the day containing `i` —
       * which is this one when `startsAtScene < i <= endsAtScene`. It can never
       * be at `startsAtScene`, because a day starts at a boundary and a
       * boundary is not an open transition.
       */
      const openTransitions = openAt.filter(
        (i) => i > startsAtScene && i <= endsAtScene,
      ).length;
      /*
       * DAY ONE IS ALWAYS `assumed`. Nothing observed its start; the document
       * simply began. Every later day begins at a boundary the rule observed.
       */
      const boundary = d === 0 ? null : boundaries[d - 1];
      days.push({
        index: d + 1,
        startsAtScene,
        endsAtScene,
        provenance: boundary === undefined || boundary === null ? 'assumed' : 'observed',
        startedBy: boundary?.reason ?? null,
        openTransitions,
      });
    }
  }

  return {
    days,
    boundaries,
    dayCount: days.length === 0 ? null : days.length,
    scenesWithTime,
    scenesTotal,
    undecidable: openAt.length,
  };
}
