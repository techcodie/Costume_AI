'use client';

/**
 * PLAN & BILLING — sir's current-plan card, wallet card, plan cards with his Monthly / Yearly
 * switch, comparison, next invoice, payment method, billing details and invoices (7 and 10
 * December 2026), on the API's own plans and the studio's own rows.
 *
 *   The plan card      the studio's plan (GET /v1/usage) at its price for the cycle it pays on
 *                      (GET /v1/billing/plans, the catalogue an administrator edits), with its
 *                      renewal, trial or end, its limits, and Cancel at the end of the period.
 *   His wallet card    the credit balance (GET /v1/billing/wallet, the ledger's sum), what an image
 *                      past the plan's allowance costs, and his three packs, bought on Payments.
 *   Choose a plan      the plans on offer, monthly or yearly ("Yearly · 2 months free", what a year
 *                      saves), his "Most chosen" ribbon as the catalogue sets it; choosing pays through
 *                      Razorpay (PlanChoose, the Plans page's own button), or says why it cannot yet.
 *   Next invoice       the plan's price for its cycle, its GST and the total on the renewal date.
 *   Payment method     Razorpay at checkout; no card or UPI is kept here, so none is listed.
 *   Billing details    the GST profile invoices are made out to; Invoices, each issued one with its
 *                      PDF, for a plan or for an item (credits, an add-on).
 *
 * Limits are sir's 10 December file's: team seats, image credits a month (5 an image), space and
 * projects, "Unlimited" where a plan sets none. Starter, the free plan a studio is on without a
 * paid one, is drawn first, as his Starter is; it is never bought. Seats are bought on Payments.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { WalletAnswer } from '../../lib/payments';
import {
  chooseFor, cyclePrice, dayWords, limitLines, rupeesMinor, rupeesShort, shownPlans, yearlySaving,
  type Cycle, type PlanLimits, type PlansAnswer, type UsageAnswer,
} from '../../lib/plans';
import { meterOf, nextInvoiceOf } from '../../lib/settings-studio';
import { PlanChoose } from '../PlanChoose';
import { StudioIcon } from '../studio/StudioIcon';
import { Card, Pill, Row, Said, Unread, day, send, useLoad } from './parts';

/* His three plan gradients, each on its own plan since Starter exists (0192); Gold, not offered, keeps Studio's. */
const GRADIENTS: Readonly<Record<string, string>> = {
  starter: 'linear-gradient(135deg,#3b4a5e,#5d7088)',
  plus: 'linear-gradient(135deg,#1b3a5c,#14506a 60%,#0e6a68)',
  gold: 'linear-gradient(135deg,#1b3a5c,#14506a 60%,#0e6a68)',
  platinum: 'linear-gradient(135deg,#3a2a12,#8a5a14 60%,#c48a2c)',
};

/** A column of the comparison: a plan on offer, or Starter at no price. */
interface Column { key: string; name: string; monthlyMinor: number | null; yearlyMinor: number | null; limits: PlanLimits }

/** The plan card's line under the price: the trial, the renewal, the change or the end, as the server states it. */
function stateLine(usage: UsageAnswer, gst: number | null): string {
  const tax = gst === null ? '' : ` · ${gst}% GST extra`;
  if (usage.readOnly) return 'Read-only: everything can be viewed and exported, and nothing is deleted.';
  if (usage.plan.key === 'starter') return 'Free · everything the studio holds stays; only making more than Starter allows is refused';
  if (usage.status === 'trialing' && usage.trialDaysLeft !== null) return `Trial · ${usage.trialDaysLeft} ${usage.trialDaysLeft === 1 ? 'day' : 'days'} left`;
  if (usage.paying && usage.currentPeriodEnd !== null) {
    if (usage.cancelAtPeriodEnd) return `Ends on ${dayWords(usage.currentPeriodEnd)}`;
    if (usage.scheduledPlan !== null) return `Changes to ${usage.scheduledPlan.name} on ${dayWords(usage.currentPeriodEnd)}`;
    return `Renews on ${dayWords(usage.currentPeriodEnd)}${tax}`;
  }
  return usage.paying ? 'Paid through Razorpay' : 'Not paid for yet';
}

