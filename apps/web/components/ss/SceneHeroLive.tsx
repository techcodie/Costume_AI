'use client';

/**
 * THE PART OF SCENE STUDIO'S HEAD THAT DEPENDS ON THE SCRIPT: the ask box's
 * character names. They follow an upload or a draft switch without a reload
 * (useHeroFigures.ts).
 *
 * The bar of figures that used to sit here moved under the tabs — sir's order
 * is head, ask box, tabs, figures, frames (his 10 December file) — and is drawn
 * by SceneFigures.tsx from the same read.
 */
import type { HeroFigures } from '../../lib/scene-hero';
import { SceneComposer } from './SceneComposer';
import { useHeroFigures } from './useHeroFigures';

export function SceneHeroLive({ initial, filename, chips }: {
  initial: HeroFigures;
  filename: string | null;
  chips: { label: string; value: string }[];
}): React.ReactElement {
  const { figures } = useHeroFigures(initial, filename);
  return <SceneComposer names={figures.names} chips={chips} hasScript={figures.scriptId !== null} />;
}
