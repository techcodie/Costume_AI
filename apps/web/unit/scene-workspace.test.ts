/**
 * THE SELECTED SCENE'S WORKSPACE, COMPUTED (lib/scene-workspace.ts).
 *
 * What it must never do, asserted as well as what it does:
 *
 *   - a share without a figure: an unpriced costume has no share, and the
 *     scene's total is then "at least", never a silent zero
 *   - a "crosses a day" hit between two scenes on the SAME day — the rule's
 *     whole definition is that the day changed
 *   - match a person or a costume by position: slides are keyed by roster key,
 *     costumes by span id
 */
import { describe, expect, it } from 'vitest';

import type { BodyElement, CostumeView, Scene, SceneCharacter } from '../lib/api';
import type { ExportCostume, ExportScene } from '../lib/breakdown-export';
import type { PlanCostume, PlanView } from '../lib/budget-plan';
import {
  SLICES_SHOWN, budgetBreakdown, castCountText, continuityRisk, costumeMoney, sceneCast, sceneMoney, shareOf,
} from '../lib/scene-workspace';

function person(cue: string, physicallyPresent = true): SceneCharacter {
  return { cue, speaking: true, physicallyPresent, extensions: physicallyPresent ? [] : ['V.O.'], jointCues: [] };
}

function scene(characters: SceneCharacter[], bodyElements: BodyElement[] = []): Pick<Scene, 'characters' | 'bodyElements'> {
  return { characters, bodyElements };
}

function costume(over: Partial<ExportCostume> & { key: string; character: string }): ExportCostume {
  return {
    ordinal: 1, ofTotal: 1, firstSceneIdentifier: '1', firstSceneFrom: 'position', isFirstScene: true,
    sceneCount: 1, question: null, garments: [], note: null, described: false,
    ...over,
  };
}

function exported(id: string, costumes: ExportCostume[], day: number | null, cast: string[] = costumes.map((c) => c.character)): ExportScene {
  return {
    id, key: `p:${id}`, identifier: id, identifierFrom: 'position', slug: `INT. ROOM ${id} - DAY`,
    intExt: 'INT', location: `ROOM ${id}`, timeOfDayRaw: 'DAY', timeOfDay: 'DAY', timeOfDayInherited: false,
    printedPageStart: null, pageStart: 1, pageFrom: 'physical', eighths: 8, eighthsSource: 'measured', omitted: false,
    storyDay: day === null ? null : { index: day, provenance: 'assumed', openTransitions: 0, settledTransitions: 0 },
    cast: cast.map((name) => ({ name, speaking: true })), costumes, brief: null, analysed: false, elements: [],
  };
}

function planned(costumeId: string, character: string, over: Partial<PlanCostume> = {}): PlanCostume {
  return {
    costumeId, changeKey: costumeId, character, sceneCount: 1, startsIn: null, tier: null,
    rateCardEstimateMinor: null, lines: [], plannedMinor: null,
    ...over,
  };
}

function plan(costumes: PlanCostume[], source: 'user' | 'seed' = 'user'): PlanView {
  return {
    scriptId: 'script-a', kind: 'estimate', scope: 'script', categories: [], units: [], plan: null,
    rateCard: { version: 1, currency: 'INR', source, totalBudgetMinor: null, estimateStatus: 'ok' },
    costumes, orphanLines: [],
    totals: {
      currency: 'INR', byCategory: {} as PlanView['totals']['byCategory'], subtotal: 0, wastage: 0, contingency: 0, tax: 0,
      total: 0, costumesTotal: 0, costumesPlanned: 0, unplannedEstimateMinor: null, costumesUnpriced: 0,
      costumesUnplanned: 0, projectedMinor: null, allocatedMinor: null, remainingMinor: null,
    },
    invoiced: { kind: 'actual', minor: 0, rows: 0 },
  };
}

describe('a costume\'s money', () => {
  it('takes plan lines first, then the rate card, then nothing — the plan\'s own precedence', () => {
    const p = plan([]);
    expect(costumeMoney(planned('c1', 'VESNA', { plannedMinor: 50_000, rateCardEstimateMinor: 90_000 }), p).kind).toBe('planned');
    expect(costumeMoney(planned('c1', 'VESNA', { rateCardEstimateMinor: 90_000 }), p)).toEqual({ kind: 'rate-card', minor: 90_000, currency: 'INR', example: false });
    expect(costumeMoney(planned('c1', 'VESNA'), p).kind).toBe('unpriced');
    expect(costumeMoney(undefined, p).kind).toBe('unpriced');
  });

  it('marks a figure from the rate card that came with the product as an example', () => {
    const money = costumeMoney(planned('c1', 'VESNA', { rateCardEstimateMinor: 90_000 }), plan([], 'seed'));
    expect(money.kind === 'rate-card' && money.example).toBe(true);
  });

  it('spreads a figure evenly over the scenes the costume is worn in, and has no share without a figure', () => {
    expect(shareOf({ kind: 'planned', minor: 30_000, currency: 'INR', lines: [] }, 3)).toBe(10_000);
    expect(shareOf({ kind: 'unpriced' }, 3)).toBeNull();
    // Rounded down: the shares of one figure never add up to more than the figure.
    const share = shareOf({ kind: 'planned', minor: 10_000, currency: 'INR', lines: [] }, 3) ?? Number.POSITIVE_INFINITY;
    expect(share).toBe(3333);
    expect(share * 3).toBeLessThanOrEqual(10_000);
    // A span always covers the scene it is listed on: a count of zero is the export contradicting itself.
    expect(() => shareOf({ kind: 'planned', minor: 30_000, currency: 'INR', lines: [] }, 0)).toThrow(/impossible/);
  });
});

