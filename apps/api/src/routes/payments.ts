/**
 * PAYMENTS, COMPLETE (0192; sir's 10 December Settings › Billing and Payments).
 *
 *   GET  /v1/billing/extras                   add-ons and credit packs on offer, and this studio's add-ons running now
 *   GET  /v1/billing/wallet                   the credit balance (the ledger's sum), its history, the packs
 *   POST /v1/billing/wallet/topup             {pack} or {amountMinor}: a Razorpay order for credits
 *   POST /v1/billing/addons                   {key, cycle}: a Razorpay order for space, a designer seat or a viewer seat, for a month or a year
 *   GET  /v1/billing/payments                 this studio's one-off payments, newest first
 *   POST /v1/billing/payments/:id/checkout    Checkout again for a payment still waiting (the same Razorpay order)
 *   POST /v1/billing/payments/verify          Checkout's handler: the signed payment, checked, then paid
 *   POST /v1/market/board/:key/buy            {mode, deliverTo, phone?}: buy a piece, paid online to CostumeAI
 *   POST /v1/market/bookings/:id/pay          pay an accepted rental booking: fee, damage cover and deposit
 *
 * Sir's admin panel, Billing & plans and Payouts:
 *   GET  /v1/admin/cms/payments               the plans, add-ons, packs, commission and every Marketplace and rental payment
 *   PUT  /v1/admin/cms/payments/plans/:key    {name, monthlyMinor, yearlyMinor, offered, badge?, reason?}
 *   PUT  /v1/admin/cms/payments/extras/:key   {name, description?, priceMinor, offered, badge?, reason?}
 *   PUT  /v1/admin/cms/payments/commission    {bps, reason?}
 *   POST /v1/admin/cms/payments/payouts       {paymentId, kind, amountMinor, method, reference?, paidOn, note?}
 *
 * No price is ever read from a request: a pack, an add-on, a product, a
 * listing and a booking each carry their own, in the database. A payment is
 * marked paid only through billing/orders.ts, on Razorpay's signature. All
 * Marketplace and rental money is collected to CostumeAI's Razorpay account;
 * what belongs to the seller or lender, less the commission when it was paid
 * (0% unless an administrator sets it), is paid out by a person, who records
 * it here.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { PERIODIC_KINDS, readExtras, withGst, type Extra } from '../billing/catalogue.js';
import { readBillingProfile } from '../billing/invoice.js';
import { InvoiceCannotIssue, addonItem, openPayment, settlePayment, type CheckoutOptions, type Purpose } from '../billing/orders.js';
import { isCycle, isPaidPlan } from '../billing/plans.js';
import { orderSignatureValid, type RazorpayConfig } from '../billing/razorpay.js';
import { addonSeats, addonStorageGb } from '../billing/state.js';
import { CREDITS_PER_IMAGE, walletBalance } from '../billing/wallet.js';
import type { Membership, OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { cms, cmsJson, isReply } from './cms.js';
import { listingIdOf } from './commerce-studio.js';
import { PAYMENTS_NOT_SET_UP, paymentsState } from './plans.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /^\+?[0-9][0-9 ()-]{5,29}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAY_PAY = new Set<Membership['role']>(['owner', 'admin']);
const NOT_YOURS = 'Only the studio’s owner or an admin can buy credits or add-ons.';
const ONLINE_MODES = ['upi', 'card', 'net_banking'] as const;
/** A custom top-up: ₹200 to ₹1,00,000 before GST (sir's wallet takes any amount; these bound it). */
export const TOPUP_MIN_MINOR = 20_000;
export const TOPUP_MAX_MINOR = 10_000_000;
export const PAYOUT_METHODS = { bank_transfer: 'Bank transfer', upi: 'UPI', cheque: 'Cheque', cash: 'Cash', other: 'Other' } as const;

