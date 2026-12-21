/**
 * SCENE STUDIO, LAID OUT AS PREVIEW36 LAYS IT OUT — `.layout` (1679): the
 * studio with its tab row beneath it (7052–7061) and a 320px column beside it
 * (7418–7452). A proposal for Ritik's review: Scene Studio is his, and decision
 * D6 ("skip for now") was his too.
 *
 * AROUND THE STUDIO, AND HANDING IT THE DOCK. Sir's order (10 December 2026)
 * puts the dock of sections AFTER the scene's workspace, the budget overview
 * and the checks, and BEFORE "About this breakdown" — all of which the studio
 * draws. So the studio is given the dock (`render(dock)`) and places it; the
 * frame still owns the column beside it. Dropping this frame from
 * `app/scene/page.tsx` removes the dock and the column, nothing else.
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

/**
 * The production's count of people (`charactersCurrent`), the number Sizes & Measurements counts — not every row,
 * which keeps the names only an earlier reading printed. Null when it could not be read: then no count is drawn,
 * never a 0.
 */
async function characterCount(projectId: string): Promise<number | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const read = await apiFetch<{ counts?: NavCounts }>(session, `/v1/nav-counts?projectId=${encodeURIComponent(projectId)}`);
    return read.ok ? read.body.counts?.charactersCurrent ?? null : null;
  } catch {
    return null;
  }
}

export async function SceneStudioFrame({ projectId, shown, render }: {
  projectId: string;
  /** The script the server loaded, or null. The row and the column follow the studio after that. */
  shown: ShownScript | null;
  /**
   * The studio itself, given the dock to place. Sir's order puts the dock
   * AFTER the budget overview and the checks and BEFORE "About this
   * breakdown", all of which the studio draws — so the studio places it.
   */
  render: (dock: React.ReactNode) => React.ReactNode;
}): Promise<React.ReactElement> {
  const characters = await characterCount(projectId);
  return (
    <div className="sstudio" data-testid="sstudio">
      <div className="sstudio__main">
        {render(<SceneStudioSections projectId={projectId} initial={shown} characters={characters} />)}
      </div>
      <SceneStudioSide projectId={projectId} initial={shown} />
    </div>
  );
}
