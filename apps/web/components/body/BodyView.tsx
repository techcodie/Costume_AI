/**
 * THE BODY VIEW — one figure per person, drawn from the numbers the team keeps
 * (Update 5, Prompt 14c; D45, D48). Body-simulation work requested by
 * techcodie (Update 5, Prompt 14).
 *
 * Read-only, beside the form that edits the numbers: it redraws as the form
 * changes and is tagged "Unsaved" until the save lands. The maths is
 * `lib/body-figure.ts` (`drawBody`, the croquis's own model); the words are
 * `lib/body-view.ts`. This file arranges them and owns three states that are
 * never a blank panel:
 *
 *   - nothing measured: a dashed outline and how to start — never a drawn
 *     figure. Where a woman's or a man's build was chosen (or follows the
 *     recorded gender), the regular stand-in photograph is shown instead,
 *     labelled as the regular figure until something is measured;
 *   - no build: three buttons, and nothing drawn until one is chosen — a body
 *     we guessed is not drawn (D48);
 *   - the library refused a number: the numbers, listed, and why nothing was
 *     drawn — the input goes to the console, never to a guess.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';

import type { BodyNumbers as Numbers, DrawnView, FigureBuild } from '../../lib/body-figure';
import {
  BUILD_BUTTON, bodyDrawing, buildLine, chosenBuild,
  type Provenance, type RecordedGender,
} from '../../lib/body-view';
import { standInKindOfBuild } from '../../lib/stand-ins';
import type { MeasurementUnit } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';
import { BodyNumbers } from './BodyNumbers';
import { ShowSwitch, ViewSwitch, useBodyShow } from './BodySwitches';
import { StandInPhoto } from './StandInPhoto';

/** Where the Photo · Drawing choice is kept — re-exported from the switches, which own it. */
export { SHOW_KEY } from './BodySwitches';

const BUILDS: readonly FigureBuild[] = ['man', 'woman', 'child'];

function BuildButtons({ onChoose }: { onChoose: (b: FigureBuild) => void }): React.ReactElement {
  return (
    <div className="bodyv__builds" role="group" aria-label="Build to draw on" data-testid="body-builds">
      {BUILDS.map((b) => (
        <button key={b} type="button" className="button button--ghost button--sm" data-testid={`body-build-${b}`} onClick={() => onChoose(b)}>
          {BUILD_BUTTON[b]}
        </button>
      ))}
    </div>
  );
}

