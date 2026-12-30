/** Write Your Own Scenes opened on one sheet, by its id (0154, 0259). */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { ScenePad } from '../../../components/ws/ScenePad';
import type { WrittenScenesRead } from '../../../lib/written-scenes';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = <>Write Your <em>Own Scenes</em></>;

export default async function WrittenScenePage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const session = await readSession();
  if (session === null) return <PageShell active="write-scenes" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const read = await apiFetch<WrittenScenesRead>(session, `/v1/projects/${session.projectId}/written-scenes`).catch(() => null);
  if (read === null || !read.ok) {
    return <PageShell active="write-scenes" title={TITLE} crumb="Could not be read"><ApiUnreachable what="this written scene." /></PageShell>;
  }
  const r = read.body;
  const scene = r.scenes.find((s) => s.id === id.toLowerCase());
  if (scene === undefined) {
    return (
      <PageShell active="write-scenes" title={TITLE} crumb="Not found" bare keepCrumbs>
        <div className="pc-root pc-own"><div className="pc-wrap">
          <div className="pc-card" data-testid="ws-not-found">
            <div className="pc-lab">Not in {r.production.title}</div>
            <p style={{ fontSize: 14, margin: '8px 0 12px' }}>This scene is not one of {r.production.title}&rsquo;s written scenes. It was removed, or it belongs to another production — switch to that production to open it.</p>
            <Link href="/write-scenes" className="pc-btn pc-a">← All scenes</Link>
          </div>
        </div></div>
      </PageShell>
    );
  }
  return (
    <PageShell active="write-scenes" title={TITLE} crumb="Content Studio · pick a handwriting style and write" item={scene.title ?? undefined}>
      <div data-testid="write-scene" data-project={r.production.id}>
        <ScenePad initial={r} openId={scene.id} />
      </div>
    </PageShell>
  );
}
