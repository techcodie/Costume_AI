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
 *   - nothing measured: a dashed outline and how to start — never a figure;
 *   - no build: three buttons, and nothing drawn until one is chosen — a body
 *     we guessed is not drawn (D48);
 *   - the library refused a number: the numbers, listed, and why nothing was
 *     drawn — the input goes to the console, never to a guess.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { BodyNumbers as Numbers, DrawnView, FigureBuild } from '../../lib/body-figure';
import {
  BUILD_BUTTON, bodyDrawing, buildLine, chosenBuild,
  type Provenance, type RecordedGender,
} from '../../lib/body-view';
import type { MeasurementUnit } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';
import { BodyNumbers } from './BodyNumbers';
import { StandInPhoto } from './StandInPhoto';

type Show = 'photo' | 'drawing';
const SHOWS: readonly Show[] = ['photo', 'drawing'];
const SHOW_LABEL: Record<Show, string> = { photo: 'Photo', drawing: 'Drawing' };
/** Where the Photo · Drawing choice is kept, per browser. */
export const SHOW_KEY = 'costume.body.show';

/**
 * Photo · Drawing — the stand-in photograph with the tapes on it, or the
 * figure drawn from the numbers. One tab stop, like the view switch.
 */
function ShowSwitch({ show, onShow }: { show: Show; onShow: (s: Show) => void }): React.ReactElement {
  const refs = useRef<Partial<Record<Show, HTMLButtonElement | null>>>({});
  const other = (s: Show): Show => (s === 'photo' ? 'drawing' : 'photo');
  return (
    <div className="bodyv__views bodyv__shows" role="radiogroup" aria-label="Show the body as" data-testid="body-shows">
      {SHOWS.map((s) => (
        <button
          key={s}
          ref={(el) => { refs.current[s] = el; }}
          type="button"
          role="radio"
          aria-checked={show === s}
          tabIndex={show === s ? 0 : -1}
          className={`bodyv__view${show === s ? ' is-on' : ''}`}
          data-testid={`body-show-${s}`}
          onClick={() => onShow(s)}
          onKeyDown={(e) => {
            if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
              e.preventDefault();
              const next = other(show);
              onShow(next);
              refs.current[next]?.focus();
            }
          }}
        >
          {SHOW_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

const VIEWS: readonly DrawnView[] = ['front', 'side', 'back'];
const VIEW_LABEL: Record<DrawnView, string> = { front: 'Front', side: 'Side', back: 'Back' };
const BUILDS: readonly FigureBuild[] = ['man', 'woman', 'child'];

/**
 * Front · Side · Back as ONE tab stop: the chosen view takes the focus, and
 * the arrow keys move the choice — the radio-group pattern, not three stops.
 */
function ViewSwitch({ view, onView }: { view: DrawnView; onView: (v: DrawnView) => void }): React.ReactElement {
  const refs = useRef<Partial<Record<DrawnView, HTMLButtonElement | null>>>({});
  const move = (step: number): void => {
    const next = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length];
    if (next === undefined) return;
    onView(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="bodyv__views" role="radiogroup" aria-label="View" data-testid="body-views">
      {VIEWS.map((v) => (
        <button
          key={v}
          ref={(el) => { refs.current[v] = el; }}
          type="button"
          role="radio"
          aria-checked={view === v}
          tabIndex={view === v ? 0 : -1}
          className={`bodyv__view${view === v ? ' is-on' : ''}`}
          data-testid={`body-view-${v}`}
          onClick={() => onView(v)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          }}
        >
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  );
}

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
  readable = true, onRetry,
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
}): React.ReactElement {
  const [view, setView] = useState<DrawnView>('front');
  /* A stand-in photograph first, where there is one: a costume department reads
     bodies, not diagrams. The drawing is one press away, and the choice is
     remembered in this browser — a save remounts this view, and a choice that
     reset on every save would be a choice nobody could keep. */
  const [show, setShowState] = useState<Show>('photo');
  useEffect(() => {
    try {
      const kept = window.localStorage.getItem(SHOW_KEY);
      if (kept === 'photo' || kept === 'drawing') setShowState(kept);
    } catch { /* storage refused: the default stands */ }
  }, []);
  const setShow = (s: Show): void => {
    setShowState(s);
    try { window.localStorage.setItem(SHOW_KEY, s); } catch { /* storage refused: this page only */ }
  };
  const [changing, setChanging] = useState(false);
  const drawing = useMemo(
    () => bodyDrawing(numbers, chosenBuild(storedBuild, gender), view),
    [numbers, storedBuild, gender, view],
  );

  /* A stand-in photograph exists for an adult woman's or man's build only — a
     child's body is drawn, never photographed (lib/stand-ins.ts). */
  const photoKind = drawing.state === 'drawn' && (drawing.chosen.build === 'woman' || drawing.chosen.build === 'man')
    ? drawing.chosen.build : null;
  const photoShown = photoKind !== null && show === 'photo';

  /* A refused number goes to the console with what was asked, once per input. */
  const failedReason = drawing.state === 'failed' ? drawing.reason : null;
  useEffect(() => {
    if (failedReason !== null) console.error('[body] the figure could not be drawn:', failedReason, numbers);
  }, [failedReason, numbers]);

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

  return (
    <section className="bodyv" data-testid="body-view" data-state={drawing.state} data-whose={whose}>
      <header className="bodyv__head">
        <div>
          <h3 className="bodyv__title">Body</h3>
          <p className="bodyv__kicker">{photoShown ? 'These measurements on a stand-in' : 'Drawn from these measurements'}</p>
        </div>
        {unsaved ? <span className="bodyv__unsaved" data-testid="body-unsaved">Unsaved</span> : null}
      </header>

      <div className="bodyv__switches">
        <ViewSwitch view={view} onView={setView} />
        {photoKind !== null ? <ShowSwitch show={show} onShow={setShow} /> : null}
      </div>

      {drawing.state === 'drawn' ? (
        <p className="bodyv__build" data-testid="body-build-line" data-build={drawing.chosen.build} data-why={drawing.chosen.why}>
          {buildLine(drawing.chosen, whose, photoShown ? 'Shown' : 'Drawn')}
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
      {drawing.state === 'drawn' && changing && onChooseBuild !== undefined ? <BuildButtons onChoose={choose} /> : null}

      <div className="bodyv__stage">
        {drawing.state === 'drawn' && photoKind !== null && photoShown
          ? <StandInPhoto kind={photoKind} numbers={numbers} unit={unit} view={view} />
          : null}
        {drawing.state === 'drawn' && (photoKind === null || show === 'drawing')
          ? <BodyFigure body={drawing.body} unit={unit} size="full" />
          : null}
        {drawing.state === 'unmeasured' ? (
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
