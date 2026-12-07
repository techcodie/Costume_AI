/**
 * SIR'S BILLING ARITHMETIC, PINNED TO WORKED EXAMPLES.
 *
 * The first two are documents from his own 7 December screenshot of the Sales
 * list, whose totals he printed: ₹1,50,662.00 and ₹58,410.00. The web app's
 * live preview (apps/web/lib/ledger-math.ts) is pinned to the same examples
 * by its own unit test, so the figure a person watches while typing is the
 * figure the server stores and totals.
 */
import { describe, expect, it } from 'vitest';

import { inPeriod, kpis, nextNumber, payStatus, totals } from '../src/ledger-math.js';

describe('a document’s totals', () => {
  it('his first tax invoice: 12 looks at ₹9,500 and 12 pieces of embroidery at ₹1,200 less 5%, 18%, same state, rounded', () => {
    const t = totals({ gstMode: 'intra', roundOff: true, shipMinor: 0, discountMinor: 0, lines: [
      { quantity: 12, rateMinor: 950000, discountPct: 0, taxPct: 18 },
      { quantity: 12, rateMinor: 120000, discountPct: 5, taxPct: 18 },
    ] });
    expect(t.lineMinor).toEqual([11400000, 1368000]);
    expect(t.subMinor).toBe(12768000);
    expect(t.taxMinor).toBe(2298240);
    expect([t.cgstMinor, t.sgstMinor, t.igstMinor]).toEqual([1149120, 1149120, 0]);
    expect(t.roundMinor).toBe(-40);
    expect(t.grandMinor).toBe(15066200);
  });

  it('his third: 14 days of rental less 10% and the fittings, 18%, another state', () => {
    const t = totals({ gstMode: 'inter', roundOff: true, shipMinor: 0, discountMinor: 0, lines: [
      { quantity: 14, rateMinor: 250000, discountPct: 10, taxPct: 18 },
      { quantity: 1, rateMinor: 1800000, discountPct: 0, taxPct: 18 },
    ] });
    expect([t.subMinor, t.taxMinor, t.igstMinor, t.cgstMinor]).toEqual([4950000, 891000, 891000, 0]);
    expect(t.grandMinor).toBe(5841000);
  });

  it('the odd paisa of a split goes to SGST; No tax is no tax; a line with no rate given has none', () => {
    const odd = totals({ gstMode: 'intra', roundOff: false, shipMinor: 0, discountMinor: 0, lines: [{ quantity: 1, rateMinor: 101, discountPct: 0, taxPct: 5 }] });
    expect([odd.taxMinor, odd.cgstMinor, odd.sgstMinor]).toEqual([5, 2, 3]);
    const none = totals({ gstMode: 'none', roundOff: false, shipMinor: 0, discountMinor: 0, lines: [{ quantity: 2, rateMinor: 5000, discountPct: 0, taxPct: 18 }] });
    expect([none.taxMinor, none.grandMinor]).toEqual([0, 10000]);
    const unset = totals({ gstMode: 'intra', roundOff: false, shipMinor: 0, discountMinor: 0, lines: [{ quantity: 2, rateMinor: 5000, discountPct: 0, taxPct: null }] });
    expect(unset.taxMinor).toBe(0);
  });

  it('shipping is added and the flat discount taken off, before rounding', () => {
    const t = totals({ gstMode: 'none', roundOff: false, shipMinor: 500, discountMinor: 200, lines: [{ quantity: 1, rateMinor: 10000, discountPct: 0, taxPct: null }] });
    expect([t.subMinor, t.flatMinor, t.shipMinor, t.roundMinor, t.grandMinor]).toEqual([10000, 200, 500, 0, 10300]);
  });
});

