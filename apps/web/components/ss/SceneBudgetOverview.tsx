'use client';

/**
 * SIR'S BUDGET OVERVIEW, UNDER THE SCENE — at every width (his ss-01, ss-08).
 * It used to be a card in the right-hand column, which appears beside the
 * studio only from 1700px; below that it landed after the dock, where sir
 * never saw it.
 *
 * ── THE DONUT: AS FAR AS REAL DATA ALLOWS ──
 *
 * His four modes are Characters, Scenes, Changes and Garments. Three are drawn,
 * from each costume's figure in the budget plan (its planned lines, else the
 * rate card's figure — the plan's own precedence):
 *
 *   Characters   every costume a character wears, summed
 *   Costumes     each costume (his "Changes": one costume per change)
 *   Scenes       each scene's share by the stated rule — a costume's figure
 *                spread evenly over the scenes it is worn in. A rule, not a
 *                quote, and the screen says so (the client asked to see money
 *                per scene; Parked item 10 said a scene has no cost of its own,
 *                and both are true — hence the label).
 *
 * "Garments" is not drawn: nothing prices a garment. Costumes with no figure
 * are left out of the chart and COUNTED beside it, never drawn as zero; a
 * figure from the example rate card says "EXAMPLE RATES".
 *
 * ── THE PLAN'S OWN BULLET, UNCHANGED ──
 *
 * What was paid against the costume budget, read through the plan's route and
 * drawn with the Budgeting overview's own bullet, in its words, so the two
 * screens cannot disagree. No script, no plan, no allocation and a failed read
 * each say so; none of them is drawn as a zero.
 */
import Link from 'next/link';
import { useState } from 'react';

import { Bullet } from '../BudgetOverview';
import { money as planMoney, type PlanView } from '../../lib/budget-plan';
import { money } from '../../lib/money';
import { SHARE_RULE, type Breakdown, type BudgetMode } from '../../lib/scene-workspace';
import type { Read } from './useWorkspaceData';

const MODES: readonly { key: BudgetMode; label: string; centre: string }[] = [
  { key: 'characters', label: 'Characters', centre: 'by character' },
  { key: 'costumes', label: 'Costumes', centre: 'by costume' },
  { key: 'scenes', label: 'Scenes', centre: 'by scene, by rule' },
];

type BudgetState = 'no-script' | 'loading' | 'unreadable' | 'no-plan' | 'no-allocation' | 'figures';

function stateOf(scriptId: string | null, plan: Read<PlanView>): BudgetState {
  if (scriptId === null) return 'no-script';
  if (plan.state === 'loading') return 'loading';
  if (plan.state === 'failed') return 'unreadable';
  if (plan.body.totals.currency === null) return 'no-plan';
  return plan.body.totals.allocatedMinor === null ? 'no-allocation' : 'figures';
}

function PlanBody({ scriptId, plan, state }: { scriptId: string | null; plan: Read<PlanView>; state: BudgetState }): React.ReactElement {
  if (scriptId === null || state === 'no-script') return <p className="sstudio-side__line">A budget plan starts from a script.</p>;
  if (plan.state === 'loading') return <p className="sstudio-side__line" role="status">Reading the budget…</p>;
  if (plan.state === 'failed') {
    return <p className="sstudio-side__line is-error" role="alert" data-testid="sstudio-budget-unreadable">The budget could not be read. Reload to try again.</p>;
  }
  const href = `/budget/plan?script=${encodeURIComponent(scriptId)}`;
  const { totals, invoiced } = plan.body;
  if (totals.currency === null) {
    return (
      <>
        <p className="sstudio-side__line">No budget plan yet.</p>
        <Link className="sstudio-side__go" href={href} data-testid="sstudio-budget-open">Make a budget plan →</Link>
      </>
    );
  }
  if (totals.allocatedMinor === null) {
    return (
      <>
        <p className="sstudio-side__figure"><span>Paid so far</span> <b data-testid="sstudio-budget-paid">{planMoney(invoiced.minor, totals.currency)}</b></p>
        <p className="sstudio-side__line">No costume budget allocated yet.</p>
        <Link className="sstudio-side__go" href={href} data-testid="sstudio-budget-open">Set the costume budget →</Link>
      </>
    );
  }
  return (
    <>
      <Bullet label="Paid so far" value={invoiced.minor} of={totals.allocatedMinor} currency={totals.currency} testid="sstudio-budget-bullet" />
      <Link className="sstudio-side__go" href={href} data-testid="sstudio-budget-open">Open the budget plan →</Link>
    </>
  );
}

