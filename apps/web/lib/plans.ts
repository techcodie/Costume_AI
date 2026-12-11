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

/** A plan is paid monthly or yearly (0192); a year is priced in the catalogue, ten months unless set otherwise. */
export type Cycle = 'monthly' | 'yearly';
export const isCycle = (v: unknown): v is Cycle => v === 'monthly' || v === 'yearly';

export interface PlanCard {
  key: 'plus' | 'gold' | 'platinum';
  /** The catalogue's name, which an administrator edits; `key` is the identity. */
  name: string;
  /** Sir's ribbon ("Most chosen"), as an administrator sets it; null draws none. */
  badge: string | null;
  /** Whether a studio can choose it now. A plan not offered is still shown to a studio already on it. */
  offered: boolean;
  monthlyMinor: number;
  yearlyMinor: number;
  monthlyWithGstMinor: number;
  yearlyWithGstMinor: number;
  /** The month's price in rupees and with GST, as before 0192. */
  priceInr: number;
  withGstMinor: number;
  limits: PlanLimits;
  colour: string;
}

/** A plan's price for a cycle, before and with GST, in paise. */
export function cyclePrice(card: PlanCard, cycle: Cycle): { minor: number; withGstMinor: number } {
  return cycle === 'yearly' ? { minor: card.yearlyMinor, withGstMinor: card.yearlyWithGstMinor } : { minor: card.monthlyMinor, withGstMinor: card.monthlyWithGstMinor };
}

/** What paying yearly saves against twelve months, in paise; 0 when it saves nothing. */
export function yearlySaving(card: PlanCard): number {
  return Math.max(0, card.monthlyMinor * 12 - card.yearlyMinor);
}

/** The plans a studio sees: those offered, and its own even when it no longer is. */
export function shownPlans(plans: readonly PlanCard[], currentKey: string | null): PlanCard[] {
  return plans.filter((p) => p.offered || p.key === currentKey);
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
  /** The cycle the studio pays on; null before it pays. */
  cycle: Cycle | null;
  /** The plan's own limits; `addedStorageGb` is what add-ons and agreed extras give on top (0192). */
  limits: PlanLimits & { storageBytes: number; addedStorageGb: number; totalStorageBytes: number };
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

/** ₹1,499 from paise, with paise only when there are any (₹1,499.50). */
export function rupeesShort(minor: number): string {
  return `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** ₹1,178.82 — a charge with GST, in paise. */
export function rupeesMinor(minor: number): string {
  return `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "22 Dec 2026", in India. */
export function dayWords(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

const RANK: Readonly<Record<string, number>> = { plus: 0, gold: 1, platinum: 2 };

/** The server's rule (billing/catalogue.ts isUpgrade): by the monthly price, the plan's order breaking a tie. */
export function isUpgradeTo(plans: readonly PlanCard[], fromKey: string, to: PlanCard): boolean {
  const from = plans.find((p) => p.key === fromKey);
  if (from === undefined) return true;
  return to.monthlyMinor === from.monthlyMinor ? (RANK[to.key] ?? 0) > (RANK[from.key] ?? 0) : to.monthlyMinor > from.monthlyMinor;
}

export type ChooseMode = 'checkout' | 'change' | 'current' | 'disabled';

/**
 * What a plan's button does for this studio now, for the cycle shown. A studio
 * that pays keeps its cycle: the other cycle's buttons say how to move, as the
 * server would refuse a change across them.
 */
export function chooseFor(card: PlanCard, usage: UsageAnswer | null, plans: PlansAnswer, cycle: Cycle): { mode: ChooseMode; why: string | null; upgrade: boolean } {
  if (usage === null) return { mode: 'disabled', why: 'Your plan could not be read, so nothing can be chosen yet. Refresh to try again.', upgrade: false };
  const paysOn: Cycle = usage.cycle ?? 'monthly';
  if (usage.plan.key === 'student') {
    const first = plans.plans.find((p) => p.key === 'plus');
    return { mode: 'disabled', why: first === undefined ? 'The Student plan is free.' : `The Student plan is free, with ${first.name}’s limits.`, upgrade: false };
  }
  if (usage.paying && usage.plan.key === card.key && paysOn === cycle) return { mode: 'current', why: null, upgrade: false };
  if (!card.offered) return { mode: 'disabled', why: `${card.name} is not offered just now.`, upgrade: false };
  if (!plans.payments.offered) return { mode: 'disabled', why: plans.payments.why, upgrade: false };
  if (usage.paying && paysOn !== cycle) {
    return { mode: 'disabled', why: `Your plan is paid ${paysOn}. To pay ${cycle}, cancel at the end of this period, then choose again.`, upgrade: false };
  }
  return { mode: usage.paying ? 'change' : 'checkout', why: null, upgrade: usage.paying && isUpgradeTo(plans.plans, usage.plan.key, card) };
}
