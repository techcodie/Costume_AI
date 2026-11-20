/** The cast member's own gallery (preview36 `renderCastGallery`). A student's kinds are "My work" and "Inspiration"; everyone else's "My role" and "Favourite look". Update 5, Prompt 8. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { MyGallery } from '../../../components/Portals';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="me-gallery" title="Not signed in" crumb="Not signed in"><NoSession /></PageShell>;
  const me = await apiFetch<{ persona: string | null }>(session, '/v1/me').catch(() => null);
  const student = me?.ok === true && me.body.persona === 'student';
  return (
    <PageShell active="me-gallery" title={<>My <em>gallery</em></>} crumb="Your own pictures">
      <MyGallery kinds={student ? ['My work', 'Inspiration'] : ['My role', 'Favourite look']} />
    </PageShell>
  );
}
