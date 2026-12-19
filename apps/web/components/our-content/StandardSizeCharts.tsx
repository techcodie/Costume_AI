'use client';

/**
 * CostumeAI's STANDARD SIZE CHARTS on Size Universe — the charts sir's CMS
 * keeps (Size Universe): a tab per chart, its unit, its how-to-measure note
 * above it, and the chart. A cell nobody filled prints a dash, never a number.
 * Tabs are chosen by the chart's id, never its place in the row.
 */
import { useState } from 'react';

import type { SizeChart } from '../cms/content';
import { CARD_FRAME } from '../cms/cards';
import { cx } from '../cms/format';
import { W } from '../site/Words';

export function StandardSizeCharts({ charts }: { charts: readonly Omit<SizeChart, 'updatedBy'>[] }): React.ReactElement {
  const [cur, setCur] = useState<string | null>(charts[0]?.id ?? null);
  const chart = charts.find((c) => c.id === cur) ?? charts[0];
  return (
    <section className="suv__section" aria-labelledby="suv-standard" data-testid="standard-size-charts">
      <h2 className="suv__title" id="suv-standard"><W s="size-universe.standard">Standard size charts</W></h2>
      {chart === undefined ? (
        <p className="prj__note" data-testid="standard-size-charts-none">CostumeAI Studio has not published a standard size chart yet.</p>
      ) : (
        <>
          <p className="suv__line">The charts the CostumeAI team keeps. Measurements in {chart.unit}.</p>
          <div className={cx('tabs')} role="tablist" style={CARD_FRAME}>
            {charts.map((c) => (
              <button data-w-view key={c.id} type="button" role="tab" aria-selected={c.id === chart.id} className={c.id === chart.id ? cx('on') : ''}
                onClick={() => setCur(c.id)} data-testid="standard-size-tab" data-chart={c.id}>{c.name}</button>
            ))}
          </div>
          {chart.note.trim() !== '' ? <p className="know__hint" data-testid="standard-size-note">{chart.note}</p> : null}
          <figure className="suv__size-table" data-testid="standard-size-table" data-chart={chart.id}>
            <figcaption className="suv__table-title">{chart.name} · {chart.unit}</figcaption>
            <div className="suv__table-wrap">
              <table className="suv__table">
                <thead><tr>{chart.cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                <tbody>
                  {chart.rows.map((r) => (
                    <tr key={String(r[0])} data-size={String(r[0])}>
                      {r.map((cell, i) => (i === 0
                        ? <th key={chart.cols[0] ?? 'size'} scope="row">{String(cell)}</th>
                        : <td key={chart.cols[i] ?? `c${i}`} data-col={chart.cols[i]}>{cell === null ? '—' : String(cell)}</td>))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </figure>
        </>
      )}
    </section>
  );
}
