'use client';

/**
 * HOW TO MEASURE — the measurement definitions CostumeAI Studio publishes in
 * sir's CMS (Measurements library), shown where people record measurements.
 * Grouped by his body areas, in his order; each with how to take it, its
 * unit, a guide picture where one was added, and "Required" where the CMS
 * marks it so.
 *
 * A guide that could not be read says so; it is never drawn as an empty one.
 */
import { useEffect, useState } from 'react';

import type { GuideEntry } from '../cms/content';

export function MeasureGuide(): React.ReactElement {
  const [state, setState] = useState<{ s: 'loading' } | { s: 'failed' } | { s: 'ok'; rows: GuideEntry[] }>({ s: 'loading' });
  useEffect(() => {
    let live = true;
    void fetch('/api/measure-guide', { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as { measurements: GuideEntry[] }) : null))
      .catch(() => null)
      .then((b) => { if (live) setState(b === null ? { s: 'failed' } : { s: 'ok', rows: b.measurements }); });
    return () => { live = false; };
  }, []);
  if (state.s === 'loading') return <p className="prj__note" data-testid="measure-guide-loading">Reading the measuring guide…</p>;
  if (state.s === 'failed') return <p className="prj__note" role="alert" data-testid="measure-guide-failed">The measuring guide could not be read. Refresh to try again.</p>;
  if (state.rows.length === 0) return <p className="prj__note" data-testid="measure-guide-empty">No measuring guide is published yet.</p>;
  const areas = [...new Set(state.rows.map((m) => m.group))];
  return (
    <details className="prj__note" data-testid="measure-guide" style={{ margin: '0 0 14px' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>How to measure · {state.rows.length} measurements</summary>
      {areas.map((a) => (
        <div key={a} data-testid="measure-guide-area" data-area={a} style={{ marginTop: 10 }}>
          <h4 style={{ margin: '0 0 6px' }}>{a}</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {state.rows.filter((m) => m.group === a).map((m) => (
              <li key={m.id} data-testid="measure-guide-entry" data-measurement={m.id} style={{ marginBottom: 6 }}>
                <b>{m.name}</b> <small>({m.unit}{m.req ? ' · Required' : ''})</small> — {m.how === '' ? 'No instructions written yet.' : m.how}
                {/* eslint-disable-next-line @next/next/no-img-element -- the platform's own guide picture, by a short-lived link */}
                {m.imgUrl !== null ? <img src={m.imgUrl} alt={`How to measure ${m.name}`} style={{ display: 'block', maxWidth: 220, borderRadius: 8, marginTop: 4 }} /> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
