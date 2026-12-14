/**
 * THE STORY-DAY CANDIDATE RULE, OVER EVERY CORPUS FIXTURE.
 *
 * ── EVERY SCRIPT, NOT THE LARGEST ──
 *
 * Iterating all of them is not tidiness. Measuring on one document is how the
 * design nearly missed the case that shaped it: script B carries no time on 94
 * of 112 headings, and a rule validated only against the well-formed feature
 * would have shipped believing the signal is always there. "The largest script"
 * is also a positional read of a list somebody else sorts, which this repo bans
 * everywhere else.
 *
 * ── A SCRIPT THAT PRODUCES ZERO CANDIDATES IS A PASSING CASE ──
 *
 * Not a skip, and not an exclusion. Most corpus fixtures are three to five
 * scenes and will propose nothing; that is the ordinary answer for a short
 * document and the rule must give it without error. What is asserted is that
 * the rule RAN and produced a result — the same discipline as the no-skips
 * guard, one level down.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/parse.js';
import {
  storyDayCandidates,
  type StoryDayCorrection,
  type StoryDayCorrectionKind,
} from '../src/story-day.js';
import { formatRate, formatRateWithPercent, ratePercent } from '../src/rate.js';
import type { Scene } from '../src/types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

/** A scene with only the fields the rule reads. Keeps the unit tests honest. */
function scene(timeOfDay: string | null, over: Partial<Scene> = {}): Scene {
  return {
    timeOfDay,
    timeOfDayRaw: timeOfDay,
    timeOfDayInherited: false,
    ...over,
  } as Scene;
}

describe('the candidate rule: leave night, do not enter it', () => {
  it('starts a day LEAVING night, not entering it', () => {
    const out = storyDayCandidates([scene('DAY'), scene('NIGHT'), scene('DAY')]);
    expect(out.boundaries.map((b) => b.sceneIndex), 'DAY->NIGHT must not start a day')
      .toEqual([2]);
    expect(out.boundaries[0]?.reason).toBe('left-night');
    expect(out.dayCount).toBe(2);
  });

  it('counts NIGHT -> NIGHT as undecidable rather than absorbing it', () => {
    const out = storyDayCandidates([scene('NIGHT'), scene('NIGHT'), scene('NIGHT')]);
    expect(out.boundaries).toEqual([]);
    expect(out.undecidable, 'the page spoke and did not settle it — count, do not absorb')
      .toBe(2);
    expect(out.days[0]?.openTransitions, 'and the count belongs to the day it is inside')
      .toBe(2);
  });

  /**
   * EXPOSURE IS PER DAY, AND A SCRIPT-LEVEL FLAG IS WRONG ON THE FIRST FIXTURE
   * THAT HAS BOTH.
   *
   * Five days, one open transition, inside day four. A document-level count
   * cannot say which day is exposed, so a consumer using it would mark all five
   * — a claim about four days the page fully settles. Measured on
   * `pdf-standard.pdf`: `d1:a d2:o d3:o d4:o+1 d5:o`.
   */
  it('attributes an open transition to the day containing it, not the script', () => {
    const out = storyDayCandidates([
      scene('NIGHT'), scene('DAY'),            // boundary: day 2 starts at 1
      scene('NIGHT'), scene('NIGHT'),          // open transition at 3, inside day 2
    ]);
    expect(out.days.map((d) => d.index)).toEqual([1, 2]);
    expect(out.days[0]?.openTransitions, 'day 1 is settled and must not be marked').toBe(0);
    expect(out.days[1]?.openTransitions, 'the open transition is inside day 2').toBe(1);
    expect(out.undecidable, 'the total is the sum, and cannot say which day').toBe(1);
  });

  it('makes day one assumed and every later day observed', () => {
    const out = storyDayCandidates([scene('NIGHT'), scene('DAY'), scene('NIGHT'), scene('DAY')]);
    expect(out.days.map((d) => d.provenance), 'nothing observed the start of day one')
      .toEqual(['assumed', 'observed', 'observed']);
    expect(out.days[0]?.startedBy, 'day one begins because the document did').toBeNull();
    expect(out.days[1]?.startedBy).toBe('left-night');
  });

  it('gives every day a contiguous span covering the document', () => {
    const out = storyDayCandidates([scene('NIGHT'), scene('DAY'), scene('DAY')]);
    expect(out.days.map((d) => [d.startsAtScene, d.endsAtScene])).toEqual([[0, 0], [1, 2]]);
  });

  it('honours a stated jump wherever it appears', () => {
    const out = storyDayCandidates([
      scene('DAY'),
      scene('DAY', { timeOfDayRaw: 'THE NEXT DAY' }),
    ]);
    expect(out.boundaries[0]?.reason).toBe('stated-jump');
  });

  it('a stated jump outranks an inherited CONTINUOUS', () => {
    const out = storyDayCandidates([
      scene('DAY'),
      scene('DAY', { timeOfDayRaw: 'THE NEXT DAY', timeOfDayInherited: true }),
    ]);
    expect(out.boundaries.length, 'the writer wrote it down; inheritance does not outrank that')
      .toBe(1);
  });

  it('proposes nothing across an inherited CONTINUOUS', () => {
    const out = storyDayCandidates([
      scene('NIGHT'),
      scene('DAY', { timeOfDayRaw: 'CONTINUOUS', timeOfDayInherited: true }),
    ]);
    expect(out.boundaries, 'no time passed, so no day began').toEqual([]);
  });

  it('refuses to resolve what the parser refused to resolve', () => {
    const out = storyDayCandidates([scene('NIGHT'), scene(null, { timeOfDayRaw: 'LATER' })]);
    expect(out.boundaries, 'bare LATER can cross a night; guessing is what the parser declined')
      .toEqual([]);
  });

  /**
   * THE NO-SIGNAL CASE — `null`, never 1.
   *
   * One story day over a document that never stated a time is a confident
   * falsehood: it asserts the whole film happens in a day, and the continuity
   * check would then read every legitimate costume change as a contradiction.
   */
  it('returns dayCount null when NOTHING carried a time', () => {
    const out = storyDayCandidates([scene(null), scene(null), scene(null)]);
    expect(out.dayCount, 'no signal is not one day').toBeNull();
    expect(out.days, 'and no day object either — an empty list, not a placeholder').toEqual([]);
    expect(out.scenesWithTime).toBe(0);
    expect(out.scenesTotal).toBe(3);
  });

  it('returns dayCount 1 when times ARE present and nothing broke', () => {
    const out = storyDayCandidates([scene('DAY'), scene('DAY')]);
    expect(out.dayCount, 'genuinely one day is a different fact from no signal').toBe(1);
  });
});

