/**
 * PLANS & PRICING (preview36's `renderPricing` and `.plan-chip`), as the API
 * states them — Update 5, Prompt 11 (D14).
 *
 * The prices and limits live in one place, the API's billing/plans.ts, and
 * reach the page through GET /v1/billing/plans. What a studio holds is
 * counted by the API from its rows (GET /v1/usage). This file only shapes
 * those answers for the page: no price, limit or count is written here.
 *
 * No React here.
 */

export interface PlanLimits { storageGb: number; generations: number; scripts: number; productions: number }

export interface PlanCard {
  key: 'plus' | 'gold' | 'platinum';
  name: string;
  priceInr: number;
  withGstMinor: number;
  limits: PlanLimits;
  colour: string;
}

export interface Payments { offered: boolean; why: string | null }

export interface PlansAnswer { plans: PlanCard[]; gstPercent: number; trialDays: number; payments: Payments }

export interface UsageAnswer {
  plan: { key: string; name: string; colour: string };
  status: 'trialing' | 'active' | 'past_due' | 'cancelled' | 'read_only';
  readOnly: boolean;
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  scheduledPlan: { key: string; name: string } | null;
  paying: boolean;
  limits: PlanLimits & { storageBytes: number };
  usage: { storageBytes: number; generations: number; scripts: number; productions: number; periodStart: string; periodEnd: string };
  banner: { tone: 'info' | 'warn' | 'stop'; text: string } | null;
  payments: Payments;
}

/** A size in bytes, as a person reads it. */
export function sizeLine(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** Storage used in GB, as preview36's meter writes it ("0.4 GB / 1 GB"): to two places under 10 GB. */
export function gbUsed(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb === 0) return '0';
  return gb < 10 ? gb.toFixed(2).replace(/\.?0+$/, '') || '0' : gb.toFixed(1).replace(/\.0$/, '');
}

/** How full a meter is, 0–100. A limit of 0 with nothing used is empty; with anything used, full. */
export function meterPercent(used: number, limit: number): number {
  if (limit <= 0) return used > 0 ? 100 : 0;
  return Math.min(100, (used / limit) * 100);
}

/** ₹2,999 — preview36's `toLocaleString('en-IN')`. */
export function priceWords(inr: number): string {
  return `₹${inr.toLocaleString('en-IN')}`;
}

/** ₹1,178.82 — a charge with GST, in paise. */
export function rupeesMinor(minor: number): string {
  return `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "22 Dec 2026", in India. */
export function dayWords(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
