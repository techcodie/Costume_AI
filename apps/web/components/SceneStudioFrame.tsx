/**
 * SCENE STUDIO, LAID OUT AS PREVIEW36 LAYS IT OUT — `.layout` (1679): the
 * studio with its tab row beneath it (7052–7061) and a 320px column beside it
 * (7418–7452). A proposal for Ritik's review: Scene Studio is his, and decision
 * D6 ("skip for now") was his too.
 *
 * AROUND THE STUDIO, NOT INSIDE IT. `SceneStudio` is passed in unchanged, so
 * scenes, numbers, pages, speaking characters, merge, add, tags and moods
 * behave exactly as before. Dropping this frame from `app/scene/page.tsx`
 * removes all of it.
 *
 * Beside the studio only from 1700px (app/look.css): from 1280px the studio's
 * own scene panel splits into two columns, and the studio is then 968px wide;
 * the column must never take that away. Below 1700px it stacks under the studio.
 *
 * One read happens here, the production's character count for two tabs — the
 * same `GET /v1/nav-counts` figure the sidebar shows. The rest follows the
 * script on screen in the browser.
 */
import { SceneStudioSections } from './SceneStudioSections';
import { SceneStudioSide } from './SceneStudioSide';
import type { ShownScript } from './ScriptCrumb';
import type { NavCounts } from '../lib/nav';
import { apiFetch, readSession } from '../lib/proxy';

/** The production's character count. Null when it could not be read: then no count is drawn, never a 0. */
async function characterCount(projectId: string): Promise<number | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const read = await apiFetch<{ counts?: NavCounts }>(session, `/v1/nav-counts?projectId=${encodeURIComponent(projectId)}`);
    return read.ok ? read.body.counts?.characters ?? null : null;
  } catch {
    return null;
  }
}

export async function SceneStudioFrame({ projectId, shown, children }: {
  projectId: string;
  /** The script the server loaded, or null. The row and the column follow the studio after that. */
  shown: ShownScript | null;
  /** The studio itself. */
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const characters = await characterCount(projectId);
  return (
    <div className="sstudio" data-testid="sstudio">
      <div className="sstudio__main">
        {children}
        <SceneStudioSections projectId={projectId} initial={shown} characters={characters} />
      </div>
      <SceneStudioSide projectId={projectId} initial={shown} />
    </div>
  );
}
