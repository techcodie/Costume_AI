/**
 * SCENE STUDIO'S FIFTH VIEW — sir's 10 December "Scene intelligence & Look studio".
 *
 * Server component, the same shape as the other four views: the session, the draft from `?script=` by identity
 * (the newest ready draft as the fallback), and the whole studio from the REAL API in one read. `?step=` and
 * `?scene=` (a scene KEY, never a position) say where to open, so a scene's own "Look studio" button lands on it.
 *
 * A failed read says so. An empty Look studio would look exactly like a production with no scenes.
 */
import { DraftNav } from '../../../components/DraftNav';
import type { Draft } from '../../../components/DraftPicker';
import { LookStudio } from '../../../components/LookStudio';
import { PageShell } from '../../../components/PageShell';
import { SceneStudioTabs } from '../../../components/SceneStudioTabs';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { isStep, type LookStudioData } from '../../../lib/look-studio';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = <>Scene Studio <em>Look studio</em></>;
const one = (v: string | string[] | undefined): string | null => (typeof v === 'string' && v !== '' ? v : null);

export default async function LookStudioPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  const sp = await searchParams;
  const session = await readSession();
  if (session === null) {
    return <PageShell active="scene" title={TITLE} crumb="NOT SIGNED IN"><NoSession /></PageShell>;
  }
  const q = new URLSearchParams({ projectId: session.projectId });
  const script = one(sp['script']);
  if (script !== null) q.set('script', script);
  const [read, listed] = await Promise.all([
    apiFetch<LookStudioData>(session, `/v1/look-studio?${q.toString()}`).catch(() => null),
    // The draft switcher only: unread, the page still shows the draft it was given.
    apiFetch<{ scripts: Draft[] }>(session, `/v1/projects/${session.projectId}/scripts`).catch(() => null),
  ]);
  if (read !== null && !read.ok && read.status < 500) {
    // REFUSED is its own state: a draft that is not this production's, or no longer exists.
    return (
      <PageShell active="scene" title={TITLE} crumb="Scene Studio">
        <section className="panel panel--error" data-testid="looks-refused">
          <div className="panel__eyebrow"><span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> NOT READ</div>
          <h2 className="panel__headline">This draft&rsquo;s looks could not be read</h2>
          <p className="panel__detail">
            The studio refused the request ({read.status}). <a className="link" href="/scene/looks">Open the newest draft</a>
          </p>
        </section>
      </PageShell>
    );
  }
  if (read === null || !read.ok || !Array.isArray(read.body.scenes)) {
    return (
      <PageShell active="scene" title={TITLE} crumb="Scene Studio">
        <ApiUnreachable what="an empty Look studio looks exactly like a production with no scenes." />
      </PageShell>
    );
  }
  const data = read.body;
  const drafts = listed !== null && listed.ok ? listed.body.scripts ?? [] : [];
  const step = one(sp['step']);
  return (
    <PageShell active="scene" title={TITLE} crumb={data.script?.filename ?? 'NO SCRIPT LOADED'}>
      {data.script === null ? (
        <section className="panel panel--empty" data-testid="looks-no-script">
          <div className="panel__eyebrow">NO SCRIPT YET</div>
          <h2 className="panel__headline">Upload a script to design its looks</h2>
          <p className="panel__detail">
            The Look studio works scene by scene from the breakdown. <a className="link" href="/scene">Open
            Scene Studio</a> and upload a script first.
          </p>
        </section>
      ) : (
        <>
          <SceneStudioTabs active="looks" scriptId={data.script.id} />
          {drafts.length > 1 ? <div className="no-print"><DraftNav drafts={drafts} currentId={data.script.id} /></div> : null}
          <LookStudio key={data.script.id} initial={data} projectId={session.projectId}
            initialStep={isStep(step) ? step : 'scenes'} initialScene={one(sp['scene'])} />
        </>
      )}
    </PageShell>
  );
}
