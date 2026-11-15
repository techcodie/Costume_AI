/**
 * ONE REQUEST AS A JOB CARD (A4), printed on the workshop's desk — the card it
 * pins to the work. The same sheet a production prints (`JobCardSheet`), read
 * as the workshop; another workshop's request is "not on your desk".
 *
 * No navigation, as every print surface; without a workshop session it refuses
 * in words rather than printing an empty sheet.
 */
import type { Metadata } from 'next';

import { PrintButtonClient } from '../../../../measurements/specs/[id]/print/PrintButtonClient';
import { JobCardSheet } from '../../../../../components/JobCardSheet';
import { DeskPrintFailed, DeskPrintGate } from '../../../../../components/TailorShell';
import type { DeskMe } from '../../../../../lib/desk';
import { deskFetch, readTailorSession } from '../../../../../lib/tailor-session';
import type { RequestDetail } from '../../../../../lib/tailor-requests';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Job card — Tailor Desk' };

export default async function DeskJobCard({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readTailorSession();
  if (session === null) return <DeskPrintGate what="this job card" closed={false} />;
  const { id } = await params;
  let detail: RequestDetail;
  let demo: boolean;
  try {
    const [req, me] = await Promise.all([deskFetch<RequestDetail>(session, `/requests/${encodeURIComponent(id)}`), deskFetch<DeskMe>(session, '/me')]);
    if (req.status === 401 || me.status === 401) return <DeskPrintGate what="this job card" closed />;
    if (req.status === 404 || req.status === 400) {
      return <main className="print-sheet"><p data-testid="job-card-missing">That request is not on your desk.</p></main>;
    }
    if (!req.ok || !me.ok) return <DeskPrintFailed what="this job card" />;
    detail = req.body;
    demo = me.body.demo;
  } catch {
    return <DeskPrintFailed what="this job card" />;
  }
  return (
    <main className="print-sheet" data-testid="job-card">
      <div className="no-print print-sheet__toolbar"><PrintButtonClient backHref={`/tailor/requests/${id}`} backLabel="Back to the request" /></div>
      <JobCardSheet detail={detail} demo={demo} />
    </main>
  );
}
