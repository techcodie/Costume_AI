'use client';

/**
 * SIR'S ORDERS AND PAYMENTS (`VIEWS.orders`, `orDrawer`): his four KPI tiles,
 * revenue per day for 30 days, payment modes, the table, and the drawer with
 * its timeline. Read from app.cms_orders() (0168).
 *
 * Revenue is money received: an order with a payment time that was not
 * refunded. A cash-on-delivery order is paid when it is delivered.
 *
 * Where this departs from his file, and why:
 *   - His drawer has Mark shipped and Refund. Mark paid, Mark delivered and
 *     Mark failed are added, each only where it applies, because without them
 *     an order could never reach the statuses his table shows.
 *   - The timeline shows the steps the order really took, with their times;
 *     "Packed" is not recorded, so it is not drawn.
 *   - Refund records the refund. No payment gateway is connected for shop
 *     orders, so the money goes back by hand, and the box says so.
 */
import { useRouter } from 'next/navigation';

import { getJson, send, useRead } from '../api';
import { Chip, Kv, Nm } from '../bits';
import { Donut, Kpi, LineChart } from '../charts';
import { useCms } from '../CmsShell';
import { CmsTable, type Col } from '../CmsTable';
import { colAt, cx, fmt, tS } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, Drawer, useLayer } from '../layer';
import { Reading, rs, sentWords } from './commerce-common';

export interface Item { productId?: string; name: string; qty: number; priceMinor: number }
export interface Order {
  id: string; ref: string; at: string; cust: string; email: string | null; src: string; items: Item[]; n: number; amountMinor: number;
  mode: string; status: string; deliverTo: string; phone: string | null;
  paidAt: string | null; shippedAt: string | null; deliveredAt: string | null; refundedAt: string | null; failedAt: string | null;
  /** Its tax invoice's number, once issued (0207). */
  invoice: string | null;
}
export interface OrdersData { orders: Order[]; days: { day: string; amountMinor: number }[] }

export const ORDERS_PATH = '/api/admin/cms/orders';
const PATH = ORDERS_PATH;
const revenueOf = (o: Order): boolean => o.paidAt !== null && o.status !== 'Refunded';

export function OrdersPage(): React.ReactElement {
  const [load, reload] = useRead<OrdersData>(PATH);
  return <Reading load={load}>{(d) => <Orders d={d} reload={reload} />}</Reading>;
}

export function Timeline({ o }: { o: Order }): React.ReactElement {
  const cod = o.mode === 'COD';
  const steps: [string, string | null][] = [
    ['Order placed', o.at],
    ...(o.failedAt === null ? [] : [['Payment failed', o.failedAt] as [string, string]]),
    ...(o.paidAt === null || (cod && o.deliveredAt !== null && o.paidAt === o.deliveredAt) ? [] : [['Payment received', o.paidAt] as [string, string]]),
    ...(o.shippedAt === null ? [] : [['Shipped', o.shippedAt] as [string, string]]),
    ...(o.deliveredAt === null ? [] : [[cod ? 'Delivered, cash collected' : 'Delivered', o.deliveredAt] as [string, string]]),
    ...(o.refundedAt === null ? [] : [['Refunded', o.refundedAt] as [string, string]]),
  ];
  return (
    <div className={cx('lst')} data-testid="order-timeline">
      {steps.map(([s, t]) => (
        <div key={s} className={cx('li')} data-step={s}><span style={{ color: s === 'Payment failed' ? '#c33' : '#1f9a7b' }}><Icon n={s === 'Payment failed' ? 'x' : 'check'} s={14} /></span><b>{s}</b><span className={cx('sp')} /><small>{tS(t)}</small></div>
      ))}
    </div>
  );
}

type Verb = 'paid' | 'shipped' | 'delivered' | 'refunded' | 'failed';

