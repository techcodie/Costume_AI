/**
 * The budget workspace's money arithmetic is exact past 2^53 (budget/workspace.ts `mulDiv`) — pure, no database.
 *
 * Paise × basis points × basis points passes 2^53 on an ordinary film budget, and a double then rounds the product
 * before it is divided: the paisa can come out wrong. Below 2^53 the helper must agree EXACTLY with the double
 * arithmetic it replaced, so no figure that was right moves.
 */
import { describe, expect, it } from 'vitest';

import { computeWorkspace, mulDiv, teamCost, type WsInputs, type WsTeam } from '../src/budget/workspace.js';

const exactRound = (factors: number[], d: number): bigint => {
  const p = factors.reduce((n, f) => n * BigInt(f), 1n);
  // Round half up on the exact rational p / d (d > 0): floor((2p + d) / 2d).
  const num = 2n * p + BigInt(d);
  const den = 2n * BigInt(d);
  return num % den !== 0n && num < 0n ? num / den - 1n : num / den;
};

describe('money past 2^53 is exact; money below it is unchanged', () => {
  it('₹10 crore grossed up by 10% contingency and 18% tax: the double was a paisa short, the helper is not', () => {
    const minor = 10_000_000_250; // ₹10,00,00,002.50
    const factors = [minor, 11_000, 11_800];
    // 10,000,000,250 × 1.298 = 12,980,000,324.5 → 12,980,000,325.
    expect(exactRound(factors, 1e8)).toBe(12_980_000_325n);
    expect(Math.round((minor * 11_000 * 11_800) / 1e8), 'the old double arithmetic, kept here as the reason').toBe(12_980_000_324);
    expect(mulDiv(factors, 100_000_000)).toBe(12_980_000_325);
  });

  it('agrees with Math.round / Math.floor of the double division wherever the product is below 2^53', () => {
    let compared = 0;
    for (let a = -2_000; a <= 2_000; a += 7) {
      for (const b of [0, 1, 99, 500, 1_000, 1_800, 5_000, 9_999, 10_000, 15_000]) {
        for (const d of [1, 3, 7, 100, 10_000, 100_000]) {
          // `+ 0` folds the double's -0 into 0: the same amount of money, which toEqual would otherwise tell apart.
          expect([a, b, d, 'round', mulDiv([a, b], d)]).toEqual([a, b, d, 'round', Math.round((a * b) / d) + 0]);
          expect([a, b, d, 'floor', mulDiv([a, b], d, 'floor')]).toEqual([a, b, d, 'floor', Math.floor((a * b) / d) + 0]);
          compared += 1;
        }
      }
    }
    // The sweep is the claim; an empty one would assert nothing.
    expect(compared).toBe(572 * 10 * 6);
  });

  it('a day-rate role is priced in whole tenths of a day, as 0145 keeps them', () => {
    const role: WsTeam = {
      id: 't1', role: 'Dresser', headCount: 3, pay: 'day', rateMinor: 250_000, days: 12.5, allocationBps: 5_000,
      fromMonth: 1, toMonth: 2, currency: 'INR', position: 0,
    };
    // ₹2,500 a day × 3 people × 50% × 12.5 days = ₹46,875.00.
    expect(teamCost(role)).toBe(4_687_500);
  });

  it('a factor that is not a whole number, or an amount no budget holds, is a broken invariant — thrown, not rounded', () => {
    expect(() => mulDiv([1.5, 2], 1)).toThrow(/not a whole number/);
    expect(() => mulDiv([Number.MAX_SAFE_INTEGER, 4], 1)).toThrow(/minor units/);
    expect(() => mulDiv([1, 1], 0)).toThrow(/divisor/);
  });

  it('the workspace total of a large budget carries the exact paisa', () => {
    const w: WsInputs = {
      currency: 'INR', targetMinor: null, paidMinor: 0,
      settings: {
        priceTier: null, savingsGoalBps: null, startMonth: null, months: null, phaseBps: [],
        alloc: { costumes: null, team: null, misc: null, buffers: null },
        overrun: { status: null, approvedMinor: null, approver: null, reason: null },
      },
      buffers: { wastageBps: 0, contingencyBps: 1_000, taxBps: 1_800 },
      costumes: [], garments: [], team: [], levers: [], characters: [], scenes: [],
      misc: [{ id: 'm1', month: 1, category: 'other', description: 'Wardrobe trailer', vendor: null, amountMinor: 10_000_000_250, currency: 'INR' }],
    };
    const out = computeWorkspace(w);
    // floor(10,000,000,250 × 10%) = 1,000,000,025; floor(11,000,000,275 × 18%) = 1,980,000,049.
    expect(out.totals.contingencyMinor).toBe(1_000_000_025);
    expect(out.totals.taxMinor).toBe(1_980_000_049);
    expect(out.totals.totalMinor).toBe(10_000_000_250 + 1_000_000_025 + 1_980_000_049);
  });
});
