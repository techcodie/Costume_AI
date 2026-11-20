/** One production for a cast member (preview36 `renderCast`'s project view): Scenes, My size chart, Co-stars. Update 5, Prompt 8. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { readSession } from '../../../../lib/proxy';
import { CastProject } from '../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string }> }): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-cast" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId } = await params;
  return <PageShell active="portal-cast" title={<>Your <em>production</em></>} crumb="Scenes, size chart, co-stars"><CastProject projectId={projectId} /></PageShell>;
}
