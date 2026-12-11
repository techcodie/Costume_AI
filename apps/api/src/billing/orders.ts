/**
 * ONE-OFF PAYMENTS THROUGH RAZORPAY ORDERS (0192).
 *
 * Credit top-ups, add-ons, Shop orders, Marketplace purchases and rentals are
 * each one Razorpay order. Opening one asks Razorpay for the order and keeps
 * it as a `payment_orders` row, waiting; Checkout then pays it in the browser.
 *
 * AN ORDER IS PAID ONLY BY RAZORPAY'S SIGNATURE. Two roads lead to
 * app.payment_order_paid, and both are signed:
 *
 *   Checkout's handler   razorpay_signature over `order_id|payment_id` with
 *                        the key secret, the order id being the one THIS
 *                        server stored (POST /v1/billing/payments/verify)
 *   the webhook          `order.paid` / `payment.captured`, signed over the
 *                        raw body with the webhook secret, whose amount and
 *                        currency must be the order's own
 *
 * Nothing the browser says about a payment is believed without one of them.
 * The function does what the payment bought once: the payment id is unique,
 * the wallet's top-up is unique per payment, and so is an add-on, so a
 * replayed delivery or a second tab changes nothing.
 *
 * Credits and add-ons are CostumeAI's own supply and get a GST invoice, as a
 * plan does. Shop, Marketplace and rental payments are collected for others
 * and get none from CostumeAI: what GST or TCS applies to money collected for
 * a seller is for the company's accountant to say, not this code.
 */
import type postgres from 'postgres';

import { withOrgContext, type Membership, type OrgTx } from '../org-context.js';
import type { Storage } from '../storage.js';
import { InvoiceCannotIssue, issueInvoice, mailReceipt, type InvoiceSubject } from './invoice.js';
import { createOrder, type RazorpayAnswer, type RazorpayConfig } from './razorpay.js';

export const PURPOSES = ['credits', 'addon', 'shop', 'marketplace', 'rental'] as const;
export type Purpose = (typeof PURPOSES)[number];

/** What a payment order holds besides the amount; the columns 0192's payment_orders_purpose_whole asks for, per purpose. */
export interface OrderFacts {
  subtotalMinor?: number;
  credits?: number;
  extraKey?: string;
  cycle?: 'monthly' | 'yearly';
  cmsOrderId?: string;
  listingId?: string;
  bookingId?: string;
  reference?: string;
  payeeOrgId?: string;
  payeeName?: string;
  payeeMinor?: number;
  heldMinor?: number;
  commissionBps?: number;
}

export interface CheckoutOptions {
  checkoutUrl: string;
  paymentId: string;
  options: {
    key: string;
    order_id: string;
    amount: number;
    currency: 'INR';
    name: string;
    description: string;
    prefill: { name: string; email: string };
    notes: Record<string, string>;
    theme: { color: string };
  };
}

/**
 * Ask Razorpay for an order and keep it, waiting. The caller has already
 * worked out the amount from the database; nothing here takes a price from
 * the request.
 */