export function Billing({ usage, plans, role, onUsage }: {
  usage: UsageAnswer | null; plans: PlansAnswer | null; role: string; onUsage: () => void;
}): React.ReactElement {
  const mayPay = role === 'owner' || role === 'admin';
  const [cycle, setCycle] = useState<Cycle>(usage?.cycle ?? 'monthly');
  const [wallet] = useLoad<WalletAnswer>('/api/billing/wallet');
  if (usage === null) {
    return <p className="sv-st-note s7set-bad" role="alert" data-testid="settings-plan-unread">Your plan could not be read. Refresh to try again.</p>;
  }
  const card = plans?.plans.find((p) => p.key === usage.plan.key) ?? null;
  const paysOn: Cycle = usage.cycle ?? 'monthly';
  const gens = meterOf(usage.usage.credits, usage.limits.credits);
  const left = Math.max(0, usage.limits.credits - usage.usage.credits);
  const next = plans === null ? null : nextInvoiceOf(usage, plans.plans);
  const shown = plans === null ? [] : shownPlans(plans.plans, usage.plan.key);
  const columns: Column[] = plans === null ? [] : [
    { key: 'starter', name: plans.starter.name, monthlyMinor: null, yearlyMinor: null, limits: plans.starter.limits },
    ...shown.map((p) => ({ key: p.key, name: p.name, monthlyMinor: p.monthlyMinor, yearlyMinor: p.yearlyMinor, limits: p.limits })),
  ];
  const anyScripts = columns.some((c) => c.limits.scripts !== null);

  return (
    <div data-testid="s7set-billing">
      <div className="sv-sb-hero">
        <div className="sv-sb-plan" style={{ background: GRADIENTS[usage.plan.key] ?? GRADIENTS['plus'] }} data-testid="settings-plan" data-plan={usage.plan.key}>
          <small>CURRENT PLAN</small>
          <h3 data-testid="s7set-plan-name">{usage.plan.name}</h3>
          <div className="sv-sb-pr" data-testid="s7set-plan-price-now">{card === null ? (usage.plan.key === 'student' || usage.plan.key === 'starter' ? 'Free' : usage.plan.key === 'enterprise' ? 'Customisable' : '') : rupeesShort(cyclePrice(card, paysOn).minor)}{card === null ? null : <span>/ {paysOn === 'yearly' ? 'year' : 'month'}</span>}</div>
          <p data-testid="settings-plan-now">{stateLine(usage, plans?.gstPercent ?? null)}</p>
          <div className="sv-sb-chips">
            {limitLines({ ...usage.limits, seats: usage.seats.allowed }, usage.limits.addedStorageGb).map((line) => <span key={line}>{line}</span>)}
          </div>
          <div className="sv-sb-ba">
            <Link href="/payments" className="s7set-ba" data-testid="settings-payments-link"><StudioIcon n="cart" s={14} sw={2} /> Payments &amp; credits</Link>
            <Link href="/plans" className="s7set-ba" data-testid="settings-plans-link"><StudioIcon n="list" s={14} sw={2} /> Plans &amp; pricing</Link>
            {usage.paying && !usage.cancelAtPeriodEnd && mayPay ? <CancelPlan usage={usage} /> : null}
          </div>
        </div>
        <div className="sv-sb-wal" data-testid="s7set-wallet">
          <small>CREDIT WALLET</small>
          {wallet.state !== 'ok' ? <Unread load={wallet} /> : (
            <>
              <div className="sv-sb-bal"><b data-testid="s7set-wallet-credits">{wallet.value.credits.toLocaleString('en-IN')}</b> credits</div>
              <p>{wallet.value.creditsPerImage} credits an image past the plan’s credits · top-ups never expire</p>
              <div className="sv-sb-pkq">
                {wallet.value.packs.map((p) => (
                  <Link key={p.key} href="/payments" data-testid="s7set-wallet-pack" data-pack={p.key}><b>+{p.credits.toLocaleString('en-IN')}</b><span>{rupeesShort(p.priceMinor)}</span></Link>
                ))}
              </div>
            </>
          )}
          <p data-testid="s7set-allowance"><b data-testid="s7set-allowance-left">{left.toLocaleString('en-IN')}</b> of {usage.limits.credits.toLocaleString('en-IN')} plan image credits left ({gens.percent}% used, {usage.creditsPerImage} an image) · counted {dayWords(usage.usage.periodStart)} to {dayWords(usage.usage.periodEnd)}</p>
          <Link className="sv-sb-lk" href="/payments" data-testid="s7set-open-wallet">Open wallet and add-ons <StudioIcon n="arrowr" s={13} sw={2} /></Link>
          <button type="button" className="sv-sb-lk" onClick={onUsage} data-testid="s7set-open-usage">See all usage <StudioIcon n="arrowr" s={13} sw={2} /></button>
        </div>
      </div>

      {plans === null ? <p className="sv-st-note s7set-bad" role="alert" data-testid="s7set-plans-unread">The plans could not be read. Refresh to try again.</p> : (
        <>
          <div className="sv-sb-top">
            <div><h4 className="sv-st-h s7set-h0">Choose a plan</h4><p className="sv-sb-sub">An upgrade applies at once; a smaller plan from the end of this period. Every plan has every feature.</p></div>
            <div className="sv-st-seg" role="group" aria-label="Pay monthly or yearly" data-testid="s7set-cycle">
              <button type="button" className={cycle === 'monthly' ? 'sv-on' : ''} aria-pressed={cycle === 'monthly'} onClick={() => setCycle('monthly')} data-testid="s7set-cycle-monthly">Monthly</button>
              <button type="button" className={cycle === 'yearly' ? 'sv-on' : ''} aria-pressed={cycle === 'yearly'} onClick={() => setCycle('yearly')} data-testid="s7set-cycle-yearly">Yearly · 2 months free</button>
            </div>
          </div>
          {plans.payments.offered ? null : <p className="sv-st-note" role="status" data-testid="s7set-payments-off">{plans.payments.why}</p>}
          <div className="sv-sb-plans">
            <div className={`sv-sb-pc${usage.plan.key === 'starter' ? ' sv-now' : ''}`} data-testid="s7set-plan" data-plan="starter">
              <b>{plans.starter.name}</b>
              <small>{usage.plan.key === 'starter' ? 'Your plan · free' : 'Without a paid plan'}</small>
              <div className="sv-sb-pp" data-testid="s7set-plan-price">Free</div>
              <div className="sv-sb-sv">Never bought: where a studio is with no paid plan, after any trial</div>
              <ul>{limitLines(plans.starter.limits).map((line) => <li key={line}><StudioIcon n="check" s={13} sw={2} />{line}</li>)}</ul>
            </div>
            {shown.map((p) => {
              const now = usage.plan.key === p.key;
              const { mode, why, upgrade } = chooseFor(p, usage, plans, cycle);
              const price = cyclePrice(p, cycle);
              const saving = yearlySaving(p);
              return (
                <div key={p.key} className={`sv-sb-pc${now ? ' sv-now' : ''}${p.badge !== null ? ' sv-hot' : ''}`} data-testid="s7set-plan" data-plan={p.key}>
                  {p.badge === null ? null : <em className="sv-sb-rb" data-testid="s7set-plan-badge">{p.badge}</em>}
                  <b>{p.name}</b>
                  <small>{now ? (usage.status === 'trialing' ? 'Your plan · trial' : `Your plan · ${paysOn}`) : 'All features included'}</small>
                  <div className="sv-sb-pp" data-testid="s7set-plan-price">{rupeesShort(price.minor)}<span>/{cycle === 'yearly' ? 'year' : 'month'}</span></div>
                  <div className="sv-sb-sv">{cycle === 'yearly' && saving > 0 ? `You save ${rupeesShort(saving)} a year · ` : ''}{rupeesMinor(price.withGstMinor)} with {plans.gstPercent}% GST</div>
                  <ul>{limitLines(p.limits).map((line) => <li key={line}><StudioIcon n="check" s={13} sw={2} />{line}</li>)}</ul>
                  <div className="s7set-choose">
                    <PlanChoose plan={{ key: p.key, name: p.name, priceMinor: price.minor, withGst: rupeesMinor(price.withGstMinor), limits: p.limits }}
                      cycle={cycle} mode={mode} why={why} upgrade={upgrade} periodEnd={usage.currentPeriodEnd} gstPercent={plans.gstPercent} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="sv-st-note">Enterprise — seats, image credits, space and support tailored to a production house. <Link className="sv-st-a" href="/care">Talk to us</Link></p>
          <details className="sv-sb-cmpw">
            <summary><StudioIcon n="list" s={14} sw={2} /> Compare every feature</summary>
            <div className="sv-sb-cmp" data-testid="s7set-compare">
              <div className="sv-r sv-h"><span />{columns.map((c) => <span key={c.key} className={c.key === usage.plan.key ? 'sv-now' : ''}>{c.name}</span>)}</div>
              {([
                ['Price / month', (c: Column) => (c.monthlyMinor === null ? 'Free' : rupeesShort(c.monthlyMinor))],
                ['Price / year', (c: Column) => (c.yearlyMinor === null ? 'Free' : rupeesShort(c.yearlyMinor))],
                ['Team seats', (c: Column) => (c.limits.seats === null ? 'Unlimited' : c.limits.seats.toLocaleString('en-IN'))],
                ['Image credits a month', (c: Column) => c.limits.credits.toLocaleString('en-IN')],
                [`Images a month (${usage.creditsPerImage} credits each)`, (c: Column) => c.limits.generations.toLocaleString('en-IN')],
                ['Space', (c: Column) => `${c.limits.storageGb} GB`],
                ['Projects', (c: Column) => (c.limits.productions === null ? 'Unlimited' : c.limits.productions.toLocaleString('en-IN'))],
                ...(anyScripts ? [['Scripts of your own', (c: Column) => (c.limits.scripts === null ? 'Unlimited' : c.limits.scripts.toLocaleString('en-IN'))] as const] : []),
                ['Every feature', () => '✓'],
              ] as const).map(([label, cell]) => (
                <div key={label} className="sv-r"><span>{label}</span>{columns.map((c) => {
                  const v = cell(c);
                  return <span key={c.key} className={`${c.key === usage.plan.key ? 'sv-now' : ''}${v === '✓' ? ' sv-y' : ''}`}>{v}</span>;
                })}</div>
              ))}
            </div>
          </details>
        </>
      )}

      <h4 className="sv-st-h">Next invoice</h4>
      <div className="sv-sb-rc" data-testid="s7set-next-invoice">
        {next === null ? (
          <div className="sv-sb-rl"><span>{usage.status === 'trialing' && usage.trialEndsAt !== null ? `Nothing is due: the trial ends on ${dayWords(usage.trialEndsAt)}.`
            : usage.cancelAtPeriodEnd && usage.currentPeriodEnd !== null ? `Nothing is due: the plan ends on ${dayWords(usage.currentPeriodEnd)}.` : 'Nothing is due.'}</span></div>
        ) : (
          <>
            <div className="sv-sb-rl"><span>{next.planName} plan · {next.cycle}</span><i /><b>{rupeesMinor(next.subtotalMinor)}</b></div>
            <div className="sv-sb-rl"><span>GST ({plans?.gstPercent ?? ''}%)</span><i /><b>{rupeesMinor(next.gstMinor)}</b></div>
            <div className="sv-sb-rl sv-t"><span>Total due on {dayWords(next.dueOn)}</span><i /><b data-testid="s7set-next-total">{rupeesMinor(next.totalMinor)}</b></div>
          </>
        )}
      </div>

      <Card title="Payment method">
        <Row label="Razorpay" desc={plans?.payments.offered === false ? (plans.payments.why ?? 'Payments are not set up yet.') : 'You pay at checkout, by UPI, card or net banking. Costume AI keeps no card or UPI details.'}>
          {plans === null ? null : <Pill ok={plans.payments.offered} testid="s7set-payments">{plans.payments.offered ? 'Ready' : 'Not set up yet'}</Pill>}
        </Row>
      </Card>

      <BillingDetails />
      <Invoices />
    </div>
  );
}

function CancelPlan({ usage }: { usage: UsageAnswer }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!open) return <button type="button" className="sv-g" onClick={() => setOpen(true)} data-testid="billing-cancel">Cancel plan</button>;
  return (
    <div className="s7set-confirm" role="dialog" aria-modal="false" aria-labelledby="s7set-cancel-title" data-testid="billing-cancel-confirm">
      <b id="s7set-cancel-title">Cancel at the end of this period</b>
      <p>You keep {usage.plan.name} until {usage.currentPeriodEnd === null ? 'the period ends' : dayWords(usage.currentPeriodEnd)}. After that the studio is on Starter, the free plan: everything it holds stays, and only making more than Starter allows is refused.</p>
      {problem === null ? null : <p className="s7set-bad" role="alert" data-testid="billing-problem">{problem}</p>}
      <div className="sv-sb-ba">
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>Keep my plan</button>
        <button type="button" className="sv-g" disabled={busy} data-testid="billing-cancel-go" onClick={() => {
          setBusy(true);
          void send('/api/billing/cancel', 'POST', {}).then((r) => {
            setBusy(false);
            if (r.ok) window.location.reload(); else setProblem(r.error ?? 'The plan was not cancelled.');
          });
        }}>{busy ? 'Working…' : 'Cancel at the end of this period'}</button>
      </div>
    </div>
  );
}

interface Profile { legalName: string; gstin: string | null; addressLine1: string; addressLine2: string | null; city: string; state: string; pin: string }
const EMPTY: Profile = { legalName: '', gstin: null, addressLine1: '', addressLine2: null, city: '', state: '', pin: '' };

/** The billing profile an invoice is made out to (Update 5, Prompt 11); the state decides CGST + SGST or IGST. */
function BillingDetails(): React.ReactElement {
  const [load] = useLoad<{ profile: Profile | null; states: { code: string; name: string }[] }>('/api/billing/profile');
  const [draft, setDraft] = useState<Profile>(EMPTY);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (load.state === 'ok' && load.value.profile !== null) setDraft(load.value.profile); }, [load]);
  const field = (k: keyof Profile) => ({
    value: draft[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setDraft((d) => ({ ...d, [k]: e.target.value })); setSaid(null); },
  });
  const save = async (): Promise<void> => {
    const r = await send('/api/billing/profile', 'PUT', {
      ...draft, gstin: draft.gstin?.trim() === '' ? null : draft.gstin, addressLine2: draft.addressLine2?.trim() === '' ? null : draft.addressLine2,
    });
    const saved = r.body?.['profile'] as Profile | null | undefined;
    if (r.ok && saved != null) setDraft(saved);
    setSaid(r.ok ? { ok: true, text: 'Saved. New invoices are made out to these details; invoices already issued keep theirs.' } : { ok: false, text: r.error ?? 'The billing details were not saved.' });
  };
  return (
    <>
      <h4 className="sv-st-h">Billing details</h4>
      {load.state !== 'ok' ? <Unread load={load} /> : (
        /* His `div.st-card.sb-bd`, not a form: his `.sup form label` rules would restyle every label here. */
        <div className="sv-st-card sv-sb-bd" data-testid="billing-form">
          <label>Billing name<small>Printed on invoices</small><input className="sv-st-in" maxLength={200} {...field('legalName')} data-testid="billing-legal-name" /></label>
          <label>GSTIN <i>optional</i><small>Needed only if the business is registered for GST</small><input className="sv-st-in" maxLength={15} placeholder="15 characters" {...field('gstin')} data-testid="billing-gstin" /></label>
          <label className="sv-w">Billing address<input className="sv-st-in" maxLength={200} {...field('addressLine1')} data-testid="billing-address1" /></label>
          <label className="sv-w">Address, second line <i>optional</i><input className="sv-st-in" maxLength={200} {...field('addressLine2')} data-testid="billing-address2" /></label>
          <label>City<input className="sv-st-in" maxLength={100} {...field('city')} data-testid="billing-city" /></label>
          <label>State or union territory<small>Decides CGST and SGST, or IGST</small>
            <select className="sv-st-in" {...field('state')} data-testid="billing-state">
              <option value="">Choose…</option>
              {load.value.states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </label>
          <label>PIN code<input className="sv-st-in" inputMode="numeric" maxLength={6} {...field('pin')} data-testid="billing-pin" /></label>
          <div className="sv-st-sv">
            <Said said={said} testid={said?.ok === false ? 'billing-problem' : 'billing-saved'} />
            <button type="button" className="sv-btn sv-sm" onClick={() => { void save(); }} data-testid="billing-save">Save billing details</button>
          </div>
        </div>
      )}
    </>
  );
}

interface Invoice {
  /** A plan's invoice names its plan; one for credits or an add-on names its item (0192). */
  id: string; number: string; plan: { key: string; name: string } | null; item: string | null; periodStart: string; periodEnd: string;
  subtotalMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; totalMinor: number; issuedAt: string; hasPdf: boolean;
}

/** Every invoice issued — one for each payment, so each is paid — with its PDF. */
function Invoices(): React.ReactElement {
  const [load] = useLoad<{ invoices: Invoice[] }>('/api/billing/invoices');
  return (
    <>
      <h4 className="sv-st-h">Invoices</h4>
      {load.state !== 'ok' ? <Unread load={load} /> : load.value.invoices.length === 0 ? (
        <p className="sv-st-note" data-testid="billing-no-invoices">No invoices yet: one is issued for each payment.</p>
      ) : (
        <div className="sv-st-card sv-sb-iv" data-testid="billing-invoices-table">
          {load.value.invoices.map((inv) => (
            <div key={inv.id} className="sv-sb-ir" data-testid="billing-invoice" data-invoice={inv.id}>
              <span className="sv-sb-ri"><StudioIcon n="file" s={15} sw={2} /></span>
              <div><b>{inv.number}</b><small>{day(inv.issuedAt)} · <span data-testid="billing-invoice-what">{inv.plan !== null ? `${inv.plan.name} plan` : inv.item ?? ''}</span>{inv.plan !== null || /one (month|year)/.test(inv.item ?? '') ? ` · ${day(inv.periodStart)} – ${day(inv.periodEnd)}` : ''} · {inv.igstMinor > 0 ? `IGST ${rupeesMinor(inv.igstMinor)}` : `CGST ${rupeesMinor(inv.cgstMinor)} + SGST ${rupeesMinor(inv.sgstMinor)}`}</small></div>
              <span className="sv-sb-ok">Paid</span>
              <strong data-testid="billing-invoice-total">{rupeesMinor(inv.totalMinor)}</strong>
              {inv.hasPdf ? <a className="sv-st-a" href={`/api/invoice-pdf/${encodeURIComponent(inv.id)}`} data-testid="billing-invoice-pdf">Download</a> : <span className="sv-st-note">No PDF</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

