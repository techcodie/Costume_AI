/** A scene for a cast member (preview36 `castScene`): its text, their looks, co-stars' looks. Addressed by the scene's derived key. Update 5, Prompt 8. */
import { PageShell } from '../../../../../../components/PageShell';
import { NoSession } from '../../../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../../../lib/proxy';
import { CastScene, NotCast } from '../../../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string; sceneKey: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="portal-cast" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId, sceneKey } = await params;
  /* Not cast in the production at all: said on the server, as on the production's own page. A scene the production
     does not have is still the page's own read ("scene not found"). */
  const cast = await apiFetch<unknown>(session, `/v1/portal/cast/${encodeURIComponent(projectId)}`).catch(() => null);
  if (cast?.status === 404) return <PageShell active="portal-cast" title={<>A <em>scene</em></>} crumb="Not in this cast"><NotCast /></PageShell>;
  return <PageShell active="portal-cast" title={<>A <em>scene</em></>} crumb="Your scene"><CastScene projectId={projectId} sceneKey={decodeURIComponent(sceneKey)} /></PageShell>;
}
