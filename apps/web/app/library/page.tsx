/**
 * MY LIBRARY — sir's 7 December "My Library" (components/commerce/LibraryStudio.tsx): every folder counted from the
 * table that holds it, storage against the plan, his filters, sort and search, and Upload (GET /api/library/*).
 * `?folder=<key>` opens one folder.
 *
 * The preview36 folders this page showed before (components/LibraryFolders.tsx: training videos, knowledge base,
 * saved links, inspiration, glossary, image briefs, e-commerce bookmarks, favourite brands, closet) are kept at
 * `?tab=saved`, linked from his page, so nothing that worked is lost.
 */
import Link from 'next/link';

import { LibraryFolders, type SavedCounts } from '../../components/LibraryFolders';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { LibraryStudio } from '../../components/commerce/LibraryStudio';
import type { Session } from '../../lib/api';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const FOLDER = /^[a-z][a-z-]{1,40}$/;

async function countOf(session: Session, path: string): Promise<number | null> {
  try {
    const r = await apiFetch<{ count?: number }>(session, path);
    return r.ok && typeof r.body.count === 'number' ? r.body.count : null;
  } catch {
    return null;
  }
}

export default async function Library({ searchParams }: { searchParams: Promise<{ tab?: string; folder?: string }> }): Promise<React.ReactElement> {
  const { tab, folder } = await searchParams;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="my-library" title={<><em>Library</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  if (tab !== 'saved') {
    return (
      <PageShell active="my-library" title={<><em>My Library</em></>} crumb="Everything you have uploaded, downloaded or created" bare>
        <LibraryStudio startFolder={typeof folder === 'string' && FOLDER.test(folder) ? folder : null} />
        <p className="sv-lb-more"><Link href="/library?tab=saved" data-testid="library-saved-link">Saved links, references, glossary, closet and brands</Link> are in their own folders.</p>
      </PageShell>
    );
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
      <p className="sv-lb-more"><Link href="/library">← My Library</Link></p>
      <LibraryFolders orgId={session.orgId} counts={counts} />
    </PageShell>
  );
}
