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
 * NO INVENTED NUMBERS. A type nothing uses renders "no productions yet" rather
 * than a zero, and a type the database has disabled says so rather than being
 * hidden — a term somebody may still see on an older production is not the
 * same as a term that was never offered.
 */
import { InspirationBoard } from '../../components/InspirationBoard';
import { Why } from '../../components/Why';
import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { loadProjectRows } from '../../lib/project-profile';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

/*
 * preview36 (layer 36) turned Content Types into an Inspiration board. Both
 * are kept, as two tabs of this page (decision D18's recommendation, not yet
 * answered). Content types stays the first view, as it was.
 */
const CONTENT_TABS = [
  { key: 'types', label: 'Content types', href: '/content' },
  { key: 'inspiration', label: 'Inspiration board', href: '/content?tab=inspiration' },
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
  if (tab === 'inspiration') {
    return (
      <PageShell active="content" title={<>Inspiration <em>board</em></>} crumb={session === null ? 'Not signed in' : 'Videos and links you bookmark'}>
        {session === null ? <NoSession /> : (
          <>
            <SectionTabs tabs={CONTENT_TABS} active="inspiration" label="Content types and inspiration" testid="content-tab" />
            <InspirationBoard orgId={session.orgId} />
          </>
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
        <section className="cfg" data-testid="content-types">
          <p className="cfg__note">
            A content type is a <b>fixed word</b>, not something typed in.
          </p>
          <Why>
            It is chosen on a production and printed on what leaves the building, so the list
            changes by migration rather than on this screen — the same friction element
            categories carry, and for the same reason.
          </Why>

          {/* Every table in this product scrolls inside its own container, or
              the document goes sideways at a narrow width. Caught by
              no-page-scrolls-sideways.spec.ts the first time this route was
              swept at 700px — on a page written an hour earlier, which is the
              argument for the sweep covering every route rather than the
              eleven somebody remembered. */}
          <div className="table-scroll">
          <table className="cfg__table" data-testid="content-types-table">
            <thead>
              <tr>
                <th scope="col">Type</th>
                <th scope="col">What it means</th>
                <th scope="col">Offered</th>
                <th scope="col">Productions using it</th>
              </tr>
            </thead>
            <tbody>
              {types.map((t) => {
                const using = projects === null ? null : projects.filter((p) => p.contentType === t.key);
                return (
                  <tr key={t.key} data-testid="content-type-row" data-content-type={t.key}>
                    <th scope="row">
                      <b>{t.label}</b>
                      <div className="cfg__key">{t.key}</div>
                    </th>
                    <td>{t.description}</td>
                    <td>
                      <span className="cfg__flag" data-enabled={t.enabled ? 'true' : 'false'}>
                        {t.enabled ? 'yes' : 'no longer'}
                      </span>
                    </td>
                    <td data-testid="content-type-usage">
                      {using === null ? (
                        <span className="cfg__none">Could not be read</span>
                      ) : using.length === 0 ? (
                        /* NOT A ZERO. "0" reads as a measurement of nothing;
                           this says which of the two it is. */
                        <span className="cfg__none">no productions yet</span>
                      ) : (
                        <ul className="cfg__using">
                          {using.map((p) => <li key={p.id}>{p.title}</li>)}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          <p className="cfg__note" data-testid="content-types-provenance">
            <b>{types.length}</b> terms, read from the database at page load, beside{' '}
            {projects === null
              ? <>this organisation&apos;s productions, which could not be read</>
              : <><b>{projects.length}</b> production{projects.length === 1 ? '' : 's'} in this organisation</>}.
            Nothing on this page is computed in the browser.
          </p>
        </section>
      ) : null}
    </PageShell>
  );
}
