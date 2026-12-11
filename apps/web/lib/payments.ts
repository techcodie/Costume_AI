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
import type { Cycle, PlansAnswer } from './plans';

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

/** What is bought by the month or year: space ('addon'), a designer seat ('seat') or a viewer seat ('viewer'). */
export type PeriodicKind = 'addon' | 'seat' | 'viewer';

export interface Addon {
  key: string; kind: PeriodicKind; name: string; description: string | null; storageGb: number | null; badge: string | null;
  monthlyMinor: number; yearlyMinor: number; monthlyWithGstMinor: number; yearlyWithGstMinor: number;
}

export interface RunningAddon { id: string; key: string; kind: PeriodicKind; name: string; storageGb: number; seats: number; viewers: number; cycle: Cycle; startsAt: string; endsAt: string }

export interface ExtrasAnswer {
  addons: Addon[];
  /** Sir's "Team members · per seat, per month": the designer seat and the viewer seat on offer. */
  seats: Addon[];
  running: RunningAddon[];
  addedStorageGb: number;
  addedSeats: { seats: number; viewers: number };
  payments: Payments;
}

/** What a running add-on adds, as its row says it: "+50 GB", "+1 designer seat", "+2 viewer seats". */
export function addedWords(a: Pick<RunningAddon, 'storageGb' | 'seats' | 'viewers'>): string {
  if (a.seats > 0) return `+${a.seats} designer ${a.seats === 1 ? 'seat' : 'seats'}`;
  if (a.viewers > 0) return `+${a.viewers} viewer ${a.viewers === 1 ? 'seat' : 'seats'}`;
  return `+${a.storageGb} GB`;
}

export type Purpose = 'credits' | 'addon' | 'shop' | 'marketplace' | 'rental';

export interface PaymentRow { id: string; number: number; purpose: Purpose; amountMinor: number; status: 'created' | 'paid'; what: string; paidAt: string | null; createdAt: string }

/* ── the admin console's Billing & plans and Payouts ── */

export interface AdminPlan { key: 'plus' | 'gold' | 'platinum'; name: string; monthlyMinor: number; yearlyMinor: number; offered: boolean; badge: string | null; updatedAt: string }

