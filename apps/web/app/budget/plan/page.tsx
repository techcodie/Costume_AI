/**
 * Budgeting — the Plan tab: the prototype's Budget Calculator, on real costumes.
 *
 * A designer plans the wardrobe line by line — materials, tailoring, sourcing,
 * overhead, quantity × rate — with wastage, contingency and GST on top, against
 * the producer's allocated budget. Every costume nobody has planned yet keeps
 * the rate card's figure, so the projection covers the whole wardrobe from day
 * one and gets sharper as costumes are planned.
 *
 * A COSTUME, NOT A SCENE: a costume is made once and worn across scenes, so the
 * plan is per costume. A scene-by-scene budget counts the same coat in every
 * scene it appears in.
 *
 * Server component: read the session, ask the REAL API, hand the result to a
 * client component. What was actually invoiced is the second tab, unchanged.
 */
import { BudgetPlan } from '../../../components/BudgetPlan';
import { BudgetTabs } from '../../../components/BudgetTabs';
import { DraftNav } from '../../../components/DraftNav';
import { NoBreakdown, type BreakdownGap } from '../../../components/NoBreakdown';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import type { Draft } from '../../../components/DraftPicker';
import type { PlanView } from '../../../lib/budget-plan';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Loaded {
  plan: PlanView | null;
  vendors: string[];
  drafts: Draft[];
  currentId: string | null;
  filename: string | null;
  /** Null when it loaded. Otherwise WHICH gap — a failure is not an absence. */
  gap: BreakdownGap | null;
  detail: string | null;
}

async function load(wanted: string | undefined): Promise<Loaded> {
  const empty: Loaded = {
    plan: null, vendors: [], drafts: [], currentId: null, filename: null, gap: 'no-scripts', detail: null,
  };
  const session = await readSession();
  if (session === null) return empty;

  try {
    const listed = await apiFetch<{ scripts: Draft[] }>(session, `/v1/projects/${session.projectId}/scripts`);
    // A FAILED LIST IS NOT AN EMPTY PROJECT. lib/proxy.ts says why at length.
    if (!listed.ok) return { ...empty, gap: 'failed', detail: 'The draft list could not be read.' };
    const drafts = listed.body.scripts ?? [];
    if (drafts.length === 0) return { ...empty, drafts, gap: 'no-scripts' };
    const current = drafts.find((d) => d.id === wanted) ?? drafts[0];
    if (current === undefined) return { ...empty, drafts, gap: 'no-scripts' };

    const [got, vendors] = await Promise.all([
      apiFetch<PlanView>(session, `/v1/scripts/${current.id}/budget-plan?projectId=${session.projectId}`),
      apiFetch<{ vendors: { name: string; retiredAt: string | null }[] }>(session, '/v1/vendors'),
    ]);
    if (!got.ok) {
      return {
        ...empty,
        drafts,
        currentId: current.id,
        filename: current.filename ?? null,
        gap: got.status === 404 ? 'draft-not-analysed' : 'failed',
        detail: got.status === 404 ? null : `The budget plan request returned ${got.status}.`,
      };
    }
    return {
      plan: got.body,
      // Suggestions only: a supplier is free text, and a failed read costs the hints.
      vendors: vendors.ok
        ? vendors.body.vendors.filter((v) => v.retiredAt === null).map((v) => v.name)
        : [],
      drafts,
      currentId: current.id,
      filename: current.filename ?? null,
      gap: null,
      detail: null,
    };
  } catch (error) {
    return { ...empty, gap: 'failed', detail: error instanceof Error ? error.message : String(error) };
  }
}

export default async function BudgetPlanPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
): Promise<React.ReactElement> {
  const session = await readSession();
  const params = await searchParams;
  const wanted = typeof params['script'] === 'string' ? params['script'] : undefined;
  const { plan, vendors, drafts, currentId, filename, gap, detail } = await load(wanted);

  return (
    <PageShell
      active="budget"
      title={<>Costume <em>Budget</em></>}
      action={session === null ? undefined : (
        <a className="button button--ghost" href="/costume" data-testid="budget-open-rates">
          Enter rates on Costume Workspace
        </a>
      )}
      crumb={<>{filename
        ?? (session === null ? 'Not signed in'
          : gap === 'failed' ? 'Could not be read'
            : drafts.length === 0 ? 'No script yet'
              : `${drafts.length} script${drafts.length === 1 ? '' : 's'} in this project`)}</>}
    >
      <BudgetTabs active="plan" scriptId={currentId} />
      {session === null ? <NoSession /> : null}
      {drafts.length > 0 ? <DraftNav drafts={drafts} currentId={currentId} /> : null}
      {gap !== null && session !== null ? (
        <NoBreakdown gap={gap} draftCount={drafts.length} detail={detail} />
      ) : null}
      {plan !== null && currentId !== null ? (
        <BudgetPlan key={currentId} initial={plan} scriptId={currentId} vendors={vendors} />
      ) : null}
    </PageShell>
  );
}
