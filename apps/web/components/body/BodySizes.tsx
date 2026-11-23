/**
 * SIZES AND FIT, UNDER THE BODY VIEW (Update 5, Prompt 14e). Body-simulation
 * work requested by techcodie (Update 5, Prompt 14).
 *
 * Size match: per measurement of each of the production's size charts, the
 * size, "between S and M" or "outside this chart" — and never one overall
 * size, because no chart here publishes a rule for choosing one.
 *
 * Fit check: per region each garment covers, the subtraction (garment − body =
 * ease left), the planned band, and the verdict read from that band alone.
 */
import { sizeLine, VERDICT_LABEL, type FitCheckRow } from '../../lib/fit-check';
import type { ChartMatch, SpecFit } from '../../lib/body-sizes';

function FitTable({ rows }: { rows: readonly FitCheckRow[] }): React.ReactElement {
  return (
    <table className="bodyv__card-table">
      <thead><tr><th scope="col">Garment · measurement</th><th scope="col">Ease left</th><th scope="col">Planned</th><th scope="col">Verdict</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.garmentId}:${r.pomId}`} data-testid="fit-check-row" data-pom={r.pomId} data-garment={r.garmentId}
            data-verdict={r.verdict} data-ease-left-cm={r.easeLeftCm.toFixed(2)}>
            <th scope="row">{r.garmentName} · {r.pomName}</th>
            <td className="bodyv__card-figure-text" data-testid="fit-check-sum">{r.sum}</td>
            <td className="bodyv__card-figure-text">{r.band}</td>
            <td data-testid="fit-check-verdict">{VERDICT_LABEL[r.verdict]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FitChecks({ fits }: { fits: readonly SpecFit[] }): React.ReactElement {
  return (
    <>
      {fits.map((f) => (
        <div key={f.id} className="bodyv__panel" data-testid="fit-check" data-specification={f.id}>
          <p className="bodyv__build"><b>{f.name}</b></p>
          {f.rows.length === 0 ? null : <FitTable rows={f.rows} />}
          {f.unmeasured.length === 0 ? null : (
            <p className="bodyv__legend" data-testid="fit-check-unmeasured">
              Not checked — not measured on this person: {f.unmeasured.map((u) => u.label).join(', ')}
            </p>
          )}
        </div>
      ))}
    </>
  );
}

export function BodySizes({ charts, fits }: { charts: readonly ChartMatch[]; fits: readonly SpecFit[] }): React.ReactElement {
  return (
    <section className="bodyv" data-testid="body-sizes">
      <h3 className="bodyv__title">Sizes</h3>
      {charts.length === 0 ? (
        <p className="bodyv__legend" data-testid="size-match-none">No size chart in this production has a measurement this person can be matched on.</p>
      ) : charts.map((c) => (
        <div key={c.id} className="bodyv__panel" data-testid="size-match" data-specification={c.id}>
          <p className="bodyv__build"><b>{c.name}</b>: <span data-testid="size-match-line">{sizeLine(c.rows)}</span></p>
          <ul className="bodyv__rows">
            {c.rows.map((r) => (
              <li key={r.pomId} className="bodyv__row" data-testid={`size-match-${r.region}`} data-answer={r.answer.kind}>
                <span className="bodyv__row-marker" aria-hidden="true" />
                <span className="bodyv__row-label">{r.text}</span>
                <span className="bodyv__row-value">{r.personCm === null ? '—' : `${String(Number(r.personCm.toFixed(1)))} cm`}</span>
              </li>
            ))}
          </ul>
          <p className="bodyv__legend" data-testid="size-match-no-overall">No overall size: this chart publishes no rule for choosing one.</p>
        </div>
      ))}
      {fits.length === 0 ? null : (
        <>
          <h3 className="bodyv__title">Fit check</h3>
          <FitChecks fits={fits} />
        </>
      )}
    </section>
  );
}
