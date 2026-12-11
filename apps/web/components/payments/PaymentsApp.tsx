'use client';

/**
 * SIR'S 10 DECEMBER PAYMENTS, on the studio's own wallet and payments (0192).
 *
 * His "Wallet · pay as you go": the balance and what it draws, a top-up from
 * his three packs or an amount of one's own, recent activity, his price list,
 * storage added to the plan, and this month's allowance. Every figure is the
 * server's, read again after a payment.
 *
 * A top-up or an add-on is a Razorpay order the server opens; the wallet is
 * credited, or the space added, only when the server has checked Razorpay's
 * signature (here, or by the webhook). Until payments are switched on, the
 * buttons say why and nothing is charged.
 *
 * ── WHERE IT IS NOT HIS, AND WHY ──
 *
 *   - His seats (designer, viewer, guest) are not offered: the app has no
 *     paid seats, so none is priced or sold.
 *   - His "Variation" and "HD export" credits are not listed: only a new
 *     image costs credits here, so only that is priced.
 *   - His "Estimate your month" sliders are not drawn: they price seats and
 *     credits the app does not sell that way.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { isOff, useFeatures } from '../../lib/features';
import {
  PURPOSE_WORDS, STATUS_WORDS, creditsDelta, creditsForCustom, minorOfRupees,
  type Addon, type ExtrasAnswer, type PaymentRow, type WalletAnswer,
} from '../../lib/payments';
import { dayWords, gbUsed, rupeesMinor, rupeesShort, type Cycle, type UsageAnswer } from '../../lib/plans';
import { payWaiting, startAndPay, type PayOutcome } from '../../lib/razorpay-checkout';
import { FeatureOff } from '../FeatureOff';

type Said = { ok: boolean; text: string } | null;

const per = (cycle: Cycle): string => (cycle === 'yearly' ? 'a year' : 'a month');

export function PaymentsApp({ wallet, extras, usage, payments }: {
  wallet: WalletAnswer; extras: ExtrasAnswer; usage: UsageAnswer | null; payments: PaymentRow[] | null;
}): React.ReactElement {
  const router = useRouter();
  const features = useFeatures();
  const [pick, setPick] = useState<string>(wallet.packs[1]?.key ?? wallet.packs[0]?.key ?? 'custom');
  const [custom, setCustom] = useState(String(wallet.custom.minMinor / 100));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const off = isOff(features, 'payments');
  const open = wallet.payments.offered && !off;

  const pack = wallet.packs.find((p) => p.key === pick) ?? null;
  const customMinor = pick === 'custom' ? minorOfRupees(custom) : null;
  const customOk = customMinor !== null && customMinor >= wallet.custom.minMinor && customMinor <= wallet.custom.maxMinor;
  const customCredits = customOk && customMinor !== null ? creditsForCustom(customMinor, wallet.packs) : 0;
  const topupCredits = pack !== null ? pack.credits : customCredits;
  const topupMinor = pack !== null ? pack.priceMinor : customMinor ?? 0;

  const finish = (outcome: PayOutcome, paidText: string): void => {
    setBusy(false);
    if (outcome.kind === 'paid') { setSaid({ ok: true, text: paidText }); router.refresh(); return; }
    setSaid({ ok: outcome.kind === 'closed', text: outcome.text });
    router.refresh();
  };

  const topUp = async (): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const outcome = await startAndPay('/api/billing/wallet/topup', pack !== null ? { pack: pack.key } : { amountMinor: customMinor });
    finish(outcome, `Paid. ${topupCredits.toLocaleString('en-IN')} credits are in the wallet${outcome.kind === 'paid' && outcome.credits !== null ? `; the balance is ${outcome.credits.toLocaleString('en-IN')}` : ''}.`);
  };

  const buyAddon = async (a: Addon, cycle: Cycle): Promise<void> => {
    setBusy(true);
    setSaid(null);
    const outcome = await startAndPay('/api/billing/addons', { key: a.key, cycle });
    finish(outcome, `Paid. ${a.name} is added to your storage for ${cycle === 'yearly' ? 'a year' : 'a month'}.`);
  };

  const planGb = usage?.limits.storageGb ?? null;
  const images = Math.floor(wallet.credits / wallet.creditsPerImage);

  return (
    <div className="pay" data-testid="payments">
      <header className="pay__hd">
        <div>
          <small>PAYMENTS</small>
          <h2>Credits and space</h2>
          <p>See what each part of the studio costs, and top up when you need to.</p>
        </div>
        <nav className="pay__seg" aria-label="Payments">
          <span className="pay__seg-on" aria-current="page">Wallet · pay as you go</span>
          <Link href="/plans" data-testid="payments-plans-link">Plans</Link>
        </nav>
      </header>

      {off ? <FeatureOff feature="payments" /> : open ? null : <p className="prj__note" role="status" data-testid="payments-off">{wallet.payments.why ?? 'Payments are not set up yet.'} Nothing can be bought or charged until they are.</p>}
      {said === null ? null : <p className={said.ok ? 'know__hint pay__said' : 'tlib__error pay__said'} role={said.ok ? 'status' : 'alert'} data-testid="payments-said">{said.text}</p>}

      <div className="pay__two">
        <div className="pay__col">
          <section className="pay__card" aria-label="Costume AI Wallet" data-testid="wallet">
            <b className="pay__card-h">Costume AI Wallet</b>
            <small>BALANCE</small>
            <div className="pay__bal"><b data-testid="wallet-credits">{wallet.credits.toLocaleString('en-IN')}</b> credits</div>
            <p>≈ <b data-testid="wallet-images">{images.toLocaleString('en-IN')}</b> images at {wallet.creditsPerImage} credits each, once the plan’s own are used</p>
            <div className="pay__cf"><span>Credits never expire</span><span>INR · GST extra</span></div>
          </section>

          <section className="pay__box" aria-label="Choose a top-up" data-testid="wallet-topup">
            <h4>Choose a top-up</h4>
            <div className="pay__packs" role="radiogroup" aria-label="Top-up">
              {wallet.packs.map((p) => (
                <button key={p.key} type="button" role="radio" aria-checked={pick === p.key} className={pick === p.key ? 'on' : ''} onClick={() => setPick(p.key)} data-testid="wallet-pack" data-pack={p.key}>
                  <b>{rupeesShort(p.priceMinor)}</b><span>{p.credits.toLocaleString('en-IN')} credits</span>
                  <em>{rupeesShort(Math.round((wallet.creditsPerImage * p.priceMinor) / p.credits))} / image</em>
                </button>
              ))}
              <button type="button" role="radio" aria-checked={pick === 'custom'} className={pick === 'custom' ? 'on' : ''} onClick={() => setPick('custom')} data-testid="wallet-pack" data-pack="custom">
                <b>Custom</b><span>your amount</span><em>from {rupeesShort(wallet.custom.minMinor)}</em>
              </button>
            </div>
            {pick === 'custom' ? (
              <label className="pay__custom">Amount, in rupees, before GST
                <input className="phx__input" inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} data-testid="wallet-custom" />
                <span data-testid="wallet-custom-credits">{customOk ? `≈ ${customCredits.toLocaleString('en-IN')} credits · ${Math.floor(customCredits / wallet.creditsPerImage).toLocaleString('en-IN')} images`
                  : `${rupeesShort(wallet.custom.minMinor)} to ${rupeesShort(wallet.custom.maxMinor)}`}</span>
              </label>
            ) : null}
            <button type="button" className="button button--primary pay__go" disabled={!open || busy || topupCredits < 1} onClick={() => { void topUp(); }} data-testid="wallet-topup-go">
              {busy ? 'Working…' : `Top up ${topupCredits.toLocaleString('en-IN')} credits · ${rupeesShort(topupMinor)} + GST`}
            </button>
            <p className="know__hint">Paid through Razorpay by UPI, card or net banking, with a GST invoice. The credits arrive when Razorpay confirms the payment.</p>
          </section>

          <section className="pay__box" aria-label="Recent activity" data-testid="wallet-activity">
            <h4>Recent activity</h4>
            {wallet.entries.length === 0 ? <p className="know__hint" data-testid="wallet-activity-none">Nothing yet: a top-up or an image paid from the wallet shows here.</p> : (
              <ul className="pay__log">
                {wallet.entries.map((e) => (
                  <li key={e.id} data-testid="wallet-entry" data-entry={e.id} data-kind={e.kind}>
                    <span>{e.what}</span><em>{dayWords(e.at)}</em><b className={e.credits > 0 ? 'up' : ''}>{creditsDelta(e.credits)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="pay__col">
          <section className="pay__box" aria-label="Price list" data-testid="price-list">
            <h4>Price list</h4>
            <div className="pay__gh">Image generation · past the plan’s allowance</div>
            <div className="pay__rw"><div><b>An image</b><small>One generated image, look or hairstyle</small></div><div className="pay__pr"><b data-testid="price-image">{wallet.creditsPerImage} credits</b><small>from the wallet</small></div></div>
            <div className="pay__gh">Space · added to your plan</div>
            {extras.addons.length === 0 ? <p className="know__hint" data-testid="addons-none">No storage add-on is offered just now.</p> : extras.addons.map((a) => (
              <AddonRow key={a.key} a={a} disabled={!open || busy} onBuy={(cycle) => { void buyAddon(a, cycle); }} />
            ))}
            <p className="know__hint">Prices exclude GST. A year is ten months’ price.</p>
          </section>

          <section className="pay__box" aria-label="Space" data-testid="space">
            <h4>Space</h4>
            {usage === null || planGb === null ? <p className="tlib__error" role="alert">What the studio holds could not be read just now.</p> : (
              <>
                <p data-testid="space-line">{gbUsed(usage.usage.storageBytes)} GB of {planGb + usage.limits.addedStorageGb} GB used</p>
                <p className="know__hint">{usage.plan.name} includes {planGb} GB{usage.limits.addedStorageGb > 0 ? `; ${usage.limits.addedStorageGb} GB more are added` : ''}.</p>
              </>
            )}
            {extras.running.length === 0 ? null : (
              <ul className="pay__log" data-testid="addons-running">
                {extras.running.map((r) => (
                  <li key={r.id} data-testid="addon-running" data-addon={r.id}><span>{r.name} · {r.cycle === 'yearly' ? 'yearly' : 'monthly'}</span><em>until {dayWords(r.endsAt)}</em><b>+{r.storageGb} GB</b></li>
                ))}
              </ul>
            )}
          </section>

          <section className="pay__box" aria-label="Images this month" data-testid="allowance">
            <h4>Images this month</h4>
            {usage === null ? <p className="tlib__error" role="alert">The plan’s allowance could not be read just now.</p> : (
              <>
                <p data-testid="allowance-line">{usage.usage.generations.toLocaleString('en-IN')} of {usage.limits.generations.toLocaleString('en-IN')} on {usage.plan.name}</p>
                <p className="know__hint">The plan’s allowance is used first and refreshes on {dayWords(usage.usage.periodEnd)}. Wallet credits are used after it.</p>
              </>
            )}
            <Link className="button button--ghost button--sm" href="/plans">Compare plans</Link>
          </section>
        </div>
      </div>

      <section className="pay__box" aria-label="Your payments" data-testid="payments-list">
        <h4>Your payments</h4>
        {payments === null ? <p className="tlib__error" role="alert">Your payments could not be read just now.</p>
          : payments.length === 0 ? <p className="know__hint" data-testid="payments-none">None yet. Plan payments are under Account › Billing, with their invoices.</p> : (
            <ul className="pay__log">
              {payments.map((p) => (
                <li key={p.id} data-testid="payment" data-payment={p.id} data-status={p.status}>
                  <span>{PURPOSE_WORDS[p.purpose]} · {p.what}</span>
                  <em>{p.status === 'paid' && p.paidAt !== null ? `Paid ${dayWords(p.paidAt)}` : `${STATUS_WORDS[p.status]} since ${dayWords(p.createdAt)}`}</em>
                  <b>{rupeesMinor(p.amountMinor)}</b>
                  {p.status === 'created' && open ? (
                    <button type="button" className="button button--ghost button--sm" disabled={busy} data-testid="payment-pay" onClick={() => {
                      setBusy(true); setSaid(null);
                      void payWaiting(p.id).then((o) => finish(o, 'Paid.'));
                    }}>Pay</button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}

function AddonRow({ a, disabled, onBuy }: { a: Addon; disabled: boolean; onBuy: (cycle: Cycle) => void }): React.ReactElement {
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const price = cycle === 'yearly' ? a.yearlyMinor : a.monthlyMinor;
  return (
    <div className="pay__rw" data-testid="addon" data-addon={a.key}>
      <div><b>{a.name}</b><small>{a.description ?? `${a.storageGb ?? 0} GB more storage`}</small></div>
      <div className="pay__pr">
        <b data-testid="addon-price">{rupeesShort(price)}</b><small>{per(cycle)}</small>
        <select className="phx__input" value={cycle} onChange={(e) => setCycle(e.target.value === 'yearly' ? 'yearly' : 'monthly')} aria-label={`${a.name}: monthly or yearly`} data-testid="addon-cycle">
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </select>
        <button type="button" className="button button--ghost button--sm" disabled={disabled} onClick={() => onBuy(cycle)} data-testid="addon-buy">Add</button>
      </div>
    </div>
  );
}
