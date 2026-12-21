/**
 * WHERE AN ORGANISATION STANDS — Update 5, Prompt 11 (D14); Starter since 0192.
 *
 * Its subscription (one row per organisation, made by 0128's trigger), the
 * plan that applies NOW, what it holds (the `org_usage` view), and the
 * refusals a plan makes:
 *
 *   402 plan_limit  a production, a script, a file, a generation or a team
 *                   seat would go past the plan's limit. The limit itself is
 *                   allowed: on Starter the second production is made and the
 *                   third refused. Nothing that exists is hidden or locked.
 *   402 read_only   the studio is closing, or the platform team made it
 *                   read-only (studioHold). Every write is refused except
 *                   billing, the person's own account, platform
 *                   administration and asking for help. Nothing is deleted.
 *
 * A STUDIO WITH NO PAID PLAN IS ON STARTER, the free plan (sir's 10 December
 * file): its trial ended unpaid, its plan ran out, or its payments stopped.
 * It used to become read-only; now it keeps working within Starter's limits.
 * A stored row lags time — `trialing` stays after the trial's end until
 * something reads it — so the plan that applies is worked out here from the
 * row and the clock, and the first request that finds a lapse moves the row
 * to Starter (0192 moved every row that had already lapsed).
 */
import type { OrgTx } from '../org-context.js';
import { readPlanNames } from './catalogue.js';
import { CREDITS_PER_IMAGE, GB, LIMIT_WORDS, isCycle, isPaidPlan, isPlanKey, limitsFor, type CustomLimits, type Cycle, type PlanKey, type PlanLimits } from './plans.js';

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
  customLimits: CustomLimits | null;
  /** 0173 · gigabytes the platform team added on top of the plan (sir's CMS, Storage, Raise quota). */
  extraStorageGb: number | null;
  /** 0192 · monthly or yearly; null until it is paid for. */
  billingCycle: Cycle | null;
}

