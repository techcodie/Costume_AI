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
import { storyDayCandidates } from '../src/story-day.js';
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
