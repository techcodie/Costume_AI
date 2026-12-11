import { describe, expect, it } from 'vitest';

import {
  addedWords, bpsOfPercent, creditRate, creditsDelta, creditsForCustom, estimateMonth, estimatePlans, estimatePrices, minorOfRupees, percentOfBps, rupeesInput, stillOwed,
  type Addon, type EstimatePlan, type EstimatePrices, type PayoutItem,
} from '../lib/payments';
import type { PlanCard, PlanLimits } from '../lib/plans';

/** The packs 0192 seeds, as the wallet reads them. */
const PACKS = [
  { priceMinor: 399900, credits: 500 },
  { priceMinor: 49900, credits: 50 },
  { priceMinor: 129900, credits: 150 },
];

describe('a custom top-up', () => {
  it('buys at the rate of the biggest pack it reaches, as the server charges', () => {
    expect(creditsForCustom(100000, PACKS)).toBe(100);
    expect(creditsForCustom(129900, PACKS)).toBe(150);
    expect(creditsForCustom(1000000, PACKS)).toBe(1250);
  });
  it('below the smallest pack, buys at the smallest pack’s rate; with no pack, buys nothing', () => {
    expect(creditsForCustom(20000, PACKS)).toBe(20);
    expect(creditsForCustom(100000, [])).toBe(0);
  });
});

describe('the commission, typed and shown', () => {
  it('reads a percentage to basis points, and refuses what is not one', () => {
    expect(['0', '10', '12.5', '12.5%', ' 7.25 ', '100'].map(bpsOfPercent)).toEqual([0, 1000, 1250, 1250, 725, 10000]);
    expect(['', 'ten', '-5', '100.01', '1.234', '1e2'].map(bpsOfPercent)).toEqual([null, null, null, null, null, null]);
  });
  it('shows basis points as the percentage an administrator typed', () => {
    expect([0, 1000, 1250, 725].map(percentOfBps)).toEqual(['0%', '10%', '12.5%', '7.25%']);
  });
});

describe('a price, typed in rupees', () => {
  it('is whole paise, with or without the rupee sign and commas', () => {
    expect(['1499', '1,499', '₹1,499', '1499.50', '14,990'].map(minorOfRupees)).toEqual([149900, 149900, 149900, 149950, 1499000]);
    expect(['', 'free', '-1', '1.999', '12 34'].map(minorOfRupees)).toEqual([null, null, null, null, null]);
  });
  it('round-trips through the form’s input', () => {
    for (const minor of [149900, 149950, 1499000]) expect(minorOfRupees(rupeesInput(minor))).toBe(minor);
  });
});

describe('what is still owed on a payment', () => {
  const item = (over: Partial<PayoutItem>): PayoutItem => ({
    id: 'i', ref: null, kind: 'rental', paidAt: '2026-12-01T00:00:00Z', paymentId: null, title: null, amountMinor: 0,
    payeeOrgId: null, payee: null, payeeEmail: null, payerOrgId: 'o', payer: null, grossMinor: 0, commissionBps: 0,
    commissionMinor: 0, owedMinor: 0, paidOutMinor: 0, depositMinor: 0, depositReturnedMinor: 0, payouts: [], ...over,
  });
  it('is the earnings less what was paid out, and the deposit less what went back', () => {
    expect(stillOwed(item({ owedMinor: 405000, paidOutMinor: 100000, depositMinor: 50000, depositReturnedMinor: 0 }))).toEqual({ earningMinor: 305000, depositMinor: 50000 });
  });
  it('is never below zero', () => {
    expect(stillOwed(item({ owedMinor: 100, paidOutMinor: 200, depositMinor: 0, depositReturnedMinor: 0 }))).toEqual({ earningMinor: 0, depositMinor: 0 });
  });
});

describe('a wallet entry', () => {
  it('reads as the design writes it', () => {
    expect([150, -5, 1000].map(creditsDelta)).toEqual(['+150', '-5', '+1,000']);
  });
});

