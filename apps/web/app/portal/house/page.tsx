/** The production house's portal (preview36 `renderPH`): your productions, their counts from the studio, and each production's looks and proposal. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { HousePortal } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <PageShell active="portal-house" title={<>Production house <em>portal</em></>} crumb="Your productions"><HousePortal /></PageShell>;
}