describe('status, periods and the next number', () => {
  const today = '2026-12-08';
  it('his status(): draft, sent quotation, paid within half a rupee, overdue (not a note), partial, sent', () => {
    const d = { dueOn: '2026-12-01', grandMinor: 10000 };
    expect(payStatus({ ...d, type: 'invoice', status: 'draft', paidMinor: 0 }, today)).toBe('draft');
    expect(payStatus({ ...d, type: 'quote', status: 'sent', paidMinor: 0 }, today)).toBe('sent');
    expect(payStatus({ ...d, type: 'invoice', status: 'sent', paidMinor: 9950 }, today)).toBe('paid');
    expect(payStatus({ ...d, type: 'invoice', status: 'sent', paidMinor: 0 }, today)).toBe('overdue');
    expect(payStatus({ ...d, type: 'credit', status: 'sent', paidMinor: 0 }, today)).toBe('sent');
    expect(payStatus({ ...d, dueOn: '2026-12-31', type: 'invoice', status: 'sent', paidMinor: 10 }, today)).toBe('partial');
  });

  it('his inPeriod(): month, last month, quarter and financial year to today', () => {
    expect(inPeriod('2026-12-01', 'month', today)).toBe(true);
    expect(inPeriod('2026-11-30', 'month', today)).toBe(false);
    expect(inPeriod('2026-11-30', 'last', today)).toBe(true);
    expect(inPeriod('2026-10-01', 'quarter', today)).toBe(true);
    expect(inPeriod('2026-09-30', 'quarter', today)).toBe(false);
    expect(inPeriod('2026-04-01', 'fy', today)).toBe(true);
    expect(inPeriod('2026-03-31', 'fy', today)).toBe(false);
    expect(inPeriod('2026-12-09', 'fy', today)).toBe(false);
    expect(inPeriod('2027-01-15', 'last', '2027-02-03')).toBe(true);
    expect(inPeriod('2026-01-15', 'last', '2027-02-03')).toBe(false);
    expect(inPeriod('2026-04-02', 'fy', '2027-02-03')).toBe(true);
  });

  it('his Overview: a credit note reduces sales, a quotation is not a sale, a draft is counted in any period', () => {
    const k = kpis([
      { type: 'invoice', status: 'sent', issuedOn: '2026-12-01', dueOn: '2026-12-05', currency: 'INR', grandMinor: 100000, paidMinor: 20000 },
      { type: 'credit', status: 'sent', issuedOn: '2026-12-02', dueOn: null, currency: 'INR', grandMinor: 10000, paidMinor: 0 },
      { type: 'quote', status: 'sent', issuedOn: '2026-12-02', dueOn: null, currency: 'INR', grandMinor: 999999, paidMinor: 0 },
      { type: 'purchase', status: 'sent', issuedOn: '2026-12-03', dueOn: '2027-01-03', currency: 'INR', grandMinor: 50000, paidMinor: 0 },
      { type: 'invoice', status: 'draft', issuedOn: '2020-01-01', dueOn: null, currency: 'INR', grandMinor: 777, paidMinor: 0 },
      { type: 'invoice', status: 'sent', issuedOn: '2026-12-04', dueOn: null, currency: 'USD', grandMinor: 3000, paidMinor: 0 },
    ], [{ spentOn: '2026-12-06', amountMinor: 120000, currency: 'INR' }, { spentOn: '2025-01-01', amountMinor: 5, currency: 'INR' }], 'month', today);
    expect(k.totalSales).toEqual({ INR: 90000, USD: 3000 });
    expect(k.receivables).toEqual({ INR: 70000, USD: 3000 });
    expect(k.paid).toEqual({ INR: 20000 });
    expect(k.totalPurchases).toEqual({ INR: 50000 });
    expect(k.payables).toEqual({ INR: 50000 });
    expect(k.overdueInvoices).toBe(1);
    expect(k.overdueReceivable).toEqual({ INR: 80000 });
    expect(k.totalExpenses).toEqual({ INR: 120000 });
    expect(k.draftInvoices).toBe(1);
  });

  it('the next number follows his series and ignores a number of another shape', () => {
    expect(nextNumber('invoice', '2026', [])).toBe('INV-2026-0001');
    expect(nextNumber('invoice', '2026', ['INV-2026-0006', 'INV-2026-0002', 'INV-2025-0099', 'custom-12'])).toBe('INV-2026-0007');
    expect(nextNumber('debit', '2026', ['DN-2026-0005'])).toBe('DN-2026-0006');
  });
});