/*
 * SIR'S "Estimate your month" (10 December file): PLN, SEAT = 299, GBP = 149/10,
 * rate(c) = c >= 500 ? 3999/500 : c >= 150 ? 1299/150 : 499/50, 5 credits an
 * image. Every expected figure below is worked by hand from his formula
 * t = m + xs*SEAT + xc*rate(xc) + xg*GBP, rounded to the rupee.
 */
const SIR_PLANS: EstimatePlan[] = [
  { key: 'starter', name: 'Starter', monthlyMinor: 0, seats: 1, credits: 20, storageGb: 5 },
  { key: 'plus', name: 'Studio', monthlyMinor: 149900, seats: 5, credits: 150, storageGb: 20 },
  { key: 'platinum', name: 'Production House', monthlyMinor: 799900, seats: 25, credits: 1000, storageGb: 200 },
];
const SIR_PRICES: EstimatePrices = { seatMinor: 29900, gbMinor: 14900 / 10, packs: PACKS };
const totals = (images: number, seats: number, gb: number): (number | null)[] => estimateMonth(SIR_PLANS, SIR_PRICES, { images, seats, gb }, 5).lines.map((l) => l.totalMinor);

describe('a credit’s price for a top-up', () => {
  it('is the rate of the biggest pack reached, else the smallest pack’s: sir’s rate()', () => {
    expect([1, 50, 149, 150, 499, 500, 2000].map((c) => creditRate(c, PACKS))).toEqual([998, 998, 998, 866, 866, 799.8, 799.8]);
    expect(creditRate(10, [])).toBeNull();
  });
});

describe('sir’s Estimate your month', () => {
  it('his opening sliders (40 images, 5 seats, 15 GB): Studio is the best fit at ₹1,998, adding 50 credits', () => {
    // Starter: 4 seats ₹1,196 + 180 credits at 1299/150 ₹1,558.80 + 10 GB ₹149 = ₹2,903.80, so ₹2,904.
    // Studio: ₹1,499 + 50 credits at 499/50 = ₹499, so ₹1,998. Production House covers it all: ₹7,999.
    const e = estimateMonth(SIR_PLANS, SIR_PRICES, { images: 40, seats: 5, gb: 15 }, 5);
    expect(e.credits).toBe(200);
    expect(e.lines.map((l) => l.totalMinor)).toEqual([290400, 199800, 799900]);
    expect(e.best?.plan.key).toBe('plus');
    expect(e.best).toMatchObject({ extraSeats: 0, extraCredits: 50, extraGb: 0, creditsMinor: 49900 });
    expect(e.lines[0]).toMatchObject({ extraSeats: 4, seatsMinor: 119600, extraCredits: 180, creditsMinor: 155900, extraGb: 10, gbMinor: 14900 });
  });

  it('nothing past Starter: Starter covers it, at nothing', () => {
    const e = estimateMonth(SIR_PLANS, SIR_PRICES, { images: 0, seats: 1, gb: 1 }, 5);
    expect(e.lines.map((l) => l.totalMinor)).toEqual([0, 149900, 799900]);
    expect(e.best).toMatchObject({ plan: { key: 'starter' }, extraSeats: 0, extraCredits: 0, extraGb: 0, totalMinor: 0 });
  });

  it('a whole production house’s month: Production House is cheapest', () => {
    // 200 images = 1,000 credits. Starter: 24 seats ₹7,176 + 980 credits at 3999/500 ₹7,838.04 + 195 GB ₹2,905.50 = ₹17,919.54.
    // Studio: ₹1,499 + 20 seats ₹5,980 + 850 credits ₹6,798.30 + 180 GB ₹2,682 = ₹16,959.30.
    expect(totals(200, 25, 200)).toEqual([1792000, 1695900, 799900]);
    expect(estimateMonth(SIR_PLANS, SIR_PRICES, { images: 200, seats: 25, gb: 200 }, 5).best?.plan.key).toBe('platinum');
  });

  it('crosses the pack rates where sir’s rate() does: 150 and 500 extra credits', () => {
    // 34 images = 170 credits: Starter needs 150 more at 1299/150 = ₹1,299; Studio 20 more at 499/50 = ₹199.60, so ₹1,698.60.
    expect(totals(34, 1, 5)).toEqual([129900, 169900, 799900]);
    // 104 images = 520 credits: Starter needs 500 at 3999/500 = ₹3,999; Studio 370 at 1299/150 = ₹3,204.20, so ₹4,703.20.
    expect(totals(104, 1, 5)).toEqual([399900, 470300, 799900]);
  });

  it('on a tie the first plan wins, as his reduce keeps the first', () => {
    const twins: EstimatePlan[] = [
      { key: 'a', name: 'A', monthlyMinor: 100000, seats: 5, credits: 100, storageGb: 10 },
      { key: 'b', name: 'B', monthlyMinor: 100000, seats: 5, credits: 100, storageGb: 10 },
    ];
    expect(estimateMonth(twins, SIR_PRICES, { images: 1, seats: 1, gb: 1 }, 5).best?.plan.key).toBe('a');
  });

  it('a plan with no seat limit adds no seats; an extra not on offer leaves that plan unpriced and never the best fit', () => {
    const open: EstimatePlan = { key: 'gold', name: 'Gold', monthlyMinor: 299900, seats: null, credits: 2500, storageGb: 20 };
    expect(estimateMonth([open], SIR_PRICES, { images: 10, seats: 30, gb: 1 }, 5).lines[0]).toMatchObject({ extraSeats: 0, totalMinor: 299900 });
    const noSeats = estimateMonth(SIR_PLANS, { ...SIR_PRICES, seatMinor: null }, { images: 0, seats: 5, gb: 1 }, 5);
    expect(noSeats.lines.map((l) => l.totalMinor)).toEqual([null, 149900, 799900]);
    expect(noSeats.best?.plan.key).toBe('plus');
  });
});

