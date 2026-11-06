/**
 * THE ANALYTICS TAB — who still needs measuring, and the spread of sizes.
 *
 * ── NOTHING HERE IS COUNTED IN THE BROWSER ──
 *
 * Every band, median and denominator is a field of the API's response. This
 * component draws them. Two places counting "the same" number is how a header
 * once said 1 scene while the contact sheet showed 85.
 *
 * ── WHAT IS DELIBERATELY NOT CHARTED ──
 *
 * The prototype charted letter sizes (XS–XXXL) and a gender mix. Neither is
 * recorded here, and a letter size worked out from centimetres is one brand's
 * size chart presented as a fact about a person. The tab says so in a line,
 * rather than drawing an empty chart that looks like a finding.
 */
'use client';

import { useEffect, useState } from 'react';

import { readDisplayUnit, plural, type Analytics, type Band, type FieldDistribution } from '../lib/sizes';

type Phase = 'loading' | 'ready' | 'failed';
type Scope = 'production' | 'saved';

const SHOWN_UNMEASURED = 12;

export function SizesAnalytics(): React.ReactElement {
  const [scope, setScope] = useState<Scope>('production');
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<Analytics | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The Characters tab's remembered unit, when it is one unit for everyone.
  useEffect(() => {
    const remembered = readDisplayUnit();
    if (remembered === 'in') setUnit('in');
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    void (async () => {
      try {
        const r = await fetch(`/api/measurement-analytics?scope=${scope}&unit=${unit}`);
        if (!r.ok) throw new Error(String(r.status));
        const body = await r.json() as Analytics;
        if (!cancelled) { setData(body); setPhase('ready'); }
      } catch {
        if (!cancelled) setPhase('failed');
      }
    })();
    return () => { cancelled = true; };
  }, [scope, unit, attempt]);

  return (
    <div className="sizes-analytics" data-testid="sizes-analytics" data-phase={phase}>
      <div className="sizes-toolbar" role="toolbar" aria-label="What to count">
        <div className="sizes-toolbar__views" role="group" aria-label="Who to count">
          {([['production', 'This production'], ['saved', 'All saved actors']] as const).map(([key, label]) => (
            <button key={key} type="button" className={`sizes-toolbar__view${scope === key ? ' is-on' : ''}`}
              aria-pressed={scope === key} onClick={() => setScope(key)} data-testid={`analytics-scope-${key}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="sizes-toolbar__views" role="group" aria-label="Units">
          {(['cm', 'in'] as const).map((u) => (
            <button key={u} type="button" className={`sizes-toolbar__view${unit === u ? ' is-on' : ''}`}
              aria-pressed={unit === u} onClick={() => setUnit(u)} data-testid={`analytics-unit-${u}`}>
              {u === 'cm' ? 'Centimetres' : 'Inches'}
            </button>
          ))}
        </div>
      </div>

      {phase === 'loading' ? (
        <div className="sizes-skeleton" aria-busy="true">
          <span className="visually-hidden">Counting…</span>
          <div className="sizes-skeleton__block" />
          <div className="sizes-skeleton__block" />
        </div>
      ) : phase === 'failed' || data === null ? (
        <section className="panel panel--error" data-testid="analytics-failed">
          <h2 className="panel__headline">The analytics could not be loaded</h2>
          <p className="panel__detail">This is a failed request, not an empty production.</p>
          <button type="button" className="button button--ghost" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </section>
      ) : (
        <Report data={data} />
      )}
    </div>
  );
}

function Report({ data }: { data: Analytics }): React.ReactElement {
  const { population, unmeasured } = data;
  const who = population.label;
  const percent = population.total === 0 ? 0 : Math.round((population.measured / population.total) * 100);

  return (
    <>
      <section className="sizes-section" aria-labelledby="completeness-heading">
        <h2 className="sizes-section__title" id="completeness-heading">Who still needs measuring</h2>
        {population.total === 0 ? (
          <div className="sizes-empty" data-testid="analytics-empty">
            {data.scope === 'production' ? (
              <p>No cast yet. <a className="link" href="/scene">Upload a script in Scene Studio</a> and the
                characters appear here.</p>
            ) : (
              <p>No actors yet. <a className="link" href="/measurements/families">Add them on the Families
                tab</a>, then save their sizes.</p>
            )}
          </div>
        ) : (
          <div className="sizes-progress" data-testid="analytics-completeness">
            <p className="sizes-progress__figure">
              <span data-testid="analytics-measured">{population.measured} of {population.total}</span>{' '}
              {who} measured
            </p>
            <div className="sizes-progress__bar" role="progressbar" aria-valuemin={0}
              aria-valuemax={population.total} aria-valuenow={population.measured}
              aria-label={`${population.measured} of ${population.total} ${who} measured`}>
              <span className="sizes-progress__fill" style={{ width: `${percent}%` }} />
            </div>
            {unmeasured.length === 0 ? (
              <p className="sizes-progress__done">Everyone is measured.</p>
            ) : (
              <ul className="sizes-progress__list" data-testid="analytics-unmeasured">
                {unmeasured.slice(0, SHOWN_UNMEASURED).map((u) => (
                  <li key={u.id} className="sizes-progress__item">
                    <span>{u.name}</span>
                    {u.sceneCount !== null ? (
                      <span className="sizes-progress__meta">{plural(u.sceneCount, 'scene')}</span>
                    ) : null}
                    <a className="link" href={data.scope === 'production' ? `/characters/${u.id}` : '/measurements/families'}>
                      {data.scope === 'production' ? 'Measure →' : 'Add sizes →'}
                    </a>
                  </li>
                ))}
                {unmeasured.length > SHOWN_UNMEASURED ? (
                  <li className="sizes-progress__more">and {unmeasured.length - SHOWN_UNMEASURED} more</li>
                ) : null}
              </ul>
            )}
          </div>
        )}
      </section>

      {population.total === 0 ? null : (
        <section className="sizes-section" aria-labelledby="spread-heading">
          <h2 className="sizes-section__title" id="spread-heading">The spread of sizes</h2>
          <ul className="sizes-chart-grid">
            {data.fields.map((field) => (
              <FieldCard key={field.key} field={field} data={data} />
            ))}
            <ShoeCard data={data} />
          </ul>
          <p className="sizes-note" data-testid="analytics-not-recorded">
            Letter sizes (S, M, L) and gender are not recorded here, so they are not charted. Sizes are kept
            as measurements; a letter size depends on each brand&rsquo;s own chart.
          </p>
        </section>
      )}
    </>
  );
}

function FieldCard({ field, data }: { field: FieldDistribution; data: Analytics }): React.ReactElement {
  const who = data.population.label;
  const total = data.population.total;
  return (
    <li className="sizes-chart" data-testid="analytics-field" data-field={field.key}>
      <h3 className="sizes-chart__title">{field.label}</h3>
      <p className="sizes-chart__denominator" data-testid="analytics-denominator">
        {field.values} of {total} {who} measured for {field.label.toLowerCase()}
      </p>
      {field.bands === null ? (
        <p className="sizes-chart__waiting" data-testid="analytics-not-enough">
          Not enough measurements yet — at least {data.minimumToChart} are needed to show a spread.
        </p>
      ) : (
        <>
          <BandChart bands={field.bands} unit={data.unit} label={field.label} />
          {field.median !== null && field.min !== null && field.max !== null ? (
            <p className="sizes-chart__stats">
              median {field.median} {data.unit} · range {field.min}–{field.max} {data.unit}
            </p>
          ) : null}
        </>
      )}
    </li>
  );
}

const CHART_W = 320;
const CHART_H = 150;
const PAD_X = 6;
const PAD_TOP = 18;
const PAD_BOTTOM = 26;

/** Bars on one scale; every label names a band the data actually reaches. */
function BandChart({ bands, unit, label }: { bands: Band[]; unit: 'cm' | 'in'; label: string }): React.ReactElement {
  const max = Math.max(1, ...bands.map((b) => b.count));
  const slot = (CHART_W - PAD_X * 2) / bands.length;
  const barW = Math.max(4, slot - 4);
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  // Label every band when they fit, every other one when they do not.
  const step = bands.length > 8 ? 2 : 1;
  const summary = bands.map((b) => `${b.count} at ${b.from}–${b.to} ${unit}`).join(', ');

  return (
    <svg className="sizes-chart__svg" viewBox={`0 0 ${CHART_W} ${CHART_H}`} role="img"
      aria-label={`${label}: ${summary}`} data-testid="analytics-chart">
      <line className="sizes-chart__axis" x1={PAD_X} x2={CHART_W - PAD_X}
        y1={CHART_H - PAD_BOTTOM} y2={CHART_H - PAD_BOTTOM} />
      {bands.map((b, i) => {
        const h = (b.count / max) * plotH;
        const x = PAD_X + i * slot + (slot - barW) / 2;
        const y = CHART_H - PAD_BOTTOM - h;
        return (
          <g key={b.from} data-testid="analytics-band" data-count={b.count}>
            {b.count > 0 ? <rect className="sizes-chart__bar" x={x} y={y} width={barW} height={h} /> : null}
            {b.count > 0 ? (
              <text className="sizes-chart__count" x={x + barW / 2} y={y - 4} textAnchor="middle">{b.count}</text>
            ) : null}
            {i % step === 0 ? (
              <text className="sizes-chart__tick" x={PAD_X + i * slot} y={CHART_H - PAD_BOTTOM + 14}
                textAnchor={i === 0 ? 'start' : 'middle'}>
                {b.from}
              </text>
            ) : null}
          </g>
        );
      })}
      <text className="sizes-chart__tick" x={CHART_W - PAD_X} y={CHART_H - 4} textAnchor="end">{unit}</text>
    </svg>
  );
}

function ShoeCard({ data }: { data: Analytics }): React.ReactElement {
  const { shoeSizes, population } = data;
  const most = Math.max(1, ...shoeSizes.frequencies.map((f) => f.count));
  return (
    <li className="sizes-chart" data-testid="analytics-shoes">
      <h3 className="sizes-chart__title">Shoe size</h3>
      <p className="sizes-chart__denominator">
        from {shoeSizes.values} of {population.total} {population.label}, as written
      </p>
      {shoeSizes.frequencies.length === 0 ? (
        <p className="sizes-chart__waiting">No shoe sizes recorded yet.</p>
      ) : (
        <ul className="sizes-shoes">
          {shoeSizes.frequencies.map((f) => (
            <li key={f.value} className="sizes-shoes__row">
              <span className="sizes-shoes__value">{f.value}</span>
              <span className="sizes-shoes__track">
                <span className="sizes-shoes__fill" style={{ width: `${(f.count / most) * 100}%` }} />
              </span>
              <span className="sizes-shoes__count">{f.count}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
