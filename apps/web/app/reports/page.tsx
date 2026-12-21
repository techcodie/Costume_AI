/**
 * Reports: every printable document, each with what it contains, what it
 * reads, and a real count of how many exist — counted from the rows each one
 * prints.
 *
 * Laid out as preview36's "Reports Library" (`sec-report-page`, design 12081
 * and its layer at 17767): the section head, then a card per report — the
 * ochre disc with its sign, a badge, the name, one line, "Open →" — each card
 * the link to where the report lives. preview36's badge names formats ("PDF ·
 * XLSX"), which most of these do not have; the badge carries the real count.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ReportCount } from '../../components/ReportCount';
import { SectionHead } from '../../components/SectionHead';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

/* `sign` is the card's disc (preview36's `.g-av`), drawn in its style. */
const REPORTS: readonly { key: string; name: string; contains: string; reads: string; href: string; count: string; sign: string }[] = [
  { key: 'summary', name: 'Production Summary', contains: 'The production at a glance: scenes, cast, costumes, spend.', reads: 'This production', href: '/summary', count: 'productions', sign: '▤' },
  { key: 'breakdown', name: 'Master Breakdown', contains: 'Every scene with its cast, costumes and story day.', reads: 'This production’s script', href: '/breakdown/print', count: 'scripts', sign: '🧾' },
  { key: 'character', name: 'Character Costume Plots', contains: 'One character’s costumes scene by scene.', reads: 'A character', href: '/breakdown/print/character', count: 'characters', sign: '♙' },
  { key: 'scene', name: 'Scene Costume Sheets', contains: 'One scene’s cast and what each wears.', reads: 'A scene', href: '/breakdown/print/scene', count: 'scenes', sign: '🎞' },
  { key: 'specs', name: 'Measurement Spec Sheets', contains: 'A garment’s points of measure and grading.', reads: 'A measurement spec', href: '/measurements/specs', count: 'measurement_specs', sign: '📏' },
  { key: 'costume', name: 'Costume Sheets', contains: 'One costume’s design, garments and fittings.', reads: 'A costume', href: '/characters', count: 'costumes', sign: '◐' },
  { key: 'po', name: 'Purchase Orders', contains: 'What was ordered from a workshop, line by line.', reads: 'A purchase order', href: '/designer/billing/orders', count: 'purchase_orders', sign: '📦' },
  { key: 'sales', name: 'Sales Bills', contains: 'What you invoiced a client, with the amount in words.', reads: 'A sales bill', href: '/designer/billing/sales', count: 'sales_bills', sign: '₹' },
  { key: 'tech', name: 'Tech Packs', contains: 'Chosen designs, specification and measurements.', reads: 'A tech pack', href: '/designer/tech-packs', count: 'tech_packs', sign: '✂' },
  { key: 'quote', name: 'Quotes', contains: 'A workshop’s figure for one style.', reads: 'A style quote', href: '/vendors', count: 'quotes', sign: '✎' },
  { key: 'voucher', name: 'Vouchers', contains: 'A payment voucher for a recorded invoice.', reads: 'A current invoice', href: '/designer/billing/vouchers', count: 'vouchers', sign: '🎟' },
  { key: 'history', name: 'Revision History', contains: 'What changed between script revisions.', reads: 'This production’s scripts', href: '/history', count: 'scripts', sign: '📜' },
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
        <div className="dhome__stack">
          {/* No title: the head line already says Reports (named once, the client, 20 December). */}
          <SectionHead line="Each report opens exactly where it lives." testid="reports-head" />
          <ul className="pvo-cards" data-testid="reports">
            {REPORTS.map((r) => (
              <li key={r.key} data-testid="report" data-report={r.key}>
                <Link className="pvo-card" href={r.href}>
                  <span className="pvo-card__top">
                    <span className="pvo-card__disc" aria-hidden="true">{r.sign}</span>
                    <span className="pvo-badge"><ReportCount testid={`report-count-${r.key}`} n={counts[r.count]} /></span>
                  </span>
                  <b className="pvo-card__title">{r.name}</b>
                  <span className="pvo-card__line">{r.contains}</span>
                  <span className="pvo-card__line pvo-card__line--quiet">Reads: {r.reads}</span>
                  <span className="pvo-card__go">Open →</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PageShell>
  );
}

