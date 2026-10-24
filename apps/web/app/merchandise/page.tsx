/**
 * Movie Merchandise — the landing workspace. One project, its collections,
 * each collection's product count. Nothing below here is an order, an
 * inventory row or a price list — this is the design/production workflow the
 * brief asks for, not a storefront.
 *
 * Reuses the exact session/project shape `/moodboards` established: the
 * session pins ONE project, read once here for the header, same as that
 * page's own `loadProjectTitle`.
 */
import { DevBanner } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { MerchandiseWorkspace } from '../../components/MerchandiseWorkspace';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { MerchandiseCollectionListResponse } from '../../lib/api';

export const dynamic = 'force-dynamic';

async function loadInitial(): Promise<{ data: MerchandiseCollectionListResponse | null; unreachable: boolean }> {
  const session = await readSession();
  if (session === null) return { data: null, unreachable: false };
  try {
    const result = await apiFetch<MerchandiseCollectionListResponse>(
      session, `/v1/projects/${session.projectId}/merchandise/collections`,
    );
    return { data: result.ok ? result.body : null, unreachable: unreadable(result) };
  } catch {
    return { data: null, unreachable: true };
  }
}

async function loadProjectTitle(session: Awaited<ReturnType<typeof readSession>>): Promise<string | null> {
  if (session === null) return null;
  try {
    const result = await apiFetch<{ projects?: { id: string; title: string }[] }>(session, '/v1/projects');
    if (!result.ok) return session.projectId;
    const match = (result.body.projects ?? []).find((p) => p.id === session.projectId);
    return match?.title ?? session.projectId;
  } catch {
    return session.projectId;
  }
}

export default async function MerchandisePage({
  searchParams,
}: {
  searchParams: Promise<{ printImage?: string; printLabel?: string }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ data, unreachable }, projectTitle, params] = await Promise.all([
    loadInitial(), loadProjectTitle(session), searchParams,
  ]);

  return (
    <div className="shell">
      <Sidebar active="merchandise" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Movie <em>Merchandise</em>
          </h1>
          <div className="page-head__crumb" data-testid="merchandise-project-crumb">
            {session === null ? 'NOT SIGNED IN' : (
              <>
                <span data-testid="merchandise-project-name">{projectTitle}</span>
                {' · design workflow, not a storefront'}
              </>
            )}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : unreachable ? (
          <ApiUnreachable what="an empty collection list looks exactly like a project with no merchandise yet." />
        ) : (
          <MerchandiseWorkspace
            initial={data}
            printImageId={params.printImage ?? null}
            printLabel={params.printLabel ?? null}
          />
        )}
      </main>
    </div>
  );
}
