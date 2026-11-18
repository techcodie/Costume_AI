/**
 * Reports: every printable document, each with what it contains, what it
 * reads, and a real count of how many exist — counted from the rows each one
 * prints.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const REPORTS: readonly { key: string; name: string; contains: string; reads: string; href: string; count: string }[] = [
  { key: 'summary', name: 'Production Summary', contains: 'The production at a glance: scenes, cast, costumes, spend.', reads: 'This production', href: '/summary', count: 'productions' },
  { key: 'breakdown', name: 'Master Breakdown', contains: 'Every scene with its cast, costumes and story day.', reads: 'This production’s script', href: '/breakdown/print', count: 'scripts' },
  { key: 'character', name: 'Character Costume Plots', contains: 'One character’s costumes scene by scene.', reads: 'A character', href: '/breakdown/print/character', count: 'characters' },
  { key: 'scene', name: 'Scene Costume Sheets', contains: 'One scene’s cast and what each wears.', reads: 'A scene', href: '/breakdown/print/scene', count: 'scenes' },
  { key: 'specs', name: 'Measurement Spec Sheets', contains: 'A garment’s points of measure and grading.', reads: 'A measurement spec', href: '/measurements/specs', count: 'measurement_specs' },
  { key: 'costume', name: 'Costume Sheets', contains: 'One costume’s design, garments and fittings.', reads: 'A costume', href: '/characters', count: 'costumes' },
  { key: 'po', name: 'Purchase Orders', contains: 'What was ordered from a workshop, line by line.', reads: 'A purchase order', href: '/designer/billing/orders', count: 'purchase_orders' },
  { key: 'sales', name: 'Sales Bills', contains: 'What you invoiced a client, with the amount in words.', reads: 'A sales bill', href: '/designer/billing/sales', count: 'sales_bills' },
  { key: 'tech', name: 'Tech Packs', contains: 'Chosen designs, specification and measurements.', reads: 'A tech pack', href: '/designer/tech-packs', count: 'tech_packs' },
  { key: 'quote', name: 'Quotes', contains: 'A workshop’s figure for one style.', reads: 'A style quote', href: '/vendors', count: 'quotes' },
  { key: 'voucher', name: 'Vouchers', contains: 'A payment voucher for a recorded invoice.', reads: 'A current invoice', href: '/designer/billing/vouchers', count: 'vouchers' },
  { key: 'history', name: 'Revision History', contains: 'What changed between script revisions.', reads: 'This production’s scripts', href: '/history', count: 'scripts' },
];

export default async function Reports(): Promise<React.ReactElement> {
  const session = await readSession();
  let counts: Record<string, number> | null = null;
  if (session !== null) {
    try {
      const r = await apiFetch<{ counts?: Record<string, number> }>(session, '/v1/reports/counts');
      counts = r.ok ? r.body.counts ?? null : null;
    } catch { counts = null; }
  }
  return (
    <PageShell active="report-library" title={<><em>Reports</em></>} crumb={session === null ? 'Not signed in' : 'Every printable document'}>
      {session === null ? <NoSession /> : counts === null ? <ApiUnreachable what="the report counts." /> : (
        <ul className="dbrand__grid" data-testid="reports">
          {REPORTS.map((r) => (
            <li key={r.key} className="dbrand__card" data-testid="report" data-report={r.key}>
              <strong>{r.name}</strong>
              <span>{r.contains}</span>
              <span className="tprof__muted">Reads: {r.reads}</span>
              <ReportCount testid={`report-count-${r.key}`} n={counts[r.count]} />
              <Link className="button button--ghost button--sm" href={r.href}>Open</Link>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}

/**
 * A KEY THE COUNTS DID NOT CARRY WAS NOT READ — it is not zero. `?? 0` here
 * printed "0 exist" for a count nobody read, the assertion-that-cannot-fail
 * shape CLAUDE.md names, rendered for a person instead of a test.
 */
function ReportCount({ testid, n }: { testid: string; n: number | undefined }): React.ReactElement {
  if (typeof n !== 'number') return <span data-testid={testid} data-unread="true">Could not be read</span>;
  return <span data-testid={testid}>{n} {n === 1 ? 'exists' : 'exist'}</span>;
}
