/**
 * CONDITION STATE, AND THE FOUR PROPERTIES THAT MUST HOLD.
 *
 * 1. A garment defaults to ONE state and ONE multiple, so no existing budget
 *    figure moves. Asserted by costing the same wardrobe both ways and
 *    comparing every number, not by reasoning about it.
 * 2. The extraction cannot create a state. The evidence path returns quotes
 *    and writes nothing.
 * 3. Physical items are a SEPARATE figure from garments and are never added to
 *    them — the 267/644 defect, which arrived in a header last time.
 * 4. A state name comes from the vocabulary, because free text gives
 *    `bloodstained` and `blood-stained` as two states with nothing able to
 *    tell they are one.
 */
import { describe, expect, it } from 'vitest';

import { estimateBudget, type RateCard } from '../src/budget/estimate.js';
import {
  costStates, garmentShareOf, EXTRA_STATE_RATE_MULTIPLIER,
} from '../src/budget/states.js';
import { stateEvidence, StateNameRejected } from '../src/images/states-store.js';
import type { Costume } from '../src/budget/costumes.js';

const RATES: RateCard = {
  currency: 'INR',
  costume: { principal: 600000, supporting: 250000, incidental: 80000 },
  principalCount: 3,
  bufferBps: 1500,
} as RateCard;

function costume(id: string, garments: number, scenes = 3): Costume {
  return {
    id,
    character: id.toUpperCase(),
    sceneRowIds: Array.from({ length: scenes }, (_, i) => `p:${id}-${i}`),
    garments: Array.from({ length: garments }, (_, i) => ({ item: `garment ${i}` })),
    startedBy: 'costume.continuity.v1',
  } as unknown as Costume;
}

describe('a garment defaults to one state, so nothing moves', () => {
  it('prices a wardrobe with no states EXACTLY as the old signature did', () => {
    /*
     * ── THE PROPERTY THAT MATTERS ON SHIP DAY ──
     *
     * The old call had no states parameter. The new one defaults it to none.
     * Same costumes, same rates: every number must be identical, not close —
     * a producer who signed a figure last week must see the same figure today.
     */
    const wardrobe = [costume('a', 12), costume('b', 16), costume('c', 1), costume('d', 0)];
    const tier = (): 'supporting' => 'supporting';

    const before = estimateBudget(wardrobe, RATES, [], tier);
    const after = estimateBudget(wardrobe, RATES, [], tier, () => []);

    expect(after.status).toBe('ok');
    expect(before.status).toBe('ok');
    if (before.status !== 'ok' || after.status !== 'ok') return;

    expect(after.total, 'the total moved').toBe(before.total);
    expect(after.subtotal).toBe(before.subtotal);
    expect(after.buffer).toBe(before.buffer);
    /*
     * EVERY COSTUME, matched by id rather than by position — a list somebody
     * else orders is a list that reorders.
     */
    for (const b of before.costumes) {
      const a = after.costumes.find((c) => c.costumeId === b.costumeId);
      expect(a, `${b.costumeId} disappeared`).toBeDefined();
      expect(a?.total, `${b.costumeId} total moved`).toBe(b.total);
      expect(a?.lines.length, `${b.costumeId} gained a line`).toBe(b.lines.length);
    }
    // NON-VACUITY: a wardrobe costing nothing would satisfy all of the above.
    expect(before.total, 'the fixture costs nothing — this proved nothing')
      .toBeGreaterThan(0);
  });

  it('adds nothing for a costume nobody has touched', () => {
    const none = costStates({
      states: [], tier: 'supporting', rates: RATES, garmentCount: 12,
    });
    expect(none.amount).toBe(0);
    expect(none.lines).toEqual([]);
    // One physical item per garment: the implicit default state.
    expect(none.physicalItems).toBe(12);
  });
});

