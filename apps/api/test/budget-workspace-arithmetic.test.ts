/**
 * THE BUDGET WORKSPACE'S GROUP CUT, OFFERED AND APPLIED — pure, no database.
 *
 * His "Cut group / background sets by 10%" offers a saving and Apply writes the new set count. The offer
 * must be what Apply then saves, to the paisa. It used to be a per-set average × the sets cut, while the
 * price rounds each category at the tier separately: on awkward rates the two differed by a paisa (264 of
 * the cases this sweep tries, measured against the old formula on 4 December 2026).
 */
import { describe, expect, it } from 'vitest';

import { groupCut, priceCostume, PRICE_TIERS, type WsCostumeInput, type WsGarment, type WsInputs } from '../src/budget/workspace.js';

const settings = (tier: (typeof PRICE_TIERS)[number]): WsInputs['settings'] => ({
  priceTier: tier, savingsGoalBps: null, startMonth: null, months: null, phaseBps: [],
  alloc: { costumes: null, team: null, misc: null, buffers: null },
  overrun: { status: null, approvedMinor: null, approver: null, reason: null },
});

describe('groupCut: the saving offered is the saving applied', () => {
  it('to the paisa, on rates that do not divide evenly, at every tier and set count', () => {
    let compared = 0;
    for (const tier of PRICE_TIERS) {
      for (const material of [333, 1001, 777, 2_699_999]) {
        for (let sets = 2; sets <= 60; sets += 1) {
          const garment: WsGarment = { id: 'g', name: 'Kit', kind: 'Outer', currency: 'INR', materialMinor: material, tailoringMinor: material + 7,
            sourcingMinor: 13, overheadMinor: 3, pieces: 1, position: 0 };
          const costume: WsCostumeInput = { id: 'b:x', kind: 'added', changeKey: null, budgetCostumeId: 'x', character: 'SOLDIERS', label: null,
            startsIn: null, sceneKeys: [], garmentId: 'g', quantity: sets, lines: [], tierEstimateMinor: null };
          const garments = new Map([[garment.id, garment]]);
          const now = priceCostume(costume, garments, 'INR', tier);
          const [cut] = groupCut({ characters: [{ name: 'SOLDIERS', standing: 'group' }], costumes: [costume], garments: [garment],
            currency: 'INR', settings: settings(tier) }, { [costume.id]: now });
          if (cut === undefined) throw new Error(`a ${sets}-set group priced from its garment was offered no cut`);
          const applied = now.totalMinor - priceCostume({ ...costume, quantity: cut.to }, garments, 'INR', tier).totalMinor;
          expect(cut.savingMinor, `${tier}, ${material} paise, ${sets} sets → ${cut.to}`).toBe(applied);
          compared += 1;
        }
      }
    }
    // Not vacuous: every combination produced a cut to compare.
    expect(compared).toBe(PRICE_TIERS.length * 4 * 59);
  });

  it('cuts a tenth rounded, at least one set, never all', () => {
    const garment: WsGarment = { id: 'g', name: 'Kit', kind: 'Outer', currency: 'INR', materialMinor: 1000, tailoringMinor: 0, sourcingMinor: 0,
      overheadMinor: 0, pieces: 1, position: 0 };
    const to = (sets: number): number | undefined => {
      const c: WsCostumeInput = { id: 'b:x', kind: 'added', changeKey: null, budgetCostumeId: 'x', character: 'SOLDIERS', label: null,
        startsIn: null, sceneKeys: [], garmentId: 'g', quantity: sets, lines: [], tierEstimateMinor: null };
      const p = priceCostume(c, new Map([['g', garment]]), 'INR', 'standard');
      return groupCut({ characters: [{ name: 'SOLDIERS', standing: 'group' }], costumes: [c], garments: [garment], currency: 'INR',
        settings: settings('standard') }, { 'b:x': p })[0]?.to;
    };
    expect([to(2), to(5), to(15), to(40)]).toEqual([1, 4, 13, 36]);
    // One set is never cut to none.
    expect(to(1)).toBeUndefined();
  });
});
