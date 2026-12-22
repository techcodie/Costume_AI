/**
 * THE BODY CARD BESIDE A CHARACTER'S MEASUREMENTS — the right-hand card of the
 * Measurements tab, and the ONE place on that tab where the body is chosen and
 * shown. The longer form further down keeps its readings, but draws no body
 * (BodyView `figure={false}`): one body on a page, not two copies of it.
 *
 *   - NO BODY CHOSEN, and no gender recorded: the outline, one sentence, and
 *     one choice — Show a woman / Show a man, or Draw a child. Nothing is
 *     guessed: a stand-in of a guessed sex is the failure the mannequin was
 *     drawn to end.
 *   - A WOMAN'S OR A MAN'S BUILD (chosen here, or following the recorded
 *     gender): the stand-in PHOTOGRAPH — the regular figure until a girth is
 *     measured, the closest figure once one is, a tape at each measured girth —
 *     or, under Drawing, the figure drawn from the numbers (lib/body-figure.ts).
 *     Front · Side · Back either way, and Photo · Drawing remembered in this
 *     browser (BodySwitches.tsx).
 *   - A CHILD'S BUILD: drawn, never photographed.
 *
 * The numbers are the table's, or — while somebody types in the form below —
 * the form's, as typed (LiveBody.ts), tagged Unsaved until that form saves.
 *
 * The choice is stored on the character (0131 `build`, via its own route), so
 * it is there next visit and for every teammate, and the Sizes card and "Open
 * the fitting workspace" read the same answer. Choosing a body is not
 * measuring, and nothing here counts it as one.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import type { BodyNumbers, DrawnBody, DrawnView, FigureBuild } from '../../lib/body-figure';
import { bodyDrawing, buildLine, chosenBuild, type RecordedGender } from '../../lib/body-view';
import { standInKindOfBuild } from '../../lib/stand-ins';
import type { MeasurementUnit } from '../../lib/units';
import { BodyFigure, BodyOutlineEmpty } from './BodyFigure';
import { ShowSwitch, ViewSwitch, useBodyShow } from './BodySwitches';
import { sendBuildChoice, useLiveBody } from './LiveBody';
import { StandInPhoto } from './StandInPhoto';

/** The three bodies a person may choose, in the order they are offered, and what each button says. */
const CHOICES: readonly { build: FigureBuild; label: string }[] = [
  { build: 'woman', label: 'Show a woman' },
  { build: 'man', label: 'Show a man' },
  { build: 'child', label: 'Draw a child' },
];

/**
 * The croquis frame is as tall for everyone, so a shorter body — a child's —
 * stands high in it over an empty floor. Beside the numbers that floor is the
 * scale an adult would be read against; here there is no second figure, so the
 * frame stops just under the ground line. Only the frame changes: the body, its
 * marks and its height rule are drawn exactly as everywhere else.
 */
function toTheGround(body: DrawnBody): DrawnBody {
  const [x = 0, y = 0, w = 200, h = 250] = body.viewBox.trim().split(/\s+/).map(Number);
  const g = body.ellipses.ground;
  const floor = Math.ceil(Math.max(g.cy + g.ry, body.height?.bottom ?? 0) + 6);
  return floor >= y + h ? body : { ...body, viewBox: `${x} ${y} ${w} ${floor - y}` };
}

