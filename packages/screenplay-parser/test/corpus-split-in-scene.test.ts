/**
 * THE CORPUS HARNESS SEES ONE PERSON SPLIT IN TWO INSIDE A SCENE.
 *
 * The harness scores a scene's cast as a SET of names. If the parser keys one
 * person two ways — a name typed precomposed in one cue and decomposed in the
 * next — it emits two cast entries, the harness folds them back into one name,
 * and the scene scores as perfect while the roster holds a person twice.
 *
 * Measured on text-combining-mark-names with its own mechanism mutated out:
 * scene 1 fails on the merge (two sisters keyed alike), and scene 2 must fail
 * on the split (the foreman keyed two ways). Before the harness counted folds,
 * only scene 1 did.
 */
import { describe, expect, it } from 'vitest';

import { withDisabled } from '../src/mutation.js';
import { loadFixtures, runFixture, sceneKeys } from './corpus-runner.js';

describe('a split inside one scene is scored', () => {
  it('with roster:keep-marks mutated out, both scenes of text-combining-mark-names fail', async () => {
    const fixtures = await loadFixtures('text-combining-mark-names');
    expect(fixtures).toHaveLength(1);
    const fixture = fixtures[0];
    if (fixture === undefined) throw new Error('text-combining-mark-names is not in the corpus');

    // Unmutated, the fixture passes: the failure below is the mutation's.
    const clean = await runFixture(fixture);
    expect(clean.report.passed).toBe(true);

    const { report } = await withDisabled('roster:keep-marks', () => runFixture(fixture));
    const keys = sceneKeys(fixture.expected.scenes.map((s) => s.slug));
    expect(keys).toHaveLength(2);
    const failed = new Set(report.mismatches.filter((m) => m.kind === 'character').map((m) => m.key));
    expect([...failed].sort()).toEqual([...keys].sort());
    expect(report.passed).toBe(false);
  });
});
