/**
 * The costume model and the arithmetic, without a database.
 *
 * The number that matters here is the REUSE FACTOR. A model that produces one
 * costume per scene has not modelled reuse at all, and the failure is silent —
 * it produces a bigger, entirely plausible budget.
 */
import { describe, expect, it } from 'vitest';

import { deriveCostumes, type Garment } from '../src/budget/costumes.js';
import { estimateBudget, type RateCard } from '../src/budget/estimate.js';
import { aggregateDraws, isCommitted } from '../src/budget/aggregate.js';
import { refusalDetail } from '../src/budget/service.js';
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
    expect(costumes[0]?.sceneKeys).toHaveLength(5);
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
    expect(costumes[0]?.sceneKeys).toEqual(['s1', 's2', 's3']);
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
  design: { simple: 100, standard: 200, complex: 300, specialist: 400 },
  fabricPerGarment: 50, tailoringPerGarment: 70, rentalPerGarment: 30,
  bufferBps: 1000, totalBudget: 100000, source: 'user',
};

describe('the arithmetic', () => {
  const costumes = deriveCostumes([
    scene({ id: 's1', garments: [g('WYN', 'coat', { complexity: 'complex', sourcing: 'make' })] }),
    scene({ id: 's2', garments: [g('WYN', 'coat', { complexity: 'complex', sourcing: 'make' })] }),
  ]);

  it('is a chain somebody can check line by line', () => {
    const result = estimateBudget(costumes, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    const c = result.costumes[0];
    expect(c?.lines).toEqual([
      { label: 'design (complex)', garments: 1, rate: 300, amount: 300 },
      { label: 'fabric', garments: 1, rate: 50, amount: 50 },
      { label: 'tailoring', garments: 1, rate: 70, amount: 70 },
    ]);
    expect(c?.subtotal).toBe(420);
    expect(c?.buffer).toBe(42);
    expect(c?.total).toBe(462);
  });

  it('names itself an ESTIMATE in the data, not just in a caption', () => {
    const result = estimateBudget(costumes, RATES);
    expect(result.kind).toBe('estimate');
  });

  it('records the rate card version, so a rate change cannot rewrite it silently', () => {
    const result = estimateBudget(costumes, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.rateCardVersion).toBe(3);
  });

  /*
   * A seeded card produces plausible figures nobody entered. That is tolerable
   * only while every surface showing the money can say whose it is, so the
   * provenance travels with the estimate rather than being looked up beside it.
   */
  it('carries WHOSE figures produced it', () => {
    const user = estimateBudget(costumes, RATES);
    const seeded = estimateBudget(costumes, { ...RATES, source: 'seed' as const });
    if (user.status !== 'ok' || seeded.status !== 'ok') throw new Error('expected ok');
    expect(user.rateCardSource).toBe('user');
    expect(seeded.rateCardSource).toBe('seed');
  });

  /*
   * A per-scene column that does not add up to the header is the first thing a
   * producer notices and the last thing they forgive.
   */
  it('allocations sum EXACTLY to the total, remainder and all', () => {
    const four = deriveCostumes([1, 2, 3, 4].map((i) =>
      scene({ id: `s${i}`, garments: [g('WYN', 'coat', { complexity: 'complex', sourcing: 'make' })] })));
    const result = estimateBudget(four, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    // 462 over four scenes is 115.5 — the case that loses money to rounding
    // if the remainder is dropped. Asserted so the test cannot pass on an
    // evenly-divisible total, which is the version that proves nothing.
    expect(result.total % 4, 'pick a total that does NOT divide evenly').not.toBe(0);
    const summed = result.perScene.reduce((s, p) => s + p.amount, 0);
    expect(summed).toBe(result.total);
    expect(result.perScene).toHaveLength(4);
  });

  it('every per-scene figure is labelled an ALLOCATION, never a price', () => {
    const result = estimateBudget(costumes, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.perScene.every((p) => p.kind === 'allocation')).toBe(true);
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
    expect(costumes[0]?.sceneKeys).toEqual(['s1', 's2']);
    expect(costumes[1]?.sceneKeys).toEqual(['s3', 's4']);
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
describe('a costume with no garments is NOT COSTED', () => {
  const described = deriveCostumes([
    scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
  ]);
  const undescribed = deriveCostumes([
    scene({ id: 's2', cues: ['COLM'], garments: [] }),
  ]);

  it('is excluded from the total, not costed at zero', () => {
    const result = estimateBudget([...described, ...undescribed], RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.costumes).toHaveLength(1);
    expect(result.costumesCosted).toBe(1);
    expect(result.notCosted.map((n) => n.character)).toEqual(['COLM']);
    expect(result.notCosted[0]?.reason).toBe('not_described');
  });

  // The distinction that makes the total honest: 1 costed of 2, not 2 of 2.
  it('the total covers fewer costumes than exist, and says so', () => {
    const result = estimateBudget([...described, ...undescribed], RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.costumesCosted + result.notCosted.length).toBe(2);
  });

  it('contributes no per-scene allocation either', () => {
    const result = estimateBudget([...described, ...undescribed], RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.perScene.map((p) => p.sceneKey)).toEqual(['s1']);
    expect(result.perScene.reduce((s, p) => s + p.amount, 0)).toBe(result.total);
  });

  /*
   * The exact regression. Both halves of a split are undescribed, so the total
   * must NOT stay the same while claiming to cover the same ground — it must
   * lose the costume it can no longer describe.
   */
  it('splitting a described costume leaves BOTH halves uncosted, visibly', () => {
    const whole = deriveCostumes([
      scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
      scene({ id: 's2', cues: ['WYN'], garments: [g('WYN', 'coat')] }),
    ]);
    expect(whole).toHaveLength(1);

    // After a user split the sub-spans carry no look, hence no garments.
    const halves = whole.flatMap((c) => c.sceneKeys.map((key) => ({
      ...c, id: `c:WYN:${key}`, sceneKeys: [key], garments: [],
    })));
    const result = estimateBudget(halves, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.costumesCosted, 'an undescribed half was costed').toBe(0);
    expect(result.notCosted).toHaveLength(2);
    expect(result.notCosted.every((n) => n.reason === 'not_described')).toBe(true);
  });

  it('a refused look is named as refused, not as undescribed', () => {
    const result = estimateBudget(described, RATES, [
      { costumeId: 'c:X:1', character: 'X', sceneCount: 3, reason: 'look_invalid', detail: null },
    ]);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.notCosted.map((n) => n.reason)).toEqual(['look_invalid']);
  });

  /*
   * "Nobody has asked yet" is the whole reason, so there is nothing to add. A
   * detail invented here would be filler occupying the slot where a real
   * refusal's words belong.
   */
  it('an undescribed costume carries no detail — the reason IS the detail', () => {
    const result = estimateBudget(undescribed, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.notCosted[0]?.detail).toBeNull();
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
describe('contingent garments leave the committed total', () => {
  const mixed = deriveCostumes([
    scene({
      id: 's1',
      cues: ['WYN'],
      garments: [
        g('WYN', 'wool coat'),
        { ...g('WYN', 'hat (if specified in any scene)'), contingent: true },
      ],
    }),
  ]);

  it('the total covers the committed garment only', () => {
    const result = estimateBudget(mixed, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    const only = estimateBudget(
      deriveCostumes([scene({ id: 's1', cues: ['WYN'], garments: [g('WYN', 'wool coat')] })]),
      RATES,
    );
    if (only.status !== 'ok') throw new Error('expected ok');
    expect(result.total).toBe(only.total);
    expect(result.costumes[0]?.garmentCount).toBe(1);
  });

  // Not dropped. A director needs the bill if every "if worn" turns out to be.
  it('the conditional one is costed, and reported separately', () => {
    const result = estimateBudget(mixed, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.contingent.garments).toBe(1);
    expect(result.contingent.total).toBeGreaterThan(0);
    expect(result.contingent.total).toBe(result.costumes[0]?.contingent.total);
  });

  it('the allocation follows the committed total, not the possible one', () => {
    const result = estimateBudget(mixed, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.perScene.reduce((s, p) => s + p.amount, 0)).toBe(result.total);
  });

  /*
   * THE HOLE THIS FEATURE OPENED, CLOSED IN THE SAME COMMIT.
   *
   * A costume whose every garment is conditional still HAS garments, so it
   * passed the not-described test, costed to zero, and sat in the total
   * contributing nothing — which reads as free. Exactly the bug the
   * `not_described` case exists to prevent, arrived by a new route.
   */
  it('a costume made entirely of conditionals is NOT COSTED, not costed at zero', () => {
    const allMaybe = deriveCostumes([
      scene({
        id: 's1',
        cues: ['COLM'],
        garments: [{ ...g('COLM', 'coat (if worn outside)'), contingent: true }],
      }),
    ]);
    const result = estimateBudget(allMaybe, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.costumesCosted).toBe(0);
    expect(result.notCosted[0]?.reason).toBe('all_contingent');
    expect(result.notCosted[0]?.detail).not.toBeNull();
  });

  it('and is distinguished from one nobody has described at all', () => {
    const undescribed = deriveCostumes([scene({ id: 's9', cues: ['COLM'], garments: [] })]);
    const result = estimateBudget(undescribed, RATES);
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.notCosted[0]?.reason).toBe('not_described');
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
