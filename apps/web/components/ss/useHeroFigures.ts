'use client';

/**
 * SCENE STUDIO'S FIGURES, FOLLOWING THE SCRIPT ON SCREEN — read in one place for
 * the two parts of the page that show them: the ask box's character names (in
 * the head) and the bar of figures (under the tabs, in sir's order).
 *
 * Drawn first from what the server read (lib/scene-hero.ts); then, whenever the
 * studio announces another script — an upload, a draft switch — read again for
 * that script. Both parts ask at the same moment, so the read is SHARED: one
 * request per script, not one per part.
 *
 * While they are read the state is `reading`: the last script's numbers under
 * the new script's name would be a stale claim. A read that fails leaves every
 * figure "—", the head's rule for a figure it could not read, never the last
 * script's.
 */
import { useEffect, useState } from 'react';

import type { HeroFigures } from '../../lib/scene-hero';
import { useShownScript } from '../ScriptCrumb';

export type FiguresState = 'read' | 'reading' | 'unread';

/** In-flight reads by script id ('' = no script), so two parts asking together share one request. */
const inflight = new Map<string, Promise<HeroFigures | null>>();

function readFigures(scriptId: string | null): Promise<HeroFigures | null> {
  const key = scriptId ?? '';
  const pending = inflight.get(key);
  if (pending !== undefined) return pending;
  const read = fetch(`/api/scene-hero?script=${encodeURIComponent(key)}`, { cache: 'no-store' })
    .then(async (r) => (r.ok ? await r.json() as HeroFigures : null))
    .catch(() => null)
    .finally(() => { inflight.delete(key); });
  inflight.set(key, read);
  return read;
}

export function useHeroFigures(initial: HeroFigures, filename: string | null): { figures: HeroFigures; state: FiguresState } {
  const shown = useShownScript(initial.scriptId === null ? null : { id: initial.scriptId, filename });
  const shownId = shown?.id ?? null;
  const [figures, setFigures] = useState(initial);
  const [state, setState] = useState<FiguresState>('read');

  useEffect(() => {
    if (shownId === figures.scriptId) return undefined;
    let live = true;
    setState('reading');
    void readFigures(shownId).then((next) => {
      if (!live) return;
      // Kept only if it is the figures of the script still on screen: an answer for one a later switch replaced is dropped.
      if (next === null || next.scriptId !== shownId) {
        setFigures((was) => ({
          scriptId: shownId,
          names: [],
          tiles: was.tiles.map((t) => ({ ...t, value: '—', title: 'Not read after the script changed. Reload to try again.' })),
        }));
        setState('unread');
        return;
      }
      setFigures(next);
      setState('read');
    });
    return () => { live = false; };
  }, [shownId, figures.scriptId]);

  return { figures, state };
}
