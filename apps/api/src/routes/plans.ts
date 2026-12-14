/**
 * PLANS, PAYMENTS AND LIMITS — Update 5, Prompt 11 (D14, D33, D38).
 *
 *   GET  /v1/billing/plans                 the plans: limits from billing/plans.ts, names and prices from the catalogue (0192)
 *   GET  /v1/usage                         this organisation's plan, status, use and limits
 *   GET  /v1/billing/profile               the billing profile, and the GST states
 *   PUT  /v1/billing/profile               set it (owner or admin)
 *   POST /v1/billing/checkout {plan, cycle?}  start paying, monthly (the default) or yearly: a Razorpay
 *                                          subscription on the Razorpay plan for that price, and what Checkout needs
 *   POST /v1/billing/checkout/verify       Checkout's handler: the signed payment, checked
 *   POST /v1/billing/change {plan}         upgrade now, or downgrade at the period's end, on the same cycle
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
 * The webhook also carries one-off payments (credits, add-ons, the Shop,
 * the Marketplace, rentals: billing/orders.ts), as `order.paid` and
 * `payment.captured` for an order this server made.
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
import { sendWelcomeToUser, tryWelcome } from '../marketing/welcome.js';
import { withOrgContext, type Membership, type OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { entryOf, isUpgrade, namesOf, priceOf, readCatalogue, withGst, type CatalogueEntry } from '../billing/catalogue.js';
import { GST_PERCENT, GST_STATES, GSTIN, isGstState } from '../billing/gst.js';
import { InvoiceCannotIssue, issueInvoice, mailReceipt, readBillingProfile, readCompany } from '../billing/invoice.js';
import { orderDelivery } from '../billing/orders.js';
import { CREDITS_PER_IMAGE, GB, PLANS, PLAN_COLOURS, STARTER_LIMITS, TRIAL_DAYS, creditsOf, isCycle, isPaidPlan, limitsFor, type Cycle, type PaidPlan, type PlanKey } from '../billing/plans.js';
import {
  cancelSubscription, changeSubscriptionPlan, createPlan, createSubscription, fetchSubscription, paymentSignatureValid,
  planOfRazorpayPlan, toSubscription, webhookSignatureValid, type RazorpayAnswer, type RazorpayConfig, type RazorpaySubscription,
} from '../billing/razorpay.js';
import {
  addonStorageGb, currentSubscription, daysLeft, holdSentence, isPaying, lapseSentence, readSubscription, readUsage, seatCount, studioHold,
  type LapseReason, type Subscription,
} from '../billing/state.js';

export interface BillingOptions { razorpay: RazorpayConfig | null }

export const PAYMENTS_NOT_SET_UP = 'Payments are not set up yet';
const MAY_PAY = new Set<Membership['role']>(['owner', 'admin']);
const NOT_YOURS = 'Only the studio’s owner or an admin can change its plan or billing.';
const LEGAL_KEYS = ['legal.terms', 'legal.privacy', 'legal.refunds'] as const;

const day = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Whether this server can take a payment now, and if not, the sentence that says why. */
export async function paymentsState(tx: OrgTx, razorpay: RazorpayConfig | null): Promise<{ offered: boolean; why: string | null }> {
  if (razorpay === null) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}.` };
  const company = await readCompany(tx);
  if (!company.ok) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}: the company’s GST details are not set.` };
  const legal = await tx<{ key: string }[]>`select key from platform_settings where key = any(${LEGAL_KEYS as unknown as string[]}) and value is not null`;
  if (legal.length < LEGAL_KEYS.length) return { offered: false, why: `${PAYMENTS_NOT_SET_UP}: the terms of service, privacy policy and refund policy are being prepared.` };
  return { offered: true, why: null };
}