const obj = (b: unknown): Record<string, unknown> => (typeof b === 'object' && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const words = (v: unknown, max: number): string | null => (typeof v === 'string' && !v.includes('\u0000') && v.trim() !== '' && v.trim().length <= max ? v.trim() : null);
const wholeMinor = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const rupeeWords = (minor: number): string => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
/** Optional words: absent or blank is null; anything else must be usable, or it is refused (undefined). */
const optional = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
  return words(v, max) ?? undefined;
};

/** A database refusal as a status and its own sentence; anything else is a fault and is thrown. */
function refusalStatus(error: unknown): number {
  const code = (error as { code?: string }).code;
  return code === '42501' ? 403 : code === 'P0002' ? 404 : code === '22023' || code === '23514' ? 400 : code === '23P01' || code === '23505' ? 409 : 0;
}

/** Thrown inside a savepoint so the order placed in it is undone when Razorpay cannot make the payment. */
export class RazorpayFailed extends Error {
  constructor(readonly answer: { kind: 'refused'; description: string } | { kind: 'unavailable' }) { super('razorpay'); }
}

function razorpaySentence(answer: { kind: 'refused'; description: string } | { kind: 'unavailable' }): { status: number; sentence: string } {
  return answer.kind === 'unavailable'
    ? { status: 502, sentence: 'Razorpay did not answer, so nothing was ordered or charged. Try again in a while.' }
    : { status: 409, sentence: `Razorpay refused: ${answer.description}. Nothing was ordered or charged.` };
}

/**
 * Place something and open its payment in ONE savepoint: when Razorpay cannot make the order, what was
 * placed is undone, so no order waits for a payment that cannot happen. Refusals become a reply whose
 * `error` is the sentence, as the Shop's and the Marketplace's pages print it.
 */
export async function placeAndOpen<T>(
  tx: OrgTx, reply: DeferredReply,
  run: (sp: OrgTx) => Promise<{ placed: T; checkout: CheckoutOptions }>,
): Promise<{ placed: T; checkout: CheckoutOptions } | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as { placed: T; checkout: CheckoutOptions };
  } catch (error) {
    if (error instanceof RazorpayFailed) {
      const r = razorpaySentence(error.answer);
      return reply.code(r.status).send({ error: r.sentence });
    }
    const status = refusalStatus(error);
    if (status === 0) throw error;
    return reply.code(status).send({ error: (error as { message?: string }).message ?? 'refused' });
  }
}

/** The Checkout options for a payment order still waiting, from what was kept when it was opened. */
async function checkoutAgain(tx: OrgTx, razorpay: RazorpayConfig, membership: Membership, id: string): Promise<CheckoutOptions | null> {
  const [o] = await tx<{ id: string; purpose: Purpose; amount_minor: string; razorpay_order_id: string; reference: string | null; credits: number | null }[]>`
    select id, purpose, amount_minor::text, razorpay_order_id, reference, credits from payment_orders
    where id = ${id}::uuid and status = 'created' and user_id = ${membership.userId}::uuid`;
  if (o === undefined) return null;
  const [me] = await tx<{ email: string; display_name: string | null }[]>`select email, display_name from users where id = ${membership.userId}::uuid`;
  return {
    checkoutUrl: razorpay.checkoutUrl,
    paymentId: o.id,
    options: {
      key: razorpay.keyId, order_id: o.razorpay_order_id, amount: Number(o.amount_minor), currency: 'INR', name: 'Costume AI',
      description: describe(o.purpose, o.reference, o.credits),
      prefill: { name: me?.display_name ?? '', email: me?.email ?? '' },
      notes: { org_id: membership.orgId, purpose: o.purpose }, theme: { color: '#14233b' },
    },
  };
}

function describe(purpose: Purpose, reference: string | null, credits: number | null): string {
  if (purpose === 'credits') return `${(credits ?? 0).toLocaleString('en-IN')} credits for the wallet`;
  if (purpose === 'addon') return 'Add-on: space or a seat';
  if (purpose === 'shop') return `Shop order ${reference ?? ''}`.trim();
  if (purpose === 'marketplace') return `Marketplace purchase ${reference ?? ''}`.trim();
  return `Rental booking ${reference ?? ''}`.trim();
}

