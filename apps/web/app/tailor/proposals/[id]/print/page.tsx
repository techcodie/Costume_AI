/**
 * A PROPOSAL, PRINTED (A4) — the Proposals editor's PDF (Update 3, Prompt 4b;
 * preview25 `tProposalHTML`): the workshop's head, the title, "For <client> ·
 * <production> · delivery in N days", the styles with quantity, rate and
 * amount, the total, the references from My Gallery and the terms. Every figure
 * is one the workshop typed; the amounts and the total are computed from them.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { SamplePrintNote } from '../../../../../components/SamplePrintNote';
import { DeskPrintFailed, DeskPrintGate } from '../../../../../components/TailorShell';
import type { DeskMe, Proposal } from '../../../../../lib/desk';
import { money } from '../../../../../lib/money';
import { deskFetch, readTailorSession } from '../../../../../lib/tailor-session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Proposal — print' };

const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default async function DeskProposalPrint({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readTailorSession();
  if (session === null) return <DeskPrintGate what="this proposal" closed={false} />;
  const { id } = await params;
  let me: DeskMe;
  let p: Proposal;
  try {
    const [one, mine] = await Promise.all([
      deskFetch<{ proposal: Proposal }>(session, `/proposals/${encodeURIComponent(id)}`), deskFetch<DeskMe>(session, '/me'),
    ]);
    if (one.status === 401 || mine.status === 401) return <DeskPrintGate what="this proposal" closed />;
    if (one.status === 404 || one.status === 400) {
      return <main className="print-sheet"><p data-testid="desk-proposal-print-missing">That proposal is not on this desk.</p></main>;
    }
    if (!one.ok || !mine.ok) return <DeskPrintFailed what="this proposal" />;
    me = mine.body;
    p = one.body.proposal;
  } catch {
    return <DeskPrintFailed what="this proposal" />;
  }
  const w = me.workshop;
  const where = w.address ?? w.city;
  return (
    <main className="print-sheet" data-testid="desk-proposal-print" data-proposal={p.id}>
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref="/tailor/proposals" backLabel="Back to proposals" /></div>
      <SamplePrintNote demo={me.demo} />
      <header className="print-sheet__header">
        <p className="print-sheet__org">{where === null ? w.name : `${w.name} · ${where}`}</p>
        <h1 className="print-sheet__title">{p.title}</h1>
        <dl className="print-sheet__meta">
          <dt>For</dt><dd>{p.clientName}{p.production === null ? '' : ` · ${p.production}`}</dd>
          <dt>Delivery</dt><dd>{p.deliveryDays} day{p.deliveryDays === 1 ? '' : 's'}</dd>
          <dt>Status</dt><dd>{p.status === 'sent' && p.sentAt !== null ? `Sent ${day(p.sentAt)}` : 'Draft'}</dd>
          {w.phone === null ? null : <><dt>Phone</dt><dd>{w.phone}</dd></>}
          {w.email === null ? null : <><dt>Email</dt><dd>{w.email}</dd></>}
        </dl>
      </header>
      {p.lines.length === 0 ? <p className="print-sheet__unset">No styles on this proposal.</p> : (
        <table className="print-sheet__table">
          <thead><tr><th>Style</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            {p.lines.map((l) => (
              <tr key={l.id} data-testid="desk-proposal-print-line">
                <td>{l.style}</td>
                <td className="print-sheet__value">{l.quantity}</td>
                <td className="print-sheet__value">{money(l.rateMinor, l.currency)}</td>
                <td className="print-sheet__value">{money(l.amountMinor, l.currency)}</td>
              </tr>
            ))}
          </tbody>
          {p.total === null ? null : (
            <tfoot><tr><th colSpan={3}>Total</th><th className="print-sheet__value" data-testid="desk-proposal-print-total">{money(p.total.minor, p.total.currency)}</th></tr></tfoot>
          )}
        </table>
      )}
      {p.refs.length === 0 ? null : (
        <section className="print-sheet__block">
          <h2 className="print-sheet__section-title">References from our gallery</h2>
          <div className="desk__print-refs">
            {p.refs.map((r) => (
              <figure key={r.libraryItemId} className="desk__print-ref">
                {r.imageUrl === null ? null : <img src={r.imageUrl} alt={r.title} />}
                <figcaption>{r.title}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      {p.terms === null ? null : (
        <section className="print-sheet__block">
          <h2 className="print-sheet__section-title">Terms</h2>
          <div className="desk__print-body">{p.terms}</div>
        </section>
      )}
      <p className="print-sheet__footer">Proposal from {w.name}. Amounts are quantity times the rate each line states.</p>
    </main>
  );
}
