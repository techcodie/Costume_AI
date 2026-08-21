/**
 * Vitest wrapper over the corpus harness.
 *
 * All scoring lives in corpus-runner.ts so `pnpm corpus` and `pnpm test`
 * cannot disagree about whether the corpus is green. This file only asserts.
 *
 * Every test here is expected to FAIL until the parser exists. That is the
 * intended state of the repo, not a broken harness.
 */

import { describe, expect, it } from 'vitest';

import {
  assertNotExpectedDir,
  EXPECTED_DIR,
  evaluateThresholds,
  loadFixtures,
  loadThresholds,
  runFixture,
  sceneKeys,
  type FixtureReport,
} from './corpus-runner.js';

const fixtures = await loadFixtures();
const thresholds = await loadThresholds();
const reports: FixtureReport[] = [];

describe('corpus harness', () => {
  it('refuses to write anywhere under test/corpus/expected/', () => {
    expect(() => assertNotExpectedDir(EXPECTED_DIR)).toThrow(/REFUSING TO WRITE/);
    expect(() => assertNotExpectedDir(`${EXPECTED_DIR}/fdx-standard.json`)).toThrow(
      /REFUSING TO WRITE/,
    );
    expect(() => assertNotExpectedDir(`${EXPECTED_DIR}/../corpus-out/x.json`)).not.toThrow();
  });

  it('keys repeated slugs by ordinal, not by slug alone', () => {
    expect(sceneKeys(['INT. WAR ROOM - NIGHT', 'EXT. PIER - DAY', 'INT. WAR ROOM - NIGHT'])).toEqual([
      'INT. WAR ROOM - NIGHT#0',
      'EXT. PIER - DAY#0',
      'INT. WAR ROOM - NIGHT#1',
    ]);
  });

  it('found at least one fixture', () => {
    expect(fixtures.length).toBeGreaterThan(0);
  });
});

describe('corpus fixtures', () => {
  for (const fixture of fixtures) {
    it(`${fixture.name}: parses and matches its expectation`, async () => {
      const { report } = await runFixture(fixture);
      reports.push(report);

      expect(report.parseError, `parse threw: ${report.parseError}`).toBeNull();
      expect(
        report.hardFailures.map((f) => `${f.kind}: ${f.detail}${f.ruleId ? ` (rule=${f.ruleId})` : ''}`),
      ).toEqual([]);
      expect(report.boundary.f1).toBe(1);
      expect(report.character.f1).toBe(1);

      /*
       * PER-SCENE FIELD MISMATCHES, WHICH GATED NOTHING UNTIL NOW.
       *
       * Every expectation compares eighths, intExt, timeOfDay, location,
       * locationParts, displayNumber, printedPageStart/End, omitted,
       * revisionMarked and intercutWith. Every one of those landed in
       * `report.mismatches`, was printed as a FAIL row, and was asserted
       * NOWHERE — not here, and not in the runner's exit code.
       *
       * Found by forcing a wrong eighths denominator for every document:
       * `pdf-realistic-density ... FAIL` followed by `CORPUS GREEN`, exit 0,
       * and 59 tests passing. Seven fields' worth of expectation, computed on
       * every run, read as coverage, covering nothing.
       *
       * Asserted as the FULL LIST rather than a count, so a failure names the
       * scene and the field. `expected 3 to be 0` sends you to the runner;
       * `eighths: expected 9 +/- 1, got 12` sends you to the bug.
       */
      expect(
        report.mismatches.map((m) => `${m.kind} ${m.key}: ${m.detail}`),
        'per-scene fields disagree with the expectation',
      ).toEqual([]);
    });
  }
});

describe('corpus thresholds', () => {
  it('meets every boundary F1 threshold', () => {
    const { rows, exactFailures } = evaluateThresholds(reports, thresholds);
    expect(rows.filter((r) => !r.ok).map((r) => `${r.bucket} ${r.f1.toFixed(3)} < ${r.threshold}`)).toEqual(
      [],
    );
    expect(exactFailures.map((r) => r.name)).toEqual([]);
  });
});
