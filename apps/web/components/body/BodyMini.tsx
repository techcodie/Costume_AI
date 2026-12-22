/**
 * A PERSON'S BODY AT 120 PX — the roster card's figure (Update 5, Prompt 14c).
 * Body-simulation work requested by techcodie (Update 5, Prompt 14).
 *
 * Where a woman's or a man's build was chosen, or follows the recorded
 * gender, the card shows the stand-in PHOTOGRAPH — the figure closest to the
 * person's girths, or the regular figure while none is measured — labelled a
 * stand-in and not this person, exactly as the Body view labels it. With
 * Drawing chosen in this browser (the Body view's Photo · Drawing switch) it
 * shows the drawn figure instead, as before.
 *
 * With no build, nothing is guessed: the dashed outline, labelled "Not
 * measured" or "Build not chosen", and — where the caller gives one — a link
 * to where a person chooses the stand-in. A child's build is drawn, never
 * photographed.
 */
'use client';

import { useMemo } from 'react';

import type { BodyNumbers, FigureBuild } from '../../lib/body-figure';
import { bodyDrawing, chosenBuild, type RecordedGender } from '../../lib/body-view';
import { pickStandIn, standInKindOfBuild, standInName, standInSrc } from '../../lib/stand-ins';
import type { MeasurementUnit } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';
import { useBodyShow } from './BodySwitches';

export function BodyMini({ numbers, storedBuild, gender, unit, chooseHref }: {
  numbers: BodyNumbers;
  storedBuild: FigureBuild | null;
  gender: RecordedGender | null;
  unit: MeasurementUnit;
  /** Where the stand-in is chosen, offered when no body is: the character's Measurements tab. */
  chooseHref?: string;
}): React.ReactElement {
  const [show] = useBodyShow();
  const chosen = useMemo(() => chosenBuild(storedBuild, gender), [storedBuild, gender]);
  const drawing = useMemo(() => bodyDrawing(numbers, chosen, 'front'), [numbers, chosen]);
  const kind = chosen === null || drawing.state === 'failed' ? null : standInKindOfBuild(chosen.build);
  const standIn = useMemo(() => (kind === null ? null : pickStandIn(kind, numbers)), [kind, numbers]);

  if (standIn !== null && show === 'photo') {
    const name = standInName(standIn.figure);
    return (
      <span className="bodyv__mini bodyv__mini--photo" data-testid="body-mini" data-state={drawing.state}
        data-shows="stand-in" data-stand-in={standIn.figure.id}>
        <span className="bodyv__mini-pic">
          <img src={standInSrc(standIn.figure, 'front')} width={900} height={1200} loading="lazy" draggable={false}
            alt={`${name}, front view — not this person`} data-testid="body-mini-standin" />
        </span>
        <span className="bodyv__mini-label bodyv__mini-label--standin"><span className="bodyv__keep">Stand-in ·</span> <span className="bodyv__keep">not this person</span></span>
      </span>
    );
  }
  if (drawing.state === 'drawn') {
    return (
      <span className="bodyv__mini" data-testid="body-mini" data-state="drawn" data-shows="figure">
        <BodyFigure body={drawing.body} unit={unit} size="mini" />
      </span>
    );
  }
  const label = drawing.state === 'no-build' ? 'Build not chosen'
    : drawing.state === 'failed' ? 'Could not be drawn' : 'Not measured';
  return (
    <span className="bodyv__mini" data-testid="body-mini" data-state={drawing.state} data-shows="outline">
      <BodyOutlineEmpty size="mini" label={label} />
      <span className="bodyv__mini-label">{label}</span>
      {chosen === null && chooseHref !== undefined ? (
        <a className="bodyv__mini-choose" href={chooseHref} data-testid="body-mini-choose">Choose a <span className="bodyv__keep">stand-in</span></a>
      ) : null}
    </span>
  );
}
