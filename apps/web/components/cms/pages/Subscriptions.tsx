'use client';

/**
 * SIR'S 14 DECEMBER SUBSCRIPTIONS (VIEWS.subs, spxView): paid members, what
 * they bought and the teams they added, from the billing tables (0208).
 *
 * Where it departs from his file, it says the truth instead:
 *   - A member is a studio, named with its owner. "Paid by" says Razorpay, a
 *     plan the platform team granted with no payment, or a trial; only the
 *     first is counted as paying.
 *   - An amount is what the member's last plan invoice charged before GST.
 *     A member with no plan invoice has no amount, rather than a list price.
 *   - A purchase is an invoice, and every invoice is a payment received, so
 *     there is no Failed or Refunded purchase to count: a renewal Razorpay
 *     could not charge shows as the member being Past due, and a refund is
 *     made in Razorpay, not recorded here.
 *   - "Came from" (a coupon or a referral) is not recorded, so it is not shown.
 *   - Add seats, Change plan and Cancel renewal move money a member agreed to
 *     with Razorpay; they are the member's to do from their Billing page, and
 *     each button here says so. Plan prices are edited on Payouts and prices.
 */
import Link from 'next/link';
import { useState } from 'react';

import { useRead } from '../api';
import { Empty, Note } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { cx, dS, fmt, sum } from '../format';
import { Icon } from '../icons';
import { Modal, useLayer } from '../layer';
import { rs } from './commerce-common';

type Status = 'Active' | 'Trial' | 'Past due' | 'Cancelled' | 'Expired';
interface TeamMember { id: string; name: string; email: string; role: string; since: string }
export interface Member {
  id: string; name: string; plan: string; planName: string;
  owner: { id: string; name: string; email: string } | null;
  status: Status; paidBy: string; cycle: 'monthly' | 'yearly' | null;
  amountMinor: number | null; amountDays: number | null;
  since: string; paidSince: string | null; trialEndsAt: string | null; periodEnd: string | null; scheduledPlan: string | null;
  team: TeamMember[]; boughtSeats: number; boughtViewers: number; invited: number;
  seats: number | null; used: number;
}
export interface Purchase {
  id: string; number: string; at: string; orgId: string; org: string; plan: string | null; planName: string | null; item: string | null;
  kind: string; subtotalMinor: number; gstMinor: number; totalMinor: number;
}
interface PlanRow { key: string; name: string; monthlyMinor: number; yearlyMinor: number; offered: boolean; badge: string | null; seats: number | null }
interface Extra { key: string; kind: 'seat' | 'viewer'; name: string; priceMinor: number; offered: boolean }
interface SubsData { members: Member[]; purchases: Purchase[]; plans: PlanRow[]; extras: Extra[]; free: number; students: number; starterSeats: number | null }

const PATH = '/api/admin/cms/subscriptions';
const DAY = 86_400_000;
const LIVE: readonly Status[] = ['Active', 'Past due'];
const paying = (m: Member): boolean => m.paidBy === 'Razorpay' && LIVE.includes(m.status);
/** A month of what the member pays, from its last plan invoice; null when there is none to go by. */
const monthly = (m: Member): number | null => (m.amountMinor === null || m.cycle === null ? null : m.cycle === 'yearly' ? m.amountMinor / 12 : m.amountMinor);
const per = (m: Member): string => (m.amountDays === null ? '' : m.amountDays >= 360 ? ' /yr' : m.amountDays <= 31 ? ' /mo' : ` for ${m.amountDays} days`);
const billing = (m: Member): string => (m.cycle === 'yearly' ? 'Yearly' : m.cycle === 'monthly' ? 'Monthly' : '-');
const what = (p: Purchase): string => p.planName ?? p.item ?? '';

/** His `spxStat`: green for a good state, amber for one that needs a look, grey for one that is over. */
function Stat({ s }: { s: string }): React.ReactElement {
  const tone = s === 'Active' || s === 'Paid' ? 'g' : s === 'Trial' || s === 'Past due' ? 'w' : 'h';
  return <span className={cx(`cmp ${tone}`)}>{s}</span>;
}

