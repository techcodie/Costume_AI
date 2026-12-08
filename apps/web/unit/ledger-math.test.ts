/**
 * THE LIVE PREVIEW'S ARITHMETIC — the same worked examples as the API's
 * (apps/api/test/ledger-math.test.ts), so what a person watches while typing
 * is what the server stores. The first two are documents from sir's own
 * 7 December Sales list, whose totals he printed: ₹1,50,662.00 and ₹58,410.00.
 */
import { describe, expect, it } from 'vitest';

import { inPeriod, money, moneyOf, toMinor, totals, words } from '../lib/ledger-math';

describe('the preview’s totals agree with the server’s', () => {
  it('his first tax invoice', () => {
    const t = totals({ gstMode: 'intra', roundOff: true, shipMinor: 0, discountMinor: 0, lines: [
      { quantity: 12, rateMinor: 950000, discountPct: 0, taxPct: 18 },
      { quantity: 12, rateMinor: 120000, discountPct: 5, taxPct: 18 },
    ] });
    expect([t.subMinor, t.taxMinor, t.cgstMinor, t.sgstMinor, t.roundMinor, t.grandMinor]).toEqual([12768000, 2298240, 1149120, 1149120, -40, 15066200]);
    expect(money(t.grandMinor)).toBe('₹1,50,662.00');
    expect(words(t.grandMinor)).toBe('Rupees One Lakh Fifty Thousand Six Hundred Sixty Two Only');
  });

  it('his third, another state', () => {
    const t = totals({ gstMode: 'inter', roundOff: true, shipMinor: 0, discountMinor: 0, lines: [
      { quantity: 14, rateMinor: 250000, discountPct: 10, taxPct: 18 },
      { quantity: 1, rateMinor: 1800000, discountPct: 0, taxPct: 18 },
    ] });
    expect([t.subMinor, t.igstMinor, t.grandMinor]).toEqual([4950000, 891000, 5841000]);
    expect(money(t.grandMinor)).toBe('₹58,410.00');
  });

  it('the odd paisa goes to SGST; a line with no rate given has no tax; charges and discount before rounding', () => {
    const odd = totals({ gstMode: 'intra', roundOff: false, shipMinor: 0, discountMinor: 0, lines: [{ quantity: 1, rateMinor: 101, discountPct: 0, taxPct: 5 }] });
    expect([odd.cgstMinor, odd.sgstMinor]).toEqual([2, 3]);
    const t = totals({ gstMode: 'intra', roundOff: false, shipMinor: 500, discountMinor: 200, lines: [{ quantity: 1, rateMinor: 10000, discountPct: 0, taxPct: null }] });
    expect([t.taxMinor, t.grandMinor]).toEqual([0, 10300]);
    expect(words(10350)).toBe('Rupees One Hundred Three and Fifty Paise Only');
  });
});

describe('periods and money', () => {
  it('his inPeriod() matches the server’s', () => {
    const today = '2026-12-08';
    expect(inPeriod('2026-11-30', 'last', today)).toBe(true);
    expect(inPeriod('2026-09-30', 'quarter', today)).toBe(false);
    expect(inPeriod('2026-04-01', 'fy', today)).toBe(true);
    expect(inPeriod('2026-12-09', 'fy', today)).toBe(false);
    expect(inPeriod('2027-01-15', 'last', '2027-02-03')).toBe(true);
  });

  it('a figure per currency is one line, and a sum of nothing is ₹0.00', () => {
    expect(moneyOf({})).toBe('₹0.00');
    expect(moneyOf({ INR: 29651800 })).toBe('₹2,96,518.00');
    expect(moneyOf({ USD: 3000, INR: 100 })).toBe('₹1.00 · $30.00');
  });

  it('rupees typed are paise; anything else is refused, not guessed', () => {
    expect(toMinor('1,200.50')).toBe(120050);
    expect(toMinor('')).toBe(0);
    expect(Number.isNaN(toMinor('12a'))).toBe(true);
    expect(Number.isNaN(toMinor('1.234'))).toBe(true);
  });
});
