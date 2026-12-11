'use client';

/**
 * ACCOUNT › BILLING — Update 5, Prompt 11 (D14, D38).
 *
 * Three things, all from the server:
 *   - the billing profile an invoice is made out to (legal name, GSTIN if the
 *     business has one, address, state, PIN). The state decides the tax:
 *     CGST + SGST inside the company's state, IGST outside it.
 *   - the plan, and "Cancel at the end of this period" while it is paid for.
 *   - every invoice issued, with its PDF.
 *
 * Only the studio's owner or an admin may change billing; anyone else is
 * shown the server's sentence when they try.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { dayWords, rupeesMinor, type UsageAnswer } from '../lib/plans';

interface Profile { legalName: string; gstin: string | null; addressLine1: string; addressLine2: string | null; city: string; state: string; pin: string }
interface ProfileAnswer { profile: Profile | null; states: { code: string; name: string }[] }
interface Invoice {
  /** A plan's invoice names its plan; one for credits or an add-on names its item instead (0192). */
  id: string; number: string; plan: { key: string; name: string } | null; item: string | null; periodStart: string; periodEnd: string;
  subtotalMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; totalMinor: number; issuedAt: string; hasPdf: boolean;
}

const EMPTY: Profile = { legalName: '', gstin: null, addressLine1: '', addressLine2: null, city: '', state: '', pin: '' };

async function read<T>(path: string): Promise<T | null> {
  const r = await fetch(path).catch(() => null);
  if (r === null || !r.ok) return null;
  return await r.json().catch(() => null) as T | null;
}

