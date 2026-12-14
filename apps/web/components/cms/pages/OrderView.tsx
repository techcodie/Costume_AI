'use client';

/**
 * SIR'S 14 DECEMBER ORDER PAGE AND TAX INVOICE (VIEWS.orderview, VIEWS.invoice,
 * invClassic): an order on a page of its own, and its invoice, printable.
 * Read from the order itself and its invoice (0207).
 *
 * Where it departs from his file, it says the truth instead:
 *   - His file prices GST at 12% or 18% by source. Nothing recorded says what
 *     rate a shop product carries, so the admin chooses the rate, and the
 *     state the goods go to, when generating the invoice; until then the
 *     order shows its total and says the tax is worked out on the invoice.
 *   - The invoice prints the company's legal name, GSTIN, state and address
 *     as they were when it was issued (Settings), never a placeholder.
 *   - His Modern, Minimal and "your own" templates, and sending the invoice to
 *     the customer as it is made, are not built: the invoice is his Classic
 *     layout, and Download saves it as a file to send.
 *   - His timeline draws steps the order did not take ("Packed"); this one
 *     shows the steps it took, with their times (Orders and payments' own).
 */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';

import { send, useRead } from '../api';
import { Av, Chip, Empty, Kv } from '../bits';
import { useCms } from '../CmsShell';
import { cx, dS, tS } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { rs } from './commerce-common';
import { ORDERS_PATH, Timeline, type Order, type OrdersData } from './Orders';

interface Line { name: string; qty: number; priceMinor: number; grossMinor: number; taxableMinor: number }
export interface Invoice {
  id: string; orderId: string; number: string; gstPercent: number; place: string;
  supplier: { name: string; gstin: string; state: string; address: string };
  billTo: { name: string; email: string | null; address: string };
  payment: string; source: string; lines: Line[];
  taxableMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; totalMinor: number; issuedAt: string; issuedBy: string;
}
interface InvoiceRead {
  invoice: Invoice | null;
  company: { name: string | null; gstin: string | null; state: string | null; address: string | null };
  states: Record<string, string>;
}

/** An invoice's money: rupees with paise, always (₹1,234.00). */
const money = (minor: number): string => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const paid = (o: Order): boolean => o.paidAt !== null && ['Paid', 'Shipped', 'Delivered'].includes(o.status);

function useOrder(): { id: string; order: Order | null; state: 'loading' | 'refused' | 'ok'; error: string; reload: () => void } {
  const params = useSearchParams();
  const id = params?.get('id') ?? '';
  const [load, reload] = useRead<OrdersData>(ORDERS_PATH);
  // By its own id: the list is the admin's, read whole, and an order is found in it by identity, never by place.
  const order = load.state === 'ok' ? load.value.orders.find((o) => o.id === id) ?? null : null;
  return { id, order, state: load.state, error: load.state === 'refused' ? load.error : '', reload };
}

function GenerateForm({ o, read, done }: { o: Order; read: InvoiceRead; done: () => void }): React.ReactElement {
  const { toast } = useLayer();
  const names = Object.entries(read.states).map(([code, n]) => `${n} (${code})`);
  const codeOf = (label: string): string => /\((\d{2})\)$/.exec(label)?.[1] ?? '';
  const home = read.company.state === null ? '' : `${read.states[read.company.state] ?? ''} (${read.company.state})`;
  return (
    <FormModal title="Generate invoice" sub={`A tax invoice for ${o.ref}, numbered in the company's series. Prices include GST.`} label="Generate invoice" testId="order-invoice-form"
      fields={[
        { k: 'gst', l: 'GST rate, in percent', t: 'number', half: true },
        { k: 'place', l: 'Goods go to (place of supply)', t: 'select', o: names, half: true },
      ]}
      vals={{ gst: '', place: home }}
      save={async (v) => {
        const raw = v['gst'];
        if (raw === '' || raw === null) return 'Enter the GST rate for these goods.';
        const r = await send<Invoice>(`${ORDERS_PATH}/${encodeURIComponent(o.id)}/invoice`, 'POST', { gstPercent: Number(raw), place: codeOf(String(v['place'] ?? '')) });
        if (r.error !== null) return r.error;
        toast(`Invoice ${r.value?.number ?? ''} generated`);
        done();
        return null;
      }} />
  );
}