/** What the banner under the Menu bar says, if anything. `names` are the catalogue's (billing/catalogue.ts). */
export function bannerFor(sub: Subscription, lapsed: { reason: LapseReason; from: PlanKey } | null, now: Date, names: Readonly<Record<PlanKey, string>>): { tone: 'info' | 'warn' | 'stop'; text: string } | null {
  const name = names[sub.plan];
  // The request that found the lapse says what happened; every later one says where the studio is.
  if (lapsed !== null) return { tone: 'warn', text: lapseSentence(names[lapsed.from], lapsed.reason) };
  if (sub.plan === 'starter') return { tone: 'info', text: 'Your studio is on Starter, the free plan. Choose a plan for more seats, image credits, space and productions. See Plans & pricing.' };
  if (sub.status === 'trialing' && sub.trialEndsAt !== null) {
    const n = daysLeft(sub.trialEndsAt, now);
    return { tone: n <= 3 ? 'warn' : 'info', text: `Your ${name} trial ends in ${n} ${n === 1 ? 'day' : 'days'}` };
  }
  if (sub.status === 'past_due') return { tone: 'warn', text: `The last payment for your ${name} plan did not go through. Razorpay will try again; if it keeps failing, choose your plan again on Plans & pricing.` };
  if (sub.status === 'cancelled' && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your ${name} plan was cancelled and ends on ${day(sub.currentPeriodEnd)}.` };
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your ${name} plan ends on ${day(sub.currentPeriodEnd)}, as you asked.` };
  if (sub.scheduledPlan !== null && sub.currentPeriodEnd !== null) return { tone: 'info', text: `Your plan changes to ${names[sub.scheduledPlan]} on ${day(sub.currentPeriodEnd)}.` };
  return null;
}

/** A plan's limits as an answer carries them: the credits each month's images are, beside the images. */
export function limitsAnswer(limits: ReturnType<typeof limitsFor>): Record<string, unknown> {
  return { ...limits, credits: creditsOf(limits) };
}

