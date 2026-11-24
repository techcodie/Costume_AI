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
import { NoSession } from '../../components/StatePanels';
import { EmbroideryStudio } from '../../components/EmbroideryStudio';
import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { STYLING_TABS } from '../../lib/designer-nav';
import { ApiUnreachable } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';
import type { Character } from '../../lib/api';

export const dynamic = 'force-dynamic';

/**
 * ── OPENED ON A COSTUME ──
 *
 * `?character=<id>&costume=<id>` opens the studio on that costume, so the
 * costume editor and the costume sheet can hand a person straight to the
 * design instead of asking them to choose the same character and costume
 * again. The ids are read here, as every page reads its search params, and
 * decided in the studio against the org-scoped cast it is given: an id that
 * is not in this production's cast, or a costume that is not that
 * character's, is refused and said — never replaced with a nearby one.
 */
export default async function EmbroideryPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const params = await searchParams;
  const one = (value: string | string[] | undefined): string | null =>
    (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
  const deepLink = { characterId: one(params['character']), costumeId: one(params['costume']) };
  const session = await readSession();

  if (session === null) {
    return <Shell><NoSession /></Shell>;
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
          <EmbroideryStudio characters={[]} deepLink={deepLink} />
        </Shell>
      );
    }
    return <Shell><EmbroideryStudio characters={cast.body.characters} deepLink={deepLink} /></Shell>;
  } catch {
    return (
      <Shell>
        <ApiUnreachable what="a production with no cast yet looks the same as one that failed to load." />
        <EmbroideryStudio characters={[]} deepLink={deepLink} />
      </Shell>
    );
  }
}

function Shell({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <PageShell
      active="embroidery"
      title={<>Embroidery <em>Studio</em></>}
      crumb={<>Artwork · thread · placement</>}
    >
      {/* A tab of 3D design & styling (navigation as preview36). */}
      <SectionTabs tabs={STYLING_TABS} active="embroidery" label="3D design & styling" testid="styling-tab" />
      {children}
    </PageShell>
  );
}