interface SubscriptionRow {
  plan: string; status: string; trial_ends_at: Date | null; current_period_start: Date | null; current_period_end: Date | null;
  cancel_at_period_end: boolean; scheduled_plan: string | null; razorpay_subscription_id: string | null;
  razorpay_customer_id: string | null; custom_limits: CustomLimits | null; extra_storage_gb: number | null; billing_cycle: string | null;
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

/** Why a studio no longer has the plan its row names: it is on Starter from now on. */
export type LapseReason = 'trial_ended' | 'payments_stopped' | 'plan_ended';

/** The lapse that applies at `now`, or null while the row's plan holds. Starter and Student never lapse. */
export function lapseOf(sub: Subscription, now: Date): LapseReason | null {
  if (sub.plan === 'starter' || sub.plan === 'student') return null;
  const past = (d: Date | null): boolean => d !== null && d.getTime() <= now.getTime();
  if (sub.status === 'trialing' && past(sub.trialEndsAt)) return 'trial_ended';
  if (sub.status === 'cancelled' && (sub.currentPeriodEnd === null || past(sub.currentPeriodEnd))) return 'plan_ended';
  if (sub.status === 'active' && sub.cancelAtPeriodEnd && past(sub.currentPeriodEnd)) return 'plan_ended';
  // Stored read-only (Razorpay's `halted`, or a row from before 0192): a trial that ran out has no payment.
  if (sub.status === 'read_only') return sub.razorpaySubscriptionId === null ? 'trial_ended' : 'payments_stopped';
  return null;
}

/** A lapsed subscription as it is once on Starter. The Razorpay id stays, so a late payment still finds the studio. */
function onStarter(sub: Subscription): Subscription {
  return {
    ...sub, plan: 'starter', status: 'active', trialEndsAt: null, currentPeriodStart: null, currentPeriodEnd: null,
    cancelAtPeriodEnd: false, scheduledPlan: null, customLimits: null, billingCycle: null,
  };
}

/**
 * The subscription that applies now. The first request that finds a lapse
 * moves the row to Starter, and says which lapse it was; every later one
 * reads Starter from the row.
 */
export async function currentSubscription(tx: OrgTx, now: Date = new Date()): Promise<{ sub: Subscription; lapsed: LapseReason | null }> {
  const sub = await readSubscription(tx);
  const lapsed = lapseOf(sub, now);
  if (lapsed === null) return { sub, lapsed: null };
  await tx`
    update subscriptions set plan = 'starter', status = 'active', trial_ends_at = null, current_period_start = null, current_period_end = null,
      cancel_at_period_end = false, scheduled_plan = null, custom_limits = null, billing_cycle = null, updated_at = now()`;
  return { sub: onStarter(sub), lapsed };
}

/** Whether the studio pays Razorpay for a plan now: a paid plan, its subscription, and payments not stopped. */
export function isPaying(sub: Subscription): boolean {
  return isPaidPlan(sub.plan) && sub.razorpaySubscriptionId !== null && (sub.status === 'active' || sub.status === 'past_due');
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
  '/v1/org/export', '/v1/org/closure', '/v1/announcement/dismiss',
  // 0233: withdrawing a director's link makes nothing new; it closes a way into the studio's breakdown.
  '/v1/breakdown-approvals/:id/links/:linkId/withdraw',
  // Sir's 20 December point: an answer read aloud is part of asking for help (/v1/ask), and makes nothing in the studio.
  '/v1/speech'];

export function writeAllowedWhenReadOnly(routeUrl: string): boolean {
  return READ_ONLY_ALLOWS.some((p) => routeUrl === p || routeUrl.startsWith(`${p}/`));
}

export function isWrite(method: string): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

/** What a studio's banner says the first time it is found on Starter after a lapse. `name` is the lapsed plan's. */
export function lapseSentence(name: string, reason: LapseReason): string {
  const now = 'so the studio is on Starter, the free plan: everything it holds stays, and only making more than Starter allows is refused. Choose a plan to carry on. See Plans & pricing.';
  if (reason === 'trial_ended') return `Your ${name} trial has ended, ${now}`;
  if (reason === 'payments_stopped') return `Payments for your ${name} plan stopped, ${now}`;
  return `Your ${name} plan has ended, ${now}`;
}

/**
 * THE TWO REASONS A STUDIO IS READ-ONLY (Update 5, Prompt 16; 0133): it is
 * closing (16d — until the day, the owner can cancel), or the platform team
 * imposed read-only (16b). Either holds whatever the plan says. Everything
 * can still be viewed and exported; nothing is deleted. A plan no longer
 * makes a studio read-only: without one, it is on Starter.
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
export async function readOnlyRefusal(tx: OrgTx): Promise<Refusal | null> {
  const hold = await studioHold(tx);
  return hold === null ? null : refusal(READ_ONLY_ERROR, holdSentence(hold));
}

function gbWords(bytes: number): string {
  const gb = bytes / GB;
  return `${gb < 10 ? gb.toFixed(2) : gb.toFixed(1)} GB`;
}

/** "Your plan, Starter, allows 2 productions — you have 2. See Plans & pricing." `name` is the catalogue's. */
export function limitSentence(name: string, key: keyof PlanLimits, limit: number, have: string): string {
  const words = LIMIT_WORDS[key];
  if (key === 'generations') {
    // An allowance of images is stated in credits, as every screen states it; past it, the wallet pays.
    const credits = limit * CREDITS_PER_IMAGE;
    return `Your plan, ${name}, allows ${credits.toLocaleString('en-IN')} ${credits === 1 ? words.one : words.many} (${CREDITS_PER_IMAGE} an image) — you have used ${have}, and the wallet has too few credits. Top up on Payments, or see Plans & pricing.`;
  }
  const allowed = key === 'storageGb' ? `${limit} ${words.many}` : `${limit.toLocaleString('en-IN')} ${limit === 1 ? words.one : words.many}`;
  return `Your plan, ${name}, allows ${allowed} — you have ${have}. See Plans & pricing.`;
}

export type LimitKind = 'productions' | 'scripts' | 'generations' | 'storage';

/**
 * The 402 a creation gets when it would pass the plan's limit, or null.
 * `adding` is how many of the thing this request makes — or, for storage, how
 * many bytes it keeps. A plan that limits none of a thing (null) refuses none.
 */
export async function limitRefusal(tx: OrgTx, kind: LimitKind, adding: number): Promise<Refusal | null> {
  const { sub } = await currentSubscription(tx);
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
  if (limit === null || have + adding <= limit) return null;
  const said = kind === 'generations' ? `${(have * CREDITS_PER_IMAGE).toLocaleString('en-IN')}` : have.toLocaleString('en-IN');
  return refusal(PLAN_LIMIT_ERROR, limitSentence((await readPlanNames(tx))[sub.plan], kind, limit, said));
}

/** Seats running now from add-ons bought (0192 org_addons): designer seats and viewer seats. */
export async function addonSeats(tx: OrgTx, now: Date = new Date()): Promise<{ seats: number; viewers: number }> {
  const [row] = await tx<{ seats: number; viewers: number }[]>`
    select coalesce(sum(seats), 0)::int as seats, coalesce(sum(viewers), 0)::int as viewers from org_addons where starts_at <= ${now} and ends_at > ${now}`;
  return { seats: row?.seats ?? 0, viewers: row?.viewers ?? 0 };
}

/** A role that takes a team seat: the owner, an admin, a designer. A viewer takes a viewer seat; a guest takes none. */
export const SEAT_ROLES: readonly string[] = ['owner', 'admin', 'designer'];

export interface SeatCount {
  /** The plan's team seats plus designer seats bought; null when the plan limits none. */
  seats: number | null;
  /** Viewer seats bought. */
  viewerSeats: number;
  /** Members in a team seat (owner, admin, designer). */
  team: number;
  viewers: number;
  /** Team seats taken: the team, and every viewer past the viewer seats bought. */
  used: number;
}

/** Team seats taken by `team` members and `viewers` viewers, given `viewerSeats` bought: a viewer with no viewer seat takes a team seat. */
export function seatsUsed(team: number, viewers: number, viewerSeats: number): number {
  return team + Math.max(0, viewers - viewerSeats);
}

export async function seatCount(tx: OrgTx, now: Date = new Date()): Promise<SeatCount> {
  const { sub } = await currentSubscription(tx, now);
  const limits = limitsFor(sub.plan, sub.customLimits);
  const bought = await addonSeats(tx, now);
  const [m] = await tx<{ team: number; viewers: number }[]>`
    select count(*) filter (where role = any(${SEAT_ROLES as string[]}))::int as team, count(*) filter (where role = 'viewer')::int as viewers from memberships`;
  const team = m?.team ?? 0;
  const viewers = m?.viewers ?? 0;
  return { seats: limits.seats === null ? null : limits.seats + bought.seats, viewerSeats: bought.viewers, team, viewers, used: seatsUsed(team, viewers, bought.viewers) };
}

/**
 * The 402 a role change gets when it would take a team seat the studio does
 * not have, or null. Only a change that takes MORE seats is refused: a studio
 * over its seats keeps every member it has and may move them to fewer seats.
 * `offers` are the seats sold (billing_extras), for the sentence.
 */
export async function seatRefusal(tx: OrgTx, from: string, to: string, offers: { designerMinor: number | null; viewerMinor: number | null }): Promise<Refusal | null> {
  const c = await seatCount(tx);
  if (c.seats === null) return null;
  const team = c.team - (SEAT_ROLES.includes(from) ? 1 : 0) + (SEAT_ROLES.includes(to) ? 1 : 0);
  const viewers = c.viewers - (from === 'viewer' ? 1 : 0) + (to === 'viewer' ? 1 : 0);
  const after = seatsUsed(team, viewers, c.viewerSeats);
  if (after <= c.seats || after <= c.used) return null;
  const { sub } = await currentSubscription(tx);
  const name = (await readPlanNames(tx))[sub.plan];
  const rupees = (minor: number): string => `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const buy = to === 'viewer'
    ? [offers.viewerMinor === null ? null : `a viewer seat for ${rupees(offers.viewerMinor)} a month`, offers.designerMinor === null ? null : `a designer seat for ${rupees(offers.designerMinor)}`]
    : [offers.designerMinor === null ? null : `a designer seat for ${rupees(offers.designerMinor)} a month`];
  const offered = buy.filter((b): b is string => b !== null);
  const seats = `${c.seats.toLocaleString('en-IN')} team ${c.seats === 1 ? 'seat' : 'seats'}`;
  const tail = offered.length === 0 ? 'See Plans & pricing.' : `Add ${offered.join(', or ')} on Payments, or see Plans & pricing.`;
  return refusal(PLAN_LIMIT_ERROR, `Your plan, ${name}, has ${seats}, and ${c.used.toLocaleString('en-IN')} ${c.used === 1 ? 'is' : 'are'} in use. ${tail}`);
}

/** Whole days left until `end`, counted up: 14 on the day a trial starts. */
export function daysLeft(end: Date, now: Date): number {
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000));
}
