/**
 * SCENE STUDIO'S RIGHT-HAND COLUMN — preview36 7418–7452 (`.right-sticky`):
 * Budget Overview and Quick Actions. A proposal for Ritik's review: Scene
 * Studio is his, and decision D6 ("skip for now") was his too.
 *
 * ── BUDGET OVERVIEW: THE PRODUCTION'S PLAN, NEVER ONE SCENE'S ──
 *
 * The design's donut is one scene's cost ("$1.75K · Scene 12"). A costume is
 * made once and worn across scenes, so a scene has no cost of its own (the
 * audit's Parked item 10) and the donut is not drawn. Its lower half is: the
 * costume budget, what has been paid against it, and a bar.
 *
 * The figures are the budget plan's, for the script on screen, read through the
 * plan's own route — `planView`, the function the Budgeting overview reads every
 * plan with — and taken as the overview takes them: allocated from the plan's
 * totals, paid from its invoices. They are drawn with the overview's own bullet,
 * in its words ("Paid so far … of … allocated"), so the two screens cannot
 * disagree. No script, no plan, no allocation and a failed read each say so;
 * none of them is drawn as a zero.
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
 * what a person puts on it, so the button would only pretend. "AI
 * Recommendations" would present a model's suggestions as the costume plan
 * (Parked item 4).
 */
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { Bullet } from './BudgetOverview';
import { sectionHref, type SectionWhere } from './SceneStudioSections';
import { useShownScript, type ShownScript } from './ScriptCrumb';
import { money, type PlanView } from '../lib/budget-plan';
import { ApprovalCard } from './breakdown/ApprovalCard';

type BudgetRead =
  | { scriptId: string; state: 'loading' }
  | { scriptId: string; state: 'unreadable' }
  | { scriptId: string; state: 'ready'; plan: PlanView };

/** The plan of the script on screen, read again whenever that script changes. */
function usePlan(scriptId: string | null): BudgetRead | null {
  const [read, setRead] = useState<BudgetRead | null>(scriptId === null ? null : { scriptId, state: 'loading' });
  useEffect(() => {
    if (scriptId === null) { setRead(null); return undefined; }
    let live = true;
    setRead({ scriptId, state: 'loading' });
    fetch(`/api/scripts/${encodeURIComponent(scriptId)}/budget-plan`)
      .then(async (r) => (r.ok ? (await r.json()) as PlanView : null))
      .then((plan) => {
        if (!live) return;
        // By identity: a plan for any other script is not this one's, whatever it says.
        setRead(plan !== null && plan.scriptId === scriptId ? { scriptId, state: 'ready', plan } : { scriptId, state: 'unreadable' });
      })
      .catch(() => { if (live) setRead({ scriptId, state: 'unreadable' }); });
    return () => { live = false; };
  }, [scriptId]);
  return read;
}

type BudgetState = 'no-script' | 'loading' | 'unreadable' | 'no-plan' | 'no-allocation' | 'figures';

function stateOf(scriptId: string | null, read: BudgetRead | null): BudgetState {
  if (scriptId === null) return 'no-script';
  // A read that belongs to the script before this one is still loading for this one.
  if (read === null || read.scriptId !== scriptId || read.state === 'loading') return 'loading';
  if (read.state === 'unreadable') return 'unreadable';
  if (read.plan.totals.currency === null) return 'no-plan';
  return read.plan.totals.allocatedMinor === null ? 'no-allocation' : 'figures';
}

function BudgetBody({ scriptId, read, state }: { scriptId: string | null; read: BudgetRead | null; state: BudgetState }): React.ReactElement {
  if (scriptId === null || state === 'no-script') return <p className="sstudio-side__line">A budget plan starts from a script.</p>;
  if (state === 'loading') return <p className="sstudio-side__line" role="status">Reading the budget…</p>;
  if (read === null || read.state !== 'ready') {
    return <p className="sstudio-side__line is-error" role="alert" data-testid="sstudio-budget-unreadable">The budget could not be read. Reload to try again.</p>;
  }
  const plan = `/budget/plan?script=${encodeURIComponent(scriptId)}`;
  const { totals, invoiced } = read.plan;
  if (totals.currency === null) {
    return (
      <>
        <p className="sstudio-side__line">No budget plan yet.</p>
        <Link className="sstudio-side__go" href={plan} data-testid="sstudio-budget-open">Make a budget plan →</Link>
      </>
    );
  }
  if (totals.allocatedMinor === null) {
    return (
      <>
        <p className="sstudio-side__figure"><span>Paid so far</span> <b data-testid="sstudio-budget-paid">{money(invoiced.minor, totals.currency)}</b></p>
        <p className="sstudio-side__line">No costume budget allocated yet.</p>
        <Link className="sstudio-side__go" href={plan} data-testid="sstudio-budget-open">Set the costume budget →</Link>
      </>
    );
  }
  return (
    <>
      <Bullet label="Paid so far" value={invoiced.minor} of={totals.allocatedMinor} currency={totals.currency} testid="sstudio-budget-bullet" />
      <Link className="sstudio-side__go" href={plan} data-testid="sstudio-budget-open">Open the budget plan →</Link>
    </>
  );
}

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
  const read = usePlan(where.scriptId);
  const state = stateOf(where.scriptId, read);
  return (
    /* Not an <aside>: inside <main> a complementary landmark is not top-level; each card is a named region instead. */
    <div className="sstudio-side no-print" data-testid="sstudio-side">
      <section className="panel sstudio-side__card" aria-labelledby="sstudio-budget-title"
        data-testid="sstudio-budget" data-script={where.scriptId ?? ''} data-state={state}>
        <h2 className="sstudio-side__title" id="sstudio-budget-title">Budget Overview</h2>
        {/* A plan is one script's, and each draft has its own: named, as the overview's card names it. */}
        {shown === null ? null : <p className="sstudio-side__sub" data-testid="sstudio-budget-for">Plan for {shown.filename ?? 'this script'}</p>}
        <BudgetBody scriptId={where.scriptId} read={read} state={state} />
      </section>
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
