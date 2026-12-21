/**
 * SCENE STUDIO'S CHECKS (lib/scene-checks.ts) — plain rules, each with its text.
 *
 * Asserted beside what fires: every rule has a text to sign off, a costume rule
 * always names its costume by span id, and the script-wide counts count
 * COSTUMES (one costume over many scenes is one finding) — never matched by
 * the words of a finding.
 */
import { describe, expect, it } from 'vitest';

import { CHECK_RULES, sceneChecks, scriptCheckCounts, type CheckRule } from '../lib/scene-checks';
import type { ExportCostume } from '../lib/breakdown-export';
import type { GarmentRow, SceneCast, Slide } from '../lib/scene-workspace';

function costume(key: string, over: Partial<ExportCostume> = {}): ExportCostume {
  return {
    key, character: 'VESNA', ordinal: 1, ofTotal: 1, firstSceneIdentifier: '1', firstSceneFrom: 'position',
    isFirstScene: true, sceneCount: 3, question: null, garments: [], note: null, described: true,
    ...over,
  };
}

function garment(item: string, layer: string | null): GarmentRow {
  return { item, hex: null, colourWord: null, words: [], chosenBy: null, layer };
}

function slide(name: string, c: ExportCostume | null, garments: GarmentRow[], priced = true): Slide {
  return {
    rosterKey: name, name, framing: 'on-camera', costume: c, garments,
    money: priced ? { kind: 'planned', minor: 3000, currency: 'INR', lines: [] } : { kind: 'unpriced' },
    shareMinor: priced ? 1000 : null,
  };
}

const cast = (...slides: Slide[]): SceneCast => ({ slides, voiceOnly: [] });
const night = { intExt: 'EXT', timeOfDay: 'NIGHT' };
const day = { intExt: 'INT', timeOfDay: 'DAY' };

describe('the rules', () => {
  it('each has a name and a rule text, for the client to sign off', () => {
    for (const rule of Object.keys(CHECK_RULES) as CheckRule[]) {
      expect(CHECK_RULES[rule].name.length, rule).toBeGreaterThan(0);
      expect(CHECK_RULES[rule].rule.length, rule).toBeGreaterThan(20);
    }
  });
});

describe('one scene', () => {
  it('finds nothing in a priced, described, day-interior costume', () => {
    expect(sceneChecks(day, cast(slide('VESNA', costume('span-v'), [garment('dress', 'base')])))).toEqual([]);
  });

  it('flags a costume that crosses a story day, from the export\'s own question', () => {
    const c = costume('span-v', { question: { fromDay: 1, toDay: 2, boundary: 'settled', saw: 'NIGHT -> DAY' } });
    const checks = sceneChecks(day, cast(slide('VESNA', c, [garment('dress', 'base')])));
    expect(checks.map((x) => [x.rule, x.costumeKey])).toEqual([['crosses-a-story-day', 'span-v']]);
  });

  it('flags no garments and no figure, each naming its costume', () => {
    const checks = sceneChecks(day, cast(slide('VESNA', costume('span-v'), [], false)));
    expect(checks.map((x) => [x.rule, x.costumeKey])).toEqual([['no-garments', 'span-v'], ['not-priced', 'span-v']]);
  });

  it('flags a night exterior with no outer layer, and not one that has a coat', () => {
    const bare = slide('VESNA', costume('span-v'), [garment('dress', 'base')]);
    const coated = slide('DRAGUTIN MILOSAVLJEVIC', costume('span-d'), [garment('shirt', 'base'), garment('coat', 'outer')]);
    const checks = sceneChecks(night, cast(bare, coated));
    expect(checks.map((x) => [x.rule, x.costumeKey])).toEqual([['night-exterior-no-outer-layer', 'span-v']]);
    // Inside at night, or outside by day, the rule says nothing.
    expect(sceneChecks({ intExt: 'INT', timeOfDay: 'NIGHT' }, cast(bare))).toEqual([]);
    expect(sceneChecks({ intExt: 'EXT', timeOfDay: 'DAY' }, cast(bare))).toEqual([]);
  });

  it('leaves a costume with no garments to the garments rule, not the outer-layer rule', () => {
    const checks = sceneChecks(night, cast(slide('VESNA', costume('span-v'), [])));
    expect(checks.map((x) => x.rule)).toEqual(['no-garments']);
  });

  it('names a costume on every costume rule', () => {
    const c = costume('span-v', { question: { fromDay: 1, toDay: 3, boundary: 'exposed', saw: '' } });
    for (const check of sceneChecks(night, cast(slide('VESNA', c, [], false)))) {
      expect(check.costumeKey, check.rule).toBe('span-v');
    }
  });
});

describe('across the script', () => {
  it('counts a costume once however many scenes it is worn in, and the night rule by scene', () => {
    const shared = costume('span-v');
    const scenes = [
      { id: 's1', ...night }, { id: 's2', ...night }, { id: 's3', ...day },
    ];
    const castOf = (id: string): SceneCast => (id === 's3'
      ? cast(slide('VESNA', shared, [], false))
      : cast(slide('VESNA', shared, [garment('dress', 'base')], false)));
    const counts = scriptCheckCounts(scenes, castOf);
    expect(counts['not-priced']).toBe(1);
    expect(counts['no-garments']).toBe(1);
    expect(counts['night-exterior-no-outer-layer']).toBe(2);
    expect(counts['crosses-a-story-day']).toBe(0);
  });

  it('counts two costumes with the same words as two — by span id, not by what the finding says', () => {
    const scenes = [{ id: 's1', ...day }, { id: 's2', ...day }];
    const castOf = (id: string): SceneCast => cast(slide('VESNA', costume(id === 's1' ? 'span-a' : 'span-b'), [], true));
    expect(scriptCheckCounts(scenes, castOf)['no-garments']).toBe(2);
  });
});
