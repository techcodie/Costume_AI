/**
 * SCENE STUDIO'S RIGHT-HAND COLUMN — preview36 7418–7452 (`.right-sticky`):
 * the director's approval and Quick Actions. A proposal for Ritik's review:
 * Scene Studio is his, and decision D6 ("skip for now") was his too.
 *
 * ── THE BUDGET OVERVIEW MOVED UNDER THE SCENE ──
 *
 * It was this column's first card. This column sits beside the studio only from
 * 1700px, so below that the budget landed after the dock, where sir never saw
 * it; his 10 December file draws it under the selected scene at every width.
 * It is ss/SceneBudgetOverview.tsx now, with the same plan read, the same test
 * ids and the same bullet.
 *
 * Parked item 10 said a scene has no cost of its own, because a costume is made
 * once and worn across scenes, and the donut was not drawn. The client asked to
 * see money per scene anyway. It is drawn now, LABELLED AS A RULE: each
 * costume's figure spread evenly over the scenes it is worn in, "a rule, not a
 * quote" (lib/scene-workspace.ts, SHARE_RULE), printed beside every share.
 *
 * ── QUICK ACTIONS: EACH ONE OPENS SOMETHING REAL ──
 *
 *   Preview Report        the scene costume sheet for this script — the page
 *                         the row's Report tab opens, as the design's does
 *   Open Moodboard        the production's mood boards
 *   Request Tailor Quote  the New request form, with this production's requests
 *   Share with Team       the Discussion room, this production's groups
 *
 * NOT BUILT, AND WHY. "+ Add to Moodboard" toasts "Added all references to
 * moodboard", and Scene Studio holds no references to add: a mood board takes
 * what a person puts on it, so the button would only pretend. Sir's
 * "Recommendations" are the studio's Checks — plain rules, each printed with
 * its rule (ss/SceneChecks.tsx) — not a model's suggestions (Parked item 4).
 */
'use client';

import Link from 'next/link';

import { sectionHref, type SectionWhere } from './SceneStudioSections';
import { useShownScript, type ShownScript } from './ScriptCrumb';
import { ApprovalCard } from './breakdown/ApprovalCard';

const QUICK: readonly { key: string; label: string; mark: string; href: (where: SectionWhere) => string }[] = [
  { key: 'report', label: 'Preview Report', mark: '▢', href: (w) => sectionHref('report', w) },
  { key: 'moodboard', label: 'Open Moodboard', mark: '⌘', href: (w) => sectionHref('moodboard', w) },
  { key: 'quote', label: 'Request Tailor Quote', mark: '✂', href: (w) => `/tailor-requests?new=1&project=${encodeURIComponent(w.projectId)}` },
  { key: 'share', label: 'Share with Team', mark: '↗', href: () => '/discussion' },
];

export function SceneStudioSide({ projectId, initial }: {
  projectId: string;
  /** The script the server rendered with; the column then follows the studio's announcements. */
  initial: ShownScript | null;
}): React.ReactElement {
  const shown = useShownScript(initial);
  const where: SectionWhere = { projectId, scriptId: shown?.id ?? null };
  return (
    /* Not an <aside>: inside <main> a complementary landmark is not top-level; each card is a named region instead. */
    <div className="sstudio-side no-print" data-testid="sstudio-side">
      {/* 0233 · the breakdown sent to the director for approval: where it stands, and Send. */}
      <ApprovalCard projectId={projectId} script={shown} />
      <section className="panel sstudio-side__card" aria-labelledby="sstudio-quick-title" data-testid="sstudio-quick">
        <h2 className="sstudio-side__title" id="sstudio-quick-title">Quick Actions</h2>
        <ul className="sstudio-side__actions">
          {QUICK.map((q) => (
            <li key={q.key}>
              <Link className="button button--ghost button--sm sstudio-side__action" href={q.href(where)}
                data-testid="sstudio-quick-action" data-action={q.key}>
                <span className="sstudio-side__mark" aria-hidden="true">{q.mark}</span>
                {q.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
