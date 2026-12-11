'use client';

/**
 * SIR'S 10 DECEMBER PAYMENTS, on the studio's own wallet and payments (0192).
 *
 * His "Wallet · pay as you go": the balance and what it draws, a top-up from
 * his three packs or an amount of one's own, recent activity, his price list
 * (images, team seats, space), "Estimate your month", storage added to the
 * plan, the team's seats, and this month's image credits. Every figure is the
 * server's, read again after a payment.
 *
 * A top-up or an add-on (space, a designer seat or a viewer seat) is a
 * Razorpay order the server opens; the wallet is credited, or the space or
 * seat added, only when the server has checked Razorpay's signature (here, or
 * by the webhook). Until payments are switched on, the buttons say why and
 * nothing is charged.
 *
 * ── WHERE IT IS NOT HIS, AND WHY ──
 *
 *   - His "Variation" and "HD export" credits are not listed: only a new
 *     image costs credits here, so only that is priced.
 *   - His guest is "review a shared look for 7 days"; a guest here is invited
 *     to one production and stays until removed, so the row says that.
 *   - His Team box draws initials of the people in seats; this one counts
 *     them, and the people are on Settings › Team.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { isOff, useFeatures } from '../../lib/features';
import {
  PURPOSE_WORDS, STATUS_WORDS, addedWords, creditsDelta, creditsForCustom, estimatePlans, estimatePrices, minorOfRupees,
  type Addon, type ExtrasAnswer, type PaymentRow, type WalletAnswer,
} from '../../lib/payments';
import { dayWords, gbUsed, limitWords, rupeesMinor, rupeesShort, type Cycle, type PlansAnswer, type UsageAnswer } from '../../lib/plans';
import { payWaiting, startAndPay, type PayOutcome } from '../../lib/razorpay-checkout';
import { FeatureOff } from '../FeatureOff';
import { EstimateMonth } from './EstimateMonth';

type Said = { ok: boolean; text: string } | null;

const per = (cycle: Cycle): string => (cycle === 'yearly' ? 'a year' : 'a month');

export function PaymentsApp({ wallet, extras, usage, plans, payments }: {
  wallet: WalletAnswer; extras: ExtrasAnswer; usage: UsageAnswer | null; plans: PlansAnswer | null; payments: PaymentRow[] | null;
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
    const term = cycle === 'yearly' ? 'a year' : 'a month';
    finish(outcome, a.kind === 'addon' ? `Paid. ${a.name} is added to your storage for ${term}.` : `Paid. A ${a.kind === 'seat' ? 'designer' : 'viewer'} seat is added to the studio for ${term}.`);
  };

  const planGb = usage?.limits.storageGb ?? null;
  const images = Math.floor(wallet.credits / wallet.creditsPerImage);
  const designerSeat = extras.seats.find((e) => e.kind === 'seat') ?? null;

  return (
    <div className="pay" data-testid="payments">
      <header className="pay__hd">
        <div>
          <small>PAYMENTS</small>
          <h2>Credits, seats and space</h2>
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
            <div className="pay__gh">Team members · per seat, per month</div>
            {extras.seats.length === 0 ? <p className="know__hint" data-testid="seats-none">No seat is offered just now.</p> : extras.seats.map((a) => (
              <AddonRow key={a.key} a={a} disabled={!open || busy} onBuy={(cycle) => { void buyAddon(a, cycle); }} />
            ))}
            <div className="pay__rw" data-testid="price-guest"><div><b>Guest</b><small>Invited to one production, to review it</small></div><div className="pay__pr"><b>Free</b></div></div>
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
                  <li key={r.id} data-testid="addon-running" data-addon={r.id}><span>{r.name} · {r.cycle === 'yearly' ? 'yearly' : 'monthly'}</span><em>until {dayWords(r.endsAt)}</em><b>{addedWords(r)}</b></li>
                ))}
              </ul>
            )}
          </section>

          <section className="pay__box" aria-label="Team" data-testid="team">
            <h4>Team</h4>
            {usage === null ? <p className="tlib__error" role="alert">The studio’s seats could not be read just now.</p> : (
              <>
                <p data-testid="seats-line">Seats in use: {usage.seats.used.toLocaleString('en-IN')} of {usage.seats.allowed === null ? 'unlimited' : usage.seats.allowed.toLocaleString('en-IN')}</p>
                <p className="know__hint" data-testid="seats-note">
                  {usage.seats.allowed === null ? `${usage.plan.name} limits no seats.` : usage.seats.used >= usage.seats.allowed
                    ? `No seat is free${usage.seats.used > usage.seats.allowed ? ', and nobody is removed for it' : ''}.`
                    : `${limitWords(usage.seats.allowed - usage.seats.used, 'seat')} left.`}
                  {' '}{usage.seats.team.toLocaleString('en-IN')} in a team seat, {usage.seats.viewers.toLocaleString('en-IN')} {usage.seats.viewers === 1 ? 'viewer' : 'viewers'}
                  {usage.seats.viewerSeats > 0 ? ` (${usage.seats.viewerSeats.toLocaleString('en-IN')} viewer ${usage.seats.viewerSeats === 1 ? 'seat' : 'seats'} bought)` : ''}; a viewer with no viewer seat takes a team seat.
                  {designerSeat === null ? '' : ` Extra designer seats ${rupeesShort(designerSeat.monthlyMinor)} a month.`}
                </p>
              </>
            )}
            {designerSeat === null ? null : (
              <button type="button" className="button button--ghost button--sm pay__go" disabled={!open || busy} onClick={() => { void buyAddon(designerSeat, 'monthly'); }} data-testid="seat-add">Add a seat</button>
            )}
          </section>

          <section className="pay__box" aria-label="Image credits this month" data-testid="allowance">
            <h4>Image credits this month</h4>
            {usage === null ? <p className="tlib__error" role="alert">The plan’s allowance could not be read just now.</p> : (
              <>
                <p data-testid="allowance-line">{usage.usage.credits.toLocaleString('en-IN')} of {usage.limits.credits.toLocaleString('en-IN')} image credits on {usage.plan.name}</p>
                <p className="know__hint">{usage.creditsPerImage} credits an image. The plan’s credits are used first and refresh on {dayWords(usage.usage.periodEnd)}. Wallet credits are used after them.</p>
              </>
            )}
            <Link className="button button--ghost button--sm" href="/plans">Compare plans</Link>
          </section>
        </div>
      </div>

      {plans === null ? <p className="tlib__error" role="alert" data-testid="estimate-unread">The plans could not be read just now, so the month cannot be estimated.</p> : (
        <EstimateMonth
          plans={estimatePlans(plans)}
          prices={estimatePrices(extras, wallet.packs)}
          creditsPerImage={wallet.creditsPerImage}
          start={usage === null ? { images: 40, seats: 5, gb: 15 } : { images: usage.usage.generations, seats: usage.seats.used, gb: Math.ceil(usage.usage.storageBytes / 1024 ** 3) }}
        />
      )}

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
      <div><b>{a.name}</b><small>{a.description ?? (a.kind === 'addon' ? `${a.storageGb ?? 0} GB more storage` : a.kind === 'seat' ? 'A designer seat' : 'A viewer seat')}</small></div>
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