export function BillingAccount(): React.ReactElement {
  const [profile, setProfile] = useState<ProfileAnswer | null | 'unread'>(null);
  const [draft, setDraft] = useState<Profile>(EMPTY);
  const [usage, setUsage] = useState<UsageAnswer | null | 'unread'>(null);
  const [invoices, setInvoices] = useState<Invoice[] | null | 'unread'>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async (): Promise<void> => {
    const [p, u, i] = await Promise.all([
      read<ProfileAnswer>('/api/billing/profile'),
      read<UsageAnswer>('/api/usage'),
      read<{ invoices: Invoice[] }>('/api/billing/invoices'),
    ]);
    setProfile(p ?? 'unread');
    if (p?.profile != null) setDraft(p.profile);
    setUsage(u ?? 'unread');
    setInvoices(i?.invoices ?? 'unread');
  };
  useEffect(() => { void load(); }, []);

  const field = (k: keyof Profile) => ({
    value: draft[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDraft((d) => ({ ...d, [k]: e.target.value })),
  });

  const save = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setSaved(null);
    setProblem(null);
    const r = await fetch('/api/billing/profile', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...draft, gstin: draft.gstin?.trim() === '' ? null : draft.gstin, addressLine2: draft.addressLine2?.trim() === '' ? null : draft.addressLine2 }),
    }).catch(() => null);
    const body = await r?.json().catch(() => null) as { message?: string; error?: string; profile?: Profile } | null;
    if (r === null || r === undefined || !r.ok) { setProblem(body?.message ?? body?.error ?? 'The billing details were not saved.'); return; }
    if (body?.profile != null) setDraft(body.profile);
    setSaved('Saved. New invoices are made out to these details; invoices already issued keep theirs.');
  };

  const cancel = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const r = await fetch('/api/billing/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    const body = await r?.json().catch(() => null) as { message?: string; error?: string } | null;
    setBusy(false);
    if (r === null || r === undefined || !r.ok) { setProblem(body?.message ?? body?.error ?? 'The plan was not cancelled.'); return; }
    setCancelOpen(false);
    await load();
  };

  return (
    <div className="plan plan--account" data-testid="billing">
      <section className="plan__use" aria-labelledby="billing-plan">
        <h3 className="iws__title" id="billing-plan">Your plan</h3>
        {usage === null ? <p className="know__hint" aria-busy="true">Reading…</p>
          : usage === 'unread' ? <p className="prj__note" role="alert">Your plan could not be read. Refresh to try again.</p>
            : (
              <>
                <p data-testid="billing-plan">
                  <span className="plan__cur" style={{ '--pc': usage.plan.colour } as React.CSSProperties}>{usage.plan.name}</span>{' '}
                  {usage.status === 'trialing' && usage.trialDaysLeft !== null ? `Trial · ${usage.trialDaysLeft} ${usage.trialDaysLeft === 1 ? 'day' : 'days'} left` : null}
                  {usage.readOnly ? 'Read-only' : null}
                  {usage.paying && usage.currentPeriodEnd !== null
                    ? (usage.cancelAtPeriodEnd ? `Ends on ${dayWords(usage.currentPeriodEnd)}` : `Paid through Razorpay · renews on ${dayWords(usage.currentPeriodEnd)}`)
                    : null}
                </p>
                <p className="know__hint"><Link href="/plans" data-testid="billing-plans-link">Plans &amp; pricing</Link> shows what each plan allows and what the studio holds.</p>
                {usage.paying && !usage.cancelAtPeriodEnd ? (
                  cancelOpen ? (
                    <div className="plan__confirm" role="dialog" aria-modal="false" aria-labelledby="billing-cancel-title" data-testid="billing-cancel-confirm">
                      <h5 id="billing-cancel-title">Cancel at the end of this period</h5>
                      <p className="know__hint">
                        You keep {usage.plan.name} until {usage.currentPeriodEnd === null ? 'the period ends' : dayWords(usage.currentPeriodEnd)}. After that the studio is on Starter, the free plan:
                        everything it holds stays, and only making more than Starter allows is refused.
                      </p>
                      <div className="plan__confirm-foot">
                        <button type="button" className="button button--ghost button--sm" onClick={() => setCancelOpen(false)} disabled={busy}>Keep my plan</button>
                        <button type="button" className="button button--primary button--sm" onClick={() => { void cancel(); }} disabled={busy} data-testid="billing-cancel-go">{busy ? 'Working…' : 'Cancel at the end of this period'}</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="button button--ghost button--sm" onClick={() => setCancelOpen(true)} data-testid="billing-cancel">Cancel at the end of this period</button>
                  )
                ) : null}
              </>
            )}
      </section>

      <section className="plan__use" aria-labelledby="billing-profile">
        <h3 className="iws__title" id="billing-profile">Billing details</h3>
        {profile === null ? <p className="know__hint" aria-busy="true">Reading…</p>
          : profile === 'unread' ? <p className="prj__note" role="alert">The billing details could not be read. Refresh to try again.</p>
            : (
              <form className="plan__form" onSubmit={(e) => { void save(e); }} data-testid="billing-form">
                <p className="know__hint">Invoices are made out to these details. A GSTIN is needed only if the business is registered for GST.</p>
                <label>Legal name<input className="phx__input" required maxLength={200} {...field('legalName')} data-testid="billing-legal-name" /></label>
                <label>GSTIN (optional)<input className="phx__input" maxLength={15} {...field('gstin')} placeholder="15 characters" data-testid="billing-gstin" /></label>
                <label>Address<input className="phx__input" required maxLength={200} {...field('addressLine1')} data-testid="billing-address1" /></label>
                <label>Address, second line (optional)<input className="phx__input" maxLength={200} {...field('addressLine2')} data-testid="billing-address2" /></label>
                <label>City<input className="phx__input" required maxLength={100} {...field('city')} data-testid="billing-city" /></label>
                <label>State or union territory
                  <select className="phx__input" required {...field('state')} data-testid="billing-state">
                    <option value="">Choose…</option>
                    {profile.states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </select>
                </label>
                <label>PIN code<input className="phx__input" required inputMode="numeric" maxLength={6} {...field('pin')} data-testid="billing-pin" /></label>
                {problem === null ? null : <p className="tlib__error" role="alert" data-testid="billing-problem">{problem}</p>}
                {saved === null ? null : <p className="know__hint" role="status" data-testid="billing-saved">{saved}</p>}
                <button type="submit" className="button button--primary button--sm" data-testid="billing-save">Save billing details</button>
              </form>
            )}
      </section>

      <section className="plan__use" aria-labelledby="billing-invoices">
        <h3 className="iws__title" id="billing-invoices">Invoices</h3>
        {invoices === null ? <p className="know__hint" aria-busy="true">Reading…</p>
          : invoices === 'unread' ? <p className="prj__note" role="alert">The invoices could not be read. Refresh to try again.</p>
            : invoices.length === 0 ? <p className="know__hint" data-testid="billing-no-invoices">No invoices yet: one is issued for each payment.</p>
              : (
                <table className="tlib__table" data-testid="billing-invoices-table">
                  <thead><tr><th scope="col">Invoice</th><th scope="col">Issued</th><th scope="col">For</th><th scope="col">Tax</th><th scope="col">Total</th><th scope="col">PDF</th></tr></thead>
                  <tbody>
                    {invoices.map((inv) => (
                      <tr key={inv.id} data-testid="billing-invoice" data-invoice={inv.id}>
                        <th scope="row">{inv.number}</th>
                        <td>{dayWords(inv.issuedAt)}</td>
                        <td>
                          <span data-testid="billing-invoice-what">{inv.plan !== null ? `${inv.plan.name} plan` : inv.item ?? ''}</span>
                          {inv.plan !== null || /one (month|year)/.test(inv.item ?? '') ? ` · ${dayWords(inv.periodStart)} – ${dayWords(inv.periodEnd)}` : ''}
                        </td>
                        <td>{inv.igstMinor > 0 ? `IGST ${rupeesMinor(inv.igstMinor)}` : `CGST ${rupeesMinor(inv.cgstMinor)} + SGST ${rupeesMinor(inv.sgstMinor)}`}</td>
                        <td data-testid="billing-invoice-total">{rupeesMinor(inv.totalMinor)}</td>
                        <td>{inv.hasPdf ? <a href={`/api/invoice-pdf/${encodeURIComponent(inv.id)}`} data-testid="billing-invoice-pdf">Download PDF</a> : 'Not available'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
      </section>
    </div>
  );
}
