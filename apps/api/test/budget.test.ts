/**
 * The costume model and the arithmetic, without a database.
 *
 * The number that matters here is the REUSE FACTOR. A model that produces one
 * costume per scene has not modelled reuse at all, and the failure is silent —
 * it produces a bigger, entirely plausible budget.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { deriveCostumes, type Garment } from '../src/budget/costumes.js';
import { estimateBudget, type RateCard } from '../src/budget/estimate.js';
import { aggregateDraws, isCommitted } from '../src/budget/aggregate.js';
import { currentUsage, recordUsage, resetUsage } from '@costume/llm';

import { assertScriptUnderCeiling, ScriptCostCeiling } from '../src/analyse.js';
import { assertLookRunUnderCeiling, lookRunCeiling, LookCostCeiling } from '../src/budget/looks.js';
import { refusalDetail } from '../src/budget/service.js';
import { standings, tierOf } from '../src/budget/tiers.js';
import type { BreakdownScene } from '../src/breakdown/types.js';
import type { SceneDto } from '../src/scene-dto.js';

type S = BreakdownScene<SceneDto>;

const g = (character: string, item: string, over: Partial<Garment> = {}): Garment => ({
  character, item, complexity: 'simple', sourcing: 'either', ...over,
});

function scene(over: {
  id: string; body?: string; timeOfDay?: string | null; cues?: string[];
  garments?: Garment[] | null;
}): S {
  return {
    id: over.id, slug: `INT. ROOM - DAY`, body: over.body ?? 'action',
    timeOfDay: over.timeOfDay ?? null, timeOfDayRaw: null,
    characters: (over.cues ?? ['WYN']).map((cue) => ({ cue, speaking: true })),
    metadata: over.garments === null ? null : { garments: over.garments ?? [] },
    origin: 'parsed', isMerged: false, mergedFrom: null,
  } as unknown as S;
}

describe('a costume spans scenes — that is the whole point', () => {
  it('one character across five quiet scenes is ONE costume', () => {
    const scenes = [1, 2, 3, 4, 5].map((i) => scene({ id: `s${i}`, garments: [g('WYN', 'wool coat')] }));
    const costumes = deriveCostumes(scenes);
    expect(costumes).toHaveLength(1);
    expect(costumes[0]?.sceneRowIds).toHaveLength(5);
  });

  /**
   * THE REGRESSION THIS FILE EXISTS FOR.
   *
   * A `garment_shift` rule split a span whenever the scene's garment list
   * shared no item with the running span's. On the real 112-scene script that
   * fired on 77 of 78 comparisons and produced 138 costumes from 112 scenes.
   * The model names ~1.45 garments per scene out of a whole outfit, so two
   * scenes describing the same look name different pieces of it.
   */
  it('does NOT split when the model names a different piece of the same outfit', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', garments: [g('WYN', 'sleep mask')] }),
      scene({ id: 's2', garments: [g('WYN', 'casual shirt')] }),
      scene({ id: 's3', garments: [g('WYN', 'open collared shirt')] }),
    ]);
    expect(costumes, 'a differently-described outfit was read as a change').toHaveLength(1);
    expect(costumes[0]?.garments.map((x) => x.item)).toEqual([
      'sleep mask', 'casual shirt', 'open collared shirt',
    ]);
  });

  it('a scene nobody analysed does not break the span', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', garments: null }),
      scene({ id: 's3', garments: [g('WYN', 'coat')] }),
    ]);
    expect(costumes).toHaveLength(1);
    expect(costumes[0]?.sceneRowIds).toEqual(['s1', 's2', 's3']);
  });

  it('two characters are two costumes', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', cues: ['WYN', 'COLM'], garments: [g('WYN', 'coat'), g('COLM', 'suit')] }),
    ]);
    expect(costumes).toHaveLength(2);
  });
});

