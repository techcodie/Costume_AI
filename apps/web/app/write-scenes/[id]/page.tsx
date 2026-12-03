/** One written scene (Write Your Own Scenes, 0154): its heading and lines, saved as you write. */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { SceneEditor } from '../../../components/ws/SceneEditor';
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
  const at = r.scenes.findIndex((s) => s.id === id.toLowerCase());
  const scene = r.scenes[at];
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
    <PageShell active="write-scenes" title={TITLE} crumb="Draft scenes" item={scene.heading ?? 'New scene'} bare keepCrumbs>
      <div className="pc-root pc-own" data-testid="write-scene" data-project={r.production.id}>
        <div className="pc-wrap">
          <div style={{ marginBottom: 14 }}>
            <div className="pc-lab">Content Studio · {r.production.title}</div>
            <h1 style={{ fontSize: 30 }}>Write your <em>own scenes</em></h1>
          </div>
          <SceneEditor scene={scene} place={`${at + 1} of ${r.scenes.length} in your order`}
            prev={r.scenes[at - 1]?.id ?? null} next={r.scenes[at + 1]?.id ?? null} archived={r.production.archived} />
        </div>
      </div>
    </PageShell>
  );
}