/** His `spxBar`: a label, a bar and a figure. */
function Bar({ label, sub, v, mx, right, color }: { label: string; sub: string; v: number; mx: number; right: string; color?: string }): React.ReactElement {
  return (
    <div className={cx('cvb')}>
      <span><b>{label}</b><small>{sub}</small></span>
      <div><i style={{ width: `${mx > 0 ? (v / mx) * 100 : 0}%`, ...(color === undefined ? {} : { background: color }) }} /></div>
      <b className={cx('mono')}>{right}</b>
    </div>
  );
}

function nextBill(m: Member): string {
  if (m.status === 'Cancelled') return m.periodEnd === null ? 'Ends at period end' : `Ends ${dS(m.periodEnd)}`;
  if (m.status === 'Expired') return 'Ended';
  if (m.status === 'Trial') return m.trialEndsAt === null ? 'Trial' : `Trial ends ${dS(m.trialEndsAt)}`;
  if (m.paidBy === 'Granted') return 'Not billed';
  if (m.status === 'Past due') return m.periodEnd === null ? 'Overdue' : `Overdue since ${dS(m.periodEnd)}`;
  return m.periodEnd === null ? '-' : dS(m.periodEnd);
}
const seatsText = (m: Member): string => (m.seats === null ? `${m.used} seats, no limit` : `${m.used} of ${m.seats} seats`);

/** His `spxWeeks`: new paying members a week for twelve weeks, with what was collected in the bar's title. */
function Weeks({ members, purchases, now }: { members: Member[]; purchases: Purchase[]; now: number }): React.ReactElement {
  const W = 12;
  const weekOf = (t: string): number => W - 1 - Math.floor((now - new Date(t).getTime()) / (7 * DAY));
  const a = Array.from({ length: W }, () => 0);
  const r = Array.from({ length: W }, () => 0);
  for (const m of members) {
    if (m.paidSince === null) continue;
    const i = weekOf(m.paidSince);
    if (i >= 0 && i < W) a[i] = (a[i] ?? 0) + 1;
  }
  for (const p of purchases) {
    const i = weekOf(p.at);
    if (i >= 0 && i < W) r[i] = (r[i] ?? 0) + p.subtotalMinor;
  }
  const mx = Math.max(1, ...a);
  const w = 640 / W;
  return (
    <svg viewBox="0 0 640 150" style={{ width: '100%', height: 150 }} data-testid="subs-weeks">
      <line x1="0" y1="124" x2="640" y2="124" stroke="#e8e4da" />
      {a.map((v, i) => (
        <g key={`w${i}`}>
          <rect x={i * w + 6} y={124 - (v / mx) * 108} width={w - 12} height={(v / mx) * 108} rx="4" fill="#6a4fd0" opacity=".88">
            <title>{`Week ${i + 1}: ${v} new paying members, ${rs(r[i] ?? 0)} collected before GST`}</title>
          </rect>
          <text x={i * w + w / 2} y={118 - (v / mx) * 108} fontSize="10" textAnchor="middle" fill="#555">{v > 0 ? v : ''}</text>
        </g>
      ))}
      <text x="0" y="145" fontSize="10" style={{ fill: 'var(--cms-faint)' }}>12 weeks ago</text>
      <text x="640" y="145" fontSize="10" style={{ fill: 'var(--cms-faint)' }} textAnchor="end">This week</text>
    </svg>
  );
}

