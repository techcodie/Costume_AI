/** One production, seen by its production house: the proposal to accept or decline, and its looks to approve. Update 5, Prompt 8. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { readSession } from '../../../../lib/proxy';
import { HouseProduction } from '../../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ projectId: string }> }): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-house" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const { projectId } = await params;
  return <PageShell active="portal-house" title={<>A <em>production</em></>} crumb="Proposal and looks"><HouseProduction projectId={projectId} /></PageShell>;
}