export function OrderViewPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const { refreshCounts } = useCms();
  const params = useSearchParams();
  const { id, order: o, state, error, reload } = useOrder();
  const [inv, reloadInv] = useRead<InvoiceRead>(id === '' ? null : `${ORDERS_PATH}/${encodeURIComponent(id)}/invoice`);
  const asked = useRef(false);
  const generate = (): void => {
    if (o === null || inv.state !== 'ok') return;
    open(<GenerateForm o={o} read={inv.value} done={() => { reload(); reloadInv(); }} />);
  };
  // Orders and payments' Invoice action on an order without one lands here and opens the form, once.
  useEffect(() => {
    if (asked.current || params?.get('invoice') !== '1' || o === null || inv.state !== 'ok' || inv.value.invoice !== null || !paid(o)) return;
    asked.current = true;
    generate();
  });
  if (id === '' || (state === 'ok' && o === null)) return <div className={cx('card')} data-card><Empty>Open an order from Orders and payments.</Empty></div>;
  if (state === 'refused') return <div className={cx('card')} data-card><Empty>{error}</Empty></div>;
  if (o === null) return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  const invoice = inv.state === 'ok' ? inv.value.invoice : null;
  const step = async (verb: 'shipped' | 'refunded', msg: string): Promise<string | null> => {
    const r = await send(`${ORDERS_PATH}/${encodeURIComponent(o.id)}/${verb}`, 'POST');
    if (r.error !== null) return r.error;
    toast(msg); reload(); refreshCounts();
    return null;
  };
  const canShip = o.status === 'Paid';
  const canRefund = paid(o);
  return (
    <div data-testid="order-page" data-order={o.id}>
      <div className={cx('row')} style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <Link className={cx('btn g')} href="/admin/orders">← Back to orders</Link>
        <b style={{ font: '700 20px var(--cms-fh)', letterSpacing: '.05em' }}>{o.ref}</b>
        <Chip t={o.status} /><span className={cx('chip ch-b')}>{o.src}</span>
        <span className={cx('sp')} />
        {invoice !== null ? (
          <Link className={cx('btn vi')} href={`/admin/invoice?id=${encodeURIComponent(o.id)}`} data-testid="order-view-invoice"><Icon n="eye" s={13} /> View invoice {invoice.number}</Link>
        ) : paid(o) ? (
          <button type="button" className={cx('btn vi')} onClick={generate} disabled={inv.state !== 'ok'} data-testid="order-make-invoice"><Icon n="check" s={13} /> Generate invoice</button>
        ) : <span className={cx('sub')}>Invoice is available once payment is received</span>}
        <button type="button" className={cx('btn g')} disabled={!canShip} data-testid="order-page-ship"
          onClick={() => { void step('shipped', 'Marked shipped. The customer is told by email.').then((e) => { if (e !== null) toast(e); }); }}>Mark shipped</button>
        <button type="button" className={cx('btn no')} disabled={!canRefund} data-testid="order-page-refund"
          onClick={() => open(<ConfirmBox label="Refund" msg={`Refund ${rs(o.amountMinor)} for ${o.ref}? No payment gateway is connected for shop orders, so the money goes back by hand; this records that it did.`}
            onYes={async () => step('refunded', 'Refund recorded')} />)}>Refund</button>
      </div>
      <div className={cx('ov-grid')}>
        <div className={cx('card')} data-card>
          <h3>Items<small>{o.items.length} {o.items.length === 1 ? 'line' : 'lines'}</small></h3>
          <div className={cx('lst')}>
            {o.items.map((l, i) => (
              <div key={`${i}:${l.name}`} className={cx('li')} style={{ padding: '12px 14px' }}>
                <span className={cx('chip ch-v')}>{i + 1}</span>
                <div style={{ flex: 1 }}><b>{l.name}</b><small>qty {l.qty} · {rs(l.priceMinor)} each{invoice !== null ? ` · GST ${invoice.gstPercent}%` : ''}</small></div>
                <b>{money(l.qty * l.priceMinor)}</b>
              </div>
            ))}
          </div>
          <div style={{ margin: '14px 4px 0', display: 'grid', gap: 4, maxWidth: 320, marginLeft: 'auto' }} data-testid="order-totals">
            {invoice !== null ? (
              <>
                <div className={cx('row')}><span>Taxable value</span><span className={cx('sp')} />{money(invoice.taxableMinor)}</div>
                <div className={cx('row')}><span>{invoice.place === invoice.supplier.state ? 'CGST + SGST' : 'IGST'}</span><span className={cx('sp')} />{money(invoice.cgstMinor + invoice.sgstMinor + invoice.igstMinor)}</div>
              </>
            ) : <small className={cx('sub')}>Prices include GST. The tax is worked out on the invoice, at the rate you choose.</small>}
            <div className={cx('row')} style={{ font: '700 17px var(--cms-fb)', borderTop: '2px solid #1d1b16', paddingTop: 8 }}><span>Total</span><span className={cx('sp')} />{money(o.amountMinor)}</div>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <div className={cx('card')} data-card>
            <h3>Customer</h3>
            <div className={cx('row')} style={{ marginBottom: 8 }}><Av n={o.cust} sz={38} /><div><b>{o.cust}</b><small className={cx('sub')} style={{ display: 'block' }}>{o.email ?? ''}</small></div></div>
            <Kv a={[['Deliver to', o.deliverTo], ['Phone', o.phone ?? '-']]} />
          </div>
          <div className={cx('card')} data-card>
            <h3>Payment and source</h3>
            <Kv a={[['Amount', rs(o.amountMinor)], ['Payment', o.mode], ['Source', o.src], ['Placed', tS(o.at)], ['Invoice', invoice?.number ?? 'Not generated']]} />
          </div>
          <div className={cx('card')} data-card><h3>Timeline</h3><Timeline o={o} /></div>
        </div>
      </div>
    </div>
  );
}

