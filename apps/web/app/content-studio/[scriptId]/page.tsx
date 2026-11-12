/**
 * Content Studio's reader: the script as a book, with the parser's pages, in
 * the design's e-book frame. Found by the script's id; its production is read
 * from the script, so a script from another production opens too.
 */
import { PageShell } from '../../../components/PageShell';
import { ScriptReader, type StudioScript } from '../../../components/Sections';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import type { Scene } from '../../../lib/api';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ scriptId: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { scriptId } = await params;
  const shell = (body: React.ReactNode, crumb: string) => (
    <PageShell active="content-studio" title={<>Content <em>Studio</em></>} crumb={crumb}>{body}</PageShell>
  );
  if (session === null) return shell(<NoSession />, 'NOT SIGNED IN');
  try {
    const list = await apiFetch<{ scripts?: StudioScript[] }>(session, '/v1/content-studio/scripts');
    if (!list.ok) throw new Error(String(list.status));
    const script = (list.body.scripts ?? []).find((s) => s.id === scriptId);
    if (script === undefined) return shell(<p className="tlib__empty" data-testid="script-reader-missing">No such script in this organisation.</p>, 'Not found');
    const [scenes, houses] = await Promise.all([
      apiFetch<{ scenes?: Scene[] }>(session, `/v1/scripts/${scriptId}/scenes?projectId=${script.projectId}&limit=500`),
      apiFetch<{ projects?: { id: string; houseName: string | null }[] }>(session, '/v1/projects/overview'),
    ]);
    if (!scenes.ok) throw new Error(String(scenes.status));
    const house = houses.ok ? (houses.body.projects ?? []).find((p) => p.id === script.projectId)?.houseName ?? null : null;
    return shell(<ScriptReader script={script} scenes={scenes.body.scenes ?? []} houseName={house} current={script.projectId === session.projectId} />, script.projectTitle);
  } catch {
    return shell(<ApiUnreachable what="this script." />, 'unreachable');
  }
}
