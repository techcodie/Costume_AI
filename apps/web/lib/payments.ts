/**
 * PAYMENTS (0192; sir's 10 December "Payments · Credits, seats and space"):
 * the shapes the API answers with, and the small sums a page shows.
 *
 * Every price, balance and amount here is the server's, in integer paise or
 * whole credits; nothing is priced in the browser. The credit balance is the
 * sum of the studio's wallet ledger, counted by the server.
 *
 * No React here.
 */
import type { Cycle } from './plans';

export interface Payments { offered: boolean; why: string | null }

export interface CreditPack { key: string; name: string; credits: number; badge: string | null; priceMinor: number; withGstMinor: number }

export interface WalletEntry { id: string; kind: 'topup' | 'spend'; credits: number; at: string; what: string }

export interface WalletAnswer {
  credits: number;
  creditsPerImage: number;
  packs: CreditPack[];
  custom: { minMinor: number; maxMinor: number };
  entries: WalletEntry[];
  payments: Payments;
}

export interface Addon {
  key: string; name: string; description: string | null; storageGb: number | null; badge: string | null;
  monthlyMinor: number; yearlyMinor: number; monthlyWithGstMinor: number; yearlyWithGstMinor: number;
}

export interface RunningAddon { id: string; key: string; name: string; storageGb: number; cycle: Cycle; startsAt: string; endsAt: string }

export interface ExtrasAnswer { addons: Addon[]; running: RunningAddon[]; addedStorageGb: number; payments: Payments }

export type Purpose = 'credits' | 'addon' | 'shop' | 'marketplace' | 'rental';

export interface PaymentRow { id: string; number: number; purpose: Purpose; amountMinor: number; status: 'created' | 'paid'; what: string; paidAt: string | null; createdAt: string }

/* ── the admin console's Billing & plans and Payouts ── */

export interface AdminPlan { key: 'plus' | 'gold' | 'platinum'; name: string; monthlyMinor: number; yearlyMinor: number; offered: boolean; badge: string | null; updatedAt: string }

export interface AdminExtra {
  key: string; kind: 'addon' | 'credits'; name: string; description: string | null; priceMinor: number;
  storageGb: number | null; credits: number | null; badge: string | null; offered: boolean; position: number;
}

export interface Payout { id: string; kind: 'earning' | 'deposit'; amountMinor: number; method: string; reference: string | null; paidOn: string; note: string | null; at: string }

export interface PayoutItem {
  id: string; ref: string | null; kind: 'marketplace' | 'rental'; paidAt: string; paymentId: string | null; title: string | null;
  amountMinor: number; payeeOrgId: string | null; payee: string | null; payeeEmail: string | null; payerOrgId: string; payer: string | null;
  grossMinor: number; commissionBps: number; commissionMinor: number; owedMinor: number; paidOutMinor: number;
  depositMinor: number; depositReturnedMinor: number; payouts: Payout[];
}

export interface AdminPaymentsAnswer {
  plans: AdminPlan[];
  extras: AdminExtra[];
  commissionBps: number;
  items: PayoutItem[];
  methods: { key: string; label: string }[];
  gstPercent: number;
}

/** What is still to be paid out on one payment: the earnings and, for a rental, the deposit. */
export function stillOwed(item: PayoutItem): { earningMinor: number; depositMinor: number } {
  return {
    earningMinor: Math.max(0, item.owedMinor - item.paidOutMinor),
    depositMinor: Math.max(0, item.depositMinor - item.depositReturnedMinor),
  };
}

/** 1000 basis points as "10%", 1250 as "12.5%". */
export function percentOfBps(bps: number): string {
  return `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
}

/** A percentage as typed ("12.5", "12.5%") to basis points; null when it is not 0 to 100 in steps of 0.01. */
export function bpsOfPercent(text: string): number | null {
  const t = text.trim().replace(/%$/, '').trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const bps = Math.round(Number(t) * 100);
  return bps <= 10_000 ? bps : null;
}

/** Rupees as typed ("1,499", "1499.50", "₹1,499") to whole paise; null when it is not an amount. */
export function minorOfRupees(text: string): number | null {
  const t = text.trim().replace(/^₹/, '').replace(/,/g, '').trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Rupees from paise for an input: "1499" or "1499.5". */
export function rupeesInput(minor: number): string {
  return String(minor / 100);
}

/** What a custom top-up of `minor` (before GST) buys: the server's rule, so the page shows what it will charge for. */
export function creditsForCustom(minor: number, packs: readonly { priceMinor: number; credits: number }[]): number {
  const sorted = [...packs].sort((a, b) => a.priceMinor - b.priceMinor);
  const first = sorted[0];
  if (first === undefined) return 0;
  const rate = sorted.filter((p) => p.priceMinor <= minor).pop() ?? first;
  return Math.floor((minor * rate.credits) / rate.priceMinor);
}

/** A wallet entry's credits as the design writes them: "+150", "-5". */
export function creditsDelta(n: number): string {
  return n > 0 ? `+${n.toLocaleString('en-IN')}` : n.toLocaleString('en-IN');
}

export const PURPOSE_WORDS: Readonly<Record<Purpose, string>> = {
  credits: 'Credits', addon: 'Add-on', shop: 'Shop order', marketplace: 'Marketplace purchase', rental: 'Rental booking',
};

export const STATUS_WORDS: Readonly<Record<PaymentRow['status'], string>> = { created: 'Waiting for payment', paid: 'Paid' };
