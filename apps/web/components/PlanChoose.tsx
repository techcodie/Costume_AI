'use client';

/**
 * "Choose <Plan> →" — preview36's `planPick`, with a real payment behind it
 * (Update 5, Prompt 11; D14).
 *
 * The design opens "Switch to <Plan>" with the price and limits and asks to
 * confirm. Here the confirmation also says what will happen, truthfully:
 *
 *   checkout   the first payment, through Razorpay Checkout: the server makes
 *              the subscription, the page loads Razorpay's checkout.js, and
 *              the signed payment comes back to the server to be checked
 *              before the plan changes.
 *   change     an upgrade applies now (Razorpay charges the difference for
 *              the rest of the period); a downgrade applies at the period's end.
 *   current    "Your plan", disabled, as the design draws it.
 *   disabled   the server's sentence for why not (payments not set up, the
 *              Student plan is free, the plan could not be read).
 */
import { useState } from 'react';

import type { PlanLimits } from '../lib/plans';
import { dayWords } from '../lib/plans';
import { FeatureOff } from './FeatureOff';
import { isOff, useFeatures } from '../lib/features';

export type ChooseMode = 'checkout' | 'change' | 'current' | 'disabled';

interface RazorpayResponse { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }
interface RazorpayInstance { open(): void; on?(event: string, handler: (r: { error?: { description?: string } }) => void): void }
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window { Razorpay?: RazorpayConstructor }
}

const RANK: Record<string, number> = { plus: 0, gold: 1, platinum: 2 };

/** checkout.js, once per page: the URL the server names (Razorpay's own, or the local fake in tests). */
function loadCheckout(src: string): Promise<RazorpayConstructor> {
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

async function post<T>(path: string, body: unknown): Promise<{ ok: boolean; body: T & { message?: string; error?: string } }> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const parsed = await r?.json().catch(() => null) as (T & { message?: string; error?: string }) | null;
  return { ok: r?.ok === true, body: parsed ?? ({ message: 'The server did not answer. Nothing was changed; try again.' } as T & { message?: string }) };
}

export function PlanChoose({ plan, mode, why, currentKey, periodEnd, gstPercent }: {
  plan: { key: string; name: string; priceInr: number; withGst: string; limits: PlanLimits };
  mode: ChooseMode;
  why: string | null;
  currentKey: string | null;
  periodEnd: string | null;
  gstPercent: number;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /* Prompt 16e: payments switched off by the platform team say so, in place of the button. */
  const features = useFeatures();

  if (mode !== 'current' && isOff(features, 'payments')) return <FeatureOff feature="payments" />;
  if (mode === 'current') {
    return <button type="button" className="button button--secondary plan__go" disabled data-testid="plan-choose" data-mode="current">Your plan</button>;
  }
  if (mode === 'disabled') {
    return (
      <>
        <button type="button" className="button button--primary plan__go" disabled aria-describedby={`plan-why-${plan.key}`} data-testid="plan-choose" data-mode="disabled">
          Choose {plan.name} <span aria-hidden="true">→</span>
        </button>
        <p className="plan__why" id={`plan-why-${plan.key}`} data-testid="plan-why">{why}</p>
      </>
    );
  }

  const upgrade = currentKey !== null && (RANK[plan.key] ?? 0) > (RANK[currentKey] ?? 0);
  const when = mode === 'checkout'
    ? `You will pay ${plan.withGst} a month (₹${plan.priceInr.toLocaleString('en-IN')} + ${gstPercent}% GST) through Razorpay, and get a GST invoice for each payment.`
    : upgrade
      ? 'It applies now. Razorpay charges the difference for the rest of this period.'
      : `It applies at the end of this period${periodEnd === null ? '' : `, on ${dayWords(periodEnd)}`}. Until then you keep your current plan.`;

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    if (mode === 'change') {
      const r = await post<{ change?: string }>('/api/billing/change', { plan: plan.key });
      if (!r.ok) { setProblem(r.body.message ?? r.body.error ?? 'The plan was not changed.'); setBusy(false); return; }
      setDone(r.body.change === 'now' ? `You are on ${plan.name} now.` : `Your plan changes to ${plan.name} at the end of this period.`);
      window.location.reload();
      return;
    }
    const started = await post<{ checkoutUrl?: string; options?: Record<string, unknown> }>('/api/billing/checkout', { plan: plan.key });
    if (!started.ok || started.body.checkoutUrl === undefined || started.body.options === undefined) {
      setProblem(started.body.message ?? started.body.error ?? 'The payment could not be started.');
      setBusy(false);
      return;
    }
    let Razorpay: RazorpayConstructor;
    try {
      Razorpay = await loadCheckout(started.body.checkoutUrl);
    } catch {
      setProblem('Razorpay’s checkout did not load. Check the connection and try again; nothing was charged.');
      setBusy(false);
      return;
    }
    const checkout = new Razorpay({
      ...started.body.options,
      handler: async (response: RazorpayResponse) => {
        const verified = await post('/api/billing/checkout/verify', response);
        if (!verified.ok) { setProblem(verified.body.message ?? verified.body.error ?? 'The payment could not be checked.'); setBusy(false); return; }
        setDone(`Paid. You are on ${plan.name}.`);
        window.location.reload();
      },
      modal: { ondismiss: () => { setBusy(false); setProblem('The payment window was closed, so nothing was charged.'); } },
    });
    checkout.on?.('payment.failed', (r) => { setProblem(`Razorpay could not take the payment: ${r.error?.description ?? 'it was declined'}. Nothing was charged.`); setBusy(false); });
    checkout.open();
  };

  return (
    <>
      <button type="button" className="button button--primary plan__go" onClick={() => { setOpen(true); setProblem(null); }} disabled={busy} data-testid="plan-choose" data-mode={mode}>
        Choose {plan.name} <span aria-hidden="true">→</span>
      </button>
      {open ? (
        <div className="plan__confirm" role="dialog" aria-modal="false" aria-labelledby={`plan-confirm-${plan.key}`} data-testid="plan-confirm">
          <h5 id={`plan-confirm-${plan.key}`}>Switch to {plan.name}</h5>
          <p>₹{plan.priceInr.toLocaleString('en-IN')} / month + GST · {plan.limits.storageGb} GB · {plan.limits.generations.toLocaleString('en-IN')} image generations · {plan.limits.scripts} scripts · {plan.limits.productions} projects</p>
          <p className="know__hint" data-testid="plan-confirm-when">{when}</p>
          {problem === null ? null : <p className="tlib__error" role="alert" data-testid="plan-problem">{problem}</p>}
          {done === null ? null : <p className="know__hint" role="status" data-testid="plan-done">{done}</p>}
          <div className="plan__confirm-foot">
            <button type="button" className="button button--ghost button--sm" onClick={() => setOpen(false)} disabled={busy} data-testid="plan-cancel">Cancel</button>
            <button type="button" className="button button--primary button--sm" onClick={() => { void confirm(); }} disabled={busy} data-testid="plan-confirm-go">
              {busy ? 'Working…' : mode === 'checkout' ? 'Pay with Razorpay' : 'Confirm'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