function OrderDrawer({ o, step }: { o: Order; step: (o: Order, verb: Verb, reopen: boolean) => Promise<string | null> }): React.ReactElement {
  const layer = useLayer();
  const canShip = o.status === 'Paid' || (o.status === 'Pending' && o.mode === 'COD');
  const canRefund = o.paidAt !== null && ['Paid', 'Shipped', 'Delivered'].includes(o.status);
  const go = (verb: Exclude<Verb, 'refunded'>): void => { void step(o, verb, true).then((e) => { if (e !== null) layer.toast(e); }); };
  return (
    <Drawer title={o.ref} sub={`${o.cust} · ${tS(o.at)}`} testId="order-drawer"
      foot={<>
        {o.status === 'Pending' ? <button type="button" className={cx('btn g')} onClick={() => go('paid')} data-testid="order-paid">Mark paid</button> : null}
        {canShip ? <button type="button" className={cx('btn g')} onClick={() => go('shipped')} data-testid="order-shipped">Mark shipped</button> : null}
        {o.status === 'Shipped' ? <button type="button" className={cx('btn g')} onClick={() => go('delivered')} data-testid="order-delivered">Mark delivered</button> : null}
        {o.status === 'Pending' ? <button type="button" className={cx('btn g')} onClick={() => go('failed')} data-testid="order-failed">Mark failed</button> : null}
        {canRefund ? <button type="button" className={cx('btn no')} data-testid="order-refund" onClick={() => layer.open(
          <ConfirmBox label="Record the refund" msg={`${o.ref} will be marked refunded (${rs(o.amountMinor)}). No payment gateway is connected for shop orders, so the money goes back by hand, by bank transfer or cash; this records that it did.`}
            onYes={async () => step(o, 'refunded', false)} />,
        )}>Refund</button> : null}
      </>}>
      <Kv a={[
        ['Amount', rs(o.amountMinor)], ['Items', fmt(o.n)], ['Payment', o.mode === 'COD' ? 'COD (cash on delivery)' : o.mode], ['Source', o.src],
        ['Status', <Chip key="s" t={o.status} />], ['Placed', tS(o.at)], ['Deliver to', o.deliverTo], ['Phone', o.phone ?? '-'],
      ]} />
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Items</h4>
      <div className={cx('lst')}>
        {o.items.map((i, k) => <div key={`${k}:${i.name}`} className={cx('li')}><b>{i.name}</b><span className={cx('sp')} /><small>{fmt(i.qty)} × {rs(i.priceMinor)}</small></div>)}
      </div>
      <h4 className={cx('ch')} style={{ marginTop: 16 }}>Timeline</h4>
      <Timeline o={o} />
    </Drawer>
  );
}

