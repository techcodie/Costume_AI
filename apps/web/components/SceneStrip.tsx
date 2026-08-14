/**
 * The contact sheet — horizontally virtualised.
 *
 * 134 cards for a feature, 1,500+ for a twelve-episode series. Rendering all of
 * them mounts that many DOM subtrees and janks a designer's laptop on every
 * scroll; the prototype could get away with six.
 *
 * Hand-rolled rather than adding a virtualisation dependency: the requirement
 * here is a fixed-width horizontal window, which is an offset and a slice. A
 * library would earn its place for variable heights or nested scrolling and
 * neither applies.
 *
 * OVERSCAN exists so a fast scroll does not reveal blank space before React
 * catches up. Four cards either side is roughly half a viewport at this width.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { LAYOUT } from '../lib/tokens';
import type { Scene } from '../lib/api';
import { SceneCard } from './SceneCard';

const OVERSCAN = 4;
const STRIDE = LAYOUT.cardWidth + LAYOUT.cardGap;

export function SceneStrip({
  scenes, selectedId, onSelect,
}: {
  scenes: Scene[];
  selectedId: string | null;
  onSelect: (scene: Scene) => void;
}): React.ReactElement {
  const viewport = useRef<HTMLDivElement | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = viewport.current;
    if (el === null) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollLeft(e.currentTarget.scrollLeft);
  }, []);

  // Before the first measurement, render a modest window rather than nothing:
  // a zero-width viewport would otherwise render an empty strip on first paint,
  // which is indistinguishable from having no scenes.
  const visibleCount = width === 0 ? 8 : Math.ceil(width / STRIDE);
  const first = Math.max(0, Math.floor(scrollLeft / STRIDE) - OVERSCAN);
  const last = Math.min(scenes.length, first + visibleCount + OVERSCAN * 2);
  const window = scenes.slice(first, last);

  return (
    <div
      className="strip"
      ref={viewport}
      onScroll={onScroll}
      data-testid="scene-strip"
      data-total={scenes.length}
      data-rendered={window.length}
    >
      <div className="strip__runway" style={{ width: scenes.length * STRIDE }}>
        {window.map((scene, i) => (
          <div
            key={scene.id}
            className="strip__slot"
            style={{ left: (first + i) * STRIDE, width: LAYOUT.cardWidth }}
          >
            <SceneCard
              scene={scene}
              selected={scene.id === selectedId}
              onSelect={() => onSelect(scene)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