export function CharacterBodyCard({ characterId, name, numbers, storedBuild, gender, unit, archived, ghost, footer }: {
  characterId: string;
  name: string;
  /** The table's numbers, in centimetres. */
  numbers: BodyNumbers;
  storedBuild: FigureBuild | null;
  gender: RecordedGender | null;
  unit: MeasurementUnit;
  archived: boolean;
  /** The faint figure behind the choice, before any body is chosen. */
  ghost: React.ReactNode;
  /** What stands under the body: the size suggestion. */
  footer?: React.ReactNode;
}): React.ReactElement {
  const router = useRouter();
  const [show, setShow] = useBodyShow();
  const [view, setView] = useState<DrawnView>('front');
  /* The choice made here, shown at once; the page's own read replaces it on refresh. */
  const [picked, setPicked] = useState<FigureBuild | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* The numbers typed in the form below win until the table here saves again. */
  const live = useLiveBody(characterId, JSON.stringify(numbers));
  const shown = live?.numbers ?? numbers;
  const unsaved = live?.unsaved ?? false;

  /* Chosen here and stored, until the refresh brings it back; else the form's draft; else the page's read. */
  const draftBuild = live?.build ?? null;
  const chosen = useMemo(() => chosenBuild(picked ?? draftBuild ?? storedBuild, gender), [picked, draftBuild, storedBuild, gender]);
  const drawing = useMemo(() => bodyDrawing(shown, chosen, view), [shown, chosen, view]);
  const kind = chosen === null ? null : standInKindOfBuild(chosen.build);
  const photo = kind !== null && show === 'photo' && (drawing.state === 'drawn' || drawing.state === 'unmeasured');

  /* A refused number goes to the console with what was asked, once per input (as the Body view does). */
  const failedReason = drawing.state === 'failed' ? drawing.reason : null;
  useEffect(() => {
    if (failedReason !== null) console.error('[body] the figure could not be drawn:', failedReason, shown);
  }, [failedReason, shown]);

  const choose = async (next: FigureBuild): Promise<void> => {
    setError(null);
    if (unsaved) {
      /* The form below holds typing nobody saved, and storing this choice would
         refresh the page and start that form again from the saved numbers. So
         the choice goes into its draft, tagged Unsaved with the rest, and its
         Save keeps both (LiveBody.ts). */
      setPicked(null);
      setChanging(false);
      sendBuildChoice(characterId, next);
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/characters/${characterId}/build`, {
        method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ build: next }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({})) as { error?: unknown };
        setError(typeof body.error === 'string' ? body.error : 'The choice could not be saved. Try again.');
        return;
      }
      setPicked(next);
      setChanging(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const state = chosen === null ? 'choose' : kind === null ? 'child' : photo ? 'photo' : 'drawing';
  const choices = (current: FigureBuild | null): React.ReactElement => (
    <div className="pc-bodycard-kinds" role="group" aria-label={`Body to show ${name} on`} data-testid="pc-body-kinds">
      {CHOICES.map((c) => (
        <button key={c.build} type="button" className={c.build === 'child' ? 'pc-bodycard-child' : 'pc-pri'}
          disabled={busy || archived || c.build === current} aria-pressed={c.build === current}
          onClick={() => void choose(c.build)} data-testid={`pc-body-show-${c.build}`}>
          {c.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="pc-card pc-bodycard" data-testid="pc-body" data-state={state} data-build={chosen?.build ?? ''}
      data-drawing={drawing.state}>
      <div className="pc-row pc-bodycard-head">
        <div className="pc-lab">Body</div>
        {unsaved ? <span className="bodyv__unsaved" data-testid="body-unsaved">Unsaved</span> : null}
        <span className="pc-sp" />
        {kind !== null ? <ShowSwitch show={show} onShow={setShow} testIdPrefix="pc-body" /> : null}
      </div>

      {chosen === null ? (
        <div className="pc-bodycard-choose" data-testid="pc-body-choose">
          <div className="pc-bodycard-ghost" aria-hidden="true">{ghost}</div>
          <p className="pc-bodycard-ask">See {name}’s measurements on a stand-in photograph.</p>
          <p className="pc-bodycard-why">
            {gender === null ? `Nobody has recorded ${name}’s gender, so no body is guessed.` : 'No body is guessed from the recorded gender.'} Choose one:
          </p>
          {choices(null)}
          <p className="pc-bodycard-line">A child is drawn, never photographed.</p>
        </div>
      ) : (
        <div className="pc-bodycard-body">
          {photo && kind !== null ? <StandInPhoto kind={kind} numbers={shown} unit={unit} view={view} /> : null}
          {!photo && drawing.state === 'drawn' ? <BodyFigure body={toTheGround(drawing.body)} unit={unit} size="full" /> : null}
          {!photo && drawing.state === 'unmeasured' ? (
            <div className="bodyv__empty-state" data-testid="body-unmeasured">
              <BodyOutlineEmpty size="full" label="Not measured yet" />
              <p>Not measured yet — type the first measurement and the body appears.</p>
            </div>
          ) : null}
          {drawing.state === 'failed' ? (
            <div className="bodyv__empty-state" role="alert" data-testid="body-failed">
              <p>This body could not be drawn — the numbers are saved and listed below.</p>
            </div>
          ) : null}
          <ViewSwitch view={view} onView={setView} testIdPrefix="pc-body" />
        </div>
      )}

      {chosen !== null ? (
        <p className="pc-bodycard-line" data-testid="pc-body-build" data-build={chosen.build} data-why={chosen.why}>
          {buildLine(chosen, 'character', photo ? 'Shown' : 'Drawn')}
          {kind === null ? ' — a child is drawn, never photographed' : null}
          {archived ? null : (
            <>
              {' · '}
              <button type="button" className="pc-bodycard-switch" aria-expanded={changing}
                onClick={() => setChanging((c) => !c)} data-testid="pc-body-change">
                Change
              </button>
            </>
          )}
        </p>
      ) : null}
      {chosen !== null && changing && !archived ? choices(chosen.build) : null}

      {error === null ? null : <p className="pc-bodycard-error" role="alert" data-testid="pc-body-error">{error}</p>}
      {footer}
    </div>
  );
}