function Orders({ d, reload }: { d: OrdersData; reload: () => void }): React.ReactElement {
  const layer = useLayer();
  const router = useRouter();
  const { refreshCounts } = useCms();

  /* After a step: the table and the counts read again, and (as his file does) the drawer opens again on the order as it is now. */
  const step = async (o: Order, verb: Verb, reopen: boolean): Promise<string | null> => {
    const r = await send<{ status: string; sent: { queued: number; failed: number } | null }>(`${PATH}/${encodeURIComponent(o.id)}/${verb}`, 'POST');
    if (r.error !== null) return r.error;
    const sent = r.value?.sent ?? null;
    layer.toast(verb === 'shipped' && sent !== null ? `Marked shipped. Customer told: ${sentWords(sent)}`
      : verb === 'refunded' ? 'Refund recorded. Return the money by hand: no payment gateway is connected for shop orders.'
        : `Marked ${r.value?.status.toLowerCase() ?? verb}`);
    reload();
    refreshCounts();
    if (reopen) {
      const l = await getJson<OrdersData>(PATH);
      const now = l.state === 'ok' ? l.value.orders.find((x) => x.id === o.id) : undefined;
      if (now !== undefined) layer.open(<OrderDrawer o={now} step={step} />);
    }
    return null;
  };
  const open = (o: Order): void => layer.open(<OrderDrawer o={o} step={step} />);

  const paid = d.orders.filter(revenueOf);
  const revenue = paid.reduce((a, o) => a + o.amountMinor, 0);
  const days = d.days.map((x) => x.amountMinor / 100);
  const modes = Object.entries(d.orders.reduce<Record<string, number>>((m, o) => ({ ...m, [o.mode]: (m[o.mode] ?? 0) + 1 }), {}));
  const cols: Col<Order>[] = [
    { k: 'ref', l: 'Order', f: (r) => <Nm n={r.ref} s={tS(r.at)} />, v: (r) => r.ref },
    { k: 'cust', l: 'Customer' },
    { k: 'src', l: 'Source' },
    { k: 'n', l: 'Items', a: 'right', f: (r) => fmt(r.n) },
    { k: 'amount', l: 'Amount', a: 'right', f: (r) => rs(r.amountMinor), v: (r) => r.amountMinor },
    { k: 'mode', l: 'Payment' },
    { k: 'invoice', l: 'Invoice', f: (r) => (r.invoice === null ? <span className={cx('sub')}>None</span> : <span className={cx('chip ch-g')}>{r.invoice}</span>) },
    { k: 'status', l: 'Status', f: (r) => <Chip t={r.status} /> },
  ];
  /* Sir's 14 December order page and its invoice. */
  const page = (o: Order): void => router.push(`/admin/orderview?id=${encodeURIComponent(o.id)}`);
  return (
    <div className={cx('bento')}>
      <div className={cx('c3')}><Kpi l="Revenue" v={rs(revenue)} d={`${fmt(paid.length)} paid orders`} k="#1f9a7b" ico="coin" sp={days.slice(-12)} testId="kpi-revenue" /></div>
      <div className={cx('c3')}><Kpi l="Average order" v={rs(paid.length === 0 ? 0 : Math.round(revenue / paid.length))} d="paid orders" k="#8b6cf0" ico="cart" testId="kpi-average" /></div>
      <div className={cx('c3')}><Kpi l="Pending" v={fmt(d.orders.filter((o) => o.status === 'Pending').length)} d="awaiting payment" k="#d98a1d" ico="alert" testId="kpi-pending" /></div>
      <div className={cx('c3')}><Kpi l="Failed or refunded" v={fmt(d.orders.filter((o) => o.status === 'Failed' || o.status === 'Refunded').length)} d="check payments" k="#c33" ico="flag" testId="kpi-failed" /></div>
      <div className={cx('card c8')} data-card>
        <h3>Revenue per day<small>last 30 days</small></h3>
        <LineChart series={[{ n: 'Revenue', c: '#1f9a7b', d: days }]} labels={d.days.map((x) => Number(x.day.slice(8, 10)))} h={200} />
      </div>
      <div className={cx('card c4')} data-card>
        <h3>Payment modes</h3>
        {modes.length === 0 ? <p className={cx('sub')}>No orders yet.</p> : <Donut items={modes.map(([l, v], i) => ({ l, v, c: colAt(i) }))} u="orders" s={120} />}
      </div>
      <div className={cx('card c12')} data-card>
        <CmsTable<Order> id="or" name="orders" rows={d.orders} cols={cols}
          filters={[{ k: 'status', l: 'Status' }, { k: 'mode', l: 'Payment' }, { k: 'src', l: 'Source' }]}
          search={['ref', 'cust']} onRow={open}
          actions={[
            { l: 'View', i: 'eye', fn: open },
            { l: 'View order', fn: page },
            { l: 'Invoice', c: 'ok', if: (r) => r.invoice !== null || (r.paidAt !== null && ['Paid', 'Shipped', 'Delivered'].includes(r.status)),
              fn: (r) => router.push(r.invoice !== null ? `/admin/invoice?id=${encodeURIComponent(r.id)}` : `/admin/orderview?id=${encodeURIComponent(r.id)}&invoice=1`) },
          ]} />
      </div>
    </div>
  );
}
