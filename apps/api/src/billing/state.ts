/**
 * WHERE AN ORGANISATION STANDS — Update 5, Prompt 11 (D14).
 *
 * Its subscription (one row per organisation, made by 0128's trigger), the
 * status that applies NOW, what it holds (the `org_usage` view), and the two
 * refusals a plan makes:
 *
 *   402 read_only   a trial ended unpaid, payments stopped, or a cancelled
 *                   plan's period ran out. Every write is refused except
 *                   billing, the person's own account, platform
 *                   administration and asking for help. Nothing is deleted.
 *   402 plan_limit  a production, a script, a file or a generation would go
 *                   past the plan's limit. The limit itself is allowed: on
 *                   Plus the fourth production is made and the fifth refused.
 *
 * A stored status lags time: `trialing` stays in the row after the trial's
 * end until something writes. So the status that applies is worked out here
 * from the row and the clock, and a request that finds the row behind brings
 * it up to date.
 */
import type { OrgTx } from '../org-context.js';
import { readPlanNames } from './catalogue.js';
import { GB, LIMIT_WORDS, isCycle, isPlanKey, limitsFor, type Cycle, type PlanKey, type PlanLimits } from './plans.js';

export const STATUSES = ['trialing', 'active', 'past_due', 'cancelled', 'read_only'] as const;
export type Status = (typeof STATUSES)[number];

export interface Subscription {
  plan: PlanKey;
  status: Status;
  trialEndsAt: Date | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  scheduledPlan: PlanKey | null;
  razorpaySubscriptionId: string | null;
  razorpayCustomerId: string | null;
  customLimits: PlanLimits | null;
  /** 0173 · gigabytes the platform team added on top of the plan (sir's CMS, Storage, Raise quota). */
  extraStorageGb: number | null;
  /** 0192 · monthly or yearly; null until it is paid for. */
  billingCycle: Cycle | null;
}

interface SubscriptionRow {
  plan: string; status: string; trial_ends_at: Date | null; current_period_start: Date | null; current_period_end: Date | null;
  cancel_at_period_end: boolean; scheduled_plan: string | null; razorpay_subscription_id: string | null;
  razorpay_customer_id: string | null; custom_limits: PlanLimits | null; extra_storage_gb: number | null; billing_cycle: string | null;
}

export async function readSubscription(tx: OrgTx): Promise<Subscription> {
  const [row] = await tx<SubscriptionRow[]>`
    select plan, status, trial_ends_at, current_period_start, current_period_end, cancel_at_period_end,
           scheduled_plan, razorpay_subscription_id, razorpay_customer_id, custom_limits, extra_storage_gb, billing_cycle
    from subscriptions`;
  // 0128's trigger gives every organisation its row when the organisation is made.
  if (row === undefined) throw new Error('impossible: an organisation with no subscription row (0128 orgs_start_trial)');
  if (!isPlanKey(row.plan) || !(STATUSES as readonly string[]).includes(row.status)) {
    throw new Error(`impossible: a subscription outside 0128's vocabulary (${row.plan}, ${row.status})`);
  }
  return {
    plan: row.plan,
    status: row.status as Status,
    trialEndsAt: row.trial_ends_at,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: row.cancel_at_period_end,
    scheduledPlan: isPlanKey(row.scheduled_plan) ? row.scheduled_plan : null,
    razorpaySubscriptionId: row.razorpay_subscription_id,
    razorpayCustomerId: row.razorpay_customer_id,
    customLimits: row.custom_limits,
    extraStorageGb: row.extra_storage_gb,
    billingCycle: isCycle(row.billing_cycle) ? row.billing_cycle : null,
  };
}

/** Gigabytes of add-ons bought (0192 org_addons) whose month or year is running at `now`. */
export async function addonStorageGb(tx: OrgTx, now: Date = new Date()): Promise<number> {
  const [row] = await tx<{ gb: number }[]>`
    select coalesce(sum(storage_gb), 0)::int as gb from org_addons where starts_at <= ${now} and ends_at > ${now}`;
  return row?.gb ?? 0;
}

/** Why an organisation is read-only, when it is. */
export type ReadOnlyReason = 'trial_ended' | 'payments_stopped' | 'plan_ended';

