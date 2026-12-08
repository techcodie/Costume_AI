/**
 * THE ARITHMETIC OF SIR'S BILLING & EXPENSES APP (7 December), in minor units.
 *
 * His `tot()`, `status()` and `kpis()` and his `inPeriod()`, worked in whole
 * paise so a total is the same number however it is added up:
 *
 *   line      = quantity × rate × (1 − discount%), rounded to the paisa
 *   tax       = line × the line's tax%, rounded to the paisa (none when the
 *               document's GST type is "No tax"; a line with no rate given has none)
 *   CGST/SGST = the tax split in two (the odd paisa to SGST), when intra-state
 *   IGST      = the tax, when inter-state
 *   grand     = subtotal − flat discount + tax + shipping, rounded to the
 *               rupee when "round off" is ticked (the difference is "Round off")
 *
 * The web app's live preview (apps/web/lib/ledger-math.ts) works the same
 * sums as the person types; both are pinned to the same worked examples by
 * their own unit tests. What is stored is the lines; every total is this.
 */

export type DocType = 'invoice' | 'quote' | 'credit' | 'purchase' | 'debit';
export type GstMode = 'intra' | 'inter' | 'none';
export type Period = 'month' | 'last' | 'quarter' | 'fy' | 'all';
export type PayStatus = 'draft' | 'sent' | 'partial' | 'paid' | 'overdue';

export const DOC_TYPES: readonly DocType[] = ['invoice', 'quote', 'credit', 'purchase', 'debit'];
export const PERIODS: readonly Period[] = ['month', 'last', 'quarter', 'fy', 'all'];

/** His TYPES: the name, the number's prefix, the side and the printed title. */
export const TYPES: Record<DocType, { name: string; prefix: string; side: 'sales' | 'purchases'; title: string }> = {
  invoice: { name: 'Tax Invoice', prefix: 'INV', side: 'sales', title: 'TAX INVOICE' },
  quote: { name: 'Quotation', prefix: 'QTN', side: 'sales', title: 'QUOTATION' },
  credit: { name: 'Credit Note', prefix: 'CN', side: 'sales', title: 'CREDIT NOTE' },
  purchase: { name: 'Purchase Invoice', prefix: 'PUR', side: 'purchases', title: 'PURCHASE INVOICE' },
  debit: { name: 'Debit Note', prefix: 'DN', side: 'purchases', title: 'DEBIT NOTE' },
};

export interface LineFigures { quantity: number; rateMinor: number; discountPct: number; taxPct: number | null }
export interface DocFigures { gstMode: GstMode; roundOff: boolean; shipMinor: number; discountMinor: number; lines: readonly LineFigures[] }
export interface Totals {
  lineMinor: number[]; subMinor: number; taxMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number;
  flatMinor: number; shipMinor: number; roundMinor: number; grandMinor: number;
}

export function lineAmount(l: LineFigures): number {
  return Math.round((l.quantity * l.rateMinor * (100 - l.discountPct)) / 100);
}

export function totals(d: DocFigures): Totals {
  const lineMinor = d.lines.map(lineAmount);
  const subMinor = lineMinor.reduce((n, x) => n + x, 0);
  const taxMinor = d.gstMode === 'none' ? 0
    : d.lines.reduce((n, l, i) => n + Math.round(((lineMinor[i] ?? 0) * (l.taxPct ?? 0)) / 100), 0);
  const cgstMinor = d.gstMode === 'intra' ? Math.floor(taxMinor / 2) : 0;
  const sgstMinor = d.gstMode === 'intra' ? taxMinor - cgstMinor : 0;
  const igstMinor = d.gstMode === 'inter' ? taxMinor : 0;
  const before = subMinor - d.discountMinor + taxMinor + d.shipMinor;
  const roundMinor = d.roundOff ? Math.round(before / 100) * 100 - before : 0;
  return { lineMinor, subMinor, taxMinor, cgstMinor, sgstMinor, igstMinor, flatMinor: d.discountMinor, shipMinor: d.shipMinor, roundMinor, grandMinor: before + roundMinor };
}

/** A credit or a debit note reduces what was sold or bought. */
export const signOf = (t: DocType): 1 | -1 => (t === 'credit' || t === 'debit' ? -1 : 1);

/**
 * His status(): a draft is a draft; a quotation, once saved and sent, is sent; a
 * balance within half a rupee is paid; past its due date (not a note) is overdue;
 * something paid is partial.
 */
