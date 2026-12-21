/**
 * Scene Studio.
 *
 * Server component: it reads the session, fetches the current script and its
 * scenes from the REAL API, and hands them to the client component. There is no
 * fixture, no fallback list, no dev seed. If the API is down the page says so.
 */
import { NoSession } from '../../components/StatePanels';
import { PageShell } from '../../components/PageShell';
import { SceneStudio } from '../../components/SceneStudio';
import { SceneStudioFrame } from '../../components/SceneStudioFrame';
import { SceneHero } from '../../components/ss/SceneHero';
import { ScriptCrumb } from '../../components/ScriptCrumb';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { SceneListingFailed } from '../../lib/scene-listing';
import { loadAllScenes } from '../../lib/scenes';
import { heroFigures } from '../../lib/scene-hero';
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
    const [script, listing] = await Promise.all([
      apiFetch<Script>(session, `/v1/scripts/${chosen.id}?projectId=${session.projectId}`),
      /*
       * EVERY PAGE OF THE LISTING. This was one request for `limit=500`, which
       * the API caps at 200 — so a longer script rendered its first 200 scenes
       * as the whole breakdown. See lib/scene-listing.ts.
       */
      loadAllScenes(session, chosen.id).then(
        (scenes) => ({ ok: true as const, status: 200, scenes }),
        (error: unknown) => {
          if (error instanceof SceneListingFailed) {
            return { ok: false as const, status: error.status, scenes: [] as Scene[] };
          }
          throw error;
        },
      ),
    ]);
    return {
      script: script.ok ? script.body : null,
      scenes: listing.scenes,
      drafts,
      // The detail and scene reads can fail independently of the list. An
      // empty contact sheet from a 500 is the same falsehood one level in.
      unreachable: unreadable(script) || unreadable(listing),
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
  // Where a link from a character's script lands: their scenes, at one of them.
  const rawCharacter = params['character'];
  const character = typeof rawCharacter === 'string' && rawCharacter !== '' ? rawCharacter : null;
  const rawScene = params['scene'];
  const sceneId = typeof rawScene === 'string' && rawScene !== '' ? rawScene : null;
  // Home's "Try a sample script". SceneStudio decides whether to honour it.
  const sample = params['sample'] === '1';
  // Sir's second view of a scene, "Full script & breakdown" (his ss-14): `?view=script` opens on it.
  const view = params['view'] === 'script' ? 'script' : 'workspace';
  const { script, scenes, drafts, unreachable } = await loadCurrent(requested);
  /* Sir's figures, read ONCE: the head's ask box takes their names, the bar under the tabs their counts. */
  const figures = session === null || unreachable ? null : await heroFigures(session, script?.id ?? null);

  return (
    <PageShell
      active="scene"
      title={<>Scene Studio <em>Costume Breakdown</em></>}
      /* Follows the studio: an upload or a draft switch happens after this
         page rendered, and the header must name what is on screen. */
      crumb={<ScriptCrumb initial={script?.filename ?? null} none="no script loaded" />}
      bare={session !== null && !unreachable}
      keepCrumbs
      named="Scene Studio"
    >
      {/*
        THE SHARED PANEL, not a copy. This page had its own inline version —
        same testid, same class names, different words — and when the login
        was built the shared one changed and this one did not. It went on
        saying "Authentication is not built yet" underneath a working login,
        which is the two-spellings-of-one-fact problem this repo keeps
        paying for, and the new sign-in test found it by loading the page a
        human loads.
      */}
      {session === null ? (
        <NoSession />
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
      ) : figures === null ? null : (
        /* Sir's Scenes screen, in his order (10 December 2026): the head (title, production, Upload, the model
           step in his "Run AI analysis" slot, Share) and the ask box; then, inside the studio, the tabs, the
           figures, the frames, the selected scene's workspace, the budget overview, the checks and the dock. */
        <div className="ss-root ss-own ss-scene">
          <SceneHero filename={script?.filename ?? null} figures={figures} />
          <div className="ss-wrap" style={{ paddingTop: 0 }}>
            <SceneStudioFrame
              projectId={session.projectId}
              shown={script === null ? null : { id: script.id, filename: script.filename }}
              render={(dock) => (
                <SceneStudio
                  initialScript={script}
                  initialScenes={scenes}
                  initialDrafts={drafts}
                  initialCharacter={character}
                  initialSceneId={sceneId}
                  initialSample={sample}
                  initialView={view}
                  initialFigures={figures}
                  dock={dock}
                />
              )}
            />
          </div>
        </div>
      )}
    </PageShell>
  );
}
