/**
 * Every scene of one script, read on the server. The walk itself — and why a
 * single request was not enough — is in `scene-listing.ts`, which the browser
 * shares; this file only supplies the server's transport.
 */
import type { Scene } from './api';
import { apiFetch, type readSession } from './proxy';
import { pageThroughScenes, scenePageQuery } from './scene-listing';

type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

/** Straight to the API with the session, as every page loader does. Throws `SceneListingFailed`. */
export function loadAllScenes(session: Session, scriptId: string): Promise<Scene[]> {
  return pageThroughScenes((cursor) => apiFetch<unknown>(
    session,
    `/v1/scripts/${scriptId}/scenes?${scenePageQuery(cursor)}&projectId=${session.projectId}`,
  ));
}
