/**
 * Scene Studio.
 *
 * Server component: it reads the session, fetches the current script and its
 * scenes from the REAL API, and hands them to the client component. There is no
 * fixture, no fallback list, no dev seed. If the API is down the page says so.
 */
import { DevBanner, DevSignIn } from '../../components/DevBanner';
import { Sidebar } from '../../components/Sidebar';
import { SceneStudio } from '../../components/SceneStudio';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { Scene, Script } from '../../lib/api';

export const dynamic = 'force-dynamic';

interface DraftRow {
  id: string; filename: string | null; sceneCount: number | null;
  pageCount: number | null; uploadedAt: string;
}

/**
 * `?script=<id>`, THE SAME WAY EVERY OTHER PAGE READS IT.
 *
 * Five server-rendered pages — summary, history, cast, costume, print — already
 * take the draft from the URL, and `DraftNav` explains why it is a URL
 * parameter rather than a cookie. Scene Studio was the exception: it held the
 * chosen draft in client state only, so the URL never changed when you picked
 * one. Nothing downstream could carry a choice that was never written down, and
 * a designer who picked the 84-scene draft here and opened Costume Workspace
 * landed on a different script with no indication anything had switched.
 *
 * An id that is not one of this project's drafts falls through to newest rather
 * than erroring: a stale or hand-edited link should show the same thing a bare
 * `/scene` shows, not a failure.
 */
async function loadCurrent(requested: string | null): Promise<{
  script: Script | null; scenes: Scene[]; drafts: DraftRow[]; unreachable: boolean;
}> {
  const session = await readSession();
  if (session === null) return { script: null, scenes: [], drafts: [], unreachable: false };
  try {
    // THE DRAFTS FIRST. A project holds every script ever uploaded to it — a
    // revision is a new script and the old one stays — so "the project's
    // scenes" is not a question with a correct answer. Pick the newest draft
    // and load ITS scenes.
    const listed = await apiFetch<{ scripts: DraftRow[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    /*
     * A 500 IS NOT AN EMPTY LIST. This returned `unreachable: false` on any
     * non-ok response, so a stopped database rendered "NO SCRIPT YET" — a
     * statement of fact about the user's work, made from a failed read.
     */
    if (!listed.ok) {
      return { script: null, scenes: [], drafts: [], unreachable: unreadable(listed) };
    }
    const drafts = listed.body.scripts ?? [];
    // CHOSEN BY IDENTITY, not by position. `drafts[0]` is only the fallback,
    // and a requested id is matched against the list rather than trusted.
    const chosen = requested === null
      ? drafts[0]
      : drafts.find((d) => d.id === requested) ?? drafts[0];
    // A LIST THAT CAME BACK AND IS EMPTY. Genuinely no drafts — not the same
    // as the read failing, which is handled above.
    if (chosen === undefined) {
      return { script: null, scenes: [], drafts, unreachable: false };
    }
    const [script, scenes] = await Promise.all([
      apiFetch<Script>(session, `/v1/scripts/${chosen.id}?projectId=${session.projectId}`),
      apiFetch<{ scenes: Scene[] }>(
        session, `/v1/scripts/${chosen.id}/scenes?limit=500&projectId=${session.projectId}`,
      ),
    ]);
    return {
      script: script.ok ? script.body : null,
      scenes: scenes.ok ? (scenes.body.scenes ?? []) : [],
      drafts,
      // The detail and scene reads can fail independently of the list. An
      // empty contact sheet from a 500 is the same falsehood one level in.
      unreachable: unreadable(script) || unreadable(scenes),
    };
  } catch {
    // Reachability is a STATE. Returning an empty list here would render an
    // empty contact sheet, indistinguishable from a project with no scenes.
    return { script: null, scenes: [], drafts: [], unreachable: true };
  }
}

export default async function ScenePage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
) {
  const session = await readSession();
  const params = await searchParams;
  const raw = params['script'];
  const requested = typeof raw === 'string' && raw !== '' ? raw : null;
  const { script, scenes, drafts, unreachable } = await loadCurrent(requested);

  return (
    <div className="shell">
      <Sidebar active="scene" />
      <main className="main">
        <DevBanner />
        <header className="page-head">
          <h1 className="page-head__title">
            Scene Studio <em>Costume Breakdown</em>
          </h1>
          <div className="page-head__crumb">
            {script?.filename ?? 'no script loaded'}
          </div>
        </header>

        {session === null ? (
          <section className="panel panel--session" data-testid="no-session">
            <div className="panel__eyebrow">NOT SIGNED IN</div>
            <h2 className="panel__headline">Authentication is not built yet</h2>
            <p className="panel__detail">
              The API verifies a token it does not yet issue — there is no login page and no
              token endpoint. Rather than fake one, this screen says so. A stub login that
              handed a token to anyone would look identical in every screenshot and would
              quietly become the real one.
            </p>
            <p className="panel__detail panel__detail--soft">
              In development, <code>pnpm dev</code> enables a login shim that signs you in as a
              seeded user. It refuses to start under <code>NODE_ENV=production</code>.
            </p>
            <DevSignIn />
          </section>
        ) : unreachable ? (
          <section className="panel panel--error" data-testid="api-unreachable">
            <div className="panel__eyebrow">
              <span className="panel__eyebrow-mark" aria-hidden="true">⊘</span> API UNREACHABLE
            </div>
            <h2 className="panel__headline">Cannot reach the breakdown service</h2>
            <p className="panel__primary">Start the API, then reload</p>
            <p className="panel__detail">
              Nothing is shown rather than an empty list, because an empty contact sheet looks
              exactly like a project with no scenes in it.
            </p>
          </section>
        ) : (
          <SceneStudio initialScript={script} initialScenes={scenes} initialDrafts={drafts} />
        )}
      </main>
    </div>
  );
}
