/**
 * THE NUMBERS AS TYPED, FROM ONE PANEL OF A PAGE TO ANOTHER (22 Dec).
 *
 * A character's Measurements tab shows the body once, in the card at the top.
 * The longer form further down (CharacterBody) still edits the same numbers,
 * and its Body panel used to redraw beside it at every keystroke. It now
 * draws no body, so the form says what it holds — every number as typed, and
 * whether any of it is unsaved — and the card at the top draws that. Nothing
 * is stored: this is the page talking to itself, one character at a time.
 */
'use client';

import { useEffect, useState } from 'react';

import type { BodyNumbers } from '../../lib/body-figure';

const LIVE_EVENT = 'costume:body-live';

export interface LiveBody {
  characterId: string;
  numbers: BodyNumbers;
  unsaved: boolean;
}

/** Says what the form holds, whenever it changes. */
export function useBroadcastLiveBody(characterId: string, numbers: BodyNumbers, unsaved: boolean): void {
  const key = JSON.stringify(numbers);
  useEffect(() => {
    const detail: LiveBody = { characterId, numbers: JSON.parse(key) as BodyNumbers, unsaved };
    window.dispatchEvent(new CustomEvent<LiveBody>(LIVE_EVENT, { detail }));
  }, [characterId, key, unsaved]);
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

/** Renders nothing: mounted beside the form so a hook can run in its render callback. */
export function BroadcastLiveBody({ characterId, numbers, unsaved }: LiveBody): null {
  useBroadcastLiveBody(characterId, numbers, unsaved);
  return null;
}