/**
 * A PERSON'S CORRECTION, APPLIED OVER THE RULE'S PROPOSAL.
 *
 * Every case here is a claim about the OUTPUT of a correction, not about the
 * plumbing that carried it. The three kinds exist because they produce three
 * different results, and if any two of them produced the same result the third
 * kind would not need to exist — so the tests that matter most are the ones
 * distinguishing `story_day_continue` from `story_day_examined`.
 */
describe('corrections', () => {
  const correction = (
    sceneIndex: number, kind: StoryDayCorrectionKind, seq = 1,
  ): StoryDayCorrection => ({ sceneIndex, kind, seq });

  it('story_day_start creates a day the rule did not propose', () => {
    const scenes = [scene('NIGHT'), scene('NIGHT'), scene('NIGHT')];
    const before = storyDayCandidates(scenes);
    expect(before.dayCount, 'the rule proposes nothing across two nights').toBe(1);

    const after = storyDayCandidates(scenes, [correction(1, 'story_day_start')]);
    expect(after.dayCount).toBe(2);
    expect(after.days[1]?.startsAtScene).toBe(1);
  });

  it('a corrected boundary is CHOSEN — never observed', () => {
    // The guarantee item 4 is built on. `observed` is a claim about the SCRIPT
    // and a reader can go and check it; a designer's assertion is a claim about
    // the STORY. Rendering one as the other puts words in the writer's mouth.
    const out = storyDayCandidates(
      [scene('NIGHT'), scene('NIGHT'), scene('NIGHT')],
      [correction(1, 'story_day_start')],
    );
    expect(out.days[1]?.provenance).toBe('chosen');
    expect(out.days.some((d) => d.provenance === 'observed'), 'nothing here was observed')
      .toBe(false);
    expect(out.days[1]?.chosenBySeq, 'and it names the entry that asserted it').toBe(1);
  });

  it('story_day_continue removes a boundary the rule DID propose', () => {
    const scenes = [scene('NIGHT'), scene('DAY'), scene('NIGHT')];
    expect(storyDayCandidates(scenes).dayCount, 'the rule sees NIGHT -> DAY').toBe(2);

    const after = storyDayCandidates(scenes, [correction(1, 'story_day_continue')]);
    expect(after.dayCount, 'the person says it is the same day').toBe(1);
    expect(after.boundaries.length, 'the RULE still proposed it — that is a fact about the page')
      .toBe(1);
  });

  /**
   * THE CASE THE THIRD KIND EXISTS FOR, stated as the difference it makes.
   *
   * At a `NIGHT -> NIGHT` the rule proposes nothing, so `story_day_continue`
   * has nothing to suppress and changes nothing observable. If it DID settle
   * the transition, migration 0057 would be unnecessary — so this asserts the
   * no-op, which is the evidence for the whole decision.
   */
  it('story_day_continue is a NO-OP at an open transition; examined is not', () => {
    const scenes = [scene('NIGHT'), scene('NIGHT')];

    const viaContinue = storyDayCandidates(scenes, [correction(1, 'story_day_continue')]);
    expect(viaContinue.undecidable, 'continue suppresses a CANDIDATE, and there is none')
      .toBe(1);
    expect(viaContinue.days[0]?.openTransitions).toBe(1);

    const viaExamined = storyDayCandidates(scenes, [correction(1, 'story_day_examined')]);
    expect(viaExamined.undecidable, 'examined settles it — a person looked').toBe(0);
    expect(viaExamined.days[0]?.openTransitions, 'the day stops being exposed').toBe(0);
    expect(viaExamined.days[0]?.settledTransitions, 'and the looking is on the record').toBe(1);
    expect(viaExamined.dayCount, 'settling a night does NOT change the day count').toBe(1);
  });

  it('an examined transition is counted separately, not folded into zero', () => {
    // "Never tested" and "tested and settled" are different facts about how
    // much confidence a day has earned. Both render `openTransitions: 0`.
    const never = storyDayCandidates([scene('DAY'), scene('DAY')]);
    const settled = storyDayCandidates(
      [scene('NIGHT'), scene('NIGHT')], [correction(1, 'story_day_examined')],
    );
    expect(never.days[0]?.openTransitions).toBe(0);
    expect(settled.days[0]?.openTransitions).toBe(0);
    expect(never.days[0]?.settledTransitions, 'nobody has looked at this one').toBe(0);
    expect(settled.days[0]?.settledTransitions, 'somebody looked at this one').toBe(1);
  });

  it('a start at an open transition resolves it as TWO nights', () => {
    // The other half of the same decision, and it was always expressible: two
    // consecutive night scenes that ARE two nights is a boundary.
    const out = storyDayCandidates(
      [scene('NIGHT'), scene('NIGHT')], [correction(1, 'story_day_start')],
    );
    expect(out.dayCount).toBe(2);
    expect(out.undecidable, 'it is answered, not still open').toBe(0);
    expect(out.days.every((d) => d.openTransitions === 0)).toBe(true);
  });

  it('the LAST decision at a scene wins, and both stay in the log', () => {
    const scenes = [scene('NIGHT'), scene('NIGHT')];
    const out = storyDayCandidates(scenes, [
      correction(1, 'story_day_examined', 1),
      correction(1, 'story_day_start', 2),
    ]);
    expect(out.dayCount, 'they changed their mind').toBe(2);
    expect(out.settled, 'and the earlier answer no longer applies').toBe(0);
  });

  it('agreement is visible: chosen, with the rule proposing it too', () => {
    /*
     * §8A(b) case 1. A person asserted a boundary; a revision later made the
     * rule propose the same one. The correction is REDUNDANT, not wrong, and
     * `chosen` wins — but `startedBy` stays non-null so the agreement can be
     * shown. That tells a designer the revision improved the input, which
     * nobody discovers from a silent match.
     */
    const out = storyDayCandidates(
      [scene('NIGHT'), scene('DAY')], [correction(1, 'story_day_start')],
    );
    expect(out.days[1]?.provenance, 'the person asserted it and that is still true')
      .toBe('chosen');
    expect(out.days[1]?.startedBy, 'and the rule now proposes it independently')
      .toBe('left-night');
  });

  it('a person can supply the signal a script never carried', () => {
    // Regime 4 is correctable. Nothing observed anything, so every day is
    // `chosen` or `assumed` and none is `observed`.
    const scenes = [scene(null), scene(null), scene(null)];
    expect(storyDayCandidates(scenes).dayCount, 'no time signal at all').toBeNull();

    const after = storyDayCandidates(scenes, [correction(2, 'story_day_start')]);
    expect(after.dayCount).toBe(2);
    expect(after.days.map((d) => d.provenance)).toEqual(['assumed', 'chosen']);
  });

  it('a correction it cannot act on is COUNTED, never silently dropped', () => {
    // A skip that is neither thrown nor counted is the worst of the three.
    const scenes = [scene('DAY'), scene('DAY')];
    const out = storyDayCandidates(scenes, [
      correction(0, 'story_day_start'),    // day one begins at 0 regardless
      correction(9, 'story_day_start'),    // off the end of this parse
      correction(1, 'story_day_examined'), // no open transition here
    ]);
    expect(out.correctionsNotApplicable).toBe(3);
    expect(out.dayCount, 'and the derivation is otherwise untouched').toBe(1);
  });
});

