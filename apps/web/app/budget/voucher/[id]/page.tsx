/**
 * A PAYMENT VOUCHER for one recorded invoice — the prototype's "Create Payment
 * Voucher", printed from what was actually recorded.
 *
 * ── EVERY LINE ON IT IS A RECORDED FACT ──
 *
 * The payee, the amount, the date, the supplier's reference and who typed it
 * all come from the `wardrobe_spend` row. The prototype's voucher also had a
 * payment mode, a Google Maps tag and an uploaded logo; nothing records those,
 * so they are not printed rather than printed blank-but-official. The
 * signature lines are blank on purpose: they are for pens.
 *
 * ── A CORRECTED OR WITHDRAWN INVOICE SAYS SO ──
 *
 * The ledger is append-only: a correction is a new row that supersedes the
 * old, and a withdrawal keeps its reason. A voucher for either is printed with
 * that status across it, because a voucher for money that was not paid as
 * written is the one document this must never produce cleanly.
 *
 * Found by the invoice's id within the named script — identity, never a list
 * position. The reference printed is taken from that id.
 */
import type { Metadata } from 'next';

import { VoucherActions } from '../../../../components/VoucherActions';
import { SamplePrintNote, isDemoOrg, type CurrentOrg } from '../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { amountInWords } from '../../../../lib/amount-words';
import { money } from '../../../../lib/budget-plan';
import { productionHouseOf } from '../../../../lib/production-house';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { formatDay } from '../../../../lib/sizes';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Payment voucher' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Entry {
  id: string;
  changeKey: string;
  amountMinor: number;
  currency: string;
  payee: string | null;
  reference: string | null;
  incurredOn: string;
  note: string | null;
  supersededBy: string | null;
  voidedReason: string | null;
  current: boolean;
  enteredBy: string | null;
  enteredAt: string;
}

/** `c:VESNA:p:…` → VESNA. The key is the costume's identity; the name is a label. */
function characterOf(changeKey: string): string | null {
  const m = /^c:([^:]+):/.exec(changeKey);
  return m?.[1] ?? null;
}

function Unavailable({ title, why, back }: { title: string; why: string; back: string }): React.ReactElement {
  return (
    <main className="budget-voucher-page" data-testid="voucher-unavailable">
      <section className="panel panel--error">
        <div className="panel__eyebrow">PAYMENT VOUCHER</div>
        <h1 className="panel__headline">{title}</h1>
        <p className="panel__detail">{why}</p>
        <a className="link link--back" href={back}>← Back to the budget</a>
      </section>
    </main>
  );
}

