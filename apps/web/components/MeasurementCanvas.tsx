/**
 * The measurement canvas — click two points, get a line, get a POM.
 *
 * ── THREE VIEWS, ONE WORKSPACE ──
 *
 * Front, side and back render SIMULTANEOUSLY, side by side, as three
 * independent panels sharing one tool state: "armed", the in-progress
 * pending point, the selected POM, grid visibility and zoom all live in the
 * PARENT (see MeasurementSpecEditor) and are handed to every panel alike, so
 * a measurement can start on any panel and the marker-label sequence — owned
 * entirely by the API, see `nextMarkerLabels` — never resets per panel. Each
 * panel still only ever draws the POMs whose `view` matches it; a POM's two
 * points live in exactly one panel's coordinate space, never split across
 * two, which is what keeps `specification_poms` a single `view` column
 * rather than one per point.
 *
 * ── THE GRID IS THE FALLBACK, NOT THE FEATURE ──
 *
 * No sketch, illustration, or reference asset ships with this repository —
 * checked across every branch's full history, not just the working tree —
 * so a neutral, honestly-scaled grid is what renders until a real reference
 * photo exists. `imageUrls[view]` is that photo: once a view has one, it
 * becomes that panel's background and the grid drops to a faint scale
 * reference over it rather than disappearing outright — the two points a
 * user clicks still resolve to grid units either way, so uploading a photo
 * changes nothing about how a measurement is calculated.
 *
 * ── THE SWAPPABLE BOUNDARY (see docs on MeasurementSpecEditor) ──
 *
 * This component knows pixels, grid units, and how to turn a click or a drag
 * into the latter. It does not know what a POM is, whether a value is
 * calculated or overridden, or how grading works — all of that lives in the
 * parent and the API. A future illustration editor replaces what this file
 * draws and keeps everything else in the feature unchanged, which is the
 * whole point of drawing the line here instead of in the editor.
 *
 * Coordinates in and out are GRID UNITS, never pixels — pixels are a
 * property of this one rendering; grid units are a property of the garment,
 * via the spec's scale, and survive a resize, an image upload, a zoom level,
 * or a future replacement of this canvas entirely. Zoom changes each panel's
 * RENDERED pixel size only; `toGrid` reads the panel's own live bounding box
 * on every click, so a click always lands on the same grid square regardless
 * of what the current zoom happens to be.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { SketchView, SpecificationPom } from '../lib/api';
import { toDisplay, type MeasurementUnit } from '../lib/units';

/** Smaller than a single-panel canvas would use — three panels share the
 * workspace's width, so the per-unit pixel size has to leave room for all
 * three rather than filling it alone. Zoom scales up from this baseline. */
const BASE_PX_PER_UNIT = 9;
const PANEL_GAP_PX = 16;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.15;
/** Fit's own ceiling, lower than MAX_ZOOM: fitting a single tall (40×56)
 * panel to available WIDTH alone, with no height budget in the calculation,
 * pushes the ratio toward MAX_ZOOM long before the panel looks reasonable —
 * enough to fill freed-up space without turning one panel into an oversized
 * poster. A user reaching for +/- past this is a deliberate choice; Fit
 * (manual or automatic, on a layout change) never makes that choice for them. */
const MAX_FIT_ZOOM = 1.7;
/**
 * How far the pointer must travel before a press counts as a drag, in CSS
 * pixels. The conventional click slop: a press and release on one spot moves
 * by a pixel or two and must not be recorded as an edit to a measurement.
 */
const DRAG_THRESHOLD_PX = 3;
/**
 * One arrow-key press moves a handle a TENTH OF A SQUARE in grid units — the
 * precision the coordinates are stored at (`round1`) — and Shift moves a whole
 * square. A drag-only handle is unusable without a mouse, and on a surface a
 * garment is cut from that is a professional failure, not a nicety.
 */
const KEY_STEP = 0.1;
const KEY_STEP_SHIFT = 1;
const ARROW: Readonly<Record<string, PendingPoint>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

/*
 * ══ THE GESTURE BELONGS TO THE POINTER, NOT TO THE PANEL ══
 *
 * A drag used to live in React state on the canvas, and its end was the
 * panel's own `onPointerUp`. That had a hole with two shapes: if the panel
 * re-rendered from scratch between the press and the release — a remount of
 * the section, a hot reload, anything that threw the subtree away — the
 * release arrived at a canvas whose state said no drag was in progress, and
 * the drop was discarded. A permanent console.warn sat on that line for
 * months because the condition could not be reproduced on demand; it was
 * reproduced on this surface by a rebuild landing mid-gesture, and the
 * warning said exactly what the design said it would: `dragging=null`.
 *
 * So the gesture is held HERE, at module level, outside any component's
 * lifetime, and its end is a listener on the WINDOW registered at pointerdown
 * and removed at pointerup. A panel can remount a hundred times during a drag;
 * the drop still commits, through whichever panel instance is mounted at the
 * moment of release (`panelHandles`). React state is written only so the
 * preview renders; nothing reads it to decide whether a drag exists.
 *
 * One gesture at a time, by construction: a second press while one is held
 * is ignored rather than starting a second drag the first would fight.
 */