/** What a credit top-up of `subtotalMinor` (before GST) buys: the rate of the biggest offered pack it reaches, else the smallest's. */
export function creditsFor(subtotalMinor: number, packs: readonly { priceMinor: number; credits: number }[]): number {
  const sorted = [...packs].sort((a, b) => a.priceMinor - b.priceMinor);
  const first = sorted[0];
  if (first === undefined) return 0;
  const rate = sorted.filter((p) => p.priceMinor <= subtotalMinor).pop() ?? first;
  return Math.floor((subtotalMinor * rate.credits) / rate.priceMinor);
}

export function registerPayments(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, options: { razorpay: RazorpayConfig | null }): void {
  const { razorpay } = options;

  /** Payments open here, or the reply that says why not. */
  const ready = async (tx: OrgTx, reply: DeferredReply, sentenceKey: 'message' | 'error'): Promise<RazorpayConfig | DeferredReply> => {
    const payments = await paymentsState(tx, razorpay);
    if (!payments.offered || razorpay === null) {
      const why = payments.why ?? `${PAYMENTS_NOT_SET_UP}.`;
      return reply.code(503).send(sentenceKey === 'message' ? { error: 'payments_not_set_up', message: why } : { error: why, code: 'payments_not_set_up' });
    }
    return razorpay;
  };

  /* ── add-ons and the wallet ── */

  app.get('/v1/billing/extras', orgRoute(async ({ tx }) => {
    const extras = await readExtras(tx);
    const running = await tx<{ id: string; extra_key: string; name: string; kind: string; storage_gb: number; seats: number; viewers: number; cycle: string; starts_at: Date; ends_at: Date }[]>`
      select a.id, a.extra_key, e.name, e.kind, a.storage_gb, a.seats, a.viewers, a.cycle, a.starts_at, a.ends_at
      from org_addons a join billing_extras e on e.key = a.extra_key where a.ends_at > now() order by a.ends_at, a.id`;
    const priced = (e: Extra): Record<string, unknown> => ({
      key: e.key, kind: e.kind, name: e.name, description: e.description, storageGb: e.storageGb, badge: e.badge,
      monthlyMinor: e.priceMinor, yearlyMinor: e.priceMinor * 10,
      monthlyWithGstMinor: withGst(e.priceMinor).totalMinor, yearlyWithGstMinor: withGst(e.priceMinor * 10).totalMinor,
    });
    return {
      addons: extras.filter((e) => e.kind === 'addon' && e.offered).map(priced),
      // Sir's "Team members · per seat, per month": a designer seat and a viewer seat.
      seats: extras.filter((e) => (e.kind === 'seat' || e.kind === 'viewer') && e.offered).map(priced),
      running: running.map((a) => ({
        id: a.id, key: a.extra_key, name: a.name, kind: a.kind, storageGb: a.storage_gb, seats: a.seats, viewers: a.viewers,
        cycle: a.cycle, startsAt: a.starts_at.toISOString(), endsAt: a.ends_at.toISOString(),
      })),
      addedStorageGb: await addonStorageGb(tx),
      addedSeats: await addonSeats(tx),
      payments: await paymentsState(tx, razorpay),
    };
  }));

  app.get('/v1/billing/wallet', orgRoute(async ({ tx }) => {
    const extras = await readExtras(tx);
    const entries = await tx<{ id: string; kind: string; credits: number; note: string | null; created_at: Date; purpose: string | null; amount_minor: string | null; num: number | null }[]>`
      select w.id, w.kind, w.credits, w.note, w.created_at, po.purpose, po.amount_minor::text, po.num
      from wallet_entries w left join payment_orders po on po.id = w.payment_order_id
      order by w.created_at desc, w.id desc limit 100`;
    return {
      credits: await walletBalance(tx),
      creditsPerImage: CREDITS_PER_IMAGE,
      packs: extras.filter((e) => e.kind === 'credits' && e.offered).map((e) => ({
        key: e.key, name: e.name, credits: e.credits ?? 0, badge: e.badge, priceMinor: e.priceMinor, withGstMinor: withGst(e.priceMinor).totalMinor,
      })),
      custom: { minMinor: TOPUP_MIN_MINOR, maxMinor: TOPUP_MAX_MINOR },
      entries: entries.map((e) => ({
        id: e.id, kind: e.kind, credits: e.credits, at: e.created_at.toISOString(),
        // A top-up says what was paid; a spend says what for.
        what: e.kind === 'topup' ? `Top-up, ${rupeeWords(Number(e.amount_minor ?? 0))} paid (payment ${e.num ?? ''})` : e.note ?? '',
      })),
      payments: await paymentsState(tx, razorpay),
    };
  }));

  app.post('/v1/billing/wallet/topup', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const b = obj(request.body);
    const packs = (await readExtras(tx)).filter((e) => e.kind === 'credits' && e.offered && e.credits !== null);
    let subtotal: number;
    let credits: number;
    if (b['pack'] !== undefined) {
      const pack = packs.find((p) => p.key === b['pack']);
      if (pack === undefined) return reply.code(400).send({ error: 'no_such_pack', message: 'That credit pack is not offered.' });
      subtotal = pack.priceMinor;
      credits = pack.credits ?? 0;
    } else {
      const amount = wholeMinor(b['amountMinor'], TOPUP_MIN_MINOR, TOPUP_MAX_MINOR);
      if (amount === null) return reply.code(400).send({ error: 'bad_amount', message: `A top-up is ${rupeeWords(TOPUP_MIN_MINOR)} to ${rupeeWords(TOPUP_MAX_MINOR)}, before GST.` });
      if (packs.length === 0) return reply.code(409).send({ error: 'no_packs', message: 'No credit pack is offered just now, so there is no rate to top up at.' });
      subtotal = amount;
      credits = creditsFor(amount, packs.map((p) => ({ priceMinor: p.priceMinor, credits: p.credits ?? 0 })));
    }
    if (credits < 1) return reply.code(400).send({ error: 'bad_amount', message: 'That amount buys no credits.' });
    const open = await ready(tx, reply, 'message');
    if (isReply(open)) return open;
    if (await readBillingProfile(tx) === null) {
      return reply.code(409).send({ error: 'no_billing_profile', message: 'Add your billing details first, in Account › Billing: an invoice needs a name and an address.' });
    }
    const opened = await openPayment(tx, open, membership, {
      purpose: 'credits', amountMinor: withGst(subtotal).totalMinor, description: `${credits.toLocaleString('en-IN')} credits for the wallet`,
      facts: { subtotalMinor: subtotal, credits },
    });
    if (opened.kind !== 'ok') {
      const r = razorpaySentence(opened);
      return reply.code(r.status).send({ error: 'razorpay', message: r.sentence });
    }
    return reply.code(201).send({ credits, subtotalMinor: subtotal, totalMinor: withGst(subtotal).totalMinor, ...opened.value });
  }));

  app.post('/v1/billing/addons', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!MAY_PAY.has(membership.role)) return reply.code(403).send({ error: 'forbidden', message: NOT_YOURS });
    const b = obj(request.body);
    const cycle = b['cycle'] === undefined ? 'monthly' : b['cycle'];
    if (!isCycle(cycle)) return reply.code(400).send({ error: 'cycle must be monthly or yearly' });
    const addon = (await readExtras(tx)).find((e) => PERIODIC_KINDS.includes(e.kind) && e.offered && e.key === b['key']);
    if (addon === undefined) return reply.code(400).send({ error: 'no_such_addon', message: 'That add-on is not offered.' });
    const open = await ready(tx, reply, 'message');
    if (isReply(open)) return open;
    if (await readBillingProfile(tx) === null) {
      return reply.code(409).send({ error: 'no_billing_profile', message: 'Add your billing details first, in Account › Billing: an invoice needs a name and an address.' });
    }
    // A year is ten months, as a plan's is (sir's "Yearly · 2 months free").
    const subtotal = cycle === 'yearly' ? addon.priceMinor * 10 : addon.priceMinor;
    const opened = await openPayment(tx, open, membership, {
      purpose: 'addon', amountMinor: withGst(subtotal).totalMinor,
      description: addonItem(addon.name, addon.kind, cycle),
      facts: { subtotalMinor: subtotal, extraKey: addon.key, cycle },
    });
    if (opened.kind !== 'ok') {
      const r = razorpaySentence(opened);
      return reply.code(r.status).send({ error: 'razorpay', message: r.sentence });
    }
    return reply.code(201).send({ subtotalMinor: subtotal, totalMinor: withGst(subtotal).totalMinor, ...opened.value });
  }));

  /* ── one-off payments: the list, Checkout again, and the handler ── */

  app.get('/v1/billing/payments', orgRoute(async ({ tx }) => {
    const rows = await tx<{ id: string; num: number; purpose: Purpose; amount_minor: string; status: string; reference: string | null; credits: number | null; extra_key: string | null; cycle: string | null; paid_at: Date | null; created_at: Date }[]>`
      select id, num, purpose, amount_minor::text, status, reference, credits, extra_key, cycle, paid_at, created_at
      from payment_orders order by created_at desc, id desc limit 100`;
    return {
      payments: rows.map((r) => ({
        id: r.id, number: r.num, purpose: r.purpose, amountMinor: Number(r.amount_minor), status: r.status,
        what: describe(r.purpose, r.reference, r.credits), paidAt: r.paid_at?.toISOString() ?? null, createdAt: r.created_at.toISOString(),
      })),
    };
  }));

  app.post('/v1/billing/payments/:id/checkout', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'no_such_payment', message: 'There is no such payment waiting.' });
    const open = await ready(tx, reply, 'message');
    if (isReply(open)) return open;
    const again = await checkoutAgain(tx, open, membership, id);
    if (again === null) return reply.code(404).send({ error: 'no_such_payment', message: 'There is no such payment of yours waiting.' });
    return again;
  }));

  app.post('/v1/billing/payments/verify', orgRoute(async ({ tx, membership, request, reply }) => {
    if (razorpay === null) return reply.code(503).send({ error: 'payments_not_set_up', message: `${PAYMENTS_NOT_SET_UP}.` });
    const b = obj(request.body);
    const orderId = b['razorpay_order_id'];
    const paymentId = b['razorpay_payment_id'];
    if (typeof orderId !== 'string' || !/^order_[A-Za-z0-9]{1,40}$/.test(orderId)) return reply.code(400).send({ error: 'razorpay_order_id is missing' });
    if (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]{1,40}$/.test(paymentId)) return reply.code(400).send({ error: 'razorpay_payment_id is missing' });
    // The order THIS server made and kept for this studio — never one the browser names that we did not.
    const [o] = await tx<{ id: string; razorpay_order_id: string; purpose: Purpose }[]>`
      select id, razorpay_order_id, purpose from payment_orders where razorpay_order_id = ${orderId}`;
    if (o === undefined) return reply.code(400).send({ error: 'payment_not_ours', message: 'That payment is not for this studio.' });
    if (!orderSignatureValid(o.razorpay_order_id, paymentId, b['razorpay_signature'], razorpay.keySecret)) {
      return reply.code(400).send({ error: 'bad_signature', message: 'The payment’s signature did not check out, so nothing was marked paid.' });
    }
    try {
      const paid = await tx.savepoint((sp) => settlePayment(sp as unknown as OrgTx, storage, { orgId: membership.orgId, userId: membership.userId }, o.id, paymentId, null));
      if (!paid.fresh && !paid.samePayment) {
        return reply.code(409).send({ error: 'already_paid', message: 'This was already paid by another payment. Write to Customer care so the second one is refunded.' });
      }
      return { paid: true, purpose: paid.purpose, paymentId: o.id, credits: await walletBalance(tx) };
    } catch (error) {
      // The payment is real; the invoice waits for the company's or the studio's details, and the webhook applies it then.
      if (error instanceof InvoiceCannotIssue) return reply.code(503).send({ error: 'invoice_cannot_issue', message: `Your payment went through. ${error.message} It will be applied as soon as they are.` });
      throw error;
    }
  }));

  /* ── the Marketplace: a purchase, and a rental's payment ── */

  app.post('/v1/market/board/:key/buy', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'viewer' || membership.role === 'guest') return reply.code(403).send({ error: 'Only a member of the studio can buy for it.' });
    const { key } = request.params as { key: string };
    const at = await listingIdOf(tx, key);
    if (at === null) return reply.code(404).send({ error: 'That listing is not on the marketplace.' });
    const b = obj(request.body);
    const mode = typeof b['mode'] === 'string' && (ONLINE_MODES as readonly string[]).includes(b['mode']) ? b['mode'] : null;
    if (mode === null) return reply.code(400).send({ error: 'A Marketplace purchase is paid online: choose UPI, card or net banking.' });
    const deliverTo = words(b['deliverTo'], 500);
    if (deliverTo === null) return reply.code(400).send({ error: 'Write the delivery address (500 characters at most).' });
    const phone = optional(b['phone'], 30);
    if (phone === undefined || (phone !== null && !PHONE.test(phone))) return reply.code(400).send({ error: 'A phone number is digits, with + ( ) - or spaces.' });
    const open = await ready(tx, reply, 'error');
    if (isReply(open)) return open;
    // Asked again before paying: the order waiting is the one to pay, not a second.
    const [waiting] = await tx<{ id: string }[]>`
      select po.id from payment_orders po join cms_orders o on o.id = po.cms_order_id
      where po.purpose = 'marketplace' and po.listing_id = ${at.listingId}::uuid and po.status = 'created' and po.user_id = ${membership.userId}::uuid and o.status = 'pending'`;
    if (waiting !== undefined) {
      const again = await checkoutAgain(tx, open, membership, waiting.id);
      if (again !== null) return reply.code(200).send({ checkout: again });
    }
    interface Bought { id: string; ref: string; amountMinor: number; listingId: string; title: string; payeeOrgId: string; payeeName: string | null; commissionBps: number }
    const done = await placeAndOpen<Bought>(tx, reply, async (sp) => {
      const [r] = await sp<{ v: Bought }[]>`select app.market_buy(${at.listingId}::uuid, ${mode}, ${deliverTo}, ${phone}) as v`;
      if (r === undefined) throw new Error('impossible: app.market_buy returned no row');
      const placed = r.v;
      const opened = await openPayment(sp, open, membership, {
        purpose: 'marketplace', amountMinor: placed.amountMinor, description: `Marketplace purchase ${placed.ref}: ${placed.title}`,
        facts: {
          cmsOrderId: placed.id, listingId: placed.listingId, reference: placed.ref, payeeOrgId: placed.payeeOrgId,
          payeeName: placed.payeeName ?? undefined, payeeMinor: placed.amountMinor, commissionBps: placed.commissionBps,
        },
      });
      if (opened.kind !== 'ok') throw new RazorpayFailed(opened);
      return { placed, checkout: opened.value };
    });
    if (isReply(done)) return done;
    return reply.code(201).send({ order: { id: done.placed.id, ref: done.placed.ref, amountMinor: done.placed.amountMinor, title: done.placed.title }, checkout: done.checkout });
  }));

  app.post('/v1/market/bookings/:id/pay', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id } = request.params as { id: string };
    if (!UUID.test(id)) return reply.code(404).send({ error: 'There is no such booking of yours.' });
    const open = await ready(tx, reply, 'error');
    if (isReply(open)) return open;
    const [existing] = await tx<{ id: string; status: string }[]>`select id, status from payment_orders where booking_id = ${id}::uuid`;
    if (existing?.status === 'paid') return reply.code(409).send({ error: 'This booking is already paid.' });
    if (existing !== undefined) {
      const again = await checkoutAgain(tx, open, membership, existing.id);
      if (again === null) return reply.code(404).send({ error: 'There is no such booking of yours.' });
      return reply.code(200).send({ checkout: again });
    }
    interface Payable { bookingId: string; ref: string; listingId: string; title: string; totalMinor: number; feeMinor: number; coverMinor: number; depositMinor: number; payeeOrgId: string; payeeName: string | null; commissionBps: number }
    const done = await placeAndOpen<Payable>(tx, reply, async (sp) => {
      const [r] = await sp<{ v: Payable }[]>`select app.market_booking_payable(${id}::uuid) as v`;
      if (r === undefined) throw new Error('impossible: app.market_booking_payable returned no row');
      const p = r.v;
      // The lender is owed the fee; the damage cover stays with CostumeAI; the deposit is held for the renter.
      const opened = await openPayment(sp, open, membership, {
        purpose: 'rental', amountMinor: p.totalMinor, description: `Rental booking ${p.ref}: ${p.title}`,
        facts: {
          bookingId: p.bookingId, listingId: p.listingId, reference: p.ref, payeeOrgId: p.payeeOrgId, payeeName: p.payeeName ?? undefined,
          payeeMinor: p.feeMinor, heldMinor: p.depositMinor, commissionBps: p.commissionBps,
        },
      });
      if (opened.kind !== 'ok') throw new RazorpayFailed(opened);
      return { placed: p, checkout: opened.value };
    });
    if (isReply(done)) return done;
    return reply.code(201).send({ booking: { id: done.placed.bookingId, ref: done.placed.ref, totalMinor: done.placed.totalMinor }, checkout: done.checkout });
  }));

  /* ── sir's admin panel: Billing & plans, and Payouts ── */

  const reasonOf = (request: FastifyRequest): string | null | undefined => optional(obj(request.body)['reason'], 1000);

  app.get('/v1/admin/cms/payments', orgRoute(async ({ tx, request, reply }) => {
    const payouts = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`select app.market_payouts_overview() as v`);
    if (isReply(payouts)) return payouts;
    const [catalogue, extras] = await Promise.all([
      tx<{ key: string; name: string; monthly_minor: string; yearly_minor: string; offered: boolean; badge: string | null; position: number; updated_at: Date }[]>`
        select key, name, monthly_minor::text, yearly_minor::text, offered, badge, position, updated_at from plan_catalogue order by position, key`,
      readExtras(tx),
    ]);
    return {
      plans: catalogue.map((c) => ({
        key: c.key, name: c.name, monthlyMinor: Number(c.monthly_minor), yearlyMinor: Number(c.yearly_minor), offered: c.offered, badge: c.badge,
        updatedAt: c.updated_at.toISOString(),
      })),
      extras,
      commissionBps: payouts['commissionBps'],
      items: payouts['items'],
      methods: Object.entries(PAYOUT_METHODS).map(([key, label]) => ({ key, label })),
      gstPercent: 18,
    };
  }));

  app.put('/v1/admin/cms/payments/plans/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    if (!isPaidPlan(key)) return reply.code(404).send({ error: 'There is no such plan.' });
    const b = obj(request.body);
    const name = words(b['name'], 40);
    if (name === null) return reply.code(400).send({ error: 'A plan’s name is 1 to 40 characters.' });
    const monthly = wholeMinor(b['monthlyMinor'], 100, 100_000_000);
    const yearly = wholeMinor(b['yearlyMinor'], 100, 1_000_000_000);
    if (monthly === null || yearly === null) return reply.code(400).send({ error: 'A price is ₹1 or more, in whole paise: ₹10,00,000 a month at most, ₹1,00,00,000 a year.' });
    const offered = b['offered'];
    if (typeof offered !== 'boolean') return reply.code(400).send({ error: 'Say whether the plan is offered.' });
    const badge = optional(b['badge'], 30);
    if (badge === undefined) return reply.code(400).send({ error: 'A badge is 30 characters at most.' });
    const reason = reasonOf(request);
    if (reason === undefined || (reason !== null && reason.length < 3)) return reply.code(400).send({ error: 'A reason is 3 to 1,000 characters, or none.' });
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`
      select app.admin_set_plan_catalogue(${key}, ${name}, ${monthly}, ${yearly}, ${offered}, ${badge}, ${reason}) as v`);
    return isReply(v) ? v : { plan: v };
  }));

  app.put('/v1/admin/cms/payments/extras/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(key)) return reply.code(404).send({ error: 'There is no such add-on or pack.' });
    const b = obj(request.body);
    const name = words(b['name'], 60);
    if (name === null) return reply.code(400).send({ error: 'A name is 1 to 60 characters.' });
    const description = optional(b['description'], 200);
    if (description === undefined) return reply.code(400).send({ error: 'A description is 200 characters at most.' });
    const price = wholeMinor(b['priceMinor'], 100, 100_000_000);
    if (price === null) return reply.code(400).send({ error: 'A price is ₹1 to ₹10,00,000, in whole paise.' });
    const offered = b['offered'];
    if (typeof offered !== 'boolean') return reply.code(400).send({ error: 'Say whether it is offered.' });
    const badge = optional(b['badge'], 30);
    if (badge === undefined) return reply.code(400).send({ error: 'A badge is 30 characters at most.' });
    const reason = reasonOf(request);
    if (reason === undefined || (reason !== null && reason.length < 3)) return reply.code(400).send({ error: 'A reason is 3 to 1,000 characters, or none.' });
    const v = await cmsJson<Record<string, unknown>>(tx, request, reply, (sp) => sp`
      select app.admin_set_billing_extra(${key}, ${name}, ${description}, ${price}, ${offered}, ${badge}, ${reason}) as v`);
    return isReply(v) ? v : { extra: v };
  }));

  app.put('/v1/admin/cms/payments/commission', orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const bps = wholeMinor(b['bps'], 0, 5000);
    if (bps === null) return reply.code(400).send({ error: 'The commission is 0% to 50%, in steps of 0.01%.' });
    const reason = reasonOf(request);
    if (reason === undefined || (reason !== null && reason.length < 3)) return reply.code(400).send({ error: 'A reason is 3 to 1,000 characters, or none.' });
    const v = await cms(tx, request, reply, async (sp) => (await sp<{ v: number }[]>`select app.admin_set_commission(${bps}, ${reason}) as v`)[0]?.v);
    return isReply(v) ? v : { commissionBps: v };
  }));

  app.post('/v1/admin/cms/payments/payouts', orgRoute(async ({ tx, request, reply }) => {
    const b = obj(request.body);
    const paymentId = b['paymentId'];
    if (typeof paymentId !== 'string' || !UUID.test(paymentId)) return reply.code(404).send({ error: 'There is no such paid Marketplace or rental payment.' });
    const kind = b['kind'];
    if (kind !== 'earning' && kind !== 'deposit') return reply.code(400).send({ error: 'A payout is the earnings or the deposit.' });
    const amount = wholeMinor(b['amountMinor'], 1, 1_000_000_000_000);
    if (amount === null) return reply.code(400).send({ error: 'An amount is ₹0.01 or more, in whole paise.' });
    const method = typeof b['method'] === 'string' && b['method'] in PAYOUT_METHODS ? b['method'] : null;
    if (method === null) return reply.code(400).send({ error: 'Choose how it was paid: bank transfer, UPI, cheque, cash or other.' });
    const reference = optional(b['reference'], 100);
    if (reference === undefined) return reply.code(400).send({ error: 'A reference is 100 characters at most.' });
    const paidOn = b['paidOn'];
    if (typeof paidOn !== 'string' || !DAY.test(paidOn)) return reply.code(400).send({ error: 'Give the day it was paid.' });
    const note = optional(b['note'], 500);
    if (note === undefined) return reply.code(400).send({ error: 'A note is 500 characters at most.' });
    const id = await cms(tx, request, reply, async (sp) => (await sp<{ v: string }[]>`
      select app.market_record_payout(${paymentId}::uuid, ${kind}, ${amount}, ${method}, ${reference}, ${paidOn}::date, ${note}) as v`)[0]?.v);
    if (isReply(id)) return id;
    return reply.code(201).send({ id });
  }));
}
