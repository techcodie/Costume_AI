'use client';

/**
 * THE FEATURE SWITCHES, AS A SCREEN SEES THEM — Update 5, Prompt 16e.
 *
 * The server enforces every switch (503 with FEATURE_OFF); a screen reads
 * GET /api/features and shows the same sentence where the feature lives,
 * instead of a button that would only be refused. Unread is not "off": until
 * the switches are read, a screen shows its button as before, and the
 * server's answer stays the guard.
 */
import { useEffect, useState } from 'react';

export const FEATURE_OFF = 'This is turned off for now by the CostumeAI team — your work is safe.';

export type FeatureKey = 'aiText' | 'aiImages' | 'transcription' | 'publicBoards' | 'payments' | 'signUps' | 'emailSending' | 'aiBoardImages' | 'aiVoice';

export function useFeatures(): Partial<Record<FeatureKey, boolean>> {
  const [features, setFeatures] = useState<Partial<Record<FeatureKey, boolean>>>({});
  useEffect(() => {
    let live = true;
    void fetch('/api/features', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { features?: Partial<Record<FeatureKey, boolean>> } | null) => { if (live && body?.features !== undefined) setFeatures(body.features); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return features;
}

/** True only when the server has said this switch is off. */
export function isOff(features: Partial<Record<FeatureKey, boolean>>, key: FeatureKey): boolean {
  return features[key] === false;
}
