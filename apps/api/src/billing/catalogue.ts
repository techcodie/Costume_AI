/**
 * THE CATALOGUE — plan names and prices, add-ons and credit packs (0192).
 *
 * Read from the database on every request that needs them, never cached: an
 * administrator's edit in Admin › Billing & plans is the next page's price.
 * Amounts are integer paise, before GST; `withGst` adds the 18%.
 *
 * A plan's KEY is its identity (subscriptions, limits, Razorpay plans hold
 * it); its NAME is what a person reads, and is only ever printed from here.
 */
import type { OrgTx } from '../org-context.js';
import { GST_PERCENT } from './gst.js';
import { FIXED_PLAN_NAMES, PAID_PLANS, isPaidPlan, planRank, type Cycle, type PaidPlan, type PlanKey } from './plans.js';

export interface CatalogueEntry {
  key: PaidPlan;
  name: string;
  monthlyMinor: number;
  yearlyMinor: number;
  offered: boolean;
  badge: string | null;
  position: number;
}

/** What an extra is (0192 billing_extras_kind_whole): space, credits, a designer seat or a viewer seat. */
export const EXTRA_KINDS = ['addon', 'credits', 'seat', 'viewer'] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
/** The extras bought for a month or a year: space and seats. Credits are a one-off pack. */
export const PERIODIC_KINDS: readonly ExtraKind[] = ['addon', 'seat', 'viewer'];

export interface Extra {
  key: string;
  kind: ExtraKind;
  name: string;
  description: string | null;
  priceMinor: number;
  storageGb: number | null;
  credits: number | null;
  badge: string | null;
  offered: boolean;
  position: number;
}

/** An amount before GST, with its GST added: what Razorpay is asked to take. */
export function withGst(subtotalMinor: number): { subtotalMinor: number; gstMinor: number; totalMinor: number } {
  if (!Number.isInteger(subtotalMinor) || subtotalMinor < 0) throw new Error(`a price is a whole number of paise, not ${subtotalMinor}`);
  const gstMinor = Math.round((subtotalMinor * GST_PERCENT) / 100);
  return { subtotalMinor, gstMinor, totalMinor: subtotalMinor + gstMinor };
}

export async function readCatalogue(tx: OrgTx): Promise<CatalogueEntry[]> {
  const rows = await tx<{ key: string; name: string; monthly_minor: string; yearly_minor: string; offered: boolean; badge: string | null; position: number }[]>`
    select key, name, monthly_minor::text, yearly_minor::text, offered, badge, position from plan_catalogue order by position, key`;
  const entries = rows.map((r) => {
    if (!isPaidPlan(r.key)) throw new Error(`impossible: a catalogue plan outside plan_catalogue_key_valid (${r.key})`);
    return { key: r.key, name: r.name, monthlyMinor: Number(r.monthly_minor), yearlyMinor: Number(r.yearly_minor), offered: r.offered, badge: r.badge, position: r.position };
  });
  // 0192 seeds all three and nothing deletes one (razorpay_plans and the CMS hold the key).
  for (const k of PAID_PLANS) {
    if (!entries.some((e) => e.key === k)) throw new Error(`impossible: the catalogue has no row for ${k} (0192 seeds it)`);
  }
  return entries;
}

export function entryOf(catalogue: readonly CatalogueEntry[], plan: PaidPlan): CatalogueEntry {
  const found = catalogue.find((e) => e.key === plan);
  if (found === undefined) throw new Error(`impossible: the catalogue has no row for ${plan} (0192 seeds it)`);
  return found;
}

/** Every plan's name, as every page prints it. */
export function namesOf(catalogue: readonly CatalogueEntry[]): Readonly<Record<PlanKey, string>> {
  return {
    plus: entryOf(catalogue, 'plus').name,
    gold: entryOf(catalogue, 'gold').name,
    platinum: entryOf(catalogue, 'platinum').name,
    ...FIXED_PLAN_NAMES,
  };
}

export async function readPlanNames(tx: OrgTx): Promise<Readonly<Record<PlanKey, string>>> {
  return namesOf(await readCatalogue(tx));
}

/** One plan's price for a cycle, before GST. */
export function priceOf(entry: CatalogueEntry, cycle: Cycle): number {
  return cycle === 'yearly' ? entry.yearlyMinor : entry.monthlyMinor;
}

/**
 * Whether moving from one paid plan to another is an upgrade: it costs more a
 * month. Two plans an administrator priced the same fall back to their order.
 */
export function isUpgrade(catalogue: readonly CatalogueEntry[], from: PaidPlan, to: PaidPlan): boolean {
  const a = entryOf(catalogue, from).monthlyMinor;
  const b = entryOf(catalogue, to).monthlyMinor;
  return b === a ? planRank(to) > planRank(from) : b > a;
}

export async function readExtras(tx: OrgTx): Promise<Extra[]> {
  const rows = await tx<{ key: string; kind: string; name: string; description: string | null; price_minor: string; storage_gb: number | null; credits: number | null; badge: string | null; offered: boolean; position: number }[]>`
    select key, kind, name, description, price_minor::text, storage_gb, credits, badge, offered, position from billing_extras order by position, key`;
  return rows.map((r) => {
    const kind = EXTRA_KINDS.find((k) => k === r.kind);
    if (kind === undefined) throw new Error(`impossible: an extra outside billing_extras_kind_whole (${r.kind})`);
    return {
      key: r.key, kind, name: r.name, description: r.description, priceMinor: Number(r.price_minor),
      storageGb: r.storage_gb, credits: r.credits, badge: r.badge, offered: r.offered, position: r.position,
    };
  });
}
