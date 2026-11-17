/**
 * THE LIBRARY (preview36 layer 36): everything a designer saves, in folders,
 * each opening the page that holds it (components/LibraryFolders.tsx).
 *
 * The folders the team's tables hold are counted here, from the API; each
 * count fails on its own and says so, never as a 0. The folders kept in this
 * browser are counted there.
 */
import { LibraryFolders, type SavedCounts } from '../../components/LibraryFolders';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import type { Session } from '../../lib/api';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

async function countOf(session: Session, path: string): Promise<number | null> {
  try {
    const r = await apiFetch<{ count?: number }>(session, path);
    return r.ok && typeof r.body.count === 'number' ? r.body.count : null;
  } catch {
    return null;
  }
}

export default async function Library(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) {
    return <PageShell active="my-library" title={<><em>Library</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const [links, shops, brands, closet, notes] = await Promise.all([
    countOf(session, '/v1/saved-articles'),
    countOf(session, '/v1/shop-bookmarks'),
    countOf(session, '/v1/brands'),
    countOf(session, '/v1/closet'),
    countOf(session, '/v1/research-notes'),
  ]);
  const counts: SavedCounts = { links, shops, brands, closet, notes };
  return (
    <PageShell active="my-library" title={<><em>Library</em></>} crumb="Everything you save, in folders">
      <LibraryFolders orgId={session.orgId} counts={counts} />
    </PageShell>
  );
}