/** His invClassic, from the invoice as it was issued. */
function Classic({ o, inv, states }: { o: Order; inv: Invoice; states: Record<string, string> }): React.ReactElement {
  const state = (code: string): string => `${states[code] ?? code} (${code})`;
  // Which tax it is follows where the goods go, not which figure is zero: at 0% both are zero.
  const intra = inv.place === inv.supplier.state;
  const half = inv.gstPercent / 2;
  return (
    <>
      <div className={cx('hd')}>
        <div>
          <h1>TAX INVOICE</h1>
          <small>Invoice no. <b>{inv.number}</b></small>
          <small>Invoice date: {dS(inv.issuedAt)}</small>
          <small>Order: {o.ref} placed {tS(o.at)}</small>
        </div>
        <div style={{ textAlign: 'right' }}>
          <b style={{ font: '700 16px var(--cms-fb)' }}>{inv.supplier.name}</b>
          <small>{inv.supplier.address}</small>
          <small>{state(inv.supplier.state)}</small>
          <small>GSTIN: {inv.supplier.gstin}</small>
        </div>
      </div>
      <div className={cx('bx')}>
        <div>
          <small>BILLED TO</small><b>{inv.billTo.name}</b>
          {inv.billTo.email !== null ? <small>{inv.billTo.email}</small> : null}
          <small>{inv.billTo.address}</small>
          <small>Place of supply: {state(inv.place)}</small>
        </div>
        <div><small>PAYMENT</small><b>{inv.payment}</b><small>Source: {inv.source}</small><span className={cx('st')} data-testid="invoice-stamp">{o.status === 'Refunded' ? 'REFUNDED' : 'PAID'}</span></div>
      </div>
      <table>
        <thead><tr><th>#</th><th>Item</th><th className={cx('r')}>Qty</th><th className={cx('r')}>Taxable value</th><th className={cx('r')}>GST</th><th className={cx('r')}>Amount</th></tr></thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={`${i}:${l.name}`}><td>{i + 1}</td><td><b>{l.name}</b></td><td className={cx('r')}>{l.qty}</td><td className={cx('r')}>{money(l.taxableMinor)}</td><td className={cx('r')}>{inv.gstPercent}%</td><td className={cx('r')}>{money(l.grossMinor)}</td></tr>
          ))}
        </tbody>
      </table>
      <table style={{ width: '55%', marginLeft: 'auto' }}>
        <tbody className={cx('tot')}>
          <tr className={cx('tot')}><td>Taxable value</td><td className={cx('r')}>{money(inv.taxableMinor)}</td></tr>
          {intra ? (
            <>
              <tr className={cx('tot')}><td>CGST {half}%</td><td className={cx('r')}>{money(inv.cgstMinor)}</td></tr>
              <tr className={cx('tot')}><td>SGST {half}%</td><td className={cx('r')}>{money(inv.sgstMinor)}</td></tr>
            </>
          ) : <tr className={cx('tot')}><td>IGST {inv.gstPercent}%</td><td className={cx('r')}>{money(inv.igstMinor)}</td></tr>}
          <tr className={cx('gt')}><td>Total</td><td className={cx('r')}>{money(inv.totalMinor)}</td></tr>
        </tbody>
      </table>
      <small style={{ marginTop: 14 }}>Prices include GST. This is a computer-generated invoice and needs no signature.</small>
    </>
  );
}

