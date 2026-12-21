/** One production for a cast member (preview36 `renderCast`'s project view): Scenes, My size chart, Co-stars. Update 5, Prompt 8. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { CastProject, NotCast } from '../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="portal-cast" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId } = await params;
  /* Asked here, on the server: the API answers 404 to anybody not cast in the production, and the same 404 asked
     from the browser is a red line in its console on a page that is working as meant. Anything but a 404 (a
     failure included) leaves the page to read it and say so. */
  const cast = await apiFetch<unknown>(session, `/v1/portal/cast/${encodeURIComponent(projectId)}`).catch(() => null);
  if (cast?.status === 404) return <PageShell active="portal-cast" title={<>Your <em>production</em></>} crumb="Not in this cast"><NotCast /></PageShell>;
  return <PageShell active="portal-cast" title={<>Your <em>production</em></>} crumb="Scenes, size chart, co-stars"><CastProject projectId={projectId} /></PageShell>;
}
