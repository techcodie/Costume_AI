/**
 * The Embroidery Studio.
 *
 * Server component, the same shape as the other workspaces: read the session,
 * fetch the one list the client half needs, hand it over. The cast is fetched
 * here rather than in the studio because it is the SAVE TARGET — a design is
 * saved onto a costume, a costume belongs to a character, and that chain is
 * the whole of this page's integration with the rest of the product.
 *
 * The artwork itself is never fetched here and never round-trips on upload:
 * it is read in the browser from the file the user drops, so the first
 * embroidered preview appears without a request being made at all.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { EmbroideryStudio } from '../../components/EmbroideryStudio';
import { Sidebar } from '../../components/Sidebar';
import { ApiUnreachable } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import type { Character } from '../../lib/api';

export const dynamic = 'force-dynamic';

export default async function EmbroideryPage(): Promise<React.ReactElement> {
  const session = await readSession();

  if (session === null) {
    return <Shell><DevSignIn /></Shell>;
  }

  try {
    const cast = await apiFetch<{ characters: Character[] }>(
      session, `/v1/projects/${session.projectId}/characters`,
    );
    /* A 500 IS NOT AN EMPTY CAST. The studio still works with no characters —
       you simply cannot save — so an unreadable list is shown as unreadable
       rather than silently becoming "no characters yet". */
    if (!cast.ok) {
      return (
        <Shell>
          <ApiUnreachable what="a production with no cast yet looks the same as one that failed to load." />
          <EmbroideryStudio characters={[]} />
        </Shell>
      );
    }
    return <Shell><EmbroideryStudio characters={cast.body.characters} /></Shell>;
  } catch {
    return (
      <Shell>
        <ApiUnreachable what="a production with no cast yet looks the same as one that failed to load." />
        <EmbroideryStudio characters={[]} />
      </Shell>
    );
  }
}

function Shell({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <div className="shell">
      <Sidebar active="embroidery" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Embroidery <em>Studio</em>
          </h1>
          <div className="page-head__crumb">
            ARTWORK · THREAD · PLACEMENT
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
