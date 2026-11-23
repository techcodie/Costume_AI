/**
 * THE ANALYTICS TAB — who still needs measuring, and the spread of sizes.
 *
 * Laid out as the approved prototype lays it out: four figure tiles, then a
 * card per measurement with a horizontal bar for every band and a line saying
 * where most people fall, then height as buckets — and a bucket, clicked,
 * opens the Characters tab showing exactly the characters it counted.
 *
 * ── NOTHING HERE IS COUNTED IN THE BROWSER ──
 *
 * Every band, median, busiest band and denominator is a field of the API's
 * response. This component draws them. Two places counting "the same" number
 * is how a header once said 1 scene while the contact sheet showed 85.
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

import {
  bandLabel, readDisplayUnit, plural,
  type Analytics, type Band, type FieldDistribution,
} from '../lib/sizes';
import { hrefFor } from '../lib/entities';

type Phase = 'loading' | 'ready' | 'failed';
type Scope = 'production' | 'saved';

const SHOWN_UNMEASURED = 12;

/** The tiles' three medians, in the order a fitting takes them. */
const TILE_FIELDS = [
  { key: 'heightCm', label: 'Median height' },
  { key: 'waistCm', label: 'Median waist' },
  { key: 'chestCm', label: 'Median chest' },
] as const;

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
      <div className="sizes-filters" role="toolbar" aria-label="What to count">
        <div className="sizes-seg" role="group" aria-label="Who to count">
          {([['production', 'This production'], ['saved', 'All saved actors']] as const).map(([key, label]) => (
            <button key={key} type="button" className={`sizes-seg__option${scope === key ? ' is-on' : ''}`}
              aria-pressed={scope === key} onClick={() => setScope(key)} data-testid={`analytics-scope-${key}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="sizes-seg sizes-filters__views" role="group" aria-label="Units">
          {(['cm', 'in'] as const).map((u) => (
            <button key={u} type="button" className={`sizes-seg__option${unit === u ? ' is-on' : ''}`}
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
  const field = (key: string): FieldDistribution | undefined => data.fields.find((f) => f.key === key);
  const height = field('heightCm');
  const charted = data.fields.filter((f) => f.key !== 'heightCm');

  return (
    <>
      <dl className="sizes-tiles" data-testid="analytics-tiles">
        <div className="sizes-tiles__tile sizes-tiles__tile--ink">
          <dt>Measured</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="analytics-measured">
              {population.measured} of {population.total}
            </span>
            <span className="sizes-tiles__sub">
              {population.total === 0 ? `no ${who} yet` : `${who} · ${percent}%`}
            </span>
          </dd>
        </div>
        {TILE_FIELDS.map((tile, i) => {
          const f = field(tile.key);
          const tone = ['good', 'accent', 'muted'][i] ?? 'muted';
          return (
            <div key={tile.key} className={`sizes-tiles__tile sizes-tiles__tile--${tone}`}>
              <dt>{tile.label}</dt>
              <dd>
                <span className="sizes-tiles__figure" data-testid={`analytics-median-${tile.key}`}>
                  {f === undefined || f.median === null ? '—' : `${f.median} ${data.unit}`}
                </span>
                <span className="sizes-tiles__sub">
                  {f === undefined || f.values === 0
                    ? 'nobody measured for this yet'
                    : `from ${f.values} of ${population.total} ${who}`
                      + (f.min !== null && f.max !== null && f.values > 1 ? ` · range ${f.min}–${f.max} ${data.unit}` : '')}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>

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
              <span>{population.measured} of {population.total}</span> {who} measured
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
                    <a className="link" href={data.scope === 'production' ? hrefFor('character', u.id) : '/measurements/families'}>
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
          {height !== undefined ? <HeightCard field={height} data={data} /> : null}
          <ul className="sizes-chart-grid">
            {charted.map((f) => <FieldCard key={f.key} field={f} data={data} />)}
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

/** The measurements a base pattern is cut to, where the busiest band is worth acting on. */
const PATTERN_FIELDS: readonly string[] = ['chestCm', 'waistCm', 'hipsCm'];

/**
 * "More fall in 75–80 cm than in any other band — 3 of 5." Not "most": the
 * busiest band of seven can hold two people. Ties are named as ties.
 */
function Takeaway({ field, data }: { field: FieldDistribution; data: Analytics }): React.ReactElement | null {
  const { busiest } = field;
  const first = busiest[0];
  if (first === undefined) return null;
  if (busiest.length === 1) {
    return (
      <p className="sizes-chart__takeaway" data-testid="analytics-takeaway">
        More fall in <b>{bandLabel(first, data.unit)}</b> than in any other band — {first.count} of {field.values}.
        {PATTERN_FIELDS.includes(field.key) ? ' Cut base patterns for this size first.' : null}
      </p>
    );
  }
  return (
    <p className="sizes-chart__takeaway" data-testid="analytics-takeaway">
      {busiest.length <= 3
        ? <>No single size leads: {busiest.map((b) => bandLabel(b, data.unit)).join(', ')} hold {first.count} each.</>
        : <>No single size leads — {busiest.length} bands hold {first.count} each.</>}
    </p>
  );
}

function FieldCard({ field, data }: { field: FieldDistribution; data: Analytics }): React.ReactElement {
  return (
    <li className="sizes-chart" data-testid="analytics-field" data-field={field.key}>
      <ChartHead field={field} data={data} />
      {field.bands === null ? (
        <p className="sizes-chart__waiting" data-testid="analytics-not-enough">
          Not enough measurements yet — at least {data.minimumToChart} are needed to show a spread.
        </p>
      ) : (
        <>
          <BandBars bands={field.bands} unit={data.unit} label={field.label} />
          <Takeaway field={field} data={data} />
        </>
      )}
    </li>
  );
}

function ChartHead({ field, data }: { field: FieldDistribution; data: Analytics }): React.ReactElement {
  const who = data.population.label;
  return (
    <div className="sizes-chart__head">
      <h3 className="sizes-chart__title">{field.label} <span className="sizes-chart__unit">({data.unit})</span></h3>
      <span className="sizes-chart__chip" data-testid="analytics-denominator">
        {field.values} of {data.population.total} {who} measured for {field.label.toLowerCase()}
      </span>
    </div>
  );
}

/** One row per band, every row on one scale; the count is printed, not implied. */
function BandBars({ bands, unit, label }: { bands: Band[]; unit: 'cm' | 'in'; label: string }): React.ReactElement {
  const max = Math.max(1, ...bands.map((b) => b.count));
  return (
    <ul className="sizes-bars" data-testid="analytics-chart" aria-label={`${label}, people per ${unit === 'cm' ? '5 cm' : '2 in'} band`}>
      {bands.map((b) => (
        <li key={b.from} className="sizes-bars__row" data-testid="analytics-band" data-count={b.count}>
          <span className="sizes-bars__label">{bandLabel(b, unit)}</span>
          <span className="sizes-bars__track" aria-hidden="true">
            {b.count > 0 ? <span className="sizes-bars__fill" style={{ width: `${(b.count / max) * 100}%` }} /> : null}
          </span>
          <span className="sizes-bars__count">{b.count}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Height as buckets, the way the prototype draws it. In this production a
 * bucket is a link: the Characters tab filters by the same band, with the same
 * predicate the API counted it with, so the bucket's number and the list it
 * opens always agree.
 */
function HeightCard({ field, data }: { field: FieldDistribution; data: Analytics }): React.ReactElement {
  const linkable = data.scope === 'production';
  return (
    <div className="sizes-chart" data-testid="analytics-field" data-field={field.key}>
      <ChartHead field={field} data={data} />
      {field.bands === null ? (
        <p className="sizes-chart__waiting" data-testid="analytics-not-enough">
          Not enough measurements yet — at least {data.minimumToChart} are needed to show a spread.
        </p>
      ) : (
        <>
          <ul className="sizes-buckets" data-testid="analytics-chart">
            {field.bands.map((b) => {
              const body = (
                <>
                  <span className="sizes-buckets__count">{b.count}</span>
                  <span className="sizes-buckets__who">{b.count === 1 ? data.population.label.replace(/s$/, '') : data.population.label}</span>
                  <span className="sizes-buckets__range">{bandLabel(b, data.unit)}</span>
                </>
              );
              return (
                <li key={b.from} className={`sizes-buckets__item${b.count === 0 ? ' is-empty' : ''}`}
                  data-testid="analytics-band" data-count={b.count} data-from={b.from}>
                  {linkable && b.count > 0 ? (
                    <a className="sizes-buckets__link" href={`/measurements?height=${b.from}-${b.to}&unit=${data.unit}`}
                      data-testid="analytics-bucket-link">
                      {body}
                    </a>
                  ) : <div className="sizes-buckets__link">{body}</div>}
                </li>
              );
            })}
          </ul>
          <Takeaway field={field} data={data} />
          {linkable ? (
            <p className="sizes-chart__hint">Click a bucket to see those characters on the Characters tab.</p>
          ) : null}
        </>
      )}
    </div>
  );
}

function ShoeCard({ data }: { data: Analytics }): React.ReactElement {
  const { shoeSizes, population } = data;
  const most = Math.max(1, ...shoeSizes.frequencies.map((f) => f.count));
  return (
    <li className="sizes-chart" data-testid="analytics-shoes">
      <div className="sizes-chart__head">
        <h3 className="sizes-chart__title">Shoe size</h3>
        <span className="sizes-chart__chip">
          {shoeSizes.values} of {population.total} {population.label}, as written
        </span>
      </div>
      {shoeSizes.frequencies.length === 0 ? (
        <p className="sizes-chart__waiting">No shoe sizes recorded yet.</p>
      ) : (
        <ul className="sizes-bars">
          {shoeSizes.frequencies.map((f) => (
            <li key={f.value} className="sizes-bars__row">
              <span className="sizes-bars__label">{f.value}</span>
              <span className="sizes-bars__track" aria-hidden="true">
                <span className="sizes-bars__fill sizes-bars__fill--good" style={{ width: `${(f.count / most) * 100}%` }} />
              </span>
              <span className="sizes-bars__count">{f.count}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