export async function usageView(tx: OrgTx, razorpay: RazorpayConfig | null, now: Date): Promise<Record<string, unknown>> {
  const before = await readSubscription(tx);
  const { sub, lapsed } = await currentSubscription(tx, now);
  const usage = await readUsage(tx);
  const limits = limitsFor(sub.plan, sub.customLimits);
  // Prompt 16: a closing studio, or read-only imposed by the platform team, is read-only whatever the plan says.
  const hold = await studioHold(tx);
  const names = namesOf(await readCatalogue(tx));
  // Space on top of the plan: the platform team's (0173) and the add-ons running now (0192).
  const addedStorageGb = (sub.extraStorageGb ?? 0) + await addonStorageGb(tx, now);
  const seats = await seatCount(tx, now);
  return {
    plan: { key: sub.plan, name: names[sub.plan], colour: PLAN_COLOURS[sub.plan] },
    cycle: sub.billingCycle,
    status: sub.status,
    readOnly: hold !== null,
    hold: hold === null ? null : hold.kind,
    trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
    trialDaysLeft: sub.status === 'trialing' && sub.trialEndsAt !== null ? daysLeft(sub.trialEndsAt, now) : null,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    scheduledPlan: sub.scheduledPlan === null ? null : { key: sub.scheduledPlan, name: names[sub.scheduledPlan] },
    paying: isPaying(sub),
    creditsPerImage: CREDITS_PER_IMAGE,
    limits: { ...limitsAnswer(limits), storageBytes: limits.storageGb * GB, addedStorageGb, totalStorageBytes: (limits.storageGb + addedStorageGb) * GB },
    seats: { allowed: seats.seats, viewerSeats: seats.viewerSeats, team: seats.team, viewers: seats.viewers, used: seats.used },
    usage: {
      storageBytes: usage.storageBytes, generations: usage.generations, credits: usage.generations * CREDITS_PER_IMAGE, scripts: usage.scripts, productions: usage.productions,
      periodStart: usage.periodStart.toISOString(), periodEnd: usage.periodEnd.toISOString(),
    },
    banner: hold === null ? bannerFor(sub, lapsed === null ? null : { reason: lapsed, from: before.plan }, now, names) : { tone: 'stop', text: holdSentence(hold) },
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

/** Which plan and cycle a Razorpay plan id is: one made for a price (0192), or a legacy monthly one set by hand. */
async function planOfRazorpay(tx: OrgTx, razorpay: RazorpayConfig, razorpayPlanId: string): Promise<{ plan: PaidPlan; cycle: Cycle } | null> {
  const [made] = await tx<{ plan: string; cycle: string }[]>`select plan, cycle from app.razorpay_plan_of(${razorpayPlanId})`;
  if (made !== undefined && isPaidPlan(made.plan) && isCycle(made.cycle)) return { plan: made.plan, cycle: made.cycle };
  const legacy = planOfRazorpayPlan(razorpay, razorpayPlanId);
  return legacy === null ? null : { plan: legacy, cycle: 'monthly' };
}

/** Our record, brought up to what Razorpay says the subscription is. */
async function applyRazorpay(tx: OrgTx, razorpay: RazorpayConfig, rz: RazorpaySubscription, status: 'active' | 'past_due' | 'cancelled' | 'read_only'): Promise<PaidPlan | null> {
  const found = await planOfRazorpay(tx, razorpay, rz.planId);
  if (found === null) return null;
  const { plan, cycle } = found;
  await tx`
    update subscriptions set
      plan = ${plan}, billing_cycle = ${cycle}, status = ${status}, trial_ends_at = null, custom_limits = null,
      current_period_start = coalesce(${rz.currentStart}, current_period_start),
      current_period_end = coalesce(${rz.currentEnd}, current_period_end),
      razorpay_customer_id = coalesce(${rz.customerId}, razorpay_customer_id),
      scheduled_plan = case when scheduled_plan = ${plan} then null else scheduled_plan end,
      cancel_at_period_end = case when ${status} = 'cancelled' then false else cancel_at_period_end end,
      updated_at = now()
    where razorpay_subscription_id = ${rz.id}`;
  return plan;
}

/**
 * The same, and sir's paid-membership welcome email (0215) when this is the moment the studio became a paid
 * membership: not paying before Razorpay's word, paying after. Sent to the person acting (the payer at checkout,
 * the owner on a webhook), only while the admin has that welcome switched On, and never at the cost of the payment.
 */
async function applyRazorpayAndWelcome(tx: OrgTx, who: { orgId: string; userId: string }, razorpay: RazorpayConfig, rz: RazorpaySubscription,
  welcome: { publicUrl: string; log: (line: string) => void }): Promise<PaidPlan | null> {
  const [before] = await tx<{ paid: boolean }[]>`select app.mk_org_paid(${who.orgId}::uuid) as paid`;
  const plan = await applyRazorpay(tx, razorpay, rz, 'active');
  if (plan === null || before?.paid === true) return plan;
  const [after] = await tx<{ paid: boolean }[]>`select app.mk_org_paid(${who.orgId}::uuid) as paid`;
  if (after?.paid === true) await tryWelcome(tx, welcome.log, (sp) => sendWelcomeToUser(sp, who, 'paid', who.userId, welcome.publicUrl));
  return plan;
}

/**
 * The Razorpay plan that charges this plan's price for this cycle, GST included: the one kept for that price,
 * or one made now and kept. An administrator's new price is a new Razorpay plan.
 */
async function razorpayPlanFor(tx: OrgTx, razorpay: RazorpayConfig, entry: CatalogueEntry, cycle: Cycle): Promise<RazorpayAnswer<string>> {
  const amount = withGst(priceOf(entry, cycle)).totalMinor;
  const [kept] = await tx<{ id: string | null }[]>`select app.razorpay_plan_for(${entry.key}, ${cycle}, ${amount}) as id`;
  if (kept?.id != null) return { kind: 'ok', value: kept.id };
  const made = await createPlan(razorpay, { cycle, amountMinor: amount, name: `Costume AI ${entry.name}, ${cycle}`, notes: { plan: entry.key, cycle } });
  if (made.kind !== 'ok') return made;
  const [recorded] = await tx<{ id: string }[]>`select app.razorpay_plan_record(${made.value}, ${entry.key}, ${cycle}, ${amount}) as id`;
  if (recorded === undefined) throw new Error('impossible: app.razorpay_plan_record returned no row');
  return { kind: 'ok', value: recorded.id };
}

/** "₹1,499 a month" or "₹14,990 a year", before GST. */
const priceWords = (minor: number, cycle: Cycle): string =>
  `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })} a ${cycle === 'yearly' ? 'year' : 'month'}`;

function razorpayRefused(reply: DeferredReply | FastifyReply, answer: { kind: 'refused'; description: string } | { kind: 'unavailable' }): DeferredReply | FastifyReply {
  if (answer.kind === 'unavailable') return reply.code(502).send({ error: 'razorpay_unavailable', message: 'Razorpay did not answer. Nothing was changed; try again in a while.' });
  return reply.code(409).send({ error: 'razorpay_refused', message: `Razorpay refused: ${answer.description}` });
}

export function registerPlans(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, sql: postgres.Sql, options: BillingOptions & { now?: () => Date; publicUrl?: string }): void {
  const publicUrl = options.publicUrl ?? 'http://localhost:3000';
  const { razorpay } = options;
  const now = options.now ?? (() => new Date());

  app.get('/v1/billing/plans', orgRoute(async ({ tx }) => {
    const catalogue = await readCatalogue(tx);
    return {
      plans: catalogue.map((e) => ({
        key: e.key, name: e.name, badge: e.badge, offered: e.offered,
        monthlyMinor: e.monthlyMinor, yearlyMinor: e.yearlyMinor,
        monthlyWithGstMinor: withGst(e.monthlyMinor).totalMinor, yearlyWithGstMinor: withGst(e.yearlyMinor).totalMinor,
        // The month's price in rupees and with GST, as before 0192, for the pages that read them.
        priceInr: e.monthlyMinor / 100, withGstMinor: withGst(e.monthlyMinor).totalMinor,
        limits: limitsAnswer(PLANS[e.key].limits), colour: PLANS[e.key].colour,
      })),
      // The free plan a studio is on without a paid one (sir's Starter): never sold, so never in the catalogue.
      starter: { key: 'starter', name: 'Starter', limits: limitsAnswer(STARTER_LIMITS), colour: PLAN_COLOURS.starter },
      creditsPerImage: CREDITS_PER_IMAGE,
      gstPercent: GST_PERCENT,
      trialDays: TRIAL_DAYS,
      payments: await paymentsState(tx, razorpay),
    };
  }));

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
    const cycle = body['cycle'] === undefined ? 'monthly' : body['cycle'];
    if (!isCycle(cycle)) return reply.code(400).send({ error: 'cycle must be monthly or yearly' });
    const catalogue = await readCatalogue(tx);
    const entry = entryOf(catalogue, plan);
    if (!entry.offered) return reply.code(409).send({ error: 'plan_not_offered', message: `${entry.name} is not offered just now. Choose another plan.` });
    const payments = await paymentsState(tx, razorpay);
    if (!payments.offered || razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: payments.why });
    const { sub } = await currentSubscription(tx, now());
    if (sub.plan === 'student') return reply.code(409).send({ error: 'student_plan', message: 'The Student plan is free, so there is nothing to pay.' });
    if (isPaying(sub)) {
      return reply.code(409).send({ error: 'already_paying', message: `You already pay for ${namesOf(catalogue)[sub.plan]}. Change the plan instead.` });
    }
    const profile = await readBillingProfile(tx);
    if (profile === null) return reply.code(409).send({ error: 'no_billing_profile', message: 'Add your billing details first, in Account › Billing: an invoice needs a name and an address.' });
    const razorpayPlan = await razorpayPlanFor(tx, razorpay, entry, cycle);
    if (razorpayPlan.kind !== 'ok') return razorpayRefused(reply, razorpayPlan);
    const created = await createSubscription(razorpay, razorpayPlan.value, cycle, { org_id: membership.orgId, plan, cycle });
    if (created.kind !== 'ok') return razorpayRefused(reply, created);
    await tx`update subscriptions set razorpay_subscription_id = ${created.value.id}, updated_at = now()`;
    const [me] = await tx<{ email: string; display_name: string | null }[]>`select email, display_name from users where id = ${membership.userId}::uuid`;
    return reply.code(201).send({
      checkoutUrl: razorpay.checkoutUrl,
      options: {
        key: razorpay.keyId,
        subscription_id: created.value.id,
        name: 'Costume AI',
        description: `${entry.name} plan — ${priceWords(priceOf(entry, cycle), cycle)} + ${GST_PERCENT}% GST`,
        prefill: { name: me?.display_name ?? profile.legalName, email: me?.email ?? '' },
        notes: { org_id: membership.orgId, plan, cycle },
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
    const plan = await applyRazorpayAndWelcome(tx, membership, razorpay, fetched.value, { publicUrl, log: (line) => request.log.error(line) });
    if (plan === null) return reply.code(502).send({ error: 'unknown_plan', message: 'Razorpay names a plan this server is not set up for.' });
    return usageView(tx, razorpay, now());
  }));

  app.post('/v1/billing/change', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    if (razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: `${PAYMENTS_NOT_SET_UP}.` });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const plan = body['plan'];
    if (!isPaidPlan(plan)) return reply.code(400).send({ error: 'plan must be plus, gold or platinum' });
    if (body['cycle'] !== undefined && !isCycle(body['cycle'])) return reply.code(400).send({ error: 'cycle must be monthly or yearly' });
    const { sub } = await currentSubscription(tx, now());
    if (!isPaying(sub) || !isPaidPlan(sub.plan) || sub.razorpaySubscriptionId === null) {
      return reply.code(409).send({ error: 'not_paying', message: 'There is no paid plan to change. Choose a plan to start one.' });
    }
    const catalogue = await readCatalogue(tx);
    const names = namesOf(catalogue);
    const cycle: Cycle = sub.billingCycle ?? 'monthly';
    // A Razorpay subscription charges one period; moving between monthly and yearly is a new subscription.
    if (body['cycle'] !== undefined && body['cycle'] !== cycle) {
      return reply.code(409).send({
        error: 'cycle_change',
        message: `Your plan is paid ${cycle}. To pay ${String(body['cycle'])} instead, cancel this plan at the end of its period, then choose the plan again ${String(body['cycle'])}.`,
      });
    }
    if (plan === sub.plan) return reply.code(409).send({ error: 'same_plan', message: `You are already on ${names[plan]}.` });
    const target = entryOf(catalogue, plan);
    if (!target.offered) return reply.code(409).send({ error: 'plan_not_offered', message: `${target.name} is not offered just now. Choose another plan.` });
    const upgrade = isUpgrade(catalogue, sub.plan, plan);
    const razorpayPlan = await razorpayPlanFor(tx, razorpay, target, cycle);
    if (razorpayPlan.kind !== 'ok') return razorpayRefused(reply, razorpayPlan);
    const changed = await changeSubscriptionPlan(razorpay, sub.razorpaySubscriptionId, razorpayPlan.value, upgrade ? 'now' : 'cycle_end');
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
    const { sub } = await currentSubscription(tx, now());
    if (!isPaying(sub) || sub.razorpaySubscriptionId === null) {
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
    const rows = await tx<{ id: string; number: string; plan: PlanKey | null; item: string | null; period_start: Date; period_end: Date; subtotal_minor: string; cgst_minor: string; sgst_minor: string; igst_minor: string; total_minor: string; issued_at: Date; pdf_file_id: string | null }[]>`
      select id, number, plan, item, period_start, period_end, subtotal_minor::text, cgst_minor::text, sgst_minor::text, igst_minor::text,
             total_minor::text, issued_at, pdf_file_id
      from invoices order by issued_at desc, number desc`;
    const names = namesOf(await readCatalogue(tx));
    return {
      invoices: rows.map((r) => ({
        // A plan's invoice names its plan; an add-on's or credits' names its item (0192 invoices_plan_or_item).
        id: r.id, number: r.number, plan: r.plan === null ? null : { key: r.plan, name: names[r.plan] }, item: r.item,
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
      // A one-off payment (0192): an order this server made. Anything else falls through to subscriptions.
      const oneOff = await orderDelivery(sql, storage, { eventId, name, payment: event.payload?.payment?.entity ?? null }, (line) => request.log.error(line));
      if (oneOff !== null) {
        if (oneOff.kind === 'retry') return reply.code(503).send({ error: 'invoice_cannot_issue', message: oneOff.message });
        return reply.code(200).send({ outcome: oneOff.outcome });
      }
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
            const plan = await applyRazorpayAndWelcome(tx, { orgId, userId: ownerId }, razorpay, rz, { publicUrl, log: (line) => request.log.error(line) });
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
                // The plan's name when it was paid for, on the invoice for good.
                const subject = { kind: 'plan' as const, plan, name: namesOf(await readCatalogue(tx))[plan] };
                const invoice = await issueInvoice(tx, storage, { orgId, userId: ownerId }, { subject, periodStart: rz.currentStart, periodEnd: rz.currentEnd, chargedMinor: amount, paymentId });
                if (invoice.issued) {
                  const [to] = await tx<{ email: string }[]>`select email from users where id = ${ownerId}::uuid`;
                  if (to !== undefined) await mailReceipt(tx, { orgId, userId: ownerId }, to.email, invoice, subject);
                }
              }
            }
          } else if (name === 'subscription.pending' || name === 'payment.failed') {
            // A Starter studio holding this id (a checkout it began, or the plan it lapsed from) is not paying it: nothing to mark.
            await tx`update subscriptions set status = 'past_due', updated_at = now() where razorpay_subscription_id = ${rz.id} and status in ('active','past_due') and plan <> 'starter'`;
          } else if (name === 'subscription.halted') {
            // Payments stopped: the next request moves the studio to Starter (billing/state.ts).
            await tx`update subscriptions set status = 'read_only', updated_at = now() where razorpay_subscription_id = ${rz.id} and plan <> 'starter'`;
          } else if (name === 'subscription.cancelled' || name === 'subscription.completed') {
            await tx`update subscriptions set status = 'cancelled', cancel_at_period_end = false, scheduled_plan = null,
                       current_period_end = coalesce(${rz.currentEnd}, current_period_end, now()),
                       current_period_start = coalesce(current_period_start, ${rz.currentStart}, now() - interval '1 second'),
                       updated_at = now()
                     where razorpay_subscription_id = ${rz.id} and plan <> 'starter'`;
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
