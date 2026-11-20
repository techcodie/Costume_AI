/** The production house's portal (preview36 `renderPH`): your productions, their counts from the studio, and each production's looks and proposal. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { HousePortal } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-house" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="portal-house" title={<>Production house <em>portal</em></>} crumb="Your productions"><HousePortal /></PageShell>;
}