interface GestureHandles {
  onMovePoints?: ((pomId: string, coords: { startX: number; startY: number; endX: number; endY: number }) => void) | undefined;
  onDragValue?: ((pomId: string, valueCm: number) => void) | undefined;
  setDragging: (d: DragState | null) => void;
  setDragPreview: (p: { start: PendingPoint; end: PendingPoint } | null) => void;
  scaleCmPerUnit: number;
  gridWidth: number;
  gridHeight: number;
}

/** The handles of whatever instance of each panel is mounted RIGHT NOW. */
const panelHandles = new Map<SketchView, GestureHandles>();

interface ActiveGesture {
  drag: DragState;
  pointerId: number;
  grab: { x: number; y: number; moved: boolean };
  /** The panel's box at pointerdown — the fallback when the panel is not in
   * the DOM at the moment a move or the release arrives. */
  rect: { left: number; top: number; width: number; height: number };
  stop: () => void;
}

let gesture: ActiveGesture | null = null;

/** The panel an SVG belongs to, found by its view rather than by a ref, so a
 * remounted panel is found as readily as the one the press landed on. */
function panelRect(view: SketchView, fallback: ActiveGesture['rect']): ActiveGesture['rect'] {
  const svg = document.querySelector(`svg.measurement-canvas[data-view="${view}"]`);
  const rect = svg?.getBoundingClientRect();
  return rect !== undefined && rect.width > 0 && rect.height > 0 ? rect : fallback;
}

function gridPoint(g: ActiveGesture, h: GestureHandles, clientX: number, clientY: number): PendingPoint {
  const rect = panelRect(g.drag.view, g.rect);
  const x = clamp(((clientX - rect.left) / rect.width) * h.gridWidth, 0, h.gridWidth);
  const y = clamp(((clientY - rect.top) / rect.height) * h.gridHeight, 0, h.gridHeight);
  return { x: round1(x), y: round1(y) };
}

/**
 * A drag's current length in centimetres — MIRRORS `distanceCm` in
 * apps/api/src/measurement-grading.ts, which the server applies to these same
 * coordinates the moment the drag ends.
 *
 * Pythagoras in grid units times the spec's scale, rounded to the column's
 * own 2dp precision. The rounding matters: it is what makes the previewed
 * number identical to the stored one, so the live value the editor holds
 * retires cleanly when the real row comes back instead of lingering.
 */
function dragLengthCm(
  points: { start: PendingPoint; end: PendingPoint }, scaleCmPerUnit: number,
): number {
  const gridUnits = Math.hypot(points.end.x - points.start.x, points.end.y - points.start.y);
  return Math.round(gridUnits * scaleCmPerUnit * 100) / 100;
}

/** Is this the pointer the gesture began with? A second finger or mouse
 * button is not a continuation of the first. */
function ownsEvent(g: ActiveGesture, e: PointerEvent): boolean {
  return e.pointerId === g.pointerId;
}

export interface PendingPoint {
  x: number;
  y: number;
}

type DragTarget = 'start' | 'end' | 'middle';

interface DragState {
  pomId: string;
  view: SketchView;
  which: DragTarget;
  /** Captured once at pointerdown — the SAME two points for the whole
   * gesture, so a "stretch from the middle" has a fixed origin to stretch
   * away from rather than one that redefines itself every pointermove. */
  origStart: PendingPoint;
  origEnd: PendingPoint;
}

/**
 * Where a POM's two endpoints should render right now: the live drag
 * preview when it is the one being dragged, its stored coordinates
 * otherwise. Centralised so the line, the markers, and the label all agree.
 */
function resolvePoints(
  pom: SpecificationPom, dragging: DragState | null, preview: { start: PendingPoint; end: PendingPoint } | null,
): { start: PendingPoint; end: PendingPoint } {
  if (dragging !== null && dragging.pomId === pom.id && preview !== null) return preview;
  return {
    start: { x: pom.startX ?? 0, y: pom.startY ?? 0 },
    end: { x: pom.endX ?? 0, y: pom.endY ?? 0 },
  };
}

/** The shortest half a middle-handle stretch can leave — one grid step (the
 * resolution `round1` keeps), so a stretch can never collapse a measurement
 * to a point or flip its ends past each other. */