export default async function VoucherPage(
  { params, searchParams }: {
    params: Promise<{ id: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
  },
): Promise<React.ReactElement> {
  const { id } = await params;
  const query = await searchParams;
  const scriptId = typeof query['script'] === 'string' ? query['script'] : '';
  const back = UUID.test(scriptId) ? `/budget/actuals?script=${encodeURIComponent(scriptId)}` : '/budget/actuals';

  const session = await readSession();
  // NoSessionPrint is the page's one <main> (before the deploy: it was wrapped in a second).
  if (session === null) return <NoSessionPrint what="a payment voucher" />;
  if (!UUID.test(id) || !UUID.test(scriptId)) {
    return <Unavailable title="This voucher link is incomplete" back={back}
      why="A voucher is opened from an invoice on a costume's ledger, which names both the invoice and its script." />;
  }

  let entries: Entry[];
  let org: Awaited<ReturnType<typeof apiFetch<CurrentOrg>>>;
  let house: string | null;
  let projectTitle: string | null;
  try {
    const [spend, orgResult, houseName, roster] = await Promise.all([
      apiFetch<{ entries: Entry[] }>(session, `/v1/scripts/${scriptId}/spend`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
      productionHouseOf(session, session.projectId),
      apiFetch<{ projectTitle: string }>(session, `/v1/projects/${session.projectId}/characters`),
    ]);
    if (spend.status === 404) {
      return <Unavailable title="That script is not in this production" back={back}
        why="The voucher was asked for under a script this production does not have." />;
    }
    if (!spend.ok) {
      return <main className="budget-voucher-page"><ApiUnreachable what="a voucher that failed to load and an invoice that does not exist look the same." /></main>;
    }
    entries = spend.body.entries ?? [];
    org = orgResult;
    house = houseName ?? (orgResult.ok && orgResult.body.name.trim() !== '' ? orgResult.body.name : null);
    projectTitle = roster.ok ? roster.body.projectTitle : null;
  } catch {
    return <main className="budget-voucher-page"><ApiUnreachable what="a voucher that failed to load and an invoice that does not exist look the same." /></main>;
  }

  const entry = entries.find((e) => e.id === id);
  if (entry === undefined) {
    return <Unavailable title="No invoice with this reference" back={back}
      why="It is not in this script's ledger. Open the voucher again from the costume's invoices." />;
  }

  const reference = `VCH-${entry.id.slice(0, 8).toUpperCase()}`;
  const character = characterOf(entry.changeKey);
  const words = amountInWords(entry.amountMinor, entry.currency);
  const status = entry.voidedReason !== null ? 'withdrawn' : entry.supersededBy !== null ? 'superseded' : 'current';

  return (
    <main className="budget-voucher-page">
      <VoucherActions back={back} />
      <article className={`budget-voucher${status === 'current' ? '' : ' is-void'}`} data-testid="voucher"
        data-status={status}>
        <SamplePrintNote demo={isDemoOrg(org)} />
        {status !== 'current' ? (
          <p className="budget-voucher__stamp" data-testid="voucher-stamp">
            {status === 'withdrawn'
              ? <>WITHDRAWN — {entry.voidedReason}</>
              : <>SUPERSEDED — a corrected entry replaced this one</>}
          </p>
        ) : null}
        <header className="budget-voucher__head">
          <div>
            <p className="budget-voucher__house" data-testid="voucher-house">{house ?? '—'}</p>
            {projectTitle !== null ? <p className="budget-voucher__production">{projectTitle} · Costume department</p> : null}
          </div>
          <div className="budget-voucher__title-block">
            <h1 className="budget-voucher__title">Payment voucher</h1>
            <dl className="budget-voucher__refs">
              <div><dt>Ref.</dt><dd data-testid="voucher-ref">{reference}</dd></div>
              <div><dt>Date</dt><dd data-testid="voucher-date">{formatDay(`${entry.incurredOn}T00:00:00Z`)}</dd></div>
            </dl>
          </div>
        </header>

        <dl className="budget-voucher__body">
          <div className="budget-voucher__row">
            <dt>Paid to</dt>
            <dd data-testid="voucher-payee">{entry.payee ?? 'Not recorded on the invoice entry'}</dd>
          </div>
          <div className="budget-voucher__row">
            <dt>For</dt>
            <dd data-testid="voucher-for">
              {character === null ? 'A costume in this production' : <>Costume for {character}</>}
              {entry.note !== null ? <> — {entry.note}</> : null}
            </dd>
          </div>
          <div className="budget-voucher__row">
            <dt>Supplier&rsquo;s reference</dt>
            <dd>{entry.reference ?? '—'}</dd>
          </div>
        </dl>

        <div className="budget-voucher__amount-block">
          <p className="budget-voucher__amount" data-testid="voucher-amount">{money(entry.amountMinor, entry.currency)}</p>
          {words !== null ? <p className="budget-voucher__words" data-testid="voucher-words">{words}</p> : null}
        </div>

        <p className="budget-voucher__provenance">
          Recorded by {entry.enteredBy ?? 'an unattributed user'} on {formatDay(entry.enteredAt)}, typed from the
          supplier&rsquo;s invoice. The reference above is taken from that record.
        </p>

        <div className="budget-voucher__signatures">
          {['Prepared by', 'Approved by', 'Received by'].map((who) => (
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
