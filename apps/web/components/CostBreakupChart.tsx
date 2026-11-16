/**
 * WHERE THE MONEY GOES — the workshop's saved cost sheet, drawn: its cost
 * against the designer's budget, and the cost split by head across every style.
 *
 * Drawn from what the server returned for the last save — the same figures as
 * the tiles above it — so the picture and the numbers cannot disagree. A head
 * nobody typed a figure into is neither drawn nor listed. The shares are whole
 * percentages that add up to 100 (largest remainder), because a reader adds
 * them up; the amounts beside them are exact.
 */
import { COST_HEADS, type CostHead, type Costing } from '../lib/desk';
import { money } from '../lib/money';

/** Whole-number shares of `total` that sum to exactly 100: floor each, then hand the rest to the largest remainders. */
export function wholeShares(parts: readonly number[], total: number): number[] {
  if (total <= 0) return parts.map(() => 0);
  const raw = parts.map((p) => (p / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - Math.floor(r) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors;
}

export function CostBreakupChart({ costing, currency }: { costing: Costing; currency: string }): React.ReactElement | null {
  const total = costing.kpis.yourCostMinor;
  const heads = COST_HEADS
    .map(([h, name]): { h: CostHead; name: string; minor: number } => ({ h, name, minor: costing.lines.reduce((n, l) => n + (l.heads[h] ?? 0), 0) }))
    .filter((x) => x.minor > 0)
    .sort((a, b) => b.minor - a.minor || a.h.localeCompare(b.h));
  if (total <= 0 || heads.length === 0) return null;
  const shares = wholeShares(heads.map((x) => x.minor), total);
  const budget = costing.kpis.designerBudget;
  const used = budget === null || budget.minor <= 0 ? null : total / budget.minor;
  return (
    <section className="tsend dcost" data-testid="cost-chart">
      <div className="tsend__head">
        <h4 className="tsend__title">Where the money goes <span className="tsend__hint">· as last saved</span></h4>
      </div>
      {used === null || budget === null ? null : (
        <div className={`dcost__meter${used > 1 ? ' is-over' : ''}`} data-testid="cost-meter" data-over={used > 1 ? 'true' : 'false'}>
          <div className="dcost__track" aria-hidden="true"><span className="dcost__fill" style={{ width: `${Math.min(used, 1) * 100}%` }} /></div>
          <p data-testid="cost-meter-text">
            {used > 1
              ? `Over the designer’s budget by ${money(total - budget.minor, currency)}`
              : `${Math.round(used * 100)}% of the designer’s budget · ${money(budget.minor - total, currency)} left as margin`}
          </p>
        </div>
      )}
      <div className="dcost__bar" aria-hidden="true">
        {heads.map((x) => <span key={x.h} className={`dcost__seg is-${x.h}`} style={{ flexGrow: x.minor }} />)}
      </div>
      <ul className="dcost__legend" data-testid="cost-legend">
        {heads.map((x, i) => (
          <li key={x.h} data-testid="cost-legend-row" data-head={x.h}>
            <span className={`dcost__swatch is-${x.h}`} aria-hidden="true" />
            <b>{x.name}</b>
            <span className="tsend__mono" data-testid="cost-legend-amount">{money(x.minor, currency)}</span>
            <small data-testid="cost-legend-share">{shares[i] ?? 0}%</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