describe('what splits a span', () => {
  it('the script saying so', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', body: 'WYN changes into a uniform.', garments: [g('WYN', 'uniform')] }),
    ]);
    expect(costumes).toHaveLength(2);
    expect(costumes[1]?.startedBy).toBe('costume.split.wardrobe_line.v1');
  });

  it('a wardrobe line about somebody ELSE does not split this character', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', cues: ['WYN'], body: 'COLM changes into a uniform.', garments: [g('WYN', 'coat')] }),
    ]);
    expect(costumes).toHaveLength(1);
  });

  // A costume survives a walk across town. It does not survive a night's sleep.
  it('a day/night flip', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', timeOfDay: 'DAY', garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', timeOfDay: 'NIGHT', garments: [g('WYN', 'coat')] }),
    ]);
    expect(costumes).toHaveLength(2);
    expect(costumes[1]?.startedBy).toBe('costume.split.time_break.v1');
  });

  /*
   * 107 of the 112 real scenes carry NO time of day, so this rule never fires
   * there. Pinned here because the script cannot exercise it and an untested
   * rule that looks tested is worse than an absent one.
   */
  it('does not fire when the parser found no time of day', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', timeOfDay: null, garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', timeOfDay: null, garments: [g('WYN', 'coat')] }),
    ]);
    expect(costumes).toHaveLength(1);
  });

  it('every span records the rule that made it, so a person can argue with it', () => {
    const costumes = deriveCostumes([
      scene({ id: 's1', garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', body: 'WYN pulls on a jacket.', garments: [g('WYN', 'jacket')] }),
    ]);
    expect(costumes.map((c) => c.startedBy)).toEqual([
      'costume.continuity.v1', 'costume.split.wardrobe_line.v1',
    ]);
    expect(costumes.every((c) => c.source === 'derived')).toBe(true);
  });
});

const RATES: RateCard = {
  version: 3, currency: 'INR',
  costume: { principal: 1000, supporting: 400, incidental: 100 },
  principalCount: 1,
  bufferBps: 1000, totalBudget: 100000, source: 'user',
  // No shooting pace: these tests are about money, and a rate they do not use
  // should be absent rather than plausible.
  shootEighthsPerDay: null,
};

/** Every costume is a principal's unless a test says otherwise. */
const ALL_PRINCIPAL = () => 'principal' as const;

describe('the arithmetic', () => {
  const costumes = deriveCostumes([
    scene({ id: 's1', garments: [g('WYN', 'coat')] }),
    scene({ id: 's2', garments: [g('WYN', 'coat')] }),
  ]);

  /*
   * THE CHAIN IS SHORTER THAN IT WAS, AND THAT IS THE POINT.
   *
   * It used to be garments x tier rates x sourcing, every term of which came
   * from a model. It is now one costume at its tier — and the tier came from
   * the parser's cast structure. A producer can check the whole of it.
   */
  it('is a chain somebody can check line by line', () => {
    const result = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    const c = result.costumes[0];
    expect(c?.lines).toEqual([
      { label: 'principal costume', units: 1, rate: 1000, amount: 1000 },
    ]);
    expect(c?.subtotal).toBe(1000);
    expect(c?.buffer).toBe(100);
    expect(c?.total).toBe(1100);
  });

  it('names itself an ESTIMATE in the data, not just in a caption', () => {
    expect(estimateBudget(costumes, RATES, [], ALL_PRINCIPAL).kind).toBe('estimate');
  });

  it('records the rate card version, so a rate change cannot rewrite it silently', () => {
    const result = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.rateCardVersion).toBe(3);
  });

  it('carries WHOSE figures produced it', () => {
    const user = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    const seeded = estimateBudget(
      costumes, { ...RATES, source: 'seed' as const }, [], ALL_PRINCIPAL,
    );
    if (user.status !== 'ok' || seeded.status !== 'ok') throw new Error('expected ok');
    expect(user.rateCardSource).toBe('user');
    expect(seeded.rateCardSource).toBe('seed');
  });

  it('allocations sum EXACTLY to the total, remainder and all', () => {
    const result = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.perScene.reduce((s, p) => s + p.amount, 0)).toBe(result.total);
  });

  it('every per-scene figure is labelled an ALLOCATION, never a price', () => {
    const result = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.perScene.every((p) => p.kind === 'allocation')).toBe(true);
  });

  /*
   * THE WHOLE TOTAL, DECOMPOSED ONCE. The donut renders this rather than
   * re-deriving a split from the rows — two derivations of one figure is the
   * failure this codebase keeps meeting.
   */
  it('reports where the money is by tier, and it sums to the total', () => {
    const result = estimateBudget(costumes, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    const byTier = result.byTier.reduce((n, t) => n + t.total, 0);
    expect(byTier).toBe(result.total);
  });
});

