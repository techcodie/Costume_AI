/** A scene for a cast member (preview36 `castScene`): its text, their looks, co-stars' looks. Addressed by the scene's derived key. Update 5, Prompt 8. */
import { PageShell } from '../../../../../../components/PageShell';
import { NoSession } from '../../../../../../components/StatePanels';
import { readSession } from '../../../../../../lib/proxy';
import { CastScene } from '../../../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string; sceneKey: string }> }): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-cast" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId, sceneKey } = await params;
  return <PageShell active="portal-cast" title={<>A <em>scene</em></>} crumb="Your scene"><CastScene projectId={projectId} sceneKey={decodeURIComponent(sceneKey)} /></PageShell>;
}
