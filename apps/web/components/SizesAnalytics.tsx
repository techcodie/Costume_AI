/**
 * SIZES & MEASUREMENTS → ANALYTICS. The spread of the sizes this production
 * has actually recorded.
 *
 * ── WHAT IT COUNTS ──
 *
 * Only measurements on this page's own read. For each field: how many of the
 * measured characters have a value (always "N of M"), the smallest, middle and
 * largest, and a distribution in fixed bands. A character with no value for a
 * field is out of that field's figures, and the count says how many that left.
 * Shoe size and body type are counted as written, because they are text.
 *
 * Nothing is extrapolated — no "average actor", no recommendation to order
 * stock in M/L. The prototype printed those beside invented totals; with six
 * real people a median is a fact and a recommendation would be a guess.
 *
 * The bars are plain elements with a width; no chart library.
 */
import type { CharacterMeasurements } from '../lib/api';
import { MEASUREMENT_FIELDS, cmToIn, type MeasurementUnit } from '../lib/units';

const CHARTED = ['heightCm', 'chestCm', 'waistCm', 'hipsCm', 'inseamCm'] as const;

/** Band width in the display unit: 5 cm, or 2 in. */
function band(unit: MeasurementUnit): number { return unit === 'cm' ? 5 : 2; }

function fmt(v: number, unit: MeasurementUnit): string {
  return unit === 'cm' ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100);
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function Bars({ rows, of, testid }: {
  rows: { label: string; count: number }[];
  of: number;
  testid: string;
}): React.ReactElement {
  const peak = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="sizestabs__bars" data-testid={testid}>
      {rows.map((r) => (
        <li key={r.label} className="sizestabs__bar-row">
          <span className="sizestabs__bar-label">{r.label}</span>
          <span className="sizestabs__bar-track" aria-hidden="true">
            <span
              className="sizestabs__bar-fill"
              style={{ '--sizestabs-fill': `${(r.count / peak) * 100}%` } as React.CSSProperties}
            />
          </span>
          <span className="sizestabs__bar-count">{r.count} <small>of {of}</small></span>
        </li>
      ))}
    </ul>
  );
}

export function SizesAnalytics({ unit, unitWasChosen, total, measured }: {
  unit: MeasurementUnit;
  unitWasChosen: boolean;
  /** Every character on the roster. */
  total: number;
  /** The measurement rows of those who have any. */
  measured: CharacterMeasurements[];
}): React.ReactElement {
  const n = measured.length;

  if (n === 0) {
    return (
      <section className="panel panel--empty" data-testid="sizes-analytics-empty">
        <div className="panel__eyebrow">NOTHING TO COUNT YET</div>
        <h2 className="panel__headline">No one is measured yet</h2>
        <p className="panel__detail">
          Analytics shows the spread of the sizes you record — heights, chests, waists, shoe
          sizes. {total === 0
            ? 'There is no cast yet; it comes from the script.'
            : `None of the ${total} characters has a measurement yet.`}{' '}
          Measure someone on the <a className="link" href="/measurements">Characters tab</a>.
        </p>
      </section>
    );
  }

  const toUnit = (cm: number): number => (unit === 'cm' ? cm : cmToIn(cm));

  const fields = CHARTED.map((key) => {
    const field = MEASUREMENT_FIELDS.find((f) => f.key === key);
    const values = measured
      .map((m) => m[key as keyof CharacterMeasurements] as number | null)
      .filter((v): v is number => typeof v === 'number')
      .map(toUnit)
      .sort((a, b) => a - b);
    const w = band(unit);
    const rows: { label: string; count: number }[] = [];
    if (values.length > 0) {
      const lo = Math.floor((values[0] as number) / w) * w;
      const hi = values[values.length - 1] as number;
      for (let start = lo; start <= hi; start += w) {
        rows.push({
          label: `${fmt(start, unit)}–${fmt(start + w, unit)}`,
          count: values.filter((v) => v >= start && v < start + w).length,
        });
      }
    }
    return { key, label: field?.label ?? key, values, rows };
  });

  const tally = (pick: (m: CharacterMeasurements) => string | null): { label: string; count: number }[] => {
    const counts = new Map<string, number>();
    for (const m of measured) {
      const v = pick(m);
      if (v !== null && v.trim() !== '') counts.set(v.trim(), (counts.get(v.trim()) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([label, count]) => ({ label, count }));
  };
  const shoes = tally((m) => m.shoeSize ?? null);
  const bodies = tally((m) => m.bodyType ?? null);

  return (
    <div className="sizestabs__analytics" data-testid="sizes-analytics">
      <p className="sizestabs__basis" data-testid="sizes-analytics-basis">
        From the <b>{n} of {total}</b> characters with any measurement. Lengths in{' '}
        <b>{unit}</b>{unitWasChosen ? '' : ' (pick a unit above to change it)'}; a character with no
        value for a field is left out of that field, and its count says so.
      </p>

      <div className="sizestabs__grid">
        {fields.map((f) => (
          <section key={f.key} className="panel sizestabs__card" data-testid={`sizes-analytics-${f.key}`}>
            <h2 className="sizestabs__card-title">{f.label}</h2>
            {f.values.length === 0 ? (
              <p className="sizestabs__card-empty">Not recorded for any of the {n} measured.</p>
            ) : (
              <>
                <dl className="sizestabs__stats">
                  <div><dt>Recorded</dt><dd>{f.values.length} <small>of {n}</small></dd></div>
                  <div><dt>Smallest</dt><dd>{fmt(f.values[0] as number, unit)}</dd></div>
                  <div><dt>Middle</dt><dd>{fmt(median(f.values), unit)}</dd></div>
                  <div><dt>Largest</dt><dd>{fmt(f.values[f.values.length - 1] as number, unit)}</dd></div>
                </dl>
                <Bars rows={f.rows} of={f.values.length} testid={`sizes-bars-${f.key}`} />
              </>
            )}
          </section>
        ))}

        <section className="panel sizestabs__card" data-testid="sizes-analytics-shoe">
          <h2 className="sizestabs__card-title">Shoe size</h2>
          {shoes.length === 0
            ? <p className="sizestabs__card-empty">Not recorded for any of the {n} measured.</p>
            : <Bars rows={shoes} of={n} testid="sizes-bars-shoe" />}
        </section>

        <section className="panel sizestabs__card" data-testid="sizes-analytics-body">
          <h2 className="sizestabs__card-title">Body type</h2>
          {bodies.length === 0
            ? <p className="sizestabs__card-empty">Not recorded for any of the {n} measured.</p>
            : <Bars rows={bodies} of={n} testid="sizes-bars-body" />}
        </section>
      </div>
    </div>
  );
}
