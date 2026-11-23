/**
 * Every scene of one script, read on the server. The walk itself — and why a
 * single request was not enough — is in `scene-listing.ts`, which the browser
 * shares; this file only supplies the server's transport.
 */
import type { Scene } from './api';
import { apiFetch, type readSession } from './proxy';
import { pageThroughScenes, scenePageQuery } from './scene-listing';

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

/**
 * Straight to the API with the session, as every page loader does. Throws `SceneListingFailed`.
 *
 * `projectId` defaults to the session's production, which is every caller's
 * case but one: My Canvas's reader opens a script of ANOTHER production by its
 * id, and the listing is scoped by the script's own production.
 */
export function loadAllScenes(session: Session, scriptId: string, projectId: string = session.projectId): Promise<Scene[]> {
  return pageThroughScenes((cursor) => apiFetch<unknown>(
    session,
    `/v1/scripts/${scriptId}/scenes?${scenePageQuery(cursor)}&projectId=${projectId}`,
  ));
}
