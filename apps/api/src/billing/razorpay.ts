/**
 * RAZORPAY SUBSCRIPTIONS — Update 5, Prompt 11 (D14).
 *
 * Read on 2026-11-22 from razorpay.com/docs (Subscriptions API, Webhooks,
 * Checkout):
 *
 *   POST  /v1/subscriptions                 plan_id, total_count (required),
 *                                           customer_notify, notes
 *   GET   /v1/subscriptions/{id}            the subscription, with status,
 *                                           plan_id, current_start/current_end
 *                                           (Unix seconds), customer_id
 *   PATCH /v1/subscriptions/{id}            plan_id, schedule_change_at
 *                                           (now | cycle_end). Only an
 *                                           authenticated or active one; a
 *                                           UPI-authorised one cannot change.
 *   POST  /v1/subscriptions/{id}/cancel     cancel_at_cycle_end (0 | 1)
 *   POST  /v1/plans                         period (monthly | yearly), interval,
 *                                           item {name, amount, currency}, notes
 *   POST  /v1/orders                        amount, currency, receipt, notes:
 *                                           a one-off payment (0192)
 *
 * Basic auth with the key id and secret; errors answer 400 with
 * {error: {code, description}}. Amounts are in paise.
 *
 * Two signatures, both HMAC-SHA256 in hex:
 *   the webhook's    X-Razorpay-Signature over the RAW body, keyed with the
 *                    webhook secret (RAZORPAY_WEBHOOK_SECRET)
 *   the checkout's   razorpay_signature over `payment_id|subscription_id`,
 *                    keyed with the key secret — the subscription id being
 *                    the one THIS server stored, never the one the browser
 *                    sends back.
 *   an order's       razorpay_signature over `order_id|payment_id` (note the
 *                    other order), keyed with the key secret; the order id
 *                    again the one THIS server stored.
 *
 * Since 0192 a plan's Razorpay plan is made through the API for its price
 * (billing/catalogue.ts) the first time a studio pays it, and kept in
 * `razorpay_plans`. RAZORPAY_PLAN_PLUS/GOLD/PLATINUM are optional: where set,
 * they still name the monthly plans subscriptions made before 0192 are on,
 * so those subscriptions' deliveries are recognised. A new checkout never
 * uses them, because nothing ties their amount to the catalogue's price.
 *
 * Keys are read by name and never printed, returned or logged. The key id is
 * public by design (Checkout needs it in the page); the two secrets are not.
 * RAZORPAY_API_BASE and RAZORPAY_CHECKOUT_URL exist for the local fake and are
 * refused under production.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { isPaidPlan, type PaidPlan } from './plans.js';

export const DEFAULT_RAZORPAY_BASE = 'https://api.razorpay.com';
export const DEFAULT_CHECKOUT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
/** Cycles a subscription is made for: ten years, monthly or yearly. */
export const TOTAL_COUNT = 120;
export const TOTAL_COUNT_YEARLY = 10;
const TIMEOUT_MS = 15_000;

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  /** Null when only checkout is set up: the webhook then refuses every delivery. */
  webhookSecret: string | null;
  /** Legacy, optional: the monthly Razorpay plans set by hand before 0192, to recognise their subscriptions. */
  planIds: Readonly<Partial<Record<PaidPlan, string>>>;
  apiBase: string;
  checkoutUrl: string;
}

export class RazorpayConfigError extends Error {
  constructor(message: string) { super(message); this.name = 'RazorpayConfigError'; }
}

/**
 * NULL when the keys are absent: payments are then not set up, and the plans
 * page says so instead of offering a button that cannot work. Half a setup is
 * refused at boot, by name, rather than failing at the first customer.
 */
