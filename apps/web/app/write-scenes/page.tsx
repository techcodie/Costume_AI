/**
 * WRITE YOUR OWN SCENES (the teacher's Content Studio menu, 30 November 2026:
 * "Write Your Own Scenes · Draft scenes"; 0154). The production's own scenes,
 * written in screenplay form, and "Send to Scene Studio", which hands them to
 * the parser as a new draft. Drawn as the notebook of the teacher's prototype.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { ScenePad } from '../../components/ws/ScenePad';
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
    <PageShell active="write-scenes" title={TITLE} crumb="Content Studio · pick a handwriting style and write">
      <div data-testid="write-scenes" data-project={r.production.id}>
        <ScenePad initial={r} />
      </div>
    </PageShell>
  );
}
