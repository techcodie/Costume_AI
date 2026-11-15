/**
 * TAILOR REQUESTS — what your team has sent to workshops, with their replies
 * (preview25's "Tailor Requests" under My Space; Update 3, Prompt 3b).
 *
 * Read on the client from one table. The filters are the address's:
 * `?vendorId=` for one workshop (the profile's Message opens it so), `?project=`
 * for one production, and `?new=1` opens the New request form — with `&like=`
 * a piece of that workshop's catalogue, by id, which the form names in its
 * subject and note ("a piece like this", from the catalogue's lightbox).
 */
import { TailorRequestsInbox } from '../../components/TailorRequestsInbox';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TailorRequestsPage({ searchParams }: {
  searchParams: Promise<{ vendorId?: string; project?: string; new?: string; like?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const q = await searchParams;
  const vendorId = typeof q.vendorId === 'string' && UUID.test(q.vendorId) ? q.vendorId : null;
  const project = typeof q.project === 'string' && UUID.test(q.project) ? q.project : null;
  const like = vendorId !== null && typeof q.like === 'string' && UUID.test(q.like) ? q.like : null;
  if (session === null) {
    return (
      <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>} crumb="Not signed in">
        <NoSession />
      </PageShell>
    );
  }
  /* Names for the filter badges and the form, matched by id. A failed read leaves them unnamed, never wrong. */
  const [vendors, projects] = await Promise.all([
    apiFetch<{ vendors?: { id: string; name: string }[] }>(session, '/v1/vendors').catch(() => null),
    apiFetch<{ projects?: { id: string; title: string }[] }>(session, '/v1/projects?limit=200').catch(() => null),
  ]);
  const vendorName = vendorId === null || vendors === null || !vendors.ok ? null
    : (vendors.body.vendors ?? []).find((v) => v.id === vendorId)?.name ?? null;
  const titleOf = (id: string | null): string | null => (id === null || projects === null || !projects.ok ? null
    : (projects.body.projects ?? []).find((p) => p.id === id)?.title ?? null);
  return (
    <PageShell active="tailor-requests" title={<>Tailor <em>Requests</em></>}
      crumb={`${vendorId === null ? 'Every workshop' : (vendorName ?? 'One workshop')} · ${project === null ? 'every production' : (titleOf(project) ?? 'one production')}`}>
      <TailorRequestsInbox vendorId={vendorId} vendorName={vendorName} project={project} projectTitle={titleOf(project)}
        productionTitle={titleOf(session.projectId)} openNew={q.new === '1'} likePieceId={like} />
    </PageShell>
  );
}
