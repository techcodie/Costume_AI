/** The cast member's own charts (preview36 `renderCastMeasure`): a master, one per production, custom ones. Shared only when you share one, and never written over the costume team's. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { MyMeasurements } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="me-measurements" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="me-measurements" title={<>My <em>measurements</em></>} crumb="Your own charts"><MyMeasurements /></PageShell>;
}
