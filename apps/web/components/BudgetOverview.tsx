/**
 * THE BUDGETING OVERVIEW — preview36's `renderBA` (15868–15880): a row of
 * headline totals, spend against allocation, spend by production, and a card
 * per production with an "over budget" badge.
 *
 * ── EVERY FIGURE IS THE API'S ──
 *
 * `GET /v1/budget/overview` reads each production once — its current draft's
 * plan, through the plan page's own code, and what was paid on every one of
 * its drafts — and adds the totals up; this file formats and draws. Totals are
 * per currency, and a total made from fewer productions than there are says so.
 *
 * ── ONE PRODUCTION, ONE CARD ──
 *
 * A production keeps every draft uploaded to it, and its allocation is the
 * production's, so it gets one card, one column and one table row. Its paid
 * figure sums every draft's invoices, and wherever that figure is drawn — the
 * card's bar, its figures, the column, the table — it says "across N drafts"
 * when there is more than one. With several drafts the card names the current
 * one: the plan its other figures are from, and the one "Open budget" opens.
 *
 * ── WHAT THE DESIGN SHOWS THAT IS DRAWN DIFFERENTLY, AND WHY ──
 *
 *   - "Committed" has no source: nothing records money committed apart from the
 *     plan. The tiles show the plan's Projected in its place.
 *   - "Spend vs allocation by category": invoices carry no category and the
 *     plan allocates one total, not one per category. So the panel sets what
 *     was paid against the allocation, and shows the plan's lines by category
 *     as plain bars — with no track, because a track would claim a per-category
 *     allocation that does not exist.
 *
 * Charts are inline SVG and server-rendered; each mark carries a <title> (its
 * tooltip and accessible name) and the table under "Every production" is the
 * twin.
 */
import Link from 'next/link';
import { Fragment } from 'react';

import { CATEGORY_LABEL, money, type Category } from '../lib/budget-plan';
import { hrefFor } from '../lib/entities';
import { approx } from '../lib/money';
import { SwitchAndOpen } from './ProjectBannerDetails';
import { Tally } from './Tally';

export type PlanState = 'over' | 'on-track' | 'no-allocation' | 'incomplete' | 'no-plan' | 'unreadable';
/** A production's current draft's plan; `paidMinor` and `invoices` are across all of the production's drafts. */
export interface OverviewPlan {
  scriptId: string; filename: string | null; currency: string | null;
  allocatedMinor: number | null; projectedMinor: number | null; remainingMinor: number | null;
  paidMinor: number; invoices: number; byCategory: Record<Category, number> | null; state: PlanState;
}
export interface OverviewProduction { id: string; title: string; house: string | null; drafts: number; plan: OverviewPlan | null }
export interface OverviewTotal {
  currency: string; productions: number; allocatedMinor: number; allocatedFrom: number; projectedMinor: number; projectedFrom: number;
  remainingMinor: number; remainingFrom: number; paidMinor: number; paidAgainstAllocationMinor: number; over: number;
  byCategory: Record<Category, number>;
}
export interface Overview { productions: OverviewProduction[]; totals: OverviewTotal[]; unreadable: number }

const CATEGORIES: readonly Category[] = ['material', 'tailoring', 'sourcing', 'overhead'];

const STATE_LABEL: Record<PlanState | 'no-script', string> = {
  over: 'Over budget', 'on-track': 'On track', 'no-allocation': 'No allocation set', incomplete: 'Projection incomplete',
  'no-plan': 'No plan yet', unreadable: 'Could not be read', 'no-script': 'No script yet',
};

const productionsWord = (n: number): string => (n === 1 ? 'production' : 'productions');

/** "from 3 productions", or "from 2 of 3 productions" when the total leaves some out. */
const fromProductions = (n: number, of: number): string => (n === of ? `from ${of} ${productionsWord(of)}` : `from ${n} of ${of} productions`);