function Overview({ d }: { d: SubsData }): React.ReactElement {
  const [now] = useState(() => Date.now());
  const pay = d.members.filter(paying);
  const act = d.members.filter((m) => LIVE.includes(m.status));
  const live = d.members.filter((m) => m.status !== 'Expired' && m.status !== 'Cancelled');
  const known = pay.filter((m) => monthly(m) !== null);
  const mrr = sum(known, (m) => monthly(m) ?? 0);
  const month = now - 30 * DAY;
  const fresh = d.members.filter((m) => m.paidSince !== null && new Date(m.paidSince).getTime() >= month).length;
  const cancelling = d.members.filter((m) => m.status === 'Cancelled').length;
  const seats = sum(live, (m) => m.team.length);
  const byPlan = d.plans.map((p) => {
    const on = act.filter((m) => m.plan === p.key);
    return { p, n: on.length, mrr: sum(on.filter(paying), (m) => monthly(m) ?? 0) };
  });
  const enterprise = act.filter((m) => m.plan === 'enterprise').length;
  const mx = Math.max(1, d.free, d.students, enterprise, ...byPlan.map((x) => x.n));
  const sizes = ([['Just the owner', 1, 1], ['2 to 3 people', 2, 3], ['4 to 6 people', 4, 6], ['7 or more', 7, 1e9]] as const)
    .map(([l, lo, hi]) => ({ l, n: act.filter((m) => m.team.length >= lo && m.team.length <= hi).length }));
  const smx = Math.max(1, ...sizes.map((x) => x.n));
  const mon = pay.filter((m) => m.cycle === 'monthly').length;
  const yr = pay.filter((m) => m.cycle === 'yearly').length;
  return (
    <>
      <div className={cx('rg-k')} style={{ marginBottom: 14 }}>
        <div className={cx('rg-c')} data-testid="subs-paying"><small>Paying members</small><b>{fmt(pay.length)}</b>
          <em>{d.members.filter((m) => m.status === 'Trial').length} on trial · {d.members.filter((m) => m.status === 'Past due').length} payment overdue</em></div>
        <div className={cx('rg-c')} data-testid="subs-mrr"><small>Monthly recurring revenue</small><b>{rs(mrr)}</b>
          <em>{rs(mrr * 12)} a year, before GST{known.length < pay.length ? ` · ${pay.length - known.length} with no plan invoice not counted` : ''}</em></div>
        <div className={cx('rg-c')}><small>New in 30 days</small><b>{fmt(fresh)}</b><em>{cancelling} cancelling at period end</em></div>
        <div className={cx('rg-c')}><small>Team members added</small><b>{fmt(seats)}</b><em>{live.length > 0 ? (seats / live.length).toFixed(1) : '0'} per account</em></div>
      </div>
      <div className={cx('g2')} style={{ gap: 14 }}>
        <div className={cx('mksec')}>
          <h4>Who is on which plan</h4>
          <Bar label="Free" sub="Starter, not paying" v={d.free} mx={mx} right={fmt(d.free)} color="#c9c4d8" />
          <Bar label="Student" sub="free for students" v={d.students} mx={mx} right={fmt(d.students)} color="#c9c4d8" />
          {byPlan.map((x) => <Bar key={x.p.key} label={x.p.name} sub={`${rs(x.mrr)} a month`} v={x.n} mx={mx} right={fmt(x.n)} />)}
          {enterprise > 0 ? <Bar label="Enterprise" sub="agreed per organisation" v={enterprise} mx={mx} right={fmt(enterprise)} /> : null}
          <div className={cx('row')} style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <span className={cx('chip')}>Monthly billing: <b>{mon}</b></span><span className={cx('chip')}>Yearly billing: <b>{yr}</b></span>
          </div>
        </div>
        <div className={cx('mksec')}>
          <h4>Team size of paying accounts</h4>
          {sizes.map((x) => <Bar key={x.l} label={x.l} sub="" v={x.n} mx={smx} right={`${x.n} accounts`} />)}
        </div>
      </div>
      <div className={cx('g2')} style={{ gap: 14 }}>
        <div className={cx('mksec')}><h4>New paying members per week</h4><Weeks members={d.members} purchases={d.purchases} now={now} /></div>
        <div className={cx('mksec')}>
          <h4>Latest purchases</h4>
          {d.purchases.length === 0 ? <Empty>No purchases yet.</Empty> : (
            <div className={cx('lst')}>
              {d.purchases.slice(0, 7).map((p) => (
                <div key={p.id} className={cx('li')} style={{ padding: '7px 12px', gap: 8 }}>
                  <span style={{ minWidth: 0 }}><b>{p.org}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{what(p)} · {p.kind} · {dS(p.at)}</small></span>
                  <span className={cx('sp')} /><b className={cx('mono')}>{rs(p.totalMinor)}</b><Stat s="Paid" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/** His spxView: the member, its team and what it paid. */
function MemberView({ m, paid }: { m: Member; paid: Purchase[] }): React.ReactElement {
  const { close } = useLayer();
  const not = (doing: string): string => `${doing} is the member's to do from their Billing page: the payment is between them and Razorpay.`;
  return (
    <Modal title={m.name} sub={`${m.owner?.email ?? 'No owner'} · ${m.planName}`} testId="subs-view"
      foot={<>
        <button type="button" className={cx('btn g')} disabled title={not('Changing the plan')}>Change plan</button>
        <button type="button" className={cx('btn g')} disabled title={not('Adding seats')}>Add seats</button>
        <button type="button" className={cx('btn g')} disabled title={not('Cancelling the renewal')}>Cancel renewal</button>
        <button type="button" className={cx('btn vi')} onClick={close}>Close</button>
      </>}>
      <div className={cx('spg')}>
        <div><small>Plan</small><b>{m.planName} · {billing(m)}</b></div>
        <div><small>Amount</small><b>{m.amountMinor === null ? 'No plan invoice' : `${rs(m.amountMinor)}${per(m)}`}</b></div>
        <div><small>Status</small><b><Stat s={m.status} /></b></div>
        <div><small>Member since</small><b>{dS(m.paidSince ?? m.since)}</b></div>
        <div><small>{m.status === 'Cancelled' ? 'Ends on' : m.status === 'Expired' ? 'Ended' : 'Next bill'}</small><b>{nextBill(m)}</b></div>
        <div><small>Paid by</small><b>{m.paidBy}</b></div>
        <div><small>Auto renew</small><b>{m.paidBy === 'Razorpay' && m.status !== 'Cancelled' ? 'On' : 'Off'}</b></div>
        <div><small>Plan change waiting</small><b>{m.scheduledPlan ?? 'None'}</b></div>
      </div>
      <h4 className={cx('ch')} style={{ marginTop: 12 }}>Team · {seatsText(m)}</h4>
      {m.seats === null ? null : <div className={cx('spseat')}><i style={{ width: `${Math.min(100, (m.used / Math.max(1, m.seats)) * 100)}%` }} /></div>}
      <div className={cx('lst')} style={{ maxHeight: 170, overflow: 'auto' }} data-testid="subs-team">
        {m.team.map((t) => (
          <div key={t.id} className={cx('li')} style={{ padding: '6px 12px', gap: 8 }} data-member={t.id}>
            <b>{t.name}</b><small style={{ color: 'var(--cms-faint)' }}>{t.email}</small><span className={cx('sp')} /><span className={cx('rolep')}>{t.role}</span>
          </div>
        ))}
      </div>
      {m.invited > 0 ? <p className={cx('sub')} style={{ margin: '6px 0 0' }}>{m.invited} invitation{m.invited === 1 ? '' : 's'} waiting to be accepted.</p> : null}
      <h4 className={cx('ch')} style={{ marginTop: 12 }}>What they paid</h4>
      <div className={cx('lst')} style={{ maxHeight: 150, overflow: 'auto' }} data-testid="subs-paid">
        {paid.length > 0 ? paid.map((p) => (
          <div key={p.id} className={cx('li')} style={{ padding: '6px 12px', gap: 8 }} data-invoice={p.number}>
            <b>{p.kind}</b><small style={{ color: 'var(--cms-faint)' }}>{dS(p.at)} · {p.number} · {what(p)}</small><span className={cx('sp')} /><b className={cx('mono')}>{rs(p.totalMinor)}</b><Stat s="Paid" />
          </div>
        )) : <div className={cx('empty')} style={{ padding: 12 }}>{m.status === 'Trial' ? 'No payment yet (trial).' : 'No payment recorded.'}</div>}
      </div>
    </Modal>
  );
}

function Members({ d, view }: { d: SubsData; view: (m: Member) => void }): React.ReactElement {
  const cols: Col<Member>[] = [
    { k: 'name', l: 'Member', f: (r) => <><b>{r.name}</b><small style={{ display: 'block', color: 'var(--cms-faint)' }}>{r.owner?.email ?? 'No owner'}</small></>, v: (r) => `${r.name} ${r.owner?.email ?? ''}` },
    { k: 'planName', l: 'Plan', f: (r) => <span className={cx('rolep')}>{r.planName}</span> },
    { k: 'billing', l: 'Billing', v: billing },
    { k: 'amountMinor', l: 'Amount', a: 'right', f: (r) => (r.amountMinor === null ? <span className={cx('sub')}>No invoice</span> : <>{rs(r.amountMinor)}<small style={{ color: 'var(--cms-faint)' }}>{per(r)}</small></>) },
    { k: 'status', l: 'Status', f: (r) => <Stat s={r.status} /> },
    { k: 'paidBy', l: 'Paid by' },
    { k: 'used', l: 'Team', a: 'right', f: (r) => <><b>{r.used}</b><small style={{ color: 'var(--cms-faint)' }}>{r.seats === null ? ' seats, no limit' : ` of ${r.seats} seats`}</small></> },
    { k: 'since', l: 'Since', f: (r) => dS(r.paidSince ?? r.since), v: (r) => r.paidSince ?? r.since },
    { k: 'next', l: 'Next bill', f: nextBill, v: nextBill },
  ];
  return (
    <CmsTable<Member> id="sbs" name="subscribers" rows={d.members} cols={cols}
      filters={[{ k: 'planName', l: 'Plan' }, { k: 'billing', l: 'Billing' }, { k: 'status', l: 'Status' }, { k: 'paidBy', l: 'Paid by' }]}
      search={['name', 'planName']} onRow={view}
      actions={[
        { l: 'View', i: 'eye', fn: view },
        { l: 'Email', i: 'mail', if: (r) => r.owner !== null, fn: (r) => { window.location.href = `mailto:${r.owner?.email ?? ''}?subject=${encodeURIComponent(`Your CostumeAI ${r.planName} plan`)}`; } },
      ]} />
  );
}

function Purchases({ d }: { d: SubsData }): React.ReactElement {
  const { toast } = useLayer();
  const [range, setRange] = useState('all');
  const [now] = useState(() => Date.now());
  const rows = range === 'all' ? d.purchases : d.purchases.filter((p) => new Date(p.at).getTime() >= now - Number(range) * DAY);
  const overdue = d.members.filter((m) => m.status === 'Past due').length;
  const cols: Col<Purchase>[] = [
    { k: 'at', l: 'Date', f: (r) => dS(r.at) },
    { k: 'number', l: 'Invoice', f: (r) => <span className={cx('mono')}>{r.number}</span> },
    { k: 'org', l: 'Member' },
    { k: 'what', l: 'Plan or item', v: what },
    { k: 'kind', l: 'Kind' },
    { k: 'subtotalMinor', l: 'Price', a: 'right', f: (r) => rs(r.subtotalMinor) },
    { k: 'gstMinor', l: 'GST', a: 'right', f: (r) => rs(r.gstMinor) },
    { k: 'totalMinor', l: 'Total', a: 'right', f: (r) => <b>{rs(r.totalMinor)}</b> },
  ];
  const copyCsv = (): void => {
    const qt = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [['Date', 'Invoice', 'Member', 'Plan or item', 'Kind', 'Price', 'GST', 'Total'].map(qt).join(',')]
      .concat(rows.map((p) => [p.at.slice(0, 10), p.number, p.org, what(p), p.kind, p.subtotalMinor / 100, p.gstMinor / 100, p.totalMinor / 100].map(qt).join(',')));
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast('CSV copied to clipboard'), () => toast('Copy blocked by the browser'));
  };
  return (
    <>
      <div className={cx('ifx-f')}>
        <select value={range} onChange={(e) => setRange(e.target.value)} aria-label="Range" data-testid="subs-range">
          {[['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year'], ['all', 'All time']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span className={cx('sp')} />
        <button type="button" className={cx('btn g sm')} onClick={copyCsv}><Icon n="copy" s={13} /> Copy CSV</button>
      </div>
      <div className={cx('rg-k')} style={{ marginBottom: 12 }}>
        <div className={cx('rg-c')} data-testid="subs-collected"><small>Collected</small><b>{rs(sum(rows, (p) => p.totalMinor))}</b><em>{rows.length} paid purchases</em></div>
        <div className={cx('rg-c')}><small>GST included</small><b>{rs(sum(rows, (p) => p.gstMinor))}</b><em>on these invoices</em></div>
        <div className={cx('rg-c')}><small>Payment overdue</small><b>{overdue}</b><em>renewals Razorpay could not charge</em></div>
      </div>
      <CmsTable<Purchase> id="sbp" name="purchases" rows={rows} cols={cols} filters={[{ k: 'kind', l: 'Kind' }, { k: 'what', l: 'Plan or item' }]} search={['number', 'org']} size={12} />
      <Note>Every purchase here is an invoice for a payment received. A refund is made in Razorpay and is not recorded in the app.</Note>
    </>
  );
}

function Teams({ d, view }: { d: SubsData; view: (m: Member) => void }): React.ReactElement {
  const live = d.members.filter((m) => m.status !== 'Expired' && m.status !== 'Cancelled')
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return (
    <>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Everyone each member studio has added to its team. A plan includes a number of team seats; a studio buys more from its Billing page.</p>
      {live.length === 0 ? <Empty>No member studios yet.</Empty> : (
        <div className={cx('mkcards t')}>
          {live.map((m) => (
            <div key={m.id} className={cx('mkcard')} data-team={m.id}>
              <div className={cx('row')} style={{ gap: 6 }}><b>{m.name}</b><span className={cx('sp')} /><span className={cx('rolep')}>{m.planName}</span></div>
              <small>{m.owner?.name ?? 'No owner'} · {m.status}</small>
              {m.seats === null ? null : <div className={cx('spseat')}><i style={{ width: `${Math.min(100, (m.used / Math.max(1, m.seats)) * 100)}%` }} /></div>}
              <div className={cx('row')} style={{ fontSize: 12 }}>
                <b data-testid="team-seats">{seatsText(m)}</b><span className={cx('sp')} />
                <small>{m.boughtSeats > 0 ? `${m.boughtSeats} bought` : m.seats === null ? 'plan has no limit' : `${m.seats} included`}</small>
              </div>
              <div className={cx('spmem')}>
                {m.team.slice(0, 5).map((t) => <span key={t.id} title={`${t.email} · ${t.role}`}>{t.name.split(' ')[0]}</span>)}
                {m.team.length > 5 ? <span>+{m.team.length - 5}</span> : null}
                {m.invited > 0 ? <span className={cx('inv')} title="Invitations not yet accepted">{m.invited} invited</span> : null}
              </div>
              <div className={cx('row')} style={{ marginTop: 8, gap: 6 }}>
                <button type="button" className={cx('btn g sm')} onClick={() => view(m)}>View team</button>
                <button type="button" className={cx('btn g sm')} disabled title="A studio buys seats from its Billing page: the payment is between it and Razorpay.">Add seats</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Plans({ d }: { d: SubsData }): React.ReactElement {
  const act = d.members.filter((m) => LIVE.includes(m.status));
  const seat = d.extras.find((e) => e.kind === 'seat' && e.offered);
  return (
    <>
      <p className={cx('sub')} style={{ margin: '0 0 10px' }}>Prices exclude 18% GST. A changed price applies to new purchases; a running subscription keeps the price it started on.</p>
      <div className={cx('mkcards t')}>
        <div className={cx('mkcard')} data-plan="starter">
          <div className={cx('row')}><b style={{ font: '800 18px var(--cms-fh)' }}>Starter</b><span className={cx('sp')} /><span className={cx('chip')}>{fmt(d.free)} studios</span></div>
          <div className={cx('mkn')}>₹0<small style={{ fontSize: 12, color: 'var(--cms-faint)' }}> /month</small></div>
          <small>Always free</small>
          <div className={cx('row')} style={{ fontSize: 12.5, marginTop: 8 }}><span>{d.starterSeats ?? 'No'} seat{d.starterSeats === 1 ? '' : 's'} included</span><span className={cx('sp')} /><span>{seat === undefined ? 'no extra seats' : `${rs(seat.priceMinor)} per extra seat`}</span></div>
        </div>
        {d.plans.map((p) => (
          <div key={p.key} className={cx('mkcard')} data-plan={p.key}>
            <div className={cx('row')}>
              <b style={{ font: '800 18px var(--cms-fh)' }}>{p.name}</b><span className={cx('sp')} />
              {p.offered ? null : <span className={cx('chip ch-a')}>Not offered</span>}
              <span className={cx('chip')}>{fmt(act.filter((m) => m.plan === p.key).length)} members</span>
            </div>
            <div className={cx('mkn')}>{rs(p.monthlyMinor)}<small style={{ fontSize: 12, color: 'var(--cms-faint)' }}> /month</small></div>
            <small>{rs(p.yearlyMinor)} a year{p.badge === null ? '' : ` · ${p.badge}`}</small>
            <div className={cx('row')} style={{ fontSize: 12.5, marginTop: 8 }}>
              <span>{p.seats === null ? 'No seat limit' : `${p.seats} seat${p.seats === 1 ? '' : 's'} included`}</span><span className={cx('sp')} />
              <span>{p.seats === null || seat === undefined ? 'no extra seats needed' : `${rs(seat.priceMinor)} per extra seat`}</span>
            </div>
            <Link className={cx('btn g sm')} style={{ marginTop: 10 }} href="/admin/payments">Edit plan</Link>
          </div>
        ))}
      </div>
    </>
  );
}

type Tab = 'ov' | 'sub' | 'pur' | 'team' | 'plan';

export function SubscriptionsPage(): React.ReactElement {
  const { open } = useLayer();
  const [load] = useRead<SubsData>(PATH);
  const [tab, setTab] = useState<Tab>('ov');
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  if (load.state !== 'ok') return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  const d = load.value;
  const view = (m: Member): void => open(<MemberView m={m} paid={d.purchases.filter((p) => p.orgId === m.id)} />);
  const tabs: [Tab, string][] = [['ov', 'Overview'], ['sub', `Members (${d.members.length})`], ['pur', `Purchases (${d.purchases.length})`], ['team', 'Teams and seats'], ['plan', 'Plans and prices']];
  return (
    <div className={cx('card')} data-card data-testid="subs-page">
      <div className={cx('seg')} style={{ marginBottom: 12 }}>
        {tabs.map(([k, l]) => <button key={k} type="button" className={tab === k ? cx('on') : undefined} onClick={() => setTab(k)} data-sptab={k}>{l}</button>)}
      </div>
      {tab === 'ov' ? <Overview d={d} /> : tab === 'sub' ? <Members d={d} view={view} /> : tab === 'pur' ? <Purchases d={d} /> : tab === 'team' ? <Teams d={d} view={view} /> : <Plans d={d} />}
    </div>
  );
}