/** The status that applies at `now`, and why it is read-only if it is. */
export function effectiveStatus(sub: Subscription, now: Date): { status: Status; reason: ReadOnlyReason | null } {
  const past = (d: Date | null): boolean => d !== null && d.getTime() <= now.getTime();
  if (sub.status === 'trialing' && past(sub.trialEndsAt)) return { status: 'read_only', reason: 'trial_ended' };
  if (sub.status === 'cancelled' && (sub.currentPeriodEnd === null || past(sub.currentPeriodEnd))) return { status: 'read_only', reason: 'plan_ended' };
  if (sub.status === 'active' && sub.cancelAtPeriodEnd && past(sub.currentPeriodEnd)) return { status: 'read_only', reason: 'plan_ended' };
  if (sub.status === 'read_only') {
    // Stored read-only: a trial that ran out has no payment; otherwise the payments stopped.
    return { status: 'read_only', reason: sub.razorpaySubscriptionId === null ? 'trial_ended' : 'payments_stopped' };
  }
  return { status: sub.status, reason: null };
}

/** Brings a stored status that time has overtaken up to date. */
async function settle(tx: OrgTx, sub: Subscription, now: Date): Promise<{ status: Status; reason: ReadOnlyReason | null }> {
  const effective = effectiveStatus(sub, now);
  if (effective.status === 'read_only' && sub.status !== 'read_only') {
    await tx`update subscriptions set status = 'read_only', updated_at = now()`;
  }
  return effective;
}

export interface Usage {
  storageBytes: number;
  scripts: number;
  productions: number;
  generations: number;
  periodStart: Date;
  periodEnd: Date;
}

export async function readUsage(tx: OrgTx): Promise<Usage> {
  const [row] = await tx<{ storage_bytes: string; scripts: number; productions: number; generations: number; period_start: Date; period_end: Date }[]>`
    select storage_bytes::text, scripts, productions, generations, period_start, period_end from org_usage`;
  if (row === undefined) throw new Error('impossible: org_usage has no row for the organisation in context');
  return {
    storageBytes: Number(row.storage_bytes),
    scripts: row.scripts,
    productions: row.productions,
    generations: row.generations,
    periodStart: row.period_start,
    periodEnd: row.period_end,
  };
}

export const READ_ONLY_ERROR = 'read_only';
export const PLAN_LIMIT_ERROR = 'plan_limit';

/**
 * A plan's refusal. The sentence is in `error` because that is what this
 * app's screens print (`body.detail ?? body.error`), so any screen a refusal
 * reaches shows the words; `message` is the same sentence for the screens
 * that read it, and `code` is for programs.
 */
export interface Refusal { error: string; code: string; message: string }
const refusal = (code: string, sentence: string): Refusal => ({ error: sentence, code, message: sentence });

/**
 * The writes a read-only organisation may still make, by Fastify route URL:
 * paying and its details, the person's own account and sign-in, platform
 * administration, and asking for help. Exports are reads (GET) and were
 * never refused.
 */
const READ_ONLY_ALLOWS = ['/v1/billing', '/v1/me', '/v1/auth', '/v1/admin', '/v1/care', '/v1/ask', '/v1/notifications/read', '/v1/notifications/prefs',
  // Prompt 16: "Export everything" works on a read-only studio (D14), and a closing studio's owner can cancel the closure.
  '/v1/org/export', '/v1/org/closure', '/v1/announcement/dismiss'];

export function writeAllowedWhenReadOnly(routeUrl: string): boolean {
  return READ_ONLY_ALLOWS.some((p) => routeUrl === p || routeUrl.startsWith(`${p}/`));
}

