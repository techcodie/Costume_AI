/**
 * ══ THE ANATOMICAL POINTS, ON THE REFERENCE ══
 *
 * `lib/body-points.ts` is the model — the landmarks, the axis, the symmetry
 * relation and the skeleton. This file is the only thing that draws them and
 * the only thing that turns a pointer into a coordinate. It holds no geometry
 * of its own: every position on screen comes from `positions`, and every line
 * comes from `POINT_CONNECTIONS`, which is derived from the parents rather than
 * listed beside them.
 *
 * ── THE COORDINATE GUARANTEE IS THE WORKSPACE'S, REUSED ──
 *
 * Same construction as the photo frame next door, for the same reason: one
 * `position: relative` frame that shrink-wraps the image, markers at PERCENTAGE
 * offsets inside it, and the SVG on `viewBox="0 0 100 100"` with
 * `preserveAspectRatio="none"`. A percentage offset does not care how large the
 * frame is rendered, so a resize, a zoom or a different display cannot move a
 * landmark off the body it was placed on — and `data-point-x` keeps reading the
 * same normalised number while the pixel underneath it changes, which is the
 * property the model claims and the one worth testing.
 *
 * ── WHAT IT DOES NOT DO ──
 *
 * It does not deform the LANDMARKS — Phase 1 is the point state. It does
 * project the photograph under them: see `ProjectedPhoto` below, which draws
 * the picture to the same body the outline is drawn to, with the same redraw
 * Live Body uses.
 * Nothing here is persisted either — there is no API call, and the surface says
 * so rather than leaving a person to discover it after a reload. A save that
 * looks like it happened and did not is the failure this repo names in several
 * other places, and a Phase 1 that stays quiet about it would be the same
 * mistake with no code in it.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  BODY_POINTS, POINT_CONNECTIONS, bodyPoint, centreLineX, movePoint, partnerOf,
  symmetryHolds, type BodyPointId, type BodyPointPositions, type Vec2,
} from '../lib/body-points';
import {
  DEFORM_REGIONS, REGION_TITLE, influenceOf, isDeformed,
  referenceHalfWidths, type DeformAmounts, type DeformRegion,
} from '../lib/body-deform';
import {
  BEND_STEP, NO_BENDS, bendOf, bendToward, clampBend, curveDef, curveName, curvedOutline,
  curvesIn, frontContours, type CurveBends, type CurveHandle, type CurveId, type CurveSide,
} from '../lib/body-curves';
import { bodyFromMeasurements, undeform } from '../lib/body-engine';
import type { BodyMeasurements } from '../lib/body-measurements';
import {
  ASPECT_TOLERANCE, aspectDisagreement, horizontalLines, toReal, verticalLines,
  type ModelFrame,
} from '../lib/body-grid';
import type { MeasurementUnit } from '../lib/units';
import {
  addCustomPoint, attachedTo, baseFrame, customMarkers, customSymmetryHolds, mintCustomPointId,
  moveCustomPoint, sectionOf, type CustomPoint, type CustomPointDraft, type CustomPointId,
  type MarkerSide,
} from '../lib/body-custom-points';
import {
  BACK_POINTS, backGeometry, landmarkName, viewBody, type BodyView,
} from '../lib/body-views';
import { isProjected, photoWarp, type WarpReference } from '../lib/body-photo';
import { drawWarped, type WarpModel } from '../lib/body-warp';

/**
 * How far a region may be taken, as a ratio of the reference body.
 *
 * The same bounds `ActorBodySimulator` puts on its measurement sliders, and for
 * the same reason: a control with no stops invites a 300cm chest, and stops
 * tied to the body's OWN reference never pretend to know what a body should
 * measure.
 */
export const SHAPE_MIN = 0.75;
export const SHAPE_MAX = 1.35;

/** Which landmark stands for a region on the body's edge — the level a girth
 * is taken at. One per region, so a handle and a slider can never disagree
 * about where the region is. */
const REGION_LEVEL: Record<DeformRegion, BodyPointId> = {
  shoulder: 'left-shoulder',
  chest: 'bust',
  waist: 'waist',
  hip: 'left-hip',
  thigh: 'left-thigh',
};

function clampRatio(n: number): number {
  return Math.min(SHAPE_MAX, Math.max(SHAPE_MIN, n));
}

/** One arrow-key press, in normalised units — the same nudge the actor
 * workspace's own markers use, so two sets of handles on one screen do not
 * move by different amounts. */
const NUDGE = 0.005;

const ARROW_STEP: Readonly<Record<string, Vec2>> = {
  ArrowLeft: { x: -NUDGE, y: 0 }, ArrowRight: { x: NUDGE, y: 0 },
  ArrowUp: { x: 0, y: -NUDGE }, ArrowDown: { x: 0, y: NUDGE },
};

function markerStyle(at: Vec2): React.CSSProperties {
  return { left: `${at.x * 100}%`, top: `${at.y * 100}%` };
}

/**
 * TWO OPERATIONS, AND THEY ARE GENUINELY DIFFERENT QUESTIONS.
 *
 *   place  WHERE IS THE BODY — Phase 1. Drag a landmark onto the shoulder the
 *          reference actually has. Symmetric, and it changes no shape.
 *   shape  WHAT SHAPE IS IT — Phase 2. Drag the body's EDGE at a region's
 *          level, and everything related to that region follows by its
 *          influence.
 *   measure WHAT DOES IT MEASURE — Phase 4. The same body, read and edited as
 *          numbers with units and semantics rather than as proportions of a
 *          reference.
 *
 *   custom THE PERSON'S OWN POINTS — Phase 6. Name a point, place it on the
 *          body, and it stays attached to the body as measurements move it.
 *
 *   curve  WHAT SHAPE IS THE EDGE BETWEEN TWO LANDMARKS — a midpoint on the
 *          outline, pushed across it to bend it. Never a size: the landmarks
 *          either side are still wherever the measurements put them.
 *
 * They are separate tools rather than one gesture because they collide: at the
 * shoulder, the hip and the thigh the landmark and the body's edge are the same
 * point, and a single handle would have to guess which of the two things a drag
 * meant.
 */
export type PointTool = 'place' | 'shape' | 'curve' | 'measure' | 'custom';

/**
 * ══ THE PHOTOGRAPH, DRAWN TO THE BODY THE OUTLINE IS DRAWN TO ══
 *
 * A canvas laid exactly over the picture it replaces. `fit` says how that
 * picture sits in the frame: the front reference IS the frame (`fill`); the
 * back photograph is fitted whole inside it (`contain`, as its CSS says). The
 * picture is first drawn into a frame-sized buffer exactly as the `<img>` would
 * show it, and the buffer is then redrawn under the model — so the model's
 * coordinates are the FRAME's, the same ones the outline and every landmark
 * use, whichever picture is underneath.
 *
 * `onDrawn` reports whether a projection is on screen. Until it is, the caller
 * keeps the `<img>` visible: a photograph that fails to load, or has not yet,
 * must not leave the frame empty.
 */