const MIN_HALF_UNITS = 0.1;

/** How far a line centred on (cx, cy) along unit direction (ux, uy) can reach
 * each way before an end leaves the grid. */
function maxHalfInside(cx: number, cy: number, ux: number, uy: number, width: number, height: number): number {
  let max = Number.POSITIVE_INFINITY;
  if (Math.abs(ux) > 1e-9) max = Math.min(max, (width - cx) / Math.abs(ux), cx / Math.abs(ux));
  if (Math.abs(uy) > 1e-9) max = Math.min(max, (height - cy) / Math.abs(uy), cy / Math.abs(uy));
  return max;
}

/**
 * A start/end drag moves that one point and leaves the other fixed.
 *
 * A MIDDLE drag STRETCHES symmetrically about the gesture's FIXED centre,
 * along the ORIGINAL axis only — dragging off that axis does not rotate the
 * line, so a measurement stays exactly as angled as its two clicks made it.
 *
 * ── IT CHANGES THE LENGTH BY THE POINTER'S TRAVEL, NOT TO ITS DISTANCE ──
 *
 * This used to set each half to the cursor's distance from the centre. The
 * handle SITS at the centre, so that distance starts at zero: grabbing the
 * handle of a 160cm line and moving 40px committed 52cm — a long line
 * collapsed by a nudge, and a cutter would not see it until the table
 * (docs/body-production-2026-10-07.md §8.5). Now the line keeps the length it
 * had and changes by how far the pointer travelled ALONG THE AXIS since the
 * grab: toward the end point (B) lengthens, toward the start (A) shortens,
 * both ends moving out or in together. A grab and release on one spot is
 * therefore no change at all, by construction. It can neither collapse below
 * `MIN_HALF_UNITS` nor push an end off the grid.
 */
function computeStretch(
  drag: DragState, cursor: PendingPoint, grab: PendingPoint, gridWidth: number, gridHeight: number,
): { start: PendingPoint; end: PendingPoint } {
  if (drag.which === 'start') return { start: cursor, end: drag.origEnd };
  if (drag.which === 'end') return { start: drag.origStart, end: cursor };

  const cx = (drag.origStart.x + drag.origEnd.x) / 2;
  const cy = (drag.origStart.y + drag.origEnd.y) / 2;
  const dx = drag.origEnd.x - drag.origStart.x;
  const dy = drag.origEnd.y - drag.origStart.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const travel = (cursor.x - grab.x) * ux + (cursor.y - grab.y) * uy;
  const half = clamp(len / 2 + travel, MIN_HALF_UNITS, maxHalfInside(cx, cy, ux, uy, gridWidth, gridHeight));
  return {
    start: { x: round1(cx - ux * half), y: round1(cy - uy * half) },
    end: { x: round1(cx + ux * half), y: round1(cy + uy * half) },
  };
}

export interface PendingStart extends PendingPoint {
  view: SketchView;
}

