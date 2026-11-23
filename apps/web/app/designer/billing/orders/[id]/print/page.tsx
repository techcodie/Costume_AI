/**
 * A PURCHASE ORDER, PRINTED (A4) — what was ordered from a workshop, line by
 * line, with its status and who raised it. A draft or cancelled order says so
 * across the top. Found by id, never by position.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../../../app/measurements/specs/[id]/print/PrintButtonClient';
import { PrintTemplatePicker } from '../../../../../../components/PrintTemplatePicker';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../../components/StatePanels';
import { amountInWords } from '../../../../../../lib/amount-words';
import { money } from '../../../../../../lib/money';
import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { PO_STATUS_LABEL } from '../../../../../../lib/tailors';
import { orderParty } from '../../../../../../lib/billing-forms';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Purchase order — print' };

interface Order {
  id: string; reference: string; projectTitle: string; title: string; status: string; orderedOn: string;
  /* A workshop of the network, or (0134) a named party and what the order was issued to. */
  vendorName: string | null; partyName?: string | null; issuedTo?: string | null; issuedCategory?: string | null;
  dueOn: string | null; deliveredOn: string | null; currency: string; note: string | null; totalMinor: number; characterName: string | null;
  lines: { id: string; description: string; quantity: number; unit: string; rateMinor: number; amountMinor: number }[];
  createdBy: string;
}
const STAMP: Record<string, string> = { draft: 'DRAFT — NOT SENT', cancelled: 'CANCELLED' };

export default async function OrderPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this order" />;
  const { id } = await params;
  let order: Order | undefined;
  let orgName = 'Costume department';
  let demo = false;
  try {
    const [orders, org] = await Promise.all([
      apiFetch<{ orders?: Order[] }>(session, '/v1/purchase-orders'),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (!orders.ok) throw new Error(String(orders.status));
    order = (orders.body.orders ?? []).find((o) => o.id === id);
    if (org.ok && org.body !== null) orgName = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this order" /></main>;
  }
  if (order === undefined) return <main className="print-sheet"><p data-testid="po-print-missing">No such purchase order in this organisation.</p></main>;
  const words = amountInWords(order.totalMinor, order.currency);
  const stamp = STAMP[order.status];
  return (
    <main className="print-sheet" data-testid="po-print" data-status={order.status}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/designer/billing/orders" backLabel="Back to purchase orders" /><PrintTemplatePicker /></div>
      <SamplePrintNote demo={demo} />
      {stamp === undefined ? null : <p className="budget-voucher__stamp" data-testid="po-print-stamp">{stamp}</p>}
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Purchase order {order.reference} — {order.title}</h1>
        <dl className="print-sheet__meta">
          <dt>To</dt><dd data-testid="po-print-to">{orderParty(order).name}{orderParty(order).kind === null ? '' : ` (${orderParty(order).kind})`}</dd>
          <dt>Production</dt><dd>{order.projectTitle}</dd>
          {order.characterName === null ? null : <><dt>For</dt><dd>{order.characterName}</dd></>}
          <dt>Ordered</dt><dd>{order.orderedOn}</dd>
          <dt>Due</dt><dd>{order.dueOn ?? 'Not set'}</dd>
          <dt>Status</dt><dd>{PO_STATUS_LABEL[order.status] ?? order.status}{order.deliveredOn === null ? '' : ` ${order.deliveredOn}`}</dd>
          <dt>Raised by</dt><dd>{order.createdBy}</dd>
        </dl>
      </header>
      {order.lines.length === 0 ? <p className="print-sheet__unset">No lines on this order.</p> : (
        <table className="print-sheet__table print-sheet__block">
          <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
          <tbody>
            {order.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td className="print-sheet__value">{l.quantity} {l.unit}</td>
                <td className="print-sheet__value">{money(l.rateMinor, order.currency)}</td>
                <td className="print-sheet__value">{money(l.amountMinor, order.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="print-sheet__facts print-sheet__block">
        <dt>Total</dt><dd className="print-sheet__value" data-testid="po-print-total">{money(order.totalMinor, order.currency)}</dd>
        {words === null ? null : <><dt>In words</dt><dd>{words}</dd></>}
      </dl>
      {order.note === null ? null : <p className="print-sheet__block">{order.note}</p>}
    </main>
  );
}
