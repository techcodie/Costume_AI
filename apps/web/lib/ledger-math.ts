/**
 * SIR'S BILLING ARITHMETIC, FOR THE LIVE PREVIEW (7 December "Billing & Expenses").
 *
 * The same sums as apps/api/src/ledger-math.ts, in whole paise, so the total a
 * person watches while typing is the total the server stores and adds up.
 * Both are pinned to the same worked examples (unit/ledger-math.test.ts here,
 * apps/api/test/ledger-math.test.ts there). Everything the page SHOWS after a
 * save comes from the server; this is only the editor's preview.
 *
 * Plus his formatters: inr() (two decimals, Indian grouping), fd() (08 Dec
 * 2026) and words() ("Rupees … Only"), and his inPeriod() for the lists.
 */

export type DocType = 'invoice' | 'quote' | 'credit' | 'purchase' | 'debit';
export type GstMode = 'intra' | 'inter' | 'none';
export type Period = 'month' | 'last' | 'quarter' | 'fy' | 'all';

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

const ymd = (y: number, m: number, d: number): string => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** His inPeriod(), on calendar days. `today` is the server's. */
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

/** His inr(): "₹2,96,518.00" — two decimals, Indian grouping. Another currency is written with its own sign. */
export function money(minor: number, currency = 'INR', decimals: 0 | 2 = 2): string {
  const major = Math.round(minor) / 100;
  if (currency === 'INR') {
    const s = Math.abs(major).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: 2 });
    return `${major < 0 ? '-' : ''}₹${s}`;
  }
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: 2 }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}

/** A figure kept per currency, as one line: "₹2,96,518.00", or "₹… · $…" when more than one. Nothing recorded is ₹0.00 — a true sum of nothing. */
export function moneyOf(m: Record<string, number>, home = 'INR', decimals: 0 | 2 = 2): string {
  const keys = Object.keys(m).filter((k) => m[k] !== 0).sort((a, b) => (a === home ? -1 : b === home ? 1 : a.localeCompare(b)));
  if (keys.length === 0) return money(0, home, decimals);
  return keys.map((k) => money(m[k] ?? 0, k, decimals)).join(' · ');
}

/** Whether a per-currency figure is above zero anywhere (his `.red` on an overdue tile). */
export const anyAbove = (m: Record<string, number>): boolean => Object.values(m).some((v) => v > 0);

/** His fd(): "08 Dec 2026"; "—" for no day. */
export function fd(day: string | null): string {
  if (day === null || day === '') return '—';
  const d = new Date(`${day}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const W = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TN = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const w2 = (n: number): string => (n < 20 ? W[n] ?? '' : `${TN[Math.floor(n / 10)] ?? ''}${n % 10 ? ` ${W[n % 10] ?? ''}` : ''}`);
const w3 = (n: number): string => (n > 99 ? `${W[Math.floor(n / 100)] ?? ''} Hundred${n % 100 ? ` ${w2(n % 100)}` : ''}` : w2(n));

/** His words(): the grand total in Indian words, "Rupees One Lakh Fifty Thousand Six Hundred Sixty Two Only". */
export function words(minor: number): string {
  const v = Math.abs(minor);
  const rupees = Math.floor(v / 100);
  const paise = v % 100;
  if (rupees === 0 && paise === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(rupees / 1e7);
  const lakh = Math.floor((rupees % 1e7) / 1e5);
  const thousand = Math.floor((rupees % 1e5) / 1e3);
  const rest = rupees % 1e3;
  if (crore) parts.push(`${w3(crore)} Crore`);
  if (lakh) parts.push(`${w2(lakh)} Lakh`);
  if (thousand) parts.push(`${w2(thousand)} Thousand`);
  if (rest) parts.push(w3(rest));
  let s = `Rupees ${parts.join(' ') || 'Zero'}`;
  if (paise) s += ` and ${w2(paise)} Paise`;
  return `${s} Only`;
}

/** Rupees typed in a form ("1,200.50") to paise; NaN when it is not a number. Empty is 0. */
export function toMinor(typed: string): number {
  const t = typed.trim().replace(/,/g, '');
  if (t === '') return 0;
  if (!/^[0-9]+(\.[0-9]{0,2})?$/.test(t)) return Number.NaN;
  return Math.round(Number(t) * 100);
}

/** A number typed in a form; null when empty, NaN when not a number. */
export function toNumber(typed: string): number | null {
  const t = typed.trim().replace(/,/g, '');
  if (t === '') return null;
  if (!/^-?[0-9]+(\.[0-9]+)?$/.test(t)) return Number.NaN;
  return Number(t);
}

/** Paise to the rupees a form shows ("780" for 78000, "95.5" for 9550). */
export const toRupees = (minor: number | null): string => (minor === null ? '' : String(Math.round(minor) / 100));