export function BodyView({
  whose, numbers, storedBuild, gender, unit, unsaved = false, provenance, sizes, onChooseBuild, actions,
  readable = true, onRetry, figure = true,
}: {
  whose: 'character' | 'actor';
  numbers: Numbers;
  storedBuild: FigureBuild | null;
  gender: RecordedGender | null;
  unit: MeasurementUnit;
  /** The form beside it holds numbers it has not saved yet. */
  unsaved?: boolean;
  provenance: Provenance;
  sizes?: { shirt: string | null; trouser: string | null; shoe: string | null };
  /** Absent: the build is shown and cannot be changed here. */
  onChooseBuild?: (build: FigureBuild) => void;
  /** Open the fitting workspace, print the fit card, send to a workshop — the caller's. */
  actions?: React.ReactNode;
  /** False when the measurements could not be read: the shared refusal, with Retry. */
  readable?: boolean;
  onRetry?: () => void;
  /**
   * False where the page shows the body somewhere else — a character's
   * Measurements tab, whose card at the top is the one place the body is chosen
   * and shown (CharacterBodyCard.tsx). Then this panel is the READINGS: the
   * list, where the numbers came from, the sizes and the actions, and it says
   * where the body is — never a second figure, photograph or switch.
   */
  figure?: boolean;
}): React.ReactElement {
  const [view, setView] = useState<DrawnView>('front');
  /* A stand-in photograph first, where there is one: a costume department reads
     bodies, not diagrams. The drawing is one press away, and the choice is
     remembered in this browser (BodySwitches.tsx). */
  const [show, setShow] = useBodyShow();
  const [changing, setChanging] = useState(false);
  const chosen = useMemo(() => chosenBuild(storedBuild, gender), [storedBuild, gender]);
  const drawing = useMemo(
    () => bodyDrawing(numbers, chosen, view),
    [numbers, chosen, view],
  );

  /* A stand-in photograph exists for an adult woman's or man's build only — a
     child's body is drawn, never photographed, and a body nobody chose is not
     shown at all (lib/stand-ins.ts). Before the first measurement the regular
     figure stands in, and says why: there is nothing to draw yet, but there is
     somebody to show the first tape on. */
  const photoKind = (drawing.state === 'drawn' || drawing.state === 'unmeasured') && chosen !== null
    ? standInKindOfBuild(chosen.build) : null;
  const photoShown = photoKind !== null && show === 'photo';

  /* A refused number goes to the console with what was asked, once per input. */
  const failedReason = drawing.state === 'failed' ? drawing.reason : null;
  useEffect(() => {
    /* Readings only: the card that draws the body says so itself, once. */
    if (figure && failedReason !== null) console.error('[body] the figure could not be drawn:', failedReason, numbers);
  }, [figure, failedReason, numbers]);

  if (!readable) {
    return (
      <section className="bodyv" data-testid="body-view" data-state="unreadable">
        <header className="bodyv__head"><h3 className="bodyv__title">Body</h3></header>
        <div className="bodyv__panel" role="alert">
          <p>Could not be read — the measurements did not arrive, so nothing is drawn.</p>
          {onRetry === undefined ? null : <button type="button" className="button button--ghost button--sm" onClick={onRetry}>Retry</button>}
        </div>
      </section>
    );
  }

  const choose = (b: FigureBuild): void => { setChanging(false); onChooseBuild?.(b); };

  if (!figure) {
    return (
      <section className="bodyv bodyv--readings" data-testid="body-view" data-state={drawing.state} data-whose={whose} data-figure="above">
        <header className="bodyv__head">
          <div>
            <h3 className="bodyv__title">Readings</h3>
            <p className="bodyv__kicker" data-testid="body-shown-above">The body is shown at the top of this tab.</p>
          </div>
          {unsaved ? <span className="bodyv__unsaved" data-testid="body-readings-unsaved">Unsaved</span> : null}
        </header>
        <BodyNumbers
          numbers={numbers}
          body={drawing.state === 'drawn' ? drawing.body : null}
          unit={unit}
          provenance={provenance}
          {...(sizes === undefined ? {} : { sizes })}
        />
        {actions === undefined ? null : <div className="bodyv__actions">{actions}</div>}
      </section>
    );
  }

  return (
    <section className="bodyv" data-testid="body-view" data-state={drawing.state} data-whose={whose}>
      <header className="bodyv__head">
        <div>
          <h3 className="bodyv__title">Body</h3>
          <p className="bodyv__kicker">
            {!photoShown ? 'Drawn from these measurements'
              : drawing.state === 'unmeasured' ? 'A stand-in, until the first measurement' : 'These measurements on a stand-in'}
          </p>
        </div>
        {unsaved ? <span className="bodyv__unsaved" data-testid="body-unsaved">Unsaved</span> : null}
      </header>

      <div className="bodyv__switches">
        <ViewSwitch view={view} onView={setView} />
        {photoKind !== null ? <ShowSwitch show={show} onShow={setShow} /> : null}
      </div>

      {chosen !== null && (drawing.state === 'drawn' || photoShown) ? (
        <p className="bodyv__build" data-testid="body-build-line" data-build={chosen.build} data-why={chosen.why}>
          {buildLine(chosen, whose, photoShown ? 'Shown' : 'Drawn')}
          {onChooseBuild === undefined ? null : (
            <>
              {' · '}
              <button type="button" className="bodyv__change" data-testid="body-build-change" aria-expanded={changing}
                onClick={() => setChanging((c) => !c)}>
                Change
              </button>
            </>
          )}
        </p>
      ) : null}
      {chosen !== null && (drawing.state === 'drawn' || photoShown) && changing && onChooseBuild !== undefined ? <BuildButtons onChoose={choose} /> : null}

      <div className="bodyv__stage">
        {photoKind !== null && photoShown
          ? <StandInPhoto kind={photoKind} numbers={numbers} unit={unit} view={view} />
          : null}
        {drawing.state === 'drawn' && (photoKind === null || show === 'drawing')
          ? <BodyFigure body={drawing.body} unit={unit} size="full" />
          : null}
        {drawing.state === 'unmeasured' && !photoShown ? (
          <div className="bodyv__empty-state" data-testid="body-unmeasured">
            <BodyOutlineEmpty size="full" label="Not measured yet" />
            <p>Not measured yet — type the first measurement and the body appears.</p>
          </div>
        ) : null}
        {drawing.state === 'no-build' ? (
          <div className="bodyv__empty-state" data-testid="body-no-build">
            <BodyOutlineEmpty size="full" label="No build chosen, so no body is drawn" />
            <p>Choose the build to draw on. Nobody has recorded {whose === 'character' ? 'this character’s' : 'this actor’s'} gender, so no body is guessed.</p>
            {onChooseBuild === undefined ? null : <BuildButtons onChoose={choose} />}
          </div>
        ) : null}
        {drawing.state === 'failed' ? (
          <div className="bodyv__empty-state" role="alert" data-testid="body-failed">
            <p>This body could not be drawn — the numbers are saved and listed below.</p>
          </div>
        ) : null}
        <BodyNumbers
          numbers={numbers}
          body={drawing.state === 'drawn' ? drawing.body : null}
          unit={unit}
          provenance={provenance}
          {...(sizes === undefined ? {} : { sizes })}
        />
      </div>

      {actions === undefined ? null : <div className="bodyv__actions">{actions}</div>}
    </section>
  );
}
