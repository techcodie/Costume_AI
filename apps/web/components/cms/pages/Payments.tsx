'use client';

/**
 * PAYMENTS AND PAYOUTS (0192): the Marketplace and rental money CostumeAI
 * collected, what each seller or lender is owed, the payouts recorded against
 * it, the commission, and the plans, add-ons and credit packs as sold.
 *
 * All Marketplace and rental money is collected to CostumeAI's Razorpay
 * account. Nothing is split automatically: a person pays the seller or lender
 * (and returns a renter's deposit) outside the app, then records it here. The
 * server refuses a payout above what is still owed.
 *
 *   Payouts             every paid purchase and rental, its gross, the
 *                       commission in force when it was paid, what is owed and
 *                       what has been paid out; Record payout. Commerce.
 *   Commission          0% unless changed; a change applies to payments made
 *                       after it, never to one already paid. Settings.
 *   Plans and prices    names, monthly and yearly prices, the ribbon, offered
 *                       or not. A plan's limits are the release's. Settings.
 *   Add-ons and packs   storage add-ons and credit packs, priced. Settings.
 *
 * Every change is written to the admin audit log by the database, with the
 * reason when one is given.
 */
import { useMemo, useState } from 'react';

import { bpsOfPercent, minorOfRupees, percentOfBps, rupeesInput, stillOwed, type AdminExtra, type AdminPaymentsAnswer, type AdminPlan, type PayoutItem } from '../../../lib/payments';
import { send, useRead } from '../api';
import { Btn, Chip, Empty, Kv, Tabs } from '../bits';
import { Kpi } from '../charts';
import { colAt, cx, fmt, tS } from '../format';
import { Drawer, FormModal, useLayer, type FormValue, type FormValues } from '../layer';
import { Reading, rs } from './commerce-common';

const PATH = '/api/admin/cms/payments';
const KIND_WORDS: Record<PayoutItem['kind'], string> = { marketplace: 'Purchase', rental: 'Rental' };

const text = (v: FormValue | undefined): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const reasonOf = (v: FormValues): string | null => (text(v['reason']) === '' ? null : text(v['reason']));

export function PaymentsPage(): React.ReactElement {
  const [load, reload] = useRead<AdminPaymentsAnswer>(PATH);
  const [tab, setTab] = useState('payouts');
  return (
    <Reading load={load}>
      {(d) => (
        <div className={cx('card')} data-card data-testid="cms-payments">
          <Tabs tabs={[{ k: 'payouts', l: 'Payouts', n: d.items.length }, { k: 'commission', l: 'Commission' }, { k: 'plans', l: 'Plans and prices' }, { k: 'extras', l: 'Add-ons and packs' }]} cur={tab} onPick={setTab} />
          {tab === 'payouts' ? <Payouts d={d} reload={reload} />
            : tab === 'commission' ? <Commission d={d} reload={reload} />
            : tab === 'plans' ? <PlansEditor d={d} reload={reload} />
            : <ExtrasEditor d={d} reload={reload} />}
        </div>
      )}
    </Reading>
  );
}

/** Settings › Plans and quotas: the same editor, read on its own. */
export function PlansAndPrices(): React.ReactElement {
  const [load, reload] = useRead<AdminPaymentsAnswer>(PATH);
  return <Reading load={load}>{(d) => <><PlansEditor d={d} reload={reload} /><ExtrasEditor d={d} reload={reload} /></>}</Reading>;
}