/** "across 3 drafts" when a production's paid figure sums more than one draft's invoices; null for one. */
const acrossDrafts = (p: OverviewProduction): string | null => (p.drafts > 1 ? `across ${p.drafts} drafts` : null);

/* ── the headline totals (the design's KPI row) ─────────────────────────── */

export function OverviewTiles({ o }: { o: Overview }): React.ReactElement {
  const planned = o.productions.filter((p) => p.plan !== null && p.plan.currency !== null).length;
  const tag = (c: string): string => (o.totals.length > 1 ? ` · ${c}` : '');
  return (
    <dl className="dhome__tiles ledger-tiles" data-testid="budget-tiles">
      <div className="dhome__tile">
        {/* preview36's label (its `u-stats.five`); the notes under the figures keep saying productions. */}
        <dt>Projects</dt>
        <dd data-testid="budget-tile-productions"><Tally value={o.productions.length} /></dd>
        <dd className="dhome__tile-note">{planned} with a budget plan</dd>
      </div>
      {o.totals.map((t) => (
        <Fragment key={t.currency}>
          <div className="dhome__tile" data-currency={t.currency}>
            <dt>Allocated{tag(t.currency)}</dt>
            <dd data-testid={`budget-tile-allocated-${t.currency}`}>{t.allocatedFrom === 0 ? 'Not set' : <Tally value={money(t.allocatedMinor, t.currency)} />}</dd>
            <dd className="dhome__tile-note">{t.allocatedFrom === 0 ? 'No production has an allocated budget' : fromProductions(t.allocatedFrom, t.productions)}</dd>
          </div>
          <div className="dhome__tile" data-currency={t.currency}>
            <dt>Paid so far{tag(t.currency)}</dt>
            <dd data-testid={`budget-tile-paid-${t.currency}`}><Tally value={money(t.paidMinor, t.currency)} /></dd>
            <dd className="dhome__tile-note">invoices recorded on every draft</dd>
          </div>
          <div className="dhome__tile" data-currency={t.currency}>
            <dt>Projected{tag(t.currency)}</dt>
            <dd data-testid={`budget-tile-projected-${t.currency}`}>{t.projectedFrom === 0 ? 'Cannot project yet' : <Tally value={money(t.projectedMinor, t.currency)} />}</dd>
            <dd className="dhome__tile-note">{t.projectedFrom === 0 ? 'No production can project yet' : fromProductions(t.projectedFrom, t.productions)}</dd>
          </div>
          <div className="dhome__tile" data-currency={t.currency}>
            <dt>{t.remainingFrom > 0 && t.remainingMinor < 0 ? 'Over budget by' : 'Remaining'}{tag(t.currency)}</dt>
            <dd data-testid={`budget-tile-remaining-${t.currency}`}>{t.remainingFrom === 0 ? 'Not known yet' : <Tally value={money(Math.abs(t.remainingMinor), t.currency)} />}</dd>
            <dd className="dhome__tile-note">{t.remainingFrom === 0 ? 'Needs an allocation and a projection' : fromProductions(t.remainingFrom, t.productions)}</dd>
          </div>
        </Fragment>
      ))}
    </dl>
  );
}

/* ── a bullet: paid against an allocation ───────────────────────────────── */

/* Exported for Scene Studio's right column (preview36 completion), which draws the same figure. */
export function Bullet({ label, value, of, currency, testid }: { label: string; value: number; of: number; currency: string; testid: string }): React.ReactElement {
  const over = value > of;
  const pct = of > 0 ? Math.min(100, (value / of) * 100) : value > 0 ? 100 : 0;
  return (
    <div className="ledger-bullet" data-testid={testid} data-state={over ? 'over' : 'within'}>
      <p className="ledger-bullet__head">
        <span>{label}</span>
        <span><b>{money(value, currency)}</b> of {money(of, currency)} allocated</span>
      </p>
      <svg className="ledger-bullet__svg" width="100%" height="10" role="img">
        <title>{`${label}: ${money(value, currency)} of ${money(of, currency)} allocated`}</title>
        <rect className="ledger-bullet__track" x="0" y="1" width="100%" height="8" rx="4" />
        {pct > 0 ? <rect className={`ledger-bullet__bar${over ? ' is-over' : ''}`} x="0" y="1" width={`${pct}%`} height="8" rx="4" /> : null}
      </svg>
      <p className={`ledger-bullet__note${over ? ' is-over' : ''}`}>
        {over ? `⚠ Over by ${money(value - of, currency)}` : `${Math.round(pct)}% of the allocation`}
      </p>
    </div>
  );
}

