/**
 * EVERY SCENE OF ONE SCRIPT, PAGE BY PAGE, UNTIL THE API SAYS THERE ARE NO MORE.
 *
 * ── WHY ONE REQUEST WAS NOT ENOUGH ──
 *
 * `GET /v1/scripts/:id/scenes` caps `limit` at 200 and returns a `nextCursor`
 * when the breakdown is longer. Scene Studio asked for `limit=500` in a single
 * request and never read the cursor, so a script with more than 200 scenes —
 * any series, a long feature — showed its first 200 and nothing said the rest
 * existed. The count above the contact sheet is read from the loaded scenes,
 * so it said 200 too: two wrong numbers agreeing with each other.
 *
 * So the cursor is followed until it is null. A cursor that comes back twice,
 * or a listing that runs past the backstop, THROWS: carrying on would render a
 * partial breakdown as if it were the script, which is the failure this file
 * exists to remove.
 *
 * No server imports here, so the browser can use it. The server's transport
 * is in `scenes.ts`.
 */
import type { Scene } from './api';

/** The API's own ceiling (MAX_LIMIT in apps/api/src/routes/scripts.ts). Asking for more is ignored. */
export const SCENE_PAGE_SIZE = 200;

/**
 * A backstop against a cursor that never ends: 100 pages is 20,000 scenes,
 * roughly ten times the longest series breakdown this product has seen.
 */
const SCENE_PAGES_MAX = 100;

/** One page of the listing, as the API sends it. */
export interface ScenePage {
  scenes?: Scene[];
  nextCursor?: string | null;
}

/** What one page request came back with — the shape `apiFetch` already returns. */
export interface PageResult {
  ok: boolean;
  status: number;
  body: unknown;
}

/** A listing that could not be completed. Carries the failing page's own answer. */
export class SceneListingFailed extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'SceneListingFailed';
    this.status = status;
    this.body = body;
  }
}

/**
 * Walk the listing with whatever transport the caller has.
 *
 * The browser and the server reach the API differently — the browser through
 * the Next proxy route, the server directly with the session — so the page
 * fetch is passed in and the WALK is the one shared thing. Two copies of the
 * walk would be two chances to forget the cursor, which is the bug.
 *
 * A failed page is a failed listing. Returning the pages read so far would be
 * a short script presented as a whole one.
 */
export async function pageThroughScenes(
  fetchPage: (cursor: string | null) => Promise<PageResult>,
): Promise<Scene[]> {
  const scenes: Scene[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < SCENE_PAGES_MAX; page += 1) {
    const result = await fetchPage(cursor);
    if (!result.ok) {
      throw new SceneListingFailed(
        `The scenes could not be read (page ${page + 1}, status ${result.status}).`,
        result.status,
        result.body,
      );
    }
    const body = (result.body ?? {}) as ScenePage;
    scenes.push(...(body.scenes ?? []));
    const next = body.nextCursor ?? null;
    if (next === null) return scenes;
    if (seen.has(next)) {
      throw new SceneListingFailed(
        'The scene listing returned the same cursor twice, so it would never end.',
        500,
        result.body,
      );
    }
    seen.add(next);
    cursor = next;
  }
  throw new SceneListingFailed(
    `The scene listing did not end after ${SCENE_PAGES_MAX} pages of ${SCENE_PAGE_SIZE}.`,
    500,
    null,
  );
}

/** The query string for one page. One spelling, so the two transports cannot differ. */
export function scenePageQuery(cursor: string | null): string {
  return `limit=${SCENE_PAGE_SIZE}${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`;
}

/** Browser side: through the Next proxy route, which adds the session. */
export function fetchAllScenes(scriptId: string): Promise<Scene[]> {
  return pageThroughScenes(async (cursor) => {
    const response = await fetch(`/api/scripts/${scriptId}/scenes?${scenePageQuery(cursor)}`);
    const body: unknown = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, body };
  });
}