export async function openPayment(
  tx: OrgTx, razorpay: RazorpayConfig, membership: Membership,
  input: { purpose: Purpose; amountMinor: number; description: string; facts: OrderFacts },
): Promise<RazorpayAnswer<CheckoutOptions>> {
  const receipt = `${input.purpose}-${Date.now().toString(36)}`;
  const created = await createOrder(razorpay, { amountMinor: input.amountMinor, receipt, notes: { org_id: membership.orgId, purpose: input.purpose } });
  if (created.kind !== 'ok') return created;
  const f = input.facts;
  const [row] = await tx<{ id: string }[]>`
    insert into payment_orders (org_id, user_id, purpose, amount_minor, subtotal_minor, currency, razorpay_order_id, status,
                                credits, extra_key, cycle, cms_order_id, listing_id, booking_id, reference,
                                payee_org_id, payee_name, payee_minor, held_minor, commission_bps)
    values (${membership.orgId}, ${membership.userId}, ${input.purpose}, ${input.amountMinor}, ${f.subtotalMinor ?? null}, 'INR', ${created.value}, 'created',
            ${f.credits ?? null}, ${f.extraKey ?? null}, ${f.cycle ?? null}, ${f.cmsOrderId ?? null}, ${f.listingId ?? null}, ${f.bookingId ?? null}, ${f.reference ?? null},
            ${f.payeeOrgId ?? null}, ${f.payeeName ?? null}, ${f.payeeMinor ?? null}, ${f.heldMinor ?? null}, ${f.commissionBps ?? null})
    returning id`;
  if (row === undefined) throw new Error('payment_orders insert returned no row');
  const [me] = await tx<{ email: string; display_name: string | null }[]>`select email, display_name from users where id = ${membership.userId}::uuid`;
  return {
    kind: 'ok',
    value: {
      checkoutUrl: razorpay.checkoutUrl,
      paymentId: row.id,
      options: {
        key: razorpay.keyId,
        order_id: created.value,
        amount: input.amountMinor,
        currency: 'INR',
        name: 'Costume AI',
        description: input.description.slice(0, 255),
        prefill: { name: me?.display_name ?? '', email: me?.email ?? '' },
        notes: { org_id: membership.orgId, purpose: input.purpose },
        theme: { color: '#14233b' },
      },
    },
  };
}

export interface PaidAnswer { fresh: boolean; purpose: Purpose; samePayment: boolean }

interface OrderRow { id: string; purpose: Purpose; amount_minor: string; credits: number | null; extra_key: string | null; cycle: string | null; user_id: string | null }

/**
 * Mark a payment order paid — called only after a Razorpay signature checked
 * out — and, the first time, issue the invoice for credits or an add-on and
 * mail its receipt. Throws InvoiceCannotIssue when the invoice cannot be
 * issued yet, so the caller rolls back and Razorpay's next delivery tries
 * again.
 */
export async function settlePayment(
  tx: OrgTx, storage: Storage, acting: { orgId: string; userId: string },
  paymentOrderId: string, razorpayPaymentId: string, method: string | null,
): Promise<PaidAnswer> {
  const [paid] = await tx<{ v: PaidAnswer }[]>`select app.payment_order_paid(${paymentOrderId}::uuid, ${razorpayPaymentId}, ${method}) as v`;
  if (paid === undefined) throw new Error('impossible: app.payment_order_paid returned no row');
  if (!paid.v.fresh || (paid.v.purpose !== 'credits' && paid.v.purpose !== 'addon')) return paid.v;

  const [o] = await tx<OrderRow[]>`
    select id, purpose, amount_minor::text, credits, extra_key, cycle, user_id from payment_orders where id = ${paymentOrderId}::uuid`;
  if (o === undefined) throw new Error('impossible: a payment order paid a moment ago is gone');
  let subject: InvoiceSubject;
  let periodStart: Date;
  let periodEnd: Date;
  if (o.purpose === 'credits') {
    subject = { kind: 'item', item: `${(o.credits ?? 0).toLocaleString('en-IN')} credits`, periodic: false };
    // Credits have no period: the invoice prints the day they were supplied (invoices_period_ordered wants end > start).
    const [at] = await tx<{ paid_at: Date }[]>`select paid_at from payment_orders where id = ${o.id}::uuid`;
    periodStart = at?.paid_at ?? new Date();
    periodEnd = new Date(periodStart.getTime() + 60_000);
  } else {
    const [a] = await tx<{ name: string; kind: string; starts_at: Date; ends_at: Date }[]>`
      select e.name, e.kind, a.starts_at, a.ends_at from org_addons a join billing_extras e on e.key = a.extra_key where a.payment_order_id = ${o.id}::uuid`;
    if (a === undefined) throw new Error('impossible: an add-on payment with no add-on (app.payment_order_paid makes it)');
    subject = { kind: 'item', item: addonItem(a.name, a.kind, o.cycle === 'yearly' ? 'yearly' : 'monthly'), periodic: true };
    periodStart = a.starts_at;
    periodEnd = a.ends_at;
  }
  const [rz] = await tx<{ id: string }[]>`select razorpay_payment_id as id from payment_orders where id = ${o.id}::uuid`;
  const invoice = await issueInvoice(tx, storage, acting, { subject, periodStart, periodEnd, chargedMinor: Number(o.amount_minor), paymentId: rz?.id ?? razorpayPaymentId });
  if (invoice.issued) {
    const [to] = await tx<{ email: string }[]>`select email from users where id = ${o.user_id ?? acting.userId}::uuid`;
    if (to !== undefined) await mailReceipt(tx, acting, to.email, invoice, subject);
  }
  return paid.v;
}