export function InvoicePage(): React.ReactElement {
  const { toast } = useLayer();
  const { id, order: o, state, error } = useOrder();
  const [inv] = useRead<InvoiceRead>(id === '' ? null : `${ORDERS_PATH}/${encodeURIComponent(id)}/invoice`);
  const doc = useRef<HTMLDivElement | null>(null);
  const invoice = useMemo(() => (inv.state === 'ok' ? inv.value.invoice : null), [inv]);
  if (state === 'refused') return <div className={cx('card')} data-card><Empty>{error}</Empty></div>;
  if (inv.state === 'refused') return <div className={cx('card')} data-card><Empty>{inv.error}</Empty></div>;
  if (id === '' || (state === 'ok' && o === null) || (inv.state === 'ok' && invoice === null)) {
    return <div className={cx('card')} data-card><Empty>Generate an invoice from an order first.</Empty></div>;
  }
  if (o === null || invoice === null || inv.state !== 'ok') return <div className={cx('card')} data-card><Empty>Reading…</Empty></div>;
  // His Download: the invoice as a file of its own, with its own styles, to send or keep.
  const download = (): void => {
    const body = doc.current?.innerHTML ?? '';
    const css = '.cms-inv{font:13px/1.5 Arial,sans-serif;color:#1d1b16;max-width:820px;margin:0 auto;padding:40px 44px}.cms-inv h1{margin:0;letter-spacing:.1em}'
      + '.cms-inv table{width:100%;border-collapse:collapse;margin:18px 0}.cms-inv th{font-size:11px;text-transform:uppercase;text-align:left;border-bottom:2px solid #000;padding:8px 6px}'
      + '.cms-inv td{padding:9px 6px;border-bottom:1px solid #ddd;vertical-align:top}.cms-r{text-align:right}.cms-tot td{border:0}.cms-gt td{font-size:16px;font-weight:700;border-top:2px solid #000}'
      + '.cms-hd{display:flex;justify-content:space-between;gap:20px}.cms-bx{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:22px}.cms-inv small{display:block;color:#666}'
      + '.cms-st{border:2px solid #2fae6b;color:#2fae6b;padding:2px 10px;font-weight:700}';
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${invoice.number}</title><style>${css}</style></head><body><div class="cms-inv">${body}</div></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `${invoice.number.replace(/\//g, '-')}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`Saved ${a.download}`);
  };
  return (
    <div>
      <div className={cx('row')} style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <Link className={cx('btn g')} href={`/admin/orderview?id=${encodeURIComponent(o.id)}`}>← Back to order {o.ref}</Link>
        <b style={{ font: '700 18px var(--cms-fh)', letterSpacing: '.05em' }} data-testid="invoice-number">{invoice.number}</b>
        <span className={cx('sp')} />
        <button type="button" className={cx('btn g')} onClick={download} data-testid="invoice-download"><Icon n="db" s={13} /> Download</button>
        <button type="button" className={cx('btn vi')} onClick={() => window.print()} data-testid="invoice-print">Print or save as PDF</button>
      </div>
      <div className={cx('inv')} id="invdoc" ref={doc} data-testid="invoice-doc"><Classic o={o} inv={invoice} states={inv.value.states} /></div>
    </div>
  );
}