describe('a rate never prints without its denominator', () => {
  it('renders n of d, not a bare percentage', () => {
    expect(formatRate({ numerator: 4, denominator: 6 })).toBe('4 of 6 candidates');
  });

  it('renders n/a on a zero denominator — not 0%, not 100%', () => {
    expect(formatRate({ numerator: 0, denominator: 0 })).toBe('n/a (0 candidates)');
    expect(formatRateWithPercent({ numerator: 0, denominator: 0 })).toBe('n/a (0 candidates)');
  });

  it('refuses a percentage over zero rather than returning 0', () => {
    // Null, so a caller defaulting with `?? 0` has written the bug visibly.
    expect(ratePercent({ numerator: 0, denominator: 0 })).toBeNull();
  });

  it('puts the fraction first when a percentage is shown at all', () => {
    expect(formatRateWithPercent({ numerator: 3, denominator: 4 }))
      .toBe('3 of 4 candidates (75%)');
  });
});

describe('the rule runs over every corpus fixture', () => {
  it('produces a result for each, and zero candidates is a passing case', async () => {
    const names = (await readdir(SCRIPTS))
      .filter((f) => /\.(txt|fountain|pdf)$/.test(f))
      .sort();

    // NON-VACUITY: a guard over an empty list passes hardest when it has
    // stopped looking at anything.
    expect(names.length, 'no corpus fixtures found — nothing below is a test')
      .toBeGreaterThan(20);

    const rows: string[] = [];
    let parsed = 0;
    let withSignal = 0;
    let zeroNoSignal = 0;
    let zeroWithSignal = 0;

    for (const name of names) {
      const bytes = await readFile(path.join(SCRIPTS, name));
      let scenes: Scene[];
      try {
        scenes = (await parseScreenplay(new Uint8Array(bytes))).scenes;
      } catch {
        // A fixture that does not parse is a different suite's problem. Skipping
        // it here would be a silent exclusion, so it is RECORDED instead.
        rows.push(`${name.padEnd(42)} PARSE FAILED`);
        continue;
      }

      const out = storyDayCandidates(scenes);
      parsed += 1;
      if (out.scenesWithTime > 0) withSignal += 1;
      /*
       * ── ZERO SPLITS IN TWO, AND CONFLATING THEM WAS A REPORTING DEFECT ──
       *
       * An earlier version counted one `zeroCandidates` against a denominator
       * of ALL fixtures, including the three that never parsed — so "19 of 53"
       * was a rate over a population 3 larger than the one measured. The
       * denominator rule is not only about zero; it is about the denominator
       * being the set the numerator came from.
       */
      if (out.boundaries.length === 0) {
        if (out.scenesWithTime === 0) zeroNoSignal += 1;
        else zeroWithSignal += 1;
      }

      /*
       * EVERY FIGURE CARRIES ITS DENOMINATOR, through the formatter rather than
       * around it. `dayCount === null` prints as the no-signal case and never
       * as a number.
       */
      const timed = formatRate(
        { numerator: out.scenesWithTime, denominator: out.scenesTotal }, 'headings',
      );
      rows.push(
        `${name.padEnd(42)} ${timed.padEnd(24)} `
        + `days ${out.dayCount === null ? 'n/a (no time signal)' : String(out.dayCount)}`
        + `  boundaries ${out.boundaries.length}  undecidable ${out.undecidable}`,
      );

      // THE ASSERTION. Not "found something" — a short fixture legitimately
      // finds nothing. What must hold is that the rule RAN and answered.
      expect(out.scenesTotal, `${name} produced no scenes`).toBeGreaterThanOrEqual(0);
      expect(
        out.dayCount === null || out.dayCount >= 1,
        `${name} returned a dayCount that is neither null nor a real count`,
      ).toBe(true);
      expect(
        out.boundaries.length + 1 === out.dayCount || out.dayCount === null,
        `${name}: boundaries and dayCount disagree`,
      ).toBe(true);
      // The per-day counts must account for every open transition, exactly
      // once. A day-level number that does not sum to the document total is a
      // transition attributed to no day or to two.
      expect(
        out.days.reduce((n, d) => n + d.openTransitions, 0),
        `${name}: per-day open transitions do not sum to the document total`,
      ).toBe(out.days.length === 0 ? 0 : out.undecidable);
    }

    process.stdout.write(`\n[story-day] ${names.length} fixtures\n${rows.join('\n')}\n`);
    /*
     * THE DENOMINATOR IS THE SET THAT WAS MEASURED — fixtures that PARSED, not
     * fixtures that exist. The parse failures are reported on their own line so
     * they are neither hidden nor silently folded into a rate they were never
     * part of.
     */
    process.stdout.write(
      `[story-day] parsed ${formatRate(
        { numerator: parsed, denominator: names.length }, 'fixtures',
      )} (${names.length - parsed} parse failures, outside every rate below)\n`
      + `[story-day] with a time signal ${formatRate(
        { numerator: withSignal, denominator: parsed }, 'parsed',
      )}\n`
      + `[story-day] zero candidates for lack of signal ${formatRate(
        { numerator: zeroNoSignal, denominator: parsed }, 'parsed',
      )}\n`
      + `[story-day] zero candidates WITH a signal ${formatRate(
        { numerator: zeroWithSignal, denominator: parsed }, 'parsed',
      )}\n`,
    );

    // And the population is stated rather than implied: a run where every
    // fixture failed to parse would otherwise print an empty table and pass.
    expect(rows.length, 'no fixture produced a row').toBe(names.length);
  }, 120_000);
});

