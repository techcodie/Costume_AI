/**
 * CONTENT TYPES — the vocabulary, and which productions are using it.
 *
 * ── WHY THIS IS A ROUTE NOW, HAVING DELIBERATELY NOT BEEN ONE ──
 *
 * `lib/nav.ts` recorded the condition rather than just the verdict: Content
 * Types stayed dark because a page listing five constants with nothing
 * attached to any of them is `apps/web/README.md` rule 3 — a placeholder that
 * looks like data — and it said what would change that, namely "a list of
 * productions grouped by type, say, once more than one production can exist".
 *
 * More than one production can exist now. So the page is the thing the comment
 * described: the vocabulary beside the productions actually using each term,
 * counted from the API rather than assumed.
 *
 * ── READ ONLY, AND THAT IS THE POINT ──
 *
 * There is no POST upstream and none here. A sixth content type arrives by
 * MIGRATION, which is the right amount of friction for changing a word that
 * appears on every production in the organisation. `apps/api` makes the same
 * argument for element categories.
 *
 * NO INVENTED NUMBERS. A type nothing uses says "none yet" on its tile rather
 * than a zero, and a type the database has disabled says "No longer offered"
 * rather than being hidden — a term somebody may still see on an older
 * production is not the same as a term that was never offered.
 *
 * preview36 completion: the vocabulary is drawn as the design's tiles
 * (components/ContentTypeTiles.tsx), and 0136 adds the design's four formats.
 *
 * ── THE INSPIRATION BOARD OPENS FIRST (preview36 parity, 24 November 2026) ──
 *
 * preview36's final layer (36) turned Content Types into its "Content types ·
 * Inspiration board" (`sec-content`): the head, the add row, the sites and
 * categories, the cards. That is what the sidebar item opens on now, as the
 * design shows it; the formats and the productions using each — the app's own,
 * which preview36 no longer draws — are the second tab (`?tab=types`).
 */
import { ContentTypeTiles } from '../../components/ContentTypeTiles';
import { InspirationBoard } from '../../components/InspirationBoard';
import { PageShell } from '../../components/PageShell';
import { SectionHead } from '../../components/SectionHead';
import { SectionTabs } from '../../components/SectionTabs';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { loadProjectRows } from '../../lib/project-profile';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

/*
 * preview36 (layer 36) turned Content Types into an Inspiration board. Both
 * are kept, as two tabs of this page (decision D18's recommendation); the
 * board is first, as preview36 draws the screen, and `?tab=inspiration` still
 * opens it for a link sent before.
 */
const CONTENT_TABS = [
  { key: 'inspiration', label: 'Inspiration board', href: '/content' },
  { key: 'types', label: 'Content types', href: '/content?tab=types' },
] as const;

interface ContentType {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
}

interface Project {
  id: string;
  title: string;
  contentType?: string | null;
}

async function load(): Promise<{
  types: ContentType[] | null;
  /** Null when the productions could not be read — never "none use it". */
  projects: Project[] | null;
  unreachable: boolean;
}> {
  const session = await readSession();
  if (session === null) return { types: null, projects: null, unreachable: false };
  try {
    const [t, p] = await Promise.all([
      apiFetch<{ contentTypes: ContentType[] }>(session, '/v1/content-types'),
      loadProjectRows<Project>(session),
    ]);
    /* A 500 IS NOT AN EMPTY VOCABULARY. */
    if (!t.ok) return { types: null, projects: null, unreachable: unreadable(t) || true };
    return {
      types: t.body.contentTypes,
      projects: p.ok ? p.value : null,
      unreachable: false,
    };
  } catch {
    return { types: null, projects: null, unreachable: true };
  }
}

export default async function ContentTypes({ searchParams }: { searchParams: Promise<{ tab?: string }> }): Promise<React.ReactElement> {
  const { tab } = await searchParams;
  const session = await readSession();
  if (tab !== 'types') {
    return (
      <PageShell active="content" title={<>Content <em>types</em></>} crumb={session === null ? 'Not signed in' : 'Videos and links you bookmark'}>
        {session === null ? <NoSession /> : (
          <div className="dhome__stack">
            {/* preview36's u-head for `sec-content`, without its title: the head line says Content types and the lit tab
                says Inspiration board, so a third saying of both is left out (named once, the client, 20 December). */}
            <SectionHead
              line="Bookmark videos and links — YouTube plays right here; Instagram, LinkedIn, Facebook and anything else opens from its card. Or upload a video of your own."
              testid="content-head"
            />
            <SectionTabs tabs={CONTENT_TABS} active="inspiration" label="Content types and inspiration" testid="content-tab" />
            <InspirationBoard orgId={session.orgId} />
          </div>
        )}
      </PageShell>
    );
  }
  const { types, projects, unreachable } = await load();

  return (
    <PageShell
      active="content"
      title={<>Content <em>Types</em></>}
      crumb={session === null ? 'Not signed in'
        : unreachable ? 'Could not be read'
          : 'The vocabulary, and who is using it'}
    >
      {session === null ? <NoSession /> : <SectionTabs tabs={CONTENT_TABS} active="types" label="Content types and inspiration" testid="content-tab" />}
      {session !== null && unreachable ? (
        <ApiUnreachable what="an empty vocabulary looks exactly like one that failed to load." />
      ) : null}

      {session !== null && types !== null ? (
        <section className="ctype" data-testid="content-types">
          {/* The design's line here claimed the product tunes its analysis to the
              format. It does not, so the line says what the page holds. */}
          <p className="ctype__intro">The formats a production can be set to, and the productions using each.</p>
          <ContentTypeTiles
            tiles={types.map((t) => ({
              key: t.key, label: t.label, description: t.description, enabled: t.enabled,
              using: projects === null ? null : projects.filter((p) => p.contentType === t.key).map((p) => ({ id: p.id, title: p.title })),
            }))}
          />
          <p className="ctype__note" data-testid="content-types-provenance">
            <b>{types.length}</b> formats, beside{' '}
            {projects === null
              ? <>this organisation&apos;s productions, which could not be read</>
              : <><b>{projects.length}</b> production{projects.length === 1 ? '' : 's'} in this organisation</>}.
          </p>
        </section>
      ) : null}
    </PageShell>
  );
}
