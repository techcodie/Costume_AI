/** The cast member's own mood boards (preview36 `renderCastMood`). Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { MyMoodboards } from '../../../components/Portals';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return <PageShell active="me-moodboards" title={<>My mood <em>boards</em></>} crumb="Your own boards"><MyMoodboards /></PageShell>;
}
