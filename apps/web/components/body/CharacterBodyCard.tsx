/**
 * THE BODY CARD BESIDE A CHARACTER'S MEASUREMENTS — the right-hand card of the
 * Measurements tab, where the client looks first.
 *
 * It used to be a small drawn outline whatever was known. Now:
 *
 *   - NO BODY CHOSEN, and no gender recorded: the outline, one sentence, and
 *     one choice — Show a woman / Show a man. Nothing is guessed: a stand-in
 *     of a guessed sex is the failure the mannequin was drawn to end.
 *   - A WOMAN'S OR A MAN'S BUILD (chosen here or on the Body view, or following
 *     the recorded gender): the stand-in PHOTOGRAPH, the figure closest to the
 *     measurements — or the regular figure until one is taken, and it says
 *     so — with a tape at every measured girth, Front · Side · Back, and
 *     Photo · Drawing, the same switch and the same remembered choice as the
 *     Body view's.
 *   - A CHILD'S BUILD: the drawing. A child is never photographed.
 *
 * The choice is stored on the character (0131 `build`, via its own route), so
 * it is there next visit and for every teammate, and the Body view, the
 * roster's card and "Open the fitting workspace" all read the same answer.
 * Choosing a body is not measuring, and nothing here counts it as one.
 */
'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { BodyNumbers, DrawnView, FigureBuild } from '../../lib/body-figure';
import { chosenBuild, type RecordedGender } from '../../lib/body-view';
import { KIND_LABEL, standInKindOfBuild, type StandInKind } from '../../lib/stand-ins';
import type { MeasurementUnit } from '../../lib/units';
import { ShowSwitch, ViewSwitch, useBodyShow } from './BodySwitches';
import { StandInPhoto } from './StandInPhoto';

const KINDS: readonly StandInKind[] = ['woman', 'man'];

export function CharacterBodyCard({ characterId, name, numbers, storedBuild, gender, unit, archived, drawing, footer }: {
  characterId: string;
  name: string;
  /** The live numbers, in centimetres: the tapes move as the table is saved. */
  numbers: BodyNumbers;
  storedBuild: FigureBuild | null;
  gender: RecordedGender | null;
  unit: MeasurementUnit;
  archived: boolean;
  /** The drawn figure, shown for Drawing and for a child. */
  drawing: React.ReactNode;
  /** What stands under the body: the size suggestion. */
  footer?: React.ReactNode;
}): React.ReactElement {
  const router = useRouter();
  const [show, setShow] = useBodyShow();
  const [view, setView] = useState<DrawnView>('front');
  /* The choice made here, shown at once; the page's own read replaces it on refresh. */
  const [picked, setPicked] = useState<FigureBuild | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = chosenBuild(picked ?? storedBuild, gender);
  const kind = chosen === null ? null : standInKindOfBuild(chosen.build);
  const photo = kind !== null && show === 'photo';

  const choose = async (next: StandInKind): Promise<void> => {
    setBusy(true);
    setError(null);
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
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const state = chosen === null ? 'choose' : kind === null ? 'child' : photo ? 'photo' : 'drawing';
  const other: StandInKind | null = kind === 'woman' ? 'man' : kind === 'man' ? 'woman' : null;

  return (
    <div className="pc-card pc-bodycard" data-testid="pc-body" data-state={state} data-build={chosen?.build ?? ''}>
      <div className="pc-row pc-bodycard__head">
        <div className="pc-lab">Body</div>
        <span className="pc-sp" />
        {kind !== null ? <ShowSwitch show={show} onShow={setShow} testIdPrefix="pc-body" /> : null}
      </div>

      {chosen === null ? (
        <div className="pc-bodycard__choose" data-testid="pc-body-choose">
          <div className="pc-bodycard__ghost" aria-hidden="true">{drawing}</div>
          <p className="pc-bodycard__ask">See {name}’s measurements on a stand-in photograph.</p>
          <p className="pc-bodycard__why">
            {gender === null ? `Nobody has recorded ${name}’s gender, so no body is guessed.` : 'No body is guessed from the recorded gender.'} Choose one:
          </p>
          <div className="pc-bodycard__kinds" role="group" aria-label={`Body to show ${name} on`}>
            {KINDS.map((k) => (
              <button key={k} type="button" className="pc-pri" disabled={busy || archived}
                onClick={() => void choose(k)} data-testid={`pc-body-show-${k}`}>
                Show a {KIND_LABEL[k].toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      ) : kind === null ? (
        <div className="pc-bodycard__drawing" data-testid="pc-body-drawing">
          {drawing}
          <p className="pc-bodycard__line">A child’s build is drawn, never photographed.</p>
        </div>
      ) : photo ? (
        <div className="pc-bodycard__photo">
          <StandInPhoto kind={kind} numbers={numbers} unit={unit} view={view} />
          <ViewSwitch view={view} onView={setView} testIdPrefix="pc-body" />
        </div>
      ) : (
        <div className="pc-bodycard__drawing" data-testid="pc-body-drawing">{drawing}</div>
      )}

      {chosen !== null && kind !== null ? (
        <p className="pc-bodycard__line" data-testid="pc-body-build" data-why={chosen.why}>
          {chosen.why === 'gender' ? `A ${KIND_LABEL[kind].toLowerCase()}, from ${name}’s recorded gender` : `A ${KIND_LABEL[kind].toLowerCase()}, as chosen`}
          {other === null || archived ? null : (
            <>
              {' · '}
              <button type="button" className="pc-bodycard__switch" disabled={busy}
                onClick={() => void choose(other)} data-testid={`pc-body-show-${other}`}>
                Show a {KIND_LABEL[other].toLowerCase()} instead
              </button>
            </>
          )}
        </p>
      ) : null}

      {error === null ? null : <p className="pc-bodycard__error" role="alert" data-testid="pc-body-error">{error}</p>}
      {footer}
    </div>
  );
}