describe('with no rate card', () => {
  const costumes = deriveCostumes([scene({ id: 's1', garments: [g('WYN', 'coat')] })]);

  // Not zero, and not somebody else's defaults. A default rate card produces
  // entirely plausible figures for a production that gave us no numbers.
  it('CANNOT ESTIMATE — never zero', () => {
    const result = estimateBudget(costumes, null);
    expect(result.status).toBe('cannot_estimate');
    expect(JSON.stringify(result)).not.toContain('"total":0');
  });

  it('still says how much work is waiting on rates', () => {
    const result = estimateBudget(costumes, null);
    if (result.status !== 'cannot_estimate') throw new Error('expected cannot_estimate');
    expect(result.costumes).toBe(1);
    expect(result.garments).toBe(1);
  });

  it('is still named an estimate, so nothing downstream can call it spend', () => {
    expect(estimateBudget(costumes, null).kind).toBe('estimate');
  });
});

/**
 * A DIRECTOR'S BOUNDARY OUTRANKS EVERY DERIVED RULE.
 *
 * The derivation is a guess: the deterministic rules cannot fire on a script
 * with no time-of-day, and the model's own detector missed a change its
 * look-call had already described. A director who cannot correct that will not
 * trust the total, and a total nobody trusts is worse than no total.
 */