export function isWrite(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

/** `name` is the plan's name as the catalogue has it (billing/catalogue.ts). */
export function readOnlySentence(name: string, reason: ReadOnlyReason): string {
  const what = 'everything can still be viewed and exported, and nothing new can be made';
  if (reason === 'trial_ended') return `Your ${name} trial has ended, so the studio is read-only: ${what}. Choose a plan to carry on. See Plans & pricing.`;
  if (reason === 'payments_stopped') return `Payments for your ${name} plan stopped, so the studio is read-only: ${what}. Choose a plan again to carry on. See Plans & pricing.`;
  return `Your ${name} plan has ended, so the studio is read-only: ${what}. Choose a plan to carry on. See Plans & pricing.`;
}

/**
 * TWO MORE REASONS A STUDIO IS READ-ONLY (Update 5, Prompt 16; 0133), apart
 * from its plan: it is closing (16d — until the day, the owner can cancel), or
 * the platform team imposed read-only (16b). Either holds whatever the plan
 * says. Everything can still be viewed and exported; nothing is deleted.
 */
export type StudioHold = { kind: 'closing'; scheduledFor: Date } | { kind: 'imposed' };

export async function studioHold(tx: OrgTx): Promise<StudioHold | null> {
  const [closing] = await tx<{ scheduled_for: Date }[]>`
    select scheduled_for from org_closures where cancelled_at is null and completed_at is null`;
  if (closing !== undefined) return { kind: 'closing', scheduledFor: closing.scheduled_for };
  const [imposed] = await tx<{ at: Date | null }[]>`select read_only_imposed_at as at from subscriptions`;
  return imposed?.at == null ? null : { kind: 'imposed' };
}

export function holdSentence(hold: StudioHold): string {
  const what = 'everything can still be viewed and exported, and nothing new can be made';
  if (hold.kind === 'closing') {
    const day = hold.scheduledFor.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
    return `This studio is closing on ${day}, so it is read-only: ${what}. Its owner can cancel the closure in Settings.`;
  }
  return `The CostumeAI team has made this studio read-only: ${what}. Write to Customer care to ask why.`;
}

/** The 402 a write gets from a read-only organisation, or null to go ahead. */
export async function readOnlyRefusal(tx: OrgTx, now: Date = new Date()): Promise<Refusal | null> {
  const hold = await studioHold(tx);
  if (hold !== null) return refusal(READ_ONLY_ERROR, holdSentence(hold));
  const sub = await readSubscription(tx);
  const effective = await settle(tx, sub, now);
  if (effective.status !== 'read_only' || effective.reason === null) return null;
  return refusal(READ_ONLY_ERROR, readOnlySentence((await readPlanNames(tx))[sub.plan], effective.reason));
}

function gbWords(bytes: number): string {
  const gb = bytes / GB;
  return `${gb < 10 ? gb.toFixed(2) : gb.toFixed(1)} GB`;
}

/** "Your plan, Studio, allows 4 productions — you have 4. See Plans & pricing." `name` is the catalogue's. */
export function limitSentence(name: string, key: keyof PlanLimits, limit: number, have: string): string {
  const words = LIMIT_WORDS[key];
  const allowed = key === 'storageGb' ? `${limit} ${words.many}` : `${limit.toLocaleString('en-IN')} ${limit === 1 ? words.one : words.many}`;
  return `Your plan, ${name}, allows ${allowed} — you have ${have}. See Plans & pricing.`;
}

export type LimitKind = 'productions' | 'scripts' | 'generations' | 'storage';

/**
 * The 402 a creation gets when it would pass the plan's limit, or null.
 * `adding` is how many of the thing this request makes — or, for storage, how
 * many bytes it keeps.
 */
export async function limitRefusal(tx: OrgTx, kind: LimitKind, adding: number): Promise<Refusal | null> {
  const sub = await readSubscription(tx);
  const limits = limitsFor(sub.plan, sub.customLimits);
  const usage = await readUsage(tx);
  if (kind === 'storage') {
    // The plan's, the platform team's (0173) and the add-ons running now (0192).
    const gb = limits.storageGb + (sub.extraStorageGb ?? 0) + await addonStorageGb(tx);
    const allowed = gb * GB;
    if (usage.storageBytes + adding <= allowed) return null;
    return refusal(PLAN_LIMIT_ERROR, limitSentence((await readPlanNames(tx))[sub.plan], 'storageGb', gb, gbWords(usage.storageBytes)));
  }
  const have = usage[kind];
  const limit = limits[kind];
  if (have + adding <= limit) return null;
  return refusal(PLAN_LIMIT_ERROR, limitSentence((await readPlanNames(tx))[sub.plan], kind, limit, have.toLocaleString('en-IN')));
}

/** Whole days left until `end`, counted up: 14 on the day a trial starts. */
export function daysLeft(end: Date, now: Date): number {
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000));
}

export { settle as settleStatus };