describe('the estimate’s inputs, from the catalogue', () => {
  const limits = (seats: number | null, credits: number, storageGb: number): PlanLimits => ({ storageGb, generations: credits / 5, credits, scripts: null, productions: null, seats });
  const card = (key: PlanCard['key'], name: string, monthlyMinor: number, offered: boolean, l: PlanLimits): PlanCard => ({
    key, name, badge: null, offered, monthlyMinor, yearlyMinor: monthlyMinor * 10, monthlyWithGstMinor: 0, yearlyWithGstMinor: 0, priceInr: monthlyMinor / 100, withGstMinor: 0, limits: l, colour: '#000',
  });
  const extra = (key: string, kind: Addon['kind'], monthlyMinor: number, storageGb: number | null): Addon => ({
    key, kind, name: key, description: null, storageGb, badge: null, monthlyMinor, yearlyMinor: monthlyMinor * 10, monthlyWithGstMinor: 0, yearlyWithGstMinor: 0,
  });

  it('compares Starter, free, then the plans on offer, cheapest first; Gold, not offered, is left out', () => {
    const plans = estimatePlans({
      starter: { key: 'starter', name: 'Starter', limits: { ...limits(1, 20, 5), productions: 2 }, colour: '#000' },
      plans: [card('platinum', 'Production House', 799900, true, limits(25, 1000, 200)), card('gold', 'Gold', 299900, false, limits(null, 2500, 20)), card('plus', 'Studio', 149900, true, limits(5, 150, 20))],
    });
    expect(plans).toEqual(SIR_PLANS);
  });

  it('prices a seat at the designer seat, and a GB at the smallest storage add-on’s rate', () => {
    const prices = estimatePrices({
      addons: [extra('storage_50', 'addon', 59900, 50), extra('storage_10', 'addon', 14900, 10), extra('storage_200', 'addon', 199900, 200)],
      seats: [extra('viewer_seat', 'viewer', 9900, null), extra('designer_seat', 'seat', 29900, null)],
    }, PACKS);
    expect(prices).toEqual(SIR_PRICES);
    expect(estimatePrices({ addons: [], seats: [] }, [])).toEqual({ seatMinor: null, gbMinor: null, packs: [] });
  });

  it('a running add-on says what it adds', () => {
    expect([{ storageGb: 50, seats: 0, viewers: 0 }, { storageGb: 0, seats: 1, viewers: 0 }, { storageGb: 0, seats: 0, viewers: 2 }].map(addedWords))
      .toEqual(['+50 GB', '+1 designer seat', '+2 viewer seats']);
  });
});