export function readRazorpayConfig(env: Record<string, string | undefined>): RazorpayConfig | null {
  const read = (name: string): string => (env[name] ?? '').trim();
  const production = env['NODE_ENV'] === 'production';
  const apiBase = (read('RAZORPAY_API_BASE') || DEFAULT_RAZORPAY_BASE).replace(/\/$/, '');
  const checkoutUrl = read('RAZORPAY_CHECKOUT_URL') || DEFAULT_CHECKOUT_URL;
  if (production && apiBase !== DEFAULT_RAZORPAY_BASE) throw new RazorpayConfigError('RAZORPAY_API_BASE is for tests and must not be changed in production.');
  if (production && checkoutUrl !== DEFAULT_CHECKOUT_URL) throw new RazorpayConfigError('RAZORPAY_CHECKOUT_URL is for tests and must not be changed in production.');
  const keyId = read('RAZORPAY_KEY_ID');
  const keySecret = read('RAZORPAY_KEY_SECRET');
  if (keyId === '' && keySecret === '') return null;
  const missing = [
    keyId === '' ? 'RAZORPAY_KEY_ID' : null,
    keySecret === '' ? 'RAZORPAY_KEY_SECRET' : null,
  ].filter((n): n is string => n !== null);
  if (missing.length > 0) throw new RazorpayConfigError(`Razorpay is half set up: ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing.`);
  const planIds: Partial<Record<PaidPlan, string>> = {};
  for (const plan of ['plus', 'gold', 'platinum'] as const) {
    const id = read(`RAZORPAY_PLAN_${plan.toUpperCase()}`);
    if (id === '') continue;
    if (!/^plan_[A-Za-z0-9]{1,40}$/.test(id)) throw new RazorpayConfigError(`RAZORPAY_PLAN_${plan.toUpperCase()} is not a Razorpay plan id (plan_…).`);
    planIds[plan] = id;
  }
  const webhookSecret = read('RAZORPAY_WEBHOOK_SECRET');
  return { keyId, keySecret, webhookSecret: webhookSecret === '' ? null : webhookSecret, planIds, apiBase, checkoutUrl };
}

/** Which of our plans a Razorpay plan id is, or null for one we did not configure. */
export function planOfRazorpayPlan(config: RazorpayConfig, planId: unknown): PaidPlan | null {
  for (const [plan, id] of Object.entries(config.planIds)) {
    if (id === planId && isPaidPlan(plan)) return plan;
  }
  return null;
}

export interface RazorpaySubscription {
  id: string;
  planId: string;
  status: string;
  customerId: string | null;
  currentStart: Date | null;
  currentEnd: Date | null;
}

export type RazorpayAnswer<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'refused'; status: number; description: string }
  | { kind: 'unavailable' };

const seconds = (v: unknown): Date | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? new Date(v * 1000) : null);

export function toSubscription(raw: Record<string, unknown>): RazorpaySubscription | null {
  const id = raw['id'];
  const planId = raw['plan_id'];
  const status = raw['status'];
  if (typeof id !== 'string' || !/^sub_[A-Za-z0-9]{1,40}$/.test(id) || typeof planId !== 'string' || typeof status !== 'string') return null;
  const customer = raw['customer_id'];
  return {
    id, planId, status,
    customerId: typeof customer === 'string' && /^cust_[A-Za-z0-9]{1,40}$/.test(customer) ? customer : null,
    currentStart: seconds(raw['current_start']),
    currentEnd: seconds(raw['current_end']),
  };
}

async function call(config: RazorpayConfig, method: 'GET' | 'POST' | 'PATCH', path: string, body?: Record<string, unknown>): Promise<RazorpayAnswer<Record<string, unknown>>> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBase}${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  const parsed = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (response.ok && parsed !== null) return { kind: 'ok', value: parsed };
  if (response.status >= 400 && response.status < 500) {
    const error = (parsed?.['error'] ?? {}) as { description?: unknown };
    return { kind: 'refused', status: response.status, description: typeof error.description === 'string' ? error.description.slice(0, 300) : 'Razorpay refused the request.' };
  }
  return { kind: 'unavailable' };
}

function asSubscription(answer: RazorpayAnswer<Record<string, unknown>>): RazorpayAnswer<RazorpaySubscription> {
  if (answer.kind !== 'ok') return answer;
  const sub = toSubscription(answer.value);
  return sub === null ? { kind: 'unavailable' } : { kind: 'ok', value: sub };
}

