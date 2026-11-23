/**
 * A STYLE QUOTE, PRINTED (A4). The workshop's figure for making one style,
 * section by section, with the total, the hours and the approved budget.
 *
 * Like every print surface here it renders no sidebar, no navigation and no
 * theme switch, and it refuses without a password field when signed out
 * (`NoSessionPrint`) — a sheet meant for paper must not put a credential on it.
 * It says, on the paper, that a quote is never added to the budget plan.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../../components/StatePanels';
import { money } from '../../../../../lib/money';
import { apiFetch, readSession } from '../../../../../lib/proxy';
import type { Quote } from '../../../../../components/TailorBudgeting';
import { hrefFor } from '../../../../../lib/entities';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Quote — print' };

const SECTIONS: readonly [string, string][] = [
  ['labor', 'Labour'], ['embroidery_pattern', 'Embroidery & pattern'], ['misc_shipping', 'Misc & shipping'],
];
const STATUS: Record<string, string> = { draft: 'Draft', under_review: 'Under review', approved: 'Approved' };

export default async function QuotePrint({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ quote?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this quote" />;
  const { id } = await params;
  const { quote: quoteId } = await searchParams;
  let quote: Quote | undefined;
  let orgName = 'Production';
  let demo = false;
  try {
    const [quotes, org] = await Promise.all([
      apiFetch<{ quotes?: Quote[] }>(session, `/v1/projects/${session.projectId}/style-quotes?vendorId=${encodeURIComponent(id)}`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (!quotes.ok) throw new Error(String(quotes.status));
    // By id only. No quote named means nothing to print, never "the first one".
    quote = quoteId === undefined ? undefined : (quotes.body.quotes ?? []).find((q) => q.id === quoteId);
    if (org.ok && org.body !== null) orgName = org.body.name;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this quote" /></main>;
  }
  if (quote === undefined) {
    return <main className="print-sheet"><p data-testid="quote-print-missing">No quote to print for this workshop in this production.</p></main>;
  }
  return (
    <main className="print-sheet" data-testid="quote-print">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={hrefFor('vendor', id, { view: 'budgeting' })} backLabel="Back to the quote" /></div>
      <SamplePrintNote demo={demo} />
      <header className="print-sheet__header">
        <p className="print-sheet__org">{orgName}</p>
        <h1 className="print-sheet__title">Quote from {quote.vendorName} — {quote.title}</h1>
        <dl className="print-sheet__meta">
          <dt>Status</dt><dd>{STATUS[quote.status] ?? quote.status}</dd>
          <dt>Currency</dt><dd>{quote.currency}</dd>
          <dt>Recorded by</dt><dd>{quote.createdBy}</dd>
        </dl>
      </header>
      {SECTIONS.map(([key, label]) => {
        const lines = quote.lines.filter((l) => l.section === key);
        return (
          <section key={key} className="print-sheet__block">
            <h2 className="print-sheet__section-title">{label} — {money(quote.subtotals[key] ?? 0, quote.currency)}</h2>
            {lines.length === 0 ? <p className="print-sheet__unset">No lines.</p> : (
              <table className="print-sheet__table">
                <thead><tr><th scope="col">Item</th><th scope="col">Hours</th><th scope="col">Rate</th><th scope="col">Amount</th></tr></thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <td>{l.label}{l.quantityNote === null ? '' : ` · ${l.quantityNote}`}</td>
                      <td className="print-sheet__value">{l.hours ?? '—'}</td>
                      <td className="print-sheet__value">{l.rateMinor === null ? '—' : money(l.rateMinor, quote.currency)}</td>
                      <td className="print-sheet__value">{money(l.amountMinor, quote.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
      <dl className="print-sheet__facts print-sheet__block">
        <dt>Grand total</dt><dd className="print-sheet__value">{money(quote.totalMinor, quote.currency)}</dd>
        <dt>Hours</dt><dd className="print-sheet__value">{quote.totalHours}</dd>
        {quote.approvedBudgetMinor === null ? null : (
          <><dt>Approved budget for this style</dt><dd className="print-sheet__value">{money(quote.approvedBudgetMinor, quote.currency)}</dd></>
        )}
        {quote.differenceMinor === null ? null : (
          <><dt>{quote.differenceMinor < 0 ? 'Over budget by' : 'Under budget by'}</dt><dd className="print-sheet__value">{money(Math.abs(quote.differenceMinor), quote.currency)}</dd></>
        )}
      </dl>
      <p className="print-sheet__footer">
        This is the workshop&rsquo;s own figure for one style. It is not part of the production&rsquo;s budget plan
        and not recorded spend.
      </p>
    </main>
  );
}