function ProjectedPhoto({ src, fit, model, label, testId, onDrawn }: {
  src: string;
  fit: 'fill' | 'contain';
  model: WarpModel;
  label: string;
  testId: string;
  onDrawn: (drawn: boolean) => void;
}): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  /* `crossOrigin`, as Live Body loads it, so the drawn canvas stays readable. */
  useEffect(() => {
    const next = new Image();
    next.crossOrigin = 'anonymous';
    let live = true;
    setImg(null);
    next.onload = () => { if (live) setImg(next); };
    next.onerror = () => { if (live) setImg(null); };
    next.src = src;
    return () => { live = false; };
  }, [src]);

  /* The canvas is absolutely positioned over the frame, so its own box is the
     frame's box and observing it cannot feed back into its size. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return undefined;
    const read = (): void => { setSize({ w: canvas.clientWidth, h: canvas.clientHeight }); };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(canvas);
    return () => { ro.disconnect(); };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null || img === null || size === null || size.w <= 0 || size.h <= 0
      || img.width <= 0 || img.height <= 0) {
      onDrawn(false);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(size.w * dpr);
    const h = Math.round(size.h * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    const buffer = document.createElement('canvas');
    buffer.width = w;
    buffer.height = h;
    const bctx = buffer.getContext('2d');
    if (ctx === null || bctx === null) { onDrawn(false); return; }
    if (fit === 'fill') {
      bctx.drawImage(img, 0, 0, w, h);
    } else {
      const k = Math.min(w / img.width, h / img.height);
      const dw = img.width * k;
      const dh = img.height * k;
      bctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
    ctx.clearRect(0, 0, w, h);
    drawWarped(ctx, buffer, w, h, model, w, h);
    onDrawn(true);
  }, [img, size, model, fit, onDrawn]);
  /* Unmounted is not drawn: the next projection starts hidden until it is. */
  useEffect(() => () => { onDrawn(false); }, [onDrawn]);

  return (
    <canvas
      ref={canvasRef}
      className="bodypt__photo-projection"
      data-testid={testId}
      data-drawn={img !== null && size !== null}
      role="img"
      aria-label={label}
    />
  );
}

export interface BodyPointCanvasProps {
  /** The reference the points are placed on. A photograph when one is
   * uploaded, the stand-in figure otherwise — and the caller says which, so
   * this surface can too rather than captioning a drawing as a photograph. */
  imageUrl: string;
  isPhotograph: boolean;
  /** When the picture is a stand-in PHOTOGRAPH (lib/stand-ins.ts), what it is
   * called — "Woman · Curvy stand-in" — and why it was chosen. Absent: the
   * neutral mannequin. */
  standIn?: { name: string; why: string };
  /** The actor's BACK photograph, when one is uploaded. On the Back view it is
   * laid over the frame the front reference sizes, so both views keep one
   * frame, one grid and one set of coordinates, and the back body is drawn
   * over it as the front body is drawn over the front photograph. Absent or
   * null keeps the drawn-only back. Never shown on the Front. */
  backImageUrl?: string | null;
  viewLabel: string;
  positions: BodyPointPositions;
  onChange: (positions: BodyPointPositions) => void;
  selectedId: BodyPointId | null;
  onSelect: (id: BodyPointId | null) => void;
  readOnly?: boolean;
  zoom: number;
  pan: Vec2;
  tool: PointTool;
  /** Each region's change, as a ratio against the reference body. */
  amounts: DeformAmounts;
  onAmounts: (amounts: DeformAmounts) => void;
  /** What the picture measures in the real world, and which unit to read it
   * in. The grid is drawn from these and from nothing about the display. */
  frame: ModelFrame;
  gridUnit: MeasurementUnit;
  showGrid: boolean;
  /** The body's measurements, in cm — the specification's own where it has
   * them. What the body is DRIVEN by; `amounts` shapes on top of it. */
  measured: BodyMeasurements;
  /** What each region measured on the body the PHOTOGRAPH shows. With it, the
   * picture under the outline is projected to the current body; without it,
   * or where a region has none, the picture is left as it was taken. */
  photoReference?: WarpReference | null;
  /** Which view of the body is on screen. The front is the Phase 1–7 surface;
   * the back is the same body from behind. Custom points remember the view
   * they were placed on and only that view draws them. */
  view: BodyView;
  /** Every custom point, on every view. Held by the caller, like the
   * landmarks, so switching tabs cannot lose one. */
  customPoints: readonly CustomPoint[];
  onCustomPoints: (points: CustomPoint[]) => void;
  selectedCustomId: CustomPointId | null;
  onSelectCustom: (id: CustomPointId | null) => void;
  /** A point waiting to be placed: the next click on the body creates it. */
  placing: CustomPointDraft | null;
  onPlaced: (id: CustomPointId) => void;
  /** The person's curve bends — one number per curve, shared by both sides.
   * Held by the caller like the landmarks, so a tab switch cannot lose one.
   * Without `onCurveBends` the curves are drawn and cannot be edited. */
  curveBends?: CurveBends;
  onCurveBends?: (bends: CurveBends) => void;
  selectedCurve?: CurveId | null;
  onSelectCurve?: (id: CurveId | null) => void;
}