export function MeasurementCanvas({
  views, scaleCmPerUnit, gridWidth = 40, gridHeight = 56, poms, unit, imageUrls, gridVisible,
  armed, pendingStart, selectedPomId,
  onCanvasClick, onSelectPom, onMovePoints, onDragValue,
}: {
  views: readonly SketchView[];
  scaleCmPerUnit: number;
  gridWidth?: number;
  gridHeight?: number;
  /** All POMs in the specification — each panel filters to its own view and
   * the ones that actually have coordinates. */
  poms: SpecificationPom[];
  unit: MeasurementUnit;
  /** A presigned URL for each view's uploaded reference photo, or null for
   * the plain grid. Never fetched or cached by this component — the parent
   * hands over whatever the API most recently returned. */
  imageUrls: Record<SketchView, string | null>;
  /** The toolbar's "Grid" toggle lives in the parent alongside Scale/Measure
   * guide/How to use — one row, per the reference — so this is a controlled
   * prop rather than state owned here, the same pattern `armed` already uses. */
  gridVisible: boolean;
  /** "Measure" mode is active — the next click places a point, on whichever
   * panel it lands on. */
  armed: boolean;
  /** The first point of an in-progress measurement, tagged with which panel
   * it was placed on — the second click must land on that SAME panel to
   * complete the measurement (a POM's two points share one coordinate
   * space); a click on a different panel starts a new pending point there
   * instead. Owned by the parent: this component only renders it. */
  pendingStart: PendingStart | null;
  selectedPomId: string | null;
  onCanvasClick: (view: SketchView, gridX: number, gridY: number) => void;
  onSelectPom: (id: string | null) => void;
  /** Optional: moving an existing measurement's points. Omit to disable
   * dragging entirely without touching anything else — the click-two-points
   * path never depends on this. Always receives the FULL new coordinate
   * set, whichever handle moved, so the caller never has to know which one. */
  onMovePoints?: (pomId: string, coords: { startX: number; startY: number; endX: number; endY: number }) => void;
  /**
   * The length this drag is CURRENTLY at, in centimetres, on every pointer
   * move — not just on release.
   *
   * The panel below already computes exactly this for the label it draws on
   * the line being dragged (see `displayCm`), so the number exists; it just
   * had nowhere to go. Without it the body simulation is the only thing on
   * screen not told a drag is happening, and it jumps once on pointerup
   * instead of following. Optional and side-effect free: the canvas behaves
   * identically when no caller passes it.
   */
  onDragValue?: (pomId: string, valueCm: number) => void;
}): React.ReactElement {
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [dragPreview, setDragPreview] = useState<{ start: PendingPoint; end: PendingPoint } | null>(null);
  const [zoom, setZoom] = useState(1);
  const rowRef = useRef<HTMLDivElement>(null);

  /**
   * Capped at MAX_ZOOM, not 1 — these panels are plain SVG, so scaling past
   * "natural" size costs nothing in sharpness. A single active panel should
   * fill the space it was just given rather than sit at a fixed pixel size
   * with the freed-up width left empty, which is the whole point of Single
   * and Split layouts existing.
   */
  const fitZoom = useCallback(() => {
    const available = rowRef.current?.clientWidth;
    if (available === undefined || available <= 0) { setZoom(1); return; }
    const natural = views.length * gridWidth * BASE_PX_PER_UNIT + (views.length - 1) * PANEL_GAP_PX;
    setZoom(clamp(round2(available / natural), MIN_ZOOM, MAX_FIT_ZOOM));
  }, [views.length, gridWidth]);

  const pxPerUnit = BASE_PX_PER_UNIT * zoom;

  /**
   * A single visible panel would otherwise sit at the same small pixel size
   * three panels share, leaving the freed-up width as dead space — so
   * switching the view/layout control re-fits automatically. This only ever
   * changes `zoom`, the same pure display multiplier the Fit button already
   * sets; it never touches a stored coordinate.
   *
   * Compares against the LAST SEEN count rather than a "have I mounted yet"
   * flag on purpose: React 18 Strict Mode (dev only) double-invokes an
   * effect on its very first run — mount, run, cleanup, run again — so a
   * mount-flag guard still lets the second of those two invocations through,
   * quietly dropping the INITIAL zoom to whatever fitZoom computes instead of
   * the plain 100% default. Comparing counts is immune to that: both
   * invocations of the initial run see the same `views.length` the ref was
   * seeded with, so neither fires — only a REAL change after that does.
   */
  const lastViewCount = useRef(views.length);
  useEffect(() => {
    if (lastViewCount.current === views.length) return;
    lastViewCount.current = views.length;
    fitZoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [views.length]);

  return (
    <div className="canvas-block">
      <div className="canvas-row" ref={rowRef} data-testid="canvas-row">
        {views.map((view) => (
          <ViewPanel
            key={view}
            view={view}
            gridWidth={gridWidth}
            gridHeight={gridHeight}
            pxPerUnit={pxPerUnit}
            scaleCmPerUnit={scaleCmPerUnit}
            poms={poms}
            unit={unit}
            imageUrl={imageUrls[view]}
            gridVisible={gridVisible}
            armed={armed}
            pendingStart={pendingStart}
            selectedPomId={selectedPomId}
            dragging={dragging}
            dragPreview={dragPreview}
            onCanvasClick={onCanvasClick}
            onSelectPom={onSelectPom}
            onMovePoints={onMovePoints}
            onDragValue={onDragValue}
            setDragging={setDragging}
            setDragPreview={setDragPreview}
          />
        ))}
      </div>

      <div className="canvas-zoom" data-testid="canvas-zoom">
        <button
          type="button"
          className="canvas-zoom__btn"
          data-testid="zoom-out"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => clamp(round2(z - ZOOM_STEP), MIN_ZOOM, MAX_ZOOM))}
        >
          −
        </button>
        <span className="canvas-zoom__pct" data-testid="zoom-pct">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="canvas-zoom__btn"
          data-testid="zoom-in"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => clamp(round2(z + ZOOM_STEP), MIN_ZOOM, MAX_ZOOM))}
        >
          +
        </button>
        <button type="button" className="canvas-zoom__fit" data-testid="zoom-fit" onClick={fitZoom}>
          Fit
        </button>
      </div>
    </div>
  );
}

