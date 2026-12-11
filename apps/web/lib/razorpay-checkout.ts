/**
 * RAZORPAY CHECKOUT, in the browser (0192): the one way a page here pays.
 *
 * The server makes every Razorpay order or subscription and says what it is
 * for; this only loads checkout.js from the URL the server names (Razorpay's
 * own, or the local fake in tests), opens it, and hands the signed answer
 * back to the server, which checks the signature before anything is marked
 * paid. Nothing here decides that a payment happened.
 *
 * No React here.
 */

export interface RazorpayAnswer { razorpay_payment_id: string; razorpay_order_id?: string; razorpay_subscription_id?: string; razorpay_signature: string }
interface RazorpayInstance { open(): void; on?(event: string, handler: (r: { error?: { description?: string } }) => void): void }
export type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window { Razorpay?: RazorpayConstructor }
}

/** checkout.js, once per page. */
export function loadCheckout(src: string): Promise<RazorpayConstructor> {
  if (window.Razorpay !== undefined) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => (window.Razorpay === undefined ? reject(new Error('no Razorpay')) : resolve(window.Razorpay));
    script.onerror = () => reject(new Error('checkout.js did not load'));
    document.head.appendChild(script);
  });
}

/** A Razorpay order the server opened: where checkout.js is, our payment's id, and Checkout's options. */
export interface OrderCheckout { checkoutUrl: string; paymentId: string; options: Record<string, unknown> }

export type PayOutcome =
  | { kind: 'paid'; purpose: string; credits: number | null }
  | { kind: 'closed'; text: string }
  | { kind: 'problem'; text: string };

async function postJson(path: string, body: unknown): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const parsed = (await r?.json().catch(() => null)) as Record<string, unknown> | null | undefined;
  return { ok: r?.ok === true, status: r?.status ?? 0, body: parsed ?? {} };
}

/** The server's own sentence from a refusal: `message` where it has one, else `error`. */
export function sentenceOf(body: Record<string, unknown>, fallback: string): string {
  const m = body['message'];
  if (typeof m === 'string' && m !== '') return m;
  const e = body['error'];
  return typeof e === 'string' && e !== '' && !/^[a-z_]+$/.test(e) ? e : fallback;
}

/**
 * Pay one order: Checkout opens, and the signed answer goes to the server's
 * handler, which checks it. Resolves once the server has answered, or the
 * window was closed, or Razorpay refused.
 */
export async function payOrder(checkout: OrderCheckout): Promise<PayOutcome> {
  let Razorpay: RazorpayConstructor;
  try {
    Razorpay = await loadCheckout(checkout.checkoutUrl);
  } catch {
    return { kind: 'problem', text: 'Razorpay’s checkout did not load. Check the connection and try again; nothing was charged.' };
  }
  return new Promise<PayOutcome>((resolve) => {
    let settled = false;
    const done = (o: PayOutcome): void => { if (!settled) { settled = true; resolve(o); } };
    const rzp = new Razorpay({
      ...checkout.options,
      handler: (answer: RazorpayAnswer) => {
        void postJson('/api/billing/payments/verify', answer).then((v) => {
          if (!v.ok) { done({ kind: 'problem', text: sentenceOf(v.body, 'The payment could not be checked. If money left your account, write to Customer care.') }); return; }
          const credits = v.body['credits'];
          done({ kind: 'paid', purpose: String(v.body['purpose'] ?? ''), credits: typeof credits === 'number' ? credits : null });
        });
      },
      modal: { ondismiss: () => done({ kind: 'closed', text: 'The payment window was closed, so nothing was charged. You can pay it from the list.' }) },
    });
    rzp.on?.('payment.failed', (r) => done({ kind: 'problem', text: `Razorpay could not take the payment: ${r.error?.description ?? 'it was declined'}. Nothing was charged.` }));
    rzp.open();
  });
}

/** Checkout again for one of our payments still waiting: the same Razorpay order, never a second. */
export async function payWaiting(paymentId: string): Promise<PayOutcome> {
  const again = await postJson(`/api/billing/payments/${encodeURIComponent(paymentId)}/checkout`, {});
  if (!again.ok) return { kind: 'problem', text: sentenceOf(again.body, 'The payment could not be opened again.') };
  return payOrder(again.body as unknown as OrderCheckout);
}

/** Start something that answers with `{checkout}` (or IS the checkout), then pay it. */
export async function startAndPay(path: string, body: unknown): Promise<PayOutcome & { started?: Record<string, unknown> }> {
  const started = await postJson(path, body);
  if (!started.ok) return { kind: 'problem', text: sentenceOf(started.body, 'The payment could not be started; nothing was charged.') };
  const nested = started.body['checkout'];
  const checkout = (typeof nested === 'object' && nested !== null ? nested : started.body) as unknown as OrderCheckout;
  if (typeof checkout.checkoutUrl !== 'string' || typeof checkout.options !== 'object') {
    return { kind: 'problem', text: 'The server did not open a payment; nothing was charged.' };
  }
  const outcome = await payOrder(checkout);
  return { ...outcome, started: started.body };
}
