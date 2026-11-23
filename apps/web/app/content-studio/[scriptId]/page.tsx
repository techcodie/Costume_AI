/**
 * Content Studio's reader: the script as a book, with the parser's pages, in
 * the design's e-book frame. Found by the script's id; its production is read
 * from the script, so a script from another production opens too.
 *
 * EVERY SCENE, PAGE BY PAGE (preview36 completion, 23 Nov 2026). This asked
 * for `limit=500` in one request; the API caps a page at 200 and returns a
 * cursor, so a longer script's book stopped at its 200th scene with nothing to
 * say the rest existed. The reader now walks the cursor with the same shared
 * walk Scene Studio and the Scripts panel use (`lib/scene-listing.ts`), and a
 * page that fails fails the whole book rather than showing part of it.
 */
import { PageShell } from '../../../components/PageShell';
import { ScriptReader, type StudioScript } from '../../../components/Sections';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';
import { loadAllScenes } from '../../../lib/scenes';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ scriptId: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { scriptId } = await params;
  const shell = (body: React.ReactNode, crumb: string) => (
    <PageShell active="content-studio" title={<>Content <em>Studio</em></>} crumb={crumb}>{body}</PageShell>
  );
  if (session === null) return shell(<NoSession />, 'Not signed in');
  try {
    const list = await apiFetch<{ scripts?: StudioScript[] }>(session, '/v1/content-studio/scripts');
    if (!list.ok) throw new Error(String(list.status));
    const script = (list.body.scripts ?? []).find((s) => s.id === scriptId);
    if (script === undefined) return shell(<p className="tlib__empty" data-testid="script-reader-missing">No such script in this organisation.</p>, 'Not found');
    const [scenes, houses] = await Promise.all([
      // Throws SceneListingFailed on any failed page — caught below, never a partial book.
      loadAllScenes(session, scriptId, script.projectId),
      apiFetch<{ projects?: { id: string; houseName: string | null }[] }>(session, '/v1/projects/overview'),
    ]);
    const house = houses.ok ? (houses.body.projects ?? []).find((p) => p.id === script.projectId)?.houseName ?? null : null;
    return shell(<ScriptReader script={script} scenes={scenes} houseName={house} current={script.projectId === session.projectId} />, script.projectTitle);
  } catch {
    return shell(<ApiUnreachable what="this script." />, 'unreachable');
  }
}
