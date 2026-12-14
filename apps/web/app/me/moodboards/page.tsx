/** The cast member's own mood boards (preview36 `renderCastMood`). Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { ReferencePictures } from '../../../components/ReferencePictures';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { MyMoodboards } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  if (await readSession() === null) return <PageShell active="me-moodboards" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="me-moodboards" title={<>My mood <em>boards</em></>} crumb="Your own boards"><ReferencePictures><MyMoodboards /></ReferencePictures></PageShell>;
}