/* ── the plan's lines by category: plain bars, no allocation track ──────── */

function CategoryBars({ byCategory, currency, testid }: { byCategory: Record<Category, number>; currency: string; testid: string }): React.ReactElement {
  const max = Math.max(0, ...CATEGORIES.map((c) => byCategory[c]));
  if (max === 0) return <p className="tprof__muted" data-testid={`${testid}-empty`}>Nothing planned line by line yet.</p>;
  return (
    <ul className="ledger-bars" data-testid={testid}>
      {CATEGORIES.map((c) => (
        <li key={c} className="ledger-bars__row" data-category={c}>
          <span className="ledger-bars__label">{CATEGORY_LABEL[c]}</span>
          <svg className="ledger-bars__svg" width="100%" height="10" role="img">
            <title>{`${CATEGORY_LABEL[c]}: ${money(byCategory[c], currency)} planned`}</title>
            {byCategory[c] > 0 ? <rect className="ledger-bars__bar" x="0" y="1" width={`${(100 * byCategory[c]) / max}%`} height="8" rx="4" /> : null}
          </svg>
          <span className="ledger-bars__value" data-testid={`${testid}-${c}`}>{money(byCategory[c], currency)}</span>
        </li>
      ))}
    </ul>
  );
}

export function AgainstAllocation({ o }: { o: Overview }): React.ReactElement {
  if (o.totals.length === 0) {
    return <p className="tprof__muted" data-testid="budget-against-empty">No production has a budget plan with figures yet.</p>;
  }
  return (
    <>
      {o.totals.map((t) => (
        <div key={t.currency} className="ledger-against" data-currency={t.currency}>
          {o.totals.length > 1 ? <p className="dhome__label">{t.currency}</p> : null}
          {t.allocatedFrom === 0
            ? <p className="tprof__muted" data-testid={`budget-against-${t.currency}-none`}>No production has an allocated budget, so there is nothing to set the money against.</p>
            : <Bullet label={t.allocatedFrom === t.productions ? 'Paid so far' : `Paid so far, on the ${t.allocatedFrom} ${productionsWord(t.allocatedFrom)} with a budget`}
                value={t.paidAgainstAllocationMinor} of={t.allocatedMinor} currency={t.currency} testid={`budget-against-${t.currency}`} />}
          <h4 className="ledger-sub">Planned, by category</h4>
          <CategoryBars byCategory={t.byCategory} currency={t.currency} testid={`budget-categories-${t.currency}`} />
        </div>
      ))}
      <p className="ledger-note">Invoices are not split by category; the split is of each production&rsquo;s current plan.</p>
    </>
  );
}

/* ── paid so far, by production: columns ────────────────────────────────── */

const SLOT = 76;
const BAR = 24;
const TOP = 22;
const PLOT = 120;
const AXIS = 30;

/** A column with a 4px rounded top and a square foot on the baseline. */
function column(x: number, top: number, h: number): string {
  const r = Math.min(4, h);
  return `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + BAR - r} Q${x + BAR},${top} ${x + BAR},${top + r} V${top + h} Z`;
}

/** The design's short label: the title's first two words, cut to fit a column. */
function shortLabel(title: string): string {
  const two = title.split(/\s+/).slice(0, 2).join(' ');
  return two.length <= 12 ? two : `${two.slice(0, 11)}…`;
}

