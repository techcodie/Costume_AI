/**
 * PLANS, PAYMENTS AND LIMITS — Update 5, Prompt 11 (D14, D33, D38).
 *
 *   GET  /v1/billing/plans                 the plans, one source (billing/plans.ts)
 *   GET  /v1/usage                         this organisation's plan, status, use and limits
 *   GET  /v1/billing/profile               the billing profile, and the GST states
 *   PUT  /v1/billing/profile               set it (owner or admin)
 *   POST /v1/billing/checkout {plan}       start paying: a Razorpay subscription, and what Checkout needs
 *   POST /v1/billing/checkout/verify       Checkout's handler: the signed payment, checked
 *   POST /v1/billing/change {plan}         upgrade now, or downgrade at the period's end
 *   POST /v1/billing/cancel                cancel at the end of this period
 *   GET  /v1/billing/invoices              the invoices issued
 *   GET  /v1/billing/invoices/:id/pdf      one invoice's PDF
 *   POST /v1/billing/webhooks/razorpay     Razorpay's deliveries, signed (no session)
 *
 * What a studio holds is read from the `org_usage` view (0128), and the
 * status that applies is worked out from the subscription and the clock
 * (billing/state.ts): a trial that has run out is read-only from that
 * moment, and the first request that notices writes it down.
 *
 * The webhook is the authority on payment: Checkout's handler shows the
 * person their new plan at once, and the webhook's `subscription.charged`
 * issues the invoice and mails the receipt. A delivery is recorded by its
 * event id in the same transaction that applies it, so a repeat changes
 * nothing and a failure leaves no record, and Razorpay's retry applies it.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import type postgres from 'postgres';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { withOrgContext, type Membership, type OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { GST_PERCENT, GST_STATES, GSTIN, isGstState, withGstMinor } from '../billing/gst.js';
import { InvoiceCannotIssue, issueInvoice, mailReceipt, readBillingProfile, readCompany } from '../billing/invoice.js';
import { GB, PAID_PLANS, PLANS, PLAN_COLOURS, PLAN_NAMES, TRIAL_DAYS, isPaidPlan, limitsFor, planRank, type PaidPlan, type PlanKey } from '../billing/plans.js';
import {
  cancelSubscription, changeSubscriptionPlan, createSubscription, fetchSubscription, paymentSignatureValid,
  planOfRazorpayPlan, toSubscription, webhookSignatureValid, type RazorpayConfig, type RazorpaySubscription,
} from '../billing/razorpay.js';
import { daysLeft, effectiveStatus, holdSentence, readOnlySentence, readSubscription, readUsage, settleStatus, studioHold, type Subscription } from '../billing/state.js';

export interface BillingOptions { razorpay: RazorpayConfig | null }

export const PAYMENTS_NOT_SET_UP = 'Payments are not set up yet';
const MAY_PAY = new Set<Membership['role']>(['owner', 'admin']);
const NOT_YOURS = 'Only the studio’s owner or an admin can change its plan or billing.';
const LEGAL_KEYS = ['legal.terms', 'legal.privacy', 'legal.refunds'] as const;

const day = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Whether this server can take a payment now, and if not, the sentence that says why. */
async function paymentsState(tx: OrgTx, razorpay: RazorpayConfig | null): Promise<{ offered: boolean; why: string | null }> {
  if (razorpay === null) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}.` };
  const company = await readCompany(tx);
  if (!company.ok) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}: the company’s GST details are not set.` };
  const legal = await tx<{ key: string }[]>`select key from platform_settings where key = any(${LEGAL_KEYS as unknown as string[]}) and value is not null`;
  if (legal.length < LEGAL_KEYS.length) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}: the terms of service, privacy policy and refund policy are being prepared.` };
  return { offered: true, why: null };
}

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

export async function usageView(tx: OrgTx, razorpay: RazorpayConfig | null, now: Date): Promise<Record<string, unknown>> {
  const sub = await readSubscription(tx);
  const status = await settleStatus(tx, sub, now);
  const usage = await readUsage(tx);
  const limits = limitsFor(sub.plan, sub.customLimits);
  // Prompt 16: a closing studio, or read-only imposed by the platform team, is read-only whatever the plan says.
  const hold = await studioHold(tx);
  return {
    plan: { key: sub.plan, name: PLAN_NAMES[sub.plan], colour: PLAN_COLOURS[sub.plan] },
    status: status.status,
    readOnly: hold !== null || status.status === 'read_only',
    hold: hold === null ? null : hold.kind,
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
    banner: hold === null ? bannerFor(sub, status, now) : { tone: 'stop', text: holdSentence(hold) },
    payments: await paymentsState(tx, razorpay),
  };
}

interface ProfileBody { legalName: string; gstin: string | null; addressLine1: string; addressLine2: string | null; city: string; state: string; pin: string }

function readProfile(body: unknown): { ok: true; value: ProfileBody } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, error: 'body must be an object' };
  const b = body as Record<string, unknown>;
  const allowed = ['legalName', 'gstin', 'addressLine1', 'addressLine2', 'city', 'state', 'pin'];
  const unknown = Object.keys(b).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) return { ok: false, error: `unknown field(s): ${unknown.join(', ')}` };
  const text = (k: string, max: number, optional = false): string | null | undefined => {
    const v = b[k];
    if ((v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) && optional) return null;
    if (typeof v !== 'string' || v.trim() === '' || v.trim().length > max) return undefined;
    return v.trim();
  };
  const legalName = text('legalName', 200);
  if (legalName === undefined || legalName === null) return { ok: false, error: 'The legal name is needed: the business or person the invoices are made out to (up to 200 characters).' };
  const addressLine1 = text('addressLine1', 200);
  if (addressLine1 === undefined || addressLine1 === null) return { ok: false, error: 'The first line of the address is needed (up to 200 characters).' };
  const addressLine2 = text('addressLine2', 200, true);
  if (addressLine2 === undefined) return { ok: false, error: 'The second line of the address is up to 200 characters.' };
  const city = text('city', 100);
  if (city === undefined || city === null) return { ok: false, error: 'The city is needed (up to 100 characters).' };
  const state = b['state'];
  if (!isGstState(state)) return { ok: false, error: 'Choose the state or union territory from the list.' };
  const pin = typeof b['pin'] === 'string' ? b['pin'].trim() : '';
  if (!/^[1-9][0-9]{5}$/.test(pin)) return { ok: false, error: 'A PIN code is six digits and does not start with 0.' };
  const rawGstin = b['gstin'];
  const gstin = typeof rawGstin === 'string' && rawGstin.trim() !== '' ? rawGstin.trim().toUpperCase() : null;
  if (gstin !== null && !GSTIN.test(gstin)) return { ok: false, error: 'That is not a GSTIN: fifteen characters, starting with the two digits of its state.' };
  if (gstin !== null && gstin.slice(0, 2) !== state) return { ok: false, error: `A GSTIN starts with its state’s code: this one is from ${GST_STATES[gstin.slice(0, 2)] ?? 'another state'}, and the address is in ${GST_STATES[state]}.` };
  return { ok: true, value: { legalName, gstin, addressLine1, addressLine2, city, state, pin } };
}

/** Our record, brought up to what Razorpay says the subscription is. */
async function applyRazorpay(tx: OrgTx, razorpay: RazorpayConfig, rz: RazorpaySubscription, status: 'active' | 'past_due' | 'cancelled' | 'read_only'): Promise<PaidPlan | null> {
  const plan = planOfRazorpayPlan(razorpay, rz.planId);
  if (plan === null) return null;
  await tx`
    update subscriptions set
      plan = ${plan}, status = ${status}, trial_ends_at = null, custom_limits = null,
      current_period_start = coalesce(${rz.currentStart}, current_period_start),
      current_period_end = coalesce(${rz.currentEnd}, current_period_end),
      razorpay_customer_id = coalesce(${rz.customerId}, razorpay_customer_id),
      scheduled_plan = case when scheduled_plan = ${plan} then null else scheduled_plan end,
      cancel_at_period_end = case when ${status} = 'cancelled' then false else cancel_at_period_end end,
      updated_at = now()
    where razorpay_subscription_id = ${rz.id}`;
  return plan;
}

function razorpayRefused(reply: DeferredReply | FastifyReply, answer: { kind: 'refused'; description: string } | { kind: 'unavailable' }): DeferredReply | FastifyReply {
  if (answer.kind === 'unavailable') return reply.code(502).send({ error: 'razorpay_unavailable', message: 'Razorpay did not answer. Nothing was changed; try again in a while.' });
  return reply.code(409).send({ error: 'razorpay_refused', message: `Razorpay refused: ${answer.description}` });
}

export function registerPlans(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, sql: postgres.Sql, options: BillingOptions & { now?: () => Date }): void {
  const { razorpay } = options;
  const now = options.now ?? (() => new Date());

  app.get('/v1/billing/plans', orgRoute(async ({ tx }) => ({
    plans: PAID_PLANS.map((k) => {
      const p = PLANS[k];
      return { key: p.key, name: p.name, priceInr: p.priceInr, withGstMinor: withGstMinor(p.priceInr).totalMinor, limits: p.limits, colour: p.colour };
    }),
    gstPercent: GST_PERCENT,
    trialDays: TRIAL_DAYS,
    payments: await paymentsState(tx, razorpay),
  })));

  app.get('/v1/usage', orgRoute(async ({ tx }) => usageView(tx, razorpay, now())));

  app.get('/v1/billing/profile', orgRoute(async ({ tx }) => ({
    profile: await readBillingProfile(tx),
    states: Object.entries(GST_STATES).map(([code, name]) => ({ code, name })),
  })));

  app.put('/v1/billing/profile', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const parsed = readProfile(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: 'invalid_profile', message: parsed.error });
    const p = parsed.value;
    await tx`
      insert into billing_profiles (org_id, legal_name, gstin, address_line1, address_line2, city, state, pin, updated_by)
      values (${membership.orgId}, ${p.legalName}, ${p.gstin}, ${p.addressLine1}, ${p.addressLine2}, ${p.city}, ${p.state}, ${p.pin}, ${membership.userId})
      on conflict (org_id) do update set legal_name = excluded.legal_name, gstin = excluded.gstin, address_line1 = excluded.address_line1,
        address_line2 = excluded.address_line2, city = excluded.city, state = excluded.state, pin = excluded.pin,
        updated_by = excluded.updated_by, updated_at = now()`;
    return { profile: await readBillingProfile(tx) };
  }));

  app.post('/v1/billing/checkout', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const plan = body['plan'];
    if (!isPaidPlan(plan)) return reply.code(400).send({ error: 'plan must be plus, gold or platinum' });
    const payments = await paymentsState(tx, razorpay);
    if (!payments.offered || razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: payments.why });
    const sub = await readSubscription(tx);
    const status = effectiveStatus(sub, now());
    if (sub.plan === 'student') return reply.code(409).send({ error: 'student_plan', message: 'The Student plan is free, so there is nothing to pay.' });
    if (sub.razorpaySubscriptionId !== null && (status.status === 'active' || status.status === 'past_due')) {
      return reply.code(409).send({ error: 'already_paying', message: `You already pay for ${PLAN_NAMES[sub.plan]}. Change the plan instead.` });
    }
    const profile = await readBillingProfile(tx);
    if (profile === null) return reply.code(409).send({ error: 'no_billing_profile', message: 'Add your billing details first, in Account › Billing: an invoice needs a name and an address.' });
    const created = await createSubscription(razorpay, plan, { org_id: membership.orgId, plan });
    if (created.kind !== 'ok') return razorpayRefused(reply, created);
    await tx`update subscriptions set razorpay_subscription_id = ${created.value.id}, updated_at = now()`;
    const [me] = await tx<{ email: string; display_name: string | null }[]>`select email, display_name from users where id = ${membership.userId}::uuid`;
    return reply.code(201).send({
      checkoutUrl: razorpay.checkoutUrl,
      options: {
        key: razorpay.keyId,
        subscription_id: created.value.id,
        name: 'Costume AI',
        description: `${PLANS[plan].name} plan — ₹${PLANS[plan].priceInr.toLocaleString('en-IN')} a month + ${GST_PERCENT}% GST`,
        prefill: { name: me?.display_name ?? profile.legalName, email: me?.email ?? '' },
        notes: { org_id: membership.orgId, plan },
        theme: { color: PLANS[plan].colour },
      },
    });
  }));

  app.post('/v1/billing/checkout/verify', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    if (razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: `${PAYMENTS_NOT_SET_UP}.` });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const paymentId = body['razorpay_payment_id'];
    const given = body['razorpay_subscription_id'];
    const signature = body['razorpay_signature'];
    if (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]{1,40}$/.test(paymentId)) return reply.code(400).send({ error: 'razorpay_payment_id is missing' });
    const sub = await readSubscription(tx);
    // The id THIS server stored — never the browser's — is what the signature must cover.
    if (sub.razorpaySubscriptionId === null || given !== sub.razorpaySubscriptionId) return reply.code(400).send({ error: 'payment_not_ours', message: 'That payment is not for this studio’s subscription.' });
    if (!paymentSignatureValid(paymentId, sub.razorpaySubscriptionId, signature, razorpay.keySecret)) {
      return reply.code(400).send({ error: 'bad_signature', message: 'The payment’s signature did not check out, so nothing was changed.' });
    }
    const fetched = await fetchSubscription(razorpay, sub.razorpaySubscriptionId);
    if (fetched.kind !== 'ok') return razorpayRefused(reply, fetched);
    const plan = await applyRazorpay(tx, razorpay, fetched.value, 'active');
    if (plan === null) return reply.code(502).send({ error: 'unknown_plan', message: 'Razorpay names a plan this server is not set up for.' });
    return usageView(tx, razorpay, now());
  }));

  app.post('/v1/billing/change', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    if (razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: `${PAYMENTS_NOT_SET_UP}.` });
    const plan = ((request.body ?? {}) as Record<string, unknown>)['plan'];
    if (!isPaidPlan(plan)) return reply.code(400).send({ error: 'plan must be plus, gold or platinum' });
    const sub = await readSubscription(tx);
    const status = effectiveStatus(sub, now());
    if (sub.razorpaySubscriptionId === null || !isPaidPlan(sub.plan) || (status.status !== 'active' && status.status !== 'past_due')) {
      return reply.code(409).send({ error: 'not_paying', message: 'There is no paid plan to change. Choose a plan to start one.' });
    }
    if (plan === sub.plan) return reply.code(409).send({ error: 'same_plan', message: `You are already on ${PLAN_NAMES[plan]}.` });
    const upgrade = planRank(plan) > planRank(sub.plan);
    const changed = await changeSubscriptionPlan(razorpay, sub.razorpaySubscriptionId, plan, upgrade ? 'now' : 'cycle_end');
    if (changed.kind === 'refused') {
      return reply.code(409).send({ error: 'razorpay_refused', message: `Razorpay could not change this subscription (${changed.description}). A subscription set up with UPI cannot be changed: cancel it at the end of the period and choose the new plan then.` });
    }
    if (changed.kind !== 'ok') return razorpayRefused(reply, changed);
    if (upgrade) {
      await tx`update subscriptions set plan = ${plan}, scheduled_plan = null, cancel_at_period_end = false,
                 current_period_start = coalesce(${changed.value.currentStart}, current_period_start),
                 current_period_end = coalesce(${changed.value.currentEnd}, current_period_end), updated_at = now()`;
    } else {
      await tx`update subscriptions set scheduled_plan = ${plan}, updated_at = now()`;
    }
    return { change: upgrade ? 'now' : 'period_end', usage: await usageView(tx, razorpay, now()) };
  }));

  app.post('/v1/billing/cancel', orgRoute(async ({ tx, membership, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    if (razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: `${PAYMENTS_NOT_SET_UP}.` });
    const sub = await readSubscription(tx);
    if (sub.razorpaySubscriptionId === null || (sub.status !== 'active' && sub.status !== 'past_due')) {
      return reply.code(409).send({ error: 'not_paying', message: 'There is no paid plan to cancel.' });
    }
    if (sub.cancelAtPeriodEnd) return reply.code(409).send({ error: 'already_cancelling', message: 'This plan is already set to end with this period.' });
    const cancelled = await cancelSubscription(razorpay, sub.razorpaySubscriptionId, true);
    if (cancelled.kind !== 'ok') return razorpayRefused(reply, cancelled);
    await tx`update subscriptions set cancel_at_period_end = true, scheduled_plan = null,
               current_period_end = coalesce(${cancelled.value.currentEnd}, current_period_end), updated_at = now()`;
    return usageView(tx, razorpay, now());
  }));

  app.get('/v1/billing/invoices', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; number: string; plan: PlanKey; period_start: Date; period_end: Date; subtotal_minor: string; cgst_minor: string; sgst_minor: string; igst_minor: string; total_minor: string; issued_at: Date; pdf_file_id: string | null }[]>`
      select id, number, plan, period_start, period_end, subtotal_minor::text, cgst_minor::text, sgst_minor::text, igst_minor::text,
             total_minor::text, issued_at, pdf_file_id
      from invoices order by issued_at desc, number desc`;
    return {
      invoices: rows.map((r) => ({
        id: r.id, number: r.number, plan: { key: r.plan, name: PLAN_NAMES[r.plan] },
        periodStart: r.period_start.toISOString(), periodEnd: r.period_end.toISOString(),
        subtotalMinor: Number(r.subtotal_minor), cgstMinor: Number(r.cgst_minor), sgstMinor: Number(r.sgst_minor), igstMinor: Number(r.igst_minor),
        totalMinor: Number(r.total_minor), currency: 'INR', issuedAt: r.issued_at.toISOString(), hasPdf: r.pdf_file_id !== null,
      })),
    };
  }));

  app.get('/v1/billing/invoices/:id/pdf', orgRoute(async ({ tx, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply.code(404).send({ error: 'invoice not found' });
    const [row] = await tx<{ number: string; storage_key: string | null }[]>`
      select i.number, f.storage_key from invoices i left join org_files f on f.id = i.pdf_file_id where i.id = ${id}::uuid`;
    if (row === undefined || row.storage_key === null) return reply.code(404).send({ error: 'invoice not found' });
    const bytes = await storage.get(row.storage_key);
    reply.header('content-type', 'application/pdf');
    reply.header('content-disposition', `attachment; filename="invoice-${row.number.replace(/\//g, '-')}.pdf"`);
    reply.header('x-content-type-options', 'nosniff');
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /*
   * THE WEBHOOK. No session: the signature is the credential, over the raw
   * body, so this route reads its body as bytes in its own scope.
   */
  app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) => { done(null, body); });
    scope.post('/v1/billing/webhooks/razorpay', { bodyLimit: 1024 * 1024 }, async (request, reply) => {
      if (razorpay === null || razorpay.webhookSecret === null) return reply.code(503).send({ error: 'payments_not_set_up' });
      const raw = request.body;
      if (!Buffer.isBuffer(raw) || !webhookSignatureValid(raw, request.headers['x-razorpay-signature'], razorpay.webhookSecret)) {
        return reply.code(400).send({ error: 'bad_signature' });
      }
      const eventId = request.headers['x-razorpay-event-id'];
      if (typeof eventId !== 'string' || eventId.trim() === '' || eventId.length > 100) return reply.code(400).send({ error: 'no event id' });
      let event: { event?: unknown; payload?: { subscription?: { entity?: Record<string, unknown> }; payment?: { entity?: Record<string, unknown> } } };
      try { event = JSON.parse(raw.toString('utf8')) as typeof event; } catch { return reply.code(400).send({ error: 'not JSON' }); }
      const name = typeof event.event === 'string' && /^[a-z_]+\.[a-z_]+$/.test(event.event) ? event.event : null;
      if (name === null) return reply.code(400).send({ error: 'no event name' });
      const entity = event.payload?.subscription?.entity;
      const rz = entity === undefined ? null : toSubscription(entity);

      const [owner] = rz === null ? [] : await sql<{ org: string | null; acting: string | null }[]>`select org_id as org, owner_id as acting from app.billing_org_of(${rz.id})`;
      if (rz === null || owner?.org == null || owner.acting == null) {
        await sql`select app.billing_event_record(${eventId}, ${name}, null, ${rz?.id ?? null}, 'unmatched')`;
        return reply.code(200).send({ outcome: 'unmatched' });
      }
      const orgId = owner.org;
      const ownerId = owner.acting;
      try {
        const outcome = await withOrgContext(sql, ownerId, orgId, async (tx) => {
          const [fresh] = await tx<{ fresh: boolean }[]>`select app.billing_event_record(${eventId}, ${name}, ${orgId}::uuid, ${rz.id}, 'received') as fresh`;
          if (fresh?.fresh !== true) return 'duplicate';
          let result: 'applied' | 'ignored' | 'failed' = 'applied';
          if (name === 'subscription.activated' || name === 'subscription.charged' || name === 'subscription.updated' || name === 'subscription.resumed') {
            const plan = await applyRazorpay(tx, razorpay, rz, 'active');
            if (plan === null) {
              request.log.error({ event: name }, 'a Razorpay plan id this server is not set up for');
              result = 'failed';
            } else if (name === 'subscription.charged') {
              const payment = event.payload?.payment?.entity ?? {};
              const amount = payment['amount'];
              const paymentId = payment['id'];
              if (payment['currency'] !== 'INR' || typeof amount !== 'number' || !Number.isInteger(amount) || typeof paymentId !== 'string' || rz.currentStart === null || rz.currentEnd === null) {
                request.log.error({ event: name }, 'a charge without an INR amount, a payment id or its period');
                result = 'failed';
              } else {
                const invoice = await issueInvoice(tx, storage, { orgId, userId: ownerId }, { plan, periodStart: rz.currentStart, periodEnd: rz.currentEnd, chargedMinor: amount, paymentId });
                if (invoice.issued) {
                  const [to] = await tx<{ email: string }[]>`select email from users where id = ${ownerId}::uuid`;
                  if (to !== undefined) await mailReceipt(tx, { orgId, userId: ownerId }, to.email, invoice, plan);
                }
              }
            }
          } else if (name === 'subscription.pending' || name === 'payment.failed') {
            await tx`update subscriptions set status = 'past_due', updated_at = now() where razorpay_subscription_id = ${rz.id} and status in ('active','past_due')`;
          } else if (name === 'subscription.halted') {
            await tx`update subscriptions set status = 'read_only', updated_at = now() where razorpay_subscription_id = ${rz.id}`;
          } else if (name === 'subscription.cancelled' || name === 'subscription.completed') {
            await tx`update subscriptions set status = 'cancelled', cancel_at_period_end = false, scheduled_plan = null,
                       current_period_end = coalesce(${rz.currentEnd}, current_period_end, now()),
                       current_period_start = coalesce(current_period_start, ${rz.currentStart}, now() - interval '1 second'),
                       updated_at = now()
                     where razorpay_subscription_id = ${rz.id}`;
          } else {
            result = 'ignored';
          }
          await tx`select app.billing_event_outcome(${eventId}, ${result})`;
          return result;
        });
        return reply.code(200).send({ outcome });
      } catch (error) {
        if (error instanceof InvoiceCannotIssue) {
          // Not recorded, so Razorpay's next delivery issues it once the details are set.
          request.log.error({ err: error.message }, 'an invoice could not be issued; Razorpay will deliver the charge again');
          return reply.code(503).send({ error: 'invoice_cannot_issue', message: error.message });
        }
        throw error;
      }
    });
  });
}
