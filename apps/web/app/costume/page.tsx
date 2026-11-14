/**
 * The costume workspace. Server component, same shape as Summary and History:
 * read the session, find the current draft, hand its id to the client half.
 *
 * It resolves the DRAFT here rather than receiving it from Scene Studio,
 * because the two pages do not share client state. A breakdown is
 * `parse + operations` computed on read; a shared cache would be a second
 * source of truth for a thing designed to have exactly one.
 */
import { NoSession } from '../../components/StatePanels';
import { PageShell } from '../../components/PageShell';
import { CostumeWorkspace } from '../../components/CostumeWorkspace';
import { DraftNav } from '../../components/DraftNav';
import { SceneStudioTabs } from '../../components/SceneStudioTabs';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

interface DraftRow {
  id: string; filename: string | null;
  sceneCount: number | null; pageCount: number | null; uploadedAt: string;
}

async function currentDraft(wanted: string | undefined): Promise<{
  id: string | null; filename: string | null; unreachable: boolean; drafts: DraftRow[];
}> {
  const session = await readSession();
  if (session === null) return { id: null, filename: null, unreachable: false, drafts: [] };
  try {
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A 500 IS NOT AN EMPTY LIST — see lib/proxy.ts `unreadable`.
    if (!listed.ok) {
      return { id: null, filename: null, unreachable: unreadable(listed), drafts: [] };
    }
    // `?script=` first, newest as the fallback — five pages picked newest
    // independently, so a choice on one silently reverted on the next.
    const newest = listed.body.scripts?.find((d) => d.id === wanted)
      ?? listed.body.scripts?.[0];
    return {
      id: newest?.id ?? null,
      filename: newest?.filename ?? null,
      unreachable: false,
      drafts: listed.body.scripts ?? [],
    };
  } catch {
    // Unreachable is a STATE with a remedy, never a blank page.
    return { id: null, filename: null, unreachable: true, drafts: [] };
  }
}

export default async function Costume(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { id, filename, unreachable, drafts } = await currentDraft(wanted);

  return (
    <PageShell
      active="costume"
      title={<>Costume <em>Workspace</em></>}
      crumb={filename ?? (session === null ? 'Not signed in' : 'No script loaded')}
    >
      {session === null ? <NoSession /> : null}

      {session === null ? null : <SceneStudioTabs active="costume" scriptId={id} />}

      {unreachable ? (
        <section className="panel panel--empty" data-testid="api-unreachable">
          <div className="panel__eyebrow">API UNREACHABLE</div>
          <h2 className="panel__headline">The wardrobe could not be loaded</h2>
          <p>Nothing here is cached or invented. Start the API and reload.</p>
        </section>
      ) : null}

      {/* The script strip is Scene Studio's (Prompt 2b, C.2); the state line names
          the script, so the picker shows only when there is a draft to switch to. */}
      {drafts.length > 1 ? <DraftNav drafts={drafts as never} currentId={id} /> : null}

      {session !== null && !unreachable ? <CostumeWorkspace scriptId={id} /> : null}
    </PageShell>
  );
}