export function PaidByProduction({ o }: { o: Overview }): React.ReactElement {
  if (o.totals.length === 0) {
    return <p className="tprof__muted" data-testid="budget-columns-empty">Nothing to chart until a production has a budget plan.</p>;
  }
  return (
    <>
      {o.totals.map((t) => {
        // One column per production whose plan is in this currency.
        const rows = o.productions.flatMap((p) => (p.plan !== null && p.plan.currency === t.currency ? [{ p, x: p.plan }] : []));
        const max = Math.max(0, ...rows.map((r) => r.x.paidMinor));
        const width = Math.max(rows.length * SLOT, 2 * SLOT);
        return (
          <div key={t.currency} className="ledger-cols" data-currency={t.currency}>
            {o.totals.length > 1 ? <p className="dhome__label">{t.currency}</p> : null}
            {max === 0 ? <p className="tprof__muted" data-testid={`budget-columns-${t.currency}-none`}>Nothing paid yet against these plans.</p> : (
              <div className="ledger-cols__scroll">
                <svg className="ledger-cols__svg" width={width} height={TOP + PLOT + AXIS} data-testid={`budget-columns-${t.currency}`}>
                  <line className="ledger-cols__base" x1="0" x2={width} y1={TOP + PLOT} y2={TOP + PLOT} />
                  {rows.map(({ p, x }, i) => {
                    const h = (x.paidMinor / max) * PLOT;
                    const left = i * SLOT + (SLOT - BAR) / 2;
                    const across = acrossDrafts(p);
                    return (
                      <g key={p.id} className="ledger-cols__col" tabIndex={0} role="img" data-project={p.id}>
                        <title>{`${p.title}: ${money(x.paidMinor, t.currency)} paid${across === null ? '' : ` ${across}`}${x.allocatedMinor === null ? '' : `, of ${money(x.allocatedMinor, t.currency)} allocated`}`}</title>
                        {h > 0 ? <path className={`ledger-cols__bar${x.state === 'over' ? ' is-over' : ''}`} d={column(left, TOP + PLOT - h, h)} /> : null}
                        <text className="ledger-cols__value" x={left + BAR / 2} y={TOP + PLOT - h - 6} textAnchor="middle">{approx(x.paidMinor, t.currency)}</text>
                        <text className="ledger-cols__label" x={i * SLOT + SLOT / 2} y={TOP + PLOT + 18} textAnchor="middle">{shortLabel(p.title)}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

/* ── the production cards ───────────────────────────────────────────────── */

function Figures({ plan, across }: { plan: OverviewPlan; across: string | null }): React.ReactElement | null {
  const c = plan.currency;
  if (c === null) return null;
  const over = plan.remainingMinor !== null && plan.remainingMinor < 0;
  return (
    <dl className="ledger-card__figures">
      <div><dt>Allocated</dt><dd>{plan.allocatedMinor === null ? 'Not set' : money(plan.allocatedMinor, c)}</dd></div>
      <div><dt>Projected</dt><dd>{plan.projectedMinor === null ? 'Cannot project yet' : money(plan.projectedMinor, c)}</dd></div>
      <div><dt>{over ? 'Over budget by' : 'Remaining'}</dt><dd>{plan.remainingMinor === null ? 'Not known yet' : money(Math.abs(plan.remainingMinor), c)}</dd></div>
      <div><dt>{across === null ? 'Paid so far' : `Paid so far, ${across}`}</dt><dd>{money(plan.paidMinor, c)}</dd></div>
    </dl>
  );
}

function Card({ p, current }: { p: OverviewProduction; current: string | null }): React.ReactElement {
  const plan = p.plan;
  const state = plan === null ? 'no-script' : plan.state;
  const across = acrossDrafts(p);
  // With several drafts, the card names the current one: its plan is what the figures are from, and what "Open budget" opens.
  const sub = [p.house, across !== null && plan !== null ? plan.filename : null].filter((x): x is string => x !== null && x !== '').join(' · ');
  return (
    <li className="ledger-card" data-testid="budget-card" data-project={p.id} data-plan={plan?.scriptId ?? ''} data-drafts={p.drafts} data-state={state}>
      <span className={`ledger-badge${state === 'over' ? ' is-over' : state === 'on-track' ? ' is-good' : ''}`} data-testid="budget-card-state">
        {state === 'over' ? '⚠ ' : ''}{STATE_LABEL[state]}
      </span>
      <h4 className="ledger-card__title ledger-card__title--clamp" title={p.title}>{p.title}</h4>
      {sub === '' ? null : <p className="ledger-card__sub">{sub}</p>}
      {plan !== null && plan.currency !== null && plan.allocatedMinor !== null
        ? <Bullet label={across === null ? 'Paid so far' : `Paid so far, ${across}`} value={plan.paidMinor} of={plan.allocatedMinor} currency={plan.currency} testid={`budget-card-bullet-${p.id}`} />
        : null}
      {plan === null ? <p className="ledger-card__line">A budget plan starts from a script.</p>
        : plan.state === 'unreadable' ? <p className="ledger-card__line">Its plan could not be read.</p>
        : plan.currency === null ? <p className="ledger-card__line">Set up the plan on its Budget page.</p>
        : <Figures plan={plan} across={across} />}
      <div className="ledger-card__go">
        {plan === null
          ? <Link className="button button--ghost button--sm" href={hrefFor('production', p.id)} data-testid={`budget-card-production-${p.id}`}>Open production</Link>
          : <SwitchAndOpen tone="ghost" projectId={p.id} current={p.id === current} href={`/budget/plan?script=${encodeURIComponent(plan.scriptId)}`}
              label="Open budget" testid={`budget-card-open-${p.id}`} />}
      </div>
    </li>
  );
}

export function ProductionCards({ o, current }: { o: Overview; current: string | null }): React.ReactElement {
  if (o.productions.length === 0) return <p className="tprof__muted" data-testid="budget-cards-empty">No productions yet.</p>;
  return (
    <ul className="ledger-cards" data-testid="budget-cards">
      {o.productions.map((p) => <Card key={p.id} p={p} current={current} />)}
    </ul>
  );
}

/* ── the table twin ─────────────────────────────────────────────────────── */

export function PlansTable({ o }: { o: Overview }): React.ReactElement {
  const fig = (v: number | null, c: string | null): string => (v === null || c === null ? 'Not known' : money(v, c));
  return (
    <details className="ledger-table" data-testid="budget-table">
      <summary>Every production, as a table</summary>
      <div className="phx__table-wrap">
        <table className="phx__table">
          <thead><tr><th scope="col">Production</th><th scope="col">Allocated</th><th scope="col">Projected</th><th scope="col">Paid so far</th><th scope="col">Remaining</th></tr></thead>
          <tbody>
            {o.productions.map((p) => {
              const x = p.plan;
              const across = acrossDrafts(p);
              if (x === null) {
                return <tr key={p.id} data-testid="budget-row" data-project={p.id}><td>{p.title}</td><td colSpan={4} className="tprof__muted">No script yet</td></tr>;
              }
              return (
                <tr key={p.id} data-testid="budget-row" data-project={p.id} data-plan={x.scriptId}>
                  <td>{p.title}{x.filename === null || across === null ? null : <span className="tprof__muted"> · {x.filename}</span>}</td>
                  {x.currency === null
                    ? <td colSpan={4} className="tprof__muted">{x.state === 'unreadable' ? 'Could not be read' : 'No plan yet'}</td>
                    : <>
                        <td>{fig(x.allocatedMinor, x.currency)}</td>
                        <td>{fig(x.projectedMinor, x.currency)}</td>
                        <td>{money(x.paidMinor, x.currency)}{across === null ? null : <span className="tprof__muted"> {across}</span>}</td>
                        <td>{fig(x.remainingMinor, x.currency)}</td>
                      </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
