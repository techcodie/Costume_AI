/**
 * Moodboards. Named collections of reference images a designer gathers for a
 * character or a costume.
 *
 * NOTHING SYNCS. The design calls this tab "Pinterest-synced references".
 * An image arrives here only because a person added it: an upload, a pasted
 * Pinterest link (kept as an internal reference with its creator and link), a
 * pin from their own connected Pinterest boards, or a stock photo with its
 * photographer credited. There is no background sync and no "Sync" control.
 * docs/moodboards.md has the rules for each source.
 *
 * NOT costume_images. A reference is what a person added; an AI edit of one is
 * stored as a labelled version of that reference (0087), never as a new
 * reference — see MoodboardsWorkspace and the API routes.
 *
 * Server component for the first load, same shape as CharactersPage: read the
 * session, fetch once, hand off to the client for everything after.
 */
import { PageShell } from '../../components/PageShell';
import { SectionTabs } from '../../components/SectionTabs';
import { MOOD_TABS } from '../../lib/designer-nav';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { MoodboardsWorkspace } from '../../components/MoodboardsWorkspace';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { loadProjectTitles } from '../../lib/project-profile';
import type { MoodboardListResponse } from '../../lib/api';
import { ConnectedLayout } from '../../components/ConnectedPanel';
import { RecordElsewhere } from '../../components/RecordElsewhere';
import { findElsewhere, type Elsewhere } from '../../lib/elsewhere';
import { hrefFor, isUuid } from '../../lib/entities';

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

/** The session pins exactly one project (see apps/web/app/projects/page.tsx's
 * own header) — there is no switcher, so "which movie am I working on" is
 * this one project's title, read once for the page header. A failed read
 * degrades to the id rather than hiding the row — a page that knows which
 * project it is must say so even when the title call did not answer. */
async function loadProjectTitle(session: Awaited<ReturnType<typeof readSession>>): Promise<string | null> {
  if (session === null) return null;
  const result = await loadProjectTitles(session);
  /* Never the project's id: a production account whose list did not hold the pinned project read
     "dec0de00-…" in the page's head (the UI sweep, 9 December 2026). */
  if (!result.ok) return 'This production';
  return result.value.find((p) => p.id === session.projectId)?.title ?? 'This production';
}

export default async function MoodboardsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ data, unreachable }, projectTitle] = await Promise.all([
    loadInitial(), loadProjectTitle(session),
  ]);
  /* Update 5, Prompt 15b: `?board=<id>` opens one board, with its Connected
     rail beside the workspace — or, for a board of another production, the
     way to it. Matched by id against this production's own list. */
  const raw = (await searchParams)['board'];
  const boardId = typeof raw === 'string' && isUuid(raw) ? raw : null;
  const openHere = boardId !== null && (data?.moodboards ?? []).some((b) => b.id === boardId);
  const elsewhere: Elsewhere | null = session === null || boardId === null || openHere || data === null
    ? null : await findElsewhere(session, 'moodboard', boardId);

  return (
    <PageShell
      active="moodboard"
      title={<>Moodboards <em>Reference Images</em></>}
      crumb={session === null ? 'Not signed in' : (
        <span data-testid="moodboards-project-crumb">
          <span data-testid="moodboards-project-name">{projectTitle}</span>
          {' · references added by your team'}
        </span>
      )}
    >
      {/* Design Requests is Mood board's tab (navigation as preview36). */}
      {session === null ? null : <SectionTabs tabs={MOOD_TABS} active="boards" label="Mood board" testid="mood-tab" />}
      {session === null ? (
        <NoSession />
      ) : unreachable ? (
        <ApiUnreachable what="an empty board list looks exactly like a project with no boards yet." />
      ) : openHere && boardId !== null ? (
        <ConnectedLayout kind="moodboard" id={boardId}><MoodboardsWorkspace initial={data} projectTitle={projectTitle} /></ConnectedLayout>
      ) : (
        <>
          {elsewhere === null || boardId === null ? null
            : <RecordElsewhere where={elsewhere} noun="Moodboard" href={hrefFor('moodboard', boardId)} />}
          <MoodboardsWorkspace initial={data} projectTitle={projectTitle} />
        </>
      )}
    </PageShell>
  );
}
