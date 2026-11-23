/**
 * THE BODY VIEW'S NUMBERS — every number the team keeps for a person, in the
 * order the form shows them, each with its marker, and where they came from
 * (Update 5, Prompt 14c). Body-simulation work requested by techcodie
 * (Update 5, Prompt 14).
 *
 * Figures are in mono, like every number a cutter reads. A drawn number nobody
 * measured says what the drawing used instead; a printed one says only that it
 * was not measured. Nothing here is a value the record does not hold.
 */
'use client';

import type { BodyNumbers as Numbers, DrawnBody } from '../../lib/body-figure';
import { MARKER, MARKER_LEGEND, provenanceLines, rowReadings, type Provenance } from '../../lib/body-view';
import type { MeasurementUnit } from '../../lib/units';

export function BodyNumbers({ numbers, body, unit, provenance, sizes }: {
  numbers: Numbers;
  /** The drawing, when there is one: an unmeasured drawn row says what it used. */
  body: DrawnBody | null;
  unit: MeasurementUnit;
  provenance: Provenance;
  /** Shirt, trouser and shoe sizes, printed as written. */
  sizes?: { shirt: string | null; trouser: string | null; shoe: string | null };
}): React.ReactElement {
  const rows = rowReadings(numbers, body, unit);
  return (
    <div className="bodyv__numbers" data-testid="body-numbers">
      <ul className="bodyv__rows">
        {rows.map((r) => (
          <li
            key={r.row.field}
            className={`bodyv__row${r.valueCm === null ? ' is-unmeasured' : ''}`}
            data-field={r.row.field}
            data-source={r.source ?? 'printed'}
          >
            <span className="bodyv__row-marker" aria-hidden="true">{r.source === null ? '' : MARKER[r.source]}</span>
            <span className="bodyv__row-label">{r.row.label}</span>
            <span className="bodyv__row-value" data-testid={`body-value-${r.row.field}`}>{r.text}</span>
          </li>
        ))}
        {sizes === undefined ? null : (
          <>
            <li className="bodyv__row" data-field="shirtSize"><span className="bodyv__row-marker" aria-hidden="true" /><span className="bodyv__row-label">Shirt size</span><span className="bodyv__row-value">{sizes.shirt ?? 'Not recorded'}</span></li>
            <li className="bodyv__row" data-field="trouserSize"><span className="bodyv__row-marker" aria-hidden="true" /><span className="bodyv__row-label">Trouser size</span><span className="bodyv__row-value">{sizes.trouser ?? 'Not recorded'}</span></li>
            <li className="bodyv__row" data-field="shoeSize"><span className="bodyv__row-marker" aria-hidden="true" /><span className="bodyv__row-label">Shoe size</span><span className="bodyv__row-value">{sizes.shoe ?? 'Not recorded'}</span></li>
          </>
        )}
      </ul>
      <p className="bodyv__legend" data-testid="body-legend">{MARKER_LEGEND}</p>
      {body !== null && body.regions.some((r) => r.clamped) ? (
        <p className="bodyv__legend">✧ shown at display limit, value unaffected</p>
      ) : null}
      {provenanceLines(provenance).map((line) => (
        <p key={line} className="bodyv__prov" data-testid="body-provenance">{line}</p>
      ))}
    </div>
  );
}
