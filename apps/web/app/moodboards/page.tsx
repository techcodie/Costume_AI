/**
 * Moodboards. Named collections of reference images a designer gathers for a
 * character or a costume.
 *
 * NOT PINTEREST. The design calls this tab "Pinterest-synced references" —
 * there is no Pinterest integration, no API key, no account, and nothing to
 * sync with. A moodboard here is images a person uploaded, full stop, and
 * there is no disabled "Sync" control either: a control that cannot work is a
 * promise this page does not make.
 *
 * NOT costume_images. Every image on a board is a human upload — see
 * MoodboardsWorkspace and the API route for how that is kept true in the
 * data, not merely in a label.
 *
 * Server component for the first load, same shape as CharactersPage: read the
 * session, fetch once, hand off to the client for everything after.
 */
import { DevBanner } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { MoodboardsWorkspace } from '../../components/MoodboardsWorkspace';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { MoodboardListResponse } from '../../lib/api';

export const dynamic = 'force-dynamic';

async function loadInitial(): Promise<{ data: MoodboardListResponse | null; unreachable: boolean }> {
  const session = await readSession();
  if (session === null) return { data: null, unreachable: false };
  try {
    const result = await apiFetch<MoodboardListResponse>(
      session, `/v1/projects/${session.projectId}/moodboards`,
    );
    // A 500 IS NOT AN EMPTY LIST — see lib/proxy.ts `unreadable`.
    return { data: result.ok ? result.body : null, unreachable: unreadable(result) };
  } catch {
    return { data: null, unreachable: true };
  }
}

export default async function MoodboardsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const { data, unreachable } = await loadInitial();

  return (
    <div className="shell">
      <Sidebar active="moodboard" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Moodboards <em>Reference Images</em>
          </h1>
          <div className="page-head__crumb">
            {session === null ? 'NOT SIGNED IN' : 'human-uploaded references only'}
          </div>
        </header>

        {session === null ? (
          <NoSession />
        ) : unreachable ? (
          <ApiUnreachable what="an empty board list looks exactly like a project with no boards yet." />
        ) : (
          <MoodboardsWorkspace initial={data} />
        )}
      </main>
    </div>
  );
}