function Payouts({ d, reload }: { d: AdminPaymentsAnswer; reload: () => void }): React.ReactElement {
  const { open } = useLayer();
  const totals = useMemo(() => d.items.reduce((t, i) => {
    const left = stillOwed(i);
    return { gross: t.gross + i.amountMinor, commission: t.commission + i.commissionMinor, owed: t.owed + left.earningMinor + left.depositMinor, out: t.out + i.paidOutMinor + i.depositReturnedMinor };
  }, { gross: 0, commission: 0, owed: 0, out: 0 }), [d.items]);
  return (
    <>
      <div className={cx('bento')} style={{ marginBottom: 14 }}>
        <div className={cx('c3')}><Kpi l="Collected" v={rs(totals.gross)} d={`${fmt(d.items.length)} paid purchases and rentals`} k={colAt(0)} ico="coin" testId="kpi-collected" /></div>
        <div className={cx('c3')}><Kpi l="Commission" v={rs(totals.commission)} d={`${percentOfBps(d.commissionBps)} on new payments`} k={colAt(1)} ico="chart" testId="kpi-commission" /></div>
        <div className={cx('c3')}><Kpi l="Still to pay out" v={rs(totals.owed)} d="earnings and deposits" k={colAt(2)} ico="alert" testId="kpi-owed" /></div>
        <div className={cx('c3')}><Kpi l="Paid out" v={rs(totals.out)} d="recorded here" k={colAt(3)} ico="check" testId="kpi-paid-out" /></div>
      </div>
      {d.items.length === 0 ? <Empty>No Marketplace purchase or rental has been paid online yet.</Empty> : (
        <div className={cx('lst')} data-testid="cms-payouts">
          {d.items.map((i) => {
            const left = stillOwed(i);
            return (
              <div key={i.id} className={cx('li')} data-testid="cms-payout-item" data-payment={i.id} data-kind={i.kind}>
                <div>
                  <b>{i.ref ?? ''} · {i.title ?? KIND_WORDS[i.kind]}</b>
                  <small>{KIND_WORDS[i.kind]} paid {tS(i.paidAt)} by {i.payer ?? 'a studio'} · to {i.payee ?? 'the seller'}{i.payeeEmail === null ? '' : ` (${i.payeeEmail})`}</small>
                  <small className={cx('cmsp-owe')} data-testid="cms-payout-owed">
                    Owed {rs(i.owedMinor)} ({rs(i.grossMinor)} less {percentOfBps(i.commissionBps)}) · paid out {rs(i.paidOutMinor)}
                    {i.kind === 'rental' ? ` · deposit ${rs(i.depositMinor)}, returned ${rs(i.depositReturnedMinor)}` : ''}
                  </small>
                </div>
                <span className={cx('sp')} />
                <Chip t={left.earningMinor === 0 && left.depositMinor === 0 ? 'Settled' : 'Owed'} tone={left.earningMinor === 0 && left.depositMinor === 0 ? 'g' : 'a'} />
                <Btn c="g" onClick={() => open(<PayoutDrawer item={i} />)} testId="cms-payout-open">Details</Btn>
                {left.earningMinor === 0 && left.depositMinor === 0 ? null
                  : <Btn c="vi" i="plus" onClick={() => open(<RecordPayout item={i} methods={d.methods} reload={reload} />)} testId="cms-payout-record">Record payout</Btn>}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function PayoutDrawer({ item }: { item: PayoutItem }): React.ReactElement {
  return (
    <Drawer title={`${item.ref ?? ''} · ${item.title ?? KIND_WORDS[item.kind]}`} sub={`${KIND_WORDS[item.kind]} paid ${tS(item.paidAt)}`}>
      <Kv a={[
        ['Paid by', item.payer ?? '-'], ['Paid to CostumeAI', rs(item.amountMinor)], ['Razorpay payment', item.paymentId ?? '-'],
        ['Seller or lender', item.payee ?? '-'], ['Their share before commission', rs(item.grossMinor)],
        ['Commission', `${percentOfBps(item.commissionBps)}, ${rs(item.commissionMinor)}`], ['Owed to them', rs(item.owedMinor)],
        ['Paid out', rs(item.paidOutMinor)], ...(item.kind === 'rental' ? [['Deposit held', rs(item.depositMinor)], ['Deposit returned', rs(item.depositReturnedMinor)]] as [string, string][] : []),
      ]} />
      <h4 className={cx('ch')} style={{ marginTop: 14 }}>Payouts recorded</h4>
      {item.payouts.length === 0 ? <Empty>None yet.</Empty> : (
        <div className={cx('lst')}>
          {item.payouts.map((p) => (
            <div key={p.id} className={cx('li')} data-testid="cms-payout-row">
              <div><b>{p.kind === 'deposit' ? 'Deposit returned' : 'Earnings paid'} · {rs(p.amountMinor)}</b><small>{p.method}{p.reference === null ? '' : ` · ${p.reference}`} · paid on {p.paidOn}{p.note === null ? '' : ` · ${p.note}`}</small></div>
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}

function RecordPayout({ item, methods, reload }: { item: PayoutItem; methods: { key: string; label: string }[]; reload: () => void }): React.ReactElement {
  const { toast } = useLayer();
  const left = stillOwed(item);
  const kinds = [...(left.earningMinor > 0 ? ['Earnings to the seller or lender'] : []), ...(left.depositMinor > 0 ? ['Deposit back to the renter'] : [])];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <FormModal title="Record payout" sub={`${item.ref ?? ''}: ${rs(left.earningMinor)} earnings${item.kind === 'rental' ? ` and ${rs(left.depositMinor)} deposit` : ''} still to pay`} testId="cms-payout-form"
      fields={[
        { k: 'kind', l: 'What was paid', t: 'select', o: kinds, half: true },
        { k: 'amount', l: 'Amount (₹)', half: true },
        { k: 'method', l: 'How', t: 'select', o: methods.map((m) => m.label), half: true },
        { k: 'paidOn', l: 'Paid on', t: 'date', half: true },
        { k: 'reference', l: 'Reference (UTR, cheque number…)', half: true },
        { k: 'note', l: 'Note', half: true },
      ]}
      vals={{ amount: rupeesInput(left.earningMinor > 0 ? left.earningMinor : left.depositMinor), paidOn: today }}
      save={async (o) => {
        const amountMinor = minorOfRupees(text(o['amount']));
        if (amountMinor === null || amountMinor < 1) return 'Write the amount in rupees, for example 4050 or 4050.50.';
        const method = methods.find((m) => m.label === text(o['method']))?.key;
        if (method === undefined) return 'Choose how it was paid.';
        const r = await send<{ id: string }>(`${PATH}/payouts`, 'POST', {
          paymentId: item.id, kind: text(o['kind']).startsWith('Deposit') ? 'deposit' : 'earning', amountMinor, method,
          reference: text(o['reference']) === '' ? null : text(o['reference']), paidOn: text(o['paidOn']), note: text(o['note']) === '' ? null : text(o['note']),
        });
        if (r.error !== null) return r.error;
        toast(`Payout of ${rs(amountMinor)} recorded`);
        reload();
        return null;
      }} />
  );
}

function Commission({ d, reload }: { d: AdminPaymentsAnswer; reload: () => void }): React.ReactElement {
  const { open, toast } = useLayer();
  return (
    <div data-testid="cms-commission">
      <div className={cx('row')} style={{ gap: 12 }}>
        <b style={{ font: '700 28px var(--cms-fh)' }} data-testid="cms-commission-value">{percentOfBps(d.commissionBps)}</b>
        <span className={cx('sub')}>of each Marketplace purchase and rental fee, kept by CostumeAI. Damage cover is kept whole; a deposit is never commissioned.</span>
        <span className={cx('sp')} />
        <Btn c="vi" i="pen" testId="cms-commission-edit" onClick={() => open(
          <FormModal title="Change the commission" sub="Applies to payments made after the change; a payment already made keeps its own." testId="cms-commission-form"
            fields={[{ k: 'percent', l: 'Commission (%)', half: true, ph: '0 to 50' }, { k: 'reason', l: 'Reason (kept in the audit log)', half: true }]}
            vals={{ percent: String(d.commissionBps / 100) }}
            save={async (o) => {
              const bps = bpsOfPercent(text(o['percent']));
              if (bps === null) return 'Write a percentage from 0 to 50, for example 10 or 12.5.';
              const r = await send<{ commissionBps: number }>(`${PATH}/commission`, 'PUT', { bps, reason: reasonOf(o) });
              if (r.error !== null) return r.error;
              toast(`Commission is ${percentOfBps(bps)}`);
              reload();
              return null;
            }} />,
        )}>Change</Btn>
      </div>
      <p className={cx('note')} style={{ marginTop: 12 }}>Money for a purchase or a rental reaches CostumeAI’s Razorpay account. The seller or lender is paid by a person, outside the app, and the payout recorded under Payouts.</p>
    </div>
  );
}

export function PlansEditor({ d, reload }: { d: AdminPaymentsAnswer; reload: () => void }): React.ReactElement {
  const { open, toast } = useLayer();
  const edit = (p: AdminPlan): void => open(
    <FormModal title={`Edit ${p.name}`} sub="The name and prices studios see. A price change applies to new subscriptions; a studio already paying keeps its Razorpay plan until it changes plan." testId="cms-plan-form"
      fields={[
        { k: 'name', l: 'Name', half: true }, { k: 'badge', l: 'Ribbon (blank for none)', half: true, ph: 'Most chosen' },
        { k: 'monthly', l: 'Price a month (₹, before GST)', half: true }, { k: 'yearly', l: 'Price a year (₹, before GST)', half: true },
        { k: 'offered', l: 'Offered to studios', t: 'toggle', half: true }, { k: 'reason', l: 'Reason (kept in the audit log)', half: true },
      ]}
      vals={{ name: p.name, badge: p.badge ?? '', monthly: rupeesInput(p.monthlyMinor), yearly: rupeesInput(p.yearlyMinor), offered: p.offered }}
      save={async (o) => {
        const monthlyMinor = minorOfRupees(text(o['monthly']));
        const yearlyMinor = minorOfRupees(text(o['yearly']));
        if (monthlyMinor === null || yearlyMinor === null) return 'Write each price in rupees, for example 1499 or 14990.';
        const r = await send(`${PATH}/plans/${p.key}`, 'PUT', {
          name: text(o['name']), monthlyMinor, yearlyMinor, offered: o['offered'] === true, badge: text(o['badge']) === '' ? null : text(o['badge']), reason: reasonOf(o),
        });
        if (r.error !== null) return r.error;
        toast(`${text(o['name'])} saved`);
        reload();
        return null;
      }} />,
  );
  return (
    <>
      <h4 className={cx('ch')}>Plans and prices</h4>
      <p className={cx('note')}>Prices are before {d.gstPercent}% GST. A year is usually ten months’ price (“2 months free”). What each plan allows comes with a release.</p>
      <div className={cx('cmsp-grid')} data-testid="cms-plans">
        {d.plans.map((p) => (
          <div key={p.key} className={cx('card')} style={{ boxShadow: 'inset 0 0 0 1px var(--cms-ln)' }} data-testid="cms-plan" data-plan={p.key}>
            <div className={cx('row')}><b style={{ font: '700 20px var(--cms-fh)' }} data-testid="cms-plan-name">{p.name}</b><span className={cx('sp')} /><Chip t={p.offered ? 'Offered' : 'Not offered'} tone={p.offered ? 'g' : 'a'} /></div>
            <p className={cx('sub')} data-testid="cms-plan-prices">{rs(p.monthlyMinor)} a month · {rs(p.yearlyMinor)} a year{p.badge === null ? '' : ` · ribbon “${p.badge}”`}</p>
            <p className={cx('sub')}>Key {p.key} · changed {tS(p.updatedAt)}</p>
            <Btn c="g" i="pen" onClick={() => edit(p)} testId="cms-plan-edit">Edit</Btn>
          </div>
        ))}
      </div>
    </>
  );
}

/** What an extra is, as its row and its form say: space, a seat by the month, or a pack of credits. */
function extraWords(e: AdminExtra): { line: string; sub: string; per: boolean } {
  if (e.kind === 'addon') return { line: `Storage add-on · ${e.storageGb ?? 0} GB · ${rs(e.priceMinor)} a month`, sub: `${e.storageGb ?? 0} GB of storage, a month; a year is ten months’ price`, per: true };
  if (e.kind === 'seat') return { line: `Designer seat · ${rs(e.priceMinor)} a month`, sub: 'One more team seat, a month; a year is ten months’ price', per: true };
  if (e.kind === 'viewer') return { line: `Viewer seat · ${rs(e.priceMinor)} a month`, sub: 'One viewer seat, a month; a year is ten months’ price', per: true };
  return { line: `Credit pack · ${fmt(e.credits ?? 0)} credits · ${rs(e.priceMinor)}`, sub: `${fmt(e.credits ?? 0)} credits`, per: false };
}

function ExtrasEditor({ d, reload }: { d: AdminPaymentsAnswer; reload: () => void }): React.ReactElement {
  const { open, toast } = useLayer();
  const edit = (e: AdminExtra): void => open(
    <FormModal title={`Edit ${e.name}`} sub={extraWords(e).sub} testId="cms-extra-form"
      fields={[
        { k: 'name', l: 'Name', half: true }, { k: 'price', l: extraWords(e).per ? 'Price a month (₹, before GST)' : 'Price (₹, before GST)', half: true },
        { k: 'description', l: 'Description', half: true }, { k: 'badge', l: 'Ribbon (blank for none)', half: true },
        { k: 'offered', l: 'Offered to studios', t: 'toggle', half: true }, { k: 'reason', l: 'Reason (kept in the audit log)', half: true },
      ]}
      vals={{ name: e.name, price: rupeesInput(e.priceMinor), description: e.description ?? '', badge: e.badge ?? '', offered: e.offered }}
      save={async (o) => {
        const priceMinor = minorOfRupees(text(o['price']));
        if (priceMinor === null) return 'Write the price in rupees, for example 149.';
        const r = await send(`${PATH}/extras/${e.key}`, 'PUT', {
          name: text(o['name']), description: text(o['description']) === '' ? null : text(o['description']), priceMinor, offered: o['offered'] === true,
          badge: text(o['badge']) === '' ? null : text(o['badge']), reason: reasonOf(o),
        });
        if (r.error !== null) return r.error;
        toast(`${text(o['name'])} saved`);
        reload();
        return null;
      }} />,
  );
  return (
    <>
      <h4 className={cx('ch')} style={{ marginTop: 18 }}>Add-ons, seats and credit packs</h4>
      <div className={cx('lst')} data-testid="cms-extras">
        {d.extras.map((e) => (
          <div key={e.key} className={cx('li')} data-testid="cms-extra" data-extra={e.key}>
            <div><b>{e.name}</b><small>{extraWords(e).line}{e.badge === null ? '' : ` · “${e.badge}”`}</small></div>
            <span className={cx('sp')} />
            <Chip t={e.offered ? 'Offered' : 'Not offered'} tone={e.offered ? 'g' : 'a'} />
            <Btn c="g" i="pen" onClick={() => edit(e)} testId="cms-extra-edit">Edit</Btn>
          </div>
        ))}
      </div>
    </>
  );
}