export function payStatus(d: { type: DocType; status: 'draft' | 'sent'; dueOn: string | null; grandMinor: number; paidMinor: number }, today: string): PayStatus {
  if (d.status === 'draft') return 'draft';
  if (d.type === 'quote') return 'sent';
  if (d.grandMinor - d.paidMinor <= 50) return 'paid';
  if (d.dueOn !== null && d.dueOn < today && d.type !== 'credit' && d.type !== 'debit') return 'overdue';
  return d.paidMinor > 0 ? 'partial' : 'sent';
}

const ymd = (y: number, m: number, d: number): string => {
  const at = new Date(Date.UTC(y, m, d));
  return at.toISOString().slice(0, 10);
};

/** His inPeriod(), on calendar days: this month, last month, this quarter to today, this financial year (April) to today, or all. */
export function inPeriod(day: string, period: Period, today: string): boolean {
  if (period === 'all') return true;
  const ty = Number(today.slice(0, 4));
  const tm = Number(today.slice(5, 7)) - 1;
  if (period === 'month') return day.slice(0, 7) === today.slice(0, 7);
  if (period === 'last') return day.slice(0, 7) === ymd(ty, tm - 1, 1).slice(0, 7);
  if (period === 'quarter') return day >= ymd(ty, Math.floor(tm / 3) * 3, 1) && day <= today;
  const fy = tm >= 3 ? ty : ty - 1;
  return day >= ymd(fy, 3, 1) && day <= today;
}

/** Money is never added across currencies: every figure is per currency. */
export type Money = Record<string, number>;
const add = (m: Money, currency: string, minor: number): void => { if (minor !== 0) m[currency] = (m[currency] ?? 0) + minor; };

export interface KpiDoc {
  type: DocType; status: 'draft' | 'sent'; issuedOn: string; dueOn: string | null;
  currency: string; grandMinor: number; paidMinor: number;
}
export interface Kpis {
  totalSales: Money; totalPurchases: Money; receivables: Money; payables: Money; paid: Money;
  overdueInvoices: number; overdueReceivable: Money; overduePayable: Money; totalExpenses: Money; draftInvoices: number;
}

/** His kpis(), for one period: what was sold and bought, what is owed each way, what is late, and what was spent. */
export function kpis(docs: readonly KpiDoc[], expenses: readonly { spentOn: string; amountMinor: number; currency: string }[], period: Period, today: string): Kpis {
  const out: Kpis = {
    totalSales: {}, totalPurchases: {}, receivables: {}, payables: {}, paid: {},
    overdueInvoices: 0, overdueReceivable: {}, overduePayable: {}, totalExpenses: {}, draftInvoices: 0,
  };
  for (const d of docs) {
    if (d.status === 'draft') { out.draftInvoices += 1; continue; }
    if (!inPeriod(d.issuedOn, period, today)) continue;
    const side = TYPES[d.type].side;
    if (side === 'sales' && d.type === 'quote') continue;
    const sign = signOf(d.type);
    const balance = Math.max(0, d.grandMinor - d.paidMinor) * sign;
    const overdue = payStatus(d, today) === 'overdue';
    if (side === 'sales') {
      add(out.totalSales, d.currency, d.grandMinor * sign);
      add(out.receivables, d.currency, balance);
      if (sign > 0) add(out.paid, d.currency, d.paidMinor);
      if (overdue) add(out.overdueReceivable, d.currency, balance);
    } else {
      add(out.totalPurchases, d.currency, d.grandMinor * sign);
      add(out.payables, d.currency, balance);
      if (overdue) add(out.overduePayable, d.currency, balance);
    }
    if (overdue) out.overdueInvoices += 1;
  }
  for (const e of expenses) if (inPeriod(e.spentOn, period, today)) add(out.totalExpenses, e.currency, e.amountMinor);
  return out;
}

/** The next number in his series for a type: INV-2026-0007 after INV-2026-0006. Only numbers of that exact shape count. */
export function nextNumber(type: DocType, year: string, taken: readonly string[]): string {
  const prefix = `${TYPES[type].prefix}-${year}-`;
  let max = 0;
  for (const n of taken) {
    if (!n.startsWith(prefix)) continue;
    const tail = n.slice(prefix.length);
    if (/^[0-9]{1,6}$/.test(tail)) max = Math.max(max, Number(tail));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}