export type DeliveryAnswer = { kind: 'done'; outcome: 'applied' | 'ignored' | 'duplicate' | 'failed' | 'unmatched' } | { kind: 'retry'; message: string };

/**
 * A webhook delivery about a payment, when the payment is for an order THIS
 * server made: null otherwise, and the subscription path decides (a
 * subscription's charge carries an order id of Razorpay's own).
 *
 * Recorded by event id in the transaction that applies it, as a subscription
 * delivery is (0128 app.billing_event_record), so a repeat is a duplicate; and
 * app.payment_order_paid is itself once-only per payment, so `order.paid` and
 * `payment.captured` for one payment credit the wallet once between them.
 */
export async function orderDelivery(
  sql: postgres.Sql, storage: Storage,
  input: { eventId: string; name: string; payment: Record<string, unknown> | null },
  log: (line: string) => void,
): Promise<DeliveryAnswer | null> {
  const p = input.payment;
  if (p === null) return null;
  const orderId = p['order_id'];
  if (typeof orderId !== 'string' || !/^order_[A-Za-z0-9]{1,40}$/.test(orderId)) return null;
  const [found] = await sql<{ id: string; org_id: string; acting: string | null; amount_minor: string; status: string }[]>`
    select id, org_id, acting, amount_minor::text, status from app.payment_order_of(${orderId})`;
  if (found === undefined) return null;
  if (found.acting === null) {
    // A studio with nobody left in it: kept, as a delivery for nobody is.
    await sql`select app.billing_event_record(${input.eventId}, ${input.name}, null, null, 'unmatched')`;
    return { kind: 'done', outcome: 'unmatched' };
  }
  const orgId = found.org_id;
  const acting = found.acting;
  try {
    const outcome = await withOrgContext(sql, acting, orgId, async (tx) => {
      const [fresh] = await tx<{ fresh: boolean }[]>`select app.billing_event_record(${input.eventId}, ${input.name}, ${orgId}::uuid, null, 'received') as fresh`;
      if (fresh?.fresh !== true) return 'duplicate' as const;
      let result: 'applied' | 'ignored' | 'failed' = 'ignored';
      if (input.name === 'order.paid' || input.name === 'payment.captured') {
        const paymentId = p['id'];
        const amount = p['amount'];
        const method = p['method'];
        if (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]{1,40}$/.test(paymentId) || p['currency'] !== 'INR' || amount !== Number(found.amount_minor)) {
          log(`a payment for order ${found.id} whose id, currency or amount is not the order's; nothing was changed`);
          result = 'failed';
        } else {
          const paid = await settlePayment(tx, storage, { orgId, userId: acting }, found.id, paymentId, typeof method === 'string' ? method : null);
          if (paid.fresh) result = 'applied';
          else if (paid.samePayment) result = 'ignored';
          else {
            // A second payment for an order already paid: the money came in twice and a person must refund one.
            log(`a second payment for payment order ${found.id}, which was already paid; it needs refunding by hand`);
            result = 'failed';
          }
        }
      }
      await tx`select app.billing_event_outcome(${input.eventId}, ${result})`;
      return result;
    });
    return { kind: 'done', outcome };
  } catch (error) {
    if (error instanceof InvoiceCannotIssue) {
      log(`an invoice could not be issued for payment order ${found.id}; Razorpay will deliver it again`);
      return { kind: 'retry', message: error.message };
    }
    throw error;
  }
}

export { InvoiceCannotIssue };

/** What an add-on's invoice and checkout call it: "+50 GB storage add-on, one year", "Designer seat, one month". */
export function addonItem(name: string, kind: string, cycle: 'monthly' | 'yearly'): string {
  const span = cycle === 'yearly' ? 'one year' : 'one month';
  return kind === 'addon' ? `${name} storage add-on, ${span}` : `${name}, ${span}`;
}