describe('user boundaries', () => {
  const quiet = [1, 2, 3, 4].map((i) =>
    scene({ id: `s${i}`, garments: [g('WYN', 'coat')] }));

  it('a user split starts a costume where no rule would', () => {
    const costumes = deriveCostumes(quiet, {
      splits: new Map([['WYN', new Set(['s3'])]]),
      joins: new Map(),
    });
    expect(costumes).toHaveLength(2);
    expect(costumes[0]?.sceneRowIds).toEqual(['s1', 's2']);
    expect(costumes[1]?.sceneRowIds).toEqual(['s3', 's4']);
    expect(costumes[1]?.startedBy).toBe('costume.split.user.v1');
  });

  it('a user join suppresses a boundary a rule would have made', () => {
    const changing = [
      scene({ id: 's1', garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', body: 'WYN changes into a uniform.', garments: [g('WYN', 'uniform')] }),
    ];
    expect(deriveCostumes(changing)).toHaveLength(2);
    const joined = deriveCostumes(changing, {
      splits: new Map(),
      joins: new Map([['WYN', new Set(['s2'])]]),
    });
    expect(joined, 'the wardrobe line outranked the person').toHaveLength(1);
  });

  it('applies only to the character it names', () => {
    const two = [
      scene({ id: 's1', cues: ['WYN', 'COLM'], garments: [g('WYN', 'coat'), g('COLM', 'suit')] }),
      scene({ id: 's2', cues: ['WYN', 'COLM'], garments: [g('WYN', 'coat'), g('COLM', 'suit')] }),
    ];
    const costumes = deriveCostumes(two, {
      splits: new Map([['WYN', new Set(['s2'])]]), joins: new Map(),
    });
    expect(costumes.filter((c) => c.character === 'WYN')).toHaveLength(2);
    expect(costumes.filter((c) => c.character === 'COLM')).toHaveLength(1);
  });
});

/**
 * AN UNDESCRIBED COSTUME IS NOT A FREE COSTUME.
 *
 * A costume with no garments used to be costed at zero and sat in the total
 * contributing nothing. That reads as "free" when the truth is "nobody has
 * described it yet" — the same error as an unknown model costing zero or an
 * unset rate card defaulting. UNKNOWN IS NEVER ZERO.
 *
 * The way it bites: splitting a costume creates sub-spans with no look, both
 * cost zero, the total does not move, and the screen says the split was free
 * when two costumes just stopped being described.
 */
/**
 * NO COSTUME IS EVER WORTH ZERO. The rule survived; its mechanism changed.
 *
 * It used to say: a costume with no garments is EXCLUDED from the total, not
 * costed at zero — because garments were the price, so an undescribed costume
 * priced to nothing and sat in the total reading as free.
 *
 * Garments are no longer the price. The tier is, and the parser always knows
 * the tier, so an undescribed costume costs exactly what a costume of its tier
 * costs. The hole the old rule guarded is not patched, it is GONE: there is no
 * longer a code path on which a real costume contributes nothing.
 *
 * These tests are kept, rewritten, rather than deleted. The invariant is what
 * mattered and it is now stronger — assert it directly.
 */
describe('no costume is worth zero, whatever the model said', () => {
  const described = deriveCostumes([
    scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
  ]);
  const undescribed = deriveCostumes([
    scene({ id: 's2', cues: ['COLM'], garments: [] }),
  ]);

  it('an undescribed costume is COSTED, because the tier is what prices it', () => {
    const result = estimateBudget([...described, ...undescribed], RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.costumes).toHaveLength(2);
    expect(result.costumesCosted).toBe(2);
    expect(result.notCosted).toHaveLength(0);
    expect(result.costumes.every((c) => c.total > 0)).toBe(true);
  });

  it('and it is worth the same as a described one at the same tier', () => {
    const result = estimateBudget([...described, ...undescribed], RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    const [a, b] = result.costumes;
    expect(a?.total).toBe(b?.total);
  });

  /*
   * THE REGRESSION THAT STARTED ALL OF THIS. Splitting a costume left both
   * halves undescribed, both costed zero, and the total unmoved — so the screen
   * said the split was free. Now a split makes TWO costumes where there was
   * one, and the total goes UP, which is what actually happens.
   */
  it('splitting a costume raises the total, because there are now two of them', () => {
    const whole = deriveCostumes([
      scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
    ]);
    expect(whole).toHaveLength(1);
    const halves = whole.flatMap((c) => c.sceneRowIds.map((key) => ({
      ...c, id: `c:WYN:${key}`, sceneRowIds: [key], garments: [],
    })));

    const before = estimateBudget(whole, RATES, [], ALL_PRINCIPAL);
    const after = estimateBudget(halves, RATES, [], ALL_PRINCIPAL);
    if (before.status !== 'ok' || after.status !== 'ok') throw new Error('expected ok');
    expect(after.total).toBeGreaterThan(before.total);
    expect(after.total).toBe(before.total * 2);
  });

  it('the garment count is DESCRIPTION and does not move the money', () => {
    const rich = deriveCostumes([scene({
      id: 's1',
      cues: ['WYN'],
      garments: [g('WYN', 'coat'), g('WYN', 'hat'), g('WYN', 'boots')],
    })]);
    const bare = deriveCostumes([scene({ id: 's1', cues: ['WYN'], garments: [] })]);
    const a = estimateBudget(rich, RATES, [], ALL_PRINCIPAL);
    const b = estimateBudget(bare, RATES, [], ALL_PRINCIPAL);
    if (a.status !== 'ok' || b.status !== 'ok') throw new Error('expected ok');
    expect(a.total).toBe(b.total);
    expect(a.costumes[0]?.garmentCount).toBe(3);
    expect(b.costumes[0]?.garmentCount).toBe(0);
  });

  it('unspecified garments are counted, and carry no money at all', () => {
    const mixed = deriveCostumes([scene({
      id: 's1',
      cues: ['WYN'],
      garments: [g('WYN', 'coat'), { ...g('WYN', 'hat (if worn)'), contingent: true }],
    })]);
    const result = estimateBudget(mixed, RATES, [], ALL_PRINCIPAL);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.unspecifiedGarments).toBe(1);
    expect(result.costumes[0]?.unspecifiedGarments).toBe(1);
    expect(result.costumes[0]?.garmentCount).toBe(1);
    // Same tier, same price, whatever the description contains.
    expect(result.total).toBe(RATES.costume.principal * 1.1);
  });
});

/**
 * A REFUSAL HAS TO SAY WHOSE FAULT IT IS.
 *
 * "The outfit that came back was refused" reads as a defect in the SCRIPT, and
 * a costume director will go and read the screenplay looking for one. Every
 * refusal observed so far is a defect in OUR output — a model told to give one
 * garment per entry returning "shirt over t-shirt" — and the validator already
 * names the offending string. Passing that through is the fix.
 */
describe('the refusal carries the validator\'s own words', () => {
  const v = (code: string, detail: string) => ({ code, field: 'items[0]', detail });

  it('surfaces the violation detail, not a re-worded summary', () => {
    expect(refusalDetail({
      status: 'invalid', draws: 1, refusedDraws: 0,
      violations: [v('outfit_joined_items', '"shirt over t-shirt" is two garments in one entry')],
    })).toBe('"shirt over t-shirt" is two garments in one entry');
  });

  it('counts the rest rather than dropping them silently', () => {
    expect(refusalDetail({
      status: 'invalid', draws: 1, refusedDraws: 0,
      violations: [v('a', 'first'), v('b', 'second'), v('c', 'third')],
    })).toBe('first (+2 more)');
  });

  /*
   * THE ROW THAT PREDATES THE COLUMN.
   *
   * The items are still on it and `checkLook` is deterministic, so today's
   * validator COULD be run over an old answer — and would then show its own
   * verdict beside a status written by a different version of itself, with
   * nothing on screen to say which. It says what it knows instead.
   */
  it('says the reason is missing rather than reconstructing one', () => {
    expect(refusalDetail({ status: 'invalid', violations: [], draws: 1, refusedDraws: 0 }))
      .toBe('refused before the reason was recorded');
  });

  it('has nothing to say about a look that was accepted', () => {
    expect(refusalDetail({ status: 'ok', violations: [], draws: 1, refusedDraws: 0 })).toBeNull();
  });

  /*
   * THE DENOMINATOR IS THE POINT.
   *
   * "refused 3 of 3" says there is something in this span the validator will
   * not accept — a finding about the script. "refused 1 of 3" says the model
   * wobbled and the script is blameless. Without the count both read as the
   * first, which is the reading that sends somebody to the screenplay.
   */
  it('says how many draws were refused, out of how many', () => {
    expect(refusalDetail({
      status: 'invalid', draws: 3, refusedDraws: 3,
      violations: [v('outfit_joined_items', 'two garments in one entry')],
    })).toBe('refused 3 of 3 — two garments in one entry');
  });

  it('a row that predates the counting says nothing about draws', () => {
    expect(refusalDetail({
      status: 'invalid', draws: 1, refusedDraws: 0,
      violations: [v('outfit_joined_items', 'two garments in one entry')],
    })).toBe('two garments in one entry');
  });
});

/**
 * A CONDITIONAL GARMENT IS NOT A GARMENT.
 *
 * `jacket (if worn for scenes outside)` is not something a production buys.
 * Costing it identically to a garment the script names is the same error as
 * costing an undescribed costume at zero, in the other direction: one turns an
 * unknown into a free thing, this one turns an unknown into a purchase.
 */
/**
 * THE TOTAL IS STRUCTURE x RATES, AND IT IS IDENTICAL EVERY TIME.
 *
 * That is the property the whole redesign was for. Nothing stochastic remains
 * in the money path: who speaks and in which scenes is the parser's, the tier
 * boundaries are the production's, and the arithmetic is integer.
 */
describe('the tier is the price, and it comes from the cast', () => {
  const scenes = [
    scene({ id: 's1', cues: ['LEAD', 'DAY_PLAYER'] }),
    scene({ id: 's2', cues: ['LEAD', 'RECURRING'] }),
    scene({ id: 's3', cues: ['LEAD', 'RECURRING'] }),
  ];

  it('ranks by scenes appeared in, and one scene is a day player', () => {
    const cast = standings(scenes, 1);
    expect(cast.get('LEAD')?.tier).toBe('principal');
    expect(cast.get('RECURRING')?.tier).toBe('supporting');
    expect(cast.get('DAY_PLAYER')?.tier).toBe('incidental');
  });

  /*
   * A CHARACTER IN ONE SCENE IS INCIDENTAL EVEN IF THE PRODUCTION NAMED FEWER
   * PRINCIPALS THAN THE CAST. The one-scene break is derived from the document;
   * the principal boundary is entered. They are different kinds of fact and the
   * derived one is not overridden by the entered one.
   */
  it('a one-scene character is incidental however many principals are named', () => {
    const cast = standings(scenes, 99);
    expect(cast.get('DAY_PLAYER')?.tier).toBe('incidental');
    expect(cast.get('LEAD')?.tier).toBe('principal');
  });

  it('zero principals is legitimate and puts everyone recurring in supporting', () => {
    const cast = standings(scenes, 0);
    expect(cast.get('LEAD')?.tier).toBe('supporting');
    expect(cast.get('RECURRING')?.tier).toBe('supporting');
    expect(cast.get('DAY_PLAYER')?.tier).toBe('incidental');
  });

  /*
   * A TIE MUST NOT BE LEFT TO THE SORT. Two characters on the same scene count
   * either side of the principal boundary would otherwise take their tier from
   * V8's implementation, and the total would move between runs with nothing to
   * point at.
   */
  it('breaks a tie on first appearance, so the order is total', () => {
    const tied = [
      scene({ id: 's1', cues: ['EARLY'] }),
      scene({ id: 's2', cues: ['LATE'] }),
      scene({ id: 's3', cues: ['EARLY', 'LATE'] }),
    ];
    const cast = standings(tied, 1);
    expect(cast.get('EARLY')?.scenes).toBe(cast.get('LATE')?.scenes);
    expect(cast.get('EARLY')?.rank).toBe(1);
    expect(cast.get('LATE')?.rank).toBe(2);
  });

  it('a character the roster does not know is incidental, never a principal', () => {
    const cast = standings(scenes, 3);
    expect(tierOf({ character: 'NOBODY' }, cast)).toBe('incidental');
  });

  /*
   * THE DETERMINISM CHECK, in miniature. The full-script version runs the whole
   * derivation three times against the real breakdown; this pins the property
   * where it is cheap so a regression cannot wait for a manual run.
   */
  it('derives the identical total every time it is asked', () => {
    const costumes = deriveCostumes(scenes);
    const totals = [1, 2, 3].map(() => {
      const cast = standings(scenes, 1);
      const result = estimateBudget(costumes, RATES, [], (c) => tierOf(c, cast));
      if (result.status !== 'ok') throw new Error('expected ok');
      return result.total;
    });
    expect(new Set(totals).size).toBe(1);
  });
});

/**
 * FIVE ANSWERS TO ONE QUESTION.
 *
 * Three complete runs of this pipeline over one script produced grand totals
 * 26.4% apart on byte-identical input, with 34 of 35 costumes moving. A single
 * draw tells you the model produced an answer, not that the answer is a
 * property of the script.
 *
 * The range is the cheap use of N draws. AGREEMENT is the valuable one.
 */
describe('draws are aggregated, not sampled', () => {
  const d = (item: string, complexity = 'simple', sourcing = 'either') =>
    ({ item, complexity, sourcing });

  it('a garment every draw names is supported by every draw', () => {
    const a = aggregateDraws([[d('wool coat')], [d('wool coat')], [d('wool coat')]]);
    expect(a.garments).toHaveLength(1);
    expect(a.garments[0]?.support).toBe(3);
    expect(a.garments[0]?.draws).toBe(3);
    expect(a.agreement).toBe(1);
  });

  /*
   * The whole reason the key is a head noun. "dress shirt" in one draw and
   * "light-coloured dress shirt" in another are the same slot in the outfit,
   * and counting them separately would report two garments with support 1 each
   * where the truth is one garment with support 2.
   */
  it('counts differently-worded namings of one garment as one garment', () => {
    const a = aggregateDraws([
      [d('dress shirt')], [d('light-coloured dress shirt')], [d('shirt')],
    ]);
    expect(a.garments).toHaveLength(1);
    expect(a.garments[0]?.support).toBe(3);
  });

  it('picks the wording most draws used, not the longest', () => {
    const a = aggregateDraws([
      [d('wool coat')],
      [d('wool coat')],
      [d('heavy wool coat, possibly ankle-length and belted')],
    ]);
    expect(a.garments[0]?.item).toBe('wool coat');
  });

  /*
   * THE MODEL CHOOSES A PRICE THROUGH A CLASSIFICATION.
   *
   * The rate card spreads 3x across tiers, so a `complexity` drawn afresh each
   * time moves the money on its own. Taking the mode across draws removes that
   * for nothing — the same calls, better used.
   */
  it('takes the MODAL tier, so one eccentric draw cannot set the price', () => {
    const a = aggregateDraws([
      [d('wool coat', 'simple')],
      [d('wool coat', 'simple')],
      [d('wool coat', 'specialist')],
    ]);
    expect(a.garments[0]?.complexity).toBe('simple');
  });

  // A tie is not evidence for the more expensive branch. Same direction as
  // costing `either` as rental, and stated for the same reason.
  it('breaks a tier tie toward the cheaper tier', () => {
    const a = aggregateDraws([[d('wool coat', 'simple')], [d('wool coat', 'complex')]]);
    expect(a.garments[0]?.complexity).toBe('simple');
  });

  it('takes the modal sourcing too', () => {
    const a = aggregateDraws([
      [d('wool coat', 'simple', 'make')],
      [d('wool coat', 'simple', 'make')],
      [d('wool coat', 'simple', 'rent')],
    ]);
    expect(a.garments[0]?.sourcing).toBe('make');
  });

  /*
   * AGREEMENT IS THE CONFIDENCE WE SHOW.
   *
   * The model's own confidence is a self-report, and this codebase has caught
   * that number mismeasuring three separate times. This one is a count of what
   * five independent calls had in common; it cannot flatter itself.
   */
  it('agreement falls when the draws describe different outfits', () => {
    const same = aggregateDraws([[d('coat')], [d('coat')], [d('coat')]]);
    const scattered = aggregateDraws([[d('coat')], [d('hat')], [d('boots')]]);
    expect(same.agreement).toBe(1);
    expect(scattered.agreement).toBeCloseTo(1 / 3, 5);
  });

  it('a refused draw contributes nothing — the caller passes accepted draws only', () => {
    const a = aggregateDraws([]);
    expect(a).toEqual({ garments: [], acceptedDraws: 0, agreement: 0 });
  });

  // "named in 6 of 5" is not a number anybody can read.
  it('one vote per draw, even if a draw names the same garment twice', () => {
    const a = aggregateDraws([[d('shirt'), d('casual shirt')], [d('shirt')]]);
    expect(a.garments[0]?.support).toBe(2);
    expect(a.garments[0]?.support).toBeLessThanOrEqual(a.acceptedDraws);
  });
});

/**
 * A GARMENT THE MODEL NAMED ONCE IS NOT A GARMENT THE PRODUCTION BUYS.
 *
 * Two independent ways to be a maybe, landing in the same place: the model said
 * so, or the model did not agree with itself. The second is the one worth
 * having — until now a garment invented on one draw was costed at full rate
 * with nothing distinguishing it from a coat the script names outright.
 */
describe('majority support is what makes a garment committed', () => {
  const g5 = (item: string, support: number) => ({ item, support, draws: 5 });

  it.each([[5], [4], [3]])('named in %i of 5 is committed', (support) => {
    expect(isCommitted(g5('wool coat', support))).toBe(true);
  });

  it.each([[2], [1], [0]])('named in %i of 5 is a maybe', (support) => {
    expect(isCommitted(g5('wool coat', support))).toBe(false);
  });

  // Majority, not a tuned constant somebody could quietly move.
  it('an even split is not a majority', () => {
    expect(isCommitted({ item: 'wool coat', support: 2, draws: 4 })).toBe(false);
    expect(isCommitted({ item: 'wool coat', support: 3, draws: 4 })).toBe(true);
  });

  /*
   * The two rules are independent and either is enough. A garment all five
   * draws agree is CONDITIONAL is still conditional — unanimity about a maybe
   * does not make it a purchase.
   */
  it('an explicit conditional stays a maybe however many draws name it', () => {
    expect(isCommitted(g5('hat (if specified in any scene)', 5))).toBe(false);
  });
});

/**
 * A CEILING NOBODY HAS WATCHED STOP ANYTHING IS UNTESTED.
 *
 * `assertUnderCeiling` shipped with exactly one caller — the eval CLI — so on
 * the server path nothing checked spend while a run was going. `analyse.ts`
 * read the per-script ceiling AFTER the run and only set `job.error`, which is
 * a receipt rather than a guard; `runLooks` drew five times per costume, 175
 * calls on a feature, with nothing between them and the bill.
 *
 * A guard whose only caller is a test harness is a guard that does not exist.
 * These prove both fire.
 */
describe('the spend ceiling actually stops a run', () => {
  beforeEach(() => { resetUsage(); });
  afterEach(() => { resetUsage(); });

  it('a look run passes under its ceiling and throws over it', () => {
    const start = currentUsage().usd;
    expect(() => assertLookRunUnderCeiling(start, 0.01)).not.toThrow();

    // Absurdly low ceiling, and one call's worth of real spend.
    recordUsage({ inputTokens: 1000, outputTokens: 100, usd: 0.02 });
    expect(() => assertLookRunUnderCeiling(start, 0.01)).toThrow(LookCostCeiling);
  });

  /*
   * THE MESSAGE CARRIES THE FIGURE. "It stopped" without "it had spent $x"
   * sends somebody to the logs for a number the error already had, and the
   * route answers 409 with exactly these two fields.
   */
  it('the refusal says what was spent and what the ceiling was', () => {
    const start = currentUsage().usd;
    recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.5 });
    try {
      assertLookRunUnderCeiling(start, 0.01);
      throw new Error('the ceiling did not fire');
    } catch (error) {
      if (!(error instanceof LookCostCeiling)) throw error;
      expect(error.spentUsd).toBeCloseTo(0.5, 6);
      expect(error.ceilingUsd).toBe(0.01);
    }
  });

  /*
   * ONLY THIS RUN'S SPEND COUNTS. The accumulator is process-wide, so a guard
   * reading it absolutely would abort a fresh run because an EARLIER one had
   * already spent — the ceiling would fire once and then permanently.
   */
  it('measures the delta, so an earlier run does not condemn a later one', () => {
    recordUsage({ inputTokens: 0, outputTokens: 0, usd: 5 });
    const start = currentUsage().usd;
    expect(() => assertLookRunUnderCeiling(start, 0.01)).not.toThrow();
  });

  /*
   * THE PER-SCRIPT CEILING SPANS RUNS. What a script has already spent is
   * charged against this run's allowance, so the second run on an expensive
   * script is bounded by the same number as the first — the case a UI creates
   * and a CLI does not.
   */
  it('the script ceiling counts what earlier runs already spent', () => {
    const start = currentUsage().usd;
    expect(() => assertScriptUnderCeiling(start, 0.09, 0.10)).not.toThrow();
    recordUsage({ inputTokens: 0, outputTokens: 0, usd: 0.02 });
    expect(() => assertScriptUnderCeiling(start, 0.09, 0.10)).toThrow(ScriptCostCeiling);
  });

  /*
   * THE CEILING SCALES WITH THE WORK. A flat figure either blocks a legitimately
   * larger script or sits so far above a normal run that it stops being a guard
   * — which DEFAULT_MAX_COST_USD was briefly doing at $0.25, about thirty runs.
   */
  it('the derived ceiling grows with the number of costumes', () => {
    expect(lookRunCeiling(70)).toBeCloseTo(lookRunCeiling(35) * 2, 10);
  });

  // Measured: 175 calls cost $0.0225, so a 35-costume run sits well under.
  it('a measured run passes its own derived ceiling with room, but not much', () => {
    const ceiling = lookRunCeiling(35);
    expect(ceiling).toBeGreaterThan(0.0225);
    expect(ceiling).toBeLessThan(0.0225 * 4);
  });
});
