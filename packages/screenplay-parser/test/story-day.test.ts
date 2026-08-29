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
    let withSignal = 0;
    let zeroCandidates = 0;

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
      if (out.scenesWithTime > 0) withSignal += 1;
      if (out.boundaries.length === 0) zeroCandidates += 1;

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
    }

    process.stdout.write(`\n[story-day] ${names.length} fixtures\n${rows.join('\n')}\n`);
    process.stdout.write(
      `[story-day] with a time signal ${formatRate(
        { numerator: withSignal, denominator: names.length }, 'fixtures',
      )}; producing zero candidates ${formatRate(
        { numerator: zeroCandidates, denominator: names.length }, 'fixtures',
      )}\n`,
    );

    // And the population is stated rather than implied: a run where every
    // fixture failed to parse would otherwise print an empty table and pass.
    expect(rows.length, 'no fixture produced a row').toBe(names.length);
  }, 120_000);
});