export interface AdminExtra {
  key: string; kind: PeriodicKind | 'credits'; name: string; description: string | null; priceMinor: number;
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

/* ── sir's "Estimate your month" ── */

/** A plan as the estimate prices it: its month's price before GST, and what it includes. `seats` null limits none. */
export interface EstimatePlan { key: string; name: string; monthlyMinor: number; seats: number | null; credits: number; storageGb: number }

/**
 * What extras cost, from the catalogue: a designer seat a month, a GB of space
 * a month (the smallest storage add-on's price over its size), and the credit
 * packs. A price that is null is not on offer, so nothing can be bought past
 * the plan in that line.
 */
export interface EstimatePrices { seatMinor: number | null; gbMinor: number | null; packs: readonly { credits: number; priceMinor: number }[] }

export interface EstimateInput { images: number; seats: number; gb: number }

export interface EstimateLine {
  plan: EstimatePlan;
  extraSeats: number; extraCredits: number; extraGb: number;
  /** Each extra's price, to the whole rupee, as sir's line writes it. */
  seatsMinor: number; creditsMinor: number; gbMinor: number;
  /** The month: the plan and its extras, to the whole rupee. Null when an extra it needs is not on offer. */
  totalMinor: number | null;
}

export interface Estimate { credits: number; lines: EstimateLine[]; best: EstimateLine | null }

/**
 * A credit's price for a top-up of `credits`, in paise: the rate of the
 * biggest pack it reaches, else the smallest pack's. Sir's `rate(c)`:
 * c >= 500 ? 3999/500 : c >= 150 ? 1299/150 : 499/50. Null with no pack.
 */
export function creditRate(credits: number, packs: EstimatePrices['packs']): number | null {
  const sorted = [...packs].filter((p) => p.credits > 0).sort((a, b) => a.credits - b.credits);
  const first = sorted[0];
  if (first === undefined) return null;
  const reached = sorted.filter((p) => p.credits <= credits).pop() ?? first;
  return reached.priceMinor / reached.credits;
}

const toRupee = (minor: number): number => Math.round(minor / 100) * 100;

/**
 * SIR'S `calc()`, from his 10 December Payments: for each plan, its price plus
 * the designer seats past its seats, the credits past its monthly credits at
 * the pack rate for that many, and the GB past its space, at the month's
 * price. Images are `creditsPerImage` credits each. The best fit is the
 * cheapest month; on a tie the first plan given wins, as his `reduce` does.
 * A plan needing an extra that is not on offer has no total and is never the
 * best fit.
 */
export function estimateMonth(plans: readonly EstimatePlan[], prices: EstimatePrices, input: EstimateInput, creditsPerImage: number): Estimate {
  const credits = Math.max(0, input.images) * creditsPerImage;
  const lines = plans.map((plan): EstimateLine => {
    const extraSeats = plan.seats === null ? 0 : Math.max(0, input.seats - plan.seats);
    const extraCredits = Math.max(0, credits - plan.credits);
    const extraGb = Math.max(0, input.gb - plan.storageGb);
    const rate = extraCredits > 0 ? creditRate(extraCredits, prices.packs) : 0;
    const seatExact = extraSeats === 0 ? 0 : prices.seatMinor === null ? null : extraSeats * prices.seatMinor;
    const creditExact = extraCredits === 0 ? 0 : rate === null ? null : extraCredits * rate;
    const gbExact = extraGb === 0 ? 0 : prices.gbMinor === null ? null : extraGb * prices.gbMinor;
    const priced = seatExact !== null && creditExact !== null && gbExact !== null;
    return {
      plan, extraSeats, extraCredits, extraGb,
      seatsMinor: toRupee(seatExact ?? 0), creditsMinor: toRupee(creditExact ?? 0), gbMinor: toRupee(gbExact ?? 0),
      totalMinor: priced ? toRupee(plan.monthlyMinor + seatExact + creditExact + gbExact) : null,
    };
  });
  const best = lines.reduce<EstimateLine | null>((a, x) => (x.totalMinor !== null && (a === null || x.totalMinor < (a.totalMinor ?? Infinity)) ? x : a), null);
  return { credits, lines, best };
}

/** The plans sir's estimate compares: Starter at no cost, then every plan on offer, cheapest first. */
export function estimatePlans(answer: Pick<PlansAnswer, 'plans' | 'starter'>): EstimatePlan[] {
  const of = (key: string, name: string, monthlyMinor: number, l: PlansAnswer['starter']['limits']): EstimatePlan => ({
    key, name, monthlyMinor, seats: l.seats, credits: l.credits, storageGb: l.storageGb,
  });
  const sold = answer.plans.filter((p) => p.offered).sort((a, b) => a.monthlyMinor - b.monthlyMinor);
  return [of('starter', answer.starter.name, 0, answer.starter.limits), ...sold.map((p) => of(p.key, p.name, p.monthlyMinor, p.limits))];
}

/** Extras' prices from the catalogue: the designer seat, a GB at the smallest storage add-on's rate, and the packs. */
export function estimatePrices(extras: Pick<ExtrasAnswer, 'addons' | 'seats'>, packs: EstimatePrices['packs']): EstimatePrices {
  const space = extras.addons.filter((a) => a.kind === 'addon' && (a.storageGb ?? 0) > 0).sort((a, b) => (a.storageGb ?? 0) - (b.storageGb ?? 0))[0];
  return {
    seatMinor: extras.seats.find((e) => e.kind === 'seat')?.monthlyMinor ?? null,
    gbMinor: space === undefined || space.storageGb === null ? null : space.monthlyMinor / space.storageGb,
    packs,
  };
}
