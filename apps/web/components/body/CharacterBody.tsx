/**
 * A CHARACTER'S MEASUREMENTS AND BODY, side by side (Update 5, Prompt 14c,
 * placement 1). Body-simulation work requested by techcodie (Update 5,
 * Prompt 14).
 *
 * The form keeps the numbers; the Body view beside it draws them as they are
 * typed, from the form's own state, and the build it is drawn on is chosen
 * there and stored with them. A client component because the form hands the
 * view a function to choose the build, and a server page cannot pass one.
 */
'use client';

import type { CharacterMeasurements } from '../../lib/api';
import type { RecordedGender } from '../../lib/body-view';
import { MeasurementsForm } from '../MeasurementsForm';
import { BodyView } from './BodyView';
import { BroadcastLiveBody } from './LiveBody';
import { OpenFitting } from './OpenFitting';

export interface CopiedFrom {
  performerName: string | null;
  copiedAt: string;
  editedSince: boolean;
}

export function CharacterBody({ characterId, initial, gender, copiedFrom, actions, figure = true }: {
  characterId: string;
  initial: CharacterMeasurements | null;
  gender: RecordedGender | null;
  /** Where the sizes came from when they were copied from an actor (0091). */
  copiedFrom: CopiedFrom | null;
  actions?: React.ReactNode;
  /**
   * False where the page shows the body elsewhere (the Measurements tab's card):
   * the panel beside the form is then its readings only, and what the form
   * holds as typed is said to that card (LiveBody.ts) so the one body moves
   * with the keystroke. A body chosen in the card while this form is unsaved
   * comes back here, into the draft, and is saved with the typing.
   */
  figure?: boolean;
}): React.ReactElement {
  return (
    <MeasurementsForm
      key={initial?.updatedAt ?? 'unmeasured'}
      characterId={characterId}
      initial={initial}
      aside={(live) => (
        <>
        {figure ? null : (
          <BroadcastLiveBody characterId={characterId} numbers={live.numbers} unsaved={live.dirty} build={live.build}
            onChooseBuild={live.chooseBuild} />
        )}
        <BodyView
          figure={figure}
          whose="character"
          numbers={live.numbers}
          storedBuild={live.build}
          gender={gender}
          unit={live.unit}
          unsaved={live.dirty}
          provenance={{
            measuredOn: live.measuredOn,
            measuredBy: live.measuredBy,
            copiedFrom: copiedFrom === null ? null : {
              name: copiedFrom.performerName,
              on: copiedFrom.copiedAt,
              editedSince: copiedFrom.editedSince,
            },
          }}
          sizes={live.sizes}
          onChooseBuild={live.chooseBuild}
          actions={(
            <>
              <OpenFitting characterId={characterId} />
              {/* The card a workshop receives, on paper (14f). Saved numbers
                  only: the sheet reads the record, not this form's typing. */}
              <a className="button button--ghost button--sm" href={`/characters/${characterId}/fit-card`} data-testid="body-fit-card">
                Print the fit card
              </a>
              {actions}
            </>
          )}
        />
        </>
      )}
    />
  );
}
