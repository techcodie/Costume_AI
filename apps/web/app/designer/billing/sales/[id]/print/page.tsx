/**
 * A SALES BILL, PRINTED (A4) — what this designer invoiced a client.
 *
 * Every line is a recorded fact from the bill: client, lines, dates, status and
 * who raised it. The reference is derived from the bill's id. A void bill says
 * so across the top, and a draft says it has not been sent; neither prints as a
 * clean invoice. Found by id, never by position.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../../../app/measurements/specs/[id]/print/PrintButtonClient';
import { PrintTemplatePicker } from '../../../../../../components/PrintTemplatePicker';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../../components/StatePanels';
import type { SalesBill } from '../../../../../../components/DesignerOperations';
import { amountInWords } from '../../../../../../lib/amount-words';
import { money } from '../../../../../../lib/money';
import { apiFetch, readSession } from '../../../../../../lib/proxy';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Bill — print' };

const STAMP: Record<string, string | null> = { draft: 'DRAFT — NOT SENT', sent: null, paid: null, void: 'VOID — NOT PAYABLE' };

export default async function SalesBillPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this bill" />;
  const { id } = await params;
  let bill: SalesBill | undefined;
  let orgName = 'Costume department';
  let demo = false;
  try {
    const [bills, org] = await Promise.all([
      apiFetch<{ bills?: SalesBill[] }>(session, '/v1/sales-bills'),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (!bills.ok) throw new Error(String(bills.status));
    bill = (bills.body.bills ?? []).find((b) => b.id === id);
    if (org.ok && org.body !== null) orgName = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this bill" /></main>;
  }
  if (bill === undefined) return <main className="print-sheet"><p data-testid="sales-bill-print-missing">No such bill in this organisation.</p></main>;
  const words = amountInWords(bill.totalMinor, bill.currency);
  const stamp = STAMP[bill.status] ?? null;
  return (
    <main className="print-sheet" data-testid="sales-bill-print" data-status={bill.status}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/designer/billing/sales" backLabel="Back to sales bills" /><PrintTemplatePicker /></div>
      <SamplePrintNote demo={demo} />
      {stamp === null ? null : <p className="budget-voucher__stamp" data-testid="sales-bill-print-stamp">{stamp}</p>}
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Invoice {bill.reference}</h1>
        <dl className="print-sheet__meta">
          <dt>Bill to</dt><dd>{bill.client.name}</dd>
          {bill.projectTitle === null ? null : <><dt>Production</dt><dd>{bill.projectTitle}</dd></>}
          <dt>Issued</dt><dd>{bill.issuedOn}</dd>
          <dt>Due</dt><dd>{bill.dueOn ?? 'Not set'}</dd>
          {bill.paidOn === null ? null : <><dt>Paid</dt><dd>{bill.paidOn}</dd></>}
          <dt>Raised by</dt><dd>{bill.createdBy}</dd>
        </dl>
      </header>
      {bill.lines.length === 0 ? <p className="print-sheet__unset">No lines on this bill.</p> : (
        <table className="print-sheet__table print-sheet__block">
          <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
          <tbody>
            {bill.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td className="print-sheet__value">{l.quantity}</td>
                <td className="print-sheet__value">{money(l.rateMinor, bill.currency)}</td>
                <td className="print-sheet__value">{money(l.amountMinor, bill.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="print-sheet__facts print-sheet__block">
        <dt>Total</dt><dd className="print-sheet__value" data-testid="sales-bill-print-total">{money(bill.totalMinor, bill.currency)}</dd>
        {words === null ? null : <><dt>In words</dt><dd data-testid="sales-bill-print-words">{words}</dd></>}
      </dl>
      {bill.note === null ? null : <p className="print-sheet__block">{bill.note}</p>}
      <p className="print-sheet__footer">Reference {bill.reference} is derived from this bill&rsquo;s record and cannot be reissued to another bill.</p>
    </main>
  );
}
