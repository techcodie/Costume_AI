/**
 * PLANS AND LIMITS — Update 5, Prompt 11 (D14, D33).
 *
 *   GET  /v1/billing/plans    the plans, one source (billing/plans.ts)
 *   GET  /v1/usage            this organisation's plan, status, use and limits
 *
 * What a studio holds is read from the `org_usage` view (0128), and the
 * status that applies is worked out from the subscription and the clock
 * (billing/state.ts): a trial that has run out is read-only from that
 * moment, and the first request that notices writes it down.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { GB, PAID_PLANS, PLANS, PLAN_COLOURS, PLAN_NAMES, TRIAL_DAYS, limitsFor } from '../billing/plans.js';
import { daysLeft, effectiveStatus, readOnlySentence, readSubscription, readUsage, settleStatus, type Subscription } from '../billing/state.js';

const day = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** What the banner under the Menu bar says, if anything. */
export function bannerFor(sub: Subscription, status: ReturnType<typeof effectiveStatus>, now: Date): { tone: 'info' | 'warn' | 'stop'; text: string } | null {
  const name = PLAN_NAMES[sub.plan];
  if (status.status === 'read_only' && status.reason !== null) return { tone: 'stop', text: readOnlySentence(sub.plan, status.reason) };
  if (status.status === 'trialing' && sub.trialEndsAt !== null) {
    const n = daysLeft(sub.trialEndsAt, now);
    return { tone: n <= 3 ? 'warn' : 'info', text: `Your ${name} trial ends in ${n} ${n === 1 ? 'day' : 'days'}` };
  }
  if (status.status === 'past_due') return { tone: 'warn', text: `The last payment for your ${name} plan did not go through. Razorpay will try again; if it keeps failing, choose your plan again on Plans & pricing.` };
  if (status.status === 'cancelled' && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your ${name} plan was cancelled and ends on ${day(sub.currentPeriodEnd)}.` };
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your ${name} plan ends on ${day(sub.currentPeriodEnd)}, as you asked.` };
  if (sub.scheduledPlan !== null && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your plan changes to ${PLAN_NAMES[sub.scheduledPlan]} on ${day(sub.currentPeriodEnd)}.` };
  return null;
}

export async function usageView(tx: OrgTx, now: Date): Promise<Record<string, unknown>> {
  const sub = await readSubscription(tx);
  const status = await settleStatus(tx, sub, now);
  const usage = await readUsage(tx);
  const limits = limitsFor(sub.plan, sub.customLimits);
  return {
    plan: { key: sub.plan, name: PLAN_NAMES[sub.plan], colour: PLAN_COLOURS[sub.plan] },
    status: status.status,
    readOnly: status.status === 'read_only',
    trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
    trialDaysLeft: status.status === 'trialing' && sub.trialEndsAt !== null ? daysLeft(sub.trialEndsAt, now) : null,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    scheduledPlan: sub.scheduledPlan === null ? null : { key: sub.scheduledPlan, name: PLAN_NAMES[sub.scheduledPlan] },
    paying: sub.razorpaySubscriptionId !== null && (status.status === 'active' || status.status === 'past_due'),
    limits: { ...limits, storageBytes: limits.storageGb * GB },
    usage: {
      storageBytes: usage.storageBytes, generations: usage.generations, scripts: usage.scripts, productions: usage.productions,
      periodStart: usage.periodStart.toISOString(), periodEnd: usage.periodEnd.toISOString(),
    },
    banner: bannerFor(sub, status, now),
  };
}

export function registerPlans(app: FastifyInstance, orgRoute: OrgRouteWrapper, options: { now?: () => Date } = {}): void {
  const now = options.now ?? (() => new Date());

  app.get('/v1/billing/plans', orgRoute(async () => ({
    plans: PAID_PLANS.map((k) => {
      const p = PLANS[k];
      return { key: p.key, name: p.name, priceInr: p.priceInr, limits: p.limits, colour: p.colour };
    }),
    trialDays: TRIAL_DAYS,
  })));

  app.get('/v1/usage', orgRoute(async ({ tx }) => usageView(tx, now())));
}
