/**
 * The filmstrip of scene frames — horizontally virtualised.
 *
 * 134 frames for a feature, 1,500+ for a twelve-episode series. Rendering all
 * of them mounts that many DOM subtrees and janks a designer's laptop on every
 * scroll; the prototype could get away with six.
 *
 * Hand-rolled rather than adding a virtualisation dependency: the requirement
 * here is a fixed-width horizontal window, which is an offset and a slice. A
 * library would earn its place for variable heights or nested scrolling and
 * neither applies.
 *
 * OVERSCAN exists so a fast scroll does not reveal blank space before React
 * catches up. Four frames either side is roughly half a viewport at this width.
 *
 * ── SIR'S ARROWS, AND A SELECTION NOTHING CLIPS ──
 *
 * His strip (`carw`, 2 and 10 December) has ‹ › either side of the frames.
 * They page the strip by what is on screen, less one frame so the reader keeps
 * their place, and they say when there is nowhere further to go.
 *
 * The frames sit EDGE pixels in from every side of the scroller. A selected
 * frame draws a ring outside its own box and a hovered one lifts; with the
 * first frame flush against the scroller's edge, both were cut off — the
 * selection looked broken exactly on the scene a reader opens first.
 *
 * ── SIR'S "+" AND "⇄" BETWEEN FRAMES ──
 *
 * His strip puts a narrow column after each frame: "+" adds a scene after it,
 * "⇄" merges it with the next. They are drawn only where the two frames side
 * by side ARE neighbours in the script — never in merge mode, and never on a
 * sheet narrowed by a find or a character, where "the next frame" is not the
 * next scene. The column widens the stride, so the window arithmetic below
 * reads one stride for both layouts.
 *
 * Where one cannot work it is drawn disabled, saying why: no "⇄" beside an
 * omitted scene or one added by hand, and no "+" after an added scene.
 */
'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';

import { LAYOUT } from '../lib/tokens';
import type { Scene } from '../lib/api';
import { addAfterRefusal, frameLabel, mergeRefusal, spokenLabel } from '../lib/scene-frame';
import { SceneCard } from './SceneCard';

const OVERSCAN = 4;
/** Room around the frames for the selection ring and the hover lift. Mirrored in studio-ss-app.css. */
const EDGE = 8;
/** Sir's `.gap` column between two frames, with the strip's own gap either side of it. */
const GAP_COLUMN = 30;

/** Sir's "+" and "⇄" after each frame: what they do, and whether a write is already under way. */
export interface StripGaps {
  busy: boolean;
  onAddAfter: (scene: Scene) => void;
  onMergeWithNext: (scene: Scene, next: Scene) => void;
}

/** From one frame's left edge to the next one's: the frame, its gap, and sir's column when it is drawn. */
export function stripStride(withGaps: boolean): number {
  return LAYOUT.cardWidth + LAYOUT.cardGap + (withGaps ? GAP_COLUMN + LAYOUT.cardGap : 0);
}

/** Smooth unless the reader asked for less motion. */
function motion(): ScrollBehavior {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
}