describe('the slides of one scene', () => {
  const vesna = costume({ key: 'span-v', character: 'VESNA', sceneCount: 2 });
  const dragutin = costume({ key: 'span-d', character: 'DRAGUTIN MILOSAVLJEVIC', sceneCount: 4 });
  const p = plan([
    planned('span-v', 'VESNA', { plannedMinor: 20_000 }),
    planned('span-d', 'DRAGUTIN MILOSAVLJEVIC'),
  ]);
  const cast = sceneCast(
    scene([person('VESNA'), person('ALEXEI', false), person('DRAGUTIN MILOSAVLJEVIC'), person('VESNA (CONT\'D)')]),
    exported('s1', [dragutin, vesna], 1),
    new Map<string, CostumeView>(),
    p,
  );

  it('gives one slide per person on camera, by roster key, each with the costume they wear HERE by span id', () => {
    expect(cast.slides.map((s) => s.rosterKey)).toEqual(['VESNA', 'DRAGUTIN MILOSAVLJEVIC']);
    expect(cast.slides.map((s) => s.costume?.key)).toEqual(['span-v', 'span-d']);
  });

  it('lists a voice apart: nobody dresses a voice', () => {
    expect(cast.voiceOnly).toEqual(['ALEXEI']);
  });

  it('adds the shares that have a figure and says "at least" when one has none', () => {
    const money = sceneMoney(cast.slides);
    expect(cast.slides[0]?.shareMinor).toBe(10_000);
    expect(cast.slides[1]?.shareMinor).toBeNull();
    expect(money).toMatchObject({ minor: 10_000, priced: 1, unpriced: 1, atLeast: true });
  });

  it('never carries a share for a slide whose money is unpriced', () => {
    for (const slide of cast.slides) {
      if (slide.money.kind === 'unpriced') expect(slide.shareMinor).toBeNull();
    }
  });

  it('takes garments and their colours from the costume view when it has them, with who chose the colour', () => {
    const view = {
      id: 'span-v', character: 'VESNA', sceneRowIds: ['s1'], sceneCount: 2, scenes: [], premises: { names: [], couldCollapseTo: 0 },
      joinableWith: null, startedBy: 's1', source: 'derived',
      garments: [{
        character: 'VESNA', item: 'coat', complexity: 'simple', sourcing: 'buy', layer: 'outer',
        specified: [{ kind: 'material', word: 'wool' }], chosen: [{ kind: 'colour', word: 'oxblood' }], chosenSource: 'proposed',
        render: { path: 'swatch', reason: 'chosen-colour', colourWord: 'oxblood', hex: '#4a0000', colourFrom: 'chosen', hexFrom: 'palette' },
      }],
    } as unknown as CostumeView;
    const withView = sceneCast(scene([person('VESNA')]), exported('s1', [vesna], 1), new Map([['span-v', view]]), p);
    const g = withView.slides[0]?.garments[0];
    expect(g).toMatchObject({ item: 'coat', hex: '#4a0000', chosenBy: 'model', layer: 'outer' });
    expect(g?.words).toEqual([{ word: 'wool', from: 'script' }, { word: 'oxblood', from: 'chosen' }]);
  });
});

describe('how each person in a scene is shown: on camera, heard off-screen, or a voice', () => {
  /*
   * (O.S.) is in the scene and wears a costume, so it is a slide — but it is not on camera, and the counts said it
   * was. Each person is framed from the scene's own cues, and matched by roster key.
   */
  const cue = (text: string): BodyElement => ({ type: 'character', text });
  const line = (text: string): BodyElement => ({ type: 'dialogue', text });
  const offScreen: SceneCharacter = { cue: 'DRAGUTIN MILOSAVLJEVIC', speaking: true, physicallyPresent: true, extensions: ['O.S.'], jointCues: [] };
  const cast = sceneCast(
    scene(
      [person('VESNA'), offScreen, person('ALEXEI', false)],
      [cue('VESNA'), line('Not yet.'), cue('DRAGUTIN MILOSAVLJEVIC (O.S.)'), line('Then when.'), cue('ALEXEI (V.O.)'), line('Now.')],
    ),
    undefined,
    new Map<string, CostumeView>(),
    null,
  );

  it('makes a slide of the off-screen speaker, framed off-screen, and of the seen one, framed on camera', () => {
    expect(Object.fromEntries(cast.slides.map((s) => [s.rosterKey, s.framing]))).toEqual({
      VESNA: 'on-camera',
      'DRAGUTIN MILOSAVLJEVIC': 'off-screen',
    });
    expect(cast.voiceOnly).toEqual(['ALEXEI']);
  });

  it('counts them apart, and never calls the off-screen speaker on camera', () => {
    expect(castCountText(cast)).toBe('1 on camera · 1 heard off-screen · 1 voice only');
  });

  it('is on camera once one of its cues here is seen, whatever the other says', () => {
    const both = sceneCast(
      scene([offScreen], [cue('DRAGUTIN MILOSAVLJEVIC (O.S.)'), line('Then when.'), cue('DRAGUTIN MILOSAVLJEVIC'), line('Now.')]),
      undefined, new Map<string, CostumeView>(), null,
    );
    expect(both.slides.map((s) => s.framing)).toEqual(['on-camera']);
    expect(castCountText(both)).toBe('1 on camera');
  });
});