function ViewPanel({
  view, gridWidth, gridHeight, pxPerUnit, scaleCmPerUnit, poms, unit, imageUrl, gridVisible,
  armed, pendingStart, selectedPomId, dragging, dragPreview,
  onCanvasClick, onSelectPom, onMovePoints, onDragValue, setDragging, setDragPreview,
}: {
  view: SketchView;
  gridWidth: number;
  gridHeight: number;
  pxPerUnit: number;
  scaleCmPerUnit: number;
  poms: SpecificationPom[];
  unit: MeasurementUnit;
  imageUrl: string | null;
  gridVisible: boolean;
  armed: boolean;
  pendingStart: PendingStart | null;
  selectedPomId: string | null;
  dragging: DragState | null;
  dragPreview: { start: PendingPoint; end: PendingPoint } | null;
  onCanvasClick: (view: SketchView, gridX: number, gridY: number) => void;
  onSelectPom: (id: string | null) => void;
  onMovePoints?: (pomId: string, coords: { startX: number; startY: number; endX: number; endY: number }) => void;
  /** See MeasurementCanvas's own prop — the live length of the drag in
   * progress, in centimetres. */
  onDragValue?: (pomId: string, valueCm: number) => void;
  setDragging: (d: DragState | null) => void;
  setDragPreview: (p: { start: PendingPoint; end: PendingPoint } | null) => void;
}): React.ReactElement {
  const svgRef = useRef<SVGSVGElement>(null);

  /*
   * Register this instance's handles on every render, so a release that
   * arrives after a remount commits through the instance that exists then.
   * No cleanup on unmount on purpose: a remount's new instance overwrites,
   * and a gesture that outlives an unmounted panel still has somewhere to
   * commit to — the parent's callbacks are alive even when this panel is not.
   */
  useEffect(() => {
    panelHandles.set(view, {
      onMovePoints, onDragValue, setDragging, setDragPreview, scaleCmPerUnit, gridWidth, gridHeight,
    });
  });

  const toGrid = useCallback((clientX: number, clientY: number): PendingPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = clamp(((clientX - rect.left) / rect.width) * gridWidth, 0, gridWidth);
    const y = clamp(((clientY - rect.top) / rect.height) * gridHeight, 0, gridHeight);
    return { x: round1(x), y: round1(y) };
  }, [gridWidth, gridHeight]);

  const handleBackgroundClick = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (!armed || gesture !== null) return;
    const point = toGrid(e.clientX, e.clientY);
    onCanvasClick(view, point.x, point.y);
  }, [armed, toGrid, onCanvasClick, view]);

  const startDrag = useCallback((pom: SpecificationPom, which: DragTarget) => (e: React.PointerEvent) => {
    if (onMovePoints === undefined || armed || gesture !== null) return;
    e.stopPropagation();
    const rect = svgRef.current?.getBoundingClientRect();
    if (rect === undefined || rect.width === 0 || rect.height === 0) return;
    try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* capture is a courtesy; the window listeners are the mechanism */ }
    const origStart = { x: pom.startX ?? 0, y: pom.startY ?? 0 };
    const origEnd = { x: pom.endX ?? 0, y: pom.endY ?? 0 };
    const drag: DragState = { pomId: pom.id, view, which, origStart, origEnd };

    const handlesNow = (): GestureHandles => panelHandles.get(view) ?? {
      onMovePoints, onDragValue, setDragging, setDragPreview, scaleCmPerUnit, gridWidth, gridHeight,
    };
    const clear = (): void => {
      const h = handlesNow();
      h.setDragging(null);
      h.setDragPreview(null);
    };
    const onMove = (ev: PointerEvent): void => {
      const g = gesture;
      if (g === null || !ownsEvent(g, ev)) return;
      /*
       * The threshold is what separates a click from a drag. Below it the
       * pointer has not travelled far enough to be an intent to move anything —
       * a press and release on one spot jitters by a pixel or two, and treating
       * that as a measurement edit is how a click on the middle handle once
       * turned a 100cm measurement into 0cm and PATCHed it.
       */
      if (!g.grab.moved) {
        if (Math.hypot(ev.clientX - g.grab.x, ev.clientY - g.grab.y) < DRAG_THRESHOLD_PX) return;
        g.grab.moved = true;
      }
      const h = handlesNow();
      const next = computeStretch(
        g.drag, gridPoint(g, h, ev.clientX, ev.clientY), gridPoint(g, h, g.grab.x, g.grab.y),
        h.gridWidth, h.gridHeight,
      );
      h.setDragPreview(next);
      h.onDragValue?.(g.drag.pomId, dragLengthCm(next, h.scaleCmPerUnit));
    };
    const onUp = (ev: PointerEvent): void => {
      const g = gesture;
      if (g === null || !ownsEvent(g, ev)) return;
      g.stop();
      /* A CLICK COMMITS NOTHING: the pointer never travelled, so there is no
         move to record. Selection still happens — that is the <g>'s own
         onClick, which this does not touch. */
      if (!g.grab.moved) { clear(); return; }
      const h = handlesNow();
      const next = computeStretch(
        g.drag, gridPoint(g, h, ev.clientX, ev.clientY), gridPoint(g, h, g.grab.x, g.grab.y),
        h.gridWidth, h.gridHeight,
      );
      // Reported one last time, and deliberately NOT cleared from the live
      // value: the PATCH this fires takes a round trip, and dropping the live
      // value here would send the figure back to where the drag started for
      // its duration. The value is the same arithmetic the server is about
      // to apply to the same coordinates, so the two agree and the overlay
      // retires itself.
      h.onDragValue?.(g.drag.pomId, dragLengthCm(next, h.scaleCmPerUnit));
      h.onMovePoints?.(g.drag.pomId, {
        startX: next.start.x, startY: next.start.y, endX: next.end.x, endY: next.end.y,
      });
      clear();
    };
    /* A cancelled pointer (the browser took it for a scroll, a touch was
       interrupted, the window lost focus) ends the gesture WITHOUT a commit:
       the segment goes back to where it was, and nothing is written. */
    const onCancel = (ev: PointerEvent): void => {
      const g = gesture;
      if (g === null || !ownsEvent(g, ev)) return;
      g.stop();
      clear();
    };
    const onBlur = (): void => {
      const g = gesture;
      if (g === null) return;
      g.stop();
      clear();
    };
    const stop = (): void => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('blur', onBlur);
      gesture = null;
    };
    gesture = {
      drag, pointerId: e.pointerId, grab: { x: e.clientX, y: e.clientY, moved: false },
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, stop,
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('blur', onBlur);

    setDragging(drag);
    /*
     * ── A PRESS CHANGES NOTHING. ONLY A MOVE DOES. ──
     *
     * Seeding the preview with the ORIGINAL points is what makes the press
     * inert: the segment renders exactly where it was until the pointer
     * actually travels. Seeding it with `computeStretch` at the pointerdown
     * position once made a plain click destructive — for the middle handle
     * the grab point IS the midpoint, so both endpoints collapsed onto it.
     */
    setDragPreview({ start: origStart, end: origEnd });
  }, [onMovePoints, onDragValue, armed, view, scaleCmPerUnit, gridWidth, gridHeight, setDragging, setDragPreview]);

  /**
   * ARROW KEYS MOVE A HANDLE AND COMMIT, one step per press — the same write
   * a drag's release makes, so a keyboard edit is not a second path through
   * the save. A marker moves its own point; the middle handle moves BOTH
   * points together (a translation), which is what "move the measurement"
   * means from the keyboard — the drag's stretch-from-the-centre needs a
   * direction a key press does not have.
   */
  const nudge = useCallback((pom: SpecificationPom, which: DragTarget) => (e: React.KeyboardEvent) => {
    if (onMovePoints === undefined || armed) return;
    const dir = ARROW[e.key];
    if (dir === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? KEY_STEP_SHIFT : KEY_STEP;
    const dx = dir.x * step;
    const dy = dir.y * step;
    const start = { x: pom.startX ?? 0, y: pom.startY ?? 0 };
    const end = { x: pom.endX ?? 0, y: pom.endY ?? 0 };
    const moved = (p: PendingPoint): PendingPoint => ({
      x: round1(clamp(p.x + dx, 0, gridWidth)), y: round1(clamp(p.y + dy, 0, gridHeight)),
    });
    const next = which === 'start' ? { start: moved(start), end }
      : which === 'end' ? { start, end: moved(end) }
        : { start: moved(start), end: moved(end) };
    if (next.start.x === start.x && next.start.y === start.y && next.end.x === end.x && next.end.y === end.y) return;
    onDragValue?.(pom.id, dragLengthCm(next, scaleCmPerUnit));
    onMovePoints(pom.id, { startX: next.start.x, startY: next.start.y, endX: next.end.x, endY: next.end.y });
  }, [onMovePoints, onDragValue, armed, gridWidth, gridHeight, scaleCmPerUnit]);

  const visible = poms.filter((p) => p.view === view && p.startX !== null && p.startY !== null
    && p.endX !== null && p.endY !== null);
  const pending = pendingStart !== null && pendingStart.view === view ? pendingStart : null;

  return (
    <div className={`canvas-panel${pending !== null ? ' is-active-view' : ''}`}>
      <div className="canvas-panel__label">{view}</div>
      <svg
        ref={svgRef}
        className={`measurement-canvas${armed ? ' is-armed' : ''}`}
        viewBox={`0 0 ${gridWidth} ${gridHeight}`}
        width={gridWidth * pxPerUnit}
        height={gridHeight * pxPerUnit}
        onClick={handleBackgroundClick}
        /*
         * The accessible name is a second rendering of the same facts the
         * eye gets from the pill above (the view) and the caption below (the
         * scale): which view, what one square is, and whether a photo is
         * underneath. `group`, not `img`: the markers inside are operable.
         */
        role="group"
        aria-label={`${view} view: technical sketch grid, 1 square = ${scaleCmPerUnit}${unit}`
          + `${imageUrl !== null ? ', drawn over the uploaded reference photo' : ''}`}
        data-testid={`measurement-canvas-${view}`}
        data-view={view}
      >
        {imageUrl !== null ? (
          // preserveAspectRatio="none": the photo fills the same grid the
          // clicks are measured against, so a point clicked at the photo's
          // visual edge lands at the canvas's actual edge in grid units.
          // eslint-disable-next-line jsx-a11y/alt-text
          <image
            href={imageUrl}
            x={0} y={0} width={gridWidth} height={gridHeight}
            preserveAspectRatio="none"
            data-testid={`canvas-reference-image-${view}`}
          />
        ) : null}
        {gridVisible ? <Grid width={gridWidth} height={gridHeight} faint={imageUrl !== null} /> : null}

        {visible.map((pom) => {
          const isSelected = pom.id === selectedPomId;
          const { start, end } = resolvePoints(pom, dragging, dragPreview);
          const label = pom.pomName ?? `${pom.startLabel}-${pom.endLabel}`;
          const isDraggingThis = dragging?.pomId === pom.id;
          const displayCm = isDraggingThis
            ? Math.hypot(end.x - start.x, end.y - start.y) * scaleCmPerUnit
            : pom.baseValueCm;
          const midX = (start.x + end.x) / 2;
          const midY = (start.y + end.y) / 2;
          const text = `${label} · ${toDisplay(round2(displayCm), unit, 'length')}${unit}`;
          const caption = captionPlacement(text, start, end, gridWidth);

          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
            <g
              key={pom.id}
              className={`measurement-line${isSelected ? ' is-selected' : ''}`}
              data-testid={`sketch-measurement-${pom.startLabel}-${pom.endLabel}`}
              onClick={(e) => {
                // While armed, a click ANYWHERE places the next point — even
                // one that lands on an existing marker. Selecting old
                // geometry instead of placing a new point is the wrong
                // behaviour for the one thing "armed" mode exists to do, so
                // this handler steps aside and lets the click reach the
                // canvas background handler instead.
                if (armed) return;
                e.stopPropagation();
                onSelectPom(isSelected ? null : pom.id);
              }}
            >
              <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} className="measurement-line__stroke" />
              <text
                x={caption.x}
                y={midY + 0.45}
                className="measurement-line__label"
                textAnchor={caption.anchor}
              >
                {text}
              </text>
              <MarkerPoint
                x={start.x} y={start.y} letter={pom.startLabel ?? '?'}
                onPointerDown={startDrag(pom, 'start')} draggable={onMovePoints !== undefined}
                onKeyDown={nudge(pom, 'start')}
                name={`${label}, point ${pom.startLabel ?? '?'} at ${start.x}, ${start.y}. Arrow keys move it a tenth of a square; Shift, a whole square.`}
              />
              <MarkerPoint
                x={end.x} y={end.y} letter={pom.endLabel ?? '?'}
                onPointerDown={startDrag(pom, 'end')} draggable={onMovePoints !== undefined}
                onKeyDown={nudge(pom, 'end')}
                name={`${label}, point ${pom.endLabel ?? '?'} at ${end.x}, ${end.y}. Arrow keys move it a tenth of a square; Shift, a whole square.`}
              />
              {onMovePoints !== undefined ? (
                <MiddleHandle
                  x={midX} y={midY}
                  testId={`measurement-middle-${pom.startLabel}-${pom.endLabel}`}
                  onPointerDown={startDrag(pom, 'middle')}
                  onKeyDown={nudge(pom, 'middle')}
                  name={`${label}, the whole measurement. Drag along the line toward ${pom.endLabel ?? 'the end point'} to lengthen it from the middle, toward ${pom.startLabel ?? 'the start point'} to shorten it; arrow keys move both points together.`}
                />
              ) : null}
            </g>
          );
        })}

        {pending !== null ? (
          <MarkerPoint x={pending.x} y={pending.y} letter="?" pending />
        ) : null}
      </svg>

      <div className="canvas-scale" data-testid={`canvas-scale-${view}`}>
        1 square = {scaleCmPerUnit}cm
      </div>
    </div>
  );
}