export function BodyPointCanvas({
  imageUrl, isPhotograph, standIn, backImageUrl, viewLabel, positions, onChange,
  selectedId, onSelect, readOnly = false, zoom, pan, tool, amounts, onAmounts,
  frame, gridUnit, showGrid, measured, photoReference = null,
  view, customPoints, onCustomPoints, selectedCustomId, onSelectCustom, placing, onPlaced,
  curveBends = NO_BENDS, onCurveBends, selectedCurve = null, onSelectCurve,
}: BodyPointCanvasProps): React.ReactElement {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<BodyPointId | null>(null);
  /** Which region's edge the pointer is carrying, if any. Separate from the
   * landmark drag above because they are different operations on different
   * objects, and one gesture is never both. */
  const [girth, setGirth] = useState<DeformRegion | null>(null);
  /** Which point the pointer is over, so a name can appear without every name
   * being on screen at once. */
  const [hovered, setHovered] = useState<BodyPointId | null>(null);
  /** The reference's own proportions, read off the loaded image. Needed only to
   * say whether the STATED frame disagrees with it — see `aspectDisagreement`,
   * which explains why that is reported rather than corrected. */
  const [imageAspect, setImageAspect] = useState(0);
  /** Which custom marker the pointer is carrying — a point and a side, since a
   * symmetric point has two markers and either can be dragged. */
  const [draggingCustom, setDraggingCustom] = useState<{ id: CustomPointId; side: MarkerSide } | null>(null);
  const [hoveredCustom, setHoveredCustom] = useState<string | null>(null);
  /** Which curve handle the pointer is carrying, and which it is over. A curve
   * handle is its own kind of thing — not a landmark, not a custom point — so
   * it has its own state rather than borrowing either of theirs. */
  const [draggingCurve, setDraggingCurve] = useState<{ id: CurveId; side: CurveSide } | null>(null);
  const [hoveredCurve, setHoveredCurve] = useState<string | null>(null);

  /**
   * Screen -> normalised. The only place a pixel becomes a model number.
   *
   * It divides by the frame's own live box, which already includes the zoom
   * transform, so the answer is the same at any magnification — there is no
   * scale factor to remember to apply and therefore none to forget.
   */
  const toFrameSpace = useCallback((clientX: number, clientY: number): Vec2 | null => {
    const frame = frameRef.current;
    if (frame === null) return null;
    const rect = frame.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }, []);

  /**
   * THE BODY THE NUMBERS DESCRIBE. Everything drawn below reads this one
   * object — outline, landmarks, skeleton and handles alike — so the edge of
   * the body and the landmark sitting on it cannot drift apart.
   */
  /* Phase 5: the MEASUREMENTS drive the body, and a Phase 2 shape ratio
     composes on top at the same anchors. One engine, one body. */
  const body = bodyFromMeasurements(positions, measured, amounts);
  const reference = referenceHalfWidths(positions);
  const centre = centreLineX(positions);

  /*
   * ── THE PHOTOGRAPH FOLLOWS THE SAME BODY ──
   *
   * Read off the same engine the outline is, at the same landmarks — see
   * lib/body-photo.ts. Only shown once something has actually moved: at rest
   * the picture is the `<img>` it always was, byte for byte.
   */
  /* Keyed on the measurements' CONTENT: the caller builds that object afresh
     every render, and a redraw on every pointer move is 260 rows of drawImage. */
  const measuredKey = JSON.stringify(measured);
  const projection = useMemo(
    () => photoWarp(positions, JSON.parse(measuredKey) as BodyMeasurements, amounts, photoReference),
    [positions, measuredKey, amounts, photoReference],
  );
  const projecting = isProjected(projection);
  const [projectionDrawn, setProjectionDrawn] = useState(false);
  const photoShown = projecting && projectionDrawn;

  /*
   * ── CUSTOM POINTS, ON THE SAME TWO BODIES ──
   *
   * Placed on the unmeasured body, drawn on the engine's. One resolver serves
   * both, so a custom point is exactly where its attachment says on whatever
   * body the numbers produced — it cannot lag the outline or drift from it.
   * Only the points placed on this view are drawn; the others are kept.
   */
  /*
   * ── THE BODY AS SEEN FROM THIS VIEW ──
   *
   * Phase 8. The front IS the engine's body (the same object); the back is the
   * same body with its neck taken at the nape. Everything drawn and every
   * custom point below reads `shown`, so a view is a way of looking at one
   * body — never a second one to keep in step with the first.
   */
  const shown = viewBody(body, view);
  const placedBody = viewBody(baseFrame(positions), view);
  const back = view === 'back'
    ? backGeometry(body, body.vertical.crownY, imageAspect, curveBends)
    : null;
  const visibleCustom = customPoints.filter((p) => p.view === view);
  const backPhoto = view === 'back' && backImageUrl !== undefined && backImageUrl !== null
    ? backImageUrl : null;
  const drawnCustom = visibleCustom.map((point) => ({ point, markers: customMarkers(point, shown) }));
  /* A handle under Place and under its own tool, a readout under Shape and
     Measure — the rule landmarks already follow. While a new point is being
     placed nothing is a handle: the click belongs to the placement. */
  const customEditable = !readOnly && placing === null && (tool === 'place' || tool === 'custom');

  /**
   * SCREEN POSITION -> BASE POSITION.
   *
   * A landmark is DRAWN at its deformed place, so a drag has to be undone
   * through the same scale before it is stored — otherwise placing a shoulder
   * on a deformed body would write a base position the deformation then moves
   * somewhere else, and the marker would slide out from under the pointer.
   *
   * The scale is a property of the landmark and not of its position, so this
   * inverse is exact rather than iterative.
   */
  const toBase = useCallback(
    (id: BodyPointId, at: Vec2): Vec2 => undeform(body, positions, measured, id, at),
    [body, positions, measured],
  );

  const startDrag = useCallback((e: React.PointerEvent<HTMLElement>, id: BodyPointId) => {
    if (readOnly || !bodyPoint(id).movable) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect(id);
    setDragging(id);
  }, [readOnly, onSelect]);

  const moveDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (dragging === null) return;
    const at = toFrameSpace(e.clientX, e.clientY);
    if (at === null) return;
    /* Committed on every move rather than held locally and written on release.
       The partner has to travel WITH the point being dragged — a symmetry that
       only appears when the mouse goes up is a symmetry a person cannot see
       themselves getting right. */
    onChange(movePoint(positions, dragging, toBase(dragging, at)));
  }, [dragging, toFrameSpace, onChange, positions, toBase]);

  const endDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (dragging === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(null);
  }, [dragging]);

  /**
   * ── DRAGGING THE BODY'S EDGE CHANGES A GIRTH, NOT A PIXEL ──
   *
   * The handle's distance from the axis, divided by what it was on the
   * reference body, IS the region's ratio. So the gesture is expressed in the
   * model's own terms and the deformation follows from the relationship graph
   * — never "the pointer moved twenty pixels, so widen by twenty pixels",
   * which is the thing this phase exists not to be.
   */
  const dragGirth = useCallback((region: DeformRegion, at: Vec2) => {
    if (readOnly) return;
    /* Relative to where the edge IS DRAWN, not to the reference. A measured
       38in bust already widens the chest; a shape ratio computed against the
       unmeasured reference would snap the handle away from the pointer the
       moment it was touched. Scaling the current ratio by how far the handle
       moved keeps the edge exactly under the hand whatever drives it. */
    const drawn = body.halfWidth[REGION_LEVEL[region]];
    if (drawn <= 0) return;
    const current = amounts[region] ?? 1;
    onAmounts({ ...amounts, [region]: clampRatio(current * (Math.abs(at.x - centre) / drawn)) });
  }, [readOnly, body, centre, amounts, onAmounts]);

  const nudge = useCallback((e: React.KeyboardEvent<HTMLElement>, id: BodyPointId) => {
    if (readOnly) return;
    const delta = ARROW_STEP[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const at = positions[id];
    onChange(movePoint(positions, id, { x: at.x + delta.x, y: at.y + delta.y }));
  }, [readOnly, positions, onChange]);

  const replaceCustom = useCallback((next: CustomPoint) => {
    onCustomPoints(customPoints.map((p) => (p.id === next.id ? next : p)));
  }, [customPoints, onCustomPoints]);

  const startCustomDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>, id: CustomPointId, side: MarkerSide) => {
      if (!customEditable) return;
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onSelectCustom(id);
      setDraggingCustom({ id, side });
    },
    [customEditable, onSelectCustom],
  );

  const moveCustomDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (draggingCustom === null) return;
    const at = toFrameSpace(e.clientX, e.clientY);
    if (at === null) return;
    const point = customPoints.find((p) => p.id === draggingCustom.id);
    if (point === undefined) return;
    /* Attached to the DRAWN body, the one under the pointer. The attachment is
       body-relative, so it is equally where the point sits on the placed body
       — there is no inverse to get wrong, and the marker stays under the hand
       on a measured body exactly as on an unmeasured one. */
    replaceCustom(moveCustomPoint(point, shown, draggingCustom.side, at));
  }, [draggingCustom, toFrameSpace, customPoints, shown, replaceCustom]);

  const endCustomDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (draggingCustom === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setDraggingCustom(null);
  }, [draggingCustom]);

  const nudgeCustom = useCallback(
    (e: React.KeyboardEvent<HTMLElement>, point: CustomPoint, side: MarkerSide, at: Vec2) => {
      if (!customEditable) return;
      const delta = ARROW_STEP[e.key];
      if (delta === undefined) return;
      e.preventDefault();
      replaceCustom(moveCustomPoint(point, shown, side, { x: at.x + delta.x, y: at.y + delta.y }));
    },
    [customEditable, shown, replaceCustom],
  );

  /** PLACE THE WAITING POINT where the body was clicked. The id is minted here,
   * once, and never derived from anything the person can later edit. */
  const placeAt = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (placing === null || readOnly) return;
    const at = toFrameSpace(e.clientX, e.clientY);
    if (at === null) return;
    const id = mintCustomPointId();
    const next = addCustomPoint(customPoints, shown, id, placing, at);
    if (next === null) return;
    onCustomPoints(next);
    onPlaced(id);
  }, [placing, readOnly, toFrameSpace, customPoints, shown, onCustomPoints, onPlaced]);

  /**
   * THE MODEL, PUBLISHED AS THE COMPONENT DECIDED IT.
   *
   * The same convention as `data-warp` and `data-metrics` elsewhere in this
   * workspace, and for the same reason: an assertion about the point state
   * should read the state, not re-derive it from rendered pixels and then be a
   * test of the renderer instead. The drawing is asserted separately, by
   * reading a marker's own box — the two answer different questions and a
   * surface that decided correctly and drew nothing would satisfy only this
   * one.
   */
  const model = JSON.stringify({
    view,
    centreX: centre,
    symmetric: symmetryHolds(positions),
    points: BODY_POINTS.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      /* What the point is called in THIS view — its role — and the views it is
         part of. The id is the identity; the name follows the view. */
      name: landmarkName(p.id, view),
      views: p.views,
      region: p.region,
      side: p.side,
      origin: p.origin,
      movable: p.movable,
      symmetryGroup: p.symmetryGroup,
      partner: partnerOf(p.id),
      parent: p.parent,
      measurementRegion: p.measurementRegion,
      x: positions[p.id].x,
      y: positions[p.id].y,
    })),
    connections: POINT_CONNECTIONS,
    /* Phase 6: the person's own points, as PLACED — the same question the
       landmarks above answer. `attachment` is the stored truth; `placed` is
       the normalised position it resolves to on the placed body. */
    custom: visibleCustom.map((p) => ({
      id: p.id,
      origin: p.origin,
      label: p.label,
      view: p.view,
      symmetry: p.symmetry,
      section: sectionOf(p.attachment),
      attachment: p.attachment,
      attachedTo: attachedTo(p.attachment),
      measurement: p.measurement,
      placed: customMarkers(p, placedBody).map((m) => ({ side: m.side, x: m.at.x, y: m.at.y })),
    })),
    customSymmetric: customSymmetryHolds(visibleCustom, placedBody),
    /* Points only the back has — derived, never dragged. */
    backPoints: back === null ? [] : BACK_POINTS.map((b) => ({
      id: b.id, displayName: b.displayName, side: b.side, view: b.view, origin: b.origin,
      movable: b.movable, derivedFrom: b.derivedFrom, x: back.points[b.id].x, y: back.points[b.id].y,
    })),
  });

  /**
   * THE DEFORMATION, PUBLISHED AS THE MODEL DECIDED IT.
   *
   * Separate from `data-points` because it answers a different question: that
   * one says where the landmarks are, this says what the regions did to them
   * and by how much. A test asserting "the legs are untouched by a chest
   * change" wants the scale, which is exactly 1 — not a coordinate it has to
   * compare against a remembered one.
   */
  const deformation = JSON.stringify({
    amounts,
    deformed: isDeformed(amounts),
    /* The widths AS DRAWN IN THIS VIEW. On the front they are the engine's;
       on the back they are the same numbers by construction — and publishing
       the view's own is what lets a test tell if they ever stop being. */
    scale: Object.fromEntries(BODY_POINTS.map((p) => [p.id, shown.scale[p.id]])),
    halfWidth: Object.fromEntries(BODY_POINTS.map((p) => [p.id, shown.halfWidth[p.id]])),
    reference: Object.fromEntries(BODY_POINTS.map((p) => [p.id, reference[p.id]])),
    influence: Object.fromEntries(
      DEFORM_REGIONS.map((r) => [
        r, Object.fromEntries(BODY_POINTS.map((p) => [p.id, influenceOf(r, p.id)])),
      ]),
    ),
    /* Phase 5: what the measurements became on the way to the landmarks, so a
       test can assert the middle of the chain rather than only its ends. */
    measured,
    drivers: body.drivers,
    vertical: body.vertical,
    armScale: body.armScale,
    /*
     * WHERE THE DEFORMED BODY IS, which is not where its landmarks were placed.
     *
     * `data-points` is the PLACEMENT — the Phase 1 state a drag writes — and it
     * does not move when a measurement changes. Reading it to check that the
     * feet stayed still is an assertion that cannot fail; the first Phase 5
     * acceptance test did exactly that and was caught only because a
     * different assertion on the same attribute went red. These are the
     * positions the body is actually drawn at.
     */
    view,
    positions: shown.positions,
    symmetric: symmetryHolds(shown.positions),
    /* The back's own geometry, as the model computed it, so a test can assert
       it follows the measurements rather than reading pixels. */
    back: back === null ? null : {
      napeY: back.napeY, points: back.points, seatReach: back.seatReach, head: back.head,
    },
    /* And where each custom point is DRAWN, on the deformed body. */
    custom: drawnCustom.map(({ point, markers }) => ({
      id: point.id,
      markers: markers.map((m) => ({ side: m.side, x: m.at.x, y: m.at.y })),
    })),
    customSymmetric: customSymmetryHolds(visibleCustom, shown),
  });

  /*
   * ── THE OUTLINE, WITH ITS CURVES ──
   *
   * The same body, drawn with each curve's bend. Every handle comes out of the
   * same call that draws the line it sits on, so a handle cannot be anywhere
   * but on its own edge, on whatever body the measurements produced.
   */
  const outline = curvedOutline(shown, centre, curveBends, imageAspect);
  const front = view === 'front' ? frontContours(shown, centre, curveBends, imageAspect) : null;
  const inView = new Set(curvesIn(view).map((c) => c.id));
  const curveHandles: CurveHandle[] = [...outline.handles, ...(front?.handles ?? []), ...(back?.handles ?? [])]
    .filter((h) => inView.has(h.id));
  const curveEditable = !readOnly && tool === 'curve' && onCurveBends !== undefined;
  /** The curve in use, lit along its length on both sides while it is. */
  const activeCurve = draggingCurve?.id ?? selectedCurve;

  const setBend = (id: CurveId, bend: number): void => {
    if (onCurveBends === undefined) return;
    onCurveBends({ ...curveBends, [id]: clampBend(id, bend) });
  };

  /*
   * THE CURVES, PUBLISHED AS THE MODEL DREW THEM. Separate from the points and
   * the custom points on purpose: a curve control is neither, and a test that
   * finds one in either list has found the two concepts merged.
   */
  const curves = JSON.stringify({
    view,
    bends: curveBends,
    available: [...inView],
    handles: curveHandles.map((h) => ({
      id: h.id, side: h.side, kind: curveDef(h.id).kind, x: h.at.x, y: h.at.y,
      bend: bendOf(curveBends, h.id), a: h.span.a, b: h.span.b,
    })),
  });

  /*
   * THE GRID, IN THE MODEL'S OWN COORDINATES.
   *
   * Both line lists are produced from real centimetres divided by the frame, so
   * the number of lines follows the STATED DIMENSIONS and never the canvas. A
   * wider window redraws the same lines further apart; a taller stated frame
   * adds lines.
   */
  const horizontal = showGrid ? horizontalLines(frame, gridUnit) : [];
  const vertical = showGrid ? verticalLines(frame, gridUnit, centre) : [];
  const aspectOff = aspectDisagreement(frame, imageAspect);

  const grid = JSON.stringify({
    widthCm: frame.widthCm,
    heightCm: frame.heightCm,
    unit: gridUnit,
    shown: showGrid,
    centreX: centre,
    horizontal,
    vertical,
    aspectOff,
    squareCells: aspectOff <= ASPECT_TOLERANCE,
    /* Every landmark's real-world position, so a test can assert the
       conversion at the place it is actually used rather than re-deriving it. */
    real: Object.fromEntries(
      BODY_POINTS.map((p) => [p.id, toReal(frame, shown.positions[p.id], centre)]),
    ),
    customReal: Object.fromEntries(
      drawnCustom.flatMap(({ markers }) => markers.map((m) => [m.key, toReal(frame, m.at, centre)])),
    ),
  });

  return (
    <div
      className="bodypt"
      data-testid="body-point-canvas"
      data-points={model}
      data-body={deformation}
      data-grid={grid}
      data-curves={curves}
      data-tool={tool}
    >
      <div
        className={`actorws__frame bodypt__frame${dragging !== null ? ' is-dragging' : ''}${
          placing !== null ? ' is-placing' : ''}${view === 'back' ? ' is-back' : ''}${
          backPhoto !== null ? ' has-back-photo' : ''}`}
        data-testid="body-point-frame"
        data-placing={placing !== null}
        data-view={view}
        /* Which picture is under the body: said, so nobody has to infer it. */
        data-photo={backPhoto !== null ? 'back' : view === 'back' ? 'none' : isPhotograph ? 'front' : 'stand-in'}
        /* Whether the picture on screen is the projection, and the model it was
           drawn under — the same shape Live Body publishes. */
        data-projected={photoShown}
        data-warp={JSON.stringify({
          cx: projection.cx,
          bands: projection.bands.map((b) => ({
            region: b.region, y: b.y, halfWidth: b.halfWidth, ratio: b.ratio,
          })),
        })}
        ref={frameRef}
        onClick={placing !== null ? placeAt : undefined}
        style={{ transform: `scale(${zoom}) translate(${pan.x}%, ${pan.y}%)` }}
      >
        <img
          className="actorws__image"
          src={imageUrl}
          /* Covered, not removed, by its projection: it still sizes the frame. */
          style={photoShown && view !== 'back' ? { visibility: 'hidden' } : undefined}
          /* On the back the front reference is HIDDEN, not flipped: it is kept
             only so the frame has the front's exact size and proportions, which
             is what keeps every normalised coordinate and the grid identical
             in both views. */
          alt={view === 'back'
            ? backPhoto !== null
              ? ''
              : 'Back view: the body model drawn from the measurements; there is no back reference photograph'
            : `${isPhotograph ? 'Actor reference' : standIn?.name ?? 'Stand-in mannequin'}, ${viewLabel.toLowerCase()} view`}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalHeight > 0) setImageAspect(img.naturalWidth / img.naturalHeight);
          }}
        />
        {/* The back photograph goes OVER the hidden front reference, not in its
            place: the front still sizes the frame, so switching views cannot
            move or resize the body, and a back photograph of another shape is
            fitted whole inside the same frame rather than reshaping it. */}
        {backPhoto !== null ? (
          <img
            className="bodypt__back-photo"
            data-testid="body-back-photo"
            src={backPhoto}
            alt="Actor reference, back view"
            draggable={false}
            style={photoShown ? { visibility: 'hidden' } : undefined}
          />
        ) : null}
        {/* The picture on screen, projected to the current body — the front
            reference on Front, the back photograph on Back, and nothing on a
            Back that has no photograph of its own. Keyed by picture, so the
            front's projection can never be left standing on the back. */}
        {projecting && (view !== 'back' || backPhoto !== null) ? (
          <ProjectedPhoto
            key={view === 'back' && backPhoto !== null ? `back:${backPhoto}` : `front:${imageUrl}`}
            src={view === 'back' && backPhoto !== null ? backPhoto : imageUrl}
            fit={view === 'back' ? 'contain' : 'fill'}
            model={projection}
            label={`${view === 'back' ? 'Actor reference, back view'
              : `${isPhotograph ? 'Actor reference' : standIn?.name ?? 'Stand-in mannequin'}, ${viewLabel.toLowerCase()} view`
            }, projected to the current measurements`}
            testId="body-photo-projection"
            onDrawn={setProjectionDrawn}
          />
        ) : null}

        <svg
          className="actorws__lines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {/*
            THE RULER. Minors are the scale, majors are the ones that carry a
            number. Drawn first, so the body and its landmarks read over the
            grid rather than under it — this is a measuring surface, not a
            drawing of a grid.
          */}
          {horizontal.map((line) => (
            <line
              key={`h${String(line.valueCm)}`}
              className={`bodypt__grid${line.major ? ' is-major' : ''}`}
              data-testid={line.major ? `grid-h-${Math.round(line.valueCm)}` : undefined}
              x1={0} y1={line.at * 100} x2={100} y2={line.at * 100}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {vertical.map((line) => (
            <line
              key={`v${String(line.valueCm)}`}
              className={`bodypt__grid${line.major ? ' is-major' : ''}`}
              data-testid={line.major ? `grid-v-${Math.round(line.valueCm)}` : undefined}
              x1={line.at * 100} y1={0} x2={line.at * 100} y2={100}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {/*
            THE AXIS, DRAWN QUIETLY.
            It is the reference every symmetric edit is measured against, so it
            has to be visible; it is not the subject of the screen, so it is a
            hairline rather than a rule. Full height, because an axis that
            stopped at the topmost and bottommost landmark would move whenever
            somebody dragged one.
          */}
          <line
            className="bodypt__axis"
            data-testid="body-point-centre-line"
            data-centre-x={centre}
            x1={centre * 100} y1={0} x2={centre * 100} y2={100}
            vectorEffect="non-scaling-stroke"
          />
          {/*
            THE BODY, drawn from the deformed half-widths and from nothing else.
            Outline rather than a solid fill, so the reference underneath stays
            readable — the point of this surface is comparing the model against
            the real figure, and painting over it would defeat that.
          */}
          <path
            className="bodypt__body"
            data-testid="body-outline-torso"
            d={outline.torso}
            vectorEffect="non-scaling-stroke"
          />
          {/*
            ── THE BACK, FROM BEHIND ──
            Computed from the same landmarks as the outline, so each line
            follows the measurements: the spine from the nape to the back
            waist, the blades out from the shoulder, the seat as wide as the
            hip, and the head carried rigidly on the neck.
          */}
          {back !== null ? (
            <g data-testid="body-back">
              <path className="bodypt__body" data-testid="body-back-neck" d={back.neck} vectorEffect="non-scaling-stroke" />
              <ellipse
                className="bodypt__head"
                data-testid="body-back-head"
                cx={back.head.cx} cy={back.head.cy} rx={back.head.rx} ry={back.head.ry}
                vectorEffect="non-scaling-stroke"
              />
              <path className="bodypt__back-line" data-testid="body-back-spine" d={back.spine} vectorEffect="non-scaling-stroke" />
              {(['left', 'right'] as const).map((side) => (
                <path key={`blade-${side}`} className="bodypt__back-line" data-testid={`body-back-blade-${side}`} d={back.blades[side]} vectorEffect="non-scaling-stroke" />
              ))}
              {(['left', 'right'] as const).map((side) => (
                <path key={`seat-${side}`} className="bodypt__back-line" data-testid={`body-back-seat-${side}`} d={back.seat[side]} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          ) : null}
          {/*
            ── THE FRONT, FROM IN FRONT ──
            The curve under each side of the bust: placed from the bust's own
            width and levels, so it follows the measurements, and bendable at
            its midpoint like every other curve.
          */}
          {front !== null ? (
            <g data-testid="body-front">
              {(['left', 'right'] as const).map((side) => (
                <path key={`under-bust-${side}`} className="bodypt__contour" data-testid={`body-front-under-bust-${side}`} d={front.underBust[side]} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          ) : null}
          {outline.limbs.map((d, i) => (
            <path
              key={`limb-${String(i)}`}
              className="bodypt__body"
              data-testid={`body-outline-limb-${String(i)}`}
              d={d}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {back !== null ? (['left', 'right'] as const).map((side) => (
            <path key={`knee-${side}`} className="bodypt__back-line" data-testid={`body-back-knee-${side}`} d={back.knees[side]} vectorEffect="non-scaling-stroke" />
          )) : null}
          {/* The curve in use, lit along the stretch it bends. */}
          {tool === 'curve' && activeCurve !== null ? curveHandles
            .filter((h) => h.id === activeCurve)
            .map((h) => (
              <path
                key={`span-${h.id}-${h.side}`}
                className="bodypt__curve-span"
                data-testid={`body-curve-span-${h.id}-${h.side}`}
                d={h.path}
                vectorEffect="non-scaling-stroke"
              />
            )) : null}
          {POINT_CONNECTIONS.map((c) => {
            const a = shown.positions[c.from];
            const b = shown.positions[c.to];
            return (
              <line
                key={`${c.from}->${c.to}`}
                className="bodypt__bone"
                data-testid={`body-point-link-${c.from}-${c.to}`}
                x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>

        {/*
          LABELS ARE DOM, NOT SVG.

          The overlay is `preserveAspectRatio="none"` on a 0-100 box, which is
          what lets a line be placed by a normalised coordinate — and which
          would stretch any text inside it by the frame's aspect ratio. A number
          on a ruler that changes shape with the window is worse than no number.
          These are positioned by percentage instead, the same way a marker is.
        */}
        {horizontal.filter((l) => l.major).map((line) => (
          <span
            key={`hl${String(line.valueCm)}`}
            className="bodypt__rule bodypt__rule--h"
            data-testid={`grid-label-h-${Math.round(line.valueCm)}`}
            style={{ top: `${line.at * 100}%` }}
            aria-hidden="true"
          >
            {line.label}
          </span>
        ))}
        {vertical.filter((l) => l.major && l.valueCm >= 0).map((line) => (
          <span
            key={`vl${String(line.valueCm)}`}
            className="bodypt__rule bodypt__rule--v"
            data-testid={`grid-label-v-${Math.round(line.valueCm)}`}
            style={{ left: `${line.at * 100}%` }}
            aria-hidden="true"
          >
            {line.label}
          </span>
        ))}

        {BODY_POINTS.map((p) => {
          const at = shown.positions[p.id];
          const name = landmarkName(p.id, view);
          const isSelected = p.id === selectedId;
          const partner = partnerOf(p.id);
          /* A partner is shown as related only while one of the pair is in
             play. Marking all eight pairs permanently would be sixteen
             highlighted markers, which says nothing about any of them. */
          const isPartner = partner !== null
            && (partner === selectedId || partner === hovered || partner === dragging);
          return (
            <button
              key={p.id}
              type="button"
              className={[
                'bodypt__point',
                `bodypt__point--${p.region}`,
                isSelected ? 'is-selected' : '',
                isPartner ? 'is-partner' : '',
                dragging === p.id ? 'is-dragging' : '',
              ].filter((c) => c !== '').join(' ')}
              style={markerStyle(at)}
              data-testid={`body-point-${p.id}`}
              data-point-id={p.id}
              data-point-x={at.x}
              data-point-y={at.y}
              data-point-side={p.side}
              aria-pressed={isSelected}
              /* The accessible name is the SAME name the label renders — two
                 spellings of one fact is what this repo bans everywhere else,
                 and an accessible name is the rendering nobody sighted checks. */
              aria-label={view === 'front'
                ? `${name}. Arrow keys move it.`
                : `${name}. Placed on the front reference.`}
              /* While the Shape tool is live a landmark is a READOUT, not a
                 handle. It still moves — that is the whole point — but it moves
                 because a region changed, and letting it be dragged at the same
                 time would make two different edits look like one gesture. */
              /* On the back a landmark is a readout: landmarks are placed on
                 the front reference, and there is no back reference to place
                 one against. */
              disabled={readOnly || tool !== 'place' || view !== 'front'}
              onPointerDown={(e) => startDrag(e, p.id)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onPointerEnter={() => setHovered(p.id)}
              onPointerLeave={() => setHovered((h) => (h === p.id ? null : h))}
              onFocus={() => setHovered(p.id)}
              onBlur={() => setHovered((h) => (h === p.id ? null : h))}
              onKeyDown={(e) => nudge(e, p.id)}
              onClick={(e) => { e.stopPropagation(); onSelect(p.id); }}
            >
              {/* Named on selection, hover or focus — not permanently.
                  Twenty-two labels at once would cover the body they describe.

                  A sided landmark names itself OUTBOARD, away from the centre
                  line. Centred above the marker put "Left shoulder" across the
                  figure's head, which is the one place a label must not go —
                  found by looking at the surface, not by reading it. */}
              <span
                className={`bodypt__name bodypt__name--${p.side}`}
                data-testid={`body-point-name-${p.id}`}
                aria-hidden="true"
                hidden={!(isSelected || hovered === p.id)}
              >
                {name}
              </span>
            </button>
          );
        })}

        {/*
          SAID ON THE BACK ITSELF, as a caption in the frame's corner — not as a
          paragraph under it. A note below the frame made the column taller than
          the stage, which re-centred it and moved the body 4px on every switch
          of view: the body must not move because the view changed.
        */}
        {view === 'back' ? (
          <p className="bodypt__view-caption" data-testid="body-back-note">
            {backPhoto !== null
              ? 'Back view — the same body and measurements, over the actor’s back photograph. The nape and blades are placed, not measured.'
              : 'Back view — the same body and measurements. No back reference photograph; the nape and blades are placed, not measured.'}
          </p>
        ) : null}

        {/* The back's derived points: shown and named, never dragged. */}
        {back !== null ? BACK_POINTS.map((b) => (
          <span
            key={b.id}
            className="bodypt__back-point"
            style={markerStyle(back.points[b.id])}
            data-testid={`back-point-${b.id}`}
            data-point-x={back.points[b.id].x}
            data-point-y={back.points[b.id].y}
            title={`${b.displayName} (derived)`}
            aria-hidden="true"
          />
        )) : null}

        {/*
          ── THE PERSON'S OWN POINTS ──

          Hollow, so they read as custom at a glance, but the same size and
          the same control as a landmark: select, drag, arrow keys. A
          symmetric point draws two markers, and they are one point — either
          can be dragged and the other follows.
        */}
        {drawnCustom.flatMap(({ point, markers }) => markers.map((m) => {
          const isSelected = point.id === selectedCustomId;
          const isDragging = draggingCustom !== null
            && draggingCustom.id === point.id && draggingCustom.side === m.side;
          /* The picture's left and right, as the landmarks name theirs. */
          const name = point.symmetry === 'symmetric' ? `${point.label}, ${m.side}` : point.label;
          return (
            <button
              key={m.key}
              type="button"
              className={[
                'bodypt__point',
                'bodypt__point--custom',
                isSelected ? 'is-selected' : '',
                isDragging ? 'is-dragging' : '',
              ].filter((c) => c !== '').join(' ')}
              style={markerStyle(m.at)}
              data-testid={`custom-point-${m.key}`}
              data-custom-id={point.id}
              data-custom-side={m.side}
              data-point-x={m.at.x}
              data-point-y={m.at.y}
              aria-pressed={isSelected}
              aria-label={`${name}. Custom point. Arrow keys move it.`}
              disabled={!customEditable}
              onPointerDown={(e) => startCustomDrag(e, point.id, m.side)}
              onPointerMove={moveCustomDrag}
              onPointerUp={endCustomDrag}
              onPointerCancel={endCustomDrag}
              onPointerEnter={() => setHoveredCustom(m.key)}
              onPointerLeave={() => setHoveredCustom((h) => (h === m.key ? null : h))}
              onFocus={() => setHoveredCustom(m.key)}
              onBlur={() => setHoveredCustom((h) => (h === m.key ? null : h))}
              onKeyDown={(e) => nudgeCustom(e, point, m.side, m.at)}
              onClick={(e) => { e.stopPropagation(); onSelectCustom(point.id); }}
            >
              <span
                className={`bodypt__name bodypt__name--${m.side}`}
                data-testid={`custom-point-name-${m.key}`}
                aria-hidden="true"
                hidden={!(isSelected || hoveredCustom === m.key)}
              >
                {name}
              </span>
            </button>
          );
        }))}

        {/*
          ── THE CURVE HANDLES, ON THE OUTLINE ITSELF ──

          Only under the Curves tool, so the body is clean the rest of the
          time. Small and hollow, so they read as something other than a
          landmark; the one in use fills in. A handle is a point the line
          passes through, so dragging it drags the line — and only the part of
          the drag ACROSS the line counts, so it cannot be pulled off its edge.
        */}
        {tool === 'curve' ? curveHandles.map((h) => {
          const key = `${h.id}-${h.side}`;
          const active = activeCurve === h.id;
          const name = curveName(h.id, view);
          return (
            <button
              key={key}
              type="button"
              className={[
                'bodypt__curve',
                active ? 'is-selected' : '',
                draggingCurve?.id === h.id && draggingCurve.side === h.side ? 'is-dragging' : '',
              ].filter((c) => c !== '').join(' ')}
              style={markerStyle(h.at)}
              data-testid={`body-curve-${key}`}
              data-curve-id={h.id}
              data-curve-side={h.side}
              data-point-x={h.at.x}
              data-point-y={h.at.y}
              data-curve-bend={bendOf(curveBends, h.id)}
              aria-pressed={active}
              /* The same name the label shows, and the side the landmarks
                 would call it. */
              aria-label={`${name}, ${h.side}. Curve handle: drag it or use the arrow keys to bend this part of the outline; the other side follows.`}
              disabled={!curveEditable}
              onPointerDown={(e) => {
                if (!curveEditable) return;
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                onSelectCurve?.(h.id);
                setDraggingCurve({ id: h.id, side: h.side });
              }}
              onPointerMove={(e) => {
                if (draggingCurve === null || draggingCurve.id !== h.id || draggingCurve.side !== h.side) return;
                const at = toFrameSpace(e.clientX, e.clientY);
                if (at !== null) setBend(h.id, bendToward(h.span, at));
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
                setDraggingCurve(null);
              }}
              onPointerCancel={() => setDraggingCurve(null)}
              onPointerEnter={() => setHoveredCurve(key)}
              onPointerLeave={() => setHoveredCurve((k) => (k === key ? null : k))}
              onFocus={() => { setHoveredCurve(key); onSelectCurve?.(h.id); }}
              onBlur={() => setHoveredCurve((k) => (k === key ? null : k))}
              onKeyDown={(e) => {
                if (!curveEditable) return;
                const step = ARROW_STEP[e.key];
                if (step === undefined) return;
                e.preventDefault();
                /* The arrow that points the way the handle would move. Across
                   the span counts; along it does nothing, as with a drag. */
                const across = step.x * h.span.normal.x + step.y * h.span.normal.y;
                if (Math.abs(across) < 1e-9) return;
                setBend(h.id, bendOf(curveBends, h.id) + Math.sign(across) * BEND_STEP);
              }}
              onClick={(e) => { e.stopPropagation(); onSelectCurve?.(h.id); }}
            >
              {/* One label, not two: on the handle under the pointer, or on the
                  right-hand one of the curve in use. */}
              <span
                className={`bodypt__name bodypt__name--${h.side}`}
                data-testid={`body-curve-name-${key}`}
                aria-hidden="true"
                hidden={!(hoveredCurve === key || (hoveredCurve === null && active && h.side === 'right'))}
              >
                {name}
              </span>
            </button>
          );
        }) : null}

        {/*
          ── THE GIRTH HANDLES, ON THE BODY'S EDGE ──

          One pair per region, at the level that region is measured at. They sit
          on the EDGE rather than on the landmark because that is what a girth
          is: four of the five regions are anchored at a landmark on the centre
          line, and there is nothing to pull sideways there. Putting every
          region's handle in the same place — the silhouette — is what makes
          chest behave like hip instead of being a special case.
        */}
        {tool === 'shape' ? DEFORM_REGIONS.flatMap((region) => {
          const level = REGION_LEVEL[region];
          const hw = shown.halfWidth[level];
          const y = shown.positions[level].y;
          const ratio = amounts[region] ?? 1;
          return ([-1, 1] as const).map((side) => (
            <button
              key={`${region}-${String(side)}`}
              type="button"
              className={`bodypt__girth${girth === region ? ' is-dragging' : ''}`}
              style={markerStyle({ x: centre + side * hw, y })}
              data-testid={`body-girth-${region}-${side === -1 ? 'left' : 'right'}`}
              data-girth-region={region}
              data-girth-ratio={ratio}
              disabled={readOnly}
              /* Announced as what it is — a girth at a percentage of the
                 reference — rather than as "handle 3". */
              aria-label={`${REGION_TITLE[region]} girth, ${Math.round(ratio * 100)}% of reference. Arrow keys resize.`}
              onPointerDown={(e) => {
                if (readOnly) return;
                e.stopPropagation();
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setGirth(region);
              }}
              onPointerMove={(e) => {
                if (girth !== region) return;
                const at = toFrameSpace(e.clientX, e.clientY);
                if (at !== null) dragGirth(region, at);
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                setGirth(null);
              }}
              onPointerCancel={() => setGirth(null)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0;
                if (step === 0) return;
                e.preventDefault();
                /* Outward is bigger on BOTH sides. On the left half of the body
                   the outward direction is left, so a handle there must not
                   shrink the body when the person drags it away from the
                   figure. */
                onAmounts({ ...amounts, [region]: clampRatio(ratio + step * side) });
              }}
            >
              <span className="bodypt__girth-name" aria-hidden="true">
                {REGION_TITLE[region]}
              </span>
            </button>
          ));
        }) : null}
      </div>

      {/* WHOSE BODY THIS IS NOT (Update 5, Prompt 14d): with no photograph, the
          picture is the neutral stand-in mannequin, and it says so — the old
          stand-in, a drawn woman, stood in for every character. */}
      {backPhoto === null && !isPhotograph ? (
        <p className="bodypt__aspect" data-testid="body-standin-label">
          {standIn === undefined
            ? 'Stand-in mannequin — the engine’s standard body, not this person.'
            : `${standIn.name} — ${standIn.why}, not this person.`}
        </p>
      ) : null}

      {/* Said whenever the picture is the projection: a photograph redrawn to
          other measurements must never be mistaken for the photograph. */}
      {photoShown ? (
        <p className="bodypt__aspect" data-testid="body-photo-projected-note">
          {backPhoto !== null || (view !== 'back' && isPhotograph)
            ? 'The photograph is redrawn'
            : 'The stand-in mannequin is redrawn'} to the current measurements — widened
          or narrowed at the shoulder, chest, waist, hip and thigh against the first
          value this page had for each. The untouched picture is on the Photo tab,
          and Split on Live Body compares the two.
        </p>
      ) : null}

      {/*
        ── THE STATED FRAME DISAGREEING WITH THE PICTURE ──

        The grid is square in the real world — two inches across is two inches
        up — so it only looks square when the stated dimensions are proportioned
        like the reference. When they are not, the honest thing is to say so
        rather than to stretch one axis until the cells look right, which would
        make the ruler lie to make itself pretty.
      */}
      {showGrid && aspectOff > ASPECT_TOLERANCE ? (
        <p className="bodypt__aspect" data-testid="body-grid-aspect-note">
          The grid is square in real measurements, so its cells look like
          rectangles here: this reference is proportioned differently from a
          frame {Math.round(frame.widthCm)}cm across and{' '}
          {Math.round(frame.heightCm)}cm tall.
        </p>
      ) : null}
    </div>
  );
}
