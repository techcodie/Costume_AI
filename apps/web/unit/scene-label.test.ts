import { describe, expect, it } from 'vitest';
import { printsAnySceneNumber, sceneLabel, sceneLabelIsOurs } from '../lib/entities';
import { NO_NUMBER } from '../lib/format';
import { frameLabel } from '../lib/scene-frame';

/*
 * lib/entities.ts sceneLabel is the frame's scheme (frameLabel) as one string:
 * printed as printed, `#N` on a script that prints none, NO_NUMBER for a scene
 * left unnumbered in a script that numbers the rest. CLAUDE.md, the fifth shape.
 */
describe('sceneLabel', () => {
  it('agrees with frameLabel on every case of the parse shape', () => {
    const cases: { displayNumber: string | null; index: number }[] = [
      { displayNumber: '47A', index: 50 }, { displayNumber: null, index: 3 }, { displayNumber: '', index: 7 },
    ];
    let checked = 0;
    for (const scene of cases) {
      for (const numbered of [true, false]) {
        expect(sceneLabel(scene, numbered)).toBe(frameLabel(scene, numbered).text);
        expect(sceneLabelIsOurs(scene, numbered)).toBe(frameLabel(scene, numbered).ours);
        checked += 1;
      }
    }
    expect(checked).toBe(6);
  });

  it('never gives our count to an unnumbered scene of a numbered script, in either shape', () => {
    expect(sceneLabel({ displayNumber: null, index: 12 }, true)).toBe(NO_NUMBER);
    expect(sceneLabel({ identifier: '13', identifierFrom: 'position' }, true)).toBe(NO_NUMBER);
    expect(sceneLabelIsOurs({ identifier: '13', identifierFrom: 'position' }, true)).toBe(false);
  });

  it('marks our count with # on a script that prints none, in either shape', () => {
    expect(sceneLabel({ displayNumber: null, index: 3 }, false)).toBe('#4');
    expect(sceneLabel({ identifier: '12', identifierFrom: 'position' }, false)).toBe('#12');
    expect(sceneLabel({ identifier: '12', identifierFrom: 'printed' }, true)).toBe('12');
  });
});

describe('printsAnySceneNumber', () => {
  it('reads either shape, and treats an empty display number as not printed', () => {
    expect(printsAnySceneNumber([{ displayNumber: null, index: 0 }, { displayNumber: '2', index: 1 }])).toBe(true);
    expect(printsAnySceneNumber([{ displayNumber: null, index: 0 }, { displayNumber: '', index: 1 }])).toBe(false);
    expect(printsAnySceneNumber([{ identifier: '1', identifierFrom: 'position' }])).toBe(false);
    expect(printsAnySceneNumber([{ identifier: '1', identifierFrom: 'printed' }])).toBe(true);
    expect(printsAnySceneNumber([])).toBe(false);
  });
});
