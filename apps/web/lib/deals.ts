/**
 * SIR'S 7 DECEMBER LEADS, WISH LIST AND MOU — the pure helpers their pages share. No React.
 *
 * Money arrives from the API in minor units (paise) with its currency and is only ever formatted here, never added
 * up: every total a page shows is the API's, computed from the stored rows. A typed amount is read here exactly or
 * refused — "1,50,000" is one lakh fifty thousand rupees; "1.5 lakh" or "about 2L" is not a number, and saying so
 * is better than guessing one.
 */
import { rupees } from './people';

export interface Money { currency: string; minor: number }

/** "₹4,50,000", or "₹4,50,000 + USD 1,200" when a board holds more than one currency; null for none. */
export function moneyLine(totals: readonly Money[]): string | null {
  if (totals.length === 0) return null;
  return totals.map((t) => rupees(t.minor, t.currency) ?? '').join(' + ');
}

/**
 * Rupees as a person types them — "45000", "4,50,000", "₹ 1,200.50" — into paise, or null when it is not an
 * amount. Whole rupees and up to two decimal places; never negative; never a word like "lakh".
 */
export function paiseOf(typed: string): number | null {
  const t = typed.replace(/[₹,\s]/g, '').replace(/^INR/i, '');
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(t);
  if (m === null) return null;
  const whole = Number(m[1]);
  const frac = Number((m[2] ?? '').padEnd(2, '0'));
  const minor = whole * 100 + frac;
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Paise back into what a person would type: "450000" or "1200.50". */
export function typedOf(minor: number | null): string {
  if (minor === null) return '';
  const whole = Math.floor(minor / 100);
  const frac = minor % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

/** His four columns, in his order; lost sits under the board. */
export const LEAD_STAGES = ['new', 'contacted', 'quoted', 'won'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number] | 'lost';
export const STAGE_LABEL: Readonly<Record<LeadStage, string>> = { new: 'New', contacted: 'Contacted', quoted: 'Quoted', won: 'Won', lost: 'Lost' };

/** The column before and after a stage on his board; lost has neither (it is reopened to New). */
export function neighbours(stage: LeadStage): { back: LeadStage | null; next: LeadStage | null } {
  if (stage === 'lost') return { back: null, next: null };
  const i = LEAD_STAGES.indexOf(stage);
  return { back: i > 0 ? LEAD_STAGES[i - 1] ?? null : null, next: i < LEAD_STAGES.length - 1 ? LEAD_STAGES[i + 1] ?? null : null };
}

/** "1 lead" / "3 leads", for a count the API gave. */
export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
