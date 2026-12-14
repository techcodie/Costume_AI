/**
 * THE DESIGN STUDIO LIBRARY — designs CostumeAI Studio owns and publishes from
 * sir's CMS ("Designs owned by us, uploaded from the backend"), opened from
 * the Studio's Design Studio menu. A free one downloads; a paid one says that
 * buying online is not open yet (components/our-content/DesignLibrary.tsx).
 */
import { PageShell } from '../../components/PageShell';
import { DesignLibrary } from '../../components/our-content/DesignLibrary';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { PublicDesign } from '../../components/cms/content';
import { apiFetch, readSession } from '../../lib/proxy';
import { PageCards } from '../../components/site/PageCards';
import { pageCardDesign } from '../../lib/page-cards-server';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const title = <>Design Studio <em>library</em></>;
  const session = await readSession();
  if (session === null) return <PageShell active="design-library" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const r = await apiFetch<{ designs: PublicDesign[] }>(session, '/v1/design-library').catch(() => null);
  if (r === null || !r.ok) {
    return (
      <PageShell active="design-library" title={title} crumb="Could not be read">
        <ApiUnreachable what="an empty library looks exactly like one CostumeAI Studio has published nothing in." />
      </PageShell>
    );
  }
  return (
    <PageShell active="design-library" title={title} crumb="Designs by CostumeAI Studio: fit sheets, tech packs, patterns and boards">
      <PageCards page="ds" design={await pageCardDesign('ds')}><DesignLibrary designs={r.body.designs} /></PageCards>
    </PageShell>
  );
}
