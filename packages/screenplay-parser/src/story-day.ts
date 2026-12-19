/**
 * CANDIDATE STORY DAYS — PRODUCTION ONLY. Nothing here decides anything.
 *
 * ── WHAT THIS IS AND IS NOT ──
 *
 * A story day is a JUDGEMENT: "did they sleep between these two scenes" is not
 * a fact on the page. It is also a BOUNDARY, and the founding rule is that the
 * LLM never decides a boundary. So this derives CANDIDATES deterministically
 * from slugline times, and APPLIES what a person has already decided. There is
 * no UI here, no model call, and NO PERSISTENCE — a correction is an operation
 * in the log (`story_day_start` / `story_day_continue`, migration 0056;
 * `story_day_examined`, migration 0057) and this function only reads them, as
 * positions its caller has resolved against the very array it is passed.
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
import { parseHeading } from './heading.js';
import type { Scene } from './types.js';

/** The page stating a jump outright. The only unambiguous new-day signal. */
const STATED_JUMP =
  /\b(?:the\s+)?next\s+(?:day|morning|night|evening|afternoon)\b|\b(?:day|days|week|weeks|month|months|year|years)\s+later\b|\bthat\s+(?:night|evening)\b|\blater\s+that\s+(?:day|night|evening)\b/i;

/** Why a candidate boundary was proposed. Never a free string. */
export type StoryDayReason = 'left-night' | 'stated-jump' | 'printed-day';

/**
 * THE THREE THINGS A PERSON CAN SAY, named exactly as the log stores them.
 *
 * Deliberately NOT a shorter local vocabulary. A `'start' | 'continue' |
 * 'examined'` here would need a translation at the boundary, and a translation
 * is a place two spellings can drift — the failure `breakdownKeyOf` exists to
 * prevent, one layer up. The parser does not depend on the API for these; it
 * names the same three acts.
 *
 * See `docs/story-day.md` §8A(a) and migrations 0056 / 0057.
 */
export type StoryDayCorrectionKind =
  | 'story_day_start'
  | 'story_day_continue'
  | 'story_day_examined';

/**
 * ONE CORRECTION, resolved to a position in THIS scene list.
 *
 * The caller resolves the stored derived key (`p:`/`m:`/`a:`) to an index
 * against the very array it then passes in. An index carried from any other
 * query is the positional read this repo bans, and a correction attached to the
 * wrong scene is indistinguishable from one the designer made.
 */