export function SceneStrip({
  scenes, selectedId, onSelect, showNumbers, merge, actions, gaps,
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
  /** Per-frame actions. Absent in merge mode, where the frame is a checkbox. */
  actions?: {
    busy: boolean;
    onApprove: (scene: Scene) => void;
    onReanalyse: (scene: Scene) => void;
  };
  /**
   * Sir's "+" and "⇄" after each frame, or undefined where they would lie:
   * merge mode, and a sheet narrowed by a find or a character. Given only for
   * the whole script in its own order, so the frame after a frame is the scene
   * after it.
   */
  gaps?: StripGaps;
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

  const stride = stripStride(gaps !== undefined);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollLeft(e.currentTarget.scrollLeft);
  }, []);

  /*
   * A SHORTER LIST MOVES THE SCROLL WITHOUT A SCROLL OF ITS OWN. Narrowing the
   * strip (a find, one character) while it is scrolled far along shrinks the
   * runway, and the browser pulls the scroll position back inside it. The
   * window below is computed from the position last REPORTED, so if no scroll
   * event reports the pull-back it would slice past the end of the list and
   * draw an empty strip. Read the position again whenever the count changes,
   * and whenever the stride does: sir's column closing shortens the runway too.
   */
  useEffect(() => {
    const el = viewport.current;
    if (el !== null) setScrollLeft(el.scrollLeft);
  }, [scenes.length, stride]);

  /** The whole strip's width: every frame, the gaps between them, and the edge either side. */
  const runway = Math.max(0, scenes.length * stride - LAYOUT.cardGap) + 2 * EDGE;

  // Before the first measurement, render a modest window rather than nothing:
  // a zero-width viewport would otherwise render an empty strip on first paint,
  // which is indistinguishable from having no scenes.
  const visibleCount = width === 0 ? 8 : Math.ceil(width / stride);
  const first = Math.max(0, Math.floor(Math.max(0, scrollLeft - EDGE) / stride) - OVERSCAN);
  const last = Math.min(scenes.length, first + visibleCount + OVERSCAN * 2);
  const window = scenes.slice(first, last);

  /* Whether there is anywhere further to go, from what is already measured. */
  const atStart = scrollLeft <= 1;
  const atEnd = width > 0 ? scrollLeft + width >= runway - 1 : runway <= 2 * EDGE;

  const page = useCallback((direction: 1 | -1) => {
    const el = viewport.current;
    if (el === null) return;
    el.scrollBy({ left: direction * Math.max(stride, el.clientWidth - stride), behavior: motion() });
  }, [stride]);

  /**
   * Keep the SELECTED frame in view when selection moves by keyboard.
   *
   * Without this, arrowing past the window edge scrolls nothing and the
   * selection appears to vanish — the panel updates but the strip does not
   * follow, which reads as a bug rather than as virtualisation.
   *
   * ON THE COUNT, NOT THE ARRAY. Every edit reads the scenes back as a new array,
   * so depending on the array slid the strip back to the selected frame whenever
   * anything was approved — away from the frame just pressed, and from wherever
   * the designer had scrolled to. A selection that moved, or a list that grew or
   * shrank (a merge, an add, narrowing to one character), is what it follows.
   *
   * The span scrolled to includes the EDGE either side, so the ring shows.
   * And on the stride: sir's column appearing or going (a merge started from
   * "⇄") moves every frame, so the selected one is brought back into view.
   */
  useEffect(() => {
    const el = viewport.current;
    if (el === null || selectedId === null) return;
    const index = scenes.findIndex((s) => s.id === selectedId);
    if (index < 0) return;
    const left = index * stride;
    const right = left + LAYOUT.cardWidth + 2 * EDGE;
    if (left < el.scrollLeft) el.scrollTo({ left, behavior: motion() });
    else if (right > el.scrollLeft + el.clientWidth) {
      el.scrollTo({ left: right - el.clientWidth, behavior: motion() });
    }
    /*
     * FOCUS FOLLOWS A KEYBOARD STEP. Arrowing from a focused frame moves the
     * selection; the frame that had focus may then scroll out of the rendered
     * window and unmount, which drops focus to the page and loses the reader's
     * place. So when focus was on a frame, it moves to the selected one — found
     * by its scene id, never by where it sits in the window.
     */
    const active = document.activeElement;
    if (active instanceof HTMLElement && el.contains(active)) {
      const target = el.querySelector<HTMLElement>(
        `[data-scene-id="${CSS.escape(selectedId)}"] .scene-frame__pic, [data-scene-id="${CSS.escape(selectedId)}"] .scene-card__omitted-open`,
      );
      if (target !== null && target !== active && active.closest('[data-scene-id]') !== null) {
        target.focus({ preventScroll: true });
      }
    }
  }, [selectedId, scenes.length, stride]);

  return (
    <div className="strip-frame">
      <button
        type="button"
        className="strip-arrow is-prev"
        data-testid="strip-prev"
        aria-label="Earlier scenes"
        disabled={atStart}
        onClick={() => page(-1)}
      >
        <span aria-hidden="true">‹</span>
      </button>
      <div
        className="strip"
        ref={viewport}
        onScroll={onScroll}
        data-testid="scene-strip"
        data-total={scenes.length}
        data-rendered={window.length}
        data-stride={stride}
      >
        <div className="strip__runway" style={{ width: runway }}>
          {window.map((scene, i) => {
            const at = first + i;
            const next = gaps === undefined ? undefined : scenes[at + 1];
            return (
              <Fragment key={scene.id}>
                <div className="strip__slot" style={{ left: EDGE + at * stride, width: LAYOUT.cardWidth }}>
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
                {gaps !== undefined ? (
                  <GapColumn
                    scene={scene}
                    next={next}
                    showNumbers={showNumbers}
                    left={EDGE + at * stride + LAYOUT.cardWidth + LAYOUT.cardGap}
                    gaps={gaps}
                  />
                ) : null}
              </Fragment>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        className="strip-arrow is-next"
        data-testid="strip-next"
        aria-label="Later scenes"
        disabled={atEnd}
        onClick={() => page(1)}
      >
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}

/**
 * Sir's column after one frame: "+" adds a scene after it, "⇄" merges it with
 * the next. Each is named with the scenes it acts on, labelled exactly as
 * their frames label them, `#` included — the symbol alone says nothing.
 *
 * One that cannot work is disabled, and its title says why: the name stays the
 * action, so a screen reader hears what it would do and then why it will not.
 */
function GapColumn({
  scene, next, showNumbers, left, gaps,
}: {
  scene: Scene;
  /** The scene after this one in the script, or undefined after the last. */
  next: Scene | undefined;
  showNumbers: boolean;
  left: number;
  gaps: StripGaps;
}): React.ReactElement {
  const here = spokenLabel(frameLabel(scene, showNumbers));
  const there = next === undefined ? null : spokenLabel(frameLabel(next, showNumbers));
  const addName = `Add a scene after ${here}`;
  const addRefused = addAfterRefusal(scene);
  const mergeName = there === null ? null : `Merge ${here} and ${there}`;
  const mergeRefused = next === undefined ? null : mergeRefusal(scene) ?? mergeRefusal(next);
  return (
    <div className="strip__gap" data-testid="strip-gap" data-after={scene.id} style={{ left, width: GAP_COLUMN }}>
      <button
        type="button"
        className="strip__gap-button"
        data-testid="gap-add"
        aria-label={addName}
        title={addRefused === null ? addName : `Cannot add a scene after ${here}: ${addRefused}`}
        disabled={gaps.busy || addRefused !== null}
        onClick={() => { if (addRefused === null) gaps.onAddAfter(scene); }}
      >
        <span aria-hidden="true">+</span>
      </button>
      {next !== undefined && mergeName !== null && there !== null ? (
        <button
          type="button"
          className="strip__gap-button"
          data-testid="gap-merge"
          aria-label={mergeName}
          title={mergeRefused === null ? mergeName : `Cannot merge ${here} and ${there}: ${mergeRefused}`}
          disabled={gaps.busy || mergeRefused !== null}
          onClick={() => { if (mergeRefused === null) gaps.onMergeWithNext(scene, next); }}
        >
          <span aria-hidden="true">⇄</span>
        </button>
      ) : null}
    </div>
  );
}
