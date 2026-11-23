/**
 * A VOUCHER FOR A PAYMENT WITH NO BILL, PRINTED (preview36 `billDoc`'s
 * voucher: paid to, date, amount, mode, purpose, approved by, and two
 * signature lines). Laid out as the invoice voucher (`/budget/voucher/[id]`)
 * is, on the same classes.
 *
 * Every line is what was written: who was paid, how, why there is no bill,
 * and the name typed under "Approved by". Nothing here says the product
 * approved it; the signature lines are blank, for pens. Found by its id —
 * never by a position in a list — and the reference is taken from that id.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../../measurements/specs/[id]/print/PrintButtonClient';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../../components/StatePanels';
import { amountInWords } from '../../../../../../lib/amount-words';
import { moneyExact } from '../../../../../../lib/money';
import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { formatDay } from '../../../../../../lib/sizes';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Voucher — no bill' };

interface Voucher {
  id: string; reference: string; paidOn: string; paidTo: string; amountMinor: number; currency: string; payMode: string; purpose: string;
  approvedBy: string | null; projectTitle: string | null; characterName: string | null; createdAt: string; createdBy: string;
}

export default async function NoBillVoucherPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="a voucher" />;
  const { id } = await params;
  let voucher: Voucher | null = null;
  let studio = 'Costume department';
  let demo = false;
  try {
    const [read, org] = await Promise.all([
      apiFetch<{ voucher: Voucher }>(session, `/v1/cash-vouchers/${encodeURIComponent(id)}`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (read.status === 404) {
      return <main className="budget-voucher-page"><p data-testid="no-bill-print-missing">No such voucher in this organisation.</p></main>;
    }
    if (!read.ok) throw new Error(String(read.status));
    voucher = read.body.voucher;
    if (org.ok && org.body !== null && org.body.name.trim() !== '') studio = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="budget-voucher-page"><ApiUnreachable what="a voucher that failed to load and one that does not exist look the same." /></main>;
  }
  const words = amountInWords(voucher.amountMinor, voucher.currency);
  return (
    <main className="budget-voucher-page">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/designer/billing/vouchers" backLabel="Back to vouchers" /></div>
      <article className="budget-voucher" data-testid="no-bill-print" data-voucher={voucher.id}>
        <SamplePrintNote demo={demo} />
        <header className="budget-voucher__head">
          <div>
            <p className="budget-voucher__house" data-testid="no-bill-print-studio">{studio}</p>
            {voucher.projectTitle === null ? null : <p className="budget-voucher__production">{voucher.projectTitle} · Costume department</p>}
          </div>
          <div className="budget-voucher__title-block">
            <h1 className="budget-voucher__title">Voucher</h1>
            <dl className="budget-voucher__refs">
              <div><dt>No.</dt><dd data-testid="no-bill-print-ref">{voucher.reference}</dd></div>
              <div><dt>Date</dt><dd>{formatDay(`${voucher.paidOn}T00:00:00Z`)}</dd></div>
            </dl>
          </div>
        </header>
        <dl className="budget-voucher__body">
          <div className="budget-voucher__row"><dt>Paid to</dt><dd data-testid="no-bill-print-paid-to">{voucher.paidTo}</dd></div>
          <div className="budget-voucher__row"><dt>Purpose</dt><dd data-testid="no-bill-print-purpose">{voucher.purpose}{voucher.characterName === null ? null : <> — for {voucher.characterName}</>}</dd></div>
          <div className="budget-voucher__row"><dt>Mode</dt><dd data-testid="no-bill-print-mode">{voucher.payMode}</dd></div>
          {voucher.approvedBy === null ? null : <div className="budget-voucher__row"><dt>Approved by</dt><dd data-testid="no-bill-print-approved">{voucher.approvedBy}</dd></div>}
        </dl>
        <div className="budget-voucher__amount-block">
          <p className="budget-voucher__amount" data-testid="no-bill-print-amount">{moneyExact(voucher.amountMinor, voucher.currency)}</p>
          {words === null ? null : <p className="budget-voucher__words">{words}</p>}
        </div>
        <p className="budget-voucher__provenance">
          Written by {voucher.createdBy} on {formatDay(voucher.createdAt)}, for a payment with no bill. The number above is taken from that record.
        </p>
        <div className="budget-voucher__signatures">
          {['Receiver’s signature', 'Authorised signature'].map((who) => (
            <div key={who} className="budget-voucher__signature">
              <span className="budget-voucher__line" aria-hidden="true" />
              <span>{who}</span>
            </div>
          ))}
        </div>
      </article>
    </main>
  );
}
