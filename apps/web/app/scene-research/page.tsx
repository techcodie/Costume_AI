/**
 * THE TEACHER'S SCENE RESEARCH (Content Studio → Scene Research; his "Scene Research · Content Studio",
 * 3 December 2026): the production's own scenes × story frameworks × psychology → garment decisions.
 *
 * Read once here from the API (GET /v1/scene-research), whose engine computes every figure; the page
 * (components/sr) writes the designer's inputs back and takes the API's whole answer each time. A failed
 * read says so — an empty Scene Research would look exactly like a production with no scenes.
 */
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { SceneResearchApp } from '../../components/sr/SceneResearchApp';
import { apiFetch, readSession } from '../../lib/proxy';
import type { SceneResearch } from '../../lib/scene-research';
import { srTabOf } from '../../lib/scene-research-content';
import { designSubOf } from '../../lib/design-mapping-content';

export const dynamic = 'force-dynamic';

const TITLE = <>Scene <em>Research</em></>;
const one = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v !== '' ? v : null);

export default async function SceneResearchPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="scene-research" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  }
  const q = new URLSearchParams({ projectId: session.projectId });
  const script = one(sp['script']);
  if (script !== null) q.set('script', script);
  const read = await apiFetch<SceneResearch>(session, `/v1/scene-research?${q.toString()}`).catch(() => null);
  if (read === null || !read.ok || !Array.isArray(read.body.scenes)) {
    return (
      <PageShell active="scene-research" title={TITLE} crumb="Content Studio">
        <ApiUnreachable what="an empty Scene Research looks exactly like a production with no scenes." />
      </PageShell>
    );
  }
  return (
    <PageShell active="scene-research" title={TITLE} crumb="Content Studio · the brain of Content Studio" bare keepCrumbs>
      <SceneResearchApp initial={read.body} tab={srTabOf(one(sp['tab']))} sceneKey={one(sp['scene'])}
        mod={one(sp['mod']) === 'design' ? 'design' : 'scene'} sub={designSubOf(one(sp['sub']))} />
    </PageShell>
  );
}
