'use client';

/**
 * THE PART OF SCENE STUDIO'S HEAD THAT DEPENDS ON THE SCRIPT: the composer's character names and the bar of figures.
 * Drawn first from what the server read (lib/scene-hero.ts); then, whenever the studio announces another script — an
 * upload, a draft switch — read again for that script, so the bar never says "—" over a sheet full of scenes.
 *
 * While they are read each figure is "…" (`data-state="reading"`): the last script's numbers under the new script's
 * name would be a stale claim, and a blank would read as a script with nothing in it. A read that fails leaves every
 * figure "—", the head's rule for a figure it could not read, never the last script's.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { HeroFigures } from '../../lib/scene-hero';
import { useShownScript } from '../ScriptCrumb';
import { SceneComposer } from './SceneComposer';

export function SceneHeroLive({ initial, filename, chips }: {
  initial: HeroFigures;
  filename: string | null;
  chips: { label: string; value: string }[];
}): React.ReactElement {
  const shown = useShownScript(initial.scriptId === null ? null : { id: initial.scriptId, filename });
  const shownId = shown?.id ?? null;
  const [figures, setFigures] = useState(initial);
  const [state, setState] = useState<'read' | 'reading' | 'unread'>('read');

  useEffect(() => {
    if (shownId === figures.scriptId) return undefined;
    let live = true;
    setState('reading');
    void fetch(`/api/scene-hero?script=${encodeURIComponent(shownId ?? '')}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? await r.json() as HeroFigures : null))
      .catch(() => null)
      .then((next) => {
        if (!live) return;
        // Kept only if it is the figures of the script still on screen: an answer for one a later switch replaced is dropped.
        if (next === null || next.scriptId !== shownId) {
          setFigures((was) => ({ scriptId: shownId, names: [], tiles: was.tiles.map((t) => ({ ...t, value: '—', title: 'Not read after the script changed. Reload to try again.' })) }));
          setState('unread');
          return;
        }
        setFigures(next);
        setState('read');
      });
    return () => { live = false; };
  }, [shownId, figures.scriptId]);

  return (
    <>
      <SceneComposer names={figures.names} chips={chips} hasScript={figures.scriptId !== null} />
      <div className="ss-ab" data-testid="ss-stats" data-script={figures.scriptId ?? ''} data-state={state} aria-busy={state === 'reading'}>
        {(state === 'reading' ? figures.tiles.map((t) => ({ ...t, value: '…', title: 'Reading…' })) : figures.tiles).map((t) => (
          <Link key={t.label} href={t.href} className="ss-a" title={t.title} data-testid={t.testid}><b>{t.value}</b><span>{t.label}</span></Link>
        ))}
      </div>
    </>
  );
}