function Grid({ width, height, faint }: { width: number; height: number; faint: boolean }): React.ReactElement {
  const thin: React.ReactElement[] = [];
  for (let x = 0; x <= width; x += 1) {
    thin.push(<line key={`v${x}`} x1={x} y1={0} x2={x} y2={height} className={x % 5 === 0 ? 'grid-line--bold' : 'grid-line'} />);
  }
  for (let y = 0; y <= height; y += 1) {
    thin.push(<line key={`h${y}`} x1={0} y1={y} x2={width} y2={y} className={y % 5 === 0 ? 'grid-line--bold' : 'grid-line'} />);
  }
  return <g className={faint ? 'canvas-grid is-faint' : 'canvas-grid'}>{thin}</g>;
}

/**
 * WHERE A MEASUREMENT'S CAPTION GOES: beside the line, never on it.
 *
 * It used to sit at the midpoint, centred, one unit above the stroke. That
 * reads fine for one long measurement and falls apart for the real case. A
 * chest girth drawn across ten grid units carries roughly eighteen characters
 * of monospace — about fourteen units of text on a ten-unit line — so it
 * overhung BOTH end markers, and the A/B letters those markers carry sit in
 * exactly the band the caption was using. Four girths four units apart then
 * stacked four captions into the same strip of canvas. Every one of them was
 * legible on its own and the group was unreadable.
 *
 * Moving it outboard fixes all three collisions at once: the caption clears
 * the stroke, it clears both markers and their letters, and neighbouring rows
 * no longer share a band. It is also the treatment Live Body already gives the
 * same fact — a plate of text set off to the side of the measurement — so the
 * two views of one measurement now read the same way.
 *
 * The side is chosen, not fixed: a line whose right end is near the frame edge
 * puts its caption on the left instead, so the text is never clipped by the
 * canvas. `PER_CHAR` is the monospace advance at the caption's font size
 * (1.3 user units, see .measurement-line__label) — an estimate, and only ever
 * used to decide which side has room.
 */
