/**
 * SIR'S INVENTORY SHEET (7 December), the page's pure half.
 *
 * The rows are the stored catalogue (/api/catalogue, 0176). This file reads
 * them the way his sheet does: a cell by its column, his computed Price, his
 * "below MOQ", his four KPIs and his grouped views — every figure from the
 * rows, never typed. Rows are keyed by their id; a column by its key.
 */
import { money } from './ledger-math';

export type ColumnKind = 't' | 'n' | 'g' | 'c';
export interface SheetColumn { key: string; label: string; kind: ColumnKind; width: number }
export interface Product {
  id: string; position: number; category: string | null; name: string | null; brand: string | null; sku: string | null;
  hsn: string | null; quantity: number | null; unit: string | null; sizes: string | null; color: string | null;
  supplier: string | null; location: string | null; moq: number | null; rateMinor: number | null; currency: string;
  gstRate: number | null; description: string | null; extra: Record<string, string | number>;
  images: { view: string; fileId: string }[];
}
export interface SheetRead {
  sheet: { locked: boolean; lockedAt: string | null; lockedBy: string | null };
  columns: SheetColumn[]; products: Product[]; currency: string; canWrite: boolean; suppliers: string[];
}

/** The API's field for each of his column keys. */
export const KEY_FIELD = {
  cat: 'category', name: 'name', brand: 'brand', sku: 'sku', hsn: 'hsn', qty: 'quantity', sizes: 'sizes', color: 'color',
  supplier: 'supplier', loc: 'location', moq: 'moq', pb: 'rateMinor', gst: 'gstRate',
} as const;
export type BuiltinKey = keyof typeof KEY_FIELD;
export const isBuiltin = (key: string): key is BuiltinKey => key in KEY_FIELD;
export const isCustom = (key: string): boolean => /^x_[0-9a-f]{8}$/.test(key);

/** His GST select's slabs. Offered, never chosen for anybody. */
export const GST_SLABS = [0, 5, 12, 18, 28] as const;

/** A cell as the sheet holds it: text, a number (Price before GST in rupees), or null. */
export function cell(p: Product, key: string): string | number | null {
  if (isBuiltin(key)) {
    const field = KEY_FIELD[key];
    const v = p[field];
    if (key === 'pb') return p.rateMinor === null ? null : p.rateMinor / 100;
    return v === undefined ? null : v;
  }
  const v = p.extra[key];
  return v === undefined ? null : v;
}

const has = (layout: readonly SheetColumn[], key: string): boolean => layout.some((c) => c.key === key);

/** His price(): price before GST × (1 + GST%), in paise — only while both columns are on the sheet and both cells are filled. */
export function priceMinor(p: Product, layout: readonly SheetColumn[]): number | null {
  if (!has(layout, 'pb') || !has(layout, 'gst')) return null;
  if (p.rateMinor === null || p.gstRate === null) return null;
  return Math.round(p.rateMinor * (1 + p.gstRate / 100));
}

/** His low(): fewer on hand than the minimum order quantity. A product nobody counts is never low. */
export function low(p: Product): boolean {
  return p.quantity !== null && p.moq !== null && p.quantity < p.moq;
}

export interface Stats { n: number; units: number; value: Record<string, number>; below: number }

/** His stats(): products, units in stock, stock value before GST (per currency), below MOQ. */
export function stats(rows: readonly Product[]): Stats {
  const out: Stats = { n: rows.length, units: 0, value: {}, below: 0 };
  for (const r of rows) {
    out.units += r.quantity ?? 0;
    const v = Math.round((r.quantity ?? 0) * (r.rateMinor ?? 0));
    if (v !== 0) out.value[r.currency] = (out.value[r.currency] ?? 0) + v;
    if (low(r)) out.below += 1;
  }
  out.units = Math.round(out.units * 1000) / 1000;
  return out;
}

/** His visible(): the category filter, the stock filter and the search across every column's text. */
export function visible(rows: readonly Product[], layout: readonly SheetColumn[], q: string, category: string, stock: 'all' | 'low' | 'ok'): Product[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => {
    if (category !== '' && r.category !== category) return false;
    if (stock === 'low' && !low(r)) return false;
    if (stock === 'ok' && low(r)) return false;
    if (needle !== '') {
      const text = layout.map((c) => cell(r, c.key)).filter((v) => v !== null).join(' ').toLowerCase();
      if (!text.includes(needle)) return false;
    }
    return true;
  });
}

export type GroupKey = 'loc' | 'supplier' | 'brand' | 'cat' | 'name';
export const GROUPS: Record<GroupKey, { label: string; title: string }> = {
  loc: { label: 'Location / admin', title: 'Inventory by Admin' },
  supplier: { label: 'Supplier', title: 'Inventory by Supplier' },
  brand: { label: 'Brand', title: 'Brand-wise Inventory' },
  cat: { label: 'Category', title: 'Category-wise Inventory' },
  name: { label: 'Product', title: 'Product-wise Inventory' },
};

/** His summary(): rows grouped by one column ("Unassigned" for an empty cell), largest stock value first. */
export function groups(rows: readonly Product[], key: GroupKey): { key: string; rows: Product[]; stats: Stats }[] {
  const by = new Map<string, Product[]>();
  for (const r of rows) {
    const v = cell(r, key);
    const k = v === null || v === '' ? 'Unassigned' : String(v);
    const list = by.get(k) ?? [];
    list.push(r);
    by.set(k, list);
  }
  const total = (s: Stats): number => Object.values(s.value).reduce((a, b) => a + b, 0);
  return [...by.entries()].map(([k, list]) => ({ key: k, rows: list, stats: stats(list) }))
    .sort((a, b) => total(b.stats) - total(a.stats) || a.key.localeCompare(b.key));
}

/** Units as his sheet prints them: Indian grouping, no needless decimals. */
export const units = (n: number): string => n.toLocaleString('en-IN', { maximumFractionDigits: 3 });

/** His inr() on the Inventory page: no decimals unless there are paise. */
export const inr0 = (minor: number, currency = 'INR'): string => money(minor, currency, 0);

/** The rows of his Excel export: every column in the sheet's order, his Price computed, Price before GST in rupees. */
export function exportRows(layout: readonly SheetColumn[], rows: readonly Product[]): (string | number | null)[][] {
  return rows.map((r) => layout.map((c) => {
    if (c.kind === 'c') { const p = priceMinor(r, layout); return p === null ? null : p / 100; }
    return cell(r, c.key);
  }));
}