export function SceneBudgetOverview({ scriptId, filename, plan, breakdownFor, approved }: {
  scriptId: string | null;
  filename: string | null;
  plan: Read<PlanView>;
  /** The chart for a mode; null while the costumes it is drawn from are read, or when they could not be. */
  breakdownFor: (mode: BudgetMode) => Breakdown | null;
  /** What the approved scenes carry by the share rule, and how many are approved. */
  approved: { scenes: number; minor: number; atLeast: boolean; currency: string | null } | null;
}): React.ReactElement {
  const [mode, setMode] = useState<BudgetMode>('characters');
  const state = stateOf(scriptId, plan);
  const chart = breakdownFor(mode);
  const centre = MODES.find((m) => m.key === mode)?.centre ?? '';
  /* A slice exists only for a costume with a figure, and a figure only in the plan's currency. */
  const chartCurrency = chart?.currency ?? '';
  let at = 0;
  const stops = chart === null || chart.totalMinor === 0 ? [] : chart.slices.map((s, i) => {
    const from = at;
    at += (s.minor / chart.totalMinor) * 100;
    return `var(--sstudio-c${i % 6}) ${from}% ${at}%`;
  });
  return (
    <section className="sstudio-bo ss-card" aria-labelledby="sstudio-budget-title"
      data-testid="sstudio-budget" data-script={scriptId ?? ''} data-state={state}>
      <div className="sstudio-bo__head">
        <h2 id="sstudio-budget-title">Budget overview</h2>
        <div className="sstudio-bo__modes" role="group" aria-label="Show the money">
          {MODES.map((m) => (
            <button key={m.key} type="button" aria-pressed={mode === m.key} className={mode === m.key ? 'is-on' : undefined}
              data-testid="bo-mode" data-mode={m.key} onClick={() => setMode(m.key)}>{m.label}</button>
          ))}
        </div>
      </div>
      {/* A plan is one script's, and each draft has its own: named, as the overview's card names it. */}
      {scriptId === null ? null : <p className="sstudio-side__sub" data-testid="sstudio-budget-for">Plan for {filename ?? 'this script'}</p>}
      <div className="sstudio-bo__grid">
        <div className="sstudio-bo__chart" data-testid="bo-chart" data-mode={mode}>
          {chart === null ? (
            <p className="sstudio-side__line" role="status">{plan.state === 'failed' ? 'The costumes could not be priced: the plan was not read.' : 'Reading the costumes…'}</p>
          ) : chart.slices.length === 0 ? (
            <p className="sstudio-side__line" data-testid="bo-empty">
              No costume has a figure yet{chart.unpriced > 0 ? ` (${chart.unpriced} not priced)` : ''}. Plan lines or a rate card give them one.
            </p>
          ) : (
            <>
              <div className="sstudio-bo__donut" style={{ background: `conic-gradient(${stops.join(', ')})` }}
                role="img" aria-label={`${chart.slices.map((s) => `${s.label} ${money(s.minor, chartCurrency)}`).join(', ')}`}>
                <div className="sstudio-bo__hole">
                  <b data-testid="bo-total">{chart.unpriced > 0 ? '≥ ' : ''}{money(chart.totalMinor, chartCurrency)}</b>
                  <span>{centre}</span>
                </div>
              </div>
              <ul className="sstudio-bo__legend">
                {chart.slices.map((s, i) => (
                  <li key={s.key} data-testid="bo-slice" data-key={s.key}>
                    <i className={`sstudio-bo__sw is-c${i % 6}`} aria-hidden="true" />
                    <span>{s.label}</span>
                    <b>{money(s.minor, chartCurrency)}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          {chart === null ? null : (
            <p className="sstudio-bo__note" data-testid="bo-note">
              {mode === 'scenes' ? `Each costume's figure ${SHARE_RULE}. ` : ''}
              {chart.unpriced > 0 ? `${chart.unpriced} costume${chart.unpriced === 1 ? ' has' : 's have'} no figure and ${chart.unpriced === 1 ? 'is' : 'are'} left out, so the total can only grow. ` : ''}
              {chart.example ? 'Some figures are EXAMPLE RATES — not this production’s.' : ''}
            </p>
          )}
        </div>
        <div className="sstudio-bo__plan">
          <PlanBody scriptId={scriptId} plan={plan} state={state} />
          {approved !== null && approved.currency !== null && approved.scenes > 0 ? (
            <p className="sstudio-side__line" data-testid="bo-approved">
              {approved.scenes === 1 ? 'The 1 approved scene carries' : `The ${approved.scenes} approved scenes carry`}
              {' '}{approved.atLeast ? '≥' : '≈'} {money(approved.minor, approved.currency)} by the same rule
              {approved.atLeast ? ' — some costumes in them are not priced, so this can only grow' : ''}.
            </p>
          ) : null}
          {/* The wardrobe's own page: costumes, rates and the money. A link rather than a second copy of it. */}
          <a className="sstudio-side__go" href={scriptId === null ? '/costume' : `/costume?script=${encodeURIComponent(scriptId)}`} data-testid="to-costume">
            Costumes, rates and the budget →
          </a>
        </div>
      </div>
    </section>
  );
}