export interface StoryDayCorrection {
  /** Index into the scenes array — the scene the assertion is ABOUT. */
  sceneIndex: number;
  kind: StoryDayCorrectionKind;
  /** Log order. The last thing a person said at a scene is what they mean. */
  seq: number;
}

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
   * WHO SAID THIS DAY STARTS HERE.
   *
   *   `observed`  the rule found a boundary on the page and nobody overruled it
   *   `assumed`   nothing observed the start; the document simply began
   *   `chosen`    a PERSON asserted it — `story_day_start` in the log
   *
   * Day one is always `assumed`: nothing observed its start.
   *
   * A CORRECTED BOUNDARY IS NEVER `observed`, and that is the whole reason the
   * third value exists rather than reusing the second. `observed` is a claim
   * about the SCRIPT — the page said so, and a reader can go and check. A
   * designer's assertion is a claim about the STORY, and rendering it as
   * `observed` would put words in the writer's mouth. Same distinction as
   * `specified` versus `chosen` everywhere else; see
   * `docs/specified-vs-chosen.md` §12.
   */
  provenance: 'observed' | 'assumed' | 'chosen';
  /**
   * What produced the boundary this day starts at. Null for day one, and null
   * for a `chosen` boundary the rule did NOT independently propose.
   *
   * `provenance: 'chosen'` WITH a non-null `startedBy` is the agreement case:
   * a person asserted this boundary and the derivation now proposes it too. The
   * correction is redundant, not wrong, and the agreement is information — it
   * says the revision improved the input, which nobody discovers from a silent
   * match. `docs/story-day.md` §8A(b), case 1.
   */
  startedBy: StoryDayReason | null;
  /** The log entry that asserted this start, when `provenance` is `chosen`. */
  chosenBySeq: number | null;
  /**
   * `NIGHT -> NIGHT` transitions INSIDE this day that are STILL open: the page
   * spoke and did not settle it, and nobody has looked. Non-zero means this day
   * may in truth be several.
   *
   * A transition a person examined is no longer open — it moves to
   * {@link settledTransitions}. That is what stops §5 asking the same question
   * forever: the designer answers once and the answer is on the record.
   */
  openTransitions: number;
  /**
   * `NIGHT -> NIGHT` transitions inside this day that A PERSON EXAMINED and
   * found to be one night (`story_day_examined`).
   *
   * COUNTED SEPARATELY rather than folded into zero. "Never tested" and
   * "tested and settled" are different facts about how much confidence this day
   * has earned, and a day with three examined transitions is better evidenced
   * than one with none — collapsing them would throw that away.
   */
  settledTransitions: number;
  /**
   * The story day the headings PRINT for this day (`DAY 12 <location>` gives
   * 12), read from its first scene that prints one; null when none does.
   * What the page says, beside `index`, which is only our own count.
   */
  printedDay: number | null;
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
  /**
   * Scenes whose heading carried a time the parser could RESOLVE to a definite
   * time of day.
   *
   * NOT the same as {@link scenesWithPrintedTime}, and the difference is the
   * whole reason both exist. A heading reading `LATER` printed a time and
   * resolved to nothing — `LATER` can cross a midnight, so inheriting there
   * would be a guess dressed as a rule. This number is what the day derivation
   * actually had to work with.
   */
  scenesWithTime: number;
  /**
   * Scenes whose heading carried a time AT ALL, resolvable or not.
   *
   * ── WHY THIS IS A SEPARATE FIGURE, AND WHY IT WAS ADDED LATE ──
   *
   * `docs/story-day.md` §8(c) asks for "how many of this script's headings
   * carried a time at all", and its own worked example reads `18 of 112
   * timed` — the PRINTED count. The master breakdown printed
   * `scenesWithTime` under that label instead, which is the RESOLVED count,
   * and on the script the example is drawn from those are 18 and 6.
   *
   * It was invisible because on the other real script both figures are 83:
   * every heading that printed a time also resolved. One script separates
   * them and one does not, so the sheet looked right against the one it was
   * developed against. Second context, again — see CLAUDE.md.
   *
   * A reader shown `6 of 112` concludes the script is nearly timeless. It is
   * not; it is three times better timed than that, and the parser simply
   * cannot pin 12 of those headings to a clock. Those are different facts and
   * a supervisor acts differently on them.
   */
  scenesWithPrintedTime: number;
  /**
   * Scenes whose heading PRINTS a story day (`DAY 3 <location>`). Separate from
   * the two time figures: a printed day is a count, not a time of day, so a
   * script can carry one on every scene and still be `0 of N timed`.
   */
  scenesWithPrintedDay: number;
  /** Total scenes. The denominator for every figure above. */
  scenesTotal: number;
  /**
   * Every `NIGHT -> NIGHT` in the document that is STILL open — the SUM of each
   * day's `openTransitions`, kept for reporting only.
   *
   * A consumer deciding anything about a particular day must read that day's
   * own count. This total cannot say WHICH day is exposed, and using it as if
   * it could is the script-level flag this design rejects.
   */
  undecidable: number;
  /** Every `NIGHT -> NIGHT` a person examined. The sum of `settledTransitions`. */
  settled: number;
  /**
   * WHERE THE OPEN TRANSITIONS ARE — scene indices, still open, in order.
   *
   * The counts above say HOW MANY and the days say WHICH DAY; neither says
   * which scene, and a designer cannot act on a transition they cannot find.
   * This is what puts the control on the right scene, and what lets the write
   * path refuse a `story_day_examined` aimed at a transition that does not
   * exist — an examination of nothing.
   *
   * A transition at index `i` is the transition INTO scene `i`.
   */
  openTransitionScenes: number[];
  /** Open transitions a person has examined, by scene index. */
  settledTransitionScenes: number[];
  /**
   * CORRECTIONS THAT NAMED A SCENE THIS DERIVATION CANNOT ACT ON — counted,
   * never silently dropped.
   *
   * A `story_day_start` at scene 0 (day one already begins there), or any
   * correction whose index falls outside the array. Continuing produces a TRUE
   * but partial answer — the other corrections applied fine — so this counts
   * rather than throwing, and the count is on the interface rather than in a
   * log, because the caller is what decides whether the answer meant anything.
   */
  correctionsNotApplicable: number;
}