const PER_CHAR = 0.78;
const CAPTION_GAP = 1.5;

export function captionPlacement(
  text: string,
  start: { x: number },
  end: { x: number },
  gridWidth: number,
): { x: number; anchor: 'start' | 'end' } {
  const right = Math.max(start.x, end.x);
  const left = Math.min(start.x, end.x);
  const width = text.length * PER_CHAR;
  /*
   * BOTH SIDES ARE BOUNDED, and the second one is not symmetry for its own
   * sake. The right-hand test is what CHOOSES the side; without the matching
   * clamp on the left, a long caption on a line that starts near the frame
   * edge runs off the canvas and is cut off by the SVG's own clip — invisible
   * text, which reads as a missing measurement rather than a misplaced label.
   */
  if (right + CAPTION_GAP + width <= gridWidth) return { x: right + CAPTION_GAP, anchor: 'start' };
  return { x: Math.max(width, left - CAPTION_GAP), anchor: 'end' };
}

function MarkerPoint({
  x, y, letter, pending, draggable, onPointerDown, onKeyDown, name,
}: {
  x: number; y: number; letter: string; pending?: boolean; draggable?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  /** The accessible name — the same facts the letter and position show. */
  name?: string;
}): React.ReactElement {
  const operable = draggable === true && onKeyDown !== undefined;
  return (
    <g
      className={`measurement-marker${pending === true ? ' is-pending' : ''}${draggable === true ? ' is-draggable' : ''}`}
      onPointerDown={onPointerDown}
      {...(operable ? { tabIndex: 0, role: 'button', 'aria-label': name, onKeyDown } : {})}
    >
      <circle cx={x} cy={y} r={0.9} />
      <text x={x} y={y - 1.3} textAnchor="middle">{letter}</text>
    </g>
  );
}

/** The stretch-from-center handle — a small square at the midpoint,
 * deliberately distinct from the round A/B markers so the two behaviours
 * (move one end vs. stretch both symmetrically) never look interchangeable.
 * A drag changes the length by the pointer's travel along the line, toward
 * B to lengthen and toward A to shorten — see `computeStretch`. */
function MiddleHandle({
  x, y, testId, onPointerDown, onKeyDown, name,
}: {
  x: number; y: number; testId: string;
  onPointerDown: (e: React.PointerEvent) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  name: string;
}): React.ReactElement {
  return (
    <rect
      className="measurement-middle-handle"
      data-testid={testId}
      x={x - 0.6} y={y - 0.6} width={1.2} height={1.2}
      onPointerDown={onPointerDown}
      tabIndex={0}
      role="button"
      aria-label={name}
      onKeyDown={onKeyDown}
    />
  );
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
