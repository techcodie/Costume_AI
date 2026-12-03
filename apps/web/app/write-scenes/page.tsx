/**
 * WRITE YOUR OWN SCENES (the teacher's Content Studio menu, 30 November 2026:
 * "Write Your Own Scenes · Draft scenes"; 0154). The production's own scenes,
 * written in screenplay form, and "Send to Scene Studio", which hands them to
 * the parser as a new draft. Drawn in the teacher's 2 December design system
 * until he sends this page's own design.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { WrittenScenesList } from '../../components/ws/WrittenScenesList';
import type { WrittenScenesRead } from '../../lib/written-scenes';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = <>Write Your <em>Own Scenes</em></>;

export default async function WriteScenes(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="write-scenes" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const read = await apiFetch<WrittenScenesRead>(session, `/v1/projects/${session.projectId}/written-scenes`).catch(() => null);
  if (read === null || !read.ok) {
    return (
      <PageShell active="write-scenes" title={TITLE} crumb="Could not be read">
        <ApiUnreachable what="your written scenes: an empty list here would look like scenes that were never written." />
      </PageShell>
    );
  }
  const r = read.body;
  return (
    <PageShell active="write-scenes" title={TITLE} crumb="Draft scenes" bare keepCrumbs>
      <div className="pc-root pc-own" data-testid="write-scenes" data-project={r.production.id}>
        <div className="pc-wrap">
          <div style={{ marginBottom: 18 }}>
            <div className="pc-lab">Content Studio · {r.production.title}</div>
            <h1 style={{ fontSize: 34 }}>Write your <em>own scenes</em></h1>
            <div className="pc-mut" style={{ fontSize: 13.5, marginTop: 4 }}>
              Write scenes in screenplay form — a heading, action, a character&rsquo;s name and their dialogue. Send them to Scene Studio and the parser reads them like any script.
            </div>
            {r.production.archived ? <span className="pc-tg" style={{ marginTop: 8 }} data-testid="ws-archived">This production is archived — read-only</span> : null}
          </div>
          <WrittenScenesList initial={r} />
        </div>
      </div>
    </PageShell>
  );
}
