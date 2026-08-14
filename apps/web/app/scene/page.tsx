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
import { apiFetch, readSession } from '../../lib/proxy';
import type { Scene, Script } from '../../lib/api';

export const dynamic = 'force-dynamic';

async function loadCurrent(): Promise<
  { script: Script | null; scenes: Scene[]; unreachable: boolean }
> {
  const session = await readSession();
  if (session === null) return { script: null, scenes: [], unreachable: false };
  try {
    // The scenes for the project come first: they are what the screen is for,
    // and they carry the script id, so no listing endpoint is needed.
    const listed = await apiFetch<{ scenes: Scene[] }>(
      session, `/v1/projects/${session.projectId}/scenes?limit=200`,
    );
    if (!listed.ok) return { script: null, scenes: [], unreachable: false };
    const scenes = listed.body.scenes ?? [];
    const scriptId = scenes[0]?.scriptId;
    if (scriptId === undefined) return { script: null, scenes: [], unreachable: false };
    const script = await apiFetch<Script>(session, `/v1/scripts/${scriptId}`);
    return { script: script.ok ? script.body : null, scenes, unreachable: false };
  } catch {
    // Reachability is a STATE. Returning an empty list here would render an
    // empty contact sheet, indistinguishable from a project with no scenes.
    return { script: null, scenes: [], unreachable: true };
  }
}

export default async function ScenePage() {
  const session = await readSession();
  const { script, scenes, unreachable } = await loadCurrent();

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
          <SceneStudio initialScript={script} initialScenes={scenes} />
        )}
      </main>
    </div>
  );
}
