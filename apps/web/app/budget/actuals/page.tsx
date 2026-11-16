/**
 * Budgeting — the Actuals tab: the estimate against what was invoiced.
 * Server component, the same shape as Summary and History: read the session,
 * ask the REAL API, hand the result to a client component.
 *
 * PROPOSAL — `docs/wardrobe-spend.md`. The API half is in `apps/api/**`, which
 * is Ritik's area.
 *
 * MOVED FROM `/budget` when the budget plan arrived (0092): the plan is where a
 * budget is built, so it takes the section's address, and this page — what was
 * actually paid — is its second tab.
 *
 * ── WHY THIS ROUTE EXISTS NOW ──
 *
 * The Budgeting nav item pointed at `/costume` until 2026-09-06 and was
 * disabled on that date, because two names for one place is a promise that
 * there are two places. It stayed disabled through an analysis on 2026-09-29
 * which found that every money field was already rendered inside `/costume`.
 *
 * Invoiced actuals are what changed. Variance lives nowhere else, and it is not
 * a thing `/costume` could show: that page is one costume at a time.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ──
 *
 *   SpendMeter            API spend, USD, org-wide, from a table with no
 *                         script_id. This is the one page where a reader is
 *                         most primed to add two numbers, so the second number
 *                         is not put in front of them.
 *   the estimate's own arithmetic, the byTier donut, the palette, continuity,
 *                         the costume detail — all `/costume`'s, and copying
 *                         any of them here would rebuild the duplication this
 *                         route was disabled for.
 *   a commitments-outstanding line — it needs a settlement model the schema
 *                         does not have. Removed from the spec rather than
 *                         rendered as a placeholder.
 */
import { NoSession } from '../../../components/StatePanels';
import { PageShell } from '../../../components/PageShell';
import { BudgetTabs } from '../../../components/BudgetTabs';
import { DraftNav } from '../../../components/DraftNav';
import { NoBreakdown, type BreakdownGap } from '../../../components/NoBreakdown';
import { BudgetingPage, type Variance } from '../../../components/BudgetingPage';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { Draft } from '../../../components/DraftPicker';

export const dynamic = 'force-dynamic';

interface Loaded {
  variance: Variance | null;
  drafts: Draft[];
  currentId: string | null;
  filename: string | null;
  /** Null when it loaded. Otherwise WHICH gap — a failure is not an absence. */
  gap: BreakdownGap | null;
  detail: string | null;
}

async function load(wanted: string | undefined): Promise<Loaded> {
  const empty: Loaded = {
    variance: null, drafts: [], currentId: null, filename: null,
    gap: 'no-scripts', detail: null,
  };
  const session = await readSession();
  if (session === null) return empty;

  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(
      session, `/v1/projects/${session.projectId}/scripts`,
    );
    // A FAILED LIST IS NOT AN EMPTY PROJECT. lib/proxy.ts says why at length.
    if (!listed.ok) return { ...empty, gap: 'failed', detail: 'The draft list could not be read.' };

    const drafts = listed.body.scripts ?? [];
    if (drafts.length === 0) return { ...empty, drafts, gap: 'no-scripts' };

    const current = drafts.find((d) => d.id === wanted) ?? drafts[0];
    if (current === undefined) return { ...empty, drafts, gap: 'no-scripts' };

    const got = await apiFetch<Variance>(session, `/v1/scripts/${current.id}/variance`);
    if (!got.ok) {
      /*
       * 404 means this draft has no breakdown — a real, actionable state, and
       * the other drafts may well have one. Anything else is a FAILED REQUEST,
       * and rendering it as "nothing here yet" is how a 500 from a missing
       * migration read as "your scripts are gone".
       */
      return {
        variance: null,
        drafts,
        currentId: current.id,
        filename: current.filename ?? null,
        gap: got.status === 404 ? 'draft-not-analysed' : 'failed',
        detail: got.status === 404 ? null : `The variance request returned ${got.status}.`,
      };
    }

    return {
      variance: got.body,
      drafts,
      currentId: current.id,
      filename: current.filename ?? null,
      gap: null,
      detail: null,
    };
  } catch (error) {
    return {
      ...empty,
      gap: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

export default async function Budgeting(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { variance, drafts, currentId, filename, gap, detail } = await load(wanted);

  return (
    <PageShell
      active="budget"
      title={<>Budget <em>vs Actual</em></>}
      action={session === null ? undefined : (
        <a className="button button--ghost" href="/costume" data-testid="budget-open-rates">
          Enter rates on Costume Workspace
        </a>
      )}
      crumb={<>{/* The crumb must not contradict the panel below it: `drafts` is
                empty both when there are none and when the read FAILED. */}
            {filename
              ?? (session === null ? 'Not signed in'
                : gap === 'failed' ? 'Could not be read'
                  : drafts.length === 0 ? 'No script yet'
                    : `${drafts.length} script${drafts.length === 1 ? '' : 's'} in this project`)}</>}
    >
      <BudgetTabs active="actuals" scriptId={currentId} />
      {session === null ? <NoSession /> : null}

      {drafts.length > 0 ? <DraftNav drafts={drafts} currentId={currentId} /> : null}

      {gap !== null && session !== null ? (
        <NoBreakdown gap={gap} draftCount={drafts.length} detail={detail} />
      ) : null}

      {variance !== null ? <BudgetingPage variance={variance} /> : null}
    </PageShell>
  );
}
