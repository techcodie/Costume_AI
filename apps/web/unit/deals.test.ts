/**
 * THE LEADS, WISH LIST AND MOU PAGES' PURE HELPERS (lib/deals.ts): money is formatted, never added up, and a typed
 * amount is read exactly or refused.
 */
import { describe, expect, it } from 'vitest';

import { moneyLine, neighbours, paiseOf, plural, priceWords, typedOf } from '../lib/deals';

describe('paiseOf', () => {
  it('reads rupees as a person types them, into paise', () => {
    expect(paiseOf('45000')).toBe(4_500_000);
    expect(paiseOf('4,50,000')).toBe(45_000_000);
    expect(paiseOf('₹ 1,200.50')).toBe(120_050);
    expect(paiseOf('1200.5')).toBe(120_050);
    expect(paiseOf('INR 99')).toBe(9_900);
    expect(paiseOf('0')).toBe(0);
  });
  it('refuses what is not an amount rather than guessing one', () => {
    for (const t of ['', '  ', '1.5 lakh', 'about 2L', '-500', '12.345', 'twelve', '1e5', '₹']) expect(paiseOf(t), t).toBeNull();
  });
  it('round-trips through what the form shows', () => {
    for (const minor of [0, 100, 4_500_000, 120_050, 120_005]) expect(paiseOf(typedOf(minor))).toBe(minor);
    expect(typedOf(null)).toBe('');
  });
});

describe('moneyLine', () => {
  it('formats the API’s totals, one per currency, and says nothing when there are none', () => {
    expect(moneyLine([{ currency: 'INR', minor: 45_000_000 }])).toBe('₹4,50,000');
    expect(moneyLine([{ currency: 'INR', minor: 100 }, { currency: 'USD', minor: 120_000 }])).toBe('₹1 + USD 1,200');
    expect(moneyLine([])).toBeNull();
  });
});

describe('neighbours', () => {
  it('are his columns either side; lost has none', () => {
    expect(neighbours('new')).toEqual({ back: null, next: 'contacted' });
    expect(neighbours('quoted')).toEqual({ back: 'contacted', next: 'won' });
    expect(neighbours('won')).toEqual({ back: 'quoted', next: null });
    expect(neighbours('lost')).toEqual({ back: null, next: null });
  });
  it('plural says one or many', () => {
    expect(plural(1, 'lead', 'leads')).toBe('1 lead');
    expect(plural(0, 'lead', 'leads')).toBe('0 leads');
  });
});

describe('priceWords', () => {
  it('says what a price is for, and says no price rather than nought', () => {
    expect(priceWords({ kind: 'each', minor: 1_250_000, currency: 'INR', words: null })).toBe('₹12,500');
    expect(priceWords({ kind: 'from', minor: 229_000, currency: 'INR', words: null })).toBe('from ₹2,290 a piece');
    expect(priceWords({ kind: 'per_day', minor: 80_000, currency: 'INR', words: null })).toBe('₹800 a day');
    expect(priceWords({ kind: 'each', minor: 0, currency: 'INR', words: null })).toBe('Free');
    expect(priceWords({ kind: 'none', minor: null, currency: null, words: '₹2,500 a day, negotiable' })).toBe('No price · pay ₹2,500 a day, negotiable');
    expect(priceWords({ kind: 'none', minor: null, currency: null, words: null })).toBe('No price');
    expect(priceWords({ kind: 'each', minor: 120_000, currency: 'USD', words: null })).toBe('USD 1,200');
  });
});