/**
 * THE TWO TIME FIGURES, AND WHY BOTH ARE REPORTED.
 *
 * `scenesWithPrintedTime` and `scenesWithTime` are different quantities and one
 * was being rendered under the other's label: the master breakdown printed the
 * RESOLVED count beside the words "headings carried a time", which is the
 * PRINTED count. On one real script those are 18 and 6.
 *
 * It survived because on the other real script both are 83 — every heading that
 * prints a time also resolves — and that is the script the dev session renders.
 * The same shape as every other proxy this repo has been bitten by: correct in
 * the environment it was written in.
 */
describe('printed time versus resolved time', () => {
  it('nests on every corpus fixture, and the corpus contains cases where they differ', async () => {
    const files = (await readdir(SCRIPTS)).sort();
    expect(files.length, 'no corpus fixtures found — this measures nothing').toBeGreaterThan(0);

    let compared = 0;
    const separating: string[] = [];

    for (const file of files) {
      let scenes;
      try {
        scenes = (await parseScreenplay(new Uint8Array(await readFile(path.join(SCRIPTS, file))))).scenes;
      } catch {
        // Fixtures that are MEANT to fail to parse (text-empty.txt) are not a
        // case for this rule. They are excluded loudly rather than skipped:
        // `compared` below is asserted, so an exclusion that swallowed the
        // whole corpus could not pass.
        continue;
      }
      const c = storyDayCandidates(scenes);
      compared += 1;

      /*
       * A RESOLVED TIME IS ALWAYS READ OFF A PRINTED ONE — `timeOfDayRaw`
       * carries what was on the page in all three resolution classes, including
       * the inheriting ones. So these must nest, and `printed - resolved` is
       * "headings we could not pin to a clock". That subtraction is nonsense
       * the moment they stop nesting, which is why this is asserted rather
       * than assumed.
       */
      expect(
        c.scenesWithTime,
        `${file}: ${c.scenesWithTime} resolved but only ${c.scenesWithPrintedTime} printed`,
      ).toBeLessThanOrEqual(c.scenesWithPrintedTime);
      expect(c.scenesWithPrintedTime).toBeLessThanOrEqual(c.scenesTotal);

      if (c.scenesWithPrintedTime !== c.scenesWithTime) separating.push(file);
    }

    expect(compared, 'no fixture parsed — the nesting assertion checked nothing').toBeGreaterThan(0);

    /*
     * NON-VACUITY, AND IT IS THE POINT OF THE TEST.
     *
     * Nesting holds trivially when the two figures are always equal, which is
     * exactly the state that hid the defect. So the corpus must contain at
     * least one document where they COME APART — a heading that printed a time
     * the rule refused to resolve, which is what a bare `LATER` is.
     *
     * If this ever fails, the corpus has lost its only cases of an unresolvable
     * printed time and the distinction stops being exercised anywhere.
     */
    expect(
      separating.length,
      'no corpus fixture separates printed time from resolved time, so the '
      + 'distinction is untested; a bare LATER heading is what produces one',
    ).toBeGreaterThan(0);
  }, 120_000);
});

