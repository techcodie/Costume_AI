/**
 * Design Requests — project-wide index (Phase 9, P3 from the workflow
 * audit). Server component for the first load, same shape as
 * `/moodboards` and `/merchandise`: read the session, fetch once, hand off
 * to the client for filtering.
 */
import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { MOOD_TABS } from '../../lib/designer-nav';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { DesignRequestsIndex } from '../../components/DesignRequestsIndex';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { loadProjectTitles } from '../../lib/project-profile';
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
  const result = await loadProjectTitles(session);
  /* Never the project's id: a production account whose list did not hold the pinned project read
     "dec0de00-…" in the page's head (the UI sweep, 9 December 2026). */
  if (!result.ok) return 'This production';
  return result.value.find((p) => p.id === session.projectId)?.title ?? 'This production';
}

export default async function DesignRequestsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ data, unreachable }, projectTitle] = await Promise.all([
    loadInitial(), loadProjectTitle(session),
  ]);

  return (
    <PageShell
      active="design-requests"
      title={<>Design <em>Requests</em></>}
      crumb={<span data-testid="design-requests-project-crumb">{session === null ? 'Not signed in' : (
              <>
                <span data-testid="design-requests-project-name">{projectTitle}</span>
                {' · reference → request → generated concept'}
              </>
            )}</span>}
    >

    {/* A tab of Mood board, where each request starts from a picture (navigation as preview36). */}
    {session === null ? null : <SectionTabs tabs={MOOD_TABS} active="requests" label="Mood board" testid="mood-tab" />}
    {session === null ? (
      <NoSession />
    ) : unreachable ? (
      <ApiUnreachable what="an empty request list looks exactly like a project with none made yet." />
    ) : (
      <DesignRequestsIndex designRequests={data?.designRequests ?? []} />
    )}
    </PageShell>
  );
}
