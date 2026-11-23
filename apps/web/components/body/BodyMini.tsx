/**
 * A PERSON'S BODY AT 120 PX — the roster card's figure (Update 5, Prompt 14c).
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * The same `drawBody` the Body view uses, front view, no markers. A person
 * with no drawn number shows the dashed outline labelled "Not measured", and a
 * measured person nobody has chosen a build for shows it labelled "Build not
 * chosen" — never a figure: a body we guessed is not drawn (D48).
 */
'use client';

import { useMemo } from 'react';

import type { BodyNumbers, FigureBuild } from '../../lib/body-figure';
import { bodyDrawing, chosenBuild, type RecordedGender } from '../../lib/body-view';
import type { MeasurementUnit } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';

export function BodyMini({ numbers, storedBuild, gender, unit }: {
  numbers: BodyNumbers;
  storedBuild: FigureBuild | null;
  gender: RecordedGender | null;
  unit: MeasurementUnit;
}): React.ReactElement {
  const drawing = useMemo(
    () => bodyDrawing(numbers, chosenBuild(storedBuild, gender), 'front'),
    [numbers, storedBuild, gender],
  );
  if (drawing.state === 'drawn') {
    return (
      <span className="bodyv__mini" data-testid="body-mini" data-state="drawn">
        <BodyFigure body={drawing.body} unit={unit} size="mini" />
      </span>
    );
  }
  const label = drawing.state === 'no-build' ? 'Build not chosen'
    : drawing.state === 'failed' ? 'Could not be drawn' : 'Not measured';
  return (
    <span className="bodyv__mini" data-testid="body-mini" data-state={drawing.state}>
      <BodyOutlineEmpty size="mini" label={label} />
      <span className="bodyv__mini-label">{label}</span>
    </span>
  );
}