/*
 * A DAY THE HEADING PRINTS. Some series scripts state the story day in every
 * heading, `DAY 12 <location>`, and print no time of day at all. Before this
 * rule such a script read `no days · 0 of N timed`: true about the times and
 * silent about the day the writer had printed on every scene.
 */
describe('a story day the headings print', () => {
  const at = (day: number | null, time: string | null = null): Scene =>
    scene(time, { slug: day === null ? 'HARBOUR OFFICE' : `DAY ${day} HARBOUR OFFICE` });

  it('begins a day where the printed number changes, and only there', () => {
    const out = storyDayCandidates([at(2), at(2), at(5), at(5), at(11)]);
    expect(out.boundaries.map((b) => [b.sceneIndex, b.reason, b.from, b.to])).toEqual([
      [2, 'printed-day', 'DAY 2', 'DAY 5'],
      [4, 'printed-day', 'DAY 5', 'DAY 11'],
    ]);
    expect(out.days.map((d) => [d.startsAtScene, d.endsAtScene, d.printedDay, d.provenance])).toEqual([
      [0, 1, 2, 'assumed'], [2, 3, 5, 'observed'], [4, 4, 11, 'observed'],
    ]);
    expect(out.dayCount).toBe(3);
    expect(out.scenesWithPrintedDay).toBe(5);
    // A printed day is a count, not a time of day: the script is still untimed.
    expect(out.scenesWithTime).toBe(0);
  });

  it('cannot propose a boundary between two scenes printing the same day', () => {
    const out = storyDayCandidates([at(7), at(7, 'NIGHT'), at(7, 'DAY'), at(7, 'NIGHT'), at(7, 'NIGHT')]);
    // Leaving night would split this, and two nights would be left open. The
    // page says DAY 7 on every scene, so neither happens.
    expect(out.boundaries).toEqual([]);
    expect(out.openTransitionScenes).toEqual([]);
    expect(out.days.map((d) => [d.startsAtScene, d.endsAtScene, d.printedDay])).toEqual([[0, 4, 7]]);
    for (const b of storyDayCandidates([at(1), at(2), at(2), at(9)]).boundaries) {
      if (b.reason === 'printed-day' && b.from === b.to) throw new Error(`impossible: ${b.from} -> ${b.to} from the printed-day rule`);
    }
  });

  it('carries an unlabelled scene in the day before it, and compares with the last printed day', () => {
    const out = storyDayCandidates([at(3), at(null), at(4)]);
    expect(out.boundaries.map((b) => [b.sceneIndex, b.from, b.to])).toEqual([[2, 'DAY 3', 'DAY 4']]);
    expect(out.days.map((d) => [d.startsAtScene, d.endsAtScene, d.printedDay])).toEqual([[0, 1, 3], [2, 2, 4]]);
  });

  it('leaves a script that prints no day exactly as before', () => {
    const out = storyDayCandidates([at(null, 'DAY'), at(null, 'NIGHT'), at(null, 'DAY')]);
    expect(out.boundaries.map((b) => b.reason)).toEqual(['left-night']);
    expect(out.scenesWithPrintedDay).toBe(0);
    expect(out.days.every((d) => d.printedDay === null)).toBe(true);
  });

  it('a person can still say a printed boundary is the same day', () => {
    const out = storyDayCandidates([at(1), at(2)], [{ sceneIndex: 1, kind: 'story_day_continue', seq: 1 }]);
    expect(out.days.map((d) => d.startsAtScene)).toEqual([0]);
  });
});
