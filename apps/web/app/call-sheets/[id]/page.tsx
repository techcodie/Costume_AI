/**
 * ONE SHOOT DAY'S CALL SHEET (0151; components/schedule/CallSheetEditor.tsx),
 * read for the production the session is in. Derived when read: the day's
 * scenes from the current draft, the cast the parser found in them, each
 * character's linked actor and each costume made for those scenes.
 */
import { CallSheetEditor } from '../../../components/schedule/CallSheetEditor';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { CallSheet } from '../../../lib/schedule';

export const dynamic = 'force-dynamic';

export default async function CallSheetPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  const title = <>Call <em>sheet</em></>;
  if (session === null) return <PageShell active="call-sheets" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const r = await apiFetch<CallSheet>(session, `/v1/call-sheets/${encodeURIComponent(id)}`).catch(() => null);
  if (r !== null && r.status === 404) {
    return (
      <PageShell active="call-sheets" title={title} crumb="Not found">
        <section className="panel" data-testid="call-sheet-not-found">
          <h2 className="panel__headline">No such call sheet</h2>
          <p className="panel__primary">It may have been removed with its shoot day. Every shoot day&rsquo;s sheet is listed on Call sheets.</p>
        </section>
      </PageShell>
    );
  }
  if (r === null || !r.ok) {
    return <PageShell active="call-sheets" title={title} crumb="Could not be read"><ApiUnreachable what="this call sheet." /></PageShell>;
  }
  return (
    <PageShell active="call-sheets" title={title} crumb={r.body.production.title} bare keepCrumbs>
      <div className="pc-root pc-own"><div className="pc-wrap"><CallSheetEditor sheet={r.body} /></div></div>
    </PageShell>
  );
}