/**
 * Every field of a scene the story-day rule reads, and no other. Typed as what
 * is read, so a caller holding less than a parsed Scene passes it without a
 * cast — and a later read of any other field fails to compile here rather than
 * reading undefined through somebody's cast.
 */
export type StoryDayScene = Pick<Scene, 'slug' | 'timeOfDay' | 'timeOfDayRaw' | 'timeOfDayInherited'>;

/**
 * Propose candidate story days for a document.
 *
 * Scenes must be in document order. Nothing is written and nothing is decided;
 * the result is a proposal a person corrects.
 */
export function storyDayCandidates(
  scenes: readonly StoryDayScene[],
  corrections: readonly StoryDayCorrection[] = [],
): StoryDayCandidates {
  const scenesTotal = scenes.length;
  const scenesWithTime = scenes.filter((s) => s.timeOfDay !== null).length;
  const scenesWithPrintedTime = scenes.filter((s) => s.timeOfDayRaw !== null).length;
  /*
   * THE DAY THE PAGE PRINTS. Some series scripts state the story day in every
   * heading (`DAY 12 <location>`), and the numbers run on across episodes.
   * That is the writer saying which day it is — more direct than leaving a
   * night, and as unambiguous as a stated jump. Read from the slug, which keeps
   * everything printed, so it needs nothing stored beside the scene.
   */
  const printed = scenes.map((s) => (typeof s.slug === 'string' ? parseHeading(s.slug).storyDay : null));
  const scenesWithPrintedDay = printed.filter((d) => d !== null).length;

  /*
   * THESE NEST IN PARSER OUTPUT, AND THAT IS NOT ASSERTED HERE. IT WAS, AND
   * THE GUARD WAS IN THE WRONG PLACE.
   *
   * A resolved time is always read from, or inherited because of, something
   * the heading printed — `timeOfDayRaw` carries what was on the page in all
   * three resolution classes. So `scenesWithTime <= scenesWithPrintedTime`
   * holds for every document this parser produces, and the corpus test asserts
   * exactly that, over parser output, where the premise is true.
   *
   * It briefly threw HERE instead, and that broke Scene Studio. This function
   * runs on whatever scene list its caller hands it — rows loaded from the
   * database, synthetic merged and added scenes, and hand-seeded test rows. A
   * fixture that sets `time_of_day` without `time_of_day_raw` is not producing
   * an impossible document; it is producing a partial row, which is a
   * different thing, and the throw took a whole page down over it.
   *
   * The repo's own rule decides it: THROW when continuing produces a confident
   * falsehood, COUNT when it produces a true but partial answer. Neither count
   * is false here — each correctly counts its own predicate. Only their
   * DIFFERENCE stops being meaningful, and the renderer already handles that
   * by showing the second figure only when there is a gap to explain.
   *
   * Same mistake as the §5 agreement check earlier in this feature: a guard
   * whose correctness depends on where its input came from, placed where that
   * cannot be known. A guard that fires on legitimate input is worse than no
   * guard, because its failure is indistinguishable from the one it was
   * written to catch.
   */

  const boundaries: StoryDayBoundary[] = [];
  /** Scene indices where the page spoke and did not settle it. */
  const openAt: number[] = [];
  let lastPrinted: number | null = printed[0] ?? null;

  for (let i = 1; i < scenes.length; i += 1) {
    const previous = scenes[i - 1];
    const current = scenes[i];
    if (previous === undefined || current === undefined) continue;

    // 0. THE PAGE PRINTED THE DAY on this scene and on an earlier one. The
    //    printed numbers decide, and the times cannot overrule them: a day
    //    that differs begins a new day, one that matches continues it — even
    //    across a NIGHT, because the writer has said which day it is.
    const day = printed[i] ?? null;
    if (day !== null && lastPrinted !== null) {
      const before = lastPrinted;
      lastPrinted = day;
      if (day !== before) boundaries.push({ sceneIndex: i, reason: 'printed-day', from: `DAY ${before}`, to: `DAY ${day}` });
      continue;
    }
    if (day !== null) lastPrinted = day;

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
   * ── WHAT A PERSON SAID, APPLIED OVER WHAT THE RULE PROPOSED ──
   *
   * LAST DECISION WINS PER SCENE. The log is ordered and a designer changing
   * their mind is the normal case — the same rule `garmentChoices` and
   * `userBoundaries` already follow. One entry per scene, so asserting a
   * boundary at a transition somebody earlier called one night simply replaces
   * it, with both entries still on the record in the log.
   */
  const decided = new Map<number, StoryDayCorrection>();
  let correctionsNotApplicable = 0;
  for (const c of [...corrections].sort((a, b) => a.seq - b.seq)) {
    /*
     * NOT APPLICABLE, AND COUNTED. Day one begins at scene 0 whatever anybody
     * says, so a start there changes nothing; an index off the end names a
     * scene this list does not have. Neither is an error — the other
     * corrections applied — but a skip that is neither thrown nor counted is
     * the worst of the three, so it is counted.
     */
    if (c.sceneIndex <= 0 || c.sceneIndex >= scenesTotal) {
      correctionsNotApplicable += 1;
      continue;
    }
    decided.set(c.sceneIndex, c);
  }

  const ruleAt = new Map(boundaries.map((b) => [b.sceneIndex, b]));
  const openSet = new Set(openAt);

  /** Where a day starts, after corrections. Value is the correction, or null. */
  const startAt = new Map<number, StoryDayCorrection | null>(
    boundaries.map((b) => [b.sceneIndex, null] as const),
  );
  /** Open transitions a person examined and found to be one night. */
  const settledAt = new Set<number>();

  for (const [at, c] of decided) {
    if (c.kind === 'story_day_start') {
      /*
       * An asserted boundary RESOLVES an open transition rather than leaving it
       * open: the designer decided the two night scenes are two DIFFERENT
       * nights, which is an answer. `stillOpen` below excludes any index that
       * is now a day start, so this needs no second bookkeeping.
       */
      startAt.set(at, c);
      continue;
    }
    if (c.kind === 'story_day_continue') {
      // Suppresses a proposal. Where the rule proposed nothing this is a no-op
      // by construction — which is exactly why `story_day_examined` exists.
      startAt.delete(at);
      continue;
    }
    // story_day_examined: the rule was SILENT here and a person filled the
    // silence. It only means anything at an open transition.
    if (openSet.has(at)) settledAt.add(at);
    else correctionsNotApplicable += 1;
  }

  const stillOpen = openAt.filter((i) => !settledAt.has(i) && !startAt.has(i));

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
   *
   * A PERSON'S ASSERTION COUNTS AS SIGNAL. On a script whose headings carry no
   * time, a designer who says "a new day starts here" has supplied what the
   * page did not — so regime 4 is correctable rather than permanently silent.
   * The days that result are `chosen`, never `observed`.
   */
  const days: StoryDay[] = [];
  const chosenStarts = [...startAt.values()].filter((c) => c !== null).length;
  if (scenesTotal > 0 && (scenesWithTime > 0 || scenesWithPrintedDay > 0 || chosenStarts > 0)) {
    const starts = [0, ...[...startAt.keys()].sort((a, b) => a - b)];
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
      const inThisDay = (i: number): boolean => i > startsAtScene && i <= endsAtScene;
      /*
       * DAY ONE IS ALWAYS `assumed`. Nothing observed its start; the document
       * simply began. Every later day begins at a boundary — proposed by the
       * rule, asserted by a person, or both.
       */
      const correction = d === 0 ? undefined : startAt.get(startsAtScene);
      const proposed = d === 0 ? undefined : ruleAt.get(startsAtScene);
      days.push({
        index: d + 1,
        startsAtScene,
        endsAtScene,
        provenance: d === 0 ? 'assumed'
          : correction !== undefined && correction !== null ? 'chosen'
            : 'observed',
        /*
         * The RULE's reason, whoever asserted the boundary. Non-null beside
         * `chosen` is the agreement case and is deliberately not flattened
         * away — see the field's own comment.
         */
        startedBy: proposed?.reason ?? null,
        chosenBySeq: correction?.seq ?? null,
        openTransitions: stillOpen.filter(inThisDay).length,
        settledTransitions: [...settledAt].filter(inThisDay).length,
        printedDay: printed.slice(startsAtScene, endsAtScene + 1).find((p) => p !== null) ?? null,
      });
    }
  }

  return {
    days,
    boundaries,
    dayCount: days.length === 0 ? null : days.length,
    scenesWithTime,
    scenesWithPrintedTime,
    scenesWithPrintedDay,
    scenesTotal,
    undecidable: stillOpen.length,
    settled: settledAt.size,
    openTransitionScenes: stillOpen,
    settledTransitionScenes: [...settledAt].sort((a, b) => a - b),
    correctionsNotApplicable,
  };
}