describe('continuity risk, by named rules', () => {
  const day1 = costume({ key: 'span-v', character: 'VESNA', isFirstScene: true, sceneCount: 2 });
  const day2 = costume({ key: 'span-v', character: 'VESNA', isFirstScene: false, sceneCount: 2 });
  const castOf = (c: ExportCostume) => ({ slides: [{ rosterKey: 'VESNA', name: 'VESNA', framing: 'on-camera' as const, costume: c, garments: [], money: { kind: 'unpriced' as const }, shareMinor: null }], voiceOnly: [] });

  it('fires "crosses a day" only when the previous scene in the same costume is on another day', () => {
    const scenes = [exported('s1', [day1], 1), exported('s2', [day2], 2)];
    const hits = continuityRisk('s2', scenes, castOf(day2));
    expect(hits.map((h) => h.rule)).toEqual(['crosses-a-day-here']);
    for (const h of hits) {
      // The rule's whole definition is that the day changed: an equal pair is impossible.
      if (h.rule === 'crosses-a-day-here') expect(h.says).not.toMatch(/Day (\d+) and is still in it here, on Day \1$/);
    }
  });

  it('does not fire on the same day, nor where no day is fixed', () => {
    expect(continuityRisk('s2', [exported('s1', [day1], 1), exported('s2', [day2], 1)], castOf(day2))).toEqual([]);
    expect(continuityRisk('s2', [exported('s1', [day1], null), exported('s2', [day2], 2)], castOf(day2))).toEqual([]);
  });

  it('fires "a change starts here" on a second costume\'s first scene, and not on a first costume\'s', () => {
    const second = costume({ key: 'span-v2', character: 'VESNA', ordinal: 2, ofTotal: 2, isFirstScene: true });
    expect(continuityRisk('s1', [exported('s1', [second], 1)], castOf(second)).map((h) => h.rule)).toEqual(['change-starts-here']);
    expect(continuityRisk('s1', [exported('s1', [day1], 1)], castOf(day1))).toEqual([]);
  });
});

describe('the budget overview', () => {
  it('keeps the biggest few and folds the rest into one "Others", and the total is every slice', () => {
    const people = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const p = plan(people.map((n, i) => planned(`span-${n}`, n, { plannedMinor: (i + 1) * 1000 })));
    const chart = budgetBreakdown('characters', p, [], () => 'a scene');
    expect(chart.slices).toHaveLength(SLICES_SHOWN + 1);
    expect(chart.slices.at(-1)?.label).toBe(`Others (${people.length - SLICES_SHOWN})`);
    expect(chart.totalMinor).toBe(people.reduce((n, _, i) => n + (i + 1) * 1000, 0));
  });

  it('counts unpriced costumes beside the chart and never draws them as zero', () => {
    const p = plan([planned('span-v', 'VESNA', { plannedMinor: 5000 }), planned('span-d', 'DRAGUTIN MILOSAVLJEVIC')]);
    const chart = budgetBreakdown('costumes', p, [exported('s1', [costume({ key: 'span-v', character: 'VESNA' })], 1)], () => 'a scene');
    expect(chart.unpriced).toBe(1);
    expect(chart.slices.map((s) => s.key)).toEqual(['span-v']);
  });

  it('gives each scene the share of the costumes worn on camera there, keyed by scene id', () => {
    const v = costume({ key: 'span-v', character: 'VESNA', sceneCount: 2 });
    const voice = costume({ key: 'span-a', character: 'ALEXEI', sceneCount: 1 });
    const p = plan([planned('span-v', 'VESNA', { plannedMinor: 8000 }), planned('span-a', 'ALEXEI', { plannedMinor: 99_000 })]);
    const scenes = [exported('s1', [v, voice], 1, ['VESNA']), exported('s2', [v], 1)];
    const chart = budgetBreakdown('scenes', p, scenes, (id) => `Scene ${id}`);
    expect(chart.slices).toEqual([
      { key: 's1', label: 'Scene s1', minor: 4000 },
      { key: 's2', label: 'Scene s2', minor: 4000 },
    ]);
  });
});