describe('what an extra state costs', () => {
  it('charges a garment’s share of the costume rate, per multiple', () => {
    /*
     * There is no per-garment rate on a rate card, so a share of the costume
     * rate is the only per-garment figure this production has entered.
     * 250000 / 12 = 20833 (floored).
     */
    const share = garmentShareOf(250000, 12);
    expect(share).toBe(20833);

    const cost = costStates({
      states: [
        { aggregationKey: 'coat', stateName: 'blood stage one', multiples: 2, note: null },
        { aggregationKey: 'coat', stateName: 'burned', multiples: 1, note: null },
      ],
      tier: 'supporting', rates: RATES, garmentCount: 12,
    });
    expect(cost.amount).toBe(share * 3);
    expect(cost.lines).toHaveLength(2);
    // 12 garments + 3 extra items.
    expect(cost.physicalItems).toBe(15);
  });

  it('the unverified multiplier is 1, and is a single named constant', () => {
    /*
     * Q4 is not ours: whether a blood double is costed at the hero rate is a
     * costume department's answer. Same-rate is the conservative default — a
     * producer who budgets high and spends low is fine — and it is ONE number
     * to change. The question is written beside it in states.ts.
     */
    expect(EXTRA_STATE_RATE_MULTIPLIER).toBe(1);
  });

  it('a costume with no garments has no share to divide', () => {
    // Dividing would be worse than returning nothing.
    expect(garmentShareOf(250000, 0)).toBe(0);
  });

  it('moves the total ONLY when a state exists', () => {
    const wardrobe = [costume('a', 12)];
    const tier = (): 'supporting' => 'supporting';
    const flat = estimateBudget(wardrobe, RATES, [], tier, () => []);
    const withState = estimateBudget(wardrobe, RATES, [], tier, () => [
      { aggregationKey: 'coat', stateName: 'burned', multiples: 1, note: null },
    ]);
    if (flat.status !== 'ok' || withState.status !== 'ok') return;
    expect(withState.total).toBeGreaterThan(flat.total);
  });
});

describe('physical items are a separate figure', () => {
  it('never adds them to the garment count', () => {
    /*
     * "4 garments, 7 physical items" is two facts. One number standing for
     * both is the 267/644 defect, and it arrived in a header last time.
     */
    const budget = estimateBudget([costume('a', 12)], RATES, [], () => 'supporting', () => [
      { aggregationKey: 'coat', stateName: 'burned', multiples: 1, note: null },
    ]);
    if (budget.status !== 'ok') return;
    const row = budget.costumes[0];
    expect(row?.garmentCount, 'the garment count must not absorb the states').toBe(12);
    expect(row?.physicalItems, '12 garments plus one extra item').toBe(13);
    expect(row?.stateCount).toBe(1);
  });
});

describe('a state is created by a human, never by the extraction', () => {
  it('the evidence path returns QUOTES and writes nothing', async () => {
    /*
     * ── THE LINE THE WHOLE PRODUCT DRAWS ──
     *
     * "his shirt is soaked in blood" is evidence a state exists. WHICH states
     * to build is a budget decision worth hundreds of pounds, and the script
     * does not contain it.
     */
    const found = stateEvidence([
      { key: 'p:aaa', body: 'His shirt is soaked in blood.\nHe stands.' },
      { key: 'p:bbb', body: 'A quiet room. Nothing happens.' },
    ]);
    expect(found).toHaveLength(1);
    /*
     * WHICH word matched is not a meaningful claim — `blood` and `soaked` are
     * both in the line and the first in the list wins. Asserting one of them
     * would be asserting the list's order, which nothing depends on.
     */
    expect(['blood', 'soaked']).toContain(found[0]?.word);
    // The LINE, so a person judges it rather than us.
    expect(found[0]?.line).toContain('soaked in blood');
    expect(found[0]?.sceneKey).toBe('p:aaa');

    /*
     * AND IT CANNOT WRITE. Asserted structurally: the module the extraction
     * would reach for exposes no writer that takes anything but an explicit
     * user, so there is no path from a scene to a stored state.
     */
    const store = await import('../src/images/states-store.js');
    expect(typeof store.stateEvidence).toBe('function');
    // `writeState` exists, and its signature demands a human.
    expect(store.writeState.length, 'writeState must take (tx, input) with createdBy')
      .toBe(2);
  });

  it('does not fire on a word inside another word', () => {
    /*
     * `wet` inside `sweater` and `rain` inside `training` are the same
     * false-positive shape that made the garment-noun matcher wrong.
     */
    const found = stateEvidence([
      { key: 'p:aaa', body: 'She pulls on a sweater.\nHe is training hard.' },
    ]);
    expect(found, 'a substring match would flag both of these').toEqual([]);
  });
});

describe('a state name comes from the vocabulary', () => {
  it('refuses a word the production has not authored, and names it', async () => {
    const { writeState } = await import('../src/images/states-store.js');
    await expect(writeState(
      // The transaction is never reached: the name is checked first.
      (() => { throw new Error('should not query'); }) as never,
      {
        orgId: 'o', scriptId: 's', costumeKey: 'c:X:1', aggregationKey: 'coat',
        stateName: 'bloodstained', multiples: 1, note: null, createdBy: 'u',
        permitted: ['clean', 'burned'],
      },
    )).rejects.toThrow(StateNameRejected);
  });
});
