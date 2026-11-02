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
  scenes, selectedId, onSelect, showNumbers, merge, actions,
}: {
  scenes: Scene[];
  selectedId: string | null;
  onSelect: (scene: Scene) => void;
  showNumbers: boolean;
  /**
   * Merge mode, or undefined in normal mode. The strip owns no merge state —
   * it asks per scene and reports toggles upward, because adjacency is a
   * property of the WHOLE list and only the owner of the list can compute it.
   */
  merge?: {
    isChecked: (scene: Scene) => boolean;
    blockedReason: (scene: Scene) => string | null;
    onToggle: (scene: Scene) => void;
  };
  /** Per-card actions. Absent in merge mode, where the card is a checkbox. */
  actions?: {
    busy: boolean;
    onApprove: (scene: Scene) => void;
    onReanalyse: (scene: Scene) => void;
  };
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

  /**
   * Keep the SELECTED card in view when selection moves by keyboard.
   *
   * Without this, arrowing past the window edge scrolls nothing and the
   * selection appears to vanish — the panel updates but the strip does not
   * follow, which reads as a bug rather than as virtualisation.
   *
   * ON THE COUNT, NOT THE ARRAY. Every edit reads the scenes back as a new array,
   * so depending on the array slid the strip back to the selected card whenever
   * anything was approved — away from the card just pressed, and from wherever
   * the designer had scrolled to. A selection that moved, or a list that grew or
   * shrank (a merge, an add, narrowing to one character), is what it follows.
   */
  useEffect(() => {
    const el = viewport.current;
    if (el === null || selectedId === null) return;
    const index = scenes.findIndex((s) => s.id === selectedId);
    if (index < 0) return;
    const left = index * STRIDE;
    const right = left + LAYOUT.cardWidth;
    if (left < el.scrollLeft) el.scrollTo({ left, behavior: 'smooth' });
    else if (right > el.scrollLeft + el.clientWidth) {
      el.scrollTo({ left: right - el.clientWidth, behavior: 'smooth' });
    }
  }, [selectedId, scenes.length]);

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
              showNumbers={showNumbers}
              {...(merge !== undefined || actions === undefined ? {} : {
                actions: {
                  busy: actions.busy,
                  onApprove: () => actions.onApprove(scene),
                  onReanalyse: () => actions.onReanalyse(scene),
                },
              })}
              {...(merge === undefined ? {} : {
                merge: {
                  checked: merge.isChecked(scene),
                  blockedReason: merge.blockedReason(scene),
                  onToggle: () => merge.onToggle(scene),
                },
              })}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
