/**
 * THE NUMBERS AS TYPED, FROM ONE PANEL OF A PAGE TO ANOTHER (22 Dec).
 *
 * A character's Measurements tab shows the body once, in the card at the top.
 * The longer form further down (CharacterBody) still edits the same numbers,
 * and its Body panel used to redraw beside it at every keystroke. It now
 * draws no body, so the form says what it holds — every number as typed, the
 * build in its draft, and whether any of it is unsaved — and the card at the
 * top draws that. Nothing is stored: this is the page talking to itself, one
 * character at a time.
 *
 * The other way round, ONE thing: a body chosen in the card while the form
 * holds unsaved typing. Storing the choice at once refreshes the page, and the
 * refresh starts the form again from the saved numbers — the typing would be
 * gone. So the card hands the choice to the form instead, which keeps it with
 * the typing until Save, as the Body view beside the form always did
 * (MeasurementsForm `chooseBuild`).
 */
'use client';

import { useEffect, useState } from 'react';

import type { BodyNumbers, FigureBuild } from '../../lib/body-figure';

const LIVE_EVENT = 'costume:body-live';
const CHOOSE_EVENT = 'costume:body-choose';

export interface LiveBody {
  characterId: string;
  numbers: BodyNumbers;
  unsaved: boolean;
  /** The build in the form's draft — saved, or chosen and waiting for Save. */
  build: FigureBuild | null;
}

interface BuildChoice { characterId: string; build: FigureBuild }

/** Says what the form holds, whenever it changes. */
export function useBroadcastLiveBody(characterId: string, numbers: BodyNumbers, unsaved: boolean, build: FigureBuild | null): void {
  const key = JSON.stringify(numbers);
  useEffect(() => {
    const detail: LiveBody = { characterId, numbers: JSON.parse(key) as BodyNumbers, unsaved, build };
    window.dispatchEvent(new CustomEvent<LiveBody>(LIVE_EVENT, { detail }));
  }, [characterId, key, unsaved, build]);
}

/**
 * The latest numbers the form below said it holds for this character, or null.
 * Forgotten whenever `resetKey` changes — the card's own table saved, so its
 * numbers are newer than anything the form said before.
 */
export function useLiveBody(characterId: string, resetKey: string): LiveBody | null {
  const [live, setLive] = useState<LiveBody | null>(null);
  useEffect(() => { setLive(null); }, [resetKey]);
  useEffect(() => {
    const on = (e: Event): void => {
      const detail = (e as CustomEvent<LiveBody>).detail;
      if (detail.characterId === characterId) setLive(detail);
    };
    window.addEventListener(LIVE_EVENT, on);
    return () => window.removeEventListener(LIVE_EVENT, on);
  }, [characterId]);
  return live;
}

/** The card's side: give the form a body chosen while its typing is unsaved. */
export function sendBuildChoice(characterId: string, build: FigureBuild): void {
  window.dispatchEvent(new CustomEvent<BuildChoice>(CHOOSE_EVENT, { detail: { characterId, build } }));
}

/** The form's side: take a body chosen in the card into the draft. */
function useTakeBuildChoice(characterId: string, onChoose: (build: FigureBuild) => void): void {
  useEffect(() => {
    const on = (e: Event): void => {
      const detail = (e as CustomEvent<BuildChoice>).detail;
      if (detail.characterId === characterId) onChoose(detail.build);
    };
    window.addEventListener(CHOOSE_EVENT, on);
    return () => window.removeEventListener(CHOOSE_EVENT, on);
  }, [characterId, onChoose]);
}

/** Renders nothing: mounted beside the form so its hooks can run in the form's render callback. */
export function BroadcastLiveBody({ characterId, numbers, unsaved, build, onChooseBuild }: LiveBody & {
  onChooseBuild: (build: FigureBuild) => void;
}): null {
  useBroadcastLiveBody(characterId, numbers, unsaved, build);
  useTakeBuildChoice(characterId, onChooseBuild);
  return null;
}
