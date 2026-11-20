/** The reviewer's portal (preview36's "Projects awaiting your notes") for directors, producers and crew. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { ReviewsPortal } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="portal-reviews" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="portal-reviews" title={<>Awaiting your <em>notes</em></>} crumb="Productions you review"><ReviewsPortal /></PageShell>;
}