/** A Razorpay plan charging `amountMinor` (GST included) every month or year; its id. */
export async function createPlan(config: RazorpayConfig, input: { cycle: 'monthly' | 'yearly'; amountMinor: number; name: string; notes: Record<string, string> }): Promise<RazorpayAnswer<string>> {
  const answer = await call(config, 'POST', '/v1/plans', {
    period: input.cycle, interval: 1, item: { name: input.name.slice(0, 100), amount: input.amountMinor, currency: 'INR' }, notes: input.notes,
  });
  if (answer.kind !== 'ok') return answer;
  const id = answer.value['id'];
  return typeof id === 'string' && /^plan_[A-Za-z0-9]{1,40}$/.test(id) ? { kind: 'ok', value: id } : { kind: 'unavailable' };
}

export async function createSubscription(config: RazorpayConfig, razorpayPlanId: string, cycle: 'monthly' | 'yearly', notes: Record<string, string>): Promise<RazorpayAnswer<RazorpaySubscription>> {
  return asSubscription(await call(config, 'POST', '/v1/subscriptions', {
    plan_id: razorpayPlanId, total_count: cycle === 'yearly' ? TOTAL_COUNT_YEARLY : TOTAL_COUNT, customer_notify: 1, notes,
  }));
}

/** A one-off Razorpay order for `amountMinor` paise; its id. Checkout pays it. */
export async function createOrder(config: RazorpayConfig, input: { amountMinor: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayAnswer<string>> {
  const answer = await call(config, 'POST', '/v1/orders', {
    amount: input.amountMinor, currency: 'INR', receipt: input.receipt.slice(0, 40), notes: input.notes,
  });
  if (answer.kind !== 'ok') return answer;
  const id = answer.value['id'];
  return typeof id === 'string' && /^order_[A-Za-z0-9]{1,40}$/.test(id) ? { kind: 'ok', value: id } : { kind: 'unavailable' };
}

export async function fetchSubscription(config: RazorpayConfig, id: string): Promise<RazorpayAnswer<RazorpaySubscription>> {
  return asSubscription(await call(config, 'GET', `/v1/subscriptions/${encodeURIComponent(id)}`));
}

export async function changeSubscriptionPlan(config: RazorpayConfig, id: string, razorpayPlanId: string, when: 'now' | 'cycle_end'): Promise<RazorpayAnswer<RazorpaySubscription>> {
  return asSubscription(await call(config, 'PATCH', `/v1/subscriptions/${encodeURIComponent(id)}`, {
    plan_id: razorpayPlanId, schedule_change_at: when,
  }));
}

export async function cancelSubscription(config: RazorpayConfig, id: string, atCycleEnd: boolean): Promise<RazorpayAnswer<RazorpaySubscription>> {
  return asSubscription(await call(config, 'POST', `/v1/subscriptions/${encodeURIComponent(id)}/cancel`, {
    cancel_at_cycle_end: atCycleEnd ? 1 : 0,
  }));
}

function hmacHex(secret: string, message: string | Buffer): string {
  return createHmac('sha256', secret).update(message).digest('hex');
}

function sameHex(expected: string, given: unknown): boolean {
  if (typeof given !== 'string' || !/^[0-9a-f]{64}$/i.test(given)) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(given.toLowerCase(), 'hex'));
}

/** X-Razorpay-Signature over the raw body, exactly as it arrived. */
export function webhookSignatureValid(rawBody: Buffer, signature: unknown, secret: string): boolean {
  return sameHex(hmacHex(secret, rawBody), signature);
}

/** Checkout's razorpay_signature over `payment_id|subscription_id`. */
export function paymentSignatureValid(paymentId: string, subscriptionId: string, signature: unknown, keySecret: string): boolean {
  return sameHex(hmacHex(keySecret, `${paymentId}|${subscriptionId}`), signature);
}

/** For tests and the local fake: what Razorpay would send. */
export function signWebhook(rawBody: string | Buffer, secret: string): string {
  return hmacHex(secret, rawBody);
}

export function signPayment(paymentId: string, subscriptionId: string, keySecret: string): string {
  return hmacHex(keySecret, `${paymentId}|${subscriptionId}`);
}

/** Checkout's razorpay_signature for an order: over `order_id|payment_id`. */
export function orderSignatureValid(orderId: string, paymentId: string, signature: unknown, keySecret: string): boolean {
  return sameHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

export function signOrderPayment(orderId: string, paymentId: string, keySecret: string): string {
  return hmacHex(keySecret, `${orderId}|${paymentId}`);
}
