import { describe, expect, it } from 'vitest';

import { bpsOfPercent, creditsDelta, creditsForCustom, minorOfRupees, percentOfBps, rupeesInput, stillOwed, type PayoutItem } from '../lib/payments';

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
