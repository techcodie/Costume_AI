/**
 * Design Requests — project-wide index (Phase 9, P3 from the workflow
 * audit). Server component for the first load, same shape as
 * `/moodboards` and `/merchandise`: read the session, fetch once, hand off
 * to the client for filtering.
 */
import { DevBanner } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { DesignRequestsIndex } from '../../components/DesignRequestsIndex';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { DesignRequestListResponse } from '../../lib/api';

export const dynamic = 'force-dynamic';

async function loadInitial(): Promise<{ data: DesignRequestListResponse | null; unreachable: boolean }> {
  const session = await readSession();
  if (session === null) return { data: null, unreachable: false };
  try {
    const result = await apiFetch<DesignRequestListResponse>(
      session, `/v1/projects/${session.projectId}/design-requests`,
    );
    return { data: result.ok ? result.body : null, unreachable: unreadable(result) };
  } catch {
    return { data: null, unreachable: true };
  }
}

/** The session pins exactly one project — see `/moodboards`'s own identical
 * helper, copied rather than shared, same as `/merchandise`'s own copy. */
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

export default async function DesignRequestsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ data, unreachable }, projectTitle] = await Promise.all([
    loadInitial(), loadProjectTitle(session),
  ]);

  return (
    <div className="shell">
      <Sidebar active="design-requests" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Design <em>Requests</em>
          </h1>
          <div className="page-head__crumb" data-testid="design-requests-project-crumb">
            {session === null ? 'NOT SIGNED IN' : (
              <>
                <span data-testid="design-requests-project-name">{projectTitle}</span>
                {' · reference → request → generated concept'}
              </>
            )}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : unreachable ? (
          <ApiUnreachable what="an empty request list looks exactly like a project with none made yet." />
        ) : (
          <DesignRequestsIndex designRequests={data?.designRequests ?? []} />
        )}
      </main>
    </div>
  );
}
