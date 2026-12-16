/**
 * Movie Merchandise — the landing workspace. One project, its collections,
 * each collection's product count. Nothing below here is an order, an
 * inventory row or a price list — this is the design/production workflow the
 * brief asks for, not a storefront.
 *
 * Above the collections, the studio's front page (preview36 17928–17975;
 * `components/MerchStudio.tsx`): templates with their saved versions and
 * recorded "from" prices, and "Upload artwork" onto a mood board.
 *
 * Reuses the exact session/project shape `/moodboards` established: the
 * session pins ONE project, read once here for the header, same as that
 * page's own `loadProjectTitle`.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { MerchandiseWorkspace } from '../../components/MerchandiseWorkspace';
import { MerchStudio, type StudioFigures } from '../../components/MerchStudio';
import { MerchTabs } from '../../components/merch/MerchTabs';
import { W, WordsProvider } from '../../components/site/Words';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { loadProjectTitles } from '../../lib/project-profile';
import { readPageWords } from '../../lib/site-words-server';
import type { MerchandiseCollectionListResponse, MoodboardListResponse } from '../../lib/api';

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

/** The studio's figures, or null when they could not be read — never an empty studio in their place. */
async function loadStudio(session: Awaited<ReturnType<typeof readSession>>): Promise<StudioFigures | null> {
  if (session === null) return null;
  try {
    const result = await apiFetch<StudioFigures>(session, `/v1/projects/${session.projectId}/merchandise/studio`);
    return result.ok ? result.body : null;
  } catch {
    return null;
  }
}

/** This production's boards (for "Upload artwork") and their pictures (to draw a version's print). */
async function loadBoards(session: Awaited<ReturnType<typeof readSession>>): Promise<{
  boards: { id: string; name: string }[]; images: { id: string; url: string }[];
}> {
  if (session === null) return { boards: [], images: [] };
  try {
    const result = await apiFetch<MoodboardListResponse>(session, `/v1/projects/${session.projectId}/moodboards`);
    if (!result.ok) return { boards: [], images: [] };
    return {
      boards: result.body.moodboards.map((b) => ({ id: b.id, name: b.name })),
      images: result.body.moodboards.flatMap((b) => b.images.flatMap((i) => (i.available && i.url !== null ? [{ id: i.id, url: i.url }] : []))),
    };
  } catch {
    return { boards: [], images: [] };
  }
}

async function loadProjectTitle(session: Awaited<ReturnType<typeof readSession>>): Promise<string | null> {
  if (session === null) return null;
  const result = await loadProjectTitles(session);
  /* Never the project's id: a production account whose list did not hold the pinned project read
     "dec0de00-…" in the page's head (the UI sweep, 9 December 2026). */
  if (!result.ok) return 'This production';
  return result.value.find((p) => p.id === session.projectId)?.title ?? 'This production';
}

export default async function MerchandisePage({
  searchParams,
}: {
  searchParams: Promise<{ printImage?: string; printLabel?: string; words?: string | string[] }>;
}): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ data, unreachable }, projectTitle, params, studio, boards] = await Promise.all([
    loadInitial(), loadProjectTitle(session), searchParams, loadStudio(session), loadBoards(session),
  ]);
  const words = await readPageWords('merchandise', params.words === 'edit');

  return (
    <WordsProvider page="merchandise" words={words.words} edit={words.mode === 'edit'} refused={words.mode === 'refused' ? words.reason : null} contents>
    <PageShell
      active="merchandise"
      title={<><W s="merchandise.title">Movie</W> <em><W s="merchandise.title">Merchandise</W></em></>}
      crumb={<span data-testid="merchandise-project-crumb">{session === null ? 'Not signed in' : (
              <>
                <span data-testid="merchandise-project-name">{projectTitle}</span>
                {' · design workflow, not a storefront'}
              </>
            )}</span>}
    >

    {session === null ? (
      <NoSession />
    ) : unreachable ? (
      <ApiUnreachable what="an empty collection list looks exactly like a project with no merchandise yet." />
    ) : (
      <>
        {/* His 4 December tabs: this page is "Plan your movie merchandise". */}
        <MerchTabs active="plan" />
        <MerchStudio
          figures={studio}
          collections={(data?.collections ?? []).map((c) => ({ id: c.id, name: c.name }))}
          boards={boards.boards}
          referenceImages={boards.images}
        />
        <MerchandiseWorkspace
          initial={data}
          printImageId={params.printImage ?? null}
          printLabel={params.printLabel ?? null}
        />
      </>
    )}
    </PageShell>
    </WordsProvider>
  );
}
