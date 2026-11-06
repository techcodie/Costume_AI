/**
 * Shapes and helpers for the budget plan (migration 0092).
 *
 * Every type mirrors `apps/api/src/routes/budget-plan.ts`. The page formats and
 * draws what the API computed; it does not add anything up itself, so the
 * totals on screen are the totals the API stands behind.
 */
export type Category = 'material' | 'tailoring' | 'sourcing' | 'overhead';

export interface PlanLine {
  id: string;
  changeKey: string;
  category: Category;
  description: string;
  supplier: string | null;
  quantity: number;
  unit: string;
  unitRateMinor: number;
  totalMinor: number;
  currency: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlanCostume {
  costumeId: string;
  changeKey: string;
  character: string;
  sceneCount: number;
  startsIn: string | null;
  tier: string | null;
  rateCardEstimateMinor: number | null;
  lines: PlanLine[];
  plannedMinor: number | null;
}

export interface PlanView {
  scriptId: string;
  kind: 'estimate';
  scope: 'script';
  categories: Category[];
  units: string[];
  plan: {
    currency: string;
    wastageBps: number;
    contingencyBps: number;
    taxBps: number;
    lockedAt: string | null;
    lockedBy: string | null;
    updatedAt: string;
  } | null;
  rateCard: {
    version: number;
    currency: string;
    source: 'user' | 'seed';
    totalBudgetMinor: number | null;
    estimateStatus: string;
  } | null;
  costumes: PlanCostume[];
  orphanLines: PlanLine[];
  totals: {
    currency: string | null;
    byCategory: Record<Category, number>;
    subtotal: number;
    wastage: number;
    contingency: number;
    tax: number;
    total: number;
    costumesTotal: number;
    costumesPlanned: number;
    unplannedEstimateMinor: number | null;
    costumesUnpriced: number;
    costumesUnplanned: number;
    projectedMinor: number | null;
    allocatedMinor: number | null;
    remainingMinor: number | null;
  };
  invoiced: { kind: 'actual'; minor: number; rows: number };
}

export const CATEGORY_LABEL: Record<Category, string> = {
  material: 'Materials',
  tailoring: 'Tailoring',
  sourcing: 'Sourcing & rental',
  overhead: 'Overhead',
};

/** What each category is for, in a line. Shown where a category is chosen. */
export const CATEGORY_HINT: Record<Category, string> = {
  material: 'Fabric, thread, lining, trims',
  tailoring: 'Stitching, alterations, embroidery work',
  sourcing: 'Bought ready-made, rented, or from stock',
  overhead: 'Courier, fittings travel, dyeing, cleaning',
};

export const UNIT_LABEL: Record<string, string> = {
  m: 'metre', pc: 'piece', set: 'set', pair: 'pair', lot: 'lot', day: 'day', hr: 'hour',
};

/** The unit a new line of each category most often uses. A starting point only. */
export const DEFAULT_UNIT: Record<Category, string> = {
  material: 'm', tailoring: 'pc', sourcing: 'pc', overhead: 'lot',
};

/** Minor units as money a person reads: ₹1,20,000 or ₹1,200.50. */
export function money(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

/**
 * What a person typed for an amount, in minor units. Accepts "1200", "1,200.5"
 * and "₹ 1,200.50"; returns null for blank and NaN for anything else, so the
 * caller can tell "nothing typed" from "typed something wrong".
 */
export function parseMajor(text: string): number | null {
  const cleaned = text.replace(/[₹$€£,\s]/g, '').replace(/^(INR|USD|EUR|GBP|AED)/i, '');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

/** Minor units back to what a person would type, with no thousands separators. */
export function toMajorInput(minor: number): string {
  const whole = Math.floor(minor / 100);
  const part = minor % 100;
  return part === 0 ? String(whole) : `${whole}.${String(part).padStart(2, '0')}`;
}

/** 500 basis points as "5". */
export function percentOf(bps: number): string {
  return String(bps / 100);
}

/** "5.5" as 550 basis points; NaN for anything that is not 0–50 with two decimals at most. */
export function bpsFromPercent(text: string): number {
  const t = text.trim();
  if (t === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return Number.NaN;
  const bps = Math.round(Number(t) * 100);
  return bps > 5000 ? Number.NaN : bps;
}
