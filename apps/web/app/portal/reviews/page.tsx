/** The reviewer's portal (preview36's "Projects awaiting your notes") for directors, producers and crew. Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { ReviewsPortal } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <PageShell active="portal-reviews" title={<>Awaiting your <em>notes</em></>} crumb="Productions you review"><ReviewsPortal /></PageShell>;
}
