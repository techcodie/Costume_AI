/** A production's looks, for anyone on it: notes for everyone, approval for the designer, director, producer or house. Update 5, Prompt 8. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { readSession } from '../../../../lib/proxy';
import { PortalLooks } from '../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ look?: string }> }): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-looks" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId } = await params;
  const { look } = await searchParams;
  return (
    <PageShell active="portal-looks" title={<>Look <em>reviews</em></>} crumb="A production's looks">
      <PortalLooks projectId={projectId} base={`/portal/looks/${encodeURIComponent(projectId)}`} lookId={look ?? null} />
    </PageShell>
  );
}
