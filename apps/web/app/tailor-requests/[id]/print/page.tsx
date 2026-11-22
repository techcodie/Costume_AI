/**
 * ONE REQUEST AS A JOB CARD (A4), printed by the production — the same sheet
 * the workshop prints from its desk (`JobCardSheet`).
 *
 * Like every print surface here it renders no navigation and refuses without a
 * password field when signed out (`NoSessionPrint`).
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';
import { JobCardSheet } from '../../../../components/JobCardSheet';
import { isDemoOrg, type CurrentOrg } from '../../../../components/SamplePrintNote';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../lib/proxy';
import type { RequestDetail } from '../../../../lib/tailor-requests';
import { hrefFor } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Job card — print' };

export default async function RequestJobCard({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <NoSessionPrint what="this job card" />;
  const { id } = await params;
  let detail: RequestDetail;
  let demo = false;
  try {
    const [req, org] = await Promise.all([
      apiFetch<RequestDetail>(session, `/v1/tailor-requests/${encodeURIComponent(id)}`),
      apiFetch<CurrentOrg>(session, '/v1/orgs/current'),
    ]);
    if (req.status === 404 || req.status === 400) {
      return <main className="print-sheet"><p data-testid="job-card-missing">That request is not in this organisation.</p></main>;
    }
    if (!req.ok) throw new Error(String(req.status));
    detail = req.body;
    demo = isDemoOrg(org);
  } catch {
    return <main className="print-sheet"><ApiUnreachable what="this job card" /></main>;
  }
  return (
    <main className="print-sheet" data-testid="job-card">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={hrefFor('tailor-request', id)} backLabel="Back to the request" /></div>
      <JobCardSheet detail={detail} demo={demo} />
    </main>
  );
}
