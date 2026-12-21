'use client';

/**
 * SIR'S BAR OF FIGURES, UNDER THE TABS — his order on the Scenes screen (10
 * December): head, ask box, tabs, then "14 scenes · 11 characters · …", then
 * the frames.
 *
 * Every figure is counted, not estimated (lib/scene-hero.ts says where each
 * comes from), and follows the script on screen: drawn first from what the
 * server read, then read again when the studio announces another script. While
 * they are read each figure is "…" (`data-state="reading"`); a read that fails
 * leaves "—", never the last script's numbers.
 */
import Link from 'next/link';

import type { HeroFigures } from '../../lib/scene-hero';
import { useHeroFigures } from './useHeroFigures';

export function SceneFigures({ initial, filename }: { initial: HeroFigures; filename: string | null }): React.ReactElement {
  const { figures, state } = useHeroFigures(initial, filename);
  const tiles = state === 'reading' ? figures.tiles.map((t) => ({ ...t, value: '…', title: 'Reading…' })) : figures.tiles;
  return (
    <div className="ss-ab" data-testid="ss-stats" data-script={figures.scriptId ?? ''} data-state={state} aria-busy={state === 'reading'}>
      {tiles.map((t) => (
        <Link key={t.label} href={t.href} className="ss-a" title={t.title} data-testid={t.testid}><b>{t.value}</b><span>{t.label}</span></Link>
      ))}
    </div>
  );
}
